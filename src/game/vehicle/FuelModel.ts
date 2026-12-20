/**
 * Fuel load and consumption model (0..100%).
 * Full tank adds a subtle weight penalty so late-stint lighter cars accelerate faster.
 * Running completely dry enters limp mode instead of freezing the car.
 */
export function stepFuelLoad(
  fuel: number,
  throttleValue: number,
  isBoosting: boolean,
  dt: number,
  totalLaps: number
): number {
  if (fuel <= 0) return 0;

  // Scaled so a 3-lap race finishes comfortably on one tank, 5-8 laps reward fuel management or a pit top-up
  const lapScale = totalLaps <= 3 ? 0.78 : totalLaps <= 5 ? 0.62 : 0.48;
  const baseBurnPerSec = 0.56 * lapScale;
  const throttleFactor = 0.18 + 0.82 * Math.max(0, Math.min(1, throttleValue));
  const boostMult = isBoosting ? 1.48 : 1.0;

  return Math.max(0, fuel - baseBurnPerSec * throttleFactor * boostMult * dt);
}

/**
 * Returns subtle longitudinal pace multiplier from fuel mass and empty-tank limp mode.
 * Full tank (100%): ~0.968x · Empty-ish (5%): ~1.006x · Dry (0%): 0.52x limp mode.
 */
export function getFuelPaceFactor(fuel: number): number {
  if (fuel <= 0.1) return 0.52;
  const clamped = Math.max(0, Math.min(100, fuel)) / 100;
  return 1.008 - clamped * 0.04;
}
