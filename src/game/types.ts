import type { TyreCompound } from './config';

export type GamePhase =
  | 'loading'
  | 'title'
  | 'countdown'
  | 'racing'
  | 'paused'
  | 'finished';

export type SurfaceType = 'asphalt' | 'kerb' | 'runoff' | 'grass' | 'gravel';

export type GraphicsQuality = 'high' | 'low';

export type CameraMode = 'chase' | 'cockpit';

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
  gapSeconds: number;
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
  boostEnergy: number;
  isBoosting: boolean;
  isHandbraking: boolean;
  isDrsActive: boolean;
  surface: SurfaceType;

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

  /** Status warnings / banners */
  wrongWay: boolean;
  offTrack: boolean;
  bannerText: string | null;
  bannerTone: 'cyan' | 'purple' | 'red' | 'amber' | null;

  /** Settings & UI sync */
  cameraMode: CameraMode;
  graphicsQuality: GraphicsQuality;
  muted: boolean;
  minimapCars: MinimapCar[];
  results: StandingEntry[];
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
}

export interface EdgeInputs {
  pause: boolean;
  reset: boolean;
  camera: boolean;
  mute: boolean;
  start: boolean;
}
