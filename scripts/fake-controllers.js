#!/usr/bin/env node
/**
 * Connects 4 fake phone controllers over WebSocket to the running Party Mode
 * HTTPS relay server, joins the same room, and streams 4 distinct constant
 * input profiles at 60 Hz.
 *
 * Usage:
 *   node scripts/fake-controllers.js --room ABCD
 *   node scripts/fake-controllers.js --room ABCD --duration 20 --url wss://localhost:3000/ws
 *   node scripts/fake-controllers.js --room ABCD --rejoin-test
 *   node scripts/fake-controllers.js --self-test
 */
import WebSocket from 'ws';

const CONTROLLERS = [
  {
    label: 'Left',
    name: 'Fake-Left',
    input: { steer: 1, throttle: 0, brake: 0, handbrake: false, boost: false },
  },
  {
    label: 'Right',
    name: 'Fake-Right',
    input: { steer: -1, throttle: 0, brake: 0, handbrake: false, boost: false },
  },
  {
    label: 'Throttle',
    name: 'Fake-Gas',
    input: { steer: 0, throttle: 1, brake: 0, handbrake: false, boost: true },
  },
  {
    label: 'Brake',
    name: 'Fake-Brake',
    input: { steer: 0, throttle: 0, brake: 1, handbrake: true, boost: false },
  },
];

function parseArgs(argv) {
  const opts = {
    url: 'wss://localhost:3000/ws',
    room: '',
    durationSec: 6,
    selfTest: false,
    rejoinTest: false,
    keepOpen: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (arg === '--room' && argv[i + 1]) opts.room = argv[++i].trim().toUpperCase();
    else if (arg === '--duration' && argv[i + 1]) opts.durationSec = Math.max(1, Number(argv[++i]) || 6);
    else if (arg === '--self-test') opts.selfTest = true;
    else if (arg === '--rejoin-test') opts.rejoinTest = true;
    else if (arg === '--keep-open') opts.keepOpen = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/fake-controllers.js (--room CODE | --self-test) [--url wss://localhost:3000/ws] [--duration 6] [--rejoin-test] [--keep-open]');
      process.exit(0);
    }
  }
  return opts;
}

function openSocket(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, { rejectUnauthorized: false });
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inputsMatch(actual, expected) {
  return (
    Math.abs(actual.steer - expected.steer) < 0.001 &&
    Math.abs(actual.throttle - expected.throttle) < 0.001 &&
    Math.abs(actual.brake - expected.brake) < 0.001 &&
    Boolean(actual.handbrake) === expected.handbrake &&
    Boolean(actual.boost) === expected.boost
  );
}

async function runSelfTestHost(wsUrl) {
  const ws = await openSocket(wsUrl);
  const usedSlots = new Set();
  const members = new Map(); // playerId -> { slot, name }
  const hostReceivedByPlayer = new Map(); // playerId -> { count, lastSeq, lastInput, mismatches, slot }
  const lastSeqByPlayer = new Map();

  let resolveRoom;
  const roomPromise = new Promise((resolve) => {
    resolveRoom = resolve;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
      return;
    }
    if (msg.type === 'room_created') {
      resolveRoom(msg.room);
      return;
    }
    if (msg.type === 'join_request') {
      const existing = members.get(msg.playerId);
      if (existing) {
        lastSeqByPlayer.delete(msg.playerId);
        ws.send(JSON.stringify({ type: 'join_response', playerId: msg.playerId, accepted: true, slot: existing.slot }));
        return;
      }
      let slot = null;
      for (let s = 0; s < 4; s++) {
        if (!usedSlots.has(s)) {
          slot = s;
          break;
        }
      }
      if (slot === null) {
        ws.send(JSON.stringify({ type: 'join_response', playerId: msg.playerId, accepted: false, reason: 'room_full' }));
        return;
      }
      usedSlots.add(slot);
      members.set(msg.playerId, { slot, name: msg.name });
      lastSeqByPlayer.delete(msg.playerId);
      ws.send(JSON.stringify({ type: 'join_response', playerId: msg.playerId, accepted: true, slot }));
      return;
    }
    if (msg.type === 'input') {
      const pid = msg.playerId;
      const prev = lastSeqByPlayer.get(pid) ?? -1;
      if (prev >= 0 && msg.seq <= prev && prev - msg.seq < 1_000_000) {
        return;
      }
      lastSeqByPlayer.set(pid, msg.seq);
      let rec = hostReceivedByPlayer.get(pid);
      if (!rec) {
        rec = { count: 0, lastSeq: -1, lastInput: null, slot: msg.slot };
        hostReceivedByPlayer.set(pid, rec);
      }
      rec.count += 1;
      rec.lastSeq = msg.seq;
      rec.slot = msg.slot;
      rec.lastInput = {
        steer: msg.steer,
        throttle: msg.throttle,
        brake: msg.brake,
        handbrake: msg.handbrake,
        boost: msg.boost,
      };
    }
  });

  ws.send(JSON.stringify({ type: 'create_room' }));
  const room = await roomPromise;
  return {
    ws,
    room,
    hostReceivedByPlayer,
    sendTargetedStatus(playerId, payload) {
      ws.send(JSON.stringify({ type: 'status', playerId, payload }));
    },
    sendTargetedEvent(playerId, name, text) {
      ws.send(JSON.stringify({ type: 'event', playerId, name, text }));
    },
    close() {
      ws.close();
    },
  };
}

async function connectFakeController(wsUrl, room, playerId, def, state) {
  const ws = await openSocket(wsUrl);
  state.ws = ws;
  state.connected = true;

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${def.name} timed out waiting for join response`)), 4000);

    const onMsg = (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
        return;
      }
      if (msg.type === 'latency' && typeof msg.ms === 'number') {
        state.latencyMs = msg.ms;
        return;
      }
      if (msg.type === 'status' && msg.payload) {
        state.statusMessages.push(msg.payload);
        return;
      }
      if (msg.type === 'event') {
        state.eventMessages.push(msg);
        return;
      }
      if (msg.type === 'accepted') {
        clearTimeout(timer);
        state.slot = msg.slot;
        state.accepted = true;
        resolve();
        return;
      }
      if (msg.type === 'rejected') {
        clearTimeout(timer);
        state.rejectReason = msg.reason;
        reject(new Error(`${def.name} rejected: ${msg.reason}`));
      }
    };

    ws.on('message', onMsg);
    ws.on('close', () => {
      state.connected = false;
    });
    ws.send(JSON.stringify({ type: 'join', room, name: def.name, playerId }));
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.selfTest && !opts.room) {
    console.error('Error: pass --room <CODE> (from the host Party Lobby) or --self-test.');
    process.exit(1);
  }

  let selfHost = null;
  let room = opts.room;
  if (opts.selfTest) {
    selfHost = await runSelfTestHost(opts.url);
    room = selfHost.room;
    console.log(`[fake-controllers] self-test created room ${room} on ${opts.url}`);
  } else {
    console.log(`[fake-controllers] connecting 4 fake controllers to room ${room} at ${opts.url}`);
  }

  const runTag = Math.random().toString(36).slice(2, 6);
  const states = CONTROLLERS.map((def, idx) => ({
    idx,
    def,
    playerId: `fake_${idx + 1}_${runTag}`,
    ws: null,
    connected: false,
    accepted: false,
    slot: null,
    initialSlot: null,
    rejoinedSameSlot: null,
    rejectReason: null,
    latencyMs: null,
    seq: 0,
    sentCount: 0,
    statusMessages: [],
    eventMessages: [],
  }));

  try {
    // 1. Connect & join all 4 controllers concurrently to verify no duplicate-slot or race bugs
    await Promise.all(
      states.map(async (st) => {
        await connectFakeController(opts.url, room, st.playerId, st.def, st);
        st.initialSlot = st.slot;
      })
    );

    console.log(
      '[fake-controllers] all 4 joined:',
      states.map((s) => `${s.def.name}->slot${s.slot}(${s.playerId})`).join(', ')
    );

    // 2. Stream 4 distinct constant inputs at 60 Hz
    const streamTimer = setInterval(() => {
      for (const st of states) {
        if (!st.connected || !st.ws || st.ws.readyState !== WebSocket.OPEN || st.slot === null) continue;
        st.seq += 1;
        st.sentCount += 1;
        st.ws.send(JSON.stringify({ type: 'input', seq: st.seq, ...st.def.input }));
      }
    }, 1000 / 60);

    // If self-testing, inject targeted status/event isolation check & stale seq packet on slot 0
    if (selfHost) {
      await delay(250);
      // Inject stale seq=1 on controller 0 (must be dropped without affecting controllers 1-3)
      const c0 = states[0];
      c0.ws.send(JSON.stringify({ type: 'input', seq: 1, steer: -1, throttle: 1, brake: 1, handbrake: true, boost: true }));

      // Send targeted status & event strictly to controller 2 (index 2)
      const target = states[2];
      selfHost.sendTargetedStatus(target.playerId, {
        speedKmh: 222,
        gear: 5,
        pos: 3,
        lap: 2,
        totalLaps: 3,
        fuel: 77,
        tyre: 88,
        boost: 99,
        phase: 'racing',
      });
      selfHost.sendTargetedEvent(target.playerId, 'toast', 'ONLY_FOR_TARGET');
    }

    const runMs = opts.keepOpen ? 60 * 60 * 1000 : opts.durationSec * 1000;
    if (opts.rejoinTest || opts.selfTest) {
      await delay(Math.min(1800, Math.floor(runMs / 2)));
      // Simulate phone refresh on controller 2 (index 1) keeping the same playerId & slot
      const refState = states[1];
      const oldWs = refState.ws;
      refState.connected = false;
      refState.seq = 0; // Fresh seq stream starting at 1 after refresh
      oldWs.close();
      await delay(300);
      await connectFakeController(opts.url, room, refState.playerId, refState.def, refState);
      refState.rejoinedSameSlot = refState.slot === refState.initialSlot;
      console.log(
        `[fake-controllers] rejoin check ${refState.def.name}: initialSlot=${refState.initialSlot} rejoinedSlot=${refState.slot}`
      );
      await delay(Math.max(800, runMs - 2100));
    } else {
      console.log(`[fake-controllers] streaming 60 Hz inputs for ${opts.durationSec}s (press F5 on host to inspect)...`);
      await delay(runMs);
    }

    clearInterval(streamTimer);

    // 3. Evaluate PASS / FAIL per slot
    const assignedSlots = states.map((s) => s.slot).filter((s) => s !== null);
    const uniqueSlots = new Set(assignedSlots);
    const uniquePlayerIds = new Set(states.map((s) => s.playerId));
    let allPassed = true;

    console.log('');
    console.log('Slot Verification Results');
    console.log('──────────────────────────────────────────────────────────────────────────');
    for (const st of states) {
      const reasons = [];
      if (!st.accepted || st.slot === null) reasons.push(`not_accepted(${st.rejectReason ?? 'unknown'})`);
      if (uniqueSlots.size !== states.length) reasons.push('duplicate_slot_detected');
      if (uniquePlayerIds.size !== states.length) reasons.push('duplicate_playerId');
      if (st.sentCount < 10) reasons.push(`too_few_sent(${st.sentCount})`);
      if (st.rejoinedSameSlot === false) reasons.push(`rejoin_changed_slot(${st.initialSlot}->${st.slot})`);

      if (selfHost) {
        const rec = selfHost.hostReceivedByPlayer.get(st.playerId);
        if (!rec) {
          reasons.push('host_received_no_input');
        } else {
          if (rec.slot !== st.slot) reasons.push(`slot_mismatch(${rec.slot}!=${st.slot})`);
          if (rec.count < 5) reasons.push(`too_few_received(${rec.count})`);
          if (!rec.lastInput || !inputsMatch(rec.lastInput, st.def.input)) {
            reasons.push(`input_mismatch(${JSON.stringify(rec.lastInput)})`);
          }
        }

        // Targeted status/event must reach ONLY states[2]
        if (st.idx === 2) {
          if (!st.statusMessages.some((m) => m.speedKmh === 222)) reasons.push('missing_targeted_status');
          if (!st.eventMessages.some((m) => m.text === 'ONLY_FOR_TARGET')) reasons.push('missing_targeted_event');
        } else {
          if (st.statusMessages.length > 0) reasons.push('leaked_foreign_status');
          if (st.eventMessages.length > 0) reasons.push('leaked_foreign_event');
        }
      }

      const pass = reasons.length === 0;
      if (!pass) allPassed = false;
      const rtt = st.latencyMs !== null ? `${st.latencyMs}ms` : '--';
      const recv = selfHost ? selfHost.hostReceivedByPlayer.get(st.playerId)?.count ?? 0 : 'host-ui';
      const info = `sent=${st.sentCount} recv=${recv} lastSeq=${st.seq} rtt=${rtt} input=${JSON.stringify(st.def.input)}`;
      console.log(
        `${pass ? 'PASS' : 'FAIL'}  slot=${st.slot ?? '-'}  ${st.def.name.padEnd(10)}  playerId=${st.playerId}  ${info}${pass ? '' : '  reasons=' + reasons.join(',')}`
      );
    }
    console.log('──────────────────────────────────────────────────────────────────────────');
    console.log(allPassed ? 'OVERALL: PASS' : 'OVERALL: FAIL');
    process.exitCode = allPassed ? 0 : 1;
  } finally {
    for (const st of states) {
      if (st.ws && (st.ws.readyState === WebSocket.OPEN || st.ws.readyState === WebSocket.CONNECTING)) {
        st.ws.close();
      }
    }
    if (selfHost) selfHost.close();
  }
}

main().catch((err) => {
  console.error('fake-controllers failed:', err);
  process.exit(1);
});

