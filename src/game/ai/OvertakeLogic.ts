import type { TrackGenerator } from '../track/TrackGenerator';
import type { AIState } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import { AI_CONFIG } from './aiConfig';
import type { ScaledPersonality } from './AIPersonality';

export interface OvertakeDecision {
  state: AIState;
  desiredLatOffset: number;
  lateBrakeBias: number;
  speedCapFactor: number;
  slipstreamStrength: number;
  drsAvailable: boolean;
  yieldApex: boolean;
}

/**
 * Evaluates overtaking, defending, slipstream, and DRS-style overtaking aid
 * for any car using the exact same rules for AI and player.
 */
export function evaluateSlipstreamAndDrs(
  car: Vehicle,
  allCars: Vehicle[],
  track: TrackGenerator,
  out: { slipstreamStrength: number; drsAvailable: boolean }
): void {
  const cfg = AI_CONFIG.overtake;
  out.slipstreamStrength = 0;
  out.drsAvailable = false;

  const speed = car.physics.forwardSpeed;
  if (speed < 22) return;

  const fx = Math.sin(car.physics.heading);
  const fz = Math.cos(car.physics.heading);
  const rx = Math.cos(car.physics.heading);
  const rz = -Math.sin(car.physics.heading);

  const sHere = track.getSampleAtT(car.physics.trackT);
  const isDrsStraight = sHere.absCurvature < cfg.drsCurvatureLimit;

  let bestSlip = 0;
  let drs = false;

  for (let i = 0; i < allCars.length; i++) {
    const other = allCars[i];
    if (other === car) continue;

    const dx = other.physics.x - car.physics.x;
    const dz = other.physics.z - car.physics.z;
    const fwd = dx * fx + dz * fz;
    if (fwd < 3.0 || fwd > cfg.slipstreamRange) continue;

    const lat = Math.abs(dx * rx + dz * rz);
    if (lat <= cfg.slipstreamHalfWidth) {
      const strength = 1 - (fwd - 3.0) / (cfg.slipstreamRange - 3.0);
      if (strength > bestSlip) bestSlip = strength;
    }

    if (cfg.enableDrsAid && isDrsStraight) {
      const timeGap = fwd / Math.max(20, speed);
      if (timeGap <= cfg.drsGapSeconds) {
        drs = true;
      }
    }
  }

  out.slipstreamStrength = bestSlip;
  out.drsAvailable = drs;
}

export class OvertakeLogic {
  private readonly slipScratch = { slipstreamStrength: 0, drsAvailable: false };

  /**
   * Updates the 5-state tactical overtaking FSM for a single AI car.
   * Zero allocations via caller-provided `out` object.
   */
  decide(
    car: Vehicle,
    allCars: Vehicle[],
    track: TrackGenerator,
    personality: ScaledPersonality,
    lapOneCaution: boolean,
    out: OvertakeDecision
  ): void {
    const cfg = AI_CONFIG.overtake;

    evaluateSlipstreamAndDrs(car, allCars, track, this.slipScratch);
    out.slipstreamStrength = this.slipScratch.slipstreamStrength;
    out.drsAvailable = this.slipScratch.drsAvailable;
    out.lateBrakeBias = 1.0;
    out.speedCapFactor = 1.0;
    out.yieldApex = false;

    // Recover state takes priority when far off-track or facing wrong way
    if (car.physics.surface === 'gravel' || car.physics.surface === 'grass' || car.progress.wrongWay) {
      out.state = 'RECOVER';
      out.desiredLatOffset = 0;
      out.speedCapFactor = 0.78;
      car.aiDefenseCommitted = false;
      return;
    }

    const fx = Math.sin(car.physics.heading);
    const fz = Math.cos(car.physics.heading);
    const rx = Math.cos(car.physics.heading);
    const rz = -Math.sin(car.physics.heading);

    // Find closest car ahead, alongside, and behind
    let aheadCar: Vehicle | null = null;
    let aheadFwd = Infinity;
    let aheadLat = 0;

    let behindCar: Vehicle | null = null;
    let behindDist = Infinity;

    let sideCar: Vehicle | null = null;
    let sideLat = 0;

    for (let i = 0; i < allCars.length; i++) {
      const other = allCars[i];
      if (other === car) continue;

      const dx = other.physics.x - car.physics.x;
      const dz = other.physics.z - car.physics.z;
      const fwd = dx * fx + dz * fz;
      const lat = dx * rx + dz * rz;

      // Side-by-side awareness prevents ramming through corners
      if (Math.abs(fwd) <= cfg.alongsideRange && Math.abs(lat) < 4.2) {
        if (!sideCar || Math.abs(lat) < Math.abs(sideLat)) {
          sideCar = other;
          sideLat = lat;
        }
      }

      if (fwd > 2.0 && fwd < cfg.detectRange && Math.abs(lat) < cfg.coneHalfWidth + 1.4) {
        if (fwd < aheadFwd) {
          aheadFwd = fwd;
          aheadLat = lat;
          aheadCar = other;
        }
      } else if (fwd < -2.2 && -fwd < cfg.defendRange && Math.abs(lat) < 4.6) {
        const d = -fwd;
        if (d < behindDist) {
          behindDist = d;
          behindCar = other;
        }
      }
    }

    // Upcoming corner direction decides which side is the inside overtaking line
    const upcoming = track.getUpcomingCurvature(car.physics.trackT, 12, 52);
    const insideSign = upcoming.maxAbs > 0.004 ? Math.sign(upcoming.signedAtPeak) : 0;

    // Default clean racing line
    out.state = 'FOLLOW';
    out.desiredLatOffset = 0;

    // Respect side-by-side car with at least one car-width spacing
    if (sideCar) {
      const pushDir = sideLat >= 0 ? -1 : 1;
      out.desiredLatOffset = pushDir * cfg.sideBySideSpacing;
      // If attacker is clearly alongside into corner, yield the apex cleanly
      if (upcoming.maxAbs > 0.007 && Math.sign(sideLat) === insideSign) {
        out.yieldApex = true;
        out.speedCapFactor = 0.94;
      }
      out.state = 'OVERTAKING';
      if (car.physics.forwardSpeed > 25) {
        out.lateBrakeBias = 1.0 + personality.effectiveAggression * 0.04;
      }
      return;
    }

    // Evaluate offensive overtake maneuver against car ahead
    if (aheadCar && !lapOneCaution) {
      const closing = car.physics.forwardSpeed - aheadCar.physics.forwardSpeed;
      const faster = closing > -1.2 || personality.effectiveAggression > 0.72;

      if (aheadFwd <= cfg.commitRange && faster) {
        // Choose inside if upcoming corner exists and clear, otherwise pick wider open gap
        let passSide = insideSign !== 0 ? insideSign : aheadCar.physics.lateralOffset >= 0 ? -1 : 1;
        // Abort side choice if blocked by edge barrier
        const targetAbsCheck = Math.abs(aheadCar.physics.lateralOffset + passSide * cfg.sideBySideSpacing);
        if (targetAbsCheck > 5.8) {
          passSide = -passSide;
        }
        out.state = 'OVERTAKING';
        out.desiredLatOffset = passSide * (cfg.sideBySideSpacing + 0.55);
        out.lateBrakeBias = 1.0 + personality.effectiveAggression * 0.045;
        car.aiDefenseCommitted = false;
        return;
      }

      if (aheadFwd <= cfg.prepareRange) {
        out.state = 'PREPARE_OVERTAKE';
        const peekSide = insideSign !== 0 ? insideSign : aheadLat >= 0 ? -1 : 1;
        out.desiredLatOffset = peekSide * 1.45;
        if (aheadFwd < 8.5 && closing > 3.5) {
          // Avoid nose-to-tail punt if gap closes suddenly before moving clear
          out.speedCapFactor = 0.88;
        }
        return;
      }
    } else if (aheadCar && lapOneCaution) {
      // Safe Lap 1 Turn 1 discipline: hold clean gap, avoid pile-ups
      if (aheadFwd < 12.0) {
        out.speedCapFactor = 0.84;
      }
      out.desiredLatOffset = aheadLat >= 0 ? -1.4 : 1.4;
      return;
    }

    // Evaluate one-move defensive inside cover (no erratic weaving!)
    if (behindCar && personality.effectiveDefense > 0.45 && upcoming.maxAbs > 0.0055) {
      const closing = behindCar.physics.forwardSpeed - car.physics.forwardSpeed;
      if (closing > -1.0 && !car.aiDefenseCommitted) {
        car.aiDefenseCommitted = true;
        car.aiDefenseSide = insideSign !== 0 ? insideSign : behindCar.physics.lateralOffset >= 0 ? 1 : -1;
      }
      if (car.aiDefenseCommitted) {
        out.state = 'DEFENDING';
        out.desiredLatOffset = car.aiDefenseSide * Math.min(cfg.defendMaxOffset, AI_CONFIG.racingLine.altLineOffset);
      }
      return;
    }

    car.aiDefenseCommitted = false;
  }
}
