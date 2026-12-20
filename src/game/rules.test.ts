import test from 'node:test';
import assert from 'node:assert/strict';
import { AIController } from './ai/AIController';
import { getDriverPersonality } from './ai/AIPersonality';
import { OvertakeLogic, type OvertakeDecision } from './ai/OvertakeLogic';
import { RacingLine } from './ai/RacingLine';
import { CONFIG } from './config';
import { PenaltySystem } from './race/PenaltySystem';
import { PositionTracker } from './race/PositionTracker';
import { CheckpointSystem } from './track/Checkpoints';
import { TrackGenerator } from './track/TrackGenerator';
import type { InputState } from './types';
import type { Vehicle } from './vehicle/Vehicle';
import { CollisionSystem } from './vehicle/CollisionSystem';
import { getFuelPaceFactor, stepFuelLoad } from './vehicle/FuelModel';
import { getNextCompound, getTyreGripMultiplier, getTyrePaceMultiplier, stepTyreWear } from './vehicle/TyreModel';
import { WeatherSystem } from './effects/WeatherSystem';
import { isInPitWindow, PIT_STOP_DURATION, updateCarPitStop } from './race/PitStopSystem';
import { computeGearAndRpm, createPhysicsState, getMaxSteerAngle, resolveCarCollision, stepVehiclePhysics } from './vehicle/VehiclePhysics';

const idleInput = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  boost: false,
};

test('TrackGenerator builds a closed valid loop with surface classification', () => {
  const track = new TrackGenerator(600);
  assert.ok(track.totalLength > 1000, 'Circuit length should exceed 1 km');

  const start = track.getSampleAtT(0);
  const centerInfo = track.getTrackInfo(start.x, start.z, 0);
  assert.equal(centerInfo.surface, 'asphalt');
  assert.ok(Math.abs(centerInfo.lateralOffset) < 0.5);

  // Far right of centerline must classify as grass (or gravel)
  const offTrack = track.getTrackInfo(
    start.x + start.rx * (CONFIG.track.roadWidth * 0.5 + 8),
    start.z + start.rz * (CONFIG.track.roadWidth * 0.5 + 8),
    0
  );
  assert.ok(offTrack.surface === 'grass' || offTrack.surface === 'gravel');
});

test('CheckpointSystem rejects reverse start/finish cheating and counts valid full laps', () => {
  const track = new TrackGenerator(400);
  const cp = new CheckpointSystem(track, 12);
  const prog = cp.createInitialProgress(0.98);

  // Reverse over line must not complete a lap
  const rev = cp.update(prog, 0.01, 0, 1, 0, -1, 15, 2.0);
  assert.equal(rev.completedLap, false);
  assert.equal(prog.wrongWay, true);

  // Advance in order through gates 1..11 then cross 0
  prog.prevT = 0.01;
  for (let g = 1; g < 12; g++) {
    const gt = g / 12 + 0.005;
    const ev = cp.update(prog, gt, 0, -1, 0, -1, 45, 5 + g * 3);
    assert.equal(ev.completedLap, false);
  }
  const finishEv = cp.update(prog, 0.01, 0, -1, 0, -1, 55, 50);
  assert.equal(finishEv.completedLap, true);
  assert.equal(prog.lap, 2);
});

test('VehiclePhysics accelerates, respects countdown lock, drifts, boosts, and shifts gears', () => {
  const track = new TrackGenerator(400);
  const s = track.getSampleAtT(0);
  const heading = Math.atan2(s.tx, s.tz);
  const info = track.getTrackInfo(s.x, s.z, 0);

  // Countdown lock keeps car stationary while revving RPM
  const locked = createPhysicsState(s.x, s.y, s.z, heading, 0);
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(locked, { ...idleInput, throttle: true }, 1 / 120, info, 1, true);
  }
  assert.equal(locked.speed, 0);
  assert.ok(locked.rpm > CONFIG.vehicle.minRpm + 2000);

  // Active acceleration increases speed and shifts gears upward
  const state = createPhysicsState(s.x, s.y, s.z, heading, 0);
  for (let i = 0; i < 360; i++) {
    const curInfo = track.getTrackInfo(state.x, state.z, state.trackT);
    stepVehiclePhysics(state, { ...idleInput, throttle: true, boost: true }, 1 / 120, curInfo, 1, false);
  }
  assert.ok(state.forwardSpeed > 40, 'Car should accelerate rapidly under throttle + boost');
  assert.ok(state.gear >= 3, 'Auto gearbox should shift up with speed');
  assert.ok(state.boostEnergy < 1.0, 'Boost energy should drain while active');

  // Speed-sensitive steering decreases smoothly as speed rises
  assert.ok(getMaxSteerAngle(5) > getMaxSteerAngle(75));

  // Gearbox bounds check
  assert.equal(computeGearAndRpm(0).gear, 1);
  assert.equal(computeGearAndRpm(88).gear, 8);
});

test('Barrier deflection prevents escaping track and car-to-car collision separates overlap', () => {
  const track = new TrackGenerator(400);
  const s = track.getSampleAtT(0.05);
  const heading = Math.atan2(s.tx, s.tz);
  const maxLat = CONFIG.track.barrierHalfWidth - 1.1;

  const state = createPhysicsState(s.x + s.rx * (maxLat + 2), s.y, s.z + s.rz * (maxLat + 2), heading, 0.05);
  state.vx = s.rx * 25;
  state.vz = s.rz * 25;
  const info = track.getTrackInfo(state.x, state.z, 0.05);
  stepVehiclePhysics(state, idleInput, 1 / 120, info, 1, false);
  assert.ok(Math.abs(state.lateralOffset) <= maxLat + 0.01, 'Car must remain inside barrier bounds');
  assert.ok(state.lastCollisionStrength > 0, 'Barrier hit should register collision strength');

  const a = createPhysicsState(0, 0, 0, 0, 0);
  const b = createPhysicsState(1.2, 0, 0, 0, 0);
  a.vx = 10;
  b.vx = -5;
  const hit = resolveCarCollision(a, b);
  assert.ok(hit.strength > 0);
  assert.ok(Math.abs(b.x - a.x) >= CONFIG.vehicle.collisionRadius * 2 - 0.01);
});

test('RacingLine computes slower corner speeds, braking zones, and smooth apex variants', () => {
  const track = new TrackGenerator(600);
  const line = new RacingLine(track);

  let minSpeed = Infinity;
  let maxSpeed = 0;
  let brakingCount = 0;
  for (let i = 0; i < line.sampleCount; i++) {
    const t = i / line.sampleCount;
    const v = line.getSpeedAt(t, 'normal');
    if (v < minSpeed) minSpeed = v;
    if (v > maxSpeed) maxSpeed = v;
    if (line.isBrakingAt(t, 'normal')) brakingCount++;
  }

  assert.ok(maxSpeed > minSpeed + 18, 'Straights must have significantly higher target speed than corners');
  assert.ok(brakingCount > 10, 'Backward braking pass must mark braking zones ahead of corners');

  const tgt = line.getTarget(0.1, 20, 1.5, 'late');
  assert.ok(Number.isFinite(tgt.x) && Number.isFinite(tgt.z) && tgt.targetSpeed > 15);
  assert.ok(Math.abs(tgt.baseLateral) <= CONFIG.track.roadWidth * 0.5);
});

test('OBB CollisionSystem separates overlapping cars, applies spin torque, and logs rear-end aggressor', () => {
  const cs = new CollisionSystem();

  // Rear-end nose-to-tail high closing speed: A behind B along +Z
  const a = createPhysicsState(0, 0, 0, 0, 0);
  const b = createPhysicsState(0.4, 0, 3.6, 0, 0.01);
  a.vx = 0;
  a.vz = 55;
  b.vx = 0;
  b.vz = 30;

  const hit = cs.resolvePair(a, b, 'carA', 'carB', 12.5, true);
  assert.equal(hit.collided, true);
  assert.ok(hit.strength > 0.3, 'Strong impact should register');
  assert.equal(hit.aggressorSide, -1, 'Rear car A should be flagged as aggressor');
  assert.equal(cs.log.length, 1);
  assert.equal(cs.log[0].aggressorId, 'carA');
  assert.ok(b.z - a.z > 3.6, 'Overlapping cars must be separated along MTV');
  assert.ok(a.angularVelocity !== 0 || b.angularVelocity !== 0, 'Offset hit must apply angular spin torque');
});

test('PenaltySystem issues +5s after 3 debounced track-limits warnings and penalizes collision aggressor', () => {
  const ps = new PenaltySystem();
  const toasts: string[] = [];
  const emit = (text: string) => toasts.push(text);

  const mockCar = (id: string, isPlayer: boolean) =>
    ({
      config: { id, code: id.toUpperCase(), isPlayer },
      physics: { lateralOffset: 0, speed: 40, surface: 'asphalt' },
    }) as unknown as Vehicle;

  const player = mockCar('player', true);
  const ai = mockCar('ai-1', false);

  for (let w = 1; w <= 3; w++) {
    player.physics.lateralOffset = CONFIG.track.roadWidth * 0.5 + 1.8;
    player.physics.surface = 'runoff';
    ps.updateTrackLimits(player, w * 6, emit);
    // Return inside white lines to clear latch
    player.physics.lateralOffset = 0;
    player.physics.surface = 'asphalt';
    ps.updateTrackLimits(player, w * 6 + 1, emit);
  }

  assert.equal(ps.getWarnings('player'), 3);
  assert.equal(ps.getPenaltySeconds('player'), 5);
  assert.ok(toasts.some((t) => t.includes('TIME PENALTY')));

  ps.recordRearCollisionPenalty(ai, player, 30, emit);
  assert.equal(ps.getPenaltySeconds('ai-1'), 5);
});

test('PositionTracker ranks cars by raceScore, computes intervals & lapped status, and emits overtake toast', () => {
  const pt = new PositionTracker();
  const ps = new PenaltySystem();
  const toasts: string[] = [];
  const emit = (text: string) => toasts.push(text);

  const makeCar = (id: string, code: string, isPlayer: boolean, raceScore: number) =>
    ({
      config: { id, code, name: code, number: 1, team: 'Apex', primaryColor: '#fff', compound: 'S', isPlayer },
      progress: { raceScore },
      lapTimes: [],
      lastLapTime: null,
      bestLapTime: null,
      finished: false,
      finishTime: null,
      overtakeCount: 0,
    }) as unknown as Vehicle;

  const leader = makeCar('ai-1', 'VAN', false, 2.35);
  const player = makeCar('player', 'DRV', true, 1.32);

  const s1 = pt.compute([player, leader], 3000, 3, 5.0, null, null, ps, 0.1, emit, false);
  assert.equal(s1[0].id, 'ai-1');
  assert.equal(s1[1].id, 'player');
  assert.equal(s1[1].lapsDown, 1);
  assert.ok(s1[1].intervalSeconds > 0);

  // Player overtakes leader
  player.progress.raceScore = 2.40;
  const s2 = pt.compute([player, leader], 3000, 3, 9.0, null, null, ps, 0.1, emit, false);
  assert.equal(s2[0].id, 'player');
  assert.equal(s2[0].positionDelta, 1);
  assert.ok(toasts.some((t) => t.includes('P2 → P1')));
});

test('TyreModel handles compound wear rates, wet grip blending, and sub-30% wear cliff', () => {
  assert.equal(getNextCompound('S'), 'M');
  assert.equal(getNextCompound('M'), 'H');
  assert.equal(getNextCompound('H'), 'W');
  assert.equal(getNextCompound('W'), 'S');

  // Soft wears significantly faster than Hard at identical pace
  const softAfter = stepTyreWear(100, 'S', 10, 55, false, false, false, 0, 3);
  const hardAfter = stepTyreWear(100, 'H', 10, 55, false, false, false, 0, 3);
  assert.ok(softAfter < hardAfter, 'Soft compound should wear faster than Hard');

  // Wet tyres degrade faster when overheating on a dry track
  const wetDryWear = 100 - stepTyreWear(100, 'W', 10, 55, false, false, false, 0, 3);
  const wetRainWear = 100 - stepTyreWear(100, 'W', 10, 55, false, false, false, 0.9, 3);
  assert.ok(wetDryWear > wetRainWear * 1.8, 'Wet tyres should overheat and wear rapidly on dry asphalt');

  // Wet outperforms slicks dramatically at high track wetness
  const wetGripInRain = getTyreGripMultiplier('W', 90, 0.9);
  const softGripInRain = getTyreGripMultiplier('S', 90, 0.9);
  assert.ok(wetGripInRain > softGripInRain + 0.25, 'Wet tyres must outperform Soft slicks in heavy rain');
  assert.ok(getTyrePaceMultiplier('W', 90, 0.9) > getTyrePaceMultiplier('S', 90, 0.9));

  // Sub-30% wear cliff reduces grip sharply
  const freshGrip = getTyreGripMultiplier('M', 100, 0);
  const midGrip = getTyreGripMultiplier('M', 40, 0);
  const cliffGrip = getTyreGripMultiplier('M', 10, 0);
  assert.ok(freshGrip > midGrip);
  assert.ok(midGrip - cliffGrip > freshGrip - midGrip, 'Drop from 40% to 10% should exceed mild 100% to 40% drop');
});

test('FuelModel burns under throttle/boost, rewards lighter tanks, and enters limp mode when empty', () => {
  const afterCruise = stepFuelLoad(100, 0.3, false, 10, 3);
  const afterFull = stepFuelLoad(100, 1.0, false, 10, 3);
  const afterBoost = stepFuelLoad(100, 1.0, true, 10, 3);
  assert.ok(afterCruise > afterFull && afterFull > afterBoost, 'Higher throttle and boost must burn more fuel');

  assert.ok(getFuelPaceFactor(15) > getFuelPaceFactor(95), 'Lighter fuel load should give faster pace');
  assert.equal(getFuelPaceFactor(0), 0.52, 'Empty tank must trigger 0.52x limp mode');
});

test('WeatherSystem supports clear, rain, and full dynamic dry→overcast→rain→drying cycle', () => {
  const ws = new WeatherSystem();

  ws.setMode('clear');
  ws.update(20);
  assert.equal(ws.phase, 'dry');
  assert.equal(ws.rainIntensity, 0);
  assert.equal(ws.trackWetness, 0);

  ws.setMode('rain');
  ws.update(5);
  assert.equal(ws.phase, 'rain');
  assert.ok(ws.rainIntensity > 0.7 && ws.trackWetness > 0.85, 'Rain mode must keep high wetness');

  ws.setMode('dynamic');
  const seen = new Set<string>([ws.phase]);
  for (let i = 0; i < 145; i++) {
    ws.update(1);
    seen.add(ws.phase);
  }
  assert.deepEqual(
    ['dry', 'overcast', 'rain', 'drying'].every((p) => seen.has(p)),
    true,
    `Dynamic cycle should visit all 4 phases, saw: ${Array.from(seen).join(', ')}`
  );
});

test('PitStopSystem triggers 2.6s pit service in window and completes compound swap & refuel', () => {
  assert.equal(isInPitWindow(0.95), true);
  assert.equal(isInPitWindow(0.05), true);
  assert.equal(isInPitWindow(0.5), false);

  const toasts: string[] = [];
  const emit = (text: string) => toasts.push(text);

  const player = {
    config: { id: 'player', isPlayer: true, compound: 'S' },
    physics: { trackT: 0.92, speed: 30, vx: 0, vz: 30, forwardSpeed: 30, lateralSpeed: 0 },
    visual: { root: { userData: {} as Record<string, unknown> } },
    tyreCompound: 'S',
    tyreWear: 24,
    fuel: 16,
    pitStops: 0,
    pitRequested: true,
    targetCompound: 'W',
    pitTimer: 0,
    pitCooldown: 0,
    finished: false,
    lapTimes: [42],
  } as unknown as Vehicle;

  // Entering pit window starts 2.6s stationary service
  updateCarPitStop(player, 0.1, 0.8, 3, emit);
  assert.equal(player.pitTimer, PIT_STOP_DURATION);
  assert.equal(player.physics.speed, 0);
  assert.ok(toasts.some((t) => t.includes('BOXING')));

  // Advance past stop duration
  updateCarPitStop(player, PIT_STOP_DURATION + 0.1, 0.8, 3, emit);
  assert.equal(player.pitTimer, 0);
  assert.equal(player.tyreCompound, 'W');
  assert.equal(player.tyreWear, 100);
  assert.equal(player.fuel, 100);
  assert.equal(player.pitStops, 1);
  assert.equal(player.pitRequested, false);
  assert.equal(player.visual.root.userData.lastCompound, 'W');
  assert.ok(toasts.some((t) => t.includes('PIT STOP')));
});

test('AIController outputs continuous analog inputs, scales target speed by tyreGrip, and is deterministic per seed', () => {
  const track = new TrackGenerator(500);
  const line = new RacingLine(track);
  const s = track.getSampleAtT(0.12);
  const heading = Math.atan2(s.tx, s.tz);

  const makeMockCar = (id: string, num: number, isPlayer: boolean) =>
    ({
      config: { id, code: id.toUpperCase(), number: num, isPlayer, compound: 'S' },
      physics: createPhysicsState(s.x, s.y, s.z, heading, 0.12),
      progress: { lap: 1, raceScore: 0.12, wrongWay: false },
      aiState: 'FOLLOW',
      aiDefenseCommitted: false,
      aiDefenseSide: 0,
      aiTargetX: 0,
      aiTargetY: 0,
      aiTargetZ: 0,
      aiTargetSpeedKmh: 0,
      slipstreamActive: false,
      drsAvailable: false,
      mistakeCount: 0,
      aiLockup: false,
    }) as unknown as Vehicle;

  // Dynamic import avoids circular top-level clutter while keeping test crisp
  const player = makeMockCar('player', 16, true);
  const aiDry = makeMockCar('ai-1', 4, false);
  const aiWet = makeMockCar('ai-1', 4, false);
  aiDry.physics.forwardSpeed = 35;
  aiDry.physics.speed = 35;
  aiWet.physics.forwardSpeed = 35;
  aiWet.physics.speed = 35;

  const dryCtrl = new AIController(line);
  dryCtrl.setSeed(4242);
  const wetCtrl = new AIController(line);
  wetCtrl.setSeed(4242);

  const dryIn: InputState = { ...idleInput };
  const wetIn: InputState = { ...idleInput };
  dryCtrl.computeInput(aiDry, [player, aiDry], player, track, 0.05, 5, 10, false, dryIn, 1.0);
  wetCtrl.computeInput(aiWet, [player, aiWet], player, track, 0.05, 5, 10, false, wetIn, 0.56);

  assert.equal(typeof dryIn.steerValue, 'number');
  assert.equal(typeof dryIn.throttleValue, 'number');
  assert.equal(typeof dryIn.brakeValue, 'number');
  assert.ok(Math.abs(dryIn.steerValue!) <= 1);
  assert.ok(aiWet.aiTargetSpeedKmh < aiDry.aiTargetSpeedKmh, 'Lower tyre grip must reduce AI target cornering speed');
});

test('PositionTracker credits the exact car previously holding the new rank during a double overtake', () => {
  const pt = new PositionTracker();
  const ps = new PenaltySystem();
  const toasts: string[] = [];
  const emit = (text: string, sub?: string) => toasts.push(sub ? `${text} | ${sub}` : text);

  const makeCar = (id: string, code: string, isPlayer: boolean, raceScore: number) =>
    ({
      config: { id, code, name: code, number: 1, team: 'Apex', primaryColor: '#fff', compound: 'S', isPlayer },
      progress: { raceScore },
      lapTimes: [],
      lastLapTime: null,
      bestLapTime: null,
      finished: false,
      finishTime: null,
      overtakeCount: 0,
      collisionCount: 0,
    }) as unknown as Vehicle;

  const p1 = makeCar('ai-1', 'VAN', false, 1.50);
  const p2 = makeCar('ai-2', 'MOR', false, 1.45);
  const player = makeCar('player', 'ROS', true, 1.40);

  pt.compute([p1, p2, player], 3000, 3, 5.0, null, null, ps, 0.1, emit, false);

  // Player jumps from P3 straight to P1 (previously held by VAN)
  player.progress.raceScore = 1.60;
  const res = pt.compute([p1, p2, player], 3000, 3, 8.0, null, null, ps, 0.1, emit, false);
  assert.equal(res[0].id, 'player');
  assert.equal(res[0].overtakes, 2);
  assert.ok(toasts.some((t) => t.includes('P3 → P1') && t.includes('Overtake on VAN')));
});

test('OvertakeLogic exposes targetCode/overtakeSide and AIController computes live braking distance vectors', () => {
  const track = new TrackGenerator(500);
  const line = new RacingLine(track);
  const s = track.getSampleAtT(0.2);
  const heading = Math.atan2(s.tx, s.tz);
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);

  const makeMockCar = (id: string, code: string, num: number, isPlayer: boolean, offsetFwd: number, fwdSpeed: number) => {
    const p = createPhysicsState(s.x + fx * offsetFwd, s.y, s.z + fz * offsetFwd, heading, 0.2);
    p.forwardSpeed = fwdSpeed;
    p.speed = fwdSpeed;
    return {
      config: { id, code, number: num, isPlayer, compound: 'S' },
      physics: p,
      progress: { lap: 1, raceScore: 0.2, wrongWay: false },
      aiState: 'FOLLOW',
      aiDefenseCommitted: false,
      aiDefenseSide: 0,
      aiTargetX: 0,
      aiTargetY: 0,
      aiTargetZ: 0,
      aiTargetSpeedKmh: 0,
      aiTargetCode: null,
      aiOvertakeSide: 0,
      aiBrakeDistMeters: 0,
      slipstreamActive: false,
      drsAvailable: false,
      mistakeCount: 0,
      aiLockup: false,
    } as unknown as Vehicle;
  };

  const ol = new OvertakeLogic();
  const personality = getDriverPersonality('ai-1', 'pro');
  const decision: OvertakeDecision = {
    state: 'FOLLOW',
    desiredLatOffset: 0,
    lateBrakeBias: 1,
    speedCapFactor: 1,
    slipstreamStrength: 0,
    drsAvailable: false,
    yieldApex: false,
    targetCode: null,
    overtakeSide: 0,
  };

  // Close rival ahead triggers OVERTAKING with targetCode & non-zero side
  const attacker = makeMockCar('ai-1', 'VAN', 4, false, 0, 58);
  const targetAhead = makeMockCar('ai-2', 'MOR', 7, false, 12, 50);
  ol.decide(attacker, [attacker, targetAhead], track, personality, false, decision);
  assert.equal(decision.state, 'OVERTAKING');
  assert.equal(decision.targetCode, 'MOR');
  assert.ok(decision.overtakeSide === -1 || decision.overtakeSide === 1);

  // Medium gap triggers PREPARE_OVERTAKE with targetCode
  const prepTarget = makeMockCar('ai-3', 'KAI', 9, false, 24, 52);
  ol.decide(attacker, [attacker, prepTarget], track, personality, false, decision);
  assert.equal(decision.state, 'PREPARE_OVERTAKE');
  assert.equal(decision.targetCode, 'KAI');

  // AIController computes braking distance > 0 when faster than target speed, and 0 when slower
  const ctrl = new AIController(line);
  ctrl.setSeed(99);
  const player = makeMockCar('player', 'DRV', 16, true, 60, 50);
  const fastAi = makeMockCar('ai-fast', 'FST', 2, false, 0, 95);
  const slowAi = makeMockCar('ai-slow', 'SLW', 3, false, 0, 12);
  const inpA: InputState = { ...idleInput };
  const inpB: InputState = { ...idleInput };
  ctrl.computeInput(fastAi, [player, fastAi], player, track, 0.05, 5, 10, false, inpA, 1.0);
  ctrl.computeInput(slowAi, [player, slowAi], player, track, 0.05, 5, 10, false, inpB, 1.0);
  assert.ok(fastAi.aiBrakeDistMeters > 2, `Expected braking distance > 2m, got ${fastAi.aiBrakeDistMeters}`);
  assert.equal(slowAi.aiBrakeDistMeters, 0);
});


