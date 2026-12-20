import type { TyreCompound } from '../config';

export interface CompoundSpec {
  id: TyreCompound;
  label: string;
  color: string;
  /** Base dry lateral grip multiplier. */
  dryGrip: number;
  /** Base wet lateral grip multiplier (when trackWetness = 1). */
  wetGrip: number;
  /** Peak dry pace factor (subtle acceleration/corner speed edge for softer compounds). */
  dryPace: number;
  /** Relative wear rate multiplier (1.0 = Medium baseline). */
  wearRate: number;
  /** Wear rate when running on dry asphalt with wet tyres (overheats quickly). */
  dryOverheatWearMult: number;
}

export const COMPOUND_ORDER: readonly TyreCompound[] = ['S', 'M', 'H', 'W'] as const;

export const COMPOUND_SPECS: Record<TyreCompound, CompoundSpec> = {
  S: {
    id: 'S',
    label: 'Soft',
    color: '#FF2A2A',
    dryGrip: 1.045,
    wetGrip: 0.56,
    dryPace: 1.022,
    wearRate: 1.62,
    dryOverheatWearMult: 1.0,
  },
  M: {
    id: 'M',
    label: 'Medium',
    color: '#FFD000',
    dryGrip: 1.0,
    wetGrip: 0.63,
    dryPace: 1.0,
    wearRate: 1.0,
    dryOverheatWearMult: 1.0,
  },
  H: {
    id: 'H',
    label: 'Hard',
    color: '#F4F6F9',
    dryGrip: 0.962,
    wetGrip: 0.66,
    dryPace: 0.982,
    wearRate: 0.62,
    dryOverheatWearMult: 1.0,
  },
  W: {
    id: 'W',
    label: 'Wet',
    color: '#38BDF8',
    dryGrip: 0.90,
    wetGrip: 0.97,
    dryPace: 0.968,
    wearRate: 0.95,
    dryOverheatWearMult: 2.15,
  },
};

export function getNextCompound(current: TyreCompound): TyreCompound {
  const idx = COMPOUND_ORDER.indexOf(current);
  return COMPOUND_ORDER[(idx + 1) % COMPOUND_ORDER.length];
}

/**
 * Advances tyre health (100 -> 0) over simulation step dt.
 * Soft compounds wear faster; drifting, kerbs, and off-track accelerate wear.
 * Wet tyres wear rapidly on dry tracks; rain cools slicks slightly.
 */
export function stepTyreWear(
  health: number,
  compound: TyreCompound,
  dt: number,
  speed: number,
  isDrifting: boolean,
  isOffTrack: boolean,
  isKerb: boolean,
  trackWetness: number,
  totalLaps: number
): number {
  if (speed < 3 || health <= 0) return Math.max(0, health);
  const spec = COMPOUND_SPECS[compound];

  // Scale base wear so a 3-lap race encourages strategy on Softs, while 5-8 laps reward pitting
  const lapScale = totalLaps <= 3 ? 1.15 : totalLaps <= 5 ? 0.85 : 0.62;
  const basePerSec = 0.52 * spec.wearRate * lapScale;
  const speedFactor = Math.min(1.6, speed / 52);
  const driftMult = isDrifting ? 2.4 : 1.0;
  const surfaceMult = isOffTrack ? 1.75 : isKerb ? 1.2 : 1.0;

  // Wet tyres degrade fast when dry; dry tyres stay slightly cooler when damp
  let thermalMult = 1.0;
  if (compound === 'W') {
    thermalMult = trackWetness < 0.25 ? spec.dryOverheatWearMult : 0.88;
  } else {
    thermalMult = trackWetness > 0.35 ? 0.86 : 1.0;
  }

  const loss = basePerSec * speedFactor * driftMult * surfaceMult * thermalMult * dt;
  return Math.max(0, health - loss);
}

/**
 * Computes effective tyre grip multiplier combining compound, wear cliff, and track wetness.
 */
export function getTyreGripMultiplier(
  compound: TyreCompound,
  health: number,
  trackWetness: number
): number {
  const spec = COMPOUND_SPECS[compound];
  const wet = Math.max(0, Math.min(1, trackWetness));

  // Blend dry and wet grip linearly across track wetness
  const weatherGrip = spec.dryGrip + (spec.wetGrip - spec.dryGrip) * wet;

  // Wear curve: mild drop from 100->30%, steeper "cliff" below 30%
  const h = Math.max(0, Math.min(100, health)) / 100;
  let wearMult = 1.0;
  if (h >= 0.3) {
    wearMult = 0.90 + 0.10 * ((h - 0.3) / 0.7);
  } else {
    const cliff = h / 0.3;
    wearMult = 0.64 + 0.26 * (cliff * cliff);
  }

  return weatherGrip * wearMult;
}

/**
 * Subtle longitudinal pace bonus/penalty from compound + wear.
 */
export function getTyrePaceMultiplier(
  compound: TyreCompound,
  health: number,
  trackWetness: number
): number {
  const spec = COMPOUND_SPECS[compound];
  const wet = Math.max(0, Math.min(1, trackWetness));
  const base = spec.dryPace + (compound === 'W' ? 0.045 * wet : -0.055 * wet);
  const h = Math.max(0, Math.min(100, health)) / 100;
  const wearPenalty = h < 0.25 ? (0.25 - h) * 0.28 : 0;
  return Math.max(0.76, base - wearPenalty);
}
