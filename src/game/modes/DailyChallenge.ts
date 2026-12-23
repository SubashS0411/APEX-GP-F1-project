import { createRng, hashSeed } from '../ambient/actors/pool';
import { CIRCUIT_LIST, type CircuitId } from '../track/circuits';

export interface DailyChallengeSpec {
  dateKey: string;
  circuitId: CircuitId;
  objectiveType: 'overtakes' | 'clean_finish' | 'target_lap';
  targetValue: number;
  title: string;
  rewardCredits: number;
}

const DAILY_DONE_KEY = 'apex_gp_daily_done_v1';

export function getTodayDateKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallenge(dateKey = getTodayDateKey()): DailyChallengeSpec {
  const rng = createRng(hashSeed(dateKey, 2026));
  const circuit = CIRCUIT_LIST[Math.floor(rng() * CIRCUIT_LIST.length)];
  const pick = Math.floor(rng() * 3);
  if (pick === 0) {
    const target = 3 + Math.floor(rng() * 3); // 3..5 overtakes
    return {
      dateKey,
      circuitId: circuit.id,
      objectiveType: 'overtakes',
      targetValue: target,
      title: `Overtake ${target} cars at ${circuit.name}`,
      rewardCredits: 450,
    };
  }
  if (pick === 1) {
    return {
      dateKey,
      circuitId: circuit.id,
      objectiveType: 'clean_finish',
      targetValue: 0,
      title: `Finish with zero contact at ${circuit.name}`,
      rewardCredits: 500,
    };
  }
  const targetLap = Math.round((circuit.silverLapSeconds + 1.5) * 10) / 10;
  return {
    dateKey,
    circuitId: circuit.id,
    objectiveType: 'target_lap',
    targetValue: targetLap,
    title: `Beat ${targetLap.toFixed(1)}s lap at ${circuit.name}`,
    rewardCredits: 550,
  };
}

export function evaluateDailyChallenge(
  spec: DailyChallengeSpec,
  stats: { overtakes: number; collisions: number; bestLap: number | null; finished: boolean }
): boolean {
  if (!stats.finished) return false;
  if (spec.objectiveType === 'overtakes') return stats.overtakes >= spec.targetValue;
  if (spec.objectiveType === 'clean_finish') return stats.collisions === 0;
  return stats.bestLap !== null && stats.bestLap <= spec.targetValue;
}

export function isDailyCompleted(dateKey = getTodayDateKey()): boolean {
  try {
    return localStorage.getItem(DAILY_DONE_KEY) === dateKey;
  } catch {
    return false;
  }
}

export function markDailyCompleted(dateKey = getTodayDateKey()): void {
  try {
    localStorage.setItem(DAILY_DONE_KEY, dateKey);
  } catch {
    // ignore
  }
}
