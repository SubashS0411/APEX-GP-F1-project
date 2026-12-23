import * as THREE from 'three';
import { AmbientDirector } from './ambient/AmbientDirector';
import { DEFAULT_AMBIENT_SETTINGS, type AmbientCarRef, type AmbientSettings } from './ambient/types';
import { AmbientAudioEngine } from './audio/AmbientAudio';
import { BroadcastManager } from './broadcast/BroadcastManager';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AIDebugOverlay } from './ai/AIDebugOverlay';
import { AIDriver } from './ai/AIDriver';
import { AI_CONFIG } from './ai/aiConfig';
import { evaluateSlipstreamAndDrs } from './ai/OvertakeLogic';
import { ChaseCamera } from './camera/ChaseCamera';
import { CONFIG, type TyreCompound } from './config';
import { AudioEngine } from './effects/Audio';
import { ParticleSystem } from './effects/Particles';
import { PostProcessor } from './effects/PostProcessing';
import { RainOverlay } from './effects/RainOverlay';
import { WeatherSystem, type WeatherMode } from './effects/WeatherSystem';
import { InputManager } from './input/InputManager';
import { RemoteInputSource } from './input/RemoteInputSource';
import { ModeEngine } from './modes/ModeEngine';
import { TimeTrialGhost } from './modes/TimeTrial';
import {
  DEFAULT_ARCADE_RULES,
  DEFAULT_RACE_EVENTS,
  type ArcadeRulesConfig,
  type GameModeId,
  type RaceEventsConfig,
} from './modes/types';
import { getCarById, getCarStatMultipliers } from './progression/Cars';
import {
  getUpgradeMultipliers,
  loadProfile,
  type PlayerProfile,
} from './progression/Profile';
import type {
  ControllerInputPacket,
  ControllerStatusPayload,
  PartyControllerMember,
  PartyInitPayload,
  PartyMode,
  PartySnapshotPayload,
  SnapshotCarTuple,
} from './party/protocol';
import { isInPitWindow, RealF1PitController, updateCarPitStop } from './race/PitStopSystem';
import { RaceManager } from './race/RaceManager';
import { CheckpointSystem } from './track/Checkpoints';
import { DEFAULT_CIRCUIT_ID, type CircuitId } from './track/circuits';
import { buildScenery, type SceneryBuildResult } from './track/Scenery';
import { TrackGenerator } from './track/TrackGenerator';
import { buildTrackMesh, type StartLightRefs, type TrackBuildResult } from './track/TrackMesh';
import type {
  DifficultyLevel,
  GamePhase,
  GraphicsQuality,
  GridPreference,
  HudSnapshot,
  InputMonitorRow,
  PerfStats,
  StandingEntry,
  TelemetrySample,
  TimeOfDay,
} from './types';
import { CarModelFactory } from './vehicle/CarModel';
import { CollisionSystem } from './vehicle/CollisionSystem';
import { getFuelPaceFactor, stepFuelLoad } from './vehicle/FuelModel';
import {
  COMPOUND_SPECS,
  getNextCompound,
  getTyreGripMultiplier,
  getTyrePaceMultiplier,
  stepTyreWear,
} from './vehicle/TyreModel';
import { Vehicle } from './vehicle/Vehicle';
import { stepVehiclePhysics } from './vehicle/VehiclePhysics';

const STORAGE_QUALITY_KEY = 'apex_gp_quality';
const STORAGE_TOD_KEY = 'apex_gp_tod';
const STORAGE_DIFFICULTY_KEY = 'apex_gp_difficulty';
const STORAGE_LAPS_KEY = 'apex_gp_laps';
const STORAGE_GRID_KEY = 'apex_gp_grid';
const STORAGE_WEATHER_KEY = 'apex_gp_weather';
const STORAGE_COMPOUND_KEY = 'apex_gp_compound';
const MAX_TELEMETRY_SAMPLES = 60;

function classifyGpu(rendererName: string): 'dedicated' | 'integrated' | 'software' | 'unknown' {
  if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName)) return 'software';
  if (/NVIDIA|GeForce|RTX|GTX|Quadro|Radeon RX|Radeon Pro|RX \d|Intel.*Arc|Discrete/i.test(rendererName)) {
    return 'dedicated';
  }
  if (/Intel|UHD|Iris|HD Graphics|Vega|Apple M\d|Radeon\(TM\) Graphics|Adreno|Mali/i.test(rendererName)) {
    return 'integrated';
  }
  return rendererName ? 'unknown' : 'unknown';
}

function detectGpuInfo(gl: WebGLRenderingContext | WebGL2RenderingContext | null): {
  name: string;
  tier: 'dedicated' | 'integrated' | 'software' | 'unknown';
} {
  if (!gl) return { name: 'Unavailable', tier: 'software' };
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const raw = String(gl.getParameter(param) || 'WebGL GPU');
    // Shorten noisy ANGLE wrapper strings like "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11...)"
    const clean = raw
      .replace(/^ANGLE\s*\([^,]+,\s*/i, '')
      .replace(/\s*Direct3D.*$/i, '')
      .replace(/\s*\(0x[0-9a-f]+\).*$/i, '')
      .trim()
      .slice(0, 44);
    return { name: clean || raw.slice(0, 44), tier: classifyGpu(raw) };
  } catch {
    return { name: 'WebGL GPU', tier: 'unknown' };
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
    if (!gl) return true;
    const info = detectGpuInfo(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return info.tier === 'software';
  } catch {
    return true;
  }
}

function readStoredQuality(): GraphicsQuality {
  try {
    const v = localStorage.getItem(STORAGE_QUALITY_KEY);
    if (v === 'low' || v === 'medium' || v === 'high' || v === 'ultra') return v;
  } catch {
    // ignore storage errors
  }
  return 'high';
}

function readStoredTimeOfDay(): TimeOfDay {
  try {
    const v = localStorage.getItem(STORAGE_TOD_KEY);
    if (v === 'midday' || v === 'golden' || v === 'sunset' || v === 'night') return v;
  } catch {
    // ignore storage errors
  }
  return 'midday';
}

function readStoredDifficulty(): DifficultyLevel {
  try {
    const v = localStorage.getItem(STORAGE_DIFFICULTY_KEY);
    if (v === 'rookie' || v === 'pro' || v === 'legend') return v;
  } catch {
    // ignore storage errors
  }
  return 'pro';
}

function readStoredLaps(): number {
  try {
    const raw = localStorage.getItem(STORAGE_LAPS_KEY);
    const n = raw ? Number(raw) : NaN;
    if (AI_CONFIG.lapOptions.includes(n)) return n;
  } catch {
    // ignore storage errors
  }
  return CONFIG.race.totalLaps;
}

function readStoredGridPreference(): GridPreference {
  try {
    const v = localStorage.getItem(STORAGE_GRID_KEY);
    if (v === 'front' || v === 'middle' || v === 'back') return v;
  } catch {
    // ignore storage errors
  }
  return 'back';
}

function readStoredWeatherMode(): WeatherMode {
  try {
    const v = localStorage.getItem(STORAGE_WEATHER_KEY);
    if (v === 'clear' || v === 'dynamic' || v === 'rain') return v;
  } catch {
    // ignore storage errors
  }
  return 'dynamic';
}

function readStoredCompound(): TyreCompound {
  try {
    const v = localStorage.getItem(STORAGE_COMPOUND_KEY);
    if (v === 'S' || v === 'M' || v === 'H' || v === 'W') return v;
  } catch {
    // ignore storage errors
  }
  return 'S';
}

function makeSunFlareTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
  g.addColorStop(0.0, 'rgba(255,252,235,0.95)');
  g.addColorStop(0.18, 'rgba(255,226,165,0.52)');
  g.addColorStop(0.45, 'rgba(255,198,125,0.16)');
  g.addColorStop(1.0, 'rgba(255,190,110,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal anamorphic streak
  const streak = ctx.createLinearGradient(0, 128, 256, 128);
  streak.addColorStop(0.0, 'rgba(255,240,200,0.0)');
  streak.addColorStop(0.5, 'rgba(255,245,215,0.34)');
  streak.addColorStop(1.0, 'rgba(255,240,200,0.0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, 122, 256, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly chaseCam: ChaseCamera;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly sunFlare: THREE.Sprite;
  private readonly sunFlareMat: THREE.SpriteMaterial;
  private readonly sunFlareTex: THREE.CanvasTexture;
  private readonly input = new InputManager();
  /** One car binding per Party Mode slot 0..3; remaining cars stay AI rivals. */
  public static readonly SLOT_CAR_IDS = ['player', 'ai-1', 'ai-2', 'ai-3'] as const;
  private readonly remoteInputsByPlayer = new Map<string, RemoteInputSource>();
  private readonly carIdByPlayer = new Map<string, string>();
  private readonly playerByCarId = new Map<string, string>();
  private readonly race = new RaceManager();
  private readonly audio = new AudioEngine();
  private readonly f1Pit = new RealF1PitController();
  private pitReleaseArmed = false;
  private readonly ambientAudio = new AmbientAudioEngine();
  private readonly broadcast = new BroadcastManager();
  private readonly modeEngine = new ModeEngine();
  private readonly timeTrialGhost = new TimeTrialGhost();
  private readonly collisions = new CollisionSystem();
  private readonly weather = new WeatherSystem();

  private track!: TrackGenerator;
  private aiDriver!: AIDriver;
  private aiDebug: AIDebugOverlay | null = null;
  private ambientDirector: AmbientDirector | null = null;
  private ghostMesh: THREE.Mesh | null = null;
  private rainOverlay: RainOverlay | null = null;
  private trackBuilt: TrackBuildResult | null = null;
  private sceneryBuilt: SceneryBuildResult | null = null;
  private checkpoints!: CheckpointSystem;
  private carFactory!: CarModelFactory;
  private particles!: ParticleSystem;
  private postProcessor: PostProcessor | null = null;
  private startLights: StartLightRefs | null = null;
  private cars: Vehicle[] = [];
  private playerCar!: Vehicle;
  private circuitId: CircuitId = DEFAULT_CIRCUIT_ID;
  private ambientSeed = 2026;
  private gameMode: GameModeId = 'quick_race';
  private arcadeRules: ArcadeRulesConfig = { ...DEFAULT_ARCADE_RULES };
  private raceEvents: RaceEventsConfig = { ...DEFAULT_RACE_EVENTS };
  private ambientSettings: AmbientSettings = {
    enabled: DEFAULT_AMBIENT_SETTINGS.enabled,
    toggles: { ...DEFAULT_AMBIENT_SETTINGS.toggles },
  };
  private profile: PlayerProfile = loadProfile();
  private lastPlayerPos = 8;
  private lastPlayerBestLap: number | null = null;
  private lastFinalLapAnnounced = false;
  private ambientCarsScratch: AmbientCarRef[] = [];
  private replayCarsScratch: { id: string; x: number; z: number; color: string; isFocus: boolean }[] = [];

  private disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] } = {
    geometries: [],
    materials: [],
    textures: [],
  };

  private phase: GamePhase = 'loading';
  private graphicsQuality: GraphicsQuality = readStoredQuality();
  private timeOfDay: TimeOfDay = readStoredTimeOfDay();
  private difficulty: DifficultyLevel = readStoredDifficulty();
  private totalLaps: number = readStoredLaps();
  private gridPreference: GridPreference = readStoredGridPreference();
  private weatherMode: WeatherMode = readStoredWeatherMode();
  private startingCompound: TyreCompound = readStoredCompound();
  private loadingProgress = 0;
  private loadingStage = 'Initializing renderer';

  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private accumulator = 0;
  private elapsedSeconds = 0;
  private hudTimer = 0;
  private standingsTimer = 0;
  private skidEmitTimer = 0;
  private cachedStandings: StandingEntry[] = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private telemetryHistory: TelemetrySample[] = [];

  // Performance & diagnostic monitor state
  private showPerfOverlay = false;
  private showInputMonitor = false;
  private suggestLowerQuality = false;
  private lowFpsDuration = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private currentFrameMs = 16.7;
  private gpuName = 'Detecting...';
  private gpuTier: 'dedicated' | 'integrated' | 'software' | 'unknown' = 'unknown';
  private sunOffset = new THREE.Vector3(95, 130, 75);
  private readonly _flareDir = new THREE.Vector3();
  private readonly playerAeroScratch = { slipstreamStrength: 0, drsAvailable: false };
  private readonly aeroAssistScratch = {
    slipstreamStrength: 0,
    drsActive: false,
    gripMultiplier: 1.0,
    wetDragBonus: 0,
  };

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.graphicsQuality !== 'low' && this.graphicsQuality !== 'medium',
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
    });
    const gpuInfo = detectGpuInfo(this.renderer.getContext());
    this.gpuName = gpuInfo.name;
    this.gpuTier = gpuInfo.tier;
    console.info(`[APEX GP] WebGL GPU selected: "${this.gpuName}" (${this.gpuTier}, powerPreference=high-performance)`);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CONFIG.timeOfDay[this.timeOfDay].exposure;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, CONFIG.graphics[this.graphicsQuality].maxPixelRatio)
    );
    const qInit = CONFIG.graphics[this.graphicsQuality];
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && qInit.enableShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const todInit = CONFIG.timeOfDay[this.timeOfDay];
    this.scene.background = new THREE.Color(todInit.bgColor);
    this.scene.fog = new THREE.FogExp2(todInit.fogColor, todInit.fogDensity);

    this.chaseCam = new ChaseCamera(width / height);

    // Lighting rig driven by timeOfDay presets
    this.hemiLight = new THREE.HemisphereLight(todInit.hemiSky, todInit.hemiGround, todInit.hemiIntensity);
    this.hemiLight.position.set(0, 120, 0);
    this.scene.add(this.hemiLight);

    this.sunOffset.set(todInit.sunPos[0], todInit.sunPos[1], todInit.sunPos[2]);
    this.sunLight = new THREE.DirectionalLight(todInit.sunColor, todInit.sunIntensity);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = !this.isSoftwareGl && qInit.enableShadows;
    const initShadowSize = Math.max(512, qInit.shadowMapSize || 1024);
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(todInit.fillColor, todInit.fillIntensity);
    this.fillLight.position.set(-80, 55, -90);
    this.scene.add(this.fillLight);

    // Sun glare flare sprite
    this.sunFlareTex = makeSunFlareTexture();
    this.sunFlareMat = new THREE.SpriteMaterial({
      map: this.sunFlareTex,
      transparent: true,
      opacity: todInit.flareOpacity,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.sunFlare = new THREE.Sprite(this.sunFlareMat);
    this.sunFlare.scale.set(220, 220, 1);
    this.scene.add(this.sunFlare);

    this.race.setTotalLaps(this.totalLaps);
    this.race.onCountdownCue = (lightIndex) => {
      this.audio.playCountdownBeep(lightIndex);
    };

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.attach();

    this.syncBodyDataset();
    void this.initWorld();
  }

  getTrackPoints(): { x: number; z: number }[] {
    return this.track ? this.track.minimapPoints : [];
  }

  private rebuildEnvMap(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const nextEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
    }
    this.envRenderTarget = nextEnv;
    this.scene.environment = nextEnv.texture;
    this.scene.environmentIntensity = CONFIG.timeOfDay[this.timeOfDay].envIntensity;
  }

  private rebuildPostProcessor(): void {
    const q = CONFIG.graphics[this.graphicsQuality];
    const shouldUse = !this.isSoftwareGl && q.enablePostProcessing;
    if (!shouldUse) {
      if (this.postProcessor) {
        this.postProcessor.dispose();
        this.postProcessor = null;
      }
      return;
    }
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    if (!this.postProcessor) {
      this.postProcessor = new PostProcessor(this.renderer, this.scene, this.chaseCam.camera, width, height);
    } else {
      this.postProcessor.setSize(width, height);
    }
    const tod = CONFIG.timeOfDay[this.timeOfDay];
    this.postProcessor.setBloom(tod.bloomStrength, tod.bloomThreshold);
  }

  private async initWorld(): Promise<void> {
    const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 16));
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.setLoading(0.15, 'Building circuit spline');
    await yieldFrame();
    if (this.disposed) return;
    this.track = new TrackGenerator(CONFIG.track.lookupSamples, this.circuitId);
    this.checkpoints = new CheckpointSystem(this.track);
    this.aiDriver = new AIDriver(this.track);
    this.aiDriver.setDifficulty(this.difficulty);
    this.aiDebug = new AIDebugOverlay(this.aiDriver.racingLine);
    this.scene.add(this.aiDebug.group);
    this.ambientDirector = new AmbientDirector(
      this.track,
      this.ambientSeed,
      this.graphicsQuality,
      this.ambientSettings
    );
    this.scene.add(this.ambientDirector.group);
    this.ambientAudio.setTheme(this.track.circuit.theme);
    this.timeTrialGhost.loadBestGhost(this.circuitId);
    const gGeo = new THREE.BoxGeometry(2.0, 1.0, 4.8);
    const gMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.35, wireframe: false });
    this.ghostMesh = new THREE.Mesh(gGeo, gMat);
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);

    this.setLoading(0.38, 'Generating track PBR & asphalt textures');
    await yieldFrame();
    if (this.disposed) return;
    const trackBuilt = buildTrackMesh(this.track, maxAniso);
    this.trackBuilt = trackBuilt;
    this.scene.add(trackBuilt.group);
    this.startLights = trackBuilt.startLights;
    this.disposables.geometries.push(...trackBuilt.disposables.geometries);
    this.disposables.materials.push(...trackBuilt.disposables.materials);
    this.disposables.textures.push(...trackBuilt.disposables.textures);

    this.setLoading(0.62, 'Populating grandstands, hills & environment');
    await yieldFrame();
    if (this.disposed) return;
    const sceneryBuilt = buildScenery(this.track, maxAniso);
    this.sceneryBuilt = sceneryBuilt;
    this.scene.add(sceneryBuilt.skyMesh);
    this.scene.add(sceneryBuilt.group);
    this.disposables.geometries.push(...sceneryBuilt.disposables.geometries);
    this.disposables.materials.push(...sceneryBuilt.disposables.materials);
    this.disposables.textures.push(...sceneryBuilt.disposables.textures);

    this.setLoading(0.82, 'Assembling Formula cars on the grid');
    await yieldFrame();
    if (this.disposed) return;
    this.carFactory = new CarModelFactory();
    this.spawnGridCars();

    this.particles = new ParticleSystem(this.graphicsQuality);
    this.scene.add(this.particles.group);

    this.weather.setMode(this.weatherMode);
    this.rainOverlay = new RainOverlay();
    this.scene.add(this.rainOverlay.lines);

    this.rebuildEnvMap();
    this.applyTimeOfDayVisuals();
    this.sceneryBuilt.applyQuality(this.graphicsQuality);
    this.rebuildPostProcessor();

    this.setLoading(1.0, 'Ready');
    await yieldFrame();
    if (this.disposed) return;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.chaseCam.camera);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startRace();
    } else {
      this.phase = 'title';
      this.syncBodyDataset();
      this.pushHudSnapshot();
    }

    this.chaseCam.update(this.phase, this.playerCar, this.track, 0.016, this.elapsedSeconds);
    this.renderFrame();

    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  private setLoading(progress: number, stage: string): void {
    this.loadingProgress = progress;
    this.loadingStage = stage;
    this.pushHudSnapshot();
  }

  private getPlayerGridSlotIndex(): number {
    const maxIdx = Math.max(0, CONFIG.drivers.length - 1);
    if (this.gridPreference === 'front') return Math.min(maxIdx, 1);
    if (this.gridPreference === 'middle') return Math.min(maxIdx, 3);
    return maxIdx;
  }

  private spawnGridCars(): void {
    const drivers = CONFIG.drivers;
    const playerSlotIdx = this.getPlayerGridSlotIndex();
    const ordered = drivers.filter((d) => !d.isPlayer);
    const basePlayerCfg = drivers.find((d) => d.isPlayer)!;
    const chosenCar = getCarById(this.profile.equippedCarId);
    const playerCfg = {
      ...basePlayerCfg,
      team: chosenCar.team,
      number: chosenCar.number,
      primaryColor: chosenCar.primaryColor,
      secondaryColor: chosenCar.secondaryColor,
      accentColor: chosenCar.accentColor,
      helmetColor: chosenCar.helmetColor,
    };
    ordered.splice(Math.min(ordered.length, Math.max(0, playerSlotIdx)), 0, playerCfg);

    ordered.forEach((driver, slotIdx) => {
      const pose = this.getGridPose(slotIdx);
      const progress = this.checkpoints.createInitialProgress(pose.t);
      const vehicle = new Vehicle(
        driver,
        this.carFactory,
        pose.x,
        pose.y,
        pose.z,
        pose.heading,
        pose.t,
        progress
      );
      this.scene.add(vehicle.visual.root);
      this.cars.push(vehicle);
      if (driver.isPlayer) {
        this.playerCar = vehicle;
      }
    });
    this.cachedStandings = this.race.computeStandings(this.cars, this.track.totalLength, 0);
  }

  private getGridPose(slotIdx: number): { x: number; y: number; z: number; heading: number; t: number } {
    const distBack = CONFIG.race.gridStartOffsetMeters + slotIdx * CONFIG.race.gridRowSpacing;
    const tSlot = 1 - distBack / this.track.totalLength;
    const col = slotIdx % 2 === 0 ? -CONFIG.race.gridColumnOffset : CONFIG.race.gridColumnOffset;
    const pt = this.track.getPointAt(tSlot, col, 0);
    return {
      x: pt.x,
      y: pt.y,
      z: pt.z,
      heading: Math.atan2(pt.sample.tx, pt.sample.tz),
      t: pt.sample.t,
    };
  }

  private resetGrid(): void {
    const drivers = CONFIG.drivers;
    const playerSlotIdx = this.getPlayerGridSlotIndex();
    const orderedIds = drivers.filter((d) => !d.isPlayer).map((d) => d.id);
    orderedIds.splice(Math.min(orderedIds.length, Math.max(0, playerSlotIdx)), 0, 'player');

    orderedIds.forEach((id, slotIdx) => {
      const car = this.cars.find((c) => c.config.id === id);
      if (!car) return;
      const pose = this.getGridPose(slotIdx);
      car.reset(pose.x, pose.y, pose.z, pose.heading, pose.t, this.checkpoints.createInitialProgress(pose.t));
    });

    this.particles?.clearAll();
    this.collisions.reset();
    this.aiDriver?.resetAll();
    this.f1Pit.reset();
    this.modeEngine.reset();
    this.broadcast.reset();
    this.ambientDirector?.setFlagState(false, false);
    this.lastPlayerPos = this.getPlayerGridSlotIndex() + 1;
    this.lastPlayerBestLap = null;
    this.lastFinalLapAnnounced = false;
    this.timeTrialGhost.loadBestGhost(this.circuitId);
    this.timeTrialGhost.startRecordingLap();
    if (this.ghostMesh) this.ghostMesh.visible = false;
    this.weather.setMode(this.weatherMode);
    for (const car of this.cars) {
      const startComp: TyreCompound = car.config.isPlayer
        ? this.startingCompound
        : this.weatherMode === 'rain'
          ? 'W'
          : car.config.compound;
      car.tyreCompound = startComp;
      car.targetCompound = startComp;
    }
    this.race.setTotalLaps(this.totalLaps);
    this.race.reset();
    this.telemetryHistory = [];
    this.accumulator = 0;
    this.standingsTimer = 0;
    this.updateGantryLights(0);
    this.cachedStandings = this.race.computeStandings(this.cars, this.track.totalLength, 0);
  }

  startRace(): void {
    if (!this.track || !this.playerCar) return;
    this.audio.unlock();
    this.ambientAudio.unlock();
    this.input.clearAll();
    this.resetGrid();
    this.chaseCam.snapToGrid(this.playerCar);
    this.phase = 'countdown';
    this.syncBodyDataset();
    this.pushHudSnapshot();
  }

  restartRace(): void {
    this.startRace();
  }

  togglePause(): void {
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.audio.silenceLoops();
      this.remoteInputsByPlayer.forEach((src) => src.clearInputs());
      this.syncBodyDataset();
      this.pushHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = this.race.totalRaceTime > 0 ? 'racing' : 'countdown';
      this.lastFrameMs = performance.now();
      this.input.clearAll();
      this.remoteInputsByPlayer.forEach((src) => src.clearInputs());
      this.syncBodyDataset();
      this.pushHudSnapshot();
    }
  }

  goToMainMenu(): void {
    this.audio.silenceLoops();
    this.input.clearAll();
    this.remoteInputsByPlayer.forEach((src) => src.clearInputs());
    this.resetGrid();
    this.phase = 'title';
    this.syncBodyDataset();
    this.pushHudSnapshot();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.ambientAudio.unlock();
    const muted = this.audio.toggleMute();
    this.ambientAudio.setMuted(muted);
    this.pushHudSnapshot();
  }

  toggleCamera(): void {
    this.chaseCam.toggleMode();
    this.pushHudSnapshot();
  }

  resetPlayerToTrack(): void {
    if (!this.playerCar || this.phase !== 'racing') return;
    const pose = this.checkpoints.getResetPose(this.playerCar.progress);
    this.playerCar.resetToPose(pose.x, pose.y, pose.z, pose.heading, pose.t);
    this.chaseCam.addTrauma(0.25);
  }

  dismissQualitySuggestion(): void {
    this.suggestLowerQuality = false;
    this.lowFpsDuration = 0;
    this.pushHudSnapshot();
  }

  setDifficulty(difficulty: DifficultyLevel): void {
    this.difficulty = difficulty;
    try {
      localStorage.setItem(STORAGE_DIFFICULTY_KEY, difficulty);
    } catch {
      // ignore storage errors
    }
    this.aiDriver?.setDifficulty(difficulty);
    this.pushHudSnapshot();
  }

  setTotalLaps(laps: number): void {
    if (!AI_CONFIG.lapOptions.includes(laps)) return;
    this.totalLaps = laps;
    try {
      localStorage.setItem(STORAGE_LAPS_KEY, String(laps));
    } catch {
      // ignore storage errors
    }
    this.race.setTotalLaps(laps);
    this.pushHudSnapshot();
  }

  setGridPreference(pref: GridPreference): void {
    this.gridPreference = pref;
    try {
      localStorage.setItem(STORAGE_GRID_KEY, pref);
    } catch {
      // ignore storage errors
    }
    if (this.phase === 'title' && this.track && this.playerCar) {
      this.resetGrid();
      this.renderFrame();
    }
    this.pushHudSnapshot();
  }

  toggleAiDebug(): void {
    if (!this.aiDebug) return;
    this.aiDebug.setVisible(!this.aiDebug.isVisible());
    this.pushHudSnapshot();
  }

  setWeatherMode(mode: WeatherMode): void {
    this.weatherMode = mode;
    try {
      localStorage.setItem(STORAGE_WEATHER_KEY, mode);
    } catch {
      // ignore storage errors
    }
    this.weather.setMode(mode);
    if (this.phase === 'title') {
      this.applyTimeOfDayVisuals();
      this.renderFrame();
    }
    this.pushHudSnapshot();
  }

  setStartingCompound(compound: TyreCompound): void {
    this.startingCompound = compound;
    try {
      localStorage.setItem(STORAGE_COMPOUND_KEY, compound);
    } catch {
      // ignore storage errors
    }
    if (this.playerCar && this.phase === 'title') {
      this.playerCar.tyreCompound = compound;
      this.playerCar.targetCompound = compound;
    }
    this.pushHudSnapshot();
  }

  togglePitRequest(): void {
    if (!this.playerCar || (this.phase !== 'racing' && this.phase !== 'countdown')) return;
    if (this.playerCar.pitTimer > 0) return;
    this.playerCar.pitRequested = !this.playerCar.pitRequested;
    if (this.playerCar.pitRequested) {
      this.race.emitToast(
        'BOX THIS LAP',
        `Next: ${COMPOUND_SPECS[this.playerCar.targetCompound].label.toUpperCase()} · Enter pit straight`,
        'amber'
      );
    } else {
      this.race.emitToast('PIT CANCELLED', 'Stay out on current tyres', 'cyan');
    }
    this.pushHudSnapshot();
  }

  cycleTargetCompound(): void {
    if (!this.playerCar) return;
    this.playerCar.targetCompound = getNextCompound(this.playerCar.targetCompound);
    this.race.emitToast(
      `NEXT TYRE: ${COMPOUND_SPECS[this.playerCar.targetCompound].label.toUpperCase()}`,
      this.playerCar.pitRequested ? 'Box requested' : 'Press B to box',
      'cyan'
    );
    this.pushHudSnapshot();
  }

  private logAiPerformanceReport(): void {
    const rows = this.race.finishedSnapshot.map((entry) => {
      const car = this.cars.find((c) => c.config.id === entry.id);
      return {
        pos: `P${entry.position}`,
        driver: `${entry.code} (#${entry.number})`,
        role: entry.isPlayer ? 'PLAYER' : 'AI',
        bestLap: entry.bestLapTime !== null ? `${entry.bestLapTime.toFixed(3)}s` : '--',
        laps: entry.lapTimes.map((t) => `${t.toFixed(2)}s`).join(', '),
        overtakes: entry.overtakes,
        mistakes: car?.mistakeCount ?? 0,
        collisions: car?.collisionCount ?? 0,
        penalty: entry.penaltySeconds > 0 ? `+${entry.penaltySeconds.toFixed(0)}s` : '0s',
      };
    });
    console.info(
      `[APEX GP] AI Report · Difficulty=${this.difficulty.toUpperCase()} · Laps=${this.totalLaps} · LoggedCollisions=${this.collisions.log.length}`
    );
    console.info(rows);
  }

  private applyTimeOfDayVisuals(): void {
    const tod = CONFIG.timeOfDay[this.timeOfDay];
    this.sunOffset.set(tod.sunPos[0], tod.sunPos[1], tod.sunPos[2]);
    this.sunLight.color.setHex(tod.sunColor);
    this.sunLight.intensity = tod.sunIntensity;
    this.hemiLight.color.setHex(tod.hemiSky);
    this.hemiLight.groundColor.setHex(tod.hemiGround);
    this.hemiLight.intensity = tod.hemiIntensity;
    this.fillLight.color.setHex(tod.fillColor);
    this.fillLight.intensity = tod.fillIntensity;

    (this.scene.background as THREE.Color).setHex(tod.bgColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(tod.fogColor);
      this.scene.fog.density = tod.fogDensity;
    }
    this.renderer.toneMappingExposure = tod.exposure;
    this.scene.environmentIntensity = tod.envIntensity;

    this.sunFlareMat.opacity = tod.flareOpacity;
    this.sunFlare.visible = tod.flareOpacity > 0.01;

    this.sceneryBuilt?.applyTimeOfDay(this.timeOfDay);
    this.trackBuilt?.setNightLights(tod.lightsOn);
    this.postProcessor?.setBloom(tod.bloomStrength, tod.bloomThreshold);
    for (const car of this.cars) {
      car.syncVisuals(1, this.elapsedSeconds, tod.lightsOn);
    }
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    try {
      localStorage.setItem(STORAGE_TOD_KEY, tod);
    } catch {
      // ignore storage errors
    }
    this.applyTimeOfDayVisuals();
    this.rebuildEnvMap();
    this.renderFrame();
    this.pushHudSnapshot();
  }

  /**
   * Reconciles per-player RemoteInputSource instances and unique slot->car bindings
   * against the authoritative Party Mode member roster.
   */
  syncRemoteControllers(members: PartyControllerMember[]): void {
    const activeIds = new Set<string>();
    const claimedCarIds = new Set<string>();

    // Sort by slot so deterministic ownership holds if ever reconciling multiple entries.
    const sorted = [...members].sort((a, b) => a.slot - b.slot);
    for (const member of sorted) {
      if (!Number.isInteger(member.slot) || member.slot < 0 || member.slot >= GameEngine.SLOT_CAR_IDS.length) {
        continue;
      }
      const carId = GameEngine.SLOT_CAR_IDS[member.slot];
      if (claimedCarIds.has(carId)) {
        console.warn(`[APEX GP] Ignoring duplicate slot ${member.slot} binding for playerId=${member.playerId}`);
        continue;
      }
      claimedCarIds.add(carId);
      activeIds.add(member.playerId);

      const prevCarId = this.carIdByPlayer.get(member.playerId);
      if (prevCarId && prevCarId !== carId && this.playerByCarId.get(prevCarId) === member.playerId) {
        this.playerByCarId.delete(prevCarId);
      }

      const existing = this.remoteInputsByPlayer.get(member.playerId);
      if (existing) {
        existing.updateMember(member.slot, member.name, member.connected, member.latencyMs);
      } else {
        this.remoteInputsByPlayer.set(
          member.playerId,
          new RemoteInputSource(member.playerId, member.slot, member.name, member.connected, member.latencyMs)
        );
      }
      this.carIdByPlayer.set(member.playerId, carId);
      this.playerByCarId.set(carId, member.playerId);
    }

    // Release cars whose human controller was kicked / removed from the roster.
    for (const existingId of Array.from(this.remoteInputsByPlayer.keys())) {
      if (!activeIds.has(existingId)) {
        const boundCarId = this.carIdByPlayer.get(existingId);
        if (boundCarId && this.playerByCarId.get(boundCarId) === existingId) {
          this.playerByCarId.delete(boundCarId);
        }
        this.carIdByPlayer.delete(existingId);
        this.remoteInputsByPlayer.delete(existingId);
      }
    }

    if (this.showInputMonitor) {
      this.pushHudSnapshot();
    }
  }

  /** Looks up the sender's RemoteInputSource strictly by playerId and applies the packet. */
  applyRemoteControllerInput(playerId: string, packet: ControllerInputPacket): boolean {
    const source = this.remoteInputsByPlayer.get(playerId);
    if (!source) return false;
    return source.applyPacket(packet);
  }

  togglePerfOverlay(): void {
    this.showPerfOverlay = !this.showPerfOverlay;
    this.pushHudSnapshot();
  }

  toggleInputMonitor(): void {
    this.showInputMonitor = !this.showInputMonitor;
    this.pushHudSnapshot();
  }

  getInputMonitorRows(): InputMonitorRow[] {
    return GameEngine.SLOT_CAR_IDS.map((carId, slot) => {
      const driverCfg = CONFIG.drivers.find((d) => d.id === carId);
      const playerId = this.playerByCarId.get(carId) ?? null;
      const source = playerId ? this.remoteInputsByPlayer.get(playerId) : undefined;
      if (!source) {
        return {
          slot,
          playerId: null,
          name: null,
          carId,
          carCode: driverCfg?.code ?? carId.toUpperCase(),
          connectionState: 'empty',
          humanControlled: slot === 0,
          latencyMs: null,
          lastSeq: -1,
          steer: 0,
          throttle: 0,
          brake: 0,
          handbrake: false,
          boost: false,
        };
      }
      const raw = source.getRawValues();
      return {
        slot,
        playerId: source.playerId,
        name: source.name,
        carId,
        carCode: driverCfg?.code ?? carId.toUpperCase(),
        connectionState: source.connected ? 'connected' : 'disconnected',
        humanControlled: true,
        latencyMs: source.latencyMs,
        lastSeq: source.lastSeq,
        steer: raw.steer,
        throttle: raw.throttle,
        brake: raw.brake,
        handbrake: raw.handbrake,
        boost: raw.boost,
      };
    });
  }

  /** Switches active circuit cleanly, disposing all previous GPU resources (zero leaks). */
  setCircuit(circuitId: CircuitId): void {
    if (this.circuitId === circuitId || !this.track) return;
    this.circuitId = circuitId;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Dispose old track/scenery/ambient/aiDebug
    if (this.trackBuilt) {
      this.scene.remove(this.trackBuilt.group);
    }
    if (this.sceneryBuilt) {
      this.scene.remove(this.sceneryBuilt.skyMesh);
      this.scene.remove(this.sceneryBuilt.group);
    }
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
    this.disposables = { geometries: [], materials: [], textures: [] };

    if (this.aiDebug) {
      this.scene.remove(this.aiDebug.group);
      this.aiDebug.dispose();
    }
    if (this.ambientDirector) {
      this.scene.remove(this.ambientDirector.group);
      this.ambientDirector.dispose();
    }

    // Build new circuit & living world
    this.track = new TrackGenerator(CONFIG.track.lookupSamples, this.circuitId);
    this.checkpoints = new CheckpointSystem(this.track);
    this.aiDriver = new AIDriver(this.track);
    this.aiDriver.setDifficulty(this.difficulty);
    this.aiDebug = new AIDebugOverlay(this.aiDriver.racingLine);
    this.scene.add(this.aiDebug.group);

    const trackBuilt = buildTrackMesh(this.track, maxAniso);
    this.trackBuilt = trackBuilt;
    this.scene.add(trackBuilt.group);
    this.startLights = trackBuilt.startLights;
    this.disposables.geometries.push(...trackBuilt.disposables.geometries);
    this.disposables.materials.push(...trackBuilt.disposables.materials);
    this.disposables.textures.push(...trackBuilt.disposables.textures);

    const sceneryBuilt = buildScenery(this.track, maxAniso);
    this.sceneryBuilt = sceneryBuilt;
    this.scene.add(sceneryBuilt.skyMesh);
    this.scene.add(sceneryBuilt.group);
    this.disposables.geometries.push(...sceneryBuilt.disposables.geometries);
    this.disposables.materials.push(...sceneryBuilt.disposables.materials);
    this.disposables.textures.push(...sceneryBuilt.disposables.textures);

    this.ambientDirector = new AmbientDirector(
      this.track,
      this.ambientSeed,
      this.graphicsQuality,
      this.ambientSettings
    );
    this.scene.add(this.ambientDirector.group);
    this.ambientAudio.setTheme(this.track.circuit.theme);
    this.timeTrialGhost.loadBestGhost(this.circuitId);

    this.applyTimeOfDayVisuals();
    this.sceneryBuilt.applyQuality(this.graphicsQuality);
    this.resetGrid();
    this.renderFrame();
    this.pushHudSnapshot();
  }

  setGameMode(mode: GameModeId): void {
    this.gameMode = mode;
    this.pushHudSnapshot();
  }

  setArcadeRules(rules: ArcadeRulesConfig): void {
    this.arcadeRules = { ...rules };
    this.pushHudSnapshot();
  }

  setRaceEvents(events: RaceEventsConfig): void {
    this.raceEvents = { ...events };
    this.pushHudSnapshot();
  }

  setAmbientSettings(settings: AmbientSettings): void {
    this.ambientSettings = {
      enabled: settings.enabled,
      toggles: { ...settings.toggles },
    };
    this.ambientDirector?.setConfig(this.graphicsQuality, this.ambientSettings);
    this.pushHudSnapshot();
  }

  setAmbientVolume(vol: number): void {
    this.ambientAudio.setVolume(vol);
    this.pushHudSnapshot();
  }

  setPaMuted(muted: boolean): void {
    this.broadcast.setPaMuted(muted);
    this.pushHudSnapshot();
  }

  setProfile(profile: PlayerProfile): void {
    const prevCarId = this.profile.equippedCarId;
    this.profile = profile;
    if (prevCarId !== profile.equippedCarId) {
      this.applySelectedCarVisual();
    }
  }

  /** Rebuilds the player's live 3D car mesh immediately with the equipped car's colors & helmet. */
  applySelectedCarVisual(): void {
    if (!this.playerCar || !this.carFactory) return;
    const chosen = getCarById(this.profile.equippedCarId);
    const updatedCfg = {
      ...this.playerCar.config,
      team: chosen.team,
      number: chosen.number,
      primaryColor: chosen.primaryColor,
      secondaryColor: chosen.secondaryColor,
      accentColor: chosen.accentColor,
      helmetColor: chosen.helmetColor,
    };
    const oldRoot = this.playerCar.visual.root;
    const px = oldRoot.position.x;
    const py = oldRoot.position.y;
    const pz = oldRoot.position.z;
    const ry = oldRoot.rotation.y;
    this.scene.remove(oldRoot);

    const nextVisual = this.carFactory.buildCar(updatedCfg);
    nextVisual.root.position.set(px, py, pz);
    nextVisual.root.rotation.y = ry;
    this.scene.add(nextVisual.root);

    // Update player vehicle config & visual ref in place
    (this.playerCar as unknown as { config: typeof updatedCfg; visual: typeof nextVisual }).config = updatedCfg;
    (this.playerCar as unknown as { visual: typeof nextVisual }).visual = nextVisual;
    this.playerCar.syncVisuals(1, this.elapsedSeconds, CONFIG.timeOfDay[this.timeOfDay].lightsOn);
    this.renderFrame();
  }

  getHumanDriverIds(): Set<string> {
    const out = new Set<string>(['player']);
    this.carIdByPlayer.forEach((carId) => out.add(carId));
    return out;
  }

  getCircuitId(): CircuitId {
    return this.circuitId;
  }

  getModeEngine(): ModeEngine {
    return this.modeEngine;
  }

  /** Builds the init payload binding a specific phone controller to its unique car. */
  getInitPayloadForPlayer(room: string, playerId: string, mode: PartyMode): PartyInitPayload | null {
    const source = this.remoteInputsByPlayer.get(playerId);
    const slot = source?.slot ?? 0;
    const carId = this.carIdByPlayer.get(playerId) ?? GameEngine.SLOT_CAR_IDS[slot] ?? 'player';
    const carIdx = Math.max(0, CONFIG.drivers.findIndex((d) => d.id === carId));
    return {
      room,
      mode,
      slot,
      playerId,
      carId,
      carIdx,
      timeOfDay: this.timeOfDay,
      weatherMode: this.weatherMode,
      totalLaps: this.race.totalLaps,
      phase: this.phase,
      circuitId: this.circuitId,
      ambientSeed: this.ambientSeed,
    };
  }

  /** Builds a compact 8-car snapshot for broadcasting to Phone Screens clients at ~25 Hz. */
  getSnapshotPayload(seq: number): PartySnapshotPayload {
    const standings =
      this.phase === 'finished' ? this.race.finishedSnapshot : this.cachedStandings;
    const cars: SnapshotCarTuple[] = this.cars.map((c) => {
      const idx = CONFIG.drivers.findIndex((d) => d.id === c.config.id);
      const standing = standings.find((s) => s.id === c.config.id);
      return [
        idx >= 0 ? idx : 0,
        Math.round(c.physics.x * 10) / 10,
        Math.round(c.physics.y * 10) / 10,
        Math.round(c.physics.z * 10) / 10,
        Math.round(c.physics.heading * 100) / 100,
        Math.round(c.physics.speed * 10) / 10,
        c.physics.gear,
        Math.round((c.physics.steerAngle / Math.max(0.01, CONFIG.vehicle.maxSteerLowSpeed)) * 100) / 100,
        c.physics.brakeValue > 0.12 ? 1 : 0,
        c.physics.isBoosting ? 1 : 0,
        c.physics.isDrsActive ? 1 : 0,
        standing?.position ?? 1,
        Math.min(this.race.totalLaps, c.lapTimes.length + 1),
        Math.round(c.tyreWear),
        Math.round(c.fuel),
      ];
    });
    return {
      seq,
      t: Math.round(this.race.totalRaceTime * 100) / 100,
      phase: this.phase,
      tod: this.timeOfDay,
      lights: this.race.countdownLights,
      go: this.race.showGo ? 1 : 0,
      rain: Math.round(this.weather.rainIntensity * 100) / 100,
      wet: Math.round(this.weather.trackWetness * 100) / 100,
      cars,
    };
  }

  /** Returns live telemetry specifically for the car bound to the given controller playerId. */
  getCarStatusForPlayer(playerId: string): ControllerStatusPayload | null {
    const carId = this.carIdByPlayer.get(playerId);
    if (!carId) return null;
    const car = this.cars.find((c) => c.config.id === carId);
    if (!car) return null;
    const standings =
      this.phase === 'finished' ? this.race.finishedSnapshot : this.cachedStandings;
    const standing = standings.find((s) => s.id === carId);
    const carIdx = CONFIG.drivers.findIndex((d) => d.id === carId);
    const compactCars: [number, number, number, number][] = this.cars.map((c) => {
      const idx = CONFIG.drivers.findIndex((d) => d.id === c.config.id);
      return [
        idx >= 0 ? idx : 0,
        Math.round(c.physics.x),
        Math.round(c.physics.z),
        Math.round(c.physics.heading * 100) / 100,
      ];
    });
    return {
      speedKmh: Math.round(Math.abs(car.physics.forwardSpeed) * 3.6),
      gear: car.physics.gear,
      pos: standing?.position ?? 1,
      lap: Math.min(this.race.totalLaps, car.lapTimes.length + 1),
      totalLaps: this.race.totalLaps,
      fuel: Math.round(car.fuel),
      tyre: Math.round(car.tyreWear),
      boost: Math.round(car.physics.boostEnergy * 100),
      phase: this.phase,
      carIdx: carIdx >= 0 ? carIdx : undefined,
      cars: compactCars,
    };
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.suggestLowerQuality = false;
    this.lowFpsDuration = 0;
    try {
      localStorage.setItem(STORAGE_QUALITY_KEY, quality);
    } catch {
      // ignore storage errors
    }

    const q = CONFIG.graphics[quality];
    const enableShadows = q.enableShadows && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    if (enableShadows && q.shadowMapSize > 0) {
      if (this.sunLight.shadow.mapSize.width !== q.shadowMapSize) {
        this.sunLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }

    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, q.maxPixelRatio)
    );
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);

    this.sceneryBuilt?.applyQuality(quality);
    this.ambientDirector?.setConfig(quality, this.ambientSettings);
    if (this.particles) {
      this.scene.remove(this.particles.group);
      this.particles.dispose();
    }
    this.particles = new ParticleSystem(quality);
    this.scene.add(this.particles.group);

    this.rebuildPostProcessor();
    this.renderFrame();
    this.pushHudSnapshot();
  }

  private syncBodyDataset(): void {
    if (this.phase === 'title' || this.phase === 'loading') {
      document.body.dataset.state = 'title';
    } else if (this.phase === 'paused') {
      document.body.dataset.state = 'paused';
    } else if (this.phase === 'finished') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }

  private updateGantryLights(litCount: number): void {
    if (!this.startLights) return;
    this.startLights.lamps.forEach((mat, idx) => {
      mat.emissiveIntensity = idx < litCount ? 3.2 : 0.0;
      mat.color.setHex(idx < litCount ? 0xff3b3b : 0x2a0808);
    });
  }

  private handleResize = (): void => {
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.chaseCam.setAspect(width / height);
    this.renderer.setSize(width, height);
    this.postProcessor?.setSize(width, height);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden && (this.phase === 'racing' || this.phase === 'countdown')) {
      this.audio.silenceLoops();
      this.input.clearAll();
    } else {
      this.lastFrameMs = performance.now();
    }
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private renderFrame(): void {
    // Keep sun glare positioned far along sun direction from camera
    if (this.sunFlare.visible) {
      this._flareDir.copy(this.sunOffset).normalize();
      this.sunFlare.position.copy(this.chaseCam.camera.position).addScaledVector(this._flareDir, 900);
    }

    if (this.postProcessor && !this.isSoftwareGl) {
      const p = this.playerCar?.physics;
      const speedNorm = p ? Math.min(1, p.speed / CONFIG.vehicle.maxSpeed) : 0;
      const boosting = Boolean(p?.isBoosting && this.phase === 'racing');
      this.postProcessor.render(this.elapsedSeconds, speedNorm, boosting);
    } else {
      this.renderer.render(this.scene, this.chaseCam.camera);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), CONFIG.maxFrameDt);

    // Track rolling FPS for F3 overlay & auto lower-quality suggestion on real GPUs
    if (rawDt > 0.0005 && rawDt < 1.0) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 30) this.fpsSamples.shift();
      this.currentFps = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      this.currentFrameMs = this.currentFps > 0 ? 1000 / this.currentFps : 16.7;
      if (!this.isSoftwareGl && this.graphicsQuality !== 'low' && this.phase === 'racing') {
        if (this.currentFps < 42) {
          this.lowFpsDuration += dt;
          if (this.lowFpsDuration >= 3.0) {
            this.suggestLowerQuality = true;
          }
        } else {
          this.lowFpsDuration = Math.max(0, this.lowFpsDuration - dt * 0.5);
        }
      }
    }

    const edges = this.input.consumeEdges();
    if (edges.togglePerf) {
      this.showPerfOverlay = !this.showPerfOverlay;
      this.pushHudSnapshot();
    }
    if (edges.toggleAiDebug) {
      this.toggleAiDebug();
    }
    if (edges.toggleInputMonitor) {
      this.toggleInputMonitor();
    }
    if (edges.boxPit && (this.phase === 'racing' || this.phase === 'countdown')) {
      this.togglePitRequest();
    }
    if (edges.cycleTyre && (this.phase === 'racing' || this.phase === 'countdown')) {
      this.cycleTargetCompound();
    }
    if (edges.mute) this.toggleMute();
    if (edges.camera && (this.phase === 'racing' || this.phase === 'countdown')) {
      this.toggleCamera();
    }
    if (edges.pause && (this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'paused')) {
      this.togglePause();
    }
    if (edges.reset && this.phase === 'racing') {
      this.resetPlayerToTrack();
    }
    if (edges.start && this.phase === 'title') {
      this.startRace();
    }

    if (this.phase !== 'paused' && !document.hidden) {
      this.elapsedSeconds += dt;
      this.stepSimulation(dt);
    }

    // Texel-snapped directional sun shadow camera following player car
    if (this.playerCar && !this.isSoftwareGl && CONFIG.graphics[this.graphicsQuality].enableShadows) {
      const shadowMapSize = CONFIG.graphics[this.graphicsQuality].shadowMapSize || 1024;
      const frustumWorldSize = 136; // left=-68, right=68
      const texelSize = frustumWorldSize / shadowMapSize;
      const snapX = Math.floor(this.playerCar.physics.x / texelSize) * texelSize;
      const snapZ = Math.floor(this.playerCar.physics.z / texelSize) * texelSize;
      this.sunLight.target.position.set(snapX, this.playerCar.physics.y, snapZ);
      this.sunLight.position.set(
        snapX + this.sunOffset.x,
        this.playerCar.physics.y + this.sunOffset.y,
        snapZ + this.sunOffset.z
      );
    }

    this.chaseCam.update(this.phase, this.playerCar, this.track, dt, this.elapsedSeconds);
    // Dramatic real-F1 overhead front-3/4 TV pit-box camera during stationary tyre service!
    if (this.f1Pit.phase === 'box_stop' && this.playerCar) {
      const p = this.playerCar.physics;
      const fx = Math.sin(p.heading);
      const fz = Math.cos(p.heading);
      const rx = Math.cos(p.heading);
      const rz = -Math.sin(p.heading);
      const desiredX = p.x + fx * 5.8 + rx * 5.4;
      const desiredY = p.y + 3.85;
      const desiredZ = p.z + fz * 5.8 + rz * 5.4;
      const camLerp = 1 - Math.exp(-6.5 * dt);
      this.chaseCam.camera.position.x += (desiredX - this.chaseCam.camera.position.x) * camLerp;
      this.chaseCam.camera.position.y += (desiredY - this.chaseCam.camera.position.y) * camLerp;
      this.chaseCam.camera.position.z += (desiredZ - this.chaseCam.camera.position.z) * camLerp;
      this.chaseCam.camera.lookAt(p.x, p.y + 0.65, p.z);
    }
    if (this.sceneryBuilt && this.playerCar) {
      this.sceneryBuilt.update(this.elapsedSeconds, dt, this.playerCar.physics.x, this.playerCar.physics.z);
    }
    const camPos = this.chaseCam.camera.position;
    this.rainOverlay?.update(dt, camPos.x, camPos.y, camPos.z, this.weather.rainIntensity);
    if (this.scene.fog instanceof THREE.FogExp2) {
      const baseFog = CONFIG.timeOfDay[this.timeOfDay].fogDensity;
      this.scene.fog.density = baseFog + this.weather.rainIntensity * 0.0014;
    }
    const baseSun = CONFIG.timeOfDay[this.timeOfDay].sunIntensity;
    this.sunLight.intensity = baseSun * (1 - this.weather.rainIntensity * 0.36);
    this.aiDebug?.update(this.cars, dt);
    this.broadcast.update(dt);
    this.modeEngine.stepEvents(dt);

    // Deterministic ambient world director update (zero per-frame allocations)
    if (this.ambientDirector) {
      while (this.ambientCarsScratch.length < this.cars.length) {
        this.ambientCarsScratch.push({ x: 0, z: 0, speed: 0, heading: 0 });
      }
      this.ambientCarsScratch.length = this.cars.length;
      for (let i = 0; i < this.cars.length; i++) {
        const c = this.cars[i];
        this.ambientCarsScratch[i].x = c.physics.x;
        this.ambientCarsScratch[i].z = c.physics.z;
        this.ambientCarsScratch[i].speed = c.physics.speed;
        this.ambientCarsScratch[i].heading = c.physics.heading;
      }
      const sharedClock = this.race.totalRaceTime > 0 ? this.race.totalRaceTime : this.elapsedSeconds;
      this.ambientDirector.setFlagState(
        this.modeEngine.yellowFlagTimer > 0,
        this.phase === 'finished'
      );
      this.ambientDirector.update(sharedClock, dt, this.ambientCarsScratch);
    }

    // Slow visual-only day-night sun drift when toggled on
    if (this.ambientSettings.enabled && this.ambientSettings.toggles.day_night_drift && this.phase === 'racing') {
      const driftAngle = this.race.totalRaceTime * 0.015;
      this.sunOffset.x = Math.cos(driftAngle) * 145;
      this.sunOffset.y = Math.max(24, 95 + Math.sin(driftAngle) * 55);
      this.sunOffset.z = Math.sin(driftAngle) * 110;
    }

    // Time Trial ghost recording & playback
    if (this.ghostMesh && this.playerCar) {
      if (this.gameMode === 'time_trial' && this.phase === 'racing') {
        const lapTime = this.race.totalRaceTime - this.playerCar.lapStartTime;
        this.timeTrialGhost.recordSample(
          lapTime,
          dt,
          this.playerCar.physics.x,
          this.playerCar.physics.y,
          this.playerCar.physics.z,
          this.playerCar.physics.heading
        );
        const gp = this.timeTrialGhost.samplePlayback(lapTime);
        if (gp) {
          this.ghostMesh.visible = true;
          this.ghostMesh.position.set(gp.x, gp.y + 0.6, gp.z);
          this.ghostMesh.rotation.y = gp.heading;
        } else {
          this.ghostMesh.visible = false;
        }
      } else {
        this.ghostMesh.visible = false;
      }
    }

    // Record compact rolling positions for LED overtake replay
    if (this.phase === 'racing' && this.cars.length > 0) {
      while (this.replayCarsScratch.length < this.cars.length) {
        this.replayCarsScratch.push({ id: '', x: 0, z: 0, color: '', isFocus: false });
      }
      this.replayCarsScratch.length = this.cars.length;
      for (let i = 0; i < this.cars.length; i++) {
        const c = this.cars[i];
        this.replayCarsScratch[i].id = c.config.id;
        this.replayCarsScratch[i].x = c.physics.x;
        this.replayCarsScratch[i].z = c.physics.z;
        this.replayCarsScratch[i].color = c.config.primaryColor;
        this.replayCarsScratch[i].isFocus = c.config.isPlayer;
      }
      this.broadcast.recordFrame(this.race.totalRaceTime, dt, this.replayCarsScratch);
    }

    // Drift challenge scoring & broadcast reactions
    if (this.phase === 'racing' && this.playerCar) {
      this.modeEngine.stepDriftScore(
        dt,
        this.playerCar.physics.slipAngle,
        this.playerCar.physics.speed,
        this.playerCar.physics.isDrifting
      );
      const standing = this.cachedStandings.find((s) => s.isPlayer);
      if (standing && standing.position < this.lastPlayerPos) {
        this.ambientDirector?.triggerOvertakeReaction();
        this.ambientAudio.playCrowdRoar();
        this.broadcast.triggerBanner(
          'OVERTAKE',
          `P${standing.position} — ${this.playerCar.config.code}`,
          `Passed rival for position ${standing.position}`,
          'cyan',
          3.0
        );
        this.ambientAudio.playRadioBeep();
        this.broadcast.triggerRadio('ENGINEER', `Great move! Up to P${standing.position}. Keep pushing!`);
      }
      if (standing) this.lastPlayerPos = standing.position;

      if (
        this.playerCar.bestLapTime !== null &&
        this.playerCar.bestLapTime !== this.lastPlayerBestLap
      ) {
        this.lastPlayerBestLap = this.playerCar.bestLapTime;
        this.ambientDirector?.triggerFastestLapReaction();
        this.broadcast.triggerBanner(
          'FASTEST LAP',
          `${this.playerCar.config.code} · ${this.playerCar.bestLapTime.toFixed(2)}s`,
          'Personal best lap time!',
          'purple',
          3.4
        );
      }

      const lapDisplay = this.playerCar.lapTimes.length + 1;
      if (!this.lastFinalLapAnnounced && lapDisplay === this.race.totalLaps && this.race.totalLaps > 1) {
        this.lastFinalLapAnnounced = true;
        this.broadcast.triggerBanner('FINAL LAP', `Lap ${this.race.totalLaps}/${this.race.totalLaps}`, 'Give it everything!', 'amber', 3.5);
        this.ambientAudio.playRadioBeep();
        this.broadcast.triggerRadio('ENGINEER', 'Final lap. Bring it home clean!');
      }
    }

    this.renderFrame();

    this.hudTimer += dt;
    const hudInterval = this.showInputMonitor ? 1 / 20 : 1 / CONFIG.hudUpdateHz;
    if (this.hudTimer >= hudInterval) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    this.scheduleNextFrame();
  };

  private stepSimulation(dt: number): void {
    const fixedDt = CONFIG.fixedDt;
    this.accumulator += dt;

    if (this.phase === 'countdown') {
      const goNow = this.race.updateCountdown(dt);
      this.updateGantryLights(this.race.countdownLights);
      if (goNow) {
        this.phase = 'racing';
        if (this.arcadeRules.enabled && this.arcadeRules.perfectStartBonus && this.playerCar) {
          const perfect = this.modeEngine.evaluatePerfectStart(this.playerCar.physics.rpmRatio, true);
          if (perfect) {
            this.race.emitToast('PERFECT START!', 'Arcade launch boost active', 'green');
          }
        }
        this.syncBodyDataset();
        this.pushHudSnapshot();
      }
    } else if (this.phase === 'racing') {
      this.race.updateActive(dt);
      this.weather.update(dt);
    }

    const controlsLocked = this.phase === 'countdown' || this.phase === 'title';
    const playerInput = this.input.readState();

    // Cap physics substeps per frame to prevent lag spiral-of-death starving steering input.
    let substeps = 0;
    const maxSubsteps = 4;
    while (this.accumulator >= fixedDt && substeps < maxSubsteps) {
      this.accumulator -= fixedDt;
      substeps += 1;

      for (const car of this.cars) {
        car.capturePrevState();
      }

      if (this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'finished') {
        for (const car of this.cars) {
          const info = this.track.getTrackInfo(car.physics.x, car.physics.z, car.physics.trackT);
          const boundPlayerId = this.playerByCarId.get(car.config.id);
          const remoteSource = boundPlayerId ? this.remoteInputsByPlayer.get(boundPlayerId) : undefined;
          const isHumanControlled = Boolean(remoteSource) || car.config.isPlayer;

          if (this.phase === 'racing') {
            if (car.config.isPlayer) {
              if (!this.f1Pit.isActive() && car.pitRequested && car.pitCooldown <= 0 && (car.physics.trackT >= CONFIG.track.pitStartT && car.physics.trackT <= 0.985)) {
                this.pitReleaseArmed = false;
                this.f1Pit.beginEntry(car, car.physics.speed, this.race.emitToast, () => {
                  this.race.penalties.addTimePenalty(car.config.id, 5.0);
                });
              }
              if (this.f1Pit.isActive()) {
                const pitInput = remoteSource?.connected ? remoteSource.readState() : playerInput;
                if (this.f1Pit.phase === 'box_stop') {
                  if (!pitInput.throttle && !pitInput.handbrake) {
                    this.pitReleaseArmed = true;
                  } else if (this.pitReleaseArmed) {
                    this.pitReleaseArmed = false;
                    this.f1Pit.triggerReleaseInput(this.race.emitToast, (perfect) => {
                      this.audio.playPitReleaseChime(perfect);
                    });
                  }
                } else {
                  this.pitReleaseArmed = false;
                }
                this.f1Pit.step(car, fixedDt, this.track, {
                  onWheelGun: () => this.audio.playWheelGun(),
                  onJackClunk: () => this.audio.playJackClunk(),
                  onReleaseChime: (perfect) => this.audio.playPitReleaseChime(perfect),
                  onCompoundSwap: () => {
                    const fx = Math.sin(car.physics.heading);
                    const fz = Math.cos(car.physics.heading);
                    this.particles.emitSparks(car.physics.x + fx * 1.4, car.physics.y + 0.35, car.physics.z + fz * 1.4, 6);
                  },
                  emitToast: this.race.emitToast,
                });
                car.pitTimer = this.f1Pit.phase === 'box_stop' ? Math.max(0.05, 2.6 - this.f1Pit.stationaryTime) : 0;
                continue;
              }
            } else {
              updateCarPitStop(
                car,
                fixedDt,
                this.weather.trackWetness,
                this.race.totalLaps,
                this.race.emitToast,
                isHumanControlled
              );
            }
          }

          const carLocked = controlsLocked || car.pitTimer > 0;
          const tyreGrip = getTyreGripMultiplier(car.tyreCompound, car.tyreWear, this.weather.trackWetness);
          const tyrePace = getTyrePaceMultiplier(car.tyreCompound, car.tyreWear, this.weather.trackWetness);
          const fuelPace = getFuelPaceFactor(car.fuel);

          if (isHumanControlled) {
            if (this.phase === 'finished') {
              const ai = this.aiDriver.computeInput(
                car,
                this.cars,
                this.playerCar,
                this.track,
                fixedDt,
                this.elapsedSeconds,
                this.race.totalRaceTime,
                true,
                tyreGrip
              );
              car.slipstreamActive = ai.slipstreamStrength > 0.05;
              car.drsAvailable = ai.drsAvailable;
              this.aeroAssistScratch.slipstreamStrength = ai.slipstreamStrength;
              this.aeroAssistScratch.drsActive = ai.drsAvailable;
              this.aeroAssistScratch.gripMultiplier = tyreGrip;
              this.aeroAssistScratch.wetDragBonus = this.weather.trackWetness;
              stepVehiclePhysics(car.physics, ai.input, fixedDt, info, ai.paceMultiplier, false, this.aeroAssistScratch);
            } else {
              evaluateSlipstreamAndDrs(car, this.cars, this.track, this.playerAeroScratch);
              car.slipstreamActive = this.playerAeroScratch.slipstreamStrength > 0.05;
              car.drsAvailable = this.playerAeroScratch.drsAvailable;
              this.aeroAssistScratch.slipstreamStrength = this.playerAeroScratch.slipstreamStrength;
              this.aeroAssistScratch.drsActive = this.playerAeroScratch.drsAvailable;
              this.aeroAssistScratch.gripMultiplier = tyreGrip;
              this.aeroAssistScratch.wetDragBonus = this.weather.trackWetness;
              // Bound human slots NEVER fall back to AI.
              // On slot 0 (player car), allow local keyboard whenever no phone is connected
              // or when the host player actively presses keyboard controls.
              const kbActive =
                playerInput.throttle ||
                playerInput.brake ||
                playerInput.left ||
                playerInput.right ||
                playerInput.handbrake ||
                playerInput.boost;
              const activeInput = remoteSource
                ? car.config.isPlayer && (!remoteSource.connected || kbActive)
                  ? playerInput
                  : remoteSource.readState()
                : playerInput;
              const isPartyActive = this.remoteInputsByPlayer.size > 0;
              const upgrades = getUpgradeMultipliers(this.profile, isPartyActive, false);
              const carStats = getCarStatMultipliers(this.profile.equippedCarId, isPartyActive);
              const arcadeMult = car.config.isPlayer
                ? this.modeEngine.stepArcade(
                    fixedDt,
                    this.arcadeRules.enabled,
                    car.physics.isDrifting,
                    car.slipstreamActive,
                    this.arcadeRules.driftMiniTurbo,
                    this.arcadeRules.slipstreamMeter
                  )
                : 1.0;
              const safetyCap =
                this.modeEngine.safetyCarTimer > 0 ? 0.72 : this.modeEngine.yellowFlagTimer > 0 ? 0.9 : 1.0;
              stepVehiclePhysics(
                car.physics,
                activeInput,
                fixedDt,
                info,
                tyrePace * fuelPace * upgrades.paceMult * carStats.paceMult * arcadeMult * safetyCap * (car.config.isPlayer ? this.f1Pit.getLaunchBoostMultiplier() : 1.0),
                carLocked,
                this.aeroAssistScratch
              );
            }
          } else {
            const isCooldown = this.phase === 'finished';
            const ai = this.aiDriver.computeInput(
              car,
              this.cars,
              this.playerCar,
              this.track,
              fixedDt,
              this.elapsedSeconds,
              this.race.totalRaceTime,
              isCooldown,
              tyreGrip
            );
            car.slipstreamActive = ai.slipstreamStrength > 0.05;
            car.drsAvailable = ai.drsAvailable;
            this.aeroAssistScratch.slipstreamStrength = ai.slipstreamStrength;
            this.aeroAssistScratch.drsActive = ai.drsAvailable;
            this.aeroAssistScratch.gripMultiplier = tyreGrip;
            this.aeroAssistScratch.wetDragBonus = this.weather.trackWetness;
            const wetCaution = 1 - this.weather.trackWetness * 0.09;
            stepVehiclePhysics(
              car.physics,
              ai.input,
              fixedDt,
              info,
              ai.paceMultiplier * tyrePace * fuelPace * wetCaution,
              carLocked,
              this.aeroAssistScratch
            );
            if (!carLocked) {
              this.aiDriver.checkStuckRecovery(car, this.track, fixedDt);
            }
          }

          if (this.phase === 'racing' && !carLocked) {
            const isOffTrack = car.physics.surface === 'grass' || car.physics.surface === 'gravel';
            car.tyreWear = stepTyreWear(
              car.tyreWear,
              car.tyreCompound,
              fixedDt,
              car.physics.speed,
              car.physics.isDrifting,
              isOffTrack,
              car.physics.surface === 'kerb',
              this.weather.trackWetness,
              this.race.totalLaps
            );
            car.fuel = stepFuelLoad(
              car.fuel,
              car.physics.throttleValue,
              car.physics.isBoosting,
              fixedDt,
              this.race.totalLaps
            );
          }

          if (car.physics.lastCollisionStrength > 0.08) {
            this.particles.emitSparks(car.physics.lastCollisionX, car.physics.y, car.physics.lastCollisionZ, 7);
            if (car.config.isPlayer) {
              this.chaseCam.addTrauma(car.physics.lastCollisionStrength * 0.65);
              this.audio.playCollision(car.physics.lastCollisionStrength);
            }
          }

          if (this.phase === 'racing') {
            this.race.penalties.updateTrackLimits(car, this.race.totalRaceTime, this.race.emitToast);

            const fx = Math.sin(car.physics.heading);
            const fz = Math.cos(car.physics.heading);
            const event = this.checkpoints.update(
              car.progress,
              info.t,
              fx,
              fz,
              info.tx,
              info.tz,
              car.physics.speed,
              this.race.totalRaceTime
            );
            const finishedNow = this.race.processCheckpointEvent(car, event);
            if (event.completedLap && car.config.isPlayer && this.gameMode === 'time_trial' && car.lastLapTime !== null) {
              this.timeTrialGhost.finishLap(this.circuitId, car.lastLapTime);
              this.timeTrialGhost.startRecordingLap();
            }
            if (event.completedLap && this.gameMode === 'elimination') {
              const lapNum = car.lapTimes.length;
              if (lapNum > this.modeEngine.lastEliminationLap) {
                this.modeEngine.lastEliminationLap = lapNum;
                const active = this.cachedStandings.filter((s) => !this.modeEngine.eliminatedIds.has(s.id));
                const lastPlace = active[active.length - 1];
                if (lastPlace && active.length > 1) {
                  this.modeEngine.eliminatedIds.add(lastPlace.id);
                  this.broadcast.triggerBanner('ELIMINATED', `${lastPlace.code} OUT`, `Lap ${lapNum} elimination`, 'red', 3.2);
                }
              }
            }
            if (finishedNow) {
              this.race.freezeResults(this.cars, this.track.totalLength);
              this.ambientDirector?.triggerFinishCelebration();
              this.ambientAudio.playCrowdRoar();
              this.logAiPerformanceReport();
              this.phase = 'finished';
              this.syncBodyDataset();
              this.pushHudSnapshot();
            }
          }
        }

        if (this.phase === 'racing') {
          for (let i = 0; i < this.cars.length; i++) {
            for (let j = i + 1; j < this.cars.length; j++) {
              const carA = this.cars[i];
              const carB = this.cars[j];
              const hit = this.collisions.resolvePair(
                carA.physics,
                carB.physics,
                carA.config.id,
                carB.config.id,
                this.race.totalRaceTime,
                true
              );
              if (hit.collided && hit.strength > 0.05) {
                this.particles.emitSparks(hit.cx, carA.physics.y, hit.cz, 10);
                carA.collisionCount += 1;
                carB.collisionCount += 1;
                if (carA.config.isPlayer || carB.config.isPlayer) {
                  this.chaseCam.addTrauma(hit.strength * 0.72);
                  this.audio.playCollision(hit.strength);
                  if (this.raceEvents.enableYellowFlags && hit.strength > 0.45 && this.modeEngine.yellowFlagTimer <= 0) {
                    this.modeEngine.triggerYellowFlag(this.raceEvents.enableSafetyCar);
                    this.broadcast.triggerBanner(
                      this.raceEvents.enableSafetyCar ? 'SAFETY CAR' : 'YELLOW FLAG',
                      'Incident on track',
                      'Reduce speed in sector',
                      'amber',
                      3.2
                    );
                    this.broadcast.triggerRadio('ENGINEER', 'Yellow flag ahead — keep it clean.');
                  }
                }
                if (hit.aggressorSide === -1) {
                  this.race.penalties.recordRearCollisionPenalty(carA, carB, this.race.totalRaceTime, this.race.emitToast);
                } else if (hit.aggressorSide === 1) {
                  this.race.penalties.recordRearCollisionPenalty(carB, carA, this.race.totalRaceTime, this.race.emitToast);
                }
              }
            }
          }
        }
      }
    }

    if (substeps >= maxSubsteps && this.accumulator > fixedDt * 2) {
      this.accumulator = 0;
    }

    const alpha = Math.min(1, this.accumulator / fixedDt);
    const nightLightsOn = CONFIG.timeOfDay[this.timeOfDay].lightsOn;
    for (const car of this.cars) {
      car.syncVisuals(alpha, this.elapsedSeconds, nightLightsOn);
    }

    this.skidEmitTimer += dt;
    if (this.skidEmitTimer >= 0.032) {
      this.skidEmitTimer = 0;
      for (const car of this.cars) {
        const p = car.physics;
        if (p.isDrifting || (p.speed > 14 && (p.surface === 'grass' || p.surface === 'gravel'))) {
          const rx = Math.cos(p.heading);
          const rz = -Math.sin(p.heading);
          const fx = Math.sin(p.heading);
          const fz = Math.cos(p.heading);
          const rearX = p.x - fx * 1.62;
          const rearZ = p.z - fz * 1.62;

          this.particles.emitSmoke(rearX + rx * 0.85, p.y, rearZ + rz * 0.85, p.vx, p.vz, p.surface === 'gravel' ? 1.1 : 0.8);
          this.particles.emitSmoke(rearX - rx * 0.85, p.y, rearZ - rz * 0.85, p.vx, p.vz, p.surface === 'gravel' ? 1.1 : 0.8);

          if (p.surface === 'asphalt' && p.isDrifting) {
            this.particles.placeSkidMark(rearX + rx * 0.85, p.y, rearZ + rz * 0.85, p.heading);
            this.particles.placeSkidMark(rearX - rx * 0.85, p.y, rearZ - rz * 0.85, p.heading);
          }
        }
        // Front-wheel lock-up smoke during AI late-braking mistakes
        if (car.aiLockup && p.speed > 18) {
          const rx = Math.cos(p.heading);
          const rz = -Math.sin(p.heading);
          const fx = Math.sin(p.heading);
          const fz = Math.cos(p.heading);
          const frontX = p.x + fx * 1.48;
          const frontZ = p.z + fz * 1.48;
          this.particles.emitSmoke(frontX + rx * 0.82, p.y, frontZ + rz * 0.82, p.vx, p.vz, 0.9);
          this.particles.emitSmoke(frontX - rx * 0.82, p.y, frontZ - rz * 0.82, p.vx, p.vz, 0.9);
          if (p.surface === 'asphalt') {
            this.particles.placeSkidMark(frontX + rx * 0.82, p.y, frontZ + rz * 0.82, p.heading);
            this.particles.placeSkidMark(frontX - rx * 0.82, p.y, frontZ - rz * 0.82, p.heading);
          }
        }
      }
    }

    const cp = this.chaseCam.camera.position;
    this.particles.update(dt, cp.x, cp.y, cp.z);

    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.standingsTimer += dt;
      if (this.standingsTimer >= 1 / 15) {
        const sDt = this.standingsTimer;
        this.standingsTimer = 0;
        this.cachedStandings = this.race.computeStandings(this.cars, this.track.totalLength, sDt);
      }
    }

    const p = this.playerCar.physics;
    this.audio.update(
      p.rpmRatio,
      p.throttleValue,
      p.isDrifting && this.phase === 'racing',
      p.isBoosting && this.phase === 'racing',
      this.phase === 'racing' || this.phase === 'countdown'
    );
  }

  private pushHudSnapshot(): void {
    const p = this.playerCar?.physics;
    const speedKmh = Math.round(Math.abs(p?.forwardSpeed ?? 0) * 3.6);
    const throttlePct = Math.round((p?.throttleValue ?? 0) * 100);
    const brakePct = Math.round((p?.brakeValue ?? 0) * 100);

    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.telemetryHistory.push({
        t: Number(this.race.totalRaceTime.toFixed(1)),
        speed: speedKmh,
        throttle: throttlePct,
        brake: brakePct,
      });
      if (this.telemetryHistory.length > MAX_TELEMETRY_SAMPLES) {
        this.telemetryHistory.shift();
      }
    }

    const standings =
      this.phase === 'finished' ? this.race.finishedSnapshot : this.cachedStandings;
    const playerStanding = standings.find((s) => s.isPlayer);
    const lapDisplay = Math.min(this.race.totalLaps, (this.playerCar?.lapTimes.length ?? 0) + 1);

    let lapDelta: number | null = null;
    if (this.playerCar?.bestLapTime !== null && this.playerCar?.lastLapTime !== null && this.playerCar) {
      lapDelta = this.playerCar.lastLapTime - this.playerCar.bestLapTime;
    }

    const offTrack =
      this.phase === 'racing' &&
      (p?.surface === 'grass' || p?.surface === 'gravel');

    const perf: PerfStats = {
      fps: Math.round(this.currentFps),
      frameMs: Math.round(this.currentFrameMs * 10) / 10,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      ambientActors: this.ambientDirector?.getActiveActorCount() ?? 0,
      gpuName: this.gpuName,
      gpuTier: this.gpuTier,
      showOverlay: this.showPerfOverlay,
      suggestLowerQuality: this.suggestLowerQuality,
    };

    const pIdx = standings.findIndex((s) => s.isPlayer);
    const aheadEntry = pIdx > 0 ? standings[pIdx - 1] : null;
    const behindEntry = pIdx >= 0 && pIdx < standings.length - 1 ? standings[pIdx + 1] : null;
    const gapAheadSec = aheadEntry && playerStanding ? Math.max(0, playerStanding.intervalSeconds) : null;
    const gapBehindSec = behindEntry ? Math.max(0, behindEntry.intervalSeconds) : null;
    const inBattle =
      this.phase === 'racing' &&
      ((gapAheadSec !== null && gapAheadSec < 1.1) || (gapBehindSec !== null && gapBehindSec < 1.1));
    const bestGhost = this.timeTrialGhost.getBestTime();
    const ghostDeltaSeconds =
      this.gameMode === 'time_trial' && bestGhost !== null && this.playerCar?.lastLapTime !== null
        ? this.playerCar.lastLapTime - bestGhost
        : null;

    this.onHudUpdate({
      phase: this.phase,
      loadingProgress: this.loadingProgress,
      loadingStage: this.loadingStage,

      speedKmh,
      gear: p?.gear ?? 1,
      rpm: Math.round(p?.rpm ?? CONFIG.vehicle.minRpm),
      maxRpm: CONFIG.vehicle.maxRpm,
      rpmRatio: p?.rpmRatio ?? 0,
      throttlePct,
      brakePct,
      boostEnergy: p?.boostEnergy ?? 1,
      isBoosting: p?.isBoosting ?? false,
      isHandbraking: p?.isHandbraking ?? false,
      isDrsActive: p?.isDrsActive ?? false,
      drsAvailable: this.playerCar?.drsAvailable ?? false,
      slipstreamActive: this.playerCar?.slipstreamActive ?? false,
      surface: p?.surface ?? 'asphalt',
      telemetry: this.telemetryHistory.slice(),

      countdownLights: this.race.countdownLights,
      showGo: this.race.showGo,
      position: playerStanding?.position ?? (this.getPlayerGridSlotIndex() + 1),
      totalCars: this.cars.length || CONFIG.drivers.length,
      lap: lapDisplay,
      totalLaps: this.race.totalLaps,
      totalTime: this.race.totalRaceTime,
      currentLapTime: this.phase === 'racing' ? this.race.totalRaceTime - (this.playerCar?.lapStartTime ?? 0) : 0,
      lastLapTime: this.playerCar?.lastLapTime ?? null,
      bestLapTime: this.playerCar?.bestLapTime ?? null,
      lapDelta,
      sectorStates: this.playerCar ? [...this.playerCar.sectorStates] : ['none', 'none', 'none'],
      activeSector: this.playerCar?.progress.currentSector ?? 0,
      standings,
      trackWarnings: this.playerCar ? this.race.penalties.getWarnings(this.playerCar.config.id) : 0,
      penaltySeconds: this.playerCar ? this.race.penalties.getPenaltySeconds(this.playerCar.config.id) : 0,
      toasts: this.race.getToasts(),

      wrongWay: this.phase === 'racing' && (this.playerCar?.progress.wrongWay ?? false),
      offTrack,
      bannerText: this.race.banner?.text ?? null,
      bannerTone: this.race.banner?.tone ?? null,

      cameraMode: this.chaseCam.mode,
      graphicsQuality: this.graphicsQuality,
      timeOfDay: this.timeOfDay,
      difficulty: this.difficulty,
      gridPreference: this.gridPreference,
      aiDebugEnabled: this.aiDebug?.isVisible() ?? false,
      muted: this.audio.isMuted(),

      weatherMode: this.weatherMode,
      weatherPhase: this.weather.phase,
      rainIntensity: this.weather.rainIntensity,
      trackWetness: this.weather.trackWetness,
      tyreCompound: this.playerCar?.tyreCompound ?? this.startingCompound,
      tyreWear: Math.round(this.playerCar?.tyreWear ?? 100),
      fuel: Math.round(this.playerCar?.fuel ?? 100),
      pitRequested: this.playerCar?.pitRequested ?? false,
      targetCompound: this.playerCar?.targetCompound ?? this.startingCompound,
      pitTimer: this.playerCar?.pitTimer ?? 0,
      pitSequence: this.f1Pit.getSnapshot(),
      inPitWindow: this.playerCar ? isInPitWindow(this.playerCar.physics.trackT) : false,
      startingCompound: this.startingCompound,

      minimapCars: this.cars.map((c) => ({
        id: c.config.id,
        x: c.physics.x,
        z: c.physics.z,
        heading: c.physics.heading,
        color: c.config.primaryColor,
        isPlayer: c.config.isPlayer,
      })),
      results: this.race.finishedSnapshot,
      loggedCollisionCount: this.collisions.log.length,
      perf,
      inputMonitorVisible: this.showInputMonitor,
      inputMonitorRows: this.showInputMonitor ? this.getInputMonitorRows() : [],
      circuitId: this.circuitId,
      gameMode: this.gameMode,
      arcadeRules: this.arcadeRules,
      raceEvents: this.raceEvents,
      ambientSettings: this.ambientSettings,
      ambientVolume: this.ambientAudio.getVolume(),
      paMuted: this.broadcast.paMuted,
      broadcastBanner: this.broadcast.banner,
      broadcastRadio: this.broadcast.radio,
      overtakeReplayFrames: this.broadcast.lastOvertakeReplay,
      gapAheadSec,
      gapBehindSec,
      inBattle,
      driftScore: Math.round(this.modeEngine.driftScore),
      driftCombo: this.modeEngine.driftCombo,
      driftAngleDeg: this.modeEngine.driftAngleDeg,
      slipstreamMeter: this.modeEngine.slipstreamMeter,
      eliminatedIds: Array.from(this.modeEngine.eliminatedIds),
      yellowFlagActive: this.modeEngine.yellowFlagTimer > 0,
      safetyCarActive: this.modeEngine.safetyCarTimer > 0,
      ghostDeltaSeconds,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.detach();
    this.audio.dispose();
    this.ambientAudio.dispose();

    if (this.ambientDirector) {
      this.scene.remove(this.ambientDirector.group);
      this.ambientDirector.dispose();
      this.ambientDirector = null;
    }
    if (this.ghostMesh) {
      this.scene.remove(this.ghostMesh);
      this.ghostMesh.geometry.dispose();
      (this.ghostMesh.material as THREE.Material).dispose();
      this.ghostMesh = null;
    }
    this.aiDebug?.dispose();
    this.rainOverlay?.dispose();
    this.postProcessor?.dispose();
    this.particles?.dispose();
    this.carFactory?.dispose();
    this.sunFlareTex.dispose();
    this.sunFlareMat.dispose();
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
    this.envRenderTarget?.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
