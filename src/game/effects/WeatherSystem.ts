export type WeatherMode = 'clear' | 'dynamic' | 'rain';
export type WeatherPhase = 'dry' | 'overcast' | 'rain' | 'drying';

export interface WeatherState {
  mode: WeatherMode;
  phase: WeatherPhase;
  /** Current falling rain intensity (0..1). */
  rainIntensity: number;
  /** Track surface wetness (0..1), rises with rain and dries gradually afterward. */
  trackWetness: number;
}

/**
 * Dynamic weather state machine driving rain intensity, track wetness,
 * sky/fog overcast darkening, tyre grip, and AI wet-weather pit strategy.
 */
export class WeatherSystem {
  mode: WeatherMode = 'dynamic';
  phase: WeatherPhase = 'dry';
  rainIntensity = 0;
  trackWetness = 0;
  private cycleTime = 0;

  setMode(mode: WeatherMode): void {
    this.mode = mode;
    this.reset();
  }

  reset(): void {
    this.cycleTime = 0;
    if (this.mode === 'rain') {
      this.phase = 'rain';
      this.rainIntensity = 0.85;
      this.trackWetness = 0.88;
    } else {
      this.phase = 'dry';
      this.rainIntensity = 0;
      this.trackWetness = 0;
    }
  }

  update(dt: number): void {
    if (this.mode === 'clear') {
      this.phase = 'dry';
      this.rainIntensity = Math.max(0, this.rainIntensity - dt * 0.25);
      this.trackWetness = Math.max(0, this.trackWetness - dt * 0.08);
      return;
    }

    if (this.mode === 'rain') {
      this.phase = 'rain';
      const targetRain = 0.82;
      this.rainIntensity += (targetRain - this.rainIntensity) * Math.min(1, dt * 0.5);
      this.trackWetness = Math.min(0.95, this.trackWetness + dt * 0.05);
      return;
    }

    // Dynamic 150s repeating weather cycle: dry -> overcast -> rain -> drying
    this.cycleTime = (this.cycleTime + dt) % 150;
    const t = this.cycleTime;

    if (t < 38) {
      this.phase = 'dry';
      this.rainIntensity = Math.max(0, this.rainIntensity - dt * 0.14);
      this.trackWetness = Math.max(0, this.trackWetness - dt * 0.025);
    } else if (t < 58) {
      this.phase = 'overcast';
      const ramp = (t - 38) / 20;
      const target = ramp * 0.25;
      this.rainIntensity += (target - this.rainIntensity) * Math.min(1, dt * 0.35);
      this.trackWetness = Math.min(1, this.trackWetness + this.rainIntensity * 0.03 * dt);
    } else if (t < 110) {
      this.phase = 'rain';
      const peak = t < 84 ? 0.55 + ((t - 58) / 26) * 0.38 : 0.93 - ((t - 84) / 26) * 0.28;
      this.rainIntensity += (peak - this.rainIntensity) * Math.min(1, dt * 0.45);
      this.trackWetness = Math.min(0.96, this.trackWetness + (0.045 * this.rainIntensity) * dt);
    } else {
      this.phase = 'drying';
      this.rainIntensity = Math.max(0, this.rainIntensity - dt * 0.07);
      this.trackWetness = Math.max(0, this.trackWetness - dt * 0.022);
    }
  }

  getState(): WeatherState {
    return {
      mode: this.mode,
      phase: this.phase,
      rainIntensity: this.rainIntensity,
      trackWetness: this.trackWetness,
    };
  }
}
