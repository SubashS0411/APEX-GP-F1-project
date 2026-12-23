import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAR_CATALOG,
  getCarStatMultipliers,
  getCarUnlockStatus,
} from './progression/Cars';
import {
  createDefaultProfile,
  exportProfileJson,
  importProfileJson,
} from './progression/Profile';

test('CAR_CATALOG unlocks sequentially one by one using points', () => {
  assert.equal(CAR_CATALOG.length, 6);
  const p = createDefaultProfile();
  assert.deepEqual(p.unlockedCars, ['velo_rs01']);
  assert.equal(p.equippedCarId, 'velo_rs01');

  // Cannot skip tier 2 to unlock tier 3 even with plenty of points
  const skip = getCarUnlockStatus(p.unlockedCars, 9999, CAR_CATALOG[2].id);
  assert.equal(skip.unlocked, false);
  assert.equal(skip.previousUnlocked, false);
  assert.equal(skip.canUnlock, false);
  assert.equal(skip.previousCarName, CAR_CATALOG[1].name);

  // Tier 2 is blocked when points are below cost
  const tooPoor = getCarUnlockStatus(p.unlockedCars, 100, CAR_CATALOG[1].id);
  assert.equal(tooPoor.previousUnlocked, true);
  assert.equal(tooPoor.canUnlock, false);
  assert.equal(tooPoor.pointsNeeded, CAR_CATALOG[1].unlockCost - 100);

  // Tier 2 unlocks once points >= unlockCost
  const ready = getCarUnlockStatus(p.unlockedCars, 500, CAR_CATALOG[1].id);
  assert.equal(ready.canUnlock, true);

  // After unlocking tier 2, tier 3 becomes eligible
  p.unlockedCars.push(CAR_CATALOG[1].id);
  const tier3 = getCarUnlockStatus(p.unlockedCars, 9999, CAR_CATALOG[2].id);
  assert.equal(tier3.canUnlock, true);
});

test('Car stat multipliers stay neutral in party races and persist in JSON export/import', () => {
  assert.equal(getCarStatMultipliers('apex_hyperion', true).paceMult, 1.0);
  assert.ok(getCarStatMultipliers('apex_hyperion', false).paceMult > 1.03);

  const p = createDefaultProfile();
  p.unlockedCars.push('aero_cyan');
  p.equippedCarId = 'aero_cyan';
  const imported = importProfileJson(exportProfileJson(p));
  assert.ok(imported !== null);
  assert.equal(imported!.equippedCarId, 'aero_cyan');
  assert.deepEqual(imported!.unlockedCars, ['velo_rs01', 'aero_cyan']);
});
