import { CONFIG } from '../config';
import type { TrackGenerator } from './TrackGenerator';

export interface CarProgress {
  nextCheckpoint: number;
  lastPassedCheckpoint: number;
  lap: number;
  prevT: number;
  currentSector: number;
  sectorStartTime: number;
  wrongWay: boolean;
  /** Monotonic progress score for live position sorting. */
  raceScore: number;
}

export interface CheckpointEvent {
  crossedStartFinish: boolean;
  completedLap: boolean;
  completedSector: number | null;
}

/**
 * Tracks ordered progression through 12 invisible gates around the loop.
 * Prevents lap-skipping or reversing over the start/finish line.
 */
export class CheckpointSystem {
  readonly gateTs: number[] = [];
  readonly count: number;

  constructor(private readonly track: TrackGenerator, count: number = CONFIG.race.checkpointCount) {
    this.count = count;
    for (let i = 0; i < count; i++) {
      this.gateTs.push(i / count);
    }
  }

  createInitialProgress(startT: number): CarProgress {
    return {
      // Gate 0 is the start/finish line; cars begin just behind it so gate 1 is next after crossing start
      nextCheckpoint: 1,
      lastPassedCheckpoint: 0,
      lap: 1,
      prevT: startT,
      currentSector: 0,
      sectorStartTime: 0,
      wrongWay: false,
      raceScore: startT > 0.5 ? startT - 1 : startT,
    };
  }

  /**
   * Checks whether moving from prevT to currT crossed gateT in the forward direction.
   */
  static didCrossForward(prevT: number, currT: number, gateT: number): boolean {
    const delta = currT - prevT;
    // Ignore normal wrap from 0.99 -> 0.01 by normalizing signed delta
    if (delta < -0.5) {
      // Wrapped forward across 0
      return gateT > prevT || gateT <= currT;
    }
    if (delta > 0.5) {
      // Wrapped backward across 0
      return false;
    }
    return prevT < gateT && currT >= gateT;
  }

  update(
    progress: CarProgress,
    currT: number,
    headingX: number,
    headingZ: number,
    tangentX: number,
    tangentZ: number,
    speed: number,
    totalRaceTime: number
  ): CheckpointEvent {
    const event: CheckpointEvent = {
      crossedStartFinish: false,
      completedLap: false,
      completedSector: null,
    };

    const dot = headingX * tangentX + headingZ * tangentZ;
    progress.wrongWay = speed > 2.5 && dot < -0.35;

    const prevT = progress.prevT;
    const expectedGate = progress.nextCheckpoint;
    const gateT = this.gateTs[expectedGate];

    if (CheckpointSystem.didCrossForward(prevT, currT, gateT)) {
      progress.lastPassedCheckpoint = expectedGate;
      if (expectedGate === 0) {
        // Only count a completed lap if all previous checkpoints were passed in order
        event.crossedStartFinish = true;
        event.completedLap = true;
        event.completedSector = 2;
        progress.lap += 1;
        progress.nextCheckpoint = 1;
        progress.currentSector = 0;
        progress.sectorStartTime = totalRaceTime;
      } else {
        const sectorSize = Math.floor(this.count / 3);
        const newSector = Math.min(2, Math.floor(expectedGate / sectorSize));
        if (newSector !== progress.currentSector) {
          event.completedSector = progress.currentSector;
          progress.currentSector = newSector;
          progress.sectorStartTime = totalRaceTime;
        }
        progress.nextCheckpoint = (expectedGate + 1) % this.count;
      }
    }

    // Smooth monotonic race progress score for live rankings
    let lapProgress = currT;
    if (progress.lap === 1 && progress.lastPassedCheckpoint === 0 && currT > 0.75) {
      // Still on starting grid behind finish line
      lapProgress = currT - 1;
    } else if (progress.nextCheckpoint === 0 && currT < 0.25) {
      // Guard edge case before gate 0 officially triggers
      lapProgress = 0.999;
    }
    progress.raceScore = (progress.lap - 1) + lapProgress;
    progress.prevT = currT;
    return event;
  }

  getResetPose(progress: CarProgress): { x: number; y: number; z: number; heading: number; t: number } {
    const t = this.gateTs[progress.lastPassedCheckpoint];
    const s = this.track.getSampleAtT(t);
    return {
      x: s.x,
      y: s.y,
      z: s.z,
      heading: Math.atan2(s.tx, s.tz),
      t: s.t,
    };
  }
}
