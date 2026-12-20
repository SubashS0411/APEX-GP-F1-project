import { CONFIG, type TyreCompound } from '../config';
import type { RaceToast } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import { COMPOUND_SPECS } from '../vehicle/TyreModel';

export const PIT_STOP_DURATION = 2.6;

/**
 * Checks whether spline parameter t falls within the main-straight pit service window.
 */
export function isInPitWindow(t: number): boolean {
  return t >= CONFIG.track.pitStartT || t <= CONFIG.track.pitEndT;
}

/**
 * Evaluates AI pit strategy: pit if tyres are worn, fuel is critically low,
 * or the weather strongly mismatches current tyre compound (slicks in rain / wets in dry).
 */
export function evaluateAiPitRequest(
  car: Vehicle,
  trackWetness: number,
  totalLaps: number
): void {
  if (car.finished || car.pitTimer > 0) return;

  const currentLap = car.lapTimes.length + 1;
  const isFinalLap = currentLap >= totalLaps;
  if (isFinalLap && car.tyreWear > 18 && car.fuel > 12) {
    car.pitRequested = false;
    return;
  }

  const wantsWet = trackWetness >= 0.45 && car.tyreCompound !== 'W';
  const wantsDry = trackWetness <= 0.2 && car.tyreCompound === 'W';
  const worn = car.tyreWear < 32;
  const lowFuel = car.fuel < 18;

  if (wantsWet) {
    car.pitRequested = true;
    car.targetCompound = 'W';
  } else if (wantsDry) {
    car.pitRequested = true;
    car.targetCompound = car.config.compound === 'W' ? 'M' : car.config.compound;
  } else if (worn || lowFuel) {
    car.pitRequested = true;
    // Choose durable compound on longer remaining stints
    const lapsLeft = Math.max(1, totalLaps - currentLap + 1);
    car.targetCompound = lapsLeft >= 4 ? 'H' : lapsLeft >= 2 ? 'M' : 'S';
  } else {
    car.pitRequested = false;
  }
}

/**
 * Advances active pit stop timer or triggers a pit stop when a car with pitRequested
 * enters the main-straight pit window (at controlled speed or AI trigger).
 */
export function updateCarPitStop(
  car: Vehicle,
  dt: number,
  trackWetness: number,
  totalLaps: number,
  emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void,
  isHumanControlled = car.config.isPlayer
): void {
  // Currently serving stationary pit service
  if (car.pitTimer > 0) {
    car.pitTimer = Math.max(0, car.pitTimer - dt);
    if (car.pitTimer === 0) {
      const next: TyreCompound = car.targetCompound;
      car.tyreCompound = next;
      car.tyreWear = 100;
      car.fuel = 100;
      car.pitStops += 1;
      car.pitRequested = false;
      car.pitCooldown = 14.0;
      car.visual.root.userData.lastCompound = next;
      if (car.config.isPlayer && emitToast) {
        emitToast(
          `PIT STOP · ${PIT_STOP_DURATION.toFixed(1)}s`,
          `${COMPOUND_SPECS[next].label.toUpperCase()} fitted · Fuel 100%`,
          'cyan'
        );
      }
    }
    return;
  }

  if (car.pitCooldown > 0) {
    car.pitCooldown = Math.max(0, car.pitCooldown - dt);
    return;
  }

  if (!isHumanControlled) {
    evaluateAiPitRequest(car, trackWetness, totalLaps);
  }

  if (!car.pitRequested) return;
  if (!isInPitWindow(car.physics.trackT)) return;

  // Human-controlled cars pit seamlessly inside the pit window (<= 220 km/h)
  const canEnter = isHumanControlled ? car.physics.speed <= 64 : true;
  if (canEnter) {
    car.pitTimer = PIT_STOP_DURATION;
    car.physics.vx = 0;
    car.physics.vz = 0;
    car.physics.speed = 0;
    car.physics.forwardSpeed = 0;
    car.physics.lateralSpeed = 0;
    if (car.config.isPlayer && emitToast) {
      emitToast(
        'BOXING FOR SERVICE',
        `Fitting ${COMPOUND_SPECS[car.targetCompound].label.toUpperCase()} tyres`,
        'amber'
      );
    }
  }
}
