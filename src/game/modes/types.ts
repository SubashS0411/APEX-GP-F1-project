import type { CircuitId } from '../track/circuits';

export type GameModeId =
  | 'quick_race'
  | 'championship'
  | 'time_trial'
  | 'elimination'
  | 'drift_challenge'
  | 'daily_challenge';

export interface ArcadeRulesConfig {
  enabled: boolean; // Off by default (Simulation remains main style)
  driftMiniTurbo: boolean;
  perfectStartBonus: boolean;
  slipstreamMeter: boolean;
}

export interface RaceEventsConfig {
  enableYellowFlags: boolean;
  enableSafetyCar: boolean;
  enableDebris: boolean;
}

export interface DriftLeaderboardEntry {
  date: string;
  circuitId: CircuitId;
  score: number;
  maxCombo: number;
}

export interface ModeHudSnapshot {
  mode: GameModeId;
  arcadeEnabled: boolean;
  slipstreamMeter: number; // 0..1
  driftScore: number;
  driftCombo: number;
  driftAngleDeg: number;
  eliminatedIds: string[];
  yellowFlagActive: boolean;
  safetyCarActive: boolean;
  ghostDeltaSeconds: number | null;
  dailyTitle: string | null;
  dailyCompleted: boolean;
}

export const DEFAULT_ARCADE_RULES: ArcadeRulesConfig = {
  enabled: false,
  driftMiniTurbo: true,
  perfectStartBonus: true,
  slipstreamMeter: true,
};

export const DEFAULT_RACE_EVENTS: RaceEventsConfig = {
  enableYellowFlags: true,
  enableSafetyCar: false,
  enableDebris: false,
};
