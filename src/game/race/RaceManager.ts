import { CONFIG } from '../config';
import type { CheckpointEvent } from '../track/Checkpoints';
import type { StandingEntry } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';

export interface RaceBanner {
  text: string;
  tone: 'cyan' | 'purple' | 'red' | 'amber';
  remaining: number;
}

export class RaceManager {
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
  private lastCountdownLit = 0;

  /** Fires optional audio cue when a countdown red light illuminates (1..5) or GO (0). */
  onCountdownCue?: (lightIndex: number) => void;
  onLapCompleted?: (isBest: boolean, isFinalLap: boolean) => void;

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
    this.lastCountdownLit = 0;
  }

  /**
   * Advances pre-race 5-light sequence. Returns true when lights go out and race begins.
   */
  updateCountdown(dt: number): boolean {
    this.countdownTimer += dt;
    const interval = CONFIG.race.countdownLightInterval;
    const lit = Math.min(5, Math.floor(this.countdownTimer / interval));
    this.countdownLights = lit;

    if (lit > this.lastCountdownLit && lit <= 5) {
      this.lastCountdownLit = lit;
      this.onCountdownCue?.(lit);
    }

    // Brief hold after 5th light before lights out -> GO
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

      // Reset sector highlights at start of new lap
      car.sectorStates = ['none', 'none', 'none'];

      // Check finish condition
      if (car.lapTimes.length >= CONFIG.race.totalLaps) {
        car.finished = true;
        car.finishTime = this.totalRaceTime;
        if (car.config.isPlayer) {
          playerJustFinished = true;
        }
      } else if (car.config.isPlayer) {
        const nextLap = car.lapTimes.length + 1;
        const isFinalLap = nextLap === CONFIG.race.totalLaps;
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

  /**
   * Computes sorted live race standings and estimated time gaps to the leader.
   */
  computeStandings(cars: Vehicle[], trackLength: number): StandingEntry[] {
    const sorted = [...cars].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress.raceScore - a.progress.raceScore;
    });

    const leader = sorted[0];
    const refSpeed = 58; // nominal gap estimate speed in m/s

    return sorted.map((car, idx) => {
      let gapSeconds = 0;
      if (idx > 0) {
        if (car.finished && leader.finished) {
          gapSeconds = Math.max(0, (car.finishTime ?? 0) - (leader.finishTime ?? 0));
        } else {
          const scoreGap = Math.max(0, leader.progress.raceScore - car.progress.raceScore);
          gapSeconds = (scoreGap * trackLength) / refSpeed;
        }
      }

      return {
        id: car.config.id,
        position: idx + 1,
        code: car.config.code,
        name: car.config.name,
        number: car.config.number,
        team: car.config.team,
        primaryColor: car.config.primaryColor,
        compound: car.config.compound,
        isPlayer: car.config.isPlayer,
        lap: Math.min(CONFIG.race.totalLaps, car.finished ? CONFIG.race.totalLaps : car.lapTimes.length + 1),
        gapSeconds,
        totalTime: car.finished ? car.finishTime ?? this.totalRaceTime : this.totalRaceTime,
        lastLapTime: car.lastLapTime,
        bestLapTime: car.bestLapTime,
        lapTimes: [...car.lapTimes],
        hasFastestLap: car.config.id === this.overallBestDriverId && this.overallBestLap !== null,
        finished: car.finished,
      };
    });
  }

  freezeResults(cars: Vehicle[], trackLength: number): StandingEntry[] {
    this.finishedSnapshot = this.computeStandings(cars, trackLength);
    return this.finishedSnapshot;
  }
}
