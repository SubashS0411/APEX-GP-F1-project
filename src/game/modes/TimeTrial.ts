import { getCircuitById, type CircuitId } from '../track/circuits';

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold';

/** [elapsedLapSec, x, y, z, heading] */
export type GhostSample = [number, number, number, number, number];

export interface SavedGhostLap {
  circuitId: CircuitId;
  lapTime: number;
  samples: GhostSample[];
}

const GHOST_KEY_PREFIX = 'apex_gp_ghost_';

export class TimeTrialGhost {
  private recording: GhostSample[] = [];
  private playback: SavedGhostLap | null = null;
  private sampleAccum = 0;

  loadBestGhost(circuitId: CircuitId): SavedGhostLap | null {
    try {
      const raw = localStorage.getItem(GHOST_KEY_PREFIX + circuitId);
      if (!raw) {
        this.playback = null;
        return null;
      }
      const parsed = JSON.parse(raw) as SavedGhostLap;
      if (!parsed || !Array.isArray(parsed.samples) || typeof parsed.lapTime !== 'number') {
        this.playback = null;
        return null;
      }
      this.playback = parsed;
      return parsed;
    } catch {
      this.playback = null;
      return null;
    }
  }

  startRecordingLap(): void {
    this.recording = [];
    this.sampleAccum = 0;
  }

  recordSample(lapTime: number, dt: number, x: number, y: number, z: number, heading: number): void {
    this.sampleAccum += dt;
    if (this.sampleAccum < 0.08) return;
    this.sampleAccum = 0;
    this.recording.push([
      Math.round(lapTime * 100) / 100,
      Math.round(x * 10) / 10,
      Math.round(y * 10) / 10,
      Math.round(z * 10) / 10,
      Math.round(heading * 100) / 100,
    ]);
  }

  /** Saves recorded lap if it beats the stored best ghost for this circuit. */
  finishLap(circuitId: CircuitId, lapTime: number): { isNewBest: boolean; medal: MedalTier } {
    const medal = computeTimeTrialMedal(circuitId, lapTime);
    if (!this.playback || lapTime < this.playback.lapTime) {
      const saved: SavedGhostLap = {
        circuitId,
        lapTime,
        samples: this.recording.slice(),
      };
      this.playback = saved;
      try {
        localStorage.setItem(GHOST_KEY_PREFIX + circuitId, JSON.stringify(saved));
      } catch {
        // ignore quota errors
      }
      this.recording = [];
      return { isNewBest: true, medal };
    }
    this.recording = [];
    return { isNewBest: false, medal };
  }

  samplePlayback(lapTime: number): { x: number; y: number; z: number; heading: number } | null {
    const samples = this.playback?.samples;
    if (!samples || samples.length < 2) return null;
    if (lapTime <= samples[0][0]) {
      return { x: samples[0][1], y: samples[0][2], z: samples[0][3], heading: samples[0][4] };
    }
    const last = samples[samples.length - 1];
    if (lapTime >= last[0]) {
      return { x: last[1], y: last[2], z: last[3], heading: last[4] };
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (lapTime >= a[0] && lapTime <= b[0]) {
        const span = Math.max(0.001, b[0] - a[0]);
        const f = (lapTime - a[0]) / span;
        let dh = b[4] - a[4];
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        return {
          x: a[1] + (b[1] - a[1]) * f,
          y: a[2] + (b[2] - a[2]) * f,
          z: a[3] + (b[3] - a[3]) * f,
          heading: a[4] + dh * f,
        };
      }
    }
    return null;
  }

  getBestTime(): number | null {
    return this.playback?.lapTime ?? null;
  }
}

export function computeTimeTrialMedal(circuitId: CircuitId, lapTime: number | null): MedalTier {
  if (lapTime === null || !Number.isFinite(lapTime)) return 'none';
  const c = getCircuitById(circuitId);
  if (lapTime <= c.goldLapSeconds) return 'gold';
  if (lapTime <= c.silverLapSeconds) return 'silver';
  if (lapTime <= c.bronzeLapSeconds) return 'bronze';
  return 'none';
}
