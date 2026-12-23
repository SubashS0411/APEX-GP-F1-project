/**
 * Procedural Web Audio API synthesizer for F1 engine note, tyre screech,
 * boost whoosh, collision thuds, and race start countdown beeps.
 * Unlocks safely after the first user click/gesture.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private boostGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.34;
      this.masterGain.connect(this.ctx.destination);

      // Dual-oscillator high-revving V6-inspired engine synth
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 950;
      engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 110;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 220;

      this.engineOsc1.connect(engineFilter);
      this.engineOsc2.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Shared white noise buffer for tyre screech & boost whoosh
      const sampleRate = this.ctx.sampleRate;
      const noiseBuffer = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = noiseBuffer;
      screechSrc.loop = true;
      const screechFilter = this.ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1650;
      screechFilter.Q.value = 4.2;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(screechFilter);
      screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      const boostSrc = this.ctx.createBufferSource();
      boostSrc.buffer = noiseBuffer;
      boostSrc.loop = true;
      const boostFilter = this.ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 620;
      boostFilter.Q.value = 1.6;
      this.boostGain = this.ctx.createGain();
      this.boostGain.gain.value = 0;
      boostSrc.connect(boostFilter);
      boostFilter.connect(this.boostGain);
      this.boostGain.connect(this.masterGain);
      boostSrc.start();

      this.unlocked = true;
    } catch {
      // Gracefully ignore audio errors on restricted devices
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  silenceLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.06);
    this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
    this.boostGain?.gain.setTargetAtTime(0, now, 0.06);
  }

  update(rpmRatio: number, throttle: number, isDrifting: boolean, isBoosting: boolean, active: boolean): void {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2) return;
    const now = this.ctx.currentTime;

    if (!active || this.muted) {
      this.silenceLoops();
      return;
    }

    const baseFreq = 88 + rpmRatio * 295;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.035);
    this.engineGain.gain.setTargetAtTime(0.08 + throttle * 0.14 + rpmRatio * 0.08, now, 0.05);

    this.screechGain?.gain.setTargetAtTime(isDrifting ? 0.14 : 0, now, 0.05);
    this.boostGain?.gain.setTargetAtTime(isBoosting ? 0.18 : 0, now, 0.05);
  }

  playCountdownBeep(lightIndex: number): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    if (lightIndex === 0) {
      // Lights out -> GO double-tone chord
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1046, now + 0.18);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.44);
    } else {
      osc.frequency.setValueAtTime(440, now);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  }

  playCollision(strength: number): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted || strength < 0.08) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125 + strength * 40, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    g.gain.setValueAtTime(Math.min(0.45, strength * 0.45), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Synthesizes an authentic high-RPM F1 pneumatic wheel-gun "BRRRT!" burst. */
  playWheelGun(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(2200, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.24);

    // 58 Hz pneumatic impact hammer modulation
    lfo.type = 'square';
    lfo.frequency.value = 58;
    lfoGain.gain.value = 420;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    gain.gain.setValueAtTime(0.22, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.masterGain);
    lfo.start(now);
    osc.start(now);
    lfo.stop(now + 0.27);
    osc.stop(now + 0.27);
  }

  /** Metallic hydraulic jack clunk on lift/drop. */
  playJackClunk(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Overhead pit gantry green-light GO chime. */
  playPitReleaseChime(perfect: boolean): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = perfect ? [880, 1320] : [784];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      const t0 = now + idx * 0.07;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.22, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t0);
      osc.stop(t0 + 0.22);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
