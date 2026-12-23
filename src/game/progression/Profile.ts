import { evaluateAchievements, type AchievementDef, type LastRaceMetrics } from './Achievements';
import { DEFAULT_CAR_ID } from './Cars';

export type UpgradeKey = 'engine' | 'aero' | 'brakes' | 'cooling';

export interface CosmeticItem {
  id: string;
  label: string;
  color: string;
  secondary?: string;
  cost: number;
}

export const LIVERY_CATALOG: readonly CosmeticItem[] = [
  { id: 'scuderia_red', label: 'Scuderia Red', color: '#D91A22', secondary: '#F5F6F8', cost: 0 },
  { id: 'apex_cyan', label: 'Apex Cyan', color: '#00A8C6', secondary: '#0E1116', cost: 400 },
  { id: 'solaris_gold', label: 'Solaris Gold', color: '#F2B705', secondary: '#181E2B', cost: 650 },
  { id: 'nord_silver', label: 'Nord Silver', color: '#BFC7D1', secondary: '#00D2BE', cost: 800 },
  { id: 'emerald_gp', label: 'Emerald GP', color: '#10B981', secondary: '#0F172A', cost: 1000 },
  { id: 'violet_apex', label: 'Violet Apex', color: '#8B5CF6', secondary: '#E879F9', cost: 1200 },
];

export const HELMET_CATALOG: readonly CosmeticItem[] = [
  { id: 'classic_white', label: 'Classic White', color: '#F7F7F7', cost: 0 },
  { id: 'neon_cyan', label: 'Neon Cyan', color: '#00E5FF', cost: 250 },
  { id: 'crimson_stripe', label: 'Crimson', color: '#FF2A2A', cost: 350 },
  { id: 'gold_champion', label: 'Champion Gold', color: '#FFD000', cost: 600 },
  { id: 'stealth_carbon', label: 'Stealth Carbon', color: '#1E293B', cost: 500 },
  { id: 'royal_purple', label: 'Purple Haze', color: '#A855F7', cost: 550 },
];

export const NUMBER_STYLES = ['classic', 'bold_italic', 'outline', 'retro'] as const;
export type NumberStyleId = (typeof NUMBER_STYLES)[number];

export const UPGRADE_COSTS = [350, 650, 1100] as const;

export interface PlayerProfile {
  version: 1;
  driverName: string;
  credits: number;
  xp: number;
  level: number;
  equippedLivery: string;
  equippedHelmet: string;
  equippedNumberStyle: NumberStyleId;
  equippedCarId: string;
  unlockedCars: string[];
  unlockedLiveries: string[];
  unlockedHelmets: string[];
  unlockedNumberStyles: NumberStyleId[];
  upgrades: Record<UpgradeKey, number>; // 0..3
  unlockedAchievements: string[];
  stats: {
    races: number;
    wins: number;
    podiums: number;
    overtakes: number;
    fastestLaps: number;
    cleanRaces: number;
    bestDriftScore: number;
    bestLapByCircuit: Record<string, number>;
  };
}

const PROFILE_KEY = 'apex_gp_profile_v1';

export function createDefaultProfile(): PlayerProfile {
  return {
    version: 1,
    driverName: 'V. ROSSI',
    credits: 500,
    xp: 0,
    level: 1,
    equippedLivery: 'scuderia_red',
    equippedHelmet: 'classic_white',
    equippedNumberStyle: 'classic',
    equippedCarId: DEFAULT_CAR_ID,
    unlockedCars: [DEFAULT_CAR_ID],
    unlockedLiveries: ['scuderia_red'],
    unlockedHelmets: ['classic_white'],
    unlockedNumberStyles: ['classic', 'bold_italic'],
    upgrades: { engine: 0, aero: 0, brakes: 0, cooling: 0 },
    unlockedAchievements: [],
    stats: {
      races: 0,
      wins: 0,
      podiums: 0,
      overtakes: 0,
      fastestLaps: 0,
      cleanRaces: 0,
      bestDriftScore: 0,
      bestLapByCircuit: {},
    },
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    if (!parsed || parsed.version !== 1 || !parsed.stats || !parsed.upgrades) {
      return createDefaultProfile();
    }
    const def = createDefaultProfile();
    return {
      ...def,
      ...parsed,
      unlockedCars:
        Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length > 0
          ? parsed.unlockedCars
          : def.unlockedCars,
      equippedCarId:
        typeof parsed.equippedCarId === 'string' && parsed.equippedCarId
          ? parsed.equippedCarId
          : def.equippedCarId,
      upgrades: { ...def.upgrades, ...parsed.upgrades },
      stats: { ...def.stats, ...parsed.stats },
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

/** Modest balanced stat multipliers (~2% per level). Disabled in party races unless matched. */
export function getUpgradeMultipliers(profile: PlayerProfile, partyRaceActive: boolean, allPlayersMatched = false): {
  paceMult: number;
  gripMult: number;
  brakeMult: number;
  wearMult: number;
} {
  if (partyRaceActive && !allPlayersMatched) {
    return { paceMult: 1, gripMult: 1, brakeMult: 1, wearMult: 1 };
  }
  return {
    paceMult: 1 + Math.min(3, Math.max(0, profile.upgrades.engine)) * 0.018,
    gripMult: 1 + Math.min(3, Math.max(0, profile.upgrades.aero)) * 0.02,
    brakeMult: 1 + Math.min(3, Math.max(0, profile.upgrades.brakes)) * 0.022,
    wearMult: 1 - Math.min(3, Math.max(0, profile.upgrades.cooling)) * 0.04,
  };
}

export interface RaceRewardSummary {
  creditsEarned: number;
  xpEarned: number;
  leveledUp: boolean;
  newAchievements: AchievementDef[];
}

export function awardRaceRewards(
  profile: PlayerProfile,
  metrics: LastRaceMetrics & { bestLapTime: number | null }
): RaceRewardSummary {
  const posBonus = Math.max(60, (9 - metrics.position) * 55);
  const podiumBonus = metrics.position <= 3 ? (4 - metrics.position) * 90 : 0;
  const cleanBonus = metrics.collisions === 0 ? 120 : 0;
  const ovtBonus = metrics.overtakes * 25;
  const flBonus = metrics.fastestLap ? 100 : 0;
  const creditsEarned = posBonus + podiumBonus + cleanBonus + ovtBonus + flBonus;
  const xpEarned = 100 + Math.max(0, (9 - metrics.position) * 35) + ovtBonus + (metrics.fastestLap ? 60 : 0);

  profile.credits += creditsEarned;
  profile.xp += xpEarned;
  const nextLevel = 1 + Math.floor(profile.xp / 500);
  const leveledUp = nextLevel > profile.level;
  profile.level = nextLevel;

  profile.stats.races += 1;
  if (metrics.position === 1) profile.stats.wins += 1;
  if (metrics.position <= 3) profile.stats.podiums += 1;
  profile.stats.overtakes += metrics.overtakes;
  if (metrics.fastestLap) profile.stats.fastestLaps += 1;
  if (metrics.collisions === 0) profile.stats.cleanRaces += 1;
  if (metrics.driftScore > profile.stats.bestDriftScore) {
    profile.stats.bestDriftScore = Math.round(metrics.driftScore);
  }
  if (metrics.bestLapTime !== null) {
    const prev = profile.stats.bestLapByCircuit[metrics.circuitId];
    if (prev === undefined || metrics.bestLapTime < prev) {
      profile.stats.bestLapByCircuit[metrics.circuitId] = metrics.bestLapTime;
    }
  }

  const newAchievements = evaluateAchievements(profile, metrics);
  saveProfile(profile);
  return { creditsEarned, xpEarned, leveledUp, newAchievements };
}

export function exportProfileJson(profile: PlayerProfile): string {
  return JSON.stringify(profile, null, 2);
}

export function importProfileJson(raw: string): PlayerProfile | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    if (!parsed || parsed.version !== 1 || typeof parsed.credits !== 'number' || !parsed.stats || !parsed.upgrades) {
      return null;
    }
    const clean = loadProfile();
    Object.assign(clean, parsed, {
      upgrades: {
        engine: Math.min(3, Math.max(0, Math.floor(parsed.upgrades.engine ?? 0))),
        aero: Math.min(3, Math.max(0, Math.floor(parsed.upgrades.aero ?? 0))),
        brakes: Math.min(3, Math.max(0, Math.floor(parsed.upgrades.brakes ?? 0))),
        cooling: Math.min(3, Math.max(0, Math.floor(parsed.upgrades.cooling ?? 0))),
      },
    });
    saveProfile(clean);
    return clean;
  } catch {
    return null;
  }
}
