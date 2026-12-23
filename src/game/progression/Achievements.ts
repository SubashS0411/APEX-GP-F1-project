import type { PlayerProfile } from './Profile';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCredits: number;
  check: (p: PlayerProfile, lastRace?: LastRaceMetrics) => boolean;
}

export interface LastRaceMetrics {
  position: number;
  overtakes: number;
  collisions: number;
  fastestLap: boolean;
  driftScore: number;
  mode: string;
  dailyCompleted: boolean;
  championshipWon: boolean;
  circuitId: string;
  medal: 'none' | 'bronze' | 'silver' | 'gold';
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_race', title: 'Lights Out', description: 'Complete your first race', rewardCredits: 150, check: (p) => p.stats.races >= 1 },
  { id: 'five_races', title: 'Grid Regular', description: 'Complete 5 races', rewardCredits: 250, check: (p) => p.stats.races >= 5 },
  { id: 'ten_races', title: 'Seasoned Racer', description: 'Complete 10 races', rewardCredits: 400, check: (p) => p.stats.races >= 10 },
  { id: 'twenty_five_races', title: 'Grand Prix Veteran', description: 'Complete 25 races', rewardCredits: 800, check: (p) => p.stats.races >= 25 },
  { id: 'first_podium', title: 'Champagne Spray', description: 'Finish on the podium (Top 3)', rewardCredits: 250, check: (p) => p.stats.podiums >= 1 },
  { id: 'five_podiums', title: 'Trophy Collector', description: 'Score 5 podium finishes', rewardCredits: 500, check: (p) => p.stats.podiums >= 5 },
  { id: 'first_win', title: 'Top Step', description: 'Win your first race', rewardCredits: 350, check: (p) => p.stats.wins >= 1 },
  { id: 'five_wins', title: 'Dominant Force', description: 'Win 5 races', rewardCredits: 700, check: (p) => p.stats.wins >= 5 },
  { id: 'ten_wins', title: 'Living Legend', description: 'Win 10 races', rewardCredits: 1200, check: (p) => p.stats.wins >= 10 },
  { id: 'clean_race', title: 'Zero Contact', description: 'Finish a race with no collisions', rewardCredits: 250, check: (_p, r) => Boolean(r && r.collisions === 0) },
  { id: 'three_clean', title: 'Clean Specialist', description: 'Complete 3 clean races', rewardCredits: 450, check: (p) => p.stats.cleanRaces >= 3 },
  { id: 'first_overtake', title: 'Send It', description: 'Make your first overtake', rewardCredits: 120, check: (p) => p.stats.overtakes >= 1 },
  { id: 'ten_overtakes', title: 'Charging Pack', description: 'Make 10 career overtakes', rewardCredits: 300, check: (p) => p.stats.overtakes >= 10 },
  { id: 'fifty_overtakes', title: 'Overtake Master', description: 'Make 50 career overtakes', rewardCredits: 750, check: (p) => p.stats.overtakes >= 50 },
  { id: 'five_in_one', title: 'Late Braker', description: 'Overtake 5 cars in a single race', rewardCredits: 400, check: (_p, r) => Boolean(r && r.overtakes >= 5) },
  { id: 'fastest_lap', title: 'Purple Sector', description: 'Set the race fastest lap', rewardCredits: 220, check: (p) => p.stats.fastestLaps >= 1 },
  { id: 'five_fastest', title: 'Quali Pace', description: 'Set 5 fastest laps', rewardCredits: 550, check: (p) => p.stats.fastestLaps >= 5 },
  { id: 'tt_bronze', title: 'Bronze Pace', description: 'Earn a Time Trial Bronze medal', rewardCredits: 180, check: (_p, r) => Boolean(r && (r.medal === 'bronze' || r.medal === 'silver' || r.medal === 'gold')) },
  { id: 'tt_silver', title: 'Silver Pace', description: 'Earn a Time Trial Silver medal', rewardCredits: 300, check: (_p, r) => Boolean(r && (r.medal === 'silver' || r.medal === 'gold')) },
  { id: 'tt_gold', title: 'Gold Standard', description: 'Earn a Time Trial Gold medal', rewardCredits: 550, check: (_p, r) => Boolean(r && r.medal === 'gold') },
  { id: 'drift_1k', title: 'Sideways Smile', description: 'Score 1,000 in Drift Challenge', rewardCredits: 200, check: (p) => p.stats.bestDriftScore >= 1000 },
  { id: 'drift_5k', title: 'Smoke Machine', description: 'Score 5,000 in Drift Challenge', rewardCredits: 450, check: (p) => p.stats.bestDriftScore >= 5000 },
  { id: 'daily_hero', title: 'Daily Challenger', description: 'Complete a Daily Challenge', rewardCredits: 300, check: (_p, r) => Boolean(r?.dailyCompleted) },
  { id: 'champ_winner', title: 'World Champion', description: 'Win a 6-race Championship', rewardCredits: 1000, check: (_p, r) => Boolean(r?.championshipWon) },
  { id: 'first_upgrade', title: 'Garage Tinker', description: 'Install your first car upgrade', rewardCredits: 150, check: (p) => Object.values(p.upgrades).some((lvl) => lvl > 0) },
  { id: 'max_upgrade', title: 'Works Spec', description: 'Max out any car upgrade to Lv 3', rewardCredits: 450, check: (p) => Object.values(p.upgrades).some((lvl) => lvl >= 3) },
  { id: 'collector_3', title: 'Style Icon', description: 'Unlock 3 cosmetic liveries or helmets', rewardCredits: 250, check: (p) => p.unlockedLiveries.length + p.unlockedHelmets.length >= 5 },
  { id: 'level_5', title: 'Rising Star', description: 'Reach driver Level 5', rewardCredits: 500, check: (p) => p.level >= 5 },
];

export function evaluateAchievements(
  profile: PlayerProfile,
  lastRace?: LastRaceMetrics
): AchievementDef[] {
  const unlockedSet = new Set(profile.unlockedAchievements);
  const newlyUnlocked: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (unlockedSet.has(def.id)) continue;
    if (def.check(profile, lastRace)) {
      unlockedSet.add(def.id);
      profile.unlockedAchievements.push(def.id);
      profile.credits += def.rewardCredits;
      newlyUnlocked.push(def);
    }
  }
  return newlyUnlocked;
}
