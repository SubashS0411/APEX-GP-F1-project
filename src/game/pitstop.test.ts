import test from 'node:test';
import assert from 'node:assert/strict';
import { PIT_LIMITER_SPEED_MS, RealF1PitController } from './race/PitStopSystem';
import { TrackGenerator } from './track/TrackGenerator';
import { createPhysicsState } from './vehicle/VehiclePhysics';
import type { Vehicle } from './vehicle/Vehicle';

function makeMockPlayer(): Vehicle {
  return {
    config: { id: 'player', isPlayer: true, compound: 'S' },
    physics: createPhysicsState(0, 0, 0, 0, 0.89),
    visual: { root: { userData: {} as Record<string, unknown> } },
    tyreCompound: 'S',
    tyreWear: 22,
    fuel: 18,
    pitStops: 0,
    pitRequested: true,
    targetCompound: 'M',
    pitTimer: 0,
    pitCooldown: 0,
    finished: false,
    lapTimes: [32],
  } as unknown as Vehicle;
}

test('RealF1PitController runs full entry -> box_stop (jacks + 4 guns + green light) -> exit lifecycle', () => {
  const track = new TrackGenerator(400);
  const car = makeMockPlayer();
  const pit = new RealF1PitController();
  let gunHits = 0;
  let jackClunks = 0;
  let chimes = 0;
  let swappedTo: string | null = null;
  let speedingPenalty = false;

  // Enter below speeding threshold (no penalty)
  const started = pit.beginEntry(car, 28, undefined, () => { speedingPenalty = true; });
  assert.equal(started, true);
  assert.equal(speedingPenalty, false);
  assert.equal(pit.phase, 'entry');
  assert.equal(pit.limiterActive, true);

  // Step until box_stop triggers
  for (let i = 0; i < 400 && pit.phase === 'entry'; i++) {
    pit.step(car, 0.05, track, {
      onWheelGun: () => { gunHits += 1; },
      onJackClunk: () => { jackClunks += 1; },
      onReleaseChime: () => { chimes += 1; },
      onCompoundSwap: (c) => { swappedTo = c; },
    });
    assert.ok(car.physics.speed <= PIT_LIMITER_SPEED_MS + 0.1, 'Entry must respect 80 km/h pit limiter');
  }
  assert.equal(pit.phase, 'box_stop');
  assert.ok(car.physics.lateralOffset < -10, 'Car must pull into parallel pit lane (-18.5 m)');
  assert.ok(jackClunks >= 1);

  // Step through 4 wheel-gun corners until green light opens
  for (let i = 0; i < 120 && !pit.releaseWindowOpen; i++) {
    pit.step(car, 0.05, track, {
      onWheelGun: () => { gunHits += 1; },
      onJackClunk: () => { jackClunks += 1; },
      onReleaseChime: () => { chimes += 1; },
      onCompoundSwap: (c) => { swappedTo = c; },
    });
  }
  assert.equal(pit.gantryLight, 'green');
  assert.equal(gunHits, 8, 'All 4 wheel guns must fire for remove and refit');
  assert.equal(swappedTo, 'M');
  assert.ok(chimes >= 1);

  // Trigger interactive release right on green -> blistering/perfect launch!
  pit.triggerReleaseInput();
  assert.equal(pit.releaseGrade, 'perfect');
  assert.equal(pit.phase, 'exit');
  assert.ok(pit.getLaunchBoostMultiplier() > 1.05);

  // Complete pit lane exit back onto racing line
  for (let i = 0; i < 400 && pit.phase === 'exit'; i++) {
    pit.step(car, 0.05, track, {
      onJackClunk: () => { jackClunks += 1; },
    });
  }
  assert.equal(pit.phase, 'none');
  assert.equal(pit.limiterActive, false);
  assert.equal(car.tyreCompound, 'M');
  assert.equal(car.tyreWear, 100);
  assert.equal(car.fuel, 100);
  assert.equal(car.pitStops, 1);
  assert.equal(car.pitRequested, false);
  assert.ok(Math.abs(car.physics.lateralOffset) < 0.5, 'Car must merge cleanly back onto track');
});

test('RealF1PitController flags speeding penalty when entering pit lane above 130 km/h', () => {
  const car = makeMockPlayer();
  const pit = new RealF1PitController();
  let penalized = false;
  pit.beginEntry(car, 55, undefined, () => { penalized = true; });
  assert.equal(penalized, true);
  assert.equal(pit.speedingPenaltyIssued, true);
});
