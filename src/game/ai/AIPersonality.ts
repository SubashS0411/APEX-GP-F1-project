import { AI_CONFIG } from './aiConfig';
import type { DifficultyLevel } from '../types';

export type ApexVariant = 'early' | 'normal' | 'late';

export interface DriverPersonality {
  archetype: string;
  /** Base pace ratio (0.92..1.00 before difficulty scaling). */
  pace: number;
  /** Aggression in overtaking and braking duels (0..1). */
  aggression: number;
  /** Lap-to-lap consistency (0..1; higher = fewer errors). */
  consistency: number;
  /** Braking offset multiplier (< 1 = brakes earlier, > 1 = brakes later). */
  brakingOffset: number;
  /** Defensive inside-line skill (0..1). */
  defensiveSkill: number;
  /** Base probability of making a mistake during a check window. */
  mistakeChance: number;
  /** Decision reaction delay in seconds. */
  reactionTime: number;
  /** Preferred cornering apex style. */
  apexStyle: ApexVariant;
}

const ARCHETYPES: Record<string, DriverPersonality> = {
  // Core 3 distinct personalities requested + balanced variety for 7 AI grid
  'ai-1': {
    archetype: 'Aggressive',
    pace: 0.992,
    aggression: 0.92,
    consistency: 0.78,
    brakingOffset: 1.045,
    defensiveSkill: 0.86,
    mistakeChance: 0.24,
    reactionTime: 0.08,
    apexStyle: 'late',
  },
  'ai-2': {
    archetype: 'Consistent',
    pace: 0.972,
    aggression: 0.62,
    consistency: 0.94,
    brakingOffset: 1.0,
    defensiveSkill: 0.8,
    mistakeChance: 0.09,
    reactionTime: 0.11,
    apexStyle: 'normal',
  },
  'ai-3': {
    archetype: 'Cautious',
    pace: 0.935,
    aggression: 0.36,
    consistency: 0.89,
    brakingOffset: 0.94,
    defensiveSkill: 0.58,
    mistakeChance: 0.12,
    reactionTime: 0.16,
    apexStyle: 'early',
  },
  'ai-4': {
    archetype: 'LateBraker',
    pace: 1.0,
    aggression: 0.88,
    consistency: 0.82,
    brakingOffset: 1.06,
    defensiveSkill: 0.84,
    mistakeChance: 0.22,
    reactionTime: 0.075,
    apexStyle: 'late',
  },
  'ai-5': {
    archetype: 'Defender',
    pace: 0.964,
    aggression: 0.71,
    consistency: 0.91,
    brakingOffset: 0.985,
    defensiveSkill: 0.96,
    mistakeChance: 0.11,
    reactionTime: 0.1,
    apexStyle: 'normal',
  },
  'ai-6': {
    archetype: 'Opportunist',
    pace: 0.952,
    aggression: 0.76,
    consistency: 0.8,
    brakingOffset: 1.02,
    defensiveSkill: 0.7,
    mistakeChance: 0.18,
    reactionTime: 0.12,
    apexStyle: 'early',
  },
  'ai-7': {
    archetype: 'Smooth',
    pace: 0.922,
    aggression: 0.48,
    consistency: 0.85,
    brakingOffset: 0.955,
    defensiveSkill: 0.64,
    mistakeChance: 0.15,
    reactionTime: 0.14,
    apexStyle: 'normal',
  },
};

export interface ScaledPersonality extends DriverPersonality {
  effectivePace: number;
  effectiveAggression: number;
  effectiveMistakeChance: number;
  effectiveReactionTime: number;
  effectiveDefense: number;
}

export function getDriverPersonality(driverId: string, difficulty: DifficultyLevel): ScaledPersonality {
  const base = ARCHETYPES[driverId] ?? ARCHETYPES['ai-2'];
  const diff = AI_CONFIG.difficulties[difficulty];

  return {
    ...base,
    effectivePace: base.pace * diff.paceScale,
    effectiveAggression: Math.min(1.0, base.aggression * diff.aggressionScale),
    effectiveMistakeChance: Math.min(0.65, base.mistakeChance * diff.mistakeScale),
    effectiveReactionTime: Math.max(0.04, base.reactionTime * diff.reactionScale),
    effectiveDefense: Math.min(1.0, base.defensiveSkill * diff.defenseScale),
  };
}
