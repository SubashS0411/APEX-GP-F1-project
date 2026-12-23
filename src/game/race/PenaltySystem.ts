import { AI_CONFIG } from '../ai/aiConfig';
import { CONFIG } from '../config';
import type { RaceToast } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';

interface DriverPenaltyState {
  warnings: number;
  penaltySeconds: number;
  lastWarningTime: number;
  offTrackLatched: boolean;
  lastCollisionPenaltyTime: number;
}

/**
 * Light motorsport penalty system:
 * - Track-limits warnings (all four wheels outside white lines), debounced per excursion
 * - Time penalty after 3 warnings (+5s per 3 warnings)
 * - Time penalty for causing a high-closing-speed rear collision
 */
export class PenaltySystem {
  private readonly records = new Map<string, DriverPenaltyState>();

  reset(): void {
    this.records.clear();
  }

  private getOrCreate(id: string): DriverPenaltyState {
    let rec = this.records.get(id);
    if (!rec) {
      rec = {
        warnings: 0,
        penaltySeconds: 0,
        lastWarningTime: -99,
        offTrackLatched: false,
        lastCollisionPenaltyTime: -99,
      };
      this.records.set(id, rec);
    }
    return rec;
  }

  getWarnings(id: string): number {
    return this.records.get(id)?.warnings ?? 0;
  }

  getPenaltySeconds(id: string): number {
    return this.records.get(id)?.penaltySeconds ?? 0;
  }

  addTimePenalty(id: string, seconds: number): void {
    const rec = this.getOrCreate(id);
    rec.penaltySeconds += Math.max(0, seconds);
  }

  /**
   * Checks whether all 4 wheels left the white lines at speed.
   */
  updateTrackLimits(
    car: Vehicle,
    raceTime: number,
    emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void
  ): void {
    const cfg = AI_CONFIG.penalties;
    const rec = this.getOrCreate(car.config.id);
    const edgeThreshold = CONFIG.track.roadWidth * 0.5 + cfg.fourWheelsMargin;
    const outside =
      Math.abs(car.physics.lateralOffset) > edgeThreshold &&
      car.physics.speed > 18 &&
      (car.physics.surface === 'runoff' || car.physics.surface === 'grass' || car.physics.surface === 'gravel');

    if (outside && !rec.offTrackLatched) {
      if (raceTime - rec.lastWarningTime >= cfg.warningCooldownSeconds) {
        rec.offTrackLatched = true;
        rec.lastWarningTime = raceTime;
        rec.warnings += 1;

        if (rec.warnings % cfg.warningsBeforePenalty === 0) {
          rec.penaltySeconds += cfg.trackLimitPenaltySeconds;
          if (car.config.isPlayer && emitToast) {
            emitToast(
              `+${cfg.trackLimitPenaltySeconds.toFixed(0)}s TIME PENALTY`,
              `Track limits (${rec.warnings} warnings)`,
              'red'
            );
          }
        } else if (car.config.isPlayer && emitToast) {
          emitToast(
            'TRACK LIMITS',
            `Warning ${rec.warnings}/${cfg.warningsBeforePenalty}`,
            'amber'
          );
        }
      }
    } else if (!outside && Math.abs(car.physics.lateralOffset) < CONFIG.track.roadWidth * 0.5) {
      rec.offTrackLatched = false;
    }
  }

  /**
   * Issues a collision penalty to the rear aggressor on a severe nose-to-tail shunt.
   */
  recordRearCollisionPenalty(
    aggressorCar: Vehicle,
    victimCar: Vehicle,
    raceTime: number,
    emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void
  ): void {
    const cfg = AI_CONFIG.penalties;
    const rec = this.getOrCreate(aggressorCar.config.id);
    if (raceTime - rec.lastCollisionPenaltyTime < 3.5) return;
    rec.lastCollisionPenaltyTime = raceTime;
    rec.penaltySeconds += cfg.collisionPenaltySeconds;

    if (aggressorCar.config.isPlayer && emitToast) {
      emitToast(
        `+${cfg.collisionPenaltySeconds.toFixed(0)}s TIME PENALTY`,
        `Causing collision with ${victimCar.config.code}`,
        'red'
      );
    } else if (victimCar.config.isPlayer && emitToast) {
      emitToast(
        `PENALTY: ${aggressorCar.config.code}`,
        `+${cfg.collisionPenaltySeconds.toFixed(0)}s causing collision`,
        'cyan'
      );
    }
  }
}
