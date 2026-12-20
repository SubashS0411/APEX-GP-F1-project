import { useEffect, useRef, useState } from 'react';
import { CONFIG, type TyreCompound } from '../game/config';
import type { WeatherMode } from '../game/effects/WeatherSystem';
import { GameEngine } from '../game/GameEngine';
import type { ConnectionState, PartyControllerMember } from '../game/party/protocol';
import { HostTransport } from '../game/party/Transport';
import type { DifficultyLevel, GraphicsQuality, GridPreference, HudSnapshot, TimeOfDay } from '../game/types';
import { ControllerScreen } from './ControllerScreen';
import { FinishScreen } from './FinishScreen';
import { HUD } from './HUD';
import { IntroScreen } from './IntroScreen';
import { LoadingScreen } from './LoadingScreen';
import { PartyLobbyModal } from './PartyLobbyModal';
import { PauseMenu } from './PauseMenu';
import './styles.css';

const INITIAL_HUD: HudSnapshot = {
  phase: 'loading',
  loadingProgress: 0,
  loadingStage: 'Initializing',
  speedKmh: 0,
  gear: 1,
  rpm: CONFIG.vehicle.minRpm,
  maxRpm: CONFIG.vehicle.maxRpm,
  rpmRatio: 0,
  throttlePct: 0,
  brakePct: 0,
  boostEnergy: 1,
  isBoosting: false,
  isHandbraking: false,
  isDrsActive: false,
  drsAvailable: false,
  slipstreamActive: false,
  surface: 'asphalt',
  telemetry: [],
  countdownLights: 0,
  showGo: false,
  position: CONFIG.drivers.length,
  totalCars: CONFIG.drivers.length,
  lap: 1,
  totalLaps: CONFIG.race.totalLaps,
  totalTime: 0,
  currentLapTime: 0,
  lastLapTime: null,
  bestLapTime: null,
  lapDelta: null,
  sectorStates: ['none', 'none', 'none'],
  activeSector: 0,
  standings: [],
  trackWarnings: 0,
  penaltySeconds: 0,
  toasts: [],
  wrongWay: false,
  offTrack: false,
  bannerText: null,
  bannerTone: null,
  cameraMode: 'chase',
  graphicsQuality: 'high',
  timeOfDay: 'midday',
  difficulty: 'pro',
  gridPreference: 'back',
  aiDebugEnabled: false,
  muted: false,
  weatherMode: 'dynamic',
  weatherPhase: 'dry',
  rainIntensity: 0,
  trackWetness: 0,
  tyreCompound: 'S',
  tyreWear: 100,
  fuel: 100,
  pitRequested: false,
  targetCompound: 'S',
  pitTimer: 0,
  inPitWindow: false,
  startingCompound: 'S',
  minimapCars: [],
  results: [],
  loggedCollisionCount: 0,
  perf: {
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    showOverlay: false,
    suggestLowerQuality: false,
  },
};

function isControllerRole(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('role') === 'controller';
}

export function GameApp() {
  if (isControllerRole()) {
    return <ControllerScreen />;
  }
  return <HostGameApp />;
}

function HostGameApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const hudRef = useRef<HudSnapshot>(INITIAL_HUD);
  const hostTransportRef = useRef<HostTransport | null>(null);
  const lastToastIdRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [trackPoints, setTrackPoints] = useState<{ x: number; z: number }[]>([]);

  // Party Mode state
  const [showPartyLobby, setShowPartyLobby] = useState(false);
  const [partyState, setPartyState] = useState<ConnectionState>('connecting');
  const [partyLatency, setPartyLatency] = useState<number | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [partyMembers, setPartyMembers] = useState<PartyControllerMember[]>([]);
  const [relayUnavailable, setRelayUnavailable] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
      hudRef.current = snapshot;
      setHud(snapshot);
      if (snapshot.loadingProgress >= 1 && engine.getTrackPoints().length > 0) {
        setTrackPoints((prev) => (prev.length > 0 ? prev : engine.getTrackPoints()));
      }
      // Forward newly raised race toasts as one-shot controller events
      const latestToast = snapshot.toasts[snapshot.toasts.length - 1];
      if (latestToast && latestToast.id > lastToastIdRef.current) {
        lastToastIdRef.current = latestToast.id;
        const tr = hostTransportRef.current;
        if (tr) {
          for (const m of tr.getMembers()) {
            if (m.connected) {
              tr.sendEvent(m.playerId, 'toast', latestToast.text);
            }
          }
        }
      }
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
      hostTransportRef.current?.dispose();
      hostTransportRef.current = null;
    };
  }, []);

  // 10 Hz host status relay to connected phone controllers
  useEffect(() => {
    const id = setInterval(() => {
      const tr = hostTransportRef.current;
      if (!tr || tr.state !== 'connected') return;
      const members = tr.getMembers();
      if (members.length === 0) return;
      const snap = hudRef.current;
      const statusPayload = {
        speedKmh: Math.round(snap.speedKmh),
        gear: snap.gear,
        pos: snap.position,
        lap: snap.lap,
        totalLaps: snap.totalLaps,
        fuel: Math.round(snap.fuel),
        tyre: Math.round(snap.tyreWear),
        boost: Math.round(snap.boostEnergy * 100),
        phase: snap.phase,
      };
      for (const m of members) {
        if (m.connected) {
          tr.sendStatus(m.playerId, statusPayload);
        }
      }
    }, 100);
    return () => clearInterval(id);
  }, []);

  const ensureHostTransport = () => {
    if (hostTransportRef.current) return;
    setRelayUnavailable(false);
    fetch('/api/lan-info', { cache: 'no-store' })
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) {
          setRelayUnavailable(true);
        }
      })
      .catch(() => {
        setRelayUnavailable(true);
      });

    const tr = new HostTransport({
      onRoomCreated: (code) => {
        setRoomCode(code);
        setRelayUnavailable(false);
      },
      onControllersChange: (members) => {
        setPartyMembers(members);
        const p1 = members.find((m) => m.slot === 0 && m.connected);
        if (!p1) {
          engineRef.current?.setRemoteControllerInput(null);
        }
      },
      onInput: (_playerId, slot, pkt) => {
        if (slot !== 0) return;
        engineRef.current?.setRemoteControllerInput({
          left: pkt.steer > 0.15,
          right: pkt.steer < -0.15,
          throttle: pkt.throttle > 0.15,
          brake: pkt.brake > 0.15,
          handbrake: pkt.handbrake,
          boost: pkt.boost,
          steerValue: pkt.steer,
          throttleValue: pkt.throttle,
          brakeValue: pkt.brake,
        });
      },
    });
    tr.onStateChange((st) => setPartyState(st));
    tr.onLatency((ms) => setPartyLatency(ms));
    hostTransportRef.current = tr;
    tr.connect();
  };

  const handleOpenParty = () => {
    setShowPartyLobby(true);
    ensureHostTransport();
  };

  const handleKick = (playerId: string) => {
    hostTransportRef.current?.kickController(playerId);
  };

  const handleStart = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    setShowPartyLobby(false);
    engineRef.current?.startRace();
  };

  const handleRestart = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    engineRef.current?.restartRace();
  };

  const handlePause = () => engineRef.current?.togglePause();
  const handleMainMenu = () => engineRef.current?.goToMainMenu();
  const handleToggleCamera = () => engineRef.current?.toggleCamera();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleResetCar = () => engineRef.current?.resetPlayerToTrack();
  const handleChangeQuality = (q: GraphicsQuality) => engineRef.current?.setGraphicsQuality(q);
  const handleChangeTimeOfDay = (tod: TimeOfDay) => engineRef.current?.setTimeOfDay(tod);
  const handleChangeDifficulty = (d: DifficultyLevel) => engineRef.current?.setDifficulty(d);
  const handleChangeLaps = (laps: number) => engineRef.current?.setTotalLaps(laps);
  const handleChangeGrid = (pref: GridPreference) => engineRef.current?.setGridPreference(pref);
  const handleChangeWeather = (mode: WeatherMode) => engineRef.current?.setWeatherMode(mode);
  const handleChangeCompound = (compound: TyreCompound) => engineRef.current?.setStartingCompound(compound);
  const handleTogglePit = () => engineRef.current?.togglePitRequest();
  const handleCycleTyre = () => engineRef.current?.cycleTargetCompound();
  const handleDismissQualitySuggestion = () => engineRef.current?.dismissQualitySuggestion();

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0E1116]">
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 w-full h-full"
      />

      {hud.phase === 'loading' && (
        <LoadingScreen progress={hud.loadingProgress} stage={hud.loadingStage} />
      )}

      {hud.phase === 'title' && (
        <IntroScreen
          timeOfDay={hud.timeOfDay}
          graphicsQuality={hud.graphicsQuality}
          difficulty={hud.difficulty}
          totalLaps={hud.totalLaps}
          gridPreference={hud.gridPreference}
          weatherMode={hud.weatherMode}
          startingCompound={hud.startingCompound}
          onChangeTimeOfDay={handleChangeTimeOfDay}
          onChangeQuality={handleChangeQuality}
          onChangeDifficulty={handleChangeDifficulty}
          onChangeLaps={handleChangeLaps}
          onChangeGrid={handleChangeGrid}
          onChangeWeather={handleChangeWeather}
          onChangeCompound={handleChangeCompound}
          onStart={handleStart}
          onOpenParty={handleOpenParty}
        />
      )}

      {showPartyLobby && (
        <PartyLobbyModal
          connState={partyState}
          latencyMs={partyLatency}
          roomCode={roomCode}
          members={partyMembers}
          relayUnavailable={relayUnavailable}
          onKick={handleKick}
          onClose={() => setShowPartyLobby(false)}
          onStartRace={handleStart}
        />
      )}

      {(hud.phase === 'countdown' || hud.phase === 'racing' || hud.phase === 'paused') && (
        <HUD
          hud={hud}
          trackPoints={trackPoints}
          onPause={handlePause}
          onToggleCamera={handleToggleCamera}
          onToggleMute={handleToggleMute}
          onResetCar={handleResetCar}
          onChangeQuality={handleChangeQuality}
          onDismissQualitySuggestion={handleDismissQualitySuggestion}
          onTogglePit={handleTogglePit}
          onCycleTyre={handleCycleTyre}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseMenu
          graphicsQuality={hud.graphicsQuality}
          timeOfDay={hud.timeOfDay}
          muted={hud.muted}
          onResume={handlePause}
          onRestart={handleRestart}
          onMainMenu={handleMainMenu}
          onToggleMute={handleToggleMute}
          onChangeQuality={handleChangeQuality}
          onChangeTimeOfDay={handleChangeTimeOfDay}
        />
      )}

      {hud.phase === 'finished' && (
        <FinishScreen
          results={hud.results}
          loggedCollisionCount={hud.loggedCollisionCount}
          onRaceAgain={handleRestart}
          onMainMenu={handleMainMenu}
        />
      )}
    </div>
  );
}
export default GameApp;
