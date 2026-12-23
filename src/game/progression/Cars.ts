export interface UnlockableCar {
  id: string;
  tier: number; // 1..6 (unlocked sequentially one by one)
  name: string;
  team: string;
  number: number;
  unlockCost: number; // Points (profile.credits) needed to unlock
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  helmetColor: string;
  tyreAccent: string;
  tag: string;
  stats: {
    speed: number;    // 0..100
    handling: number; // 0..100
    aero: number;     // 0..100
    brakes: number;   // 0..100
  };
}

export const CAR_CATALOG: readonly UnlockableCar[] = [
  {
    id: 'velo_rs01',
    tier: 1,
    name: 'Velo RS-01',
    team: 'Scuderia Velo',
    number: 16,
    unlockCost: 0,
    primaryColor: '#E11D48',
    secondaryColor: '#F8FAFC',
    accentColor: '#FFD000',
    helmetColor: '#F8FAFC',
    tyreAccent: '#FF2A2A',
    tag: 'Starter',
    stats: { speed: 78, handling: 80, aero: 76, brakes: 78 },
  },
  {
    id: 'aero_cyan',
    tier: 2,
    name: 'Aero Cyan X2',
    team: 'Aero Cyan GP',
    number: 4,
    unlockCost: 350,
    primaryColor: '#00C8E8',
    secondaryColor: '#0F172A',
    accentColor: '#7DF9FF',
    helmetColor: '#00E5FF',
    tyreAccent: '#FFD000',
    tag: 'Agile',
    stats: { speed: 82, handling: 85, aero: 81, brakes: 82 },
  },
  {
    id: 'solaris_gt',
    tier: 3,
    name: 'Solaris GT-R',
    team: 'Solaris Racing',
    number: 1,
    unlockCost: 750,
    primaryColor: '#F59E0B',
    secondaryColor: '#181E2B',
    accentColor: '#FEF08A',
    helmetColor: '#FBBF24',
    tyreAccent: '#FF2A2A',
    tag: 'Balanced',
    stats: { speed: 86, handling: 86, aero: 85, brakes: 84 },
  },
  {
    id: 'emerald_viper',
    tier: 4,
    name: 'Emerald Viper',
    team: 'Emerald Motor',
    number: 18,
    unlockCost: 1250,
    primaryColor: '#10B981',
    secondaryColor: '#0B1320',
    accentColor: '#6EE7B7',
    helmetColor: '#34D399',
    tyreAccent: '#38BDF8',
    tag: 'Grip King',
    stats: { speed: 89, handling: 90, aero: 89, brakes: 88 },
  },
  {
    id: 'violet_phantom',
    tier: 5,
    name: 'Violet Phantom',
    team: 'Violet Apex',
    number: 7,
    unlockCost: 1850,
    primaryColor: '#8B5CF6',
    secondaryColor: '#140F23',
    accentColor: '#F0ABFC',
    helmetColor: '#DDD6FE',
    tyreAccent: '#F0ABFC',
    tag: 'Pro Spec',
    stats: { speed: 93, handling: 93, aero: 92, brakes: 91 },
  },
  {
    id: 'apex_hyperion',
    tier: 6,
    name: 'Apex Hyperion',
    team: 'Hyperion Works',
    number: 99,
    unlockCost: 2600,
    primaryColor: '#FF5500',
    secondaryColor: '#0F172A',
    accentColor: '#FFD000',
    helmetColor: '#FFD000',
    tyreAccent: '#00E5FF',
    tag: 'Legend',
    stats: { speed: 97, handling: 96, aero: 96, brakes: 95 },
  },
];

export const DEFAULT_CAR_ID = CAR_CATALOG[0].id;

export function getCarById(id: string): UnlockableCar {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export function getCarUnlockStatus(
  unlockedCars: readonly string[],
  points: number,
  carId: string
): {
  unlocked: boolean;
  previousUnlocked: boolean;
  canUnlock: boolean;
  pointsNeeded: number;
  previousCarName: string | null;
} {
  const idx = CAR_CATALOG.findIndex((c) => c.id === carId);
  if (idx < 0) {
    return { unlocked: false, previousUnlocked: false, canUnlock: false, pointsNeeded: 0, previousCarName: null };
  }
  const car = CAR_CATALOG[idx];
  const unlocked = unlockedCars.includes(car.id);
  const prev = idx > 0 ? CAR_CATALOG[idx - 1] : null;
  const previousUnlocked = !prev || unlockedCars.includes(prev.id);
  const pointsNeeded = Math.max(0, car.unlockCost - points);
  const canUnlock = !unlocked && previousUnlocked && points >= car.unlockCost;
  return {
    unlocked,
    previousUnlocked,
    canUnlock,
    pointsNeeded,
    previousCarName: prev?.name ?? null,
  };
}

/** Modest tier pace bonus (~1% per tier) in solo modes; neutral in party races. */
export function getCarStatMultipliers(carId: string, partyActive: boolean): {
  paceMult: number;
  gripMult: number;
} {
  if (partyActive) return { paceMult: 1, gripMult: 1 };
  const car = getCarById(carId);
  const t = Math.max(0, car.tier - 1);
  return {
    paceMult: 1 + t * 0.008,
    gripMult: 1 + t * 0.008,
  };
}
