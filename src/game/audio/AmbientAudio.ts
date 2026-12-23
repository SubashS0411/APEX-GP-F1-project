import type { CircuitTheme } from '../track/circuits';

/**
 * Procedural Web Audio ambient soundscape per circuit theme
 * (wind, sea, birds, crowd, city) + radio beep & overtake crowd roar.
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private theme: CircuitTheme = 'parkland';
  private volume = 0.45;
  private muted = false;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufferSize; i++) {
        // Pink-ish noise for warm wind/sea/crowd bed
        last = (last + (Math.random() * 2 - 1) * 0.04) / 1.04;
        data[i] = last * 3.5;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;

      this.bedFilter = this.ctx.createBiquadFilter();
      this.bedFilter.type = 'bandpass';
      this.bedFilter.Q.value = 1.2;

      this.bedGain = this.ctx.createGain();
      this.bedGain.gain.value = 0.16;

      src.connect(this.bedFilter);
      this.bedFilter.connect(this.bedGain);
      this.bedGain.connect(this.masterGain);
      src.start();

      this.unlocked = true;
      this.applyThemeProfile();
    } catch {
      // Ignore Web Audio restriction errors
    }
  }

  setTheme(theme: CircuitTheme): void {
    this.theme = theme;
    this.applyThemeProfile();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }
  }

  private applyThemeProfile(): void {
    if (!this.bedFilter || !this.bedGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const profiles: Record<CircuitTheme, { freq: number; q: number; gain: number }> = {
      parkland: { freq: 520, q: 1.4, gain: 0.14 }, // gentle birds/breeze/crowd
      coastal: { freq: 340, q: 0.85, gain: 0.22 }, // sea surf
      desert: { freq: 680, q: 1.9, gain: 0.16 }, // dry wind
      mountain: { freq: 440, q: 1.7, gain: 0.18 }, // alpine wind
      city: { freq: 260, q: 0.7, gain: 0.2 }, // city hum & crowd
      windfarm: { freq: 480, q: 1.5, gain: 0.2 }, // steady gusts
    };
    const p = profiles[this.theme];
    this.bedFilter.frequency.setTargetAtTime(p.freq, now, 0.3);
    this.bedFilter.Q.setTargetAtTime(p.q, now, 0.3);
    this.bedGain.gain.setTargetAtTime(p.gain, now, 0.3);
  }

  playCrowdRoar(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.9);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(1150, now + 0.35);
    filter.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.92);
  }

  playRadioBeep(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.setValueAtTime(1620, now + 0.055);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
