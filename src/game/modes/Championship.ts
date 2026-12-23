import { CIRCUIT_LIST, type CircuitId } from '../track/circuits';
import type { StandingEntry } from '../types';

export const CHAMPIONSHIP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4] as const;
const STORAGE_KEY = 'apex_gp_championship_v1';

export interface ChampionshipRoundResult {
  round: number;
  circuitId: CircuitId;
  results: { id: string; code: string; name: string; team: string; position: number; points: number; isHuman: boolean }[];
}

export interface ChampionshipDriverStanding {
  id: string;
  code: string;
  name: string;
  team: string;
  points: number;
  wins: number;
  podiums: number;
  isHuman: boolean;
}

export interface ChampionshipTeamStanding {
  team: string;
  points: number;
  wins: number;
}

export interface ChampionshipState {
  active: boolean;
  seasonNumber: number;
  currentRound: number; // 0..5
  rounds: CircuitId[];
  history: ChampionshipRoundResult[];
  driverStandings: ChampionshipDriverStanding[];
  teamStandings: ChampionshipTeamStanding[];
  completed: boolean;
}

export function createNewChampionship(seasonNumber = 1): ChampionshipState {
  return {
    active: true,
    seasonNumber,
    currentRound: 0,
    rounds: CIRCUIT_LIST.map((c) => c.id),
    history: [],
    driverStandings: [],
    teamStandings: [],
    completed: false,
  };
}

export function loadChampionship(): ChampionshipState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChampionshipState;
    if (!parsed || !Array.isArray(parsed.rounds) || parsed.rounds.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveChampionship(state: ChampionshipState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function clearChampionship(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Records round results and awards points to every driver (including all human
 * party-mode drivers listed in humanDriverIds).
 */
export function recordChampionshipRound(
  state: ChampionshipState,
  results: StandingEntry[],
  humanDriverIds: ReadonlySet<string>
): ChampionshipState {
  const circuitId = state.rounds[state.currentRound] ?? CIRCUIT_LIST[0].id;
  const driverMap = new Map<string, ChampionshipDriverStanding>();
  for (const d of state.driverStandings) {
    driverMap.set(d.id, { ...d });
  }
  const teamMap = new Map<string, ChampionshipTeamStanding>();
  for (const t of state.teamStandings) {
    teamMap.set(t.team, { ...t });
  }

  const roundRows = results.map((entry) => {
    const pts = CHAMPIONSHIP_POINTS[entry.position - 1] ?? 0;
    const isHuman = entry.isPlayer || humanDriverIds.has(entry.id);
    const existing = driverMap.get(entry.id) ?? {
      id: entry.id,
      code: entry.code,
      name: entry.name,
      team: entry.team,
      points: 0,
      wins: 0,
      podiums: 0,
      isHuman,
    };
    existing.points += pts;
    existing.isHuman = existing.isHuman || isHuman;
    if (entry.position === 1) existing.wins += 1;
    if (entry.position <= 3) existing.podiums += 1;
    driverMap.set(entry.id, existing);

    const team = teamMap.get(entry.team) ?? { team: entry.team, points: 0, wins: 0 };
    team.points += pts;
    if (entry.position === 1) team.wins += 1;
    teamMap.set(entry.team, team);

    return {
      id: entry.id,
      code: entry.code,
      name: entry.name,
      team: entry.team,
      position: entry.position,
      points: pts,
      isHuman,
    };
  });

  const driverStandings = Array.from(driverMap.values()).sort(
    (a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums
  );
  const teamStandings = Array.from(teamMap.values()).sort(
    (a, b) => b.points - a.points || b.wins - a.wins
  );

  const nextRound = state.currentRound + 1;
  const completed = nextRound >= state.rounds.length;
  const next: ChampionshipState = {
    ...state,
    currentRound: completed ? state.rounds.length - 1 : nextRound,
    history: [...state.history, { round: state.currentRound + 1, circuitId, results: roundRows }],
    driverStandings,
    teamStandings,
    completed,
  };
  saveChampionship(next);
  return next;
}
