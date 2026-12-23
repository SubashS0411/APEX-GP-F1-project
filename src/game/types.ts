import type { AmbientSettings } from './ambient/types';
import type { BroadcastBanner, OvertakeReplayFrame, RadioMessage } from './broadcast/BroadcastManager';
import type { TyreCompound } from './config';
import type { PitSequenceSnapshot } from './race/PitStopSystem';
import type { WeatherMode, WeatherPhase } from './effects/WeatherSystem';
import type { ArcadeRulesConfig, GameModeId, RaceEventsConfig } from './modes/types';
import type { CircuitId } from './track/circuits';

export type GamePhase =
  | 'loading'
  | 'title'
  | 'countdown'
  | 'racing'
  | 'paused'
  | 'finished';

export type SurfaceType = 'asphalt' | 'kerb' | 'runoff' | 'grass' | 'gravel';

export type GraphicsQuality = 'phone' | 'low' | 'medium' | 'high' | 'ultra';

export type TimeOfDay = 'midday' | 'golden' | 'sunset' | 'night';

export type DifficultyLevel = 'rookie' | 'pro' | 'legend';

export type GridPreference = 'front' | 'middle' | 'back';

export type CameraMode = 'chase' | 'cockpit';

export type AIState =
  | 'FOLLOW'
  | 'PREPARE_OVERTAKE'
  | 'OVERTAKING'
  | 'DEFENDING'
  | 'RECOVER';

export interface RaceToast {
  id: number;
  text: string;
  subtext?: string;
  tone: 'cyan' | 'purple' | 'amber' | 'red' | 'green';
}

export interface CollisionEvent {
  aId: string;
  bId: string;
  time: number;
  severity: number;
  closingSpeed: number;
  aggressorId: string | null;
}

export interface TelemetrySample {
  t: number;
  speed: number;
  throttle: number;
  brake: number;
}

export interface PerfStats {
  fps: number;
  frameMs?: number;
  drawCalls: number;
  triangles: number;
  ambientActors?: number;
  gpuName?: string;
  gpuTier?: 'dedicated' | 'integrated' | 'software' | 'unknown';
  showOverlay: boolean;
  suggestLowerQuality: boolean;
}

export interface InputMonitorRow {
  slot: number;
  playerId: string | null;
  name: string | null;
  carId: string;
  carCode: string;
  connectionState: 'empty' | 'connected' | 'disconnected';
  humanControlled: boolean;
  latencyMs: number | null;
  lastSeq: number;
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  boost: boolean;
}

export interface TrackSample {
  t: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  /** Right-hand perpendicular vector on the XZ plane. */
  rx: number;
  rz: number;
  /** Signed curvature: positive = turning right, negative = turning left. */
  curvature: number;
  absCurvature: number;
  distance: number;
  hasKerbLeft: boolean;
  hasKerbRight: boolean;
  hasGravelLeft: boolean;
  hasGravelRight: boolean;
  isBrakingZone: boolean;
}

export interface TrackInfo {
  t: number;
  index: number;
  /** Signed lateral offset from centerline (meters; positive = right). */
  lateralOffset: number;
  surface: SurfaceType;
  /** Tangent on XZ plane (normalized). */
  tx: number;
  tz: number;
  /** Right vector on XZ plane (normalized). */
  rx: number;
  rz: number;
  /** Track world point at nearest spline parameter. */
  px: number;
  py: number;
  pz: number;
  curvature: number;
}

export interface MinimapCar {
  id: string;
  x: number;
  z: number;
  heading: number;
  color: string;
  isPlayer: boolean;
}

export interface StandingEntry {
  id: string;
  position: number;
  code: string;
  name: string;
  number: number;
  team: string;
  primaryColor: string;
  compound: TyreCompound;
  isPlayer: boolean;
  lap: number;
  lapsDown: number;
  gapSeconds: number;
  intervalSeconds: number;
  positionDelta: number;
  penaltySeconds: number;
  trackWarnings: number;
  overtakes: number;
  collisions: number;
  tyreHealth: number;
  pitStops: number;
  isInPit: boolean;
  totalTime: number;
  lastLapTime: number | null;
  bestLapTime: number | null;
  lapTimes: number[];
  hasFastestLap: boolean;
  finished: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  loadingProgress: number;
  loadingStage: string;

  /** Player telemetry */
  speedKmh: number;
  gear: number;
  rpm: number;
  maxRpm: number;
  rpmRatio: number;
  throttlePct: number;
  brakePct: number;
  boostEnergy: number;
  isBoosting: boolean;
  isHandbraking: boolean;
  isDrsActive: boolean;
  drsAvailable: boolean;
  slipstreamActive: boolean;
  surface: SurfaceType;
  telemetry: TelemetrySample[];

  /** Race timing & position */
  countdownLights: number;
  showGo: boolean;
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  totalTime: number;
  currentLapTime: number;
  lastLapTime: number | null;
  bestLapTime: number | null;
  lapDelta: number | null;
  sectorStates: ('none' | 'green' | 'purple' | 'yellow')[];
  activeSector: number;
  standings: StandingEntry[];
  trackWarnings: number;
  penaltySeconds: number;
  toasts: RaceToast[];

  /** Status warnings / banners */
  wrongWay: boolean;
  offTrack: boolean;
  bannerText: string | null;
  bannerTone: 'cyan' | 'purple' | 'red' | 'amber' | null;

  /** Settings & UI sync */
  cameraMode: CameraMode;
  graphicsQuality: GraphicsQuality;
  timeOfDay: TimeOfDay;
  difficulty: DifficultyLevel;
  gridPreference: GridPreference;
  aiDebugEnabled: boolean;
  muted: boolean;

  /** Stage 4 Strategy & Dynamic Weather */
  weatherMode: WeatherMode;
  weatherPhase: WeatherPhase;
  rainIntensity: number;
  trackWetness: number;
  tyreCompound: TyreCompound;
  tyreWear: number;
  fuel: number;
  pitRequested: boolean;
  targetCompound: TyreCompound;
  pitTimer: number;
  pitSequence?: PitSequenceSnapshot | null;
  inPitWindow: boolean;
  startingCompound: TyreCompound;

  minimapCars: MinimapCar[];
  results: StandingEntry[];
  loggedCollisionCount: number;
  perf: PerfStats;
  inputMonitorVisible: boolean;
  inputMonitorRows: InputMonitorRow[];

  /** Living world, broadcast, modes & settings */
  circuitId: CircuitId;
  gameMode: GameModeId;
  arcadeRules: ArcadeRulesConfig;
  raceEvents: RaceEventsConfig;
  ambientSettings: AmbientSettings;
  ambientVolume: number;
  paMuted: boolean;
  broadcastBanner: BroadcastBanner | null;
  broadcastRadio: RadioMessage | null;
  overtakeReplayFrames: OvertakeReplayFrame[];
  gapAheadSec: number | null;
  gapBehindSec: number | null;
  inBattle: boolean;
  driftScore: number;
  driftCombo: number;
  driftAngleDeg: number;
  slipstreamMeter: number;
  eliminatedIds: string[];
  yellowFlagActive: boolean;
  safetyCarActive: boolean;
  ghostDeltaSeconds: number | null;
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
  /** Optional continuous analog inputs used by AI controller (player keyboard stays boolean). */
  throttleValue?: number;
  brakeValue?: number;
  steerValue?: number;
}

export interface EdgeInputs {
  pause: boolean;
  reset: boolean;
  camera: boolean;
  mute: boolean;
  start: boolean;
  togglePerf: boolean;
  toggleAiDebug: boolean;
  toggleInputMonitor: boolean;
  boxPit: boolean;
  cycleTyre: boolean;
}
