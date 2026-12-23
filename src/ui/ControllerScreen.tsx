import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Flame, Hand, Smartphone, WifiOff } from 'lucide-react';
import { ClientRaceEngine, type ClientDiagnostics } from '../game/ClientRaceEngine';
import {
  clampNum,
  getOrCreatePlayerId,
  normalizeRoomCode,
  type ConnectionState,
  type ControllerStatusPayload,
  type PartyInitPayload,
  type PartyMode,
} from '../game/party/protocol';
import { ControllerTransport } from '../game/party/Transport';
import { MobileRaceView } from './MobileRaceView';
import { PhoneDebugPanel } from './PhoneDebugPanel';

const STATE_COLOR: Record<ConnectionState, string> = {
  connecting: '#F59E0B',
  connected: '#22C55E',
  reconnecting: '#F59E0B',
  lost: '#FF2A2A',
};

const STATE_LABEL: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  lost: 'Lost',
};

interface DeviceOrientationWithPerm {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function ControllerScreen() {
  const params = new URLSearchParams(window.location.search);
  const initialRoom = normalizeRoomCode(params.get('room') || '');
  const initialMode: PartyMode = params.get('mode') === 'controller' ? 'controller' : 'phone_screens';
  const safeMode = params.get('safe') === '1';
  const initialDebug = params.get('debug') === '1';

  const [roomInput, setRoomInput] = useState(initialRoom);
  const [nameInput, setNameInput] = useState(() => {
    try {
      return window.localStorage.getItem('apex_gp_driver_name') || 'Driver';
    } catch {
      return 'Driver';
    }
  });
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [partyMode, setPartyMode] = useState<PartyMode>(initialMode);
  const [initReceived, setInitReceived] = useState(false);
  const [showDebug, setShowDebug] = useState(initialDebug);
  const [diag, setDiag] = useState<ClientDiagnostics | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hostOfflineMsg, setHostOfflineMsg] = useState<string | null>(null);
  const [eventFlash, setEventFlash] = useState<string | null>(null);
  const [status, setStatus] = useState<ControllerStatusPayload>({
    speedKmh: 0,
    gear: 1,
    pos: 1,
    lap: 1,
    totalLaps: 3,
    fuel: 100,
    tyre: 100,
    boost: 100,
    phase: 'lobby',
  });

  const [tiltEnabled, setTiltEnabled] = useState(false);
  const [tiltSteer, setTiltSteer] = useState(0);
  const tiltBaselineRef = useRef<number>(0);
  const latestTiltRef = useRef<number>(0);
  const tapTimesRef = useRef<number[]>([]);

  const inputRef = useRef({
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
    boost: false,
  });

  const transportRef = useRef<ControllerTransport | null>(null);
  const clientMountRef = useRef<HTMLDivElement | null>(null);
  const clientEngineRef = useRef<ClientRaceEngine | null>(null);
  const pendingInitRef = useRef<PartyInitPayload | null>(null);
  const playerIdRef = useRef<string>(getOrCreatePlayerId());

  const reportClientError = (message: string, stack?: string) => {
    setLastError(message);
    transportRef.current?.sendClientLog('error', message, stack);
  };

  // Forward window.onerror and unhandledrejection to debug panel + server terminal
  useEffect(() => {
    const onErr = (event: ErrorEvent) => {
      const msg = event.message || 'Unhandled error';
      const stack = event.error instanceof Error ? event.error.stack : `${event.filename}:${event.lineno}:${event.colno}`;
      reportClientError(msg, stack);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg = reason instanceof Error ? reason.message : String(reason);
      const stack = reason instanceof Error ? reason.stack : undefined;
      reportClientError(`UnhandledRejection: ${msg}`, stack);
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  // Mount/dispose lightweight Three.js 3D ClientRaceEngine when in phone_screens role
  useEffect(() => {
    if (slot === null || partyMode !== 'phone_screens') {
      clientEngineRef.current?.dispose();
      clientEngineRef.current = null;
      setDiag(null);
      return;
    }
    const container = clientMountRef.current;
    if (!container) return;

    const engine = new ClientRaceEngine(container, safeMode, {
      onError: (msg, stack) => {
        reportClientError(msg, stack);
      },
      onInfo: (msg) => {
        transportRef.current?.sendClientLog('info', msg);
      },
      onDiagnostics: (nextDiag) => {
        setDiag(nextDiag);
      },
      onReady: () => {
        // Tell host our 3D engine exists and is ready for init + full snapshot
        transportRef.current?.sendClientReady(safeMode);
      },
    });
    clientEngineRef.current = engine;

    // Apply any init that arrived before the engine finished mounting
    if (pendingInitRef.current) {
      engine.applyInit(pendingInitRef.current);
      transportRef.current?.sendInitAck();
    }

    return () => {
      engine.dispose();
      clientEngineRef.current = null;
    };
  }, [slot, partyMode, safeMode]);

  const handleSpeedTap = () => {
    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 650);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 3) {
      tapTimesRef.current = [];
      setShowDebug((v) => !v);
    }
  };

  // Clean up transport on unmount
  useEffect(() => {
    return () => {
      transportRef.current?.dispose();
      transportRef.current = null;
    };
  }, []);

  // DeviceOrientation listener for tilt steering when enabled
  useEffect(() => {
    if (!tiltEnabled) {
      latestTiltRef.current = 0;
      setTiltSteer(0);
      return;
    }
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const rawGamma = typeof ev.gamma === 'number' ? ev.gamma : 0;
      const rawBeta = typeof ev.beta === 'number' ? ev.beta : 0;
      const isLandscape = window.innerWidth > window.innerHeight;
      const angle = isLandscape ? rawBeta : rawGamma;
      const delta = angle - tiltBaselineRef.current;
      // Deadzone 2.5 deg, full lock at 28 deg
      const absD = Math.abs(delta);
      const norm = absD < 2.5 ? 0 : clampNum((-Math.sign(delta) * (absD - 2.5)) / 25.5, -1, 1);
      latestTiltRef.current = norm;
      setTiltSteer(norm);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [tiltEnabled]);

  // 60 Hz input streaming loop while accepted into a room
  useEffect(() => {
    if (slot === null) return;
    const id = setInterval(() => {
      const tr = transportRef.current;
      if (!tr || tr.state !== 'connected') return;
      const inp = inputRef.current;
      const touchSteer = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
      const steer = tiltEnabled ? latestTiltRef.current : touchSteer;
      tr.sendInput({
        steer,
        throttle: inp.throttle ? 1 : 0,
        brake: inp.brake ? 1 : 0,
        handbrake: inp.handbrake,
        boost: inp.boost,
      });
    }, 1000 / 60);
    return () => clearInterval(id);
  }, [slot, tiltEnabled]);

  const handleToggleTilt = async () => {
    if (tiltEnabled) {
      setTiltEnabled(false);
      return;
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationWithPerm | undefined;
    if (ctor && typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setErrorMsg('Motion sensor permission denied. Using touch steering.');
          return;
        }
      } catch {
        setErrorMsg('Motion sensor permission failed. Using touch steering.');
        return;
      }
    }
    setErrorMsg(null);
    tiltBaselineRef.current = 0;
    setTiltEnabled(true);
  };

  const handleCalibrateTilt = () => {
    const isLandscape = window.innerWidth > window.innerHeight;
    setErrorMsg(isLandscape ? 'Hold phone level — neutral reset.' : 'Neutral tilt reset.');
    tiltBaselineRef.current = 0;
    latestTiltRef.current = 0;
    setTiltSteer(0);
    setTimeout(() => setErrorMsg(null), 1500);
  };

  const handleJoin = (e?: React.FormEvent) => {
    e?.preventDefault();
    const code = normalizeRoomCode(roomInput);
    if (code.length !== 4) {
      setErrorMsg('Enter a 4-letter room code.');
      return;
    }
    const name = nameInput.trim().slice(0, 16) || 'Driver';
    try {
      window.localStorage.setItem('apex_gp_driver_name', name);
    } catch {
      // ignore
    }

    setErrorMsg(null);
    setHostOfflineMsg(null);
    transportRef.current?.dispose();

    const tr = new ControllerTransport(code, name, playerIdRef.current, {
      onAccepted: (room, assignedSlot, mode) => {
        setJoinedRoom(room);
        setSlot(assignedSlot);
        setPartyMode(mode);
        setInitReceived(false);
        pendingInitRef.current = null;
        setErrorMsg(null);
        setHostOfflineMsg(null);
        if (mode === 'phone_screens') {
          tr.sendClientLog('info', `Entered client 3D mode (safe=${safeMode})`);
        }
      },
      onModeChange: (mode) => {
        setPartyMode(mode);
        setInitReceived(false);
        pendingInitRef.current = null;
        tr.sendClientLog('info', `Mode switched to ${mode}`);
      },
      onInit: (init) => {
        pendingInitRef.current = init;
        setPartyMode(init.mode);
        setInitReceived(true);
        if (clientEngineRef.current) {
          clientEngineRef.current.applyInit(init);
          tr.sendInitAck();
        }
      },
      onSnapshot: (snap) => {
        clientEngineRef.current?.applySnapshot(snap);
        const targetIdx = pendingInitRef.current?.carIdx;
        const ownTuple =
          (targetIdx !== undefined ? snap.cars.find((c) => c[0] === targetIdx) : undefined) ??
          snap.cars[0];
        if (ownTuple) {
          setStatus((prev) => ({
            ...prev,
            speedKmh: Math.round(ownTuple[5] * 3.6),
            gear: ownTuple[6],
            pos: ownTuple[11],
            lap: ownTuple[12],
            tyre: ownTuple[13],
            fuel: ownTuple[14],
            phase: snap.phase,
          }));
        }
      },
      onRejected: (reason) => {
        const msg =
          reason === 'room_full'
            ? 'Room already has 4 players.'
            : reason === 'room_not_found'
              ? 'Room not found. Check the 4-letter code.'
              : `Rejected (${reason}).`;
        setErrorMsg(msg);
        setSlot(null);
      },
      onStatus: (s) => {
        if (clientEngineRef.current) {
          // Keep 25 Hz snapshot speed/gear/pos authoritative in 3D client mode
          setStatus((prev) => ({
            ...prev,
            boost: s.boost,
            totalLaps: s.totalLaps,
            cars: s.cars ?? prev.cars,
            carIdx: s.carIdx ?? prev.carIdx,
          }));
        } else {
          setStatus(s);
        }
      },
      onEvent: (evtName, text) => {
        setEventFlash(text || evtName);
        setTimeout(() => setEventFlash(null), 2200);
      },
      onHostDisconnected: (grace) => {
        setHostOfflineMsg(`Host disconnected. Waiting up to ${grace}s to reconnect…`);
      },
      onHostReconnected: () => {
        setHostOfflineMsg(null);
      },
      onRoomClosed: () => {
        setSlot(null);
        setJoinedRoom(null);
        setHostOfflineMsg(null);
        setErrorMsg('Room closed by host timeout.');
      },
      onKicked: () => {
        setSlot(null);
        setJoinedRoom(null);
        setErrorMsg('You were removed from the lobby.');
      },
    });
    tr.onStateChange((st) => setConnState(st));
    tr.onLatency((ms) => setLatencyMs(ms));
    transportRef.current = tr;
    tr.connect();
  };

  const bindTouch = (key: keyof typeof inputRef.current) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture unavailable
      }
      inputRef.current[key] = true;
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      inputRef.current[key] = false;
    },
    onPointerCancel: () => {
      inputRef.current[key] = false;
    },
    onLostPointerCapture: () => {
      inputRef.current[key] = false;
    },
  });

  if (slot === null) {
    return (
      <div className="fixed inset-0 bg-[#0E1116] text-white flex flex-col items-center justify-center p-6">
        <div className="gp-panel w-full max-w-sm border-t-2 border-t-[#00E5FF] p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <Smartphone className="w-5 h-5 text-[#00E5FF]" />
            <h1 className="text-lg font-black italic uppercase tracking-[0.12em]">
              APEX GP Controller
            </h1>
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label htmlFor="room-input" className="block text-[10px] font-bold tracking-[0.18em] uppercase text-slate-400 mb-1.5">
                4-Letter Room Code
              </label>
              <input
                id="room-input"
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(normalizeRoomCode(e.target.value))}
                placeholder="ABCD"
                autoCapitalize="characters"
                maxLength={4}
                className="w-full bg-[#0A0D12] border border-white/20 px-4 py-3 text-2xl font-mono font-black tracking-[0.3em] text-center text-[#00E5FF] uppercase focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            <div>
              <label htmlFor="name-input" className="block text-[10px] font-bold tracking-[0.18em] uppercase text-slate-400 mb-1.5">
                Driver Name
              </label>
              <input
                id="name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value.slice(0, 16))}
                placeholder="Driver"
                maxLength={16}
                className="w-full bg-[#0A0D12] border border-white/20 px-4 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            {errorMsg && (
              <div className="text-xs font-semibold text-[#FF6B6B] bg-[#FF2A2A]/10 border border-[#FF2A2A]/40 px-3 py-2">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="gp-btn-primary w-full py-3.5 text-sm font-black uppercase tracking-[0.16em] cursor-pointer"
            >
              Join Lobby
            </button>
          </form>

          <p className="text-[11px] text-slate-400 mt-4 leading-relaxed">
            Connected to the same Wi-Fi as the host laptop. Accept the local HTTPS prompt once to unlock tilt steering.
          </p>
        </div>
      </div>
    );
  }

  // CLIENT ROLE: Full-screen live 3D Phone Screens view with floating translucent controls
  if (partyMode === 'phone_screens') {
    return (
      <div
        className="fixed inset-0 w-screen bg-[#0B1220] text-white overflow-hidden select-none touch-none"
        style={{ height: '100dvh', minHeight: '100svh' }}
      >
        {/* Full-viewport 3D WebGL canvas mount (z-0, explicit flex/fixed size) */}
        <div
          ref={clientMountRef}
          data-testid="phone-3d-canvas"
          className="fixed inset-0 z-0 w-full h-full flex"
          style={{ width: '100vw', height: '100dvh' }}
        />

        {/* Floating translucent overlay (z-20, NEVER blocks canvas; only buttons capture touches) */}
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-2.5 pointer-events-none">
          {/* Compact Top Status Bar */}
          <header className="flex items-center justify-between gap-2 bg-[#0E1116]/65 border border-white/15 px-2.5 py-1.5 backdrop-blur-[2px] pointer-events-auto">
            <div className="flex items-center gap-2 text-[11px] font-mono font-bold">
              <span className="text-[#00E5FF]">P{slot + 1}</span>
              <span className="text-slate-300">{joinedRoom}</span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATE_COLOR[connState] }} />
                <span className="hidden xs:inline" style={{ color: STATE_COLOR[connState] }}>
                  {STATE_LABEL[connState]}
                </span>
              </span>
              <span className="text-slate-200">{latencyMs !== null ? `${latencyMs}ms` : '--ms'}</span>
              {safeMode && (
                <span className="px-1 py-0.5 bg-[#F59E0B] text-[#0E1116] text-[9px] font-black uppercase">
                  Safe
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {/* Triple-tap speed readout to toggle diagnostics */}
              <button
                type="button"
                onClick={handleSpeedTap}
                className="px-2 py-0.5 bg-[#0A0D12]/80 border border-white/15 font-mono text-xs font-black text-white"
                title="Triple-tap for diagnostics"
              >
                {status.speedKmh} <span className="text-[9px] text-[#00E5FF]">G{status.gear}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleTilt}
                className={`px-2 py-1 text-[10px] font-bold uppercase border inline-flex items-center gap-1 ${
                  tiltEnabled ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]' : 'bg-[#0A0D12]/75 text-slate-100 border-white/20'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                {tiltEnabled ? 'Tilt' : 'Touch'}
              </button>
              {tiltEnabled && (
                <button
                  type="button"
                  onClick={handleCalibrateTilt}
                  className="px-2 py-1 text-[10px] font-bold uppercase border border-white/20 bg-[#0A0D12]/75 text-slate-100"
                >
                  0°
                </button>
              )}
            </div>
          </header>

          {/* Banners */}
          <div className="flex flex-col items-center gap-1 my-1">
            {hostOfflineMsg && (
              <div className="px-3 py-1 bg-[#F59E0B]/85 text-[#0E1116] text-[11px] font-black flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" />
                <span>{hostOfflineMsg}</span>
              </div>
            )}
            {eventFlash && (
              <div className="px-3 py-1 bg-[#00E5FF]/90 text-[#0E1116] text-[11px] font-black uppercase tracking-wider">
                {eventFlash}
              </div>
            )}
            {errorMsg && (
              <div className="px-2.5 py-0.5 bg-[#0E1116]/80 text-[10px] font-mono text-[#FBBF24]">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Bottom Floating Controls (transparent center leaves 3D car & track completely clear) */}
          <div className="flex items-end justify-between gap-2 pb-1">
            {/* Left zone: Steering + Drift/ERS */}
            <div className="flex flex-col gap-1.5 pointer-events-auto w-[44%] max-w-[230px]">
              <div className="grid grid-cols-2 gap-1.5 h-10">
                <button
                  type="button"
                  {...bindTouch('handbrake')}
                  className="bg-[#1B2230]/55 active:bg-[#F59E0B]/90 active:text-[#0E1116] border border-white/25 text-[10px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1"
                >
                  <Hand className="w-3.5 h-3.5" />
                  Drift
                </button>
                <button
                  type="button"
                  {...bindTouch('boost')}
                  className="bg-[#1B2230]/55 active:bg-[#00E5FF]/90 active:text-[#0E1116] border border-white/25 text-[10px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1"
                >
                  <Flame className="w-3.5 h-3.5" />
                  ERS
                </button>
              </div>
              {tiltEnabled ? (
                <div className="h-12 bg-[#0E1116]/45 border border-white/20 flex items-center px-2 gap-2">
                  <div className="flex-1 h-2 bg-white/10 relative overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 w-4 bg-[#00E5FF] -translate-x-1/2"
                      style={{ left: `${50 - tiltSteer * 44}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono w-9 text-right">{Math.round(-tiltSteer * 100)}%</span>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 h-20">
                  <button
                    type="button"
                    aria-label="Steer Left"
                    {...bindTouch('left')}
                    className="bg-[#0E1116]/45 active:bg-[#00E5FF]/85 active:text-[#0E1116] border border-white/30 flex items-center justify-center"
                  >
                    <ChevronLeft className="w-10 h-10" />
                  </button>
                  <button
                    type="button"
                    aria-label="Steer Right"
                    {...bindTouch('right')}
                    className="bg-[#0E1116]/45 active:bg-[#00E5FF]/85 active:text-[#0E1116] border border-white/30 flex items-center justify-center"
                  >
                    <ChevronRight className="w-10 h-10" />
                  </button>
                </div>
              )}
            </div>

            {/* Right zone: Brake + Gas */}
            <div className="grid grid-cols-[1fr_1.25fr] gap-1.5 pointer-events-auto w-[42%] max-w-[215px] h-[126px]">
              <button
                type="button"
                {...bindTouch('brake')}
                className="bg-[#2B1214]/55 active:bg-[#FF2A2A]/90 border border-[#FF2A2A]/60 text-xs font-black uppercase tracking-[0.12em]"
              >
                Brake
              </button>
              <button
                type="button"
                {...bindTouch('throttle')}
                className="bg-[#102618]/55 active:bg-[#22C55E]/90 active:text-[#0A160E] border border-[#22C55E]/70 text-base font-black uppercase tracking-[0.14em]"
              >
                Gas
              </button>
            </div>
          </div>
        </div>

        {showDebug && (
          <PhoneDebugPanel
            roleLabel={safeMode ? 'client (safe=1)' : 'client (3D)'}
            connState={connState}
            initReceived={initReceived}
            slot={slot}
            roomCode={joinedRoom}
            lastError={lastError}
            diag={diag}
            onClose={() => setShowDebug(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-[#0E1116] text-white flex flex-col justify-between p-3 select-none touch-none overflow-hidden"
      style={{ height: '100dvh', minHeight: '100svh' }}
    >
      {/* Compact Top Bar */}
      <header className="flex items-center justify-between gap-2 bg-[#141923] border border-white/10 px-3 py-2">
        <div className="flex items-center gap-2.5 text-xs font-mono font-bold">
          <button type="button" onClick={handleSpeedTap} className="text-[#00E5FF]" title="Triple-tap for diagnostics">
            P{slot + 1}
          </button>
          <span className="text-slate-400">{joinedRoom}</span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATE_COLOR[connState] }} />
            <span style={{ color: STATE_COLOR[connState] }}>{STATE_LABEL[connState]}</span>
          </span>
          <span className="text-slate-300">{latencyMs !== null ? `${latencyMs}ms` : '--ms'}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleTilt}
            className={`px-2.5 py-1.5 text-[10px] font-bold uppercase border inline-flex items-center gap-1 ${
              tiltEnabled ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]' : 'bg-[#0A0D12] text-slate-200 border-white/20'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            {tiltEnabled ? 'Tilt On' : 'Touch'}
          </button>
          {tiltEnabled && (
            <button
              type="button"
              onClick={handleCalibrateTilt}
              className="px-2 py-1.5 text-[10px] font-bold uppercase border border-white/20 bg-[#0A0D12] text-slate-200"
            >
              Zero
            </button>
          )}
        </div>
      </header>

      {/* Banners */}
      {hostOfflineMsg && (
        <div className="my-1 px-3 py-1.5 bg-[#F59E0B]/15 border border-[#F59E0B]/50 text-[#FBBF24] text-xs font-bold flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{hostOfflineMsg}</span>
        </div>
      )}
      {eventFlash && (
        <div className="my-1 px-3 py-1.5 bg-[#00E5FF] text-[#0E1116] text-xs font-black uppercase text-center tracking-wider">
          {eventFlash}
        </div>
      )}

      {/* Live Race Visualization (interpolated 60 fps radar / full track map) */}
      <div className="flex-1 min-h-[140px] max-h-[42vh] my-1.5">
        <MobileRaceView
          cars={status.cars}
          carIdx={status.carIdx}
          phase={status.phase}
          speedKmh={status.speedKmh}
          gear={status.gear}
          lap={status.lap}
          totalLaps={status.totalLaps}
          boostPct={status.boost}
        />
      </div>

      {/* Compact Telemetry Strip */}
      <div className="grid grid-cols-4 gap-1.5 mb-1.5 text-center font-mono">
        <div className="bg-[#141923] border border-white/10 py-1">
          <div className="text-[9px] text-slate-400">POS</div>
          <div className="text-sm font-black">P{status.pos}</div>
        </div>
        <div className="bg-[#141923] border border-white/10 py-1">
          <div className="text-[9px] text-slate-400">LAP</div>
          <div className="text-sm font-black text-[#00E5FF]">
            {status.lap}/{status.totalLaps}
          </div>
        </div>
        <div className="bg-[#141923] border border-white/10 py-1">
          <div className="text-[9px] text-slate-400">TYRE</div>
          <div className="text-sm font-black">{status.tyre}%</div>
        </div>
        <div className="bg-[#141923] border border-white/10 py-1">
          <div className="text-[9px] text-slate-400">FUEL</div>
          <div className="text-sm font-black">{status.fuel}%</div>
        </div>
      </div>

      {/* Main Touch / Tilt Controls */}
      <div className="h-[34vh] min-h-[140px] max-h-[240px] grid grid-cols-2 gap-2.5">
        {/* Left: Steering */}
        <div className="flex flex-col gap-2">
          {tiltEnabled ? (
            <div className="flex-1 bg-[#141923] border border-white/15 flex flex-col items-center justify-center p-4 gap-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Tilt Steering Active
              </span>
              <div className="w-full h-3 bg-[#0A0D12] border border-white/15 relative overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 w-6 bg-[#00E5FF] -translate-x-1/2"
                  style={{ left: `${50 - tiltSteer * 44}%` }}
                />
              </div>
              <span className="text-xs font-mono text-slate-400">
                {Math.round(-tiltSteer * 100)}%
              </span>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-label="Steer Left"
                {...bindTouch('left')}
                className="bg-[#141923] active:bg-[#00E5FF] active:text-[#0E1116] border border-white/20 flex items-center justify-center"
              >
                <ChevronLeft className="w-12 h-12" />
              </button>
              <button
                type="button"
                aria-label="Steer Right"
                {...bindTouch('right')}
                className="bg-[#141923] active:bg-[#00E5FF] active:text-[#0E1116] border border-white/20 flex items-center justify-center"
              >
                <ChevronRight className="w-12 h-12" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 h-14">
            <button
              type="button"
              {...bindTouch('handbrake')}
              className="bg-[#1B2230] active:bg-[#F59E0B] active:text-[#0E1116] border border-white/20 text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1"
            >
              <Hand className="w-4 h-4" />
              Drift
            </button>
            <button
              type="button"
              {...bindTouch('boost')}
              className="bg-[#1B2230] active:bg-[#00E5FF] active:text-[#0E1116] border border-white/20 text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1"
            >
              <Flame className="w-4 h-4" />
              ERS
            </button>
          </div>
        </div>

        {/* Right: Brake & Gas Pedals */}
        <div className="grid grid-cols-[1fr_1.35fr] gap-2">
          <button
            type="button"
            {...bindTouch('brake')}
            className="bg-[#2B1214] active:bg-[#FF2A2A] border border-[#FF2A2A]/50 text-sm font-black uppercase tracking-[0.14em]"
          >
            Brake
          </button>
          <button
            type="button"
            {...bindTouch('throttle')}
            className="bg-[#102618] active:bg-[#22C55E] active:text-[#0A160E] border border-[#22C55E]/60 text-lg font-black uppercase tracking-[0.16em]"
          >
            Gas
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-1.5 text-[11px] font-mono text-[#FBBF24] text-center">{errorMsg}</div>
      )}

      {showDebug && (
        <PhoneDebugPanel
          roleLabel="controller-only"
          connState={connState}
          initReceived={initReceived}
          slot={slot}
          roomCode={joinedRoom}
          lastError={lastError}
          diag={diag}
          onClose={() => setShowDebug(false)}
        />
      )}
    </div>
  );
}
