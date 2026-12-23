import { CONFIG, type TyreCompound } from '../config';
import type { TrackGenerator } from '../track/TrackGenerator';
import type { RaceToast } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import { COMPOUND_SPECS } from '../vehicle/TyreModel';

export const PIT_STOP_DURATION = 2.6;
/** Real F1 pit lane speed limit: 80 km/h (22.2 m/s). */
export const PIT_LIMITER_SPEED_MS = 80 / 3.6;
/** Entering pit lane above ~130 km/h triggers a speeding penalty. */
export const PIT_ENTRY_SPEEDING_MS = 130 / 3.6;

export type PitStopPhase = 'none' | 'entry' | 'box_stop' | 'exit';
export type WheelCornerState = 'old' | 'removing' | 'fitting' | 'locked';
export type PitReleaseGrade = 'none' | 'perfect' | 'good' | 'early' | 'slow';
export type PitStopRating = 'blistering' | 'clean' | 'slow' | null;

export interface PitSequenceSnapshot {
  phase: PitStopPhase;
  elapsed: number;
  stationaryTime: number;
  jackState: 'down' | 'raising' | 'up' | 'dropping';
  jackLiftMeters: number;
  corners: [WheelCornerState, WheelCornerState, WheelCornerState, WheelCornerState];
  cornerProgress: [number, number, number, number];
  gantryLight: 'red' | 'amber' | 'green';
  releaseWindowOpen: boolean;
  releaseGrade: PitReleaseGrade;
  limiterActive: boolean;
  speedingPenaltyIssued: boolean;
  laneProgress: number; // 0..1
  previousCompound: TyreCompound;
  targetCompound: TyreCompound;
  stopRating: PitStopRating;
  lastStationaryTime: number | null;
}

interface CornerPlan {
  removeEnd: number;
  fitEnd: number;
  lockEnd: number;
  gunFiredRemove: boolean;
  gunFiredFit: boolean;
}

function wrapT(t: number): number {
  let r = t % 1;
  if (r < 0) r += 1;
  return r;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return u * u * (3 - 2 * u);
}

/**
 * Checks whether spline parameter t falls within the main-straight pit service window.
 */
export function isInPitWindow(t: number): boolean {
  return t >= CONFIG.track.pitStartT || t <= CONFIG.track.pitEndT;
}

/**
 * Real F1-style interactive pit stop state machine for the player car:
 *   entry    -> slows onto 80 km/h limiter, glides into parallel pit lane (-18.5 m)
 *   box_stop -> jacks up chassis, 4 staggered wheel-gun corners, live tyre swap,
 *               interactive gantry light launch mini-game (press W/Space on GREEN)
 *   exit     -> drops jack, cruises down pit lane at 80 km/h, merges onto track,
 *               disengages limiter and restores full player control
 */
export class RealF1PitController {
  phase: PitStopPhase = 'none';
  elapsed = 0;
  stationaryTime = 0;
  jackState: 'down' | 'raising' | 'up' | 'dropping' = 'down';
  jackLiftMeters = 0;
  corners: [WheelCornerState, WheelCornerState, WheelCornerState, WheelCornerState] = ['old', 'old', 'old', 'old'];
  cornerProgress: [number, number, number, number] = [0, 0, 0, 0];
  gantryLight: 'red' | 'amber' | 'green' = 'red';
  releaseWindowOpen = false;
  releaseGrade: PitReleaseGrade = 'none';
  limiterActive = false;
  speedingPenaltyIssued = false;
  laneProgress = 0;
  previousCompound: TyreCompound = 'S';
  targetCompound: TyreCompound = 'M';
  stopRating: PitStopRating = null;
  lastStationaryTime: number | null = null;

  private entryStartT: number = CONFIG.track.pitStartT;
  private exitEndT: number = CONFIG.track.pitEndT;
  private boxT = 0.99;
  private releaseHoldPenalty = 0;
  private autoReleaseTimer = 0;
  private compoundSwapped = false;
  private cornerPlans: CornerPlan[] = [];
  private launchBoostTimer = 0;
  private postExitBannerTimer = 0;

  isActive(): boolean {
    return this.phase !== 'none';
  }

  getLaunchBoostMultiplier(): number {
    return this.launchBoostTimer > 0 ? 1.12 : 1.0;
  }

  reset(): void {
    this.phase = 'none';
    this.elapsed = 0;
    this.stationaryTime = 0;
    this.jackState = 'down';
    this.jackLiftMeters = 0;
    this.corners = ['old', 'old', 'old', 'old'];
    this.cornerProgress = [0, 0, 0, 0];
    this.gantryLight = 'red';
    this.releaseWindowOpen = false;
    this.releaseGrade = 'none';
    this.limiterActive = false;
    this.speedingPenaltyIssued = false;
    this.laneProgress = 0;
    this.stopRating = null;
    this.lastStationaryTime = null;
    this.releaseHoldPenalty = 0;
    this.autoReleaseTimer = 0;
    this.compoundSwapped = false;
    this.cornerPlans = [];
    this.launchBoostTimer = 0;
    this.postExitBannerTimer = 0;
  }

  beginEntry(
    car: Vehicle,
    entrySpeedMs: number,
    emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void,
    onSpeedingPenalty?: () => void
  ): boolean {
    if (this.phase !== 'none') return false;

    this.phase = 'entry';
    this.elapsed = 0;
    this.stationaryTime = 0;
    this.laneProgress = 0;
    // Start smoothly from the car's current spline t if already inside the pit entry zone.
    const tNow = car.physics.trackT;
    this.entryStartT = tNow >= CONFIG.track.pitStartT && tNow < 0.985 ? tNow : CONFIG.track.pitStartT;
    this.exitEndT = CONFIG.track.pitEndT;
    this.boxT = 0.99;
    this.jackState = 'down';
    this.jackLiftMeters = 0;
    this.corners = ['old', 'old', 'old', 'old'];
    this.cornerProgress = [0, 0, 0, 0];
    this.gantryLight = 'red';
    this.releaseWindowOpen = false;
    this.releaseGrade = 'none';
    this.limiterActive = true;
    this.previousCompound = car.tyreCompound;
    this.targetCompound = car.targetCompound;
    this.stopRating = null;
    this.lastStationaryTime = null;
    this.releaseHoldPenalty = 0;
    this.autoReleaseTimer = 0;
    this.compoundSwapped = false;
    this.speedingPenaltyIssued = false;

    // Realistic independent wheel-gun schedules for FL, FR, RL, RR (~1.95 - 2.65 s total!)
    this.cornerPlans = [0, 1, 2, 3].map((idx) => {
      const jitter = Math.random() * 0.28 + (idx === 1 ? 0.06 : 0);
      const removeEnd = 0.42 + jitter * 0.45;
      const fitEnd = removeEnd + 0.72 + jitter * 0.55;
      const lockEnd = fitEnd + 0.36 + jitter * 0.4;
      return { removeEnd, fitEnd, lockEnd, gunFiredRemove: false, gunFiredFit: false };
    });

    if (entrySpeedMs > PIT_ENTRY_SPEEDING_MS) {
      this.speedingPenaltyIssued = true;
      onSpeedingPenalty?.();
      emitToast?.('SPEEDING IN PIT LANE', '+5s penalty · Slow to 80 km/h before the line', 'red');
    } else {
      emitToast?.('PIT LIMITER ON · 80 KM/H', `Boxing for ${COMPOUND_SPECS[car.targetCompound].label.toUpperCase()}`, 'amber');
    }
    return true;
  }

  /**
   * Interactive F1 release button (called when player presses W / Up / Space during box_stop).
   */
  triggerReleaseInput(
    emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void,
    onReleaseChime?: (perfect: boolean) => void
  ): void {
    if (this.phase !== 'box_stop' || this.releaseGrade !== 'none') return;

    if (this.gantryLight === 'green' && this.releaseWindowOpen) {
      this.releaseGrade = this.autoReleaseTimer <= 0.35 ? 'perfect' : 'good';
      this.launchBoostTimer = this.releaseGrade === 'perfect' ? 1.8 : 0.7;
      onReleaseChime?.(this.releaseGrade === 'perfect');
      if (this.releaseGrade === 'perfect') {
        emitToast?.('BLISTERING RELEASE!', 'Perfect reaction off the lights', 'purple');
      } else {
        emitToast?.('CLEAN RELEASE', 'Pit exit clear', 'green');
      }
      this.beginExit();
    } else if (this.gantryLight === 'amber') {
      // Slightly premature release -> crew holds car momentarily
      this.releaseGrade = 'early';
      this.releaseHoldPenalty = 0.42;
      emitToast?.('HOLD — EARLY RELEASE', 'Crew tightening wheel nut (+0.4s)', 'amber');
    }
  }

  private beginExit(): void {
    this.phase = 'exit';
    this.jackState = 'dropping';
    this.releaseWindowOpen = false;
    this.lastStationaryTime = Math.round(this.stationaryTime * 100) / 100;
    if (this.stationaryTime < 2.2) {
      this.stopRating = 'blistering';
    } else if (this.stationaryTime < 2.75) {
      this.stopRating = 'clean';
    } else {
      this.stopRating = 'slow';
    }
  }

  step(
    car: Vehicle,
    dt: number,
    track: TrackGenerator,
    callbacks: {
      onWheelGun?: (cornerIdx: number) => void;
      onJackClunk?: () => void;
      onReleaseChime?: (perfect: boolean) => void;
      onCompoundSwap?: (compound: TyreCompound) => void;
      emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void;
    } = {}
  ): void {
    if (this.launchBoostTimer > 0) {
      this.launchBoostTimer = Math.max(0, this.launchBoostTimer - dt);
    }
    if (this.postExitBannerTimer > 0) {
      this.postExitBannerTimer = Math.max(0, this.postExitBannerTimer - dt);
    }
    if (this.phase === 'none') return;

    this.elapsed += dt;
    const pitOffset = CONFIG.track.pitOffsetX; // -18.5 m (left side parallel lane)
    const entrySpan = wrapT(this.boxT - this.entryStartT);
    const exitSpan = wrapT(this.exitEndT - this.boxT);
    const totalSpan = Math.max(0.02, entrySpan + exitSpan);

    if (this.phase === 'entry') {
      // Glide from pit entry -> pit box at 80 km/h, braking gently in final 20%
      const speedTarget = this.laneProgress < 0.25 ? PIT_LIMITER_SPEED_MS : Math.max(9.5, PIT_LIMITER_SPEED_MS * (1 - (this.laneProgress - 0.25) * 4.2));
      const dtLane = (speedTarget / track.totalLength) * dt;
      this.laneProgress = Math.min(entrySpan / totalSpan, this.laneProgress + dtLane / totalSpan);

      const u = Math.min(1, (this.laneProgress * totalSpan) / Math.max(0.001, entrySpan));
      const t = wrapT(this.entryStartT + u * entrySpan);
      const lat = pitOffset * smoothstep(0.0, 0.45, u);
      const pt = track.getPointAt(t, lat, 0);
      const heading = Math.atan2(pt.sample.tx, pt.sample.tz);

      car.physics.x = pt.x;
      car.physics.y = pt.y;
      car.physics.z = pt.z;
      car.physics.heading = heading;
      car.physics.trackT = t;
      car.physics.lateralOffset = lat;
      car.physics.vx = Math.sin(heading) * speedTarget;
      car.physics.vz = Math.cos(heading) * speedTarget;
      car.physics.speed = speedTarget;
      car.physics.forwardSpeed = speedTarget;
      car.physics.lateralSpeed = 0;
      car.physics.brakeValue = u > 0.7 ? 0.65 : 0.1;
      car.physics.throttleValue = u > 0.7 ? 0 : 0.35;
      car.physics.wheelSpinAngle += (speedTarget / 0.34) * dt;

      if (u >= 0.995) {
        this.phase = 'box_stop';
        this.jackState = 'raising';
        car.physics.vx = 0;
        car.physics.vz = 0;
        car.physics.speed = 0;
        car.physics.forwardSpeed = 0;
        car.physics.lateralSpeed = 0;
        car.physics.brakeValue = 0;
        car.physics.throttleValue = 0;
        callbacks.onJackClunk?.();
      }
      return;
    }

    if (this.phase === 'box_stop') {
      this.stationaryTime += dt;
      const boxPt = track.getPointAt(this.boxT, pitOffset, 0);

      // Jack lift choreography (smooth hydraulic raise up to +0.24 m)
      if (this.jackLiftMeters < 0.24) {
        this.jackLiftMeters = Math.min(0.24, this.jackLiftMeters + dt * 1.15);
        this.jackState = this.jackLiftMeters >= 0.23 ? 'up' : 'raising';
      }
      car.physics.x = boxPt.x;
      car.physics.y = boxPt.y + this.jackLiftMeters;
      car.physics.z = boxPt.z;
      car.physics.heading = Math.atan2(boxPt.sample.tx, boxPt.sample.tz);
      car.physics.speed = 0;
      car.physics.forwardSpeed = 0;
      car.physics.lateralSpeed = 0;

      // Update 4 independent wheel-gun corners
      const workTime = Math.max(0, this.stationaryTime - 0.18 - this.releaseHoldPenalty);
      let allLocked = true;
      let anyFitting = false;

      for (let i = 0; i < 4; i++) {
        const plan = this.cornerPlans[i];
        if (!plan) continue;
        if (workTime <= 0) {
          this.corners[i] = 'old';
          this.cornerProgress[i] = 0;
          allLocked = false;
        } else if (workTime < plan.removeEnd) {
          this.corners[i] = 'removing';
          this.cornerProgress[i] = Math.min(0.35, (workTime / plan.removeEnd) * 0.35);
          allLocked = false;
          if (!plan.gunFiredRemove) {
            plan.gunFiredRemove = true;
            callbacks.onWheelGun?.(i);
          }
        } else if (workTime < plan.fitEnd) {
          this.corners[i] = 'fitting';
          this.cornerProgress[i] = 0.35 + ((workTime - plan.removeEnd) / (plan.fitEnd - plan.removeEnd)) * 0.45;
          anyFitting = true;
          allLocked = false;
        } else if (workTime < plan.lockEnd) {
          this.corners[i] = 'fitting';
          this.cornerProgress[i] = 0.8 + ((workTime - plan.fitEnd) / (plan.lockEnd - plan.fitEnd)) * 0.2;
          anyFitting = true;
          allLocked = false;
          if (!plan.gunFiredFit) {
            plan.gunFiredFit = true;
            callbacks.onWheelGun?.(i);
          }
        } else {
          this.corners[i] = 'locked';
          this.cornerProgress[i] = 1;
        }
      }

      // Live tyre compound swap once crew begins fitting fresh set
      if (anyFitting && !this.compoundSwapped) {
        this.compoundSwapped = true;
        car.tyreCompound = this.targetCompound;
        car.tyreWear = 100;
        car.fuel = 100;
        car.visual.root.userData.lastCompound = this.targetCompound;
        callbacks.onCompoundSwap?.(this.targetCompound);
      }

      // Overhead gantry light progression: RED -> AMBER (almost locked) -> GREEN (GO!)
      if (allLocked) {
        if (!this.releaseWindowOpen) {
          this.releaseWindowOpen = true;
          this.gantryLight = 'green';
          callbacks.onReleaseChime?.(true);
        }
        this.autoReleaseTimer += dt;
        // Auto-release after 0.9 s so players are never stuck in the box
        if (this.autoReleaseTimer >= 0.9) {
          this.releaseGrade = 'slow';
          this.beginExit();
        }
      } else if (anyFitting) {
        this.gantryLight = 'amber';
      } else {
        this.gantryLight = 'red';
      }
      return;
    }

    if (this.phase === 'exit') {
      // Smoothly drop jack onto asphalt
      if (this.jackLiftMeters > 0) {
        this.jackLiftMeters = Math.max(0, this.jackLiftMeters - dt * 1.6);
        this.jackState = this.jackLiftMeters <= 0.01 ? 'down' : 'dropping';
        if (this.jackLiftMeters === 0) callbacks.onJackClunk?.();
      }

      const speedTarget = PIT_LIMITER_SPEED_MS;
      const dtLane = (speedTarget / track.totalLength) * dt;
      this.laneProgress = Math.min(1, this.laneProgress + dtLane / totalSpan);

      const exitFrac = Math.max(0, Math.min(1, ((this.laneProgress * totalSpan) - entrySpan) / Math.max(0.001, exitSpan)));
      const t = wrapT(this.boxT + exitFrac * exitSpan);
      const lat = pitOffset * (1 - smoothstep(0.45, 1.0, exitFrac));
      const pt = track.getPointAt(t, lat, 0);
      const heading = Math.atan2(pt.sample.tx, pt.sample.tz);

      car.physics.x = pt.x;
      car.physics.y = pt.y + this.jackLiftMeters;
      car.physics.z = pt.z;
      car.physics.heading = heading;
      car.physics.trackT = t;
      car.physics.lateralOffset = lat;
      car.physics.vx = Math.sin(heading) * speedTarget;
      car.physics.vz = Math.cos(heading) * speedTarget;
      car.physics.speed = speedTarget;
      car.physics.forwardSpeed = speedTarget;
      car.physics.lateralSpeed = 0;
      car.physics.throttleValue = 0.72;
      car.physics.brakeValue = 0;
      car.physics.wheelSpinAngle += (speedTarget / 0.34) * dt;

      if (exitFrac >= 0.995) {
        const finalTime = this.lastStationaryTime ?? this.stationaryTime;
        car.tyreCompound = this.targetCompound;
        car.tyreWear = 100;
        car.fuel = 100;
        car.pitStops += 1;
        car.pitRequested = false;
        car.pitCooldown = 14.0;
        car.visual.root.userData.lastCompound = this.targetCompound;
        const ratingLabel =
          this.stopRating === 'blistering' ? 'BLISTERING' : this.stopRating === 'clean' ? 'CLEAN' : 'SLOW';
        callbacks.emitToast?.(
          `PIT STOP · ${finalTime.toFixed(2)}s (${ratingLabel})`,
          `${COMPOUND_SPECS[this.targetCompound].label.toUpperCase()} fitted · Limiter OFF`,
          this.stopRating === 'blistering' ? 'purple' : 'cyan'
        );
        this.phase = 'none';
        this.limiterActive = false;
        this.postExitBannerTimer = 2.6;
      }
    }
  }

  getSnapshot(): PitSequenceSnapshot | null {
    if (this.phase === 'none' && this.postExitBannerTimer <= 0) return null;
    return {
      phase: this.phase,
      elapsed: this.elapsed,
      stationaryTime: this.stationaryTime,
      jackState: this.jackState,
      jackLiftMeters: this.jackLiftMeters,
      corners: [...this.corners] as [WheelCornerState, WheelCornerState, WheelCornerState, WheelCornerState],
      cornerProgress: [...this.cornerProgress] as [number, number, number, number],
      gantryLight: this.gantryLight,
      releaseWindowOpen: this.releaseWindowOpen,
      releaseGrade: this.releaseGrade,
      limiterActive: this.limiterActive,
      speedingPenaltyIssued: this.speedingPenaltyIssued,
      laneProgress: this.laneProgress,
      previousCompound: this.previousCompound,
      targetCompound: this.targetCompound,
      stopRating: this.stopRating,
      lastStationaryTime: this.lastStationaryTime,
    };
  }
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
 * Legacy simple stationary pit stop update (kept for AI cars & backwards-compatible unit tests).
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
