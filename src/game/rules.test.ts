import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from './config';
import { CheckpointSystem } from './track/Checkpoints';
import { TrackGenerator } from './track/TrackGenerator';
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
