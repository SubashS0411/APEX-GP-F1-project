import { AI_CONFIG } from '../ai/aiConfig';
import { CONFIG } from '../config';
import type { CheckpointEvent } from '../track/Checkpoints';
import type { RaceToast, StandingEntry } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import { PenaltySystem } from './PenaltySystem';
import { PositionTracker } from './PositionTracker';

export interface RaceBanner {
  text: string;
  tone: 'cyan' | 'purple' | 'red' | 'amber';
  remaining: number;
}

interface ActiveToast {
  toast: RaceToast;
  remaining: number;
}

export class RaceManager {
  readonly positionTracker = new PositionTracker();
  readonly penalties = new PenaltySystem();

  totalLaps: number = CONFIG.race.totalLaps;
  totalRaceTime = 0;
  countdownTimer = 0;
  countdownLights = 0;
  showGo = false;
  goTimer = 0;
  overallBestLap: number | null = null;
  overallBestDriverId: string | null = null;
  overallBestSectors: (number | null)[] = [null, null, null];
  banner: RaceBanner | null = null;
  finishedSnapshot: StandingEntry[] = [];
  private activeToasts: ActiveToast[] = [];
  private nextToastId = 1;
  private lastCountdownLit = 0;

  onCountdownCue?: (lightIndex: number) => void;
  onLapCompleted?: (isBest: boolean, isFinalLap: boolean) => void;

  setTotalLaps(laps: number): void {
    this.totalLaps = laps;
  }

  reset(): void {
    this.totalRaceTime = 0;
    this.countdownTimer = 0;
    this.countdownLights = 0;
    this.showGo = false;
    this.goTimer = 0;
    this.overallBestLap = null;
    this.overallBestDriverId = null;
    this.overallBestSectors = [null, null, null];
    this.banner = null;
    this.finishedSnapshot = [];
    this.activeToasts = [];
    this.lastCountdownLit = 0;
    this.positionTracker.reset();
    this.penalties.reset();
  }

  emitToast = (text: string, subtext: string | undefined, tone: RaceToast['tone'], duration = 3.2): void => {
    this.activeToasts.unshift({
      toast: { id: this.nextToastId++, text, subtext, tone },
      remaining: duration,
    });
    if (this.activeToasts.length > AI_CONFIG.maxToasts) {
      this.activeToasts.length = AI_CONFIG.maxToasts;
    }
  };

  getToasts(): RaceToast[] {
    return this.activeToasts.map((t) => t.toast);
  }

  updateCountdown(dt: number): boolean {
    this.countdownTimer += dt;
    const interval = CONFIG.race.countdownLightInterval;
    const lit = Math.min(5, Math.floor(this.countdownTimer / interval));
    this.countdownLights = lit;

    if (lit > this.lastCountdownLit && lit <= 5) {
      this.lastCountdownLit = lit;
      this.onCountdownCue?.(lit);
    }

    if (this.countdownTimer >= interval * 5 + 0.72) {
      this.countdownLights = 0;
      this.showGo = true;
      this.goTimer = CONFIG.race.countdownGoHold;
      this.onCountdownCue?.(0);
      return true;
    }
    return false;
  }

  updateActive(dt: number): void {
    this.totalRaceTime += dt;
    if (this.showGo) {
      this.goTimer -= dt;
      if (this.goTimer <= 0) {
        this.showGo = false;
      }
    }
    if (this.banner) {
      this.banner.remaining -= dt;
      if (this.banner.remaining <= 0) {
        this.banner = null;
      }
    }
    for (let i = this.activeToasts.length - 1; i >= 0; i--) {
      this.activeToasts[i].remaining -= dt;
      if (this.activeToasts[i].remaining <= 0) {
        this.activeToasts.splice(i, 1);
      }
    }
  }

  showBanner(text: string, tone: RaceBanner['tone'], duration = 2.0): void {
    this.banner = { text, tone, remaining: duration };
  }

  processCheckpointEvent(car: Vehicle, event: CheckpointEvent): boolean {
    let playerJustFinished = false;

    if (event.completedSector !== null && !event.completedLap) {
      const secIdx = event.completedSector;
      const sectorTime = this.totalRaceTime - car.progress.sectorStartTime;
      const validTime = Math.max(0.5, sectorTime);

      const bestOverall = this.overallBestSectors[secIdx];
      const bestPersonal = car.bestSectorTimes[secIdx];
      if (bestOverall === null || validTime < bestOverall) {
        this.overallBestSectors[secIdx] = validTime;
        car.sectorStates[secIdx] = 'purple';
      } else if (bestPersonal === null || validTime < bestPersonal) {
        car.sectorStates[secIdx] = 'green';
      } else {
        car.sectorStates[secIdx] = 'yellow';
      }
      if (bestPersonal === null || validTime < bestPersonal) {
        car.bestSectorTimes[secIdx] = validTime;
      }
    }

    if (event.completedLap && !car.finished) {
      const lapTime = this.totalRaceTime - car.lapStartTime;
      car.lapStartTime = this.totalRaceTime;
      car.lastLapTime = lapTime;
      car.lapTimes.push(lapTime);

      let isNewPersonalBest = false;
      if (car.bestLapTime === null || lapTime < car.bestLapTime) {
        car.bestLapTime = lapTime;
        isNewPersonalBest = true;
      }

      let isOverallBest = false;
      if (this.overallBestLap === null || lapTime < this.overallBestLap) {
        this.overallBestLap = lapTime;
        this.overallBestDriverId = car.config.id;
        isOverallBest = true;
      }

      car.sectorStates = ['none', 'none', 'none'];

      if (car.lapTimes.length >= this.totalLaps) {
        car.finished = true;
        car.finishTime = this.totalRaceTime;
        if (car.config.isPlayer) {
          playerJustFinished = true;
        }
      } else if (car.config.isPlayer) {
        const nextLap = car.lapTimes.length + 1;
        const isFinalLap = nextLap === this.totalLaps;
        if (isOverallBest || isNewPersonalBest) {
          this.showBanner(isFinalLap ? 'FINAL LAP · BEST LAP' : 'NEW BEST LAP', 'purple', 2.4);
        } else if (isFinalLap) {
          this.showBanner('FINAL LAP', 'cyan', 2.2);
        }
        this.onLapCompleted?.(isOverallBest || isNewPersonalBest, isFinalLap);
      }
    }

    return playerJustFinished;
  }

  computeStandings(cars: Vehicle[], trackLength: number, dt = 0.016): StandingEntry[] {
    return this.positionTracker.compute(
      cars,
      trackLength,
      this.totalLaps,
      this.totalRaceTime,
      this.overallBestDriverId,
      this.overallBestLap,
      this.penalties,
      dt,
      this.emitToast,
      false
    );
  }

  freezeResults(cars: Vehicle[], trackLength: number): StandingEntry[] {
    this.finishedSnapshot = this.positionTracker.compute(
      cars,
      trackLength,
      this.totalLaps,
      this.totalRaceTime,
      this.overallBestDriverId,
      this.overallBestLap,
      this.penalties,
      0,
      undefined,
      true
    );
    return this.finishedSnapshot;
  }
}
