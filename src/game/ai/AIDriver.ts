import { CONFIG } from '../config';
import type { TrackGenerator } from '../track/TrackGenerator';
import type { InputState } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Steering & pace controller for AI racers (and post-finish cool-down lap autopilot).
 * Obeys the exact same VehiclePhysics as the player car.
 */
export class AIDriver {
  computeInput(
    car: Vehicle,
    allCars: Vehicle[],
    playerCar: Vehicle,
    track: TrackGenerator,
    elapsedSeconds: number,
    isCooldown = false
  ): { input: InputState; paceMultiplier: number } {
    const cfg = CONFIG.ai;
    const t = car.physics.trackT;

    // Slight evolving lateral line offset per car & lap so cars don't form a static train
    const wave = Math.sin(elapsedSeconds * 0.28 + car.config.number * 1.7 + car.progress.lap * 0.9) * 1.65;
    let targetLat = car.config.aiLineBias + wave;

    // Simple avoidance & overtaking around cars directly ahead
    let mustBrakeForCar = false;
    const fx = Math.sin(car.physics.heading);
    const fz = Math.cos(car.physics.heading);
    const rx = Math.cos(car.physics.heading);
    const rz = -Math.sin(car.physics.heading);

    for (const other of allCars) {
      if (other === car) continue;
      const dx = other.physics.x - car.physics.x;
      const dz = other.physics.z - car.physics.z;
      const forwardDist = dx * fx + dz * fz;
      const lateralDist = dx * rx + dz * rz;

      if (forwardDist > 2.2 && forwardDist < cfg.avoidanceDistance && Math.abs(lateralDist) < 2.9) {
        // Steer to the side with more room
        const dodgeDir = other.physics.lateralOffset >= 0 ? -1 : 1;
        targetLat = Math.max(-5.2, Math.min(5.2, targetLat + dodgeDir * cfg.avoidanceLateralOffset));
        if (forwardDist < 6.8 && Math.abs(lateralDist) < 2.1 && car.physics.speed > other.physics.speed + 2) {
          mustBrakeForCar = true;
        }
      }
    }

    targetLat = Math.max(-4.8, Math.min(4.8, targetLat));

    // Aim at a point ahead on the spline with target lateral offset
    const lookT = (t + cfg.lookAheadShort / track.totalLength) % 1;
    const targetPt = track.getPointAt(lookT, targetLat, 0);
    const desiredHeading = Math.atan2(targetPt.x - car.physics.x, targetPt.z - car.physics.z);
    const angleErr = normalizeAngle(desiredHeading - car.physics.heading);

    // Look ahead at upcoming corner curvature to calculate realistic cornering target speed
    const nearCurv = track.getUpcomingCurvature(t, 8, cfg.lookAheadCurvature);
    const farCurv = track.getUpcomingCurvature(t, 28, cfg.lookAheadBraking);
    const peakCurv = Math.max(nearCurv.maxAbs, farCurv.maxAbs * 0.85);

    let targetSpeed: number = CONFIG.vehicle.maxSpeed;
    if (isCooldown) {
      targetSpeed = 36;
    } else if (peakCurv > 0.0025) {
      // v_max = sqrt(a_lat / curvature)
      targetSpeed = Math.min(targetSpeed, Math.sqrt(cfg.lateralGripBudget / peakCurv));
    }

    // Small realistic braking/apex wobble based on driver mistake rate
    const mistakeWave = Math.sin(elapsedSeconds * 0.75 + car.config.number * 2.3);
    if (!isCooldown && mistakeWave > 1 - car.config.aiMistakeRate * 0.6) {
      targetSpeed *= 0.91;
    }

    // Mild rubber-banding so race stays exciting without unfair teleporting
    let paceMultiplier = isCooldown ? 0.6 : car.config.aiSkill;
    if (!isCooldown && !car.config.isPlayer) {
      const progressGap = playerCar.progress.raceScore - car.progress.raceScore;
      const rb = Math.max(-cfg.rubberBandMaxSlow, Math.min(cfg.rubberBandMaxBoost, progressGap * 0.14));
      paceMultiplier += rb;
    }

    const scaledTarget = targetSpeed * paceMultiplier;
    const speedErr = scaledTarget - car.physics.forwardSpeed;

    const steeringDeadzone = 0.035;
    const left = angleErr > steeringDeadzone;
    const right = angleErr < -steeringDeadzone;
    const throttle = !mustBrakeForCar && speedErr > -2.5;
    const brake = mustBrakeForCar || speedErr < -6.5;
    const boost =
      !isCooldown &&
      peakCurv < 0.0055 &&
      Math.abs(angleErr) < 0.09 &&
      car.physics.boostEnergy > 0.45 &&
      car.progress.raceScore < playerCar.progress.raceScore + 0.08;

    return {
      input: {
        throttle,
        brake,
        left,
        right,
        handbrake: false,
        boost,
      },
      paceMultiplier,
    };
  }

  /**
   * Respawns stuck AI cars cleanly back on the racing line after stuckRespawnSeconds.
   */
  checkStuckRecovery(car: Vehicle, track: TrackGenerator, dt: number): void {
    if (car.config.isPlayer) return;
    if (car.physics.speed < CONFIG.ai.stuckSpeedThreshold) {
      car.stuckTimer += dt;
      if (car.stuckTimer >= CONFIG.ai.stuckRespawnSeconds) {
        const s = track.getSampleAtT(car.physics.trackT);
        const heading = Math.atan2(s.tx, s.tz);
        car.resetToPose(s.x, s.y, s.z, heading, s.t);
      }
    } else {
      car.stuckTimer = 0;
    }
  }
}
