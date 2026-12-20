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
  targetCode: string | null;
  overtakeSide: -1 | 0 | 1;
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
    out.targetCode = null;
    out.overtakeSide = 0;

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
      out.targetCode = sideCar.config.code;
      out.overtakeSide = (pushDir as -1 | 1);
      if (car.physics.forwardSpeed > 25) {
        out.lateBrakeBias = 1.0 + personality.effectiveAggression * 0.04;
      }
      return;
    }

    // Check multi-car clearance for a target lateral offset relative to the car ahead
    const isLaneClear = (targetOffset: number, skipCar: Vehicle | null): boolean => {
      for (let i = 0; i < allCars.length; i++) {
        const other = allCars[i];
        if (other === car || other === skipCar) continue;
        const dx = other.physics.x - car.physics.x;
        const dz = other.physics.z - car.physics.z;
        const fwd = dx * fx + dz * fz;
        if (fwd < -5.5 || fwd > cfg.prepareRange) continue;
        const otherOffset = other.physics.lateralOffset;
        if (Math.abs(otherOffset - targetOffset) < cfg.sideBySideSpacing) {
          return false;
        }
      }
      return true;
    };

    // Release one-move defense lock cleanly once out of the corner onto the next straight
    if (upcoming.maxAbs < 0.0038) {
      car.aiDefenseCommitted = false;
    }

    // Evaluate offensive overtake maneuver against car ahead
    if (aheadCar && !lapOneCaution) {
      const closing = car.physics.forwardSpeed - aheadCar.physics.forwardSpeed;
      const faster = closing > -1.2 || personality.effectiveAggression > 0.72;

      if (aheadFwd <= cfg.commitRange && faster) {
        // Choose inside if upcoming corner exists, otherwise pick wider open gap
        const preferredSide = insideSign !== 0 ? insideSign : aheadCar.physics.lateralOffset >= 0 ? -1 : 1;
        const altSide = -preferredSide;
        const prefLat = aheadCar.physics.lateralOffset + preferredSide * (cfg.sideBySideSpacing + 0.35);
        const altLat = aheadCar.physics.lateralOffset + altSide * (cfg.sideBySideSpacing + 0.35);

        let chosenSide: number | null = null;
        if (Math.abs(prefLat) <= 5.8 && isLaneClear(prefLat, aheadCar)) {
          chosenSide = preferredSide;
        } else if (Math.abs(altLat) <= 5.8 && isLaneClear(altLat, aheadCar)) {
          chosenSide = altSide;
        }

        if (chosenSide !== null) {
          out.state = 'OVERTAKING';
          out.desiredLatOffset = chosenSide * (cfg.sideBySideSpacing + 0.55);
          out.lateBrakeBias = 1.0 + personality.effectiveAggression * 0.045;
          out.targetCode = aheadCar.config.code;
          out.overtakeSide = (chosenSide as -1 | 1);
          car.aiDefenseCommitted = false;
          return;
        }

        // Clean abort back to FOLLOW when both sides are blocked
        out.state = 'FOLLOW';
        out.desiredLatOffset = 0;
        if (aheadFwd < 11.0 && closing > 1.5) {
          out.speedCapFactor = 0.85;
        }
        return;
      }

      if (aheadFwd <= cfg.prepareRange) {
        out.state = 'PREPARE_OVERTAKE';
        const peekSide = insideSign !== 0 ? insideSign : aheadLat >= 0 ? -1 : 1;
        const peekLat = aheadCar.physics.lateralOffset + peekSide * 1.45;
        if (Math.abs(peekLat) <= 5.6 && isLaneClear(peekLat, aheadCar)) {
          out.desiredLatOffset = peekSide * 1.45;
          out.overtakeSide = (peekSide as -1 | 1);
        } else {
          out.desiredLatOffset = 0;
          out.overtakeSide = 0;
        }
        out.targetCode = aheadCar.config.code;
        if (aheadFwd < 9.5 && closing > 3.2) {
          // Avoid nose-to-tail punt if gap closes suddenly before moving clear
          out.speedCapFactor = 0.87;
        }
        return;
      }
    } else if (aheadCar && lapOneCaution) {
      // Safe Lap 1 Turn 1 discipline: hold staggered gap, avoid pile-ups
      if (aheadFwd < 15.0) {
        out.speedCapFactor = aheadFwd < 9.0 ? 0.78 : 0.86;
      }
      const staggerSide = aheadLat >= 0 ? -1.45 : 1.45;
      out.desiredLatOffset = Math.abs(car.physics.lateralOffset + staggerSide) < 5.2 ? staggerSide : 0;
      out.targetCode = aheadCar.config.code;
      out.overtakeSide = 0;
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
        out.targetCode = behindCar.config.code;
        out.overtakeSide = (car.aiDefenseSide as -1 | 0 | 1);
      }
      return;
    }

    car.aiDefenseCommitted = false;
  }
}
