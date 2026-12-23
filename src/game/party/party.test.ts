import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { loadOrCreateCertificate } from '../../../server/cert.mjs';
import { attachRelayServer, ROOM_CODE_ALPHABET } from '../../../server/relay.mjs';
import { RemoteInputSource } from '../input/RemoteInputSource';
import { clampInputPacket, computeBackoffMs, normalizeRoomCode } from './protocol';

function waitMessage(ws: WebSocket, predicate: (msg: Record<string, unknown>) => boolean, timeoutMs = 2500): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);
    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
        if (predicate(msg)) {
          clearTimeout(timer);
          ws.off('message', onMsg);
          resolve(msg);
        }
      } catch {
        // ignore malformed
      }
    };
    ws.on('message', onMsg);
  });
}

function openClient(port: number): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`wss://127.0.0.1:${port}/ws`, { rejectUnauthorized: false });
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

test('Party protocol helpers normalize codes, clamp inputs, and cap backoff at 5s', () => {
  assert.equal(normalizeRoomCode('a0i-1o b'), 'AB');
  assert.equal(normalizeRoomCode('kpqrxyz'), 'KPQR');

  const clamped = clampInputPacket({ seq: 5.9, steer: 2.5, throttle: -1, brake: 4, handbrake: true, boost: false });
  assert.deepEqual(clamped, { seq: 5, steer: 1, throttle: 0, brake: 1, handbrake: true, boost: false });

  assert.equal(computeBackoffMs(0, 500, 5000), 500);
  assert.equal(computeBackoffMs(1, 500, 5000), 1000);
  assert.equal(computeBackoffMs(10, 500, 5000), 5000);
});

test('HTTPS WebSocket relay handles rooms, 4-player cap, clamping, stale seq drop, heartbeat RTT, and rejoin', async () => {
  const certData = await loadOrCreateCertificate(['127.0.0.1']);
  const server = https.createServer({ key: certData.key, cert: certData.cert });
  const relay = attachRelayServer(server, { path: '/ws', heartbeatMs: 120, hostGraceMs: 5000 });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;

  const sockets: WebSocket[] = [];
  const connect = async () => {
    const ws = await openClient(port);
    sockets.push(ws);
    return ws;
  };

  try {
    const host = await connect();
    const createdPromise = waitMessage(host, (m) => m.type === 'room_created');
    host.send(JSON.stringify({ type: 'create_room' }));
    const created = await createdPromise;
    const room = String(created.room);
    assert.equal(room.length, 4);
    for (const ch of room) {
      assert.ok(ROOM_CODE_ALPHABET.includes(ch), `Unexpected ambiguous char ${ch}`);
    }

    // Reject unknown room
    const ghost = await connect();
    const ghostRej = waitMessage(ghost, (m) => m.type === 'rejected');
    ghost.send(JSON.stringify({ type: 'join', room: 'ZZZZ', name: 'Ghost', playerId: 'ghost_1' }));
    assert.equal((await ghostRej).reason, 'room_not_found');

    // Join 4 controllers and accept each
    const controllers: WebSocket[] = [];
    for (let i = 0; i < 4; i++) {
      const c = await connect();
      controllers.push(c);
      const joinReqP = waitMessage(host, (m) => m.type === 'join_request' && m.playerId === `ctrl_${i}`);
      const acceptP = waitMessage(c, (m) => m.type === 'accepted');
      c.send(JSON.stringify({ type: 'join', room, name: `P${i + 1}`, playerId: `ctrl_${i}` }));
      const req = await joinReqP;
      assert.equal(req.name, `P${i + 1}`);
      host.send(JSON.stringify({ type: 'join_response', playerId: `ctrl_${i}`, accepted: true, slot: i }));
      assert.equal((await acceptP).slot, i);
    }

    // 5th controller must be rejected with room_full
    const fifth = await connect();
    const fifthRej = waitMessage(fifth, (m) => m.type === 'rejected');
    fifth.send(JSON.stringify({ type: 'join', room, name: 'Fifth', playerId: 'ctrl_5' }));
    assert.equal((await fifthRej).reason, 'room_full');

    // Send malformed JSON (must not crash or relay)
    controllers[0].send('{not valid json');

    // Send clamped input & ensure stale seq is dropped
    const firstInputP = waitMessage(host, (m) => m.type === 'input' && m.seq === 10);
    controllers[0].send(JSON.stringify({ type: 'input', seq: 10, steer: 5, throttle: 2, brake: -1, handbrake: 1, boost: 0 }));
    const firstInput = await firstInputP;
    assert.equal(firstInput.steer, 1);
    assert.equal(firstInput.throttle, 1);
    assert.equal(firstInput.brake, 0);
    assert.equal(firstInput.handbrake, true);
    assert.equal(firstInput.boost, false);

    // Send stale seq=9 then fresh seq=11 — host must receive 11 and NOT 9
    let sawStale = false;
    const onCheckStale = (raw: WebSocket.RawData) => {
      const m = JSON.parse(raw.toString('utf8'));
      if (m.type === 'input' && m.seq === 9) sawStale = true;
    };
    host.on('message', onCheckStale);
    const nextInputP = waitMessage(host, (m) => m.type === 'input' && m.seq === 11);
    controllers[0].send(JSON.stringify({ type: 'input', seq: 9, steer: 0, throttle: 0, brake: 1, handbrake: false, boost: false }));
    controllers[0].send(JSON.stringify({ type: 'input', seq: 11, steer: -0.5, throttle: 0.8, brake: 0, handbrake: false, boost: true }));
    const nextInput = await nextInputP;
    host.off('message', onCheckStale);
    assert.equal(sawStale, false);
    assert.equal(nextInput.steer, -0.5);

    // Status & event relay strictly to target controller
    const statusP = waitMessage(controllers[1], (m) => m.type === 'status');
    host.send(
      JSON.stringify({
        type: 'status',
        playerId: 'ctrl_1',
        payload: { speedKmh: 280, gear: 7, pos: 2, lap: 2, totalLaps: 3, fuel: 65, tyre: 78, boost: 90, phase: 'racing' },
      })
    );
    const stMsg = await statusP;
    assert.equal((stMsg.payload as Record<string, unknown>).speedKmh, 280);

    // Heartbeat ping/pong latency measurement
    const pingMsg = await waitMessage(controllers[0], (m) => m.type === 'ping');
    const latP = waitMessage(controllers[0], (m) => m.type === 'latency');
    controllers[0].send(JSON.stringify({ type: 'pong', ts: pingMsg.ts }));
    const latMsg = await latP;
    assert.equal(typeof latMsg.ms, 'number');

    // Phone Screens handshake: clientReady -> init -> initAck + compact 8-car snapshot broadcast <= 1 KB
    const readyP = waitMessage(host, (m) => m.type === 'clientReady' && m.playerId === 'ctrl_0');
    controllers[0].send(JSON.stringify({ type: 'clientReady', safe: true }));
    const readyMsg = await readyP;
    assert.equal(readyMsg.safe, true);

    const initP = waitMessage(controllers[0], (m) => m.type === 'init');
    host.send(
      JSON.stringify({
        type: 'init',
        playerId: 'ctrl_0',
        payload: {
          room,
          mode: 'phone_screens',
          slot: 0,
          playerId: 'ctrl_0',
          carId: 'player',
          carIdx: 0,
          timeOfDay: 'midday',
          weatherMode: 'dynamic',
          totalLaps: 3,
          phase: 'racing',
        },
      })
    );
    const initMsg = await initP;
    assert.equal((initMsg.payload as Record<string, unknown>).carId, 'player');

    const initAckP = waitMessage(host, (m) => m.type === 'initAck' && m.playerId === 'ctrl_0');
    controllers[0].send(JSON.stringify({ type: 'initAck' }));
    await initAckP;

    const snapObj = {
      type: 'snapshot',
      payload: {
        seq: 42,
        t: 12.34,
        phase: 'racing',
        tod: 'midday',
        lights: 0,
        go: 0,
        rain: 0,
        wet: 0,
        cars: Array.from({ length: 8 }, (_, i) => [i, -120.5 + i * 3, 0.2, -310.4 + i * 8, 3.14, 78.2, 7, 0.12, 0, 1, 0, i + 1, 2, 85, 72]),
      },
    };
    const snapJson = JSON.stringify(snapObj);
    assert.ok(Buffer.byteLength(snapJson, 'utf8') < 1024, `Snapshot payload too big: ${Buffer.byteLength(snapJson, 'utf8')}B`);
    const snapP0 = waitMessage(controllers[0], (m) => m.type === 'snapshot');
    const snapP1 = waitMessage(controllers[1], (m) => m.type === 'snapshot');
    host.send(snapJson);
    const s0 = await snapP0;
    const s1 = await snapP1;
    assert.equal(((s0.payload as Record<string, unknown>).cars as unknown[]).length, 8);
    assert.equal((s1.payload as Record<string, unknown>).seq, 42);

    // clientLog must be accepted without crashing or relaying to other phones
    controllers[0].send(JSON.stringify({ type: 'clientLog', level: 'error', message: 'Test phone error', stack: 'at test:1:1', playerId: 'ctrl_0' }));

    // Controller disconnect notifies host & allows rejoin with same playerId
    const discP = waitMessage(host, (m) => m.type === 'controller_disconnected' && m.playerId === 'ctrl_2');
    controllers[2].close();
    await discP;

    const rejoin = await connect();
    const rejoinReqP = waitMessage(host, (m) => m.type === 'join_request' && m.playerId === 'ctrl_2' && m.rejoin === true);
    rejoin.send(JSON.stringify({ type: 'join', room, name: 'P3-Rejoin', playerId: 'ctrl_2' }));
    const rejoinReq = await rejoinReqP;
    assert.equal(rejoinReq.previousSlot, 2);

    // Server must reject host attempting to assign an already-taken slot (slot 0) to ctrl_2
    const dupSlotRejP = waitMessage(rejoin, (m) => m.type === 'rejected');
    host.send(JSON.stringify({ type: 'join_response', playerId: 'ctrl_2', accepted: true, slot: 0 }));
    assert.equal((await dupSlotRejP).reason, 'slot_in_use');
  } finally {
    for (const s of sockets) {
      if (s.readyState === WebSocket.OPEN || s.readyState === WebSocket.CONNECTING) {
        s.terminate();
      }
    }
    await relay.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('RemoteInputSource isolates stale seq per player, clears on disconnect, and resets seq on rejoin', () => {
  const s0 = new RemoteInputSource('p_zero', 0, 'Left', true, 12);
  const s1 = new RemoteInputSource('p_one', 1, 'Right', true, 18);

  // Advance s0 to seq 50; s1 starting at seq 1 must still be accepted independently
  assert.equal(s0.applyPacket({ seq: 50, steer: 1, throttle: 0, brake: 0, handbrake: false, boost: false }), true);
  assert.equal(s1.applyPacket({ seq: 1, steer: -1, throttle: 0.5, brake: 0, handbrake: false, boost: true }), true);

  // Stale seq on s0 is ignored without affecting s1
  assert.equal(s0.applyPacket({ seq: 49, steer: -1, throttle: 1, brake: 1, handbrake: true, boost: true }), false);
  assert.equal(s0.readState().steerValue, 1);
  assert.equal(s1.readState().steerValue, -1);
  assert.equal(s1.readState().boost, true);

  // Disconnect clears held inputs so car never stays stuck at full throttle
  s1.updateMember(1, 'Right', false, null);
  assert.equal(s1.readState().throttleValue, 0);
  assert.equal(s1.readState().steerValue, 0);
  assert.equal(s1.readState().boost, false);
  assert.equal(s1.applyPacket({ seq: 2, steer: 1, throttle: 1, brake: 0, handbrake: false, boost: false }), false);

  // Rejoin resets seq counter so fresh packets starting at seq=1 work again
  s1.updateMember(1, 'Right', true, 15);
  assert.equal(s1.lastSeq, -1);
  assert.equal(s1.applyPacket({ seq: 1, steer: 0, throttle: 1, brake: 0, handbrake: false, boost: false }), true);
  assert.equal(s1.readState().throttleValue, 1);
});
