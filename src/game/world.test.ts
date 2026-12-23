import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, hashSeed } from './ambient/actors/pool';
import { createNewChampionship, recordChampionshipRound } from './modes/Championship';
import { evaluateDailyChallenge, getDailyChallenge } from './modes/DailyChallenge';
import { ModeEngine } from './modes/ModeEngine';
import { computeTimeTrialMedal, TimeTrialGhost } from './modes/TimeTrial';
import { ACHIEVEMENTS } from './progression/Achievements';
import {
  awardRaceRewards,
  createDefaultProfile,
  exportProfileJson,
  getUpgradeMultipliers,
  importProfileJson,
} from './progression/Profile';
import { CIRCUIT_LIST } from './track/circuits';
import { TrackGenerator } from './track/TrackGenerator';
import type { StandingEntry } from './types';

test('All 6 circuits build valid loops with at least 8 distinct ambient activities each', () => {
  assert.equal(CIRCUIT_LIST.length, 6);
  for (const c of CIRCUIT_LIST) {
    assert.ok(c.activities.length >= 8, `${c.id} has fewer than 8 ambient activities`);
    assert.equal(new Set(c.activities).size, c.activities.length, `${c.id} has duplicate activities`);
    const track = new TrackGenerator(300, c.id);
    assert.ok(track.totalLength > 900, `${c.id} track length too short`);
  }
});

test('Deterministic ambient RNG matches identically for same (trackId, seed)', () => {
  const a = createRng(hashSeed('azure_coast', 2026));
  const b = createRng(hashSeed('azure_coast', 2026));
  const c = createRng(hashSeed('dune_ring', 2026));
  const seqA = [a(), a(), a(), a()];
  const seqB = [b(), b(), b(), b()];
  const seqC = [c(), c(), c(), c()];
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
});

test('Championship awards FIA points across 6 rounds to all human players and completes', () => {
  let state = createNewChampionship(1);
  const humans = new Set(['player', 'ai-1']);
  const makeResults = (): StandingEntry[] =>
    Array.from({ length: 8 }, (_, i) => ({
      id: i === 0 ? 'player' : i === 1 ? 'ai-1' : `ai-${i}`,
      position: i + 1,
      code: `D${i}`,
      name: `Driver ${i}`,
      number: i + 1,
      team: `Team ${Math.floor(i / 2)}`,
      primaryColor: '#fff',
      compound: 'S',
      isPlayer: i === 0,
      lap: 3,
      lapsDown: 0,
      gapSeconds: i * 1.2,
      intervalSeconds: i === 0 ? 0 : 1.2,
      positionDelta: 0,
      penaltySeconds: 0,
      trackWarnings: 0,
      overtakes: 1,
      collisions: 0,
      tyreHealth: 80,
      pitStops: 0,
      isInPit: false,
      totalTime: 90 + i,
      lastLapTime: 30,
      bestLapTime: 29,
      lapTimes: [30, 30, 30],
      hasFastestLap: i === 0,
      finished: true,
    }));

  for (let r = 0; r < 6; r++) {
    state = recordChampionshipRound(state, makeResults(), humans);
  }
  assert.equal(state.completed, true);
  assert.equal(state.history.length, 6);
  const p1 = state.driverStandings.find((d) => d.id === 'player')!;
  const p2 = state.driverStandings.find((d) => d.id === 'ai-1')!;
  assert.equal(p1.points, 25 * 6);
  assert.equal(p1.isHuman, true);
  assert.equal(p2.points, 18 * 6);
  assert.equal(p2.isHuman, true);
  assert.equal(state.teamStandings[0].points, (25 + 18) * 6);
});

test('TimeTrialGhost records, interpolates, and scores Bronze/Silver/Gold medals', () => {
  const ghost = new TimeTrialGhost();
  ghost.startRecordingLap();
  ghost.recordSample(0, 0.1, 0, 0, 0, 0);
  ghost.recordSample(1.0, 0.1, 10, 0, 20, 0.5);
  const res = ghost.finishLap('apex_gp', 25.5);
  assert.equal(res.isNewBest, true);
  assert.equal(res.medal, 'gold');
  const mid = ghost.samplePlayback(0.5)!;
  assert.ok(Math.abs(mid.x - 5) < 0.01 && Math.abs(mid.z - 10) < 0.01);
  assert.equal(computeTimeTrialMedal('apex_gp', 29.0), 'silver');
  assert.equal(computeTimeTrialMedal('apex_gp', 35.0), 'bronze');
  assert.equal(computeTimeTrialMedal('apex_gp', 55.0), 'none');
});

test('DailyChallenge is deterministic by date and evaluates objectives', () => {
  const d1 = getDailyChallenge('2026-12-23');
  const d2 = getDailyChallenge('2026-12-23');
  assert.deepEqual(d1, d2);
  assert.equal(
    evaluateDailyChallenge(
      { ...d1, objectiveType: 'overtakes', targetValue: 4 },
      { overtakes: 4, collisions: 1, bestLap: 40, finished: true }
    ),
    true
  );
  assert.equal(
    evaluateDailyChallenge(
      { ...d1, objectiveType: 'clean_finish', targetValue: 0 },
      { overtakes: 0, collisions: 1, bestLap: 40, finished: true }
    ),
    false
  );
});

test('ModeEngine handles Drift scoring and optional Arcade Rules cleanly', () => {
  const m = new ModeEngine();
  // Disabled by default -> neutral 1.0x multiplier
  assert.equal(m.stepArcade(0.1, false, true, true, true, true), 1.0);
  // Enabled -> charges drift mini-turbo & triggers on exit
  for (let i = 0; i < 8; i++) {
    m.stepArcade(0.1, true, true, true, true, true);
    m.stepDriftScore(0.1, 0.5, 45, true);
  }
  assert.ok(m.driftScore > 100);
  const boostMult = m.stepArcade(0.1, true, false, true, true, true);
  assert.ok(boostMult > 1.05);
  assert.equal(m.evaluatePerfectStart(0.75, true), true);
});

test('Progression has >= 25 achievements, balanced party-safe upgrades, and JSON round-trip', () => {
  assert.ok(ACHIEVEMENTS.length >= 25);
  const p = createDefaultProfile();
  const reward = awardRaceRewards(p, {
    position: 1,
    overtakes: 5,
    collisions: 0,
    fastestLap: true,
    driftScore: 1200,
    mode: 'quick_race',
    dailyCompleted: true,
    championshipWon: true,
    circuitId: 'apex_gp',
    medal: 'gold',
    bestLapTime: 25.0,
  });
  assert.ok(reward.creditsEarned > 400);
  assert.ok(reward.newAchievements.length >= 5);

  p.upgrades.engine = 3;
  assert.ok(getUpgradeMultipliers(p, false).paceMult > 1.04);
  assert.equal(getUpgradeMultipliers(p, true, false).paceMult, 1.0);
  assert.ok(getUpgradeMultipliers(p, true, true).paceMult > 1.04);

  const json = exportProfileJson(p);
  const roundTripped = importProfileJson(json);
  assert.ok(roundTripped !== null);
  assert.equal(roundTripped!.credits, p.credits);
});
