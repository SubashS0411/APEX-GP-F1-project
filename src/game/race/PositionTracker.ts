import type { RaceToast, StandingEntry } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import type { PenaltySystem } from './PenaltySystem';

/**
 * Stable race position tracker using lap + monotonic spline progress.
 * Computes gap to leader, interval to car ahead, lapped-car status,
 * position-change deltas, and overtake toast notifications.
 */
export class PositionTracker {
  private readonly lastPositions = new Map<string, number>();
  private readonly lastDeltas = new Map<string, number>();
  private readonly deltaTimers = new Map<string, number>();
  private lastPlayerRank: number | null = null;
  private lastAheadCode: string | null = null;
  private initialized = false;

  reset(): void {
    this.lastPositions.clear();
    this.lastDeltas.clear();
    this.deltaTimers.clear();
    this.lastPlayerRank = null;
    this.lastAheadCode = null;
    this.initialized = false;
  }

  compute(
    cars: Vehicle[],
    trackLength: number,
    totalLaps: number,
    totalRaceTime: number,
    overallBestDriverId: string | null,
    overallBestLap: number | null,
    penalties: PenaltySystem,
    dt: number,
    emitToast?: (text: string, subtext: string | undefined, tone: RaceToast['tone']) => void,
    applyPenaltiesToOrder = false
  ): StandingEntry[] {
    const sorted = [...cars].sort((a, b) => {
      if (a.finished && b.finished) {
        const ta = (a.finishTime ?? Infinity) + (applyPenaltiesToOrder ? penalties.getPenaltySeconds(a.config.id) : 0);
        const tb = (b.finishTime ?? Infinity) + (applyPenaltiesToOrder ? penalties.getPenaltySeconds(b.config.id) : 0);
        return ta - tb;
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress.raceScore - a.progress.raceScore;
    });

    const leader = sorted[0];
    const refSpeed = 58;

    // Update position-change arrow timers & overtake detection
    sorted.forEach((car, idx) => {
      const rank = idx + 1;
      const prevRank = this.lastPositions.get(car.config.id);
      if (this.initialized && prevRank !== undefined && prevRank !== rank) {
        const delta = prevRank - rank; // positive = gained position
        this.lastDeltas.set(car.config.id, delta);
        this.deltaTimers.set(car.config.id, 3.8);
        if (delta > 0) {
          car.overtakeCount += delta;
        }
        if (car.config.isPlayer && totalRaceTime > 1.2 && emitToast) {
          if (delta > 0) {
            const passed = this.lastAheadCode ? `Overtake on ${this.lastAheadCode}` : undefined;
            emitToast(`P${prevRank} → P${rank}`, passed, 'green');
          } else {
            emitToast(`P${prevRank} → P${rank}`, 'Position lost', 'amber');
          }
        }
      } else {
        const timer = (this.deltaTimers.get(car.config.id) ?? 0) - dt;
        if (timer <= 0) {
          this.lastDeltas.set(car.config.id, 0);
          this.deltaTimers.set(car.config.id, 0);
        } else {
          this.deltaTimers.set(car.config.id, timer);
        }
      }
      this.lastPositions.set(car.config.id, rank);
    });

    const pIdx = sorted.findIndex((c) => c.config.isPlayer);
    if (pIdx >= 0) {
      this.lastPlayerRank = pIdx + 1;
      this.lastAheadCode = pIdx > 0 ? sorted[pIdx - 1].config.code : null;
    }
    this.initialized = true;

    return sorted.map((car, idx) => {
      let gapSeconds = 0;
      let intervalSeconds = 0;
      let lapsDown = 0;

      if (idx > 0) {
        const ahead = sorted[idx - 1];
        if (car.finished && leader.finished) {
          const leaderTotal =
            (leader.finishTime ?? 0) + (applyPenaltiesToOrder ? penalties.getPenaltySeconds(leader.config.id) : 0);
          const carTotal =
            (car.finishTime ?? 0) + (applyPenaltiesToOrder ? penalties.getPenaltySeconds(car.config.id) : 0);
          const aheadTotal =
            (ahead.finishTime ?? 0) + (applyPenaltiesToOrder ? penalties.getPenaltySeconds(ahead.config.id) : 0);
          gapSeconds = Math.max(0, carTotal - leaderTotal);
          intervalSeconds = Math.max(0, carTotal - aheadTotal);
        } else {
          const scoreGap = Math.max(0, leader.progress.raceScore - car.progress.raceScore);
          const scoreInt = Math.max(0, ahead.progress.raceScore - car.progress.raceScore);
          lapsDown = Math.floor(scoreGap);
          gapSeconds = (scoreGap * trackLength) / refSpeed;
          intervalSeconds = (scoreInt * trackLength) / refSpeed;
        }
      }

      const penaltySec = penalties.getPenaltySeconds(car.config.id);
      const baseTime = car.finished ? (car.finishTime ?? totalRaceTime) : totalRaceTime;

      return {
        id: car.config.id,
        position: idx + 1,
        code: car.config.code,
        name: car.config.name,
        number: car.config.number,
        team: car.config.team,
        primaryColor: car.config.primaryColor,
        compound: car.tyreCompound ?? car.config.compound,
        isPlayer: car.config.isPlayer,
        lap: Math.min(totalLaps, car.finished ? totalLaps : car.lapTimes.length + 1),
        lapsDown,
        gapSeconds,
        intervalSeconds,
        positionDelta: this.lastDeltas.get(car.config.id) ?? 0,
        penaltySeconds: penaltySec,
        trackWarnings: penalties.getWarnings(car.config.id),
        overtakes: car.overtakeCount,
        tyreHealth: Math.round(car.tyreWear ?? 100),
        pitStops: car.pitStops ?? 0,
        isInPit: (car.pitTimer ?? 0) > 0,
        totalTime: car.finished && applyPenaltiesToOrder ? baseTime + penaltySec : baseTime,
        lastLapTime: car.lastLapTime,
        bestLapTime: car.bestLapTime,
        lapTimes: [...car.lapTimes],
        hasFastestLap: car.config.id === overallBestDriverId && overallBestLap !== null,
        finished: car.finished,
      };
    });
  }

  getLastPlayerRank(): number | null {
    return this.lastPlayerRank;
  }
}
