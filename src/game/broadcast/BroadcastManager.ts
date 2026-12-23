export interface BroadcastBanner {
  id: number;
  tag: 'FASTEST LAP' | 'OVERTAKE' | 'FINAL LAP' | 'YELLOW FLAG' | 'SAFETY CAR' | 'ELIMINATED' | 'BATTLE';
  title: string;
  subtitle: string;
  tone: 'purple' | 'cyan' | 'amber' | 'red' | 'green';
  remaining: number;
}

export interface RadioMessage {
  id: number;
  speaker: 'ENGINEER' | 'RIVAL';
  text: string;
  remaining: number;
}

export interface OvertakeReplayFrame {
  t: number;
  cars: { id: string; x: number; z: number; color: string; isFocus: boolean }[];
}

const RIVAL_LINES = [
  'Stay sharp — I am taking this apex!',
  'Nice move, see you at the hairpin.',
  'You left the inside door wide open!',
  'Push harder, my tyres feel great.',
];

/**
 * Manages TV-style lower-third overlays, engineer radio messages, optional
 * browser speechSynthesis PA announcer, and compact overtake replay buffers.
 */
export class BroadcastManager {
  banner: BroadcastBanner | null = null;
  radio: RadioMessage | null = null;
  lastOvertakeReplay: OvertakeReplayFrame[] = [];
  paMuted = true;
  private nextId = 1;
  private rollingFrames: OvertakeReplayFrame[] = [];
  private sampleAccum = 0;

  setPaMuted(muted: boolean): void {
    this.paMuted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  reset(): void {
    this.banner = null;
    this.radio = null;
    this.rollingFrames = [];
    this.lastOvertakeReplay = [];
    this.sampleAccum = 0;
  }

  recordFrame(t: number, dt: number, cars: { id: string; x: number; z: number; color: string; isFocus: boolean }[]): void {
    this.sampleAccum += dt;
    if (this.sampleAccum < 0.12) return;
    this.sampleAccum = 0;
    this.rollingFrames.push({ t, cars: cars.map((c) => ({ ...c })) });
    if (this.rollingFrames.length > 36) {
      this.rollingFrames.shift();
    }
  }

  triggerBanner(
    tag: BroadcastBanner['tag'],
    title: string,
    subtitle: string,
    tone: BroadcastBanner['tone'],
    duration = 3.2
  ): void {
    this.banner = { id: this.nextId++, tag, title, subtitle, tone, remaining: duration };
    if (tag === 'OVERTAKE' && this.rollingFrames.length > 4) {
      this.lastOvertakeReplay = this.rollingFrames.slice(-28);
    }
    this.speak(`${tag}. ${title}. ${subtitle}`);
  }

  triggerRadio(speaker: RadioMessage['speaker'], text: string, duration = 4.0): void {
    this.radio = { id: this.nextId++, speaker, text, remaining: duration };
    if (speaker === 'ENGINEER') {
      this.speak(`Engineer radio: ${text}`);
    }
  }

  triggerRivalBanter(rivalCode: string): void {
    const line = RIVAL_LINES[this.nextId % RIVAL_LINES.length];
    this.triggerRadio('RIVAL', `${rivalCode}: "${line}"`, 3.6);
  }

  speak(text: string): void {
    if (this.paMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const utt = new SpeechSynthesisUtterance(text);
      utt.rate = 1.08;
      utt.pitch = 1.0;
      utt.volume = 0.7;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utt);
    } catch {
      // Ignore speech synthesis errors on restricted devices
    }
  }

  update(dt: number): void {
    if (this.banner) {
      this.banner.remaining -= dt;
      if (this.banner.remaining <= 0) this.banner = null;
    }
    if (this.radio) {
      this.radio.remaining -= dt;
      if (this.radio.remaining <= 0) this.radio = null;
    }
  }
}
