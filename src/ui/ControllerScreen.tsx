import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Flame, Hand, Smartphone, WifiOff } from 'lucide-react';
import {
  clampNum,
  getOrCreatePlayerId,
  normalizeRoomCode,
  type ConnectionState,
  type ControllerStatusPayload,
} from '../game/party/protocol';
import { ControllerTransport } from '../game/party/Transport';
import { MobileRaceView } from './MobileRaceView';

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

  const inputRef = useRef({
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
    boost: false,
  });

  const transportRef = useRef<ControllerTransport | null>(null);
  const playerIdRef = useRef<string>(getOrCreatePlayerId());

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
      onAccepted: (room, assignedSlot) => {
        setJoinedRoom(room);
        setSlot(assignedSlot);
        setErrorMsg(null);
        setHostOfflineMsg(null);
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
      onStatus: (s) => setStatus(s),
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
      e.currentTarget.setPointerCapture(e.pointerId);
      inputRef.current[key] = true;
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      inputRef.current[key] = false;
    },
    onPointerCancel: () => {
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

  return (
    <div className="fixed inset-0 bg-[#0E1116] text-white flex flex-col justify-between p-3 select-none touch-none overflow-hidden">
      {/* Top Status Bar */}
      <header className="flex items-center justify-between gap-2 bg-[#141923] border border-white/10 px-3 py-2">
        <div className="flex items-center gap-2.5 text-xs font-mono font-bold">
          <span className="text-[#00E5FF]">P{slot + 1}</span>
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
    </div>
  );
}
