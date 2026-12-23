import type { CircuitId } from '../track/circuits';
import type { DriftLeaderboardEntry } from './types';

const DRIFT_BOARD_KEY = 'apex_gp_drift_leaderboard_v1';

export class ModeEngine {
  // Elimination state
  eliminatedIds = new Set<string>();
  lastEliminationLap = 0;

  // Drift Challenge state
  driftScore = 0;
  driftCombo = 1;
  maxDriftCombo = 1;
  driftTimer = 0;
  driftAngleDeg = 0;

  // Arcade Rules state (only active when arcadeRules.enabled === true)
  arcadeDriftCharge = 0;
  arcadeMiniTurboTimer = 0;
  arcadePerfectStartReady = false;
  arcadePerfectStartBonusTimer = 0;
  slipstreamMeter = 0;

  // Optional Race Events state
  yellowFlagTimer = 0;
  safetyCarTimer = 0;

  reset(): void {
    this.eliminatedIds.clear();
    this.lastEliminationLap = 0;
    this.driftScore = 0;
    this.driftCombo = 1;
    this.maxDriftCombo = 1;
    this.driftTimer = 0;
    this.driftAngleDeg = 0;
    this.arcadeDriftCharge = 0;
    this.arcadeMiniTurboTimer = 0;
    this.arcadePerfectStartReady = false;
    this.arcadePerfectStartBonusTimer = 0;
    this.slipstreamMeter = 0;
    this.yellowFlagTimer = 0;
    this.safetyCarTimer = 0;
  }

  /** Tracks drift scoring angle × speed × combo multiplier. */
  stepDriftScore(dt: number, slipAngleRad: number, speedMs: number, isDrifting: boolean): void {
    const absDeg = Math.min(75, Math.abs((slipAngleRad * 180) / Math.PI));
    this.driftAngleDeg = Math.round(absDeg);
    if (isDrifting && speedMs > 12 && absDeg > 6) {
      this.driftTimer += dt;
      this.driftCombo = Math.min(8, 1 + Math.floor(this.driftTimer / 1.5));
      this.maxDriftCombo = Math.max(this.maxDriftCombo, this.driftCombo);
      const pts = absDeg * speedMs * 0.42 * this.driftCombo * dt;
      this.driftScore += pts;
    } else if (this.driftTimer > 0) {
      this.driftTimer = Math.max(0, this.driftTimer - dt * 1.4);
      if (this.driftTimer === 0) this.driftCombo = 1;
    }
  }

  /**
   * Optional ARCADE RULES helper:
   * - Charges drift mini-turbo while sliding and releases a short speed boost on exit.
   * - Rewards rev timing at countdown lights-out with a perfect-start boost.
   * - Fills slipstream meter behind rivals.
   */
  stepArcade(
    dt: number,
    enabled: boolean,
    isDrifting: boolean,
    slipstreamActive: boolean,
    driftMiniTurboOn: boolean,
    slipstreamMeterOn: boolean
  ): number {
    if (!enabled) {
      this.arcadeDriftCharge = 0;
      this.arcadeMiniTurboTimer = 0;
      this.arcadePerfectStartBonusTimer = 0;
      this.slipstreamMeter = 0;
      return 1.0;
    }

    let bonus = 1.0;
    if (driftMiniTurboOn) {
      if (isDrifting) {
        this.arcadeDriftCharge = Math.min(1.2, this.arcadeDriftCharge + dt * 0.9);
      } else if (this.arcadeDriftCharge >= 0.45) {
        this.arcadeMiniTurboTimer = Math.min(1.3, this.arcadeDriftCharge);
        this.arcadeDriftCharge = 0;
      } else {
        this.arcadeDriftCharge = Math.max(0, this.arcadeDriftCharge - dt * 0.8);
      }
      if (this.arcadeMiniTurboTimer > 0) {
        this.arcadeMiniTurboTimer = Math.max(0, this.arcadeMiniTurboTimer - dt);
        bonus += 0.085;
      }
    }

    if (this.arcadePerfectStartBonusTimer > 0) {
      this.arcadePerfectStartBonusTimer = Math.max(0, this.arcadePerfectStartBonusTimer - dt);
      bonus += 0.095;
    }

    if (slipstreamMeterOn) {
      if (slipstreamActive) {
        this.slipstreamMeter = Math.min(1, this.slipstreamMeter + dt * 0.45);
      } else {
        this.slipstreamMeter = Math.max(0, this.slipstreamMeter - dt * 0.25);
      }
      if (this.slipstreamMeter > 0.7) {
        bonus += 0.04;
      }
    }

    return bonus;
  }

  evaluatePerfectStart(rpmRatio: number, enabled: boolean): boolean {
    if (!enabled) return false;
    if (rpmRatio >= 0.58 && rpmRatio <= 0.88) {
      this.arcadePerfectStartBonusTimer = 1.6;
      return true;
    }
    return false;
  }

  triggerYellowFlag(enableSafetyCar: boolean): void {
    this.yellowFlagTimer = 6.0;
    if (enableSafetyCar) {
      this.safetyCarTimer = 8.0;
    }
  }

  stepEvents(dt: number): void {
    if (this.yellowFlagTimer > 0) this.yellowFlagTimer = Math.max(0, this.yellowFlagTimer - dt);
    if (this.safetyCarTimer > 0) this.safetyCarTimer = Math.max(0, this.safetyCarTimer - dt);
  }
}

export function loadDriftLeaderboard(): DriftLeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(DRIFT_BOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DriftLeaderboardEntry[];
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function saveDriftScore(circuitId: CircuitId, score: number, maxCombo: number): DriftLeaderboardEntry[] {
  const cleanScore = Math.round(score);
  if (cleanScore <= 0) return loadDriftLeaderboard();
  const next = [
    ...loadDriftLeaderboard(),
    {
      date: new Date().toISOString().slice(0, 10),
      circuitId,
      score: cleanScore,
      maxCombo,
    },
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  try {
    localStorage.setItem(DRIFT_BOARD_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
