import type { ControllerInputPacket } from '../party/protocol';
import type { InputState } from '../types';

export interface RemoteInputSnapshot {
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  boost: boolean;
}

/**
 * Per-player remote controller input buffer.
 * Tracks monotonic sequence numbers strictly per player so stale packets
 * from one device can never interfere with another device's input stream.
 */
export class RemoteInputSource {
  readonly playerId: string;
  slot: number;
  name: string;
  connected: boolean;
  latencyMs: number | null;
  lastSeq = -1;
  lastPacketAt = 0;

  private steer = 0;
  private throttle = 0;
  private brake = 0;
  private handbrake = false;
  private boost = false;

  constructor(
    playerId: string,
    slot: number,
    name: string,
    connected: boolean,
    latencyMs: number | null = null
  ) {
    this.playerId = playerId;
    this.slot = slot;
    this.name = name;
    this.connected = connected;
    this.latencyMs = latencyMs;
  }

  updateMember(slot: number, name: string, connected: boolean, latencyMs: number | null): void {
    const wasConnected = this.connected;
    this.slot = slot;
    this.name = name;
    this.connected = connected;
    this.latencyMs = latencyMs;
    if (!connected) {
      // Clear held inputs on disconnect so a dropped phone never leaves a car stuck at full throttle.
      this.clearInputs();
    } else if (!wasConnected) {
      // Rejoined connection may restart its seq counter at 1.
      this.lastSeq = -1;
    }
  }

  applyPacket(pkt: ControllerInputPacket): boolean {
    if (!this.connected) return false;
    const seq = Number.isInteger(pkt.seq) && pkt.seq >= 0 ? pkt.seq : -1;
    if (seq < 0) return false;
    if (this.lastSeq >= 0 && seq <= this.lastSeq && this.lastSeq - seq < 1_000_000) {
      return false; // Drop stale packet strictly for this player.
    }
    this.lastSeq = seq;
    this.lastPacketAt = Date.now();
    this.steer = Number.isFinite(pkt.steer) ? Math.max(-1, Math.min(1, pkt.steer)) : 0;
    this.throttle = Number.isFinite(pkt.throttle) ? Math.max(0, Math.min(1, pkt.throttle)) : 0;
    this.brake = Number.isFinite(pkt.brake) ? Math.max(0, Math.min(1, pkt.brake)) : 0;
    this.handbrake = Boolean(pkt.handbrake);
    this.boost = Boolean(pkt.boost);
    return true;
  }

  clearInputs(): void {
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.boost = false;
  }

  getRawValues(): RemoteInputSnapshot {
    return {
      steer: this.steer,
      throttle: this.throttle,
      brake: this.brake,
      handbrake: this.handbrake,
      boost: this.boost,
    };
  }

  readState(): InputState {
    if (!this.connected) {
      return {
        throttle: false,
        brake: false,
        left: false,
        right: false,
        handbrake: false,
        boost: false,
        throttleValue: 0,
        brakeValue: 0,
        steerValue: 0,
      };
    }
    return {
      left: this.steer > 0.15,
      right: this.steer < -0.15,
      throttle: this.throttle > 0.15,
      brake: this.brake > 0.15,
      handbrake: this.handbrake,
      boost: this.boost,
      steerValue: this.steer,
      throttleValue: this.throttle,
      brakeValue: this.brake,
    };
  }
}

