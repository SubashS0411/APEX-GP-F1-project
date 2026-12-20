import {
  buildWsUrl,
  clampInputPacket,
  clampNum,
  computeBackoffMs,
  MAX_PARTY_PLAYERS,
  type ConnectionState,
  type ControllerInputPacket,
  type ControllerStatusPayload,
  type PartyControllerMember,
} from './protocol';

export interface Transport {
  readonly state: ConnectionState;
  readonly latencyMs: number | null;
  connect(): void;
  dispose(): void;
  onStateChange(cb: (state: ConnectionState) => void): () => void;
  onLatency(cb: (ms: number) => void): () => void;
}

const MAX_RECONNECT_ATTEMPTS = 8;

abstract class BaseWsTransport implements Transport {
  protected ws: WebSocket | null = null;
  protected disposed = false;
  protected reconnectAttempt = 0;
  protected reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  protected _state: ConnectionState = 'connecting';
  protected _latencyMs: number | null = null;

  private readonly stateListeners = new Set<(s: ConnectionState) => void>();
  private readonly latencyListeners = new Set<(ms: number) => void>();
  protected readonly wsUrl: string;

  constructor(wsUrl?: string) {
    this.wsUrl = buildWsUrl(wsUrl);
  }

  get state(): ConnectionState {
    return this._state;
  }

  get latencyMs(): number | null {
    return this._latencyMs;
  }

  onStateChange(cb: (state: ConnectionState) => void): () => void {
    this.stateListeners.add(cb);
    cb(this._state);
    return () => this.stateListeners.delete(cb);
  }

  onLatency(cb: (ms: number) => void): () => void {
    this.latencyListeners.add(cb);
    if (this._latencyMs !== null) cb(this._latencyMs);
    return () => this.latencyListeners.delete(cb);
  }

  protected setState(next: ConnectionState): void {
    if (this._state === next) return;
    this._state = next;
    this.stateListeners.forEach((cb) => cb(next));
  }

  protected setLatency(ms: number): void {
    const clean = Math.max(0, Math.round(ms));
    this._latencyMs = clean;
    this.latencyListeners.forEach((cb) => cb(clean));
  }

  protected sendJson(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  connect(): void {
    if (this.disposed) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.setState(this.reconnectAttempt === 0 ? 'connecting' : 'reconnecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.wsUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed || this.ws !== socket) {
        socket.close();
        return;
      }
      this.reconnectAttempt = 0;
      this.setState('connected');
      this.onSocketOpen();
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.ws !== socket || typeof event.data !== 'string') return;
      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(event.data);
        if (!parsed || typeof parsed !== 'object') return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === 'ping') {
        const ts = typeof msg.ts === 'number' && Number.isFinite(msg.ts) ? msg.ts : Date.now();
        this.sendJson({ type: 'pong', ts });
        return;
      }
      if (msg.type === 'latency' && typeof msg.ms === 'number' && Number.isFinite(msg.ms)) {
        this.setLatency(msg.ms);
      }
      this.onMessage(msg);
    };

    socket.onclose = () => {
      if (this.ws === socket) this.ws = null;
      if (this.disposed) return;
      this.onSocketClose();
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      // onclose fires immediately after onerror and drives reconnect backoff.
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed) return;
    if (this.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      this.setState('lost');
      return;
    }
    const delay = computeBackoffMs(this.reconnectAttempt, 500, 5000);
    this.reconnectAttempt += 1;
    this.setState('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  protected abstract onSocketOpen(): void;
  protected abstract onMessage(msg: Record<string, unknown>): void;
  protected onSocketClose(): void {}

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Disposed');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.stateListeners.clear();
    this.latencyListeners.clear();
  }
}

export interface HostTransportCallbacks {
  onRoomCreated?: (roomCode: string) => void;
  onControllersChange?: (members: PartyControllerMember[]) => void;
  onInput?: (playerId: string, slot: number, input: ControllerInputPacket) => void;
  onError?: (reason: string) => void;
}

/**
 * Host laptop transport: creates/reclaims a 4-letter room, accepts up to 4 phones,
 * filters stale seq numbers, relays 10 Hz status & events to specific controllers.
 */
export class HostTransport extends BaseWsTransport {
  private roomCode: string | null = null;
  private hostToken: string | null = null;
  private readonly members = new Map<string, PartyControllerMember>();
  private readonly lastSeqByPlayer = new Map<string, number>();

  constructor(private readonly callbacks: HostTransportCallbacks = {}, wsUrl?: string) {
    super(wsUrl);
  }

  getRoomCode(): string | null {
    return this.roomCode;
  }

  getMembers(): PartyControllerMember[] {
    return Array.from(this.members.values()).sort((a, b) => a.slot - b.slot);
  }

  private emitMembers(): void {
    this.callbacks.onControllersChange?.(this.getMembers());
  }

  protected onSocketOpen(): void {
    if (this.roomCode && this.hostToken) {
      this.sendJson({ type: 'reconnect_host', room: this.roomCode, hostToken: this.hostToken });
    } else {
      this.sendJson({ type: 'create_room' });
    }
  }

  private findFreeSlot(): number | null {
    const used = new Set<number>();
    this.members.forEach((m) => used.add(m.slot));
    for (let s = 0; s < MAX_PARTY_PLAYERS; s++) {
      if (!used.has(s)) return s;
    }
    return null;
  }

  protected onMessage(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'room_created': {
        if (typeof msg.room === 'string' && typeof msg.hostToken === 'string') {
          this.roomCode = msg.room;
          this.hostToken = msg.hostToken;
          this.callbacks.onRoomCreated?.(msg.room);
        }
        return;
      }

      case 'host_reconnected': {
        if (Array.isArray(msg.controllers)) {
          this.members.clear();
          const usedSlots = new Set<number>();
          const pending: { playerId: string; name: string; connected: boolean }[] = [];
          for (const raw of msg.controllers) {
            if (!raw || typeof raw !== 'object') continue;
            const c = raw as Record<string, unknown>;
            if (typeof c.playerId !== 'string') continue;
            if (c.accepted === true && typeof c.slot === 'number') {
              const slot =
                Number.isInteger(c.slot) && c.slot >= 0 && c.slot < MAX_PARTY_PLAYERS && !usedSlots.has(c.slot)
                  ? c.slot
                  : null;
              if (slot !== null) {
                usedSlots.add(slot);
                this.members.set(c.playerId, {
                  playerId: c.playerId,
                  name: typeof c.name === 'string' ? c.name : 'Driver',
                  slot,
                  connected: Boolean(c.connected),
                  latencyMs: typeof c.latencyMs === 'number' ? c.latencyMs : null,
                });
              } else if (c.connected === true) {
                pending.push({
                  playerId: c.playerId,
                  name: typeof c.name === 'string' ? c.name.slice(0, 16) : 'Driver',
                  connected: true,
                });
              }
            } else if (c.connected === true) {
              pending.push({
                playerId: c.playerId,
                name: typeof c.name === 'string' ? c.name.slice(0, 16) : 'Driver',
                connected: true,
              });
            }
          }
          for (const p of pending) {
            const slot = this.findFreeSlot();
            if (slot === null) {
              this.sendJson({ type: 'join_response', playerId: p.playerId, accepted: false, reason: 'room_full' });
              continue;
            }
            this.members.set(p.playerId, {
              playerId: p.playerId,
              name: p.name,
              slot,
              connected: true,
              latencyMs: null,
            });
            this.sendJson({ type: 'join_response', playerId: p.playerId, accepted: true, slot });
          }
          this.emitMembers();
        }
        return;
      }

      case 'join_request': {
        const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const name = typeof msg.name === 'string' ? msg.name.slice(0, 16) : 'Driver';
        if (!playerId) return;

        const existing = this.members.get(playerId);
        if (existing) {
          existing.name = name;
          existing.connected = true;
          this.lastSeqByPlayer.delete(playerId);
          this.sendJson({ type: 'join_response', playerId, accepted: true, slot: existing.slot });
          this.emitMembers();
          return;
        }

        const slot = this.findFreeSlot();
        if (slot === null) {
          this.sendJson({ type: 'join_response', playerId, accepted: false, reason: 'room_full' });
          return;
        }

        this.members.set(playerId, {
          playerId,
          name,
          slot,
          connected: true,
          latencyMs: null,
        });
        this.lastSeqByPlayer.delete(playerId);
        this.sendJson({ type: 'join_response', playerId, accepted: true, slot });
        this.emitMembers();
        return;
      }

      case 'controller_disconnected': {
        const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const member = this.members.get(playerId);
        if (member) {
          member.connected = false;
          this.emitMembers();
        }
        return;
      }

      case 'latency': {
        const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const ms = typeof msg.ms === 'number' ? msg.ms : NaN;
        if (playerId && Number.isFinite(ms)) {
          const member = this.members.get(playerId);
          if (member) {
            member.latencyMs = Math.max(0, Math.round(ms));
            this.emitMembers();
          }
        }
        return;
      }

      case 'input': {
        const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const member = this.members.get(playerId);
        if (!member || !member.connected) return;
        const seq = typeof msg.seq === 'number' && Number.isInteger(msg.seq) ? msg.seq : -1;
        if (seq < 0) return;

        const prevSeq = this.lastSeqByPlayer.get(playerId) ?? -1;
        if (prevSeq >= 0 && seq <= prevSeq && prevSeq - seq < 1_000_000) {
          return; // Drop stale input packet
        }
        this.lastSeqByPlayer.set(playerId, seq);

        const packet = clampInputPacket({
          seq,
          steer: Number(msg.steer),
          throttle: Number(msg.throttle),
          brake: Number(msg.brake),
          handbrake: Boolean(msg.handbrake),
          boost: Boolean(msg.boost),
        });
        this.callbacks.onInput?.(playerId, member.slot, packet);
        return;
      }

      case 'error': {
        const reason = typeof msg.reason === 'string' ? msg.reason : 'unknown_error';
        if (reason === 'invalid_host_reconnect') {
          this.roomCode = null;
          this.hostToken = null;
          this.sendJson({ type: 'create_room' });
        }
        this.callbacks.onError?.(reason);
        return;
      }

      default:
        return;
    }
  }

  kickController(playerId: string): void {
    this.sendJson({ type: 'kick', playerId });
    this.members.delete(playerId);
    this.lastSeqByPlayer.delete(playerId);
    this.emitMembers();
  }

  sendStatus(playerId: string, payload: ControllerStatusPayload): void {
    this.sendJson({ type: 'status', playerId, payload });
  }

  sendEvent(playerId: string, name: string, text?: string): void {
    this.sendJson({ type: 'event', playerId, name, text });
  }
}

export interface ControllerTransportCallbacks {
  onAccepted?: (room: string, slot: number) => void;
  onRejected?: (reason: string) => void;
  onStatus?: (status: ControllerStatusPayload) => void;
  onEvent?: (name: string, text?: string) => void;
  onHostDisconnected?: (graceSeconds: number) => void;
  onHostReconnected?: () => void;
  onRoomClosed?: () => void;
  onKicked?: () => void;
}

/**
 * Phone controller transport: joins a 4-letter room with persistent playerId,
 * auto-rejoins on reconnect, and streams clamped input packets at up to 60 Hz.
 */
export class ControllerTransport extends BaseWsTransport {
  private seq = 0;
  private acceptedSlot: number | null = null;

  constructor(
    private readonly roomCode: string,
    private readonly playerName: string,
    private readonly playerId: string,
    private readonly callbacks: ControllerTransportCallbacks = {},
    wsUrl?: string
  ) {
    super(wsUrl);
  }

  getSlot(): number | null {
    return this.acceptedSlot;
  }

  protected onSocketOpen(): void {
    this.sendJson({
      type: 'join',
      room: this.roomCode.trim().toUpperCase(),
      name: this.playerName.trim().slice(0, 16) || 'Driver',
      playerId: this.playerId,
    });
  }

  protected onMessage(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'accepted': {
        const slot = typeof msg.slot === 'number' ? msg.slot : 0;
        const room = typeof msg.room === 'string' ? msg.room : this.roomCode;
        this.acceptedSlot = slot;
        this.seq = 0;
        this.callbacks.onAccepted?.(room, slot);
        return;
      }

      case 'rejected': {
        const reason = typeof msg.reason === 'string' ? msg.reason : 'rejected';
        this.callbacks.onRejected?.(reason);
        return;
      }

      case 'status': {
        if (!msg.payload || typeof msg.payload !== 'object') return;
        const p = msg.payload as Record<string, unknown>;
        const cars: [number, number, number, number][] = [];
        if (Array.isArray(p.cars)) {
          for (let i = 0; i < Math.min(8, p.cars.length); i++) {
            const c = p.cars[i];
            if (!Array.isArray(c) || c.length < 4) continue;
            cars.push([
              Math.round(clampNum(Number(c[0]), 0, 15)),
              Math.round(clampNum(Number(c[1]), -1000, 1000)),
              Math.round(clampNum(Number(c[2]), -1000, 1000)),
              clampNum(Number(c[3]), -10, 10),
            ]);
          }
        }
        this.callbacks.onStatus?.({
          speedKmh: Math.round(clampNum(Number(p.speedKmh), 0, 500)),
          gear: Math.round(clampNum(Number(p.gear), 1, 8)),
          pos: Math.round(clampNum(Number(p.pos), 1, 20)),
          lap: Math.round(clampNum(Number(p.lap), 1, 99)),
          totalLaps: Math.round(clampNum(Number(p.totalLaps), 1, 99)),
          fuel: Math.round(clampNum(Number(p.fuel), 0, 100)),
          tyre: Math.round(clampNum(Number(p.tyre), 0, 100)),
          boost: Math.round(clampNum(Number(p.boost), 0, 100)),
          phase: typeof p.phase === 'string' ? p.phase : 'racing',
          carIdx: typeof p.carIdx === 'number' ? Math.round(clampNum(p.carIdx, 0, 15)) : undefined,
          cars: cars.length > 0 ? cars : undefined,
        });
        return;
      }

      case 'event': {
        if (typeof msg.name === 'string') {
          this.callbacks.onEvent?.(msg.name, typeof msg.text === 'string' ? msg.text : undefined);
        }
        return;
      }

      case 'host_disconnected': {
        this.callbacks.onHostDisconnected?.(typeof msg.graceSeconds === 'number' ? msg.graceSeconds : 60);
        return;
      }

      case 'host_reconnected': {
        this.callbacks.onHostReconnected?.();
        return;
      }

      case 'room_closed': {
        this.acceptedSlot = null;
        this.callbacks.onRoomClosed?.();
        return;
      }

      case 'kicked': {
        this.acceptedSlot = null;
        this.callbacks.onKicked?.();
        this.dispose();
        return;
      }

      default:
        return;
    }
  }

  sendInput(input: Omit<ControllerInputPacket, 'seq'>): void {
    if (this.acceptedSlot === null) return;
    this.seq += 1;
    const clamped = clampInputPacket({ ...input, seq: this.seq });
    this.sendJson({ type: 'input', ...clamped });
  }
}
