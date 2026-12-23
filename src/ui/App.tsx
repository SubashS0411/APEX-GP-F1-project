import { useEffect, useRef, useState } from 'react';
import { DEFAULT_AMBIENT_SETTINGS, type AmbientSettings } from '../game/ambient/types';
import { CONFIG, type TyreCompound } from '../game/config';
import type { WeatherMode } from '../game/effects/WeatherSystem';
import { GameEngine } from '../game/GameEngine';
import {
  createNewChampionship,
  loadChampionship,
  recordChampionshipRound,
  saveChampionship,
  type ChampionshipState,
} from '../game/modes/Championship';
import {
  evaluateDailyChallenge,
  getDailyChallenge,
  isDailyCompleted,
  markDailyCompleted,
} from '../game/modes/DailyChallenge';
import { saveDriftScore } from '../game/modes/ModeEngine';
import { computeTimeTrialMedal } from '../game/modes/TimeTrial';
import {
  DEFAULT_ARCADE_RULES,
  DEFAULT_RACE_EVENTS,
  type ArcadeRulesConfig,
  type GameModeId,
} from '../game/modes/types';
import type { ConnectionState, PartyControllerMember, PartyMode } from '../game/party/protocol';
import { HostTransport } from '../game/party/Transport';
import { getCarById } from '../game/progression/Cars';
import {
  awardRaceRewards,
  loadProfile,
  type PlayerProfile,
  type RaceRewardSummary,
} from '../game/progression/Profile';
import type { CircuitId } from '../game/track/circuits';
import type { DifficultyLevel, GraphicsQuality, GridPreference, HudSnapshot, TimeOfDay } from '../game/types';
import { CarSelectionModal } from './CarSelectionModal';
import { ChampionshipModal } from './Championship';
import { ControllerScreen } from './ControllerScreen';
import { FinishScreen } from './FinishScreen';
import { HUD } from './HUD';
import { InputMonitorOverlay } from './InputMonitorOverlay';
import { IntroScreen } from './IntroScreen';
import { LoadingScreen } from './LoadingScreen';
import { PartyLobbyModal } from './PartyLobbyModal';
import { PauseMenu } from './PauseMenu';
import { ProfileModal } from './ProfileModal';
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
    ambientActors: 0,
    showOverlay: false,
    suggestLowerQuality: false,
  },
  inputMonitorVisible: false,
  inputMonitorRows: [],
  circuitId: 'apex_gp',
  gameMode: 'quick_race',
  arcadeRules: DEFAULT_ARCADE_RULES,
  raceEvents: DEFAULT_RACE_EVENTS,
  ambientSettings: DEFAULT_AMBIENT_SETTINGS,
  ambientVolume: 0.45,
  paMuted: true,
  broadcastBanner: null,
  broadcastRadio: null,
  overtakeReplayFrames: [],
  gapAheadSec: null,
  gapBehindSec: null,
  inBattle: false,
  driftScore: 0,
  driftCombo: 1,
  driftAngleDeg: 0,
  slipstreamMeter: 0,
  eliminatedIds: [],
  yellowFlagActive: false,
  safetyCarActive: false,
  ghostDeltaSeconds: null,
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
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [championship, setChampionship] = useState<ChampionshipState>(
    () => loadChampionship() ?? createNewChampionship(1)
  );
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showChampModal, setShowChampModal] = useState(false);
  const [showCarSelectModal, setShowCarSelectModal] = useState(false);
  const [lastRewards, setLastRewards] = useState<RaceRewardSummary | null>(null);
  const finishProcessedRef = useRef(false);
  const dailySpec = getDailyChallenge();
  const equippedCar = getCarById(profile.equippedCarId);

  // Party Mode state
  const [showPartyLobby, setShowPartyLobby] = useState(false);
  const [partyMode, setPartyMode] = useState<PartyMode>('phone_screens');
  const partyModeRef = useRef<PartyMode>('phone_screens');
  const [partyState, setPartyState] = useState<ConnectionState>('connecting');
  const [partyLatency, setPartyLatency] = useState<number | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  const [partyMembers, setPartyMembers] = useState<PartyControllerMember[]>([]);
  const [relayUnavailable, setRelayUnavailable] = useState(false);
  const initAckedRef = useRef<Set<string>>(new Set());
  const initTimersRef = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  const snapshotSeqRef = useRef<number>(0);
  const firstSnapSentRef = useRef<Set<string>>(new Set());
  const snapCountByPlayerRef = useRef<Map<string, number>>(new Map());
  const snapRateWindowStartRef = useRef<number>(Date.now());

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
      hudRef.current = snapshot;
      setHud(snapshot);
      if (snapshot.loadingProgress >= 1 && engine.getTrackPoints().length > 0) {
        setTrackPoints((prev) => (prev.length > 0 ? prev : engine.getTrackPoints()));
      }
      if (snapshot.phase === 'finished' && !finishProcessedRef.current && snapshot.results.length > 0) {
        finishProcessedRef.current = true;
        const playerRes = snapshot.results.find((r) => r.isPlayer);
        if (playerRes) {
          let champWon = false;
          if (snapshot.gameMode === 'championship') {
            setChampionship((prev) => {
              const next = recordChampionshipRound(prev, snapshot.results, engine.getHumanDriverIds());
              if (next.completed && next.driverStandings[0]?.isHuman) champWon = true;
              return next;
            });
          }
          if (snapshot.gameMode === 'drift_challenge') {
            saveDriftScore(snapshot.circuitId, snapshot.driftScore, engine.getModeEngine().maxDriftCombo);
          }
          const dailyDone =
            snapshot.gameMode === 'daily_challenge' &&
            evaluateDailyChallenge(dailySpec, {
              overtakes: playerRes.overtakes,
              collisions: playerRes.collisions,
              bestLap: playerRes.bestLapTime,
              finished: true,
            });
          if (dailyDone && !isDailyCompleted(dailySpec.dateKey)) {
            markDailyCompleted(dailySpec.dateKey);
          }
          const medal = computeTimeTrialMedal(snapshot.circuitId, playerRes.bestLapTime);
          setProfile((prev) => {
            const copy: PlayerProfile = {
              ...prev,
              upgrades: { ...prev.upgrades },
              unlockedLiveries: [...prev.unlockedLiveries],
              unlockedHelmets: [...prev.unlockedHelmets],
              unlockedNumberStyles: [...prev.unlockedNumberStyles],
              unlockedAchievements: [...prev.unlockedAchievements],
              stats: { ...prev.stats, bestLapByCircuit: { ...prev.stats.bestLapByCircuit } },
            };
            const reward = awardRaceRewards(copy, {
              position: playerRes.position,
              overtakes: playerRes.overtakes,
              collisions: playerRes.collisions,
              fastestLap: playerRes.hasFastestLap,
              driftScore: snapshot.driftScore,
              mode: snapshot.gameMode,
              dailyCompleted: dailyDone,
              championshipWon: champWon,
              circuitId: snapshot.circuitId,
              medal,
              bestLapTime: playerRes.bestLapTime,
            });
            setLastRewards(reward);
            engine.setProfile(copy);
            return copy;
          });
        }
      } else if (snapshot.phase === 'countdown' || snapshot.phase === 'racing') {
        finishProcessedRef.current = false;
      }
      // Forward newly raised player-0 race toasts strictly to slot 0's connected controller.
      // RaceManager.emitToast unshifts new entries to index 0.
      const latestToast = snapshot.toasts[0];
      if (latestToast && latestToast.id > lastToastIdRef.current) {
        lastToastIdRef.current = latestToast.id;
        const tr = hostTransportRef.current;
        if (tr) {
          const p1 = tr.getMembers().find((m) => m.slot === 0 && m.connected);
          if (p1) {
            tr.sendEvent(p1.playerId, 'toast', latestToast.text);
          }
        }
      }
    });
    engineRef.current = engine;

    return () => {
      initTimersRef.current.forEach((timer) => clearInterval(timer));
      initTimersRef.current.clear();
      engine.dispose();
      engineRef.current = null;
      hostTransportRef.current?.dispose();
      hostTransportRef.current = null;
    };
  }, []);

  // 10 Hz host status relay: send each controller strictly its own bound car telemetry
  useEffect(() => {
    const id = setInterval(() => {
      const tr = hostTransportRef.current;
      const engine = engineRef.current;
      if (!tr || !engine || tr.state !== 'connected') return;
      const members = tr.getMembers();
      if (members.length === 0) return;
      for (const m of members) {
        if (!m.connected) continue;
        const carStatus = engine.getCarStatusForPlayer(m.playerId);
        if (carStatus) {
          tr.sendStatus(m.playerId, carStatus);
        }
      }
    }, 100);
    return () => clearInterval(id);
  }, []);

  // 25 Hz full-world 3D snapshot stream for Phone Screens mode (+ host-side rate logging)
  useEffect(() => {
    const id = setInterval(() => {
      const tr = hostTransportRef.current;
      const engine = engineRef.current;
      if (!tr || !engine || tr.state !== 'connected' || partyModeRef.current !== 'phone_screens') return;
      const connectedMembers = tr.getMembers().filter((m) => m.connected);
      if (connectedMembers.length === 0) return;

      snapshotSeqRef.current += 1;
      const seq = snapshotSeqRef.current;
      const snap = engine.getSnapshotPayload(seq);
      tr.sendSnapshot(snap);

      for (const m of connectedMembers) {
        if (!firstSnapSentRef.current.has(m.playerId)) {
          firstSnapSentRef.current.add(m.playerId);
          console.info(
            `[party-host] first snapshot sent -> playerId=${m.playerId} name="${m.name}" slot=${m.slot} seq=${seq} cars=${snap.cars.length}`
          );
        }
        snapCountByPlayerRef.current.set(
          m.playerId,
          (snapCountByPlayerRef.current.get(m.playerId) ?? 0) + 1
        );
      }

      const now = Date.now();
      const elapsedSec = (now - snapRateWindowStartRef.current) / 1000;
      if (elapsedSec >= 5.0) {
        for (const m of connectedMembers) {
          const count = snapCountByPlayerRef.current.get(m.playerId) ?? 0;
          const rate = (count / elapsedSec).toFixed(1);
          console.info(
            `[party-host] snapshot rate -> playerId=${m.playerId} slot=${m.slot} rate=${rate}/s`
          );
        }
        snapCountByPlayerRef.current.clear();
        snapRateWindowStartRef.current = now;
      }
    }, 40);
    return () => clearInterval(id);
  }, []);

  const stopInitRetry = (playerId: string) => {
    const timer = initTimersRef.current.get(playerId);
    if (timer) {
      clearInterval(timer);
      initTimersRef.current.delete(playerId);
    }
  };

  const sendInitToPhone = (playerId: string, attempt = 1) => {
    const tr = hostTransportRef.current;
    const engine = engineRef.current;
    const code = roomCodeRef.current;
    if (!tr || !engine || !code) return;
    const init = engine.getInitPayloadForPlayer(code, playerId, partyModeRef.current);
    if (!init) return;
    console.info(
      `[party-host] init sent -> playerId=${playerId} slot=${init.slot} carId=${init.carId} mode=${init.mode} attempt=#${attempt}`
    );
    tr.sendInit(playerId, init);
    // Also send an immediate full snapshot so the phone never waits for the next interval tick
    if (partyModeRef.current === 'phone_screens') {
      snapshotSeqRef.current += 1;
      const snap = engine.getSnapshotPayload(snapshotSeqRef.current);
      tr.sendSnapshot(snap, playerId);
      if (!firstSnapSentRef.current.has(playerId)) {
        firstSnapSentRef.current.add(playerId);
        console.info(
          `[party-host] first snapshot sent -> playerId=${playerId} slot=${init.slot} seq=${snap.seq} cars=${snap.cars.length}`
        );
      }
    }
  };

  const startInitHandshake = (playerId: string) => {
    initAckedRef.current.delete(playerId);
    stopInitRetry(playerId);
    let attempt = 1;
    sendInitToPhone(playerId, attempt);
    const timer = setInterval(() => {
      if (initAckedRef.current.has(playerId) || attempt >= 10) {
        stopInitRetry(playerId);
        return;
      }
      const tr = hostTransportRef.current;
      const member = tr?.getMembers().find((m) => m.playerId === playerId && m.connected);
      if (!member) {
        stopInitRetry(playerId);
        return;
      }
      attempt += 1;
      sendInitToPhone(playerId, attempt);
    }, 1000);
    initTimersRef.current.set(playerId, timer);
  };

  const handleChangePartyMode = (mode: PartyMode) => {
    partyModeRef.current = mode;
    setPartyMode(mode);
    const tr = hostTransportRef.current;
    if (tr) {
      tr.setPartyMode(mode);
      if (mode === 'phone_screens') {
        for (const m of tr.getMembers()) {
          if (m.connected) startInitHandshake(m.playerId);
        }
      }
    }
  };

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
        roomCodeRef.current = code;
        setRoomCode(code);
        setRelayUnavailable(false);
      },
      onControllersChange: (members) => {
        setPartyMembers(members);
        engineRef.current?.syncRemoteControllers(members);
        const activeIds = new Set(members.filter((m) => m.connected).map((m) => m.playerId));
        for (const pid of Array.from(initTimersRef.current.keys())) {
          if (!activeIds.has(pid)) stopInitRetry(pid);
        }
        for (const pid of Array.from(firstSnapSentRef.current.values())) {
          if (!activeIds.has(pid)) firstSnapSentRef.current.delete(pid);
        }
      },
      onClientReady: (playerId, slot, safe) => {
        console.info(`[party-host] clientReady received -> playerId=${playerId} slot=${slot} safe=${safe}`);
        startInitHandshake(playerId);
      },
      onInitAck: (playerId, slot) => {
        console.info(`[party-host] initAck received -> playerId=${playerId} slot=${slot}`);
        initAckedRef.current.add(playerId);
        stopInitRetry(playerId);
      },
      onInput: (playerId, _slot, pkt) => {
        engineRef.current?.applyRemoteControllerInput(playerId, pkt);
      },
    });
    tr.setPartyMode(partyModeRef.current);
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
  const handleChangeCircuit = (id: CircuitId) => {
    engineRef.current?.setCircuit(id);
    if (engineRef.current) setTrackPoints(engineRef.current.getTrackPoints());
  };
  const handleChangeGameMode = (mode: GameModeId) => {
    engineRef.current?.setGameMode(mode);
    if (mode === 'daily_challenge') {
      handleChangeCircuit(dailySpec.circuitId);
    } else if (mode === 'championship' && !championship.completed) {
      handleChangeCircuit(championship.rounds[championship.currentRound] ?? 'apex_gp');
    }
  };
  const handleChangeArcadeRules = (rules: ArcadeRulesConfig) => engineRef.current?.setArcadeRules(rules);
  const handleChangeAmbientSettings = (s: AmbientSettings) => engineRef.current?.setAmbientSettings(s);
  const handleChangeAmbientVolume = (v: number) => engineRef.current?.setAmbientVolume(v);
  const handleTogglePaMute = () => engineRef.current?.setPaMuted(!hudRef.current.paMuted);
  const handleStartChampRound = () => {
    const cid = championship.rounds[championship.currentRound] ?? 'apex_gp';
    handleChangeGameMode('championship');
    handleChangeCircuit(cid);
    setShowChampModal(false);
    handleStart();
  };
  const handleNewSeason = () => {
    const next = createNewChampionship(championship.seasonNumber + 1);
    saveChampionship(next);
    setChampionship(next);
  };
  const handleUpdateProfile = (next: PlayerProfile) => {
    setProfile(next);
    engineRef.current?.setProfile(next);
  };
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

      {/* Always-visible top FPS meter + GPU badge (click to toggle F3 details) */}
      {hud.phase !== 'loading' && (
        <button
          type="button"
          tabIndex={-1}
          data-testid="top-fps-meter"
          onClick={(e) => {
            e.currentTarget.blur();
            engineRef.current?.togglePerfOverlay();
          }}
          title={hud.perf.gpuName ? `${hud.perf.gpuName} (click or F3 for details)` : 'Click or press F3 for details'}
          className="fixed top-2 left-1/2 -translate-x-1/2 z-30 gp-panel px-2.5 py-0.5 flex items-center gap-2 text-[10px] font-mono pointer-events-auto cursor-pointer border border-white/15 hover:border-[#00E5FF]/60"
        >
          <span
            className="font-black"
            style={{
              color:
                hud.perf.fps >= 50
                  ? '#22C55E'
                  : hud.perf.fps >= 35
                    ? '#F59E0B'
                    : '#FF2A2A',
            }}
          >
            {hud.perf.fps} FPS
          </span>
          <span className="text-slate-400">
            {(hud.perf.frameMs ?? 16.7).toFixed(1)}ms
          </span>
          {hud.perf.gpuTier && (
            <span
              className="px-1 py-0 text-[9px] font-bold uppercase"
              style={{
                backgroundColor:
                  hud.perf.gpuTier === 'dedicated'
                    ? 'rgba(34,197,94,0.2)'
                    : hud.perf.gpuTier === 'software'
                      ? 'rgba(255,42,42,0.25)'
                      : 'rgba(245,158,11,0.2)',
                color:
                  hud.perf.gpuTier === 'dedicated'
                    ? '#4ADE80'
                    : hud.perf.gpuTier === 'software'
                      ? '#FF6B6B'
                      : '#FBBF24',
              }}
            >
              {hud.perf.gpuTier === 'dedicated' ? 'dGPU' : hud.perf.gpuTier === 'software' ? 'SW' : 'iGPU'}
            </span>
          )}
        </button>
      )}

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
          circuitId={hud.circuitId}
          gameMode={hud.gameMode}
          arcadeRules={hud.arcadeRules}
          dailyTitle={dailySpec.title}
          playerLevel={profile.level}
          playerCredits={profile.credits}
          equippedCarColor={equippedCar.primaryColor}
          equippedCarName={equippedCar.name}
          onChangeTimeOfDay={handleChangeTimeOfDay}
          onChangeQuality={handleChangeQuality}
          onChangeDifficulty={handleChangeDifficulty}
          onChangeLaps={handleChangeLaps}
          onChangeGrid={handleChangeGrid}
          onChangeWeather={handleChangeWeather}
          onChangeCompound={handleChangeCompound}
          onChangeCircuit={handleChangeCircuit}
          onChangeGameMode={handleChangeGameMode}
          onChangeArcadeRules={handleChangeArcadeRules}
          onOpenCarSelect={() => setShowCarSelectModal(true)}
          onOpenChampionship={() => setShowChampModal(true)}
          onOpenProfile={() => setShowProfileModal(true)}
          onStart={handleStart}
          onOpenParty={handleOpenParty}
        />
      )}

      {showCarSelectModal && (
        <CarSelectionModal
          profile={profile}
          onUpdateProfile={handleUpdateProfile}
          onClose={() => setShowCarSelectModal(false)}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          profile={profile}
          onUpdateProfile={handleUpdateProfile}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showChampModal && (
        <ChampionshipModal
          state={championship}
          onStartRound={handleStartChampRound}
          onNewSeason={handleNewSeason}
          onClose={() => setShowChampModal(false)}
        />
      )}

      {showPartyLobby && (
        <PartyLobbyModal
          connState={partyState}
          latencyMs={partyLatency}
          roomCode={roomCode}
          members={partyMembers}
          partyMode={partyMode}
          relayUnavailable={relayUnavailable}
          equippedCarColor={equippedCar.primaryColor}
          onOpenCarSelect={() => setShowCarSelectModal(true)}
          onChangeMode={handleChangePartyMode}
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
          ambientVolume={hud.ambientVolume}
          paMuted={hud.paMuted}
          ambientSettings={hud.ambientSettings}
          onResume={handlePause}
          onRestart={handleRestart}
          onMainMenu={handleMainMenu}
          onToggleMute={handleToggleMute}
          onChangeQuality={handleChangeQuality}
          onChangeTimeOfDay={handleChangeTimeOfDay}
          onChangeAmbientVolume={handleChangeAmbientVolume}
          onTogglePaMute={handleTogglePaMute}
          onChangeAmbientSettings={handleChangeAmbientSettings}
        />
      )}

      {hud.phase === 'finished' && (
        <FinishScreen
          results={hud.results}
          loggedCollisionCount={hud.loggedCollisionCount}
          rewards={lastRewards}
          championshipActionLabel={
            hud.gameMode === 'championship'
              ? championship.completed
                ? 'Season Trophy'
                : 'Next Round'
              : null
          }
          onChampionshipAction={() => setShowChampModal(true)}
          onRaceAgain={handleRestart}
          onMainMenu={handleMainMenu}
        />
      )}

      {hud.inputMonitorVisible && (
        <InputMonitorOverlay
          rows={hud.inputMonitorRows}
          onClose={() => engineRef.current?.toggleInputMonitor()}
        />
      )}
    </div>
  );
}
export default GameApp;
