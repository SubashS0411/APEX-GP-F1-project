import { CONFIG } from '../config';
import type { TrackGenerator } from '../track/TrackGenerator';
import { AI_CONFIG } from './aiConfig';
import type { ApexVariant } from './AIPersonality';

export interface RacingLineTarget {
  x: number;
  y: number;
  z: number;
  targetSpeed: number;
  curvature: number;
  baseLateral: number;
  isBraking: boolean;
}

interface LineProfile {
  lateral: Float32Array;
  speed: Float32Array;
  braking: Uint8Array;
  curvature: Float32Array;
}

function wrapT(t: number): number {
  let r = t % 1;
  if (r < 0) r += 1;
  return r;
}

/**
 * Precomputed optimized racing line and physically consistent speed profile
 * built from the track spline with:
 * - Outside entry -> apex clip -> wide track-out exit lateral offsets
 * - Early, normal, and late apex variants
 * - Backward braking pass and forward acceleration pass
 * - Smooth alternative inside/outside/defensive blending via lateralOffset
 */
export class RacingLine {
  readonly sampleCount: number;
  readonly stepMeters: number;
  private readonly profiles: Record<ApexVariant, LineProfile>;

  constructor(private readonly track: TrackGenerator) {
    this.sampleCount = track.samples.length;
    this.stepMeters = track.totalLength / this.sampleCount;

    this.profiles = {
      early: this.buildProfile('early'),
      normal: this.buildProfile('normal'),
      late: this.buildProfile('late'),
    };
  }

  private buildProfile(variant: ApexVariant): LineProfile {
    const n = this.sampleCount;
    const cfg = AI_CONFIG.racingLine;
    const samples = this.track.samples;

    // 1. Build raw lateral target profile:
    //    Approach outside opposite the upcoming turn, clip inside apex at peak curvature, track out wide.
    const rawLat = new Float32Array(n);
    const shiftSamples = variant === 'early' ? -7 : variant === 'late' ? 8 : 0;

    for (let i = 0; i < n; i++) {
      // Blend local curvature with lookahead curvature to start turning out before entry
      const sCurr = samples[(i + shiftSamples + n) % n];
      const sAhead = samples[(i + 18 + n) % n];
      const sBehind = samples[(i - 16 + n) % n];

      // Inside of a right-hand turn (curvature > 0) is +rx (right side)
      let desired = 0;
      if (sCurr.absCurvature > cfg.apexCurvatureThreshold) {
        const apexStrength = Math.min(1, (sCurr.absCurvature - cfg.apexCurvatureThreshold) / 0.015);
        desired = Math.sign(sCurr.curvature) * cfg.maxLateralOffset * apexStrength;
      } else if (sAhead.absCurvature > cfg.apexCurvatureThreshold * 1.15) {
        // Swing wide to outside on corner approach
        const entryStrength = Math.min(0.85, (sAhead.absCurvature - cfg.apexCurvatureThreshold) / 0.016);
        desired = -Math.sign(sAhead.curvature) * cfg.maxLateralOffset * entryStrength;
      } else if (sBehind.absCurvature > cfg.apexCurvatureThreshold * 1.15) {
        // Track out wide on corner exit
        const exitStrength = Math.min(0.82, (sBehind.absCurvature - cfg.apexCurvatureThreshold) / 0.016);
        desired = -Math.sign(sBehind.curvature) * cfg.maxLateralOffset * exitStrength;
      }

      rawLat[i] = Math.max(-cfg.maxLateralOffset, Math.min(cfg.maxLateralOffset, desired));
    }

    // 2. Two-pass Gaussian-like moving average smoothing so transitions are silky drivable
    const lateral = this.smoothCircular(rawLat, cfg.smoothRadius);
    const smoothLat = this.smoothCircular(lateral, Math.floor(cfg.smoothRadius * 0.65));

    // 3. Recompute effective curvature of the racing line (wider radius than centerline!)
    const curvature = new Float32Array(n);
    const maxSpeed = CONFIG.vehicle.maxSpeed;
    const speed = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const i0 = (i - 3 + n) % n;
      const i1 = i;
      const i2 = (i + 3) % n;

      const s0 = samples[i0];
      const s1 = samples[i1];
      const s2 = samples[i2];

      const p0x = s0.x + s0.rx * smoothLat[i0];
      const p0z = s0.z + s0.rz * smoothLat[i0];
      const p1x = s1.x + s1.rx * smoothLat[i1];
      const p1z = s1.z + s1.rz * smoothLat[i1];
      const p2x = s2.x + s2.rx * smoothLat[i2];
      const p2z = s2.z + s2.rz * smoothLat[i2];

      const a0 = Math.atan2(p1x - p0x, p1z - p0z);
      const a1 = Math.atan2(p2x - p1x, p2z - p1z);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;

      const ds = Math.max(0.5, Math.hypot(p2x - p0x, p2z - p0z) * 0.5);
      const k = -da / ds;
      curvature[i] = k;

      const absK = Math.abs(k);
      if (absK < 0.0012) {
        speed[i] = maxSpeed;
      } else {
        // v = sqrt(a_lat_base / (absK - downforceFactor)) when downforce doesn't exceed curvature
        const denom = Math.max(0.0015, absK - cfg.downforceFactor * 0.72);
        const vCorner = Math.sqrt(cfg.baseCornerGrip / denom);
        speed[i] = Math.min(maxSpeed, Math.max(18, vCorner));
      }
    }

    // 4. Backward braking pass (3 loop passes handle wraparound cleanly)
    const braking = new Uint8Array(n);
    const ds = this.stepMeters;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = (i + 1) % n;
        const maxReach = Math.sqrt(speed[next] * speed[next] + 2 * cfg.brakingDecelBudget * ds);
        if (speed[i] > maxReach + 0.15) {
          speed[i] = maxReach;
          braking[i] = 1;
        }
      }
    }

    // 5. Forward acceleration pass
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const prev = (i - 1 + n) % n;
        const maxAccel = Math.sqrt(speed[prev] * speed[prev] + 2 * cfg.accelBudget * ds);
        if (speed[i] > maxAccel) {
          speed[i] = maxAccel;
        }
      }
    }

    // Smooth braking zone flags slightly for debug visualization
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      if (speed[i] - speed[next] > 0.32) {
        braking[i] = 1;
      }
    }

    return { lateral: smoothLat, speed, braking, curvature };
  }

  private smoothCircular(input: Float32Array, radius: number): Float32Array {
    const n = input.length;
    const out = new Float32Array(n);
    if (radius <= 0) {
      out.set(input);
      return out;
    }
    const denom = 2 * radius + 1;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let d = -radius; d <= radius; d++) {
        sum += input[(i + d + n) % n];
      }
      out[i] = sum / denom;
    }
    return out;
  }

  /** Returns precomputed optimal base lateral offset at spline parameter t. */
  getLateralOffsetAt(progressT: number, variant: ApexVariant = 'normal'): number {
    const prof = this.profiles[variant];
    const idx = Math.floor(wrapT(progressT) * this.sampleCount) % this.sampleCount;
    return prof.lateral[idx];
  }

  /** Returns precomputed target speed (m/s) at spline parameter t. */
  getSpeedAt(progressT: number, variant: ApexVariant = 'normal'): number {
    const prof = this.profiles[variant];
    const idx = Math.floor(wrapT(progressT) * this.sampleCount) % this.sampleCount;
    return prof.speed[idx];
  }

  /** Returns whether sample at progressT is inside a braking zone. */
  isBrakingAt(progressT: number, variant: ApexVariant = 'normal'): boolean {
    const prof = this.profiles[variant];
    const idx = Math.floor(wrapT(progressT) * this.sampleCount) % this.sampleCount;
    return prof.braking[idx] === 1;
  }

  /**
   * Public API requested by spec:
   * Returns target world point, target speed, and curvature at (progress + lookahead)
   * blended smoothly by lateralOffset relative to the chosen racing line variant.
   */
  getTarget(
    progress: number,
    lookaheadMeters: number,
    lateralOffset = 0,
    variant: ApexVariant = 'normal'
  ): RacingLineTarget {
    const out: RacingLineTarget = {
      x: 0,
      y: 0,
      z: 0,
      targetSpeed: 0,
      curvature: 0,
      baseLateral: 0,
      isBraking: false,
    };
    this.getTargetInto(progress, lookaheadMeters, lateralOffset, variant, out);
    return out;
  }

  /**
   * Zero-allocation target query used inside the fixed-rate AI control loop.
   */
  getTargetInto(
    progress: number,
    lookaheadMeters: number,
    lateralOffset: number,
    variant: ApexVariant,
    out: RacingLineTarget
  ): void {
    const prof = this.profiles[variant];
    const lookT = wrapT(progress + lookaheadMeters / this.track.totalLength);
    const idx = Math.floor(lookT * this.sampleCount) % this.sampleCount;
    const s = this.track.samples[idx];
    const limit = CONFIG.track.roadWidth * 0.5 - 0.85;
    const totalLat = Math.max(-limit, Math.min(limit, prof.lateral[idx] + lateralOffset));

    out.x = s.x + s.rx * totalLat;
    out.y = s.y;
    out.z = s.z + s.rz * totalLat;
    out.targetSpeed = prof.speed[idx];
    out.curvature = prof.curvature[idx];
    out.baseLateral = prof.lateral[idx];
    out.isBraking = prof.braking[idx] === 1;
  }

  /** Builds polyline point buffer for F4 AI debug rendering. */
  getDebugPoints(variant: ApexVariant = 'normal'): { x: number; y: number; z: number; braking: boolean }[] {
    const prof = this.profiles[variant];
    const out: { x: number; y: number; z: number; braking: boolean }[] = [];
    for (let i = 0; i < this.sampleCount; i += 2) {
      const s = this.track.samples[i];
      const lat = prof.lateral[i];
      out.push({
        x: s.x + s.rx * lat,
        y: s.y + 0.16,
        z: s.z + s.rz * lat,
        braking: prof.braking[i] === 1,
      });
    }
    return out;
  }
}
