export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'lost';

export type PartyMode = 'controller' | 'phone_screens';

export type ClientLogLevel = 'info' | 'warn' | 'error';

export interface ControllerInputPacket {
  seq: number;
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  boost: boolean;
}

/** Compact live car state: [driverIndex, xMeters, zMeters, headingRad]. */
export type CompactCarState = [number, number, number, number];

export interface ControllerStatusPayload {
  speedKmh: number;
  gear: number;
  pos: number;
  lap: number;
  totalLaps: number;
  fuel: number;
  tyre: number;
  boost: number;
  phase: string;
  carIdx?: number;
  cars?: CompactCarState[];
}

export interface PartyInitPayload {
  room: string;
  mode: PartyMode;
  slot: number;
  playerId: string;
  carId: string;
  carIdx: number;
  timeOfDay: string;
  weatherMode: string;
  totalLaps: number;
  phase: string;
  circuitId?: string;
  ambientSeed?: number;
}

/**
 * Compact 3D snapshot tuple per car:
 * [carIdx, x, y, z, heading, speed, gear, steer, brake01, boost01, drs01, pos, lap, tyre, fuel]
 */
export type SnapshotCarTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface PartySnapshotPayload {
  seq: number;
  t: number;
  phase: string;
  tod: string;
  lights: number;
  go: number;
  rain: number;
  wet: number;
  cars: SnapshotCarTuple[];
}

export interface ClientLogMessage {
  type: 'clientLog';
  level: ClientLogLevel;
  message: string;
  stack?: string;
  playerId: string;
}

export interface PartyControllerMember {
  playerId: string;
  name: string;
  slot: number;
  connected: boolean;
  latencyMs: number | null;
}

export interface LanInfo {
  protocol: string;
  port: number;
  localhostUrl: string;
  lanIps: string[];
  urls: string[];
  primaryUrl: string;
}

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const MAX_PARTY_PLAYERS = 4;

export function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .replace(/[IO]/g, '')
    .slice(0, 4);
}

export function buildWsUrl(overrideBase?: string): string {
  if (overrideBase) return overrideBase;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function getOrCreatePlayerId(): string {
  const key = 'apex_gp_player_id';
  try {
    // Use sessionStorage so refresh/reload keeps the same playerId & slot,
    // while separate tabs in the same browser get unique playerIds (no rejoin fight).
    const existing = window.sessionStorage.getItem(key);
    if (existing && /^[A-Za-z0-9_-]{4,48}$/.test(existing)) {
      return existing;
    }
    const generated = `p_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.sessionStorage.setItem(key, generated);
    return generated;
  } catch {
    return `p_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function clampInputPacket(pkt: ControllerInputPacket): ControllerInputPacket {
  return {
    seq: Math.max(0, Math.floor(Number.isFinite(pkt.seq) ? pkt.seq : 0)),
    steer: clampNum(pkt.steer, -1, 1),
    throttle: clampNum(pkt.throttle, 0, 1),
    brake: clampNum(pkt.brake, 0, 1),
    handbrake: Boolean(pkt.handbrake),
    boost: Boolean(pkt.boost),
  };
}

export function computeBackoffMs(attempt: number, baseMs = 500, maxMs = 5000): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
}
