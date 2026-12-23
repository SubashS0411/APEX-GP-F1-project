import * as THREE from 'three';
import { CONFIG } from '../config';
import type { SurfaceType, TrackInfo, TrackSample } from '../types';
import { DEFAULT_CIRCUIT_ID, getCircuitById, type CircuitDefinition, type CircuitId } from './circuits';

export interface MinimapPathPoint {
  x: number;
  z: number;
}

/**
 * Hand-crafted Grand Prix circuit control points (26 points, closed loop,
 * ~1.45 km lap with a fast ~300 m main straight, heavy-braking hairpin,
 * flowing esses, sweeping high-speed curve, and final chicane).
 * Elevation stays gentle so physics remains crisp and predictable.
 */
const CIRCUIT_POINTS: [number, number, number][] = [
  // Main start/finish straight heading -Z (x = 0)
  [0, 0, 120],
  [0, 0, 0],
  [0, 0, -130],
  [0, 0.2, -245],
  // Turn 1: heavy braking right-hander
  [18, 0.8, -325],
  [85, 1.4, -365],
  [175, 1.8, -355],
  // Turn 2-3: sweeping downhill esses
  [255, 1.0, -300],
  [295, 0.2, -225],
  [260, 0.0, -145],
  [200, 0.0, -90],
  // Turn 4: wide right sweeper into back straight
  [170, 0.6, -15],
  [215, 1.5, 55],
  [305, 2.2, 95],
  // Back straight leading to hairpin
  [380, 2.0, 155],
  [405, 1.2, 245],
  // Hairpin (Turn 6)
  [370, 0.4, 330],
  [295, 0.0, 355],
  [225, 0.0, 315],
  [185, 0.2, 250],
  // Technical chicane (Turn 7-8)
  [140, 0.4, 215],
  [95, 0.2, 265],
  [55, 0.0, 315],
  // Final sweeping corner onto main straight
  [12, 0.0, 295],
  [-4, 0.0, 235],
];

function wrapT(t: number): number {
  let r = t % 1;
  if (r < 0) r += 1;
  return r;
}

export class TrackGenerator {
  readonly circuit: CircuitDefinition;
  readonly circuitId: CircuitId;
  readonly curve: THREE.CatmullRomCurve3;
  readonly samples: TrackSample[];
  readonly totalLength: number;
  readonly minimapPoints: MinimapPathPoint[];
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  readonly brakingBoards: { sampleIndex: number; label: '150' | '100' | '50'; side: number }[] = [];

  constructor(sampleCount: number = CONFIG.track.lookupSamples, circuitId: CircuitId = DEFAULT_CIRCUIT_ID) {
    this.circuit = getCircuitById(circuitId);
    this.circuitId = this.circuit.id;
    const pts = (this.circuit.controlPoints ?? CIRCUIT_POINTS).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();
    this.samples = this.buildSamples(sampleCount);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const s of this.samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }

    this.bounds = { minX, maxX, minZ, maxZ };
    this.minimapPoints = this.buildMinimapPoints(140);
    this.buildBrakingBoards();
  }

  private buildSamples(count: number): TrackSample[] {
    const raw: { pos: THREE.Vector3; tan: THREE.Vector3; t: number }[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const pos = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();
      raw.push({ pos, tan, t });
    }

    const samples: TrackSample[] = [];
    let distance = 0;
    const stepLen = this.totalLength / count;

    for (let i = 0; i < count; i++) {
      const prev = raw[(i - 2 + count) % count];
      const curr = raw[i];
      const next = raw[(i + 2) % count];

      if (i > 0) {
        distance += curr.pos.distanceTo(raw[i - 1].pos);
      }

      // Planar tangent & right vector (flat banking = zero)
      let tx = curr.tan.x;
      let tz = curr.tan.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      // Right vector when facing (tx, tz) with +Y up: ( -tz, tx )
      const rx = -tz;
      const rz = tx;

      // Signed curvature from tangent heading change over arc length
      const a0 = Math.atan2(prev.tan.x, prev.tan.z);
      const a1 = Math.atan2(next.tan.x, next.tan.z);
      let dAngle = a1 - a0;
      while (dAngle > Math.PI) dAngle -= Math.PI * 2;
      while (dAngle < -Math.PI) dAngle += Math.PI * 2;
      // Positive curvature = turning right (clockwise from above)
      const curvature = -dAngle / (stepLen * 4);
      const absCurvature = Math.abs(curvature);

      const hasKerbLeft = curvature < -CONFIG.track.kerbCurvatureThreshold;
      const hasKerbRight = curvature > CONFIG.track.kerbCurvatureThreshold;
      const hasGravelLeft = curvature > CONFIG.track.gravelCurvatureThreshold;
      const hasGravelRight = curvature < -CONFIG.track.gravelCurvatureThreshold;

      samples.push({
        t: curr.t,
        x: curr.pos.x,
        y: curr.pos.y,
        z: curr.pos.z,
        tx,
        ty: curr.tan.y,
        tz,
        rx,
        rz,
        curvature,
        absCurvature,
        distance,
        hasKerbLeft,
        hasKerbRight,
        hasGravelLeft,
        hasGravelRight,
        isBrakingZone: absCurvature > CONFIG.track.gravelCurvatureThreshold,
      });
    }

    // Dilate kerbs slightly along entry/exit for realistic corner coverage
    const kerbL = samples.map((s) => s.hasKerbLeft);
    const kerbR = samples.map((s) => s.hasKerbRight);
    const gravelL = samples.map((s) => s.hasGravelLeft);
    const gravelR = samples.map((s) => s.hasGravelRight);
    for (let i = 0; i < count; i++) {
      for (let d = -6; d <= 6; d++) {
        const idx = (i + d + count) % count;
        if (kerbL[idx]) samples[i].hasKerbLeft = true;
        if (kerbR[idx]) samples[i].hasKerbRight = true;
      }
      for (let d = -12; d <= 12; d++) {
        const idx = (i + d + count) % count;
        if (gravelL[idx]) samples[i].hasGravelLeft = true;
        if (gravelR[idx]) samples[i].hasGravelRight = true;
      }
    }

    return samples;
  }

  private buildMinimapPoints(count: number): MinimapPathPoint[] {
    const out: MinimapPathPoint[] = [];
    for (let i = 0; i < count; i++) {
      const s = this.getSampleAtT(i / count);
      out.push({ x: s.x, z: s.z });
    }
    return out;
  }

  private buildBrakingBoards(): void {
    // Identify major heavy-braking corner entries and place 150/100/50 boards before them
    const n = this.samples.length;
    const stepMeters = this.totalLength / n;
    let inCorner = false;
    const entries: { idx: number; turnDir: number }[] = [];

    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      if (!inCorner && s.absCurvature > 0.017) {
        inCorner = true;
        entries.push({ idx: i, turnDir: Math.sign(s.curvature) });
      } else if (inCorner && s.absCurvature < 0.008) {
        inCorner = false;
      }
    }

    const distances: { dist: number; label: '150' | '100' | '50' }[] = [
      { dist: 95, label: '150' },
      { dist: 65, label: '100' },
      { dist: 35, label: '50' },
    ];

    for (const entry of entries) {
      const side = -entry.turnDir; // outside of the corner
      for (const b of distances) {
        const offsetIdx = Math.round(b.dist / stepMeters);
        const sampleIndex = (entry.idx - offsetIdx + n) % n;
        if (this.samples[sampleIndex].absCurvature < 0.01) {
          this.brakingBoards.push({ sampleIndex, label: b.label, side });
        }
      }
    }
  }

  getSampleAtT(t: number): TrackSample {
    const wt = wrapT(t);
    const n = this.samples.length;
    const idx = Math.floor(wt * n) % n;
    return this.samples[idx];
  }

  /**
   * Returns a world point offset laterally from the centerline at spline parameter t.
   */
  getPointAt(t: number, lateralOffset = 0, heightOffset = 0): { x: number; y: number; z: number; sample: TrackSample } {
    const s = this.getSampleAtT(t);
    return {
      x: s.x + s.rx * lateralOffset,
      y: s.y + heightOffset,
      z: s.z + s.rz * lateralOffset,
      sample: s,
    };
  }

  /**
   * Computes ground elevation at world (x, z) using the nearest track sample.
   */
  getGroundHeight(x: number, z: number, hintT?: number): number {
    return this.getTrackInfo(x, z, hintT).py;
  }

  /**
   * Queries nearest track sample, lateral offset, surface classification, and tangent.
   * Uses a local window around hintT when provided for O(1) runtime speed.
   */
  getTrackInfo(x: number, z: number, hintT?: number): TrackInfo {
    const n = this.samples.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintT !== undefined && Number.isFinite(hintT)) {
      const center = Math.floor(wrapT(hintT) * n) % n;
      const window = 45;
      for (let d = -window; d <= window; d++) {
        const idx = (center + d + n) % n;
        const s = this.samples[idx];
        const dx = x - s.x;
        const dz = z - s.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = idx;
        }
      }
      // Fallback to full scan if car jumped far from hint
      if (bestDistSq > 40 * 40) {
        for (let i = 0; i < n; i++) {
          const s = this.samples[i];
          const dx = x - s.x;
          const dz = z - s.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        const s = this.samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
      }
    }

    const s = this.samples[bestIdx];
    const dx = x - s.x;
    const dz = z - s.z;
    const lateralOffset = dx * s.rx + dz * s.rz;
    const absLat = Math.abs(lateralOffset);

    const halfRoad = CONFIG.track.roadWidth * 0.5;
    const kerbEdge = halfRoad + CONFIG.track.kerbWidth;
    const runoffEdge = halfRoad + CONFIG.track.runoffWidth;

    let surface: SurfaceType = 'asphalt';
    if (absLat <= halfRoad - 0.15) {
      surface = 'asphalt';
    } else if (absLat <= kerbEdge) {
      const onKerb =
        (lateralOffset < 0 && s.hasKerbLeft) ||
        (lateralOffset > 0 && s.hasKerbRight);
      surface = onKerb ? 'kerb' : absLat <= halfRoad + 0.35 ? 'asphalt' : 'runoff';
    } else if (absLat <= runoffEdge) {
      const onGravel =
        (lateralOffset < 0 && s.hasGravelLeft) ||
        (lateralOffset > 0 && s.hasGravelRight);
      surface = onGravel ? 'gravel' : 'runoff';
    } else {
      const onGravel =
        (lateralOffset < 0 && s.hasGravelLeft) ||
        (lateralOffset > 0 && s.hasGravelRight);
      surface = onGravel && absLat <= CONFIG.track.barrierHalfWidth - 0.2 ? 'gravel' : 'grass';
    }

    return {
      t: s.t,
      index: bestIdx,
      lateralOffset,
      surface,
      tx: s.tx,
      tz: s.tz,
      rx: s.rx,
      rz: s.rz,
      px: s.x,
      py: s.y,
      pz: s.z,
      curvature: s.curvature,
    };
  }

  /**
   * Returns maximum absolute curvature ahead between [startDist, startDist + length].
   */
  getUpcomingCurvature(t: number, startDist: number, windowDist: number): { maxAbs: number; signedAtPeak: number } {
    const startT = wrapT(t + startDist / this.totalLength);
    const steps = Math.max(4, Math.ceil(windowDist / 6));
    const dt = windowDist / this.totalLength / steps;
    let maxAbs = 0;
    let signedAtPeak = 0;
    for (let i = 0; i <= steps; i++) {
      const s = this.getSampleAtT(startT + i * dt);
      if (s.absCurvature > maxAbs) {
        maxAbs = s.absCurvature;
        signedAtPeak = s.curvature;
      }
    }
    return { maxAbs, signedAtPeak };
  }
}
