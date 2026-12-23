import crypto from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';

/** Unambiguous 24-letter room code alphabet (no O/0/I/1). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;
export const MAX_PLAYERS_PER_ROOM = 4;
export const MAX_MESSAGE_BYTES = 1024;
export const MAX_MESSAGES_PER_SEC = 120;
export const HEARTBEAT_INTERVAL_MS = 2000;
export const HOST_GRACE_PERIOD_MS = 60_000;

const PLAYER_ID_RE = /^[A-Za-z0-9_-]{4,48}$/;
const ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return 0;
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'Driver';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 16);
  return cleaned || 'Driver';
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 64; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!existingRooms.has(code)) return code;
  }
  throw new Error('Unable to allocate unique room code');
}

function safeSend(ws, obj) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(obj));
  } catch {
    // Socket closed mid-write; cleanup runs on 'close'.
  }
}

/**
 * Pure WebSocket relay attached to an existing HTTPS server at path /ws.
 * Holds NO game state — only room membership, host grace timers, and last input seq.
 */
export function attachRelayServer(httpsServer, options = {}) {
  const path = options.path ?? '/ws';
  const heartbeatMs = options.heartbeatMs ?? HEARTBEAT_INTERVAL_MS;
  const hostGraceMs = options.hostGraceMs ?? HOST_GRACE_PERIOD_MS;

  const wss = new WebSocketServer({
    server: httpsServer,
    path,
    perMessageDeflate: false,
    maxPayload: MAX_MESSAGE_BYTES,
  });

  /** @type {Map<string, any>} */
  const rooms = new Map();
  /** @type {WeakMap<WebSocket, any>} */
  const metaMap = new WeakMap();
  let nextConnNum = 1;

  function logRelay(event, fields = {}) {
    const room = fields.room ?? '-';
    const playerId = fields.playerId ?? '-';
    const slot = fields.slot !== undefined && fields.slot !== null ? fields.slot : '-';
    const connId = fields.connId ?? '-';
    const extra = fields.reason ? ` reason=${fields.reason}` : '';
    const extraRejoin = fields.rejoin ? ' rejoin=true' : '';
    console.info(`[relay] ${event} room=${room} playerId=${playerId} slot=${slot} connId=${connId}${extraRejoin}${extra}`);
  }

  function getMeta(ws) {
    let m = metaMap.get(ws);
    if (!m) {
      m = {
        connId: `c${nextConnNum++}`,
        role: null, // 'host' | 'controller'
        roomCode: null,
        playerId: null,
        msgWindowStart: Date.now(),
        msgCount: 0,
        droppedCount: 0,
        lastPingSentAt: 0,
        latencyMs: null,
        awaitingPong: false,
      };
      metaMap.set(ws, m);
    }
    return m;
  }

  function isRateAllowed(meta, now) {
    if (now - meta.msgWindowStart >= 1000) {
      meta.msgWindowStart = now;
      meta.msgCount = 0;
      meta.droppedCount = Math.max(0, meta.droppedCount - 120);
    }
    meta.msgCount += 1;
    if (meta.msgCount > MAX_MESSAGES_PER_SEC) {
      meta.droppedCount += 1;
      return false;
    }
    return true;
  }

  function countRoomPlayers(room) {
    return room.controllers.size;
  }

  function destroyRoom(room, notifyReason = 'room_closed') {
    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
    for (const c of room.controllers.values()) {
      if (c.ws) {
        const cm = getMeta(c.ws);
        logRelay('leave', { room: room.code, playerId: c.playerId, slot: c.slot, connId: cm.connId, reason: notifyReason });
        safeSend(c.ws, { type: notifyReason, room: room.code });
        cm.roomCode = null;
        cm.role = null;
      }
    }
    room.controllers.clear();
    rooms.delete(room.code);
  }

  function maybeDeleteIfEmpty(room) {
    const hasHost = room.hostWs && room.hostWs.readyState === WebSocket.OPEN;
    let hasConnectedController = false;
    for (const c of room.controllers.values()) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        hasConnectedController = true;
        break;
      }
    }
    if (!hasHost && !room.hostGraceTimer && !hasConnectedController) {
      destroyRoom(room);
    }
  }

  function handleMessage(ws, raw) {
    const meta = getMeta(ws);
    const now = Date.now();
    if (!isRateAllowed(meta, now)) {
      if (meta.droppedCount > 360) {
        ws.close(1008, 'Rate limit exceeded');
      }
      return;
    }

    let msg;
    try {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      if (Buffer.byteLength(text, 'utf8') > MAX_MESSAGE_BYTES) return;
      msg = JSON.parse(text);
    } catch {
      return; // Ignore malformed JSON
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'pong': {
        if (typeof msg.ts === 'number' && Number.isFinite(msg.ts) && msg.ts > 0) {
          const rtt = Math.max(0, Math.min(9999, Math.round(now - msg.ts)));
          meta.latencyMs = rtt;
          meta.awaitingPong = false;
          if (meta.role === 'controller' && meta.roomCode) {
            const room = rooms.get(meta.roomCode);
            if (room) {
              const entry = room.controllers.get(meta.playerId);
              if (entry) entry.latencyMs = rtt;
              safeSend(ws, { type: 'latency', ms: rtt });
              safeSend(room.hostWs, { type: 'latency', playerId: meta.playerId, ms: rtt });
            }
          } else if (meta.role === 'host') {
            safeSend(ws, { type: 'latency', ms: rtt });
          }
        }
        return;
      }

      case 'ping': {
        const ts = typeof msg.ts === 'number' && Number.isFinite(msg.ts) ? msg.ts : now;
        safeSend(ws, { type: 'pong', ts });
        return;
      }

      case 'create_room': {
        // Detach previous host room if reusing socket
        if (meta.role === 'host' && meta.roomCode) {
          const old = rooms.get(meta.roomCode);
          if (old) destroyRoom(old);
        }
        const code = generateRoomCode(rooms);
        const hostToken = crypto.randomBytes(16).toString('hex');
        const room = {
          code,
          hostToken,
          hostWs: ws,
          hostGraceTimer: null,
          mode: 'phone_screens',
          /** @type {Map<string, { playerId: string, name: string, slot: number | null, ws: WebSocket | null, lastSeq: number, latencyMs: number | null, accepted: boolean }>} */
          controllers: new Map(),
        };
        rooms.set(code, room);
        meta.role = 'host';
        meta.roomCode = code;
        meta.playerId = null;
        logRelay('room_created', { room: code, connId: meta.connId });
        safeSend(ws, { type: 'room_created', room: code, hostToken });
        return;
      }

      case 'reconnect_host': {
        const code = typeof msg.room === 'string' ? msg.room.trim().toUpperCase() : '';
        const token = typeof msg.hostToken === 'string' ? msg.hostToken.trim() : '';
        const room = rooms.get(code);
        if (!room || !safeEqualHex(room.hostToken, token)) {
          safeSend(ws, { type: 'error', reason: 'invalid_host_reconnect' });
          return;
        }
        if (room.hostGraceTimer) {
          clearTimeout(room.hostGraceTimer);
          room.hostGraceTimer = null;
        }
        room.hostWs = ws;
        meta.role = 'host';
        meta.roomCode = code;
        meta.playerId = null;

        const roster = [];
        for (const c of room.controllers.values()) {
          roster.push({
            playerId: c.playerId,
            name: c.name,
            slot: c.slot,
            accepted: c.accepted,
            connected: !!(c.ws && c.ws.readyState === WebSocket.OPEN),
            latencyMs: c.latencyMs,
          });
          safeSend(c.ws, { type: 'host_reconnected', room: code });
        }
        safeSend(ws, { type: 'host_reconnected', room: code, controllers: roster });
        return;
      }

      case 'join': {
        const code = typeof msg.room === 'string' ? msg.room.trim().toUpperCase() : '';
        if (!ROOM_CODE_RE.test(code)) {
          logRelay('reject', { room: code || '-', playerId: msg.playerId, connId: meta.connId, reason: 'invalid_room_code' });
          safeSend(ws, { type: 'rejected', reason: 'invalid_room_code' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          logRelay('reject', { room: code, playerId: msg.playerId, connId: meta.connId, reason: 'room_not_found' });
          safeSend(ws, { type: 'rejected', reason: 'room_not_found' });
          return;
        }
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        if (!PLAYER_ID_RE.test(playerId)) {
          logRelay('reject', { room: code, playerId: playerId || '-', connId: meta.connId, reason: 'invalid_player_id' });
          safeSend(ws, { type: 'rejected', reason: 'invalid_player_id' });
          return;
        }
        const name = sanitizeName(msg.name);
        const existing = room.controllers.get(playerId);

        if (!existing && countRoomPlayers(room) >= MAX_PLAYERS_PER_ROOM) {
          logRelay('reject', { room: code, playerId, connId: meta.connId, reason: 'room_full' });
          safeSend(ws, { type: 'rejected', reason: 'room_full' });
          return;
        }

        const isRejoin = !!existing;
        if (existing) {
          if (existing.ws && existing.ws !== ws && existing.ws.readyState === WebSocket.OPEN) {
            const oldMeta = getMeta(existing.ws);
            logRelay('leave', { room: code, playerId, slot: existing.slot, connId: oldMeta.connId, reason: 'replaced_by_rejoin' });
            existing.ws.close(1000, 'Replaced by rejoin');
          }
          existing.ws = ws;
          existing.name = name;
          existing.lastSeq = -1; // Allow fresh seq stream after reconnect
        } else {
          room.controllers.set(playerId, {
            playerId,
            name,
            slot: null,
            ws,
            lastSeq: -1,
            latencyMs: null,
            accepted: false,
          });
        }

        meta.role = 'controller';
        meta.roomCode = code;
        meta.playerId = playerId;

        logRelay('join_request', {
          room: code,
          playerId,
          slot: existing?.slot ?? null,
          connId: meta.connId,
          rejoin: isRejoin,
        });

        if (!room.hostWs || room.hostWs.readyState !== WebSocket.OPEN) {
          safeSend(ws, { type: 'host_disconnected', room: code, graceSeconds: Math.round(hostGraceMs / 1000) });
          return;
        }

        safeSend(room.hostWs, {
          type: 'join_request',
          room: code,
          playerId,
          name,
          rejoin: isRejoin,
          previousSlot: existing?.slot ?? null,
        });
        return;
      }

      case 'join_response': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws) return;
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        const entry = room.controllers.get(playerId);
        if (!entry) return;

        const targetConnId = entry.ws ? getMeta(entry.ws).connId : '-';
        if (msg.accepted === true) {
          const slot = Number.isInteger(msg.slot) ? Math.max(0, Math.min(MAX_PLAYERS_PER_ROOM - 1, msg.slot)) : 0;
          // Enforce unique slot invariant across distinct players in the same room.
          let slotTakenBy = null;
          for (const other of room.controllers.values()) {
            if (other.playerId !== playerId && other.accepted && other.slot === slot) {
              slotTakenBy = other.playerId;
              break;
            }
          }
          if (slotTakenBy !== null) {
            logRelay('reject', { room: room.code, playerId, slot, connId: targetConnId, reason: `slot_in_use_by_${slotTakenBy}` });
            safeSend(entry.ws, { type: 'rejected', reason: 'slot_in_use' });
            room.controllers.delete(playerId);
            return;
          }
          entry.slot = slot;
          entry.accepted = true;
          const mode = msg.mode === 'controller' || msg.mode === 'phone_screens' ? msg.mode : room.mode;
          room.mode = mode;
          logRelay('join_accepted', { room: room.code, playerId, slot, connId: targetConnId, reason: `mode=${mode}` });
          safeSend(entry.ws, { type: 'accepted', room: room.code, playerId, slot, name: entry.name, mode });
        } else {
          const reason = typeof msg.reason === 'string' ? msg.reason.slice(0, 64) : 'rejected_by_host';
          logRelay('reject', { room: room.code, playerId, slot: entry.slot, connId: targetConnId, reason });
          safeSend(entry.ws, { type: 'rejected', reason });
          room.controllers.delete(playerId);
        }
        return;
      }

      case 'kick': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws) return;
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        const entry = room.controllers.get(playerId);
        if (!entry) return;
        const targetConnId = entry.ws ? getMeta(entry.ws).connId : '-';
        logRelay('leave', { room: room.code, playerId, slot: entry.slot, connId: targetConnId, reason: 'kicked' });
        safeSend(entry.ws, { type: 'kicked', room: room.code });
        if (entry.ws) {
          const cm = getMeta(entry.ws);
          cm.roomCode = null;
          cm.role = null;
        }
        room.controllers.delete(playerId);
        return;
      }

      case 'input': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.playerId) return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.hostWs || room.hostWs.readyState !== WebSocket.OPEN) return;
        const entry = room.controllers.get(meta.playerId);
        if (!entry || entry.ws !== ws || !entry.accepted) return;

        const seq = Number.isInteger(msg.seq) && msg.seq >= 0 ? msg.seq : -1;
        if (seq < 0) return;
        // Drop stale out-of-order seq packets (allow wrap/reset if dropped > 1,000,000)
        if (entry.lastSeq >= 0 && seq <= entry.lastSeq && entry.lastSeq - seq < 1_000_000) {
          return;
        }
        entry.lastSeq = seq;

        const steer = clamp(Number(msg.steer), -1, 1);
        const throttle = clamp(Number(msg.throttle), 0, 1);
        const brake = clamp(Number(msg.brake), 0, 1);
        const handbrake = Boolean(msg.handbrake);
        const boost = Boolean(msg.boost);

        safeSend(room.hostWs, {
          type: 'input',
          playerId: entry.playerId,
          slot: entry.slot,
          seq,
          steer,
          throttle,
          brake,
          handbrake,
          boost,
        });
        return;
      }

      case 'status': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws) return;
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        const entry = room.controllers.get(playerId);
        if (!entry || !entry.ws || !msg.payload || typeof msg.payload !== 'object') return;
        // Relay minimal validated telemetry + compact car positions without retaining game state
        const p = msg.payload;
        const payload = {
          speedKmh: Math.round(clamp(Number(p.speedKmh), 0, 500)),
          gear: Math.round(clamp(Number(p.gear), 1, 8)),
          pos: Math.round(clamp(Number(p.pos), 1, 20)),
          lap: Math.round(clamp(Number(p.lap), 1, 99)),
          totalLaps: Math.round(clamp(Number(p.totalLaps), 1, 99)),
          fuel: Math.round(clamp(Number(p.fuel), 0, 100)),
          tyre: Math.round(clamp(Number(p.tyre), 0, 100)),
          boost: Math.round(clamp(Number(p.boost), 0, 100)),
          phase: typeof p.phase === 'string' ? p.phase.slice(0, 16) : 'racing',
        };
        if (Number.isInteger(p.carIdx) && p.carIdx >= 0 && p.carIdx < 16) {
          payload.carIdx = p.carIdx;
        }
        if (Array.isArray(p.cars)) {
          const cars = [];
          for (let i = 0; i < Math.min(8, p.cars.length); i++) {
            const c = p.cars[i];
            if (!Array.isArray(c) || c.length < 4) continue;
            const idx = Math.round(clamp(Number(c[0]), 0, 15));
            const x = Math.round(clamp(Number(c[1]), -1000, 1000));
            const z = Math.round(clamp(Number(c[2]), -1000, 1000));
            const h = Math.round(clamp(Number(c[3]), -10, 10) * 100) / 100;
            cars.push([idx, x, z, h]);
          }
          payload.cars = cars;
        }
        safeSend(entry.ws, {
          type: 'status',
          payload,
        });
        return;
      }

      case 'mode_change': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws) return;
        const mode = msg.mode === 'controller' ? 'controller' : 'phone_screens';
        room.mode = mode;
        logRelay('mode_change', { room: room.code, connId: meta.connId, reason: mode });
        for (const c of room.controllers.values()) {
          if (c.ws && c.ws.readyState === WebSocket.OPEN && c.accepted) {
            safeSend(c.ws, { type: 'mode_change', mode });
          }
        }
        return;
      }

      case 'clientReady': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.playerId) return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.hostWs || room.hostWs.readyState !== WebSocket.OPEN) return;
        const entry = room.controllers.get(meta.playerId);
        if (!entry || entry.ws !== ws || !entry.accepted) return;
        const safe = Boolean(msg.safe);
        logRelay('clientReady', { room: room.code, playerId: entry.playerId, slot: entry.slot, connId: meta.connId, reason: safe ? 'safe=1' : 'safe=0' });
        safeSend(room.hostWs, {
          type: 'clientReady',
          room: room.code,
          playerId: entry.playerId,
          slot: entry.slot,
          safe,
        });
        return;
      }

      case 'init': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws) return;
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        const entry = room.controllers.get(playerId);
        if (!entry || !entry.ws || !msg.payload || typeof msg.payload !== 'object') return;
        const p = msg.payload;
        const mode = p.mode === 'controller' ? 'controller' : 'phone_screens';
        const payload = {
          room: room.code,
          mode,
          slot: Number.isInteger(p.slot) ? Math.max(0, Math.min(MAX_PLAYERS_PER_ROOM - 1, p.slot)) : (entry.slot ?? 0),
          playerId: entry.playerId,
          carId: typeof p.carId === 'string' ? p.carId.slice(0, 24) : 'player',
          carIdx: Number.isInteger(p.carIdx) ? Math.max(0, Math.min(15, p.carIdx)) : 0,
          timeOfDay: typeof p.timeOfDay === 'string' ? p.timeOfDay.slice(0, 16) : 'midday',
          weatherMode: typeof p.weatherMode === 'string' ? p.weatherMode.slice(0, 16) : 'dynamic',
          totalLaps: Math.round(clamp(Number(p.totalLaps), 1, 99)),
          phase: typeof p.phase === 'string' ? p.phase.slice(0, 16) : 'title',
          circuitId: typeof p.circuitId === 'string' ? p.circuitId.slice(0, 24) : 'apex_gp',
          ambientSeed: Number.isFinite(Number(p.ambientSeed)) ? Math.floor(Number(p.ambientSeed)) : 2026,
        };
        const targetConnId = getMeta(entry.ws).connId;
        logRelay('init_sent', { room: room.code, playerId: entry.playerId, slot: entry.slot, connId: targetConnId, reason: `carId=${payload.carId}` });
        safeSend(entry.ws, { type: 'init', payload });
        return;
      }

      case 'initAck': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.playerId) return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.hostWs || room.hostWs.readyState !== WebSocket.OPEN) return;
        const entry = room.controllers.get(meta.playerId);
        if (!entry || entry.ws !== ws || !entry.accepted) return;
        logRelay('init_ack', { room: room.code, playerId: entry.playerId, slot: entry.slot, connId: meta.connId });
        safeSend(room.hostWs, { type: 'initAck', playerId: entry.playerId, slot: entry.slot });
        return;
      }

      case 'snapshot': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws || !msg.payload || typeof msg.payload !== 'object') return;
        const p = msg.payload;
        const cars = [];
        if (Array.isArray(p.cars)) {
          for (let i = 0; i < Math.min(8, p.cars.length); i++) {
            const c = p.cars[i];
            if (!Array.isArray(c) || c.length < 15) continue;
            cars.push([
              Math.round(clamp(Number(c[0]), 0, 15)),
              Math.round(clamp(Number(c[1]), -1000, 1000) * 10) / 10,
              Math.round(clamp(Number(c[2]), -100, 200) * 10) / 10,
              Math.round(clamp(Number(c[3]), -1000, 1000) * 10) / 10,
              Math.round(clamp(Number(c[4]), -10, 10) * 100) / 100,
              Math.round(clamp(Number(c[5]), 0, 150) * 10) / 10,
              Math.round(clamp(Number(c[6]), 1, 8)),
              Math.round(clamp(Number(c[7]), -1, 1) * 100) / 100,
              c[8] ? 1 : 0,
              c[9] ? 1 : 0,
              c[10] ? 1 : 0,
              Math.round(clamp(Number(c[11]), 1, 20)),
              Math.round(clamp(Number(c[12]), 1, 99)),
              Math.round(clamp(Number(c[13]), 0, 100)),
              Math.round(clamp(Number(c[14]), 0, 100)),
            ]);
          }
        }
        const packet = {
          type: 'snapshot',
          payload: {
            seq: Math.max(0, Math.floor(Number.isFinite(Number(p.seq)) ? Number(p.seq) : 0)),
            t: Math.round(clamp(Number(p.t), 0, 99999) * 100) / 100,
            phase: typeof p.phase === 'string' ? p.phase.slice(0, 16) : 'racing',
            tod: typeof p.tod === 'string' ? p.tod.slice(0, 12) : 'midday',
            lights: Math.round(clamp(Number(p.lights), 0, 5)),
            go: p.go ? 1 : 0,
            rain: Math.round(clamp(Number(p.rain), 0, 1) * 100) / 100,
            wet: Math.round(clamp(Number(p.wet), 0, 1) * 100) / 100,
            cars,
          },
        };
        const targetId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        if (targetId) {
          const entry = room.controllers.get(targetId);
          if (entry && entry.ws && entry.ws.readyState === WebSocket.OPEN) {
            safeSend(entry.ws, packet);
          }
        } else {
          // Broadcast 1 host packet to all accepted connected phones (keeps host rate at ~25 msg/s).
          for (const c of room.controllers.values()) {
            if (c.accepted && c.ws && c.ws.readyState === WebSocket.OPEN) {
              safeSend(c.ws, packet);
            }
          }
        }
        return;
      }

      case 'clientLog': {
        const levelRaw = typeof msg.level === 'string' ? msg.level.toLowerCase() : 'info';
        const level = levelRaw === 'error' || levelRaw === 'warn' ? levelRaw : 'info';
        const message = typeof msg.message === 'string' ? msg.message.slice(0, 260) : '';
        const stack = typeof msg.stack === 'string' ? msg.stack.slice(0, 480) : '';
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.slice(0, 48) : (meta.playerId ?? '-');
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        const entry = room && meta.playerId ? room.controllers.get(meta.playerId) : null;
        const playerName = entry?.name ?? 'Unknown';
        const slot = entry?.slot ?? '-';
        const prefix = `[clientLog][${level.toUpperCase()}] name="${playerName}" room=${meta.roomCode ?? '-'} slot=${slot} playerId=${playerId} connId=${meta.connId}`;
        if (level === 'error') {
          console.error(`${prefix}: ${message}${stack ? `\n  ${stack.replace(/\n/g, '\n  ')}` : ''}`);
        } else if (level === 'warn') {
          console.warn(`${prefix}: ${message}`);
        } else {
          console.info(`${prefix}: ${message}`);
        }
        return;
      }

      case 'event': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostWs !== ws) return;
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.trim() : '';
        const entry = room.controllers.get(playerId);
        if (!entry || !entry.ws || typeof msg.name !== 'string') return;
        safeSend(entry.ws, {
          type: 'event',
          name: msg.name.slice(0, 32),
          text: typeof msg.text === 'string' ? msg.text.slice(0, 80) : undefined,
        });
        return;
      }

      default:
        return;
    }
  }

  function handleClose(ws) {
    const meta = getMeta(ws);
    if (!meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;

    if (meta.role === 'host' && room.hostWs === ws) {
      room.hostWs = null;
      logRelay('leave', { room: room.code, connId: meta.connId, reason: 'host_disconnect' });
      let hasConnectedController = false;
      for (const c of room.controllers.values()) {
        if (c.ws && c.ws.readyState === WebSocket.OPEN) {
          hasConnectedController = true;
          break;
        }
      }
      if (!hasConnectedController) {
        destroyRoom(room);
        return;
      }
      for (const c of room.controllers.values()) {
        safeSend(c.ws, {
          type: 'host_disconnected',
          room: room.code,
          graceSeconds: Math.round(hostGraceMs / 1000),
        });
      }
      if (room.hostGraceTimer) clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = setTimeout(() => {
        destroyRoom(room, 'room_closed');
      }, hostGraceMs);
      return;
    }

    if (meta.role === 'controller' && meta.playerId) {
      const entry = room.controllers.get(meta.playerId);
      if (entry && entry.ws === ws) {
        entry.ws = null;
        logRelay('leave', { room: room.code, playerId: entry.playerId, slot: entry.slot, connId: meta.connId, reason: 'controller_disconnect' });
        if (room.hostWs && room.hostWs.readyState === WebSocket.OPEN) {
          safeSend(room.hostWs, {
            type: 'controller_disconnected',
            playerId: entry.playerId,
            slot: entry.slot,
            name: entry.name,
          });
        }
        maybeDeleteIfEmpty(room);
      }
    }
  }

  wss.on('connection', (ws, req) => {
    // Enable TCP_NODELAY for immediate low-latency relay packets
    if (req.socket && typeof req.socket.setNoDelay === 'function') {
      req.socket.setNoDelay(true);
    }
    getMeta(ws);
    ws.on('message', (data) => handleMessage(ws, data));
    ws.on('close', () => handleClose(ws));
    ws.on('error', () => handleClose(ws));
  });

  // 2 s application-level heartbeat ping/pong with RTT latency measurement
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const meta = getMeta(ws);
      meta.lastPingSentAt = now;
      meta.awaitingPong = true;
      safeSend(ws, { type: 'ping', ts: now });
    }
  }, heartbeatMs);

  wss.on('close', () => clearInterval(heartbeatTimer));

  return {
    wss,
    getRoomCount: () => rooms.size,
    close: () => {
      clearInterval(heartbeatTimer);
      for (const room of rooms.values()) {
        if (room.hostGraceTimer) clearTimeout(room.hostGraceTimer);
      }
      rooms.clear();
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
