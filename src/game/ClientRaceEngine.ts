import * as THREE from 'three';
import { AmbientDirector } from './ambient/AmbientDirector';
import { DEFAULT_AMBIENT_SETTINGS } from './ambient/types';
import { CONFIG } from './config';
import type { PartyInitPayload, PartySnapshotPayload } from './party/protocol';
import type { CircuitId } from './track/circuits';
import { TrackGenerator } from './track/TrackGenerator';
import { buildTrackMesh, type StartLightRefs, type TrackBuildResult } from './track/TrackMesh';
import type { TimeOfDay } from './types';
import { CarModelFactory, type CarVisualRefs } from './vehicle/CarModel';

export interface ClientDiagnostics {
  worldProgress: number;
  worldStatus: string;
  webglAvailable: boolean;
  webglVersion: string;
  rendererWidth: number;
  rendererHeight: number;
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio: number;
  maxTextureSize: number;
  fps: number;
  qualityPreset: string;
  ownCarId: string;
  ownCarInSnapshot: boolean;
  snapshotsPerSec: number;
  lastSnapshotAgeMs: number | null;
  lastError: string | null;
}

export interface ClientRaceEngineCallbacks {
  onError: (message: string, stack?: string) => void;
  onInfo?: (message: string) => void;
  onDiagnostics?: (diag: ClientDiagnostics) => void;
  onReady?: () => void;
}

interface ClientCarActor {
  carIdx: number;
  carId: string;
  visual: CarVisualRefs;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetHeading: number;
  curX: number;
  curY: number;
  curZ: number;
  curHeading: number;
  steer: number;
  speed: number;
  brake: boolean;
  boost: boolean;
  drs: boolean;
  wheelSpin: number;
  hasPose: boolean;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function clampCanvasTextureSize(tex: THREE.Texture, maxAllowed: number): void {
  const img = tex.image as HTMLCanvasElement | undefined;
  if (!img || typeof img.width !== 'number' || typeof img.height !== 'number') return;
  if (img.width <= maxAllowed && img.height <= maxAllowed) return;
  const scale = Math.min(maxAllowed / img.width, maxAllowed / img.height);
  const w = Math.max(1, Math.floor(img.width * scale));
  const h = Math.max(1, Math.floor(img.height * scale));
  const resized = document.createElement('canvas');
  resized.width = w;
  resized.height = h;
  const ctx = resized.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, w, h);
    tex.image = resized;
    tex.needsUpdate = true;
  }
}

function makeSimpleSkyDome(maxSize: number, tod: TimeOfDay): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  tex: THREE.CanvasTexture;
} {
  const preset = CONFIG.timeOfDay[tod] ?? CONFIG.timeOfDay.midday;
  const size = Math.min(512, Math.max(128, maxSize));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = Math.max(128, Math.floor(size * 0.5));
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  const stops = preset.skyStops;
  stops.forEach((c, i) => grad.addColorStop(i / Math.max(1, stops.length - 1), c));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;

  const geo = new THREE.SphereGeometry(1200, 20, 12);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, geo, mat, tex };
}

function detectWebGLVersion(canvas: HTMLCanvasElement): { available: boolean; version: string; gl: WebGLRenderingContext | WebGL2RenderingContext | null } {
  try {
    const gl2 = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (gl2) return { available: true, version: 'WebGL 2', gl: gl2 };
  } catch {
    // Fall back to WebGL 1 probe
  }
  try {
    const gl1 = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' })
      || (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (gl1) return { available: true, version: 'WebGL 1', gl: gl1 };
  } catch {
    // Unavailable
  }
  return { available: false, version: 'none', gl: null };
}

/**
 * Lightweight mobile-safe 3D WebGL client renderer for Party Mode "Phone Screens".
 * Reuses TrackGenerator, buildTrackMesh, and CarModelFactory while disabling
 * HDR/float targets, PMREM, EffectComposer, shadows, and heavy scenery.
 *
 * When safeMode=true (?safe=1), renders ONLY sky dome + track + own car.
 */
export class ClientRaceEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: ClientRaceEngineCallbacks;
  private readonly safeMode: boolean;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private track: TrackGenerator | null = null;
  private trackBuilt: TrackBuildResult | null = null;
  private startLights: StartLightRefs | null = null;
  private carFactory: CarModelFactory | null = null;
  private ambientDirector: AmbientDirector | null = null;
  private ambientSeed = 2026;
  private circuitId: CircuitId = 'apex_gp';
  private sharedClock = 0;
  private skyDispose: (() => void) | null = null;
  private groundDispose: (() => void) | null = null;
  private actors = new Map<number, ClientCarActor>();
  private resizeObserver: ResizeObserver | null = null;

  private initPayload: PartyInitPayload | null = null;
  private ownCarId = 'player';
  private ownCarIdx = 0;
  private ownCarInSnapshot = false;
  private phase = 'title';
  private timeOfDay: TimeOfDay = 'midday';
  private lastError: string | null = null;
  private worldProgress = 0;
  private worldStatus = 'initializing';
  private webglAvailable = false;
  private webglVersion = 'none';
  private maxTextureSize = 0;
  private cssWidth = 0;
  private cssHeight = 0;
  private rendererWidth = 0;
  private rendererHeight = 0;
  private effectiveDpr = 1;

  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private elapsedSeconds = 0;
  private fpsSamples: number[] = [];
  private fps = 0;
  private snapshotTimestamps: number[] = [];
  private lastSnapshotAtMs: number | null = null;
  private diagTimer = 0;
  private camInitialized = false;
  private fallbackWarned = false;

  private readonly _desiredCamPos = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _currentLook = new THREE.Vector3();

  constructor(container: HTMLElement, safeMode: boolean, callbacks: ClientRaceEngineCallbacks) {
    this.container = container;
    this.safeMode = safeMode;
    this.callbacks = callbacks;

    this.initRendererAndWorld();
  }

  private recordError(prefix: string, err: unknown): void {
    const message = err instanceof Error ? `${prefix}: ${err.message}` : `${prefix}: ${String(err)}`;
    const stack = err instanceof Error ? err.stack : undefined;
    this.lastError = message;
    this.worldStatus = 'error';
    this.callbacks.onError(message, stack);
    this.emitDiagnostics();
  }

  private initRendererAndWorld(): void {
    try {
      this.worldStatus = 'creating canvas';
      this.worldProgress = 0.08;
      this.emitDiagnostics();

      const canvas = document.createElement('canvas');
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.touchAction = 'none';
      this.container.appendChild(canvas);

      const probed = detectWebGLVersion(canvas);
      this.webglAvailable = probed.available;
      this.webglVersion = probed.version;
      if (!probed.available || !probed.gl) {
        throw new Error('WebGL context unavailable on this device/browser');
      }

      this.maxTextureSize = Number(probed.gl.getParameter(probed.gl.MAX_TEXTURE_SIZE)) || 1024;
      const phoneTexLimit = Math.min(2048, this.maxTextureSize);

      this.renderer = new THREE.WebGLRenderer({
        canvas,
        context: probed.gl,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: false,
        preserveDrawingBuffer: false,
      });
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping; // Avoid heavy tone mapping / float target assumptions on mobile
      this.renderer.shadowMap.enabled = false;
      this.effectiveDpr = Math.min(window.devicePixelRatio || 1, CONFIG.graphics.phone.maxPixelRatio);
      this.renderer.setPixelRatio(this.effectiveDpr);

      canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

      this.scene = new THREE.Scene();
      const tod = CONFIG.timeOfDay[this.timeOfDay];
      this.scene.background = new THREE.Color(tod.bgColor);
      this.scene.fog = new THREE.FogExp2(tod.fogColor, tod.fogDensity * 0.75);

      const { w, h } = this.measureSize();
      this.camera = new THREE.PerspectiveCamera(CONFIG.camera.baseFov + 4, w / Math.max(1, h), 0.35, 1600);
      this.applyCanvasSize();

      // Strictly 2 simple lights (no shadows, no PMREMGenerator, no HDR targets)
      this.hemiLight = new THREE.HemisphereLight(tod.hemiSky, tod.hemiGround, 1.25);
      this.scene.add(this.hemiLight);
      this.sunLight = new THREE.DirectionalLight(tod.sunColor, 1.9);
      this.sunLight.position.set(tod.sunPos[0], tod.sunPos[1], tod.sunPos[2]);
      this.sunLight.castShadow = false;
      this.scene.add(this.sunLight);

      // Sky dome with clamped canvas texture
      this.worldStatus = 'building sky';
      this.worldProgress = 0.22;
      const sky = makeSimpleSkyDome(Math.min(1024, phoneTexLimit), this.timeOfDay);
      this.scene.add(sky.mesh);
      this.skyDispose = () => {
        this.scene?.remove(sky.mesh);
        sky.geo.dispose();
        sky.mat.dispose();
        sky.tex.dispose();
      };

      // Circuit spline + track mesh (no heavy scenery!)
      this.worldStatus = 'building track';
      this.worldProgress = 0.45;
      this.emitDiagnostics();
      this.track = new TrackGenerator(600, this.circuitId);
      const trackBuilt = buildTrackMesh(this.track, 1);
      // Clamp every procedural texture strictly to phoneTexLimit (<= 2048 & <= MAX_TEXTURE_SIZE)
      for (const tex of trackBuilt.disposables.textures) {
        clampCanvasTextureSize(tex, phoneTexLimit);
        tex.anisotropy = 1;
      }
      this.trackBuilt = trackBuilt;
      this.startLights = trackBuilt.startLights;
      this.scene.add(trackBuilt.group);

      // Deterministic AmbientDirector budgeted for phones (skipped in ?safe=1)
      if (!this.safeMode) {
        this.ambientDirector = new AmbientDirector(
          this.track,
          this.ambientSeed,
          'phone',
          DEFAULT_AMBIENT_SETTINGS
        );
        this.scene.add(this.ambientDirector.group);
      }

      // Lightweight ground plane only when NOT in safe mode
      if (!this.safeMode) {
        const gGeo = new THREE.PlaneGeometry(2400, 2400);
        const gMat = new THREE.MeshLambertMaterial({ color: 0x2f4e2a });
        const ground = new THREE.Mesh(gGeo, gMat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.25;
        this.scene.add(ground);
        this.groundDispose = () => {
          gGeo.dispose();
          gMat.dispose();
        };
      }

      // Cars (in SAFE MODE render ONLY the own car; otherwise all 8 cars)
      this.worldStatus = 'building cars';
      this.worldProgress = 0.78;
      this.emitDiagnostics();
      this.carFactory = new CarModelFactory();
      this.spawnActors();

      // Default camera placed behind own grid car facing down the track (NEVER at origin)
      this.snapCameraToFallbackGrid();

      // Watch layout / resize / mobile orientation changes
      window.addEventListener('resize', this.handleResize);
      window.addEventListener('orientationchange', this.handleOrientationChange);
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.applyCanvasSize());
        this.resizeObserver.observe(this.container);
      }
      // Run one extra deferred size sync after mobile browser chrome settles
      window.setTimeout(() => this.applyCanvasSize(), 150);

      this.worldProgress = 1.0;
      this.worldStatus = 'ready';
      this.callbacks.onInfo?.(
        `ClientRaceEngine ready (${this.webglVersion}, maxTex=${this.maxTextureSize}, safe=${this.safeMode})`
      );
      this.emitDiagnostics();
      // Defer onReady slightly so callers finish storing the engine ref first
      queueMicrotask(() => {
        if (!this.disposed) this.callbacks.onReady?.();
      });

      // Start render loop immediately (even before first snapshot arrives)
      this.lastFrameMs = performance.now();
      this.frameId = requestAnimationFrame(this.tick);
    } catch (err) {
      this.recordError('World/renderer init failed', err);
    }
  }

  private spawnActors(): void {
    if (!this.scene || !this.track || !this.carFactory) return;
    // Clear existing actors if re-initializing on new init payload (e.g. safe mode slot update)
    for (const actor of this.actors.values()) {
      this.scene.remove(actor.visual.root);
    }
    this.actors.clear();

    const targetDrivers = this.safeMode
      ? [CONFIG.drivers[this.ownCarIdx] ?? CONFIG.drivers[0]]
      : CONFIG.drivers;

    targetDrivers.forEach((driver, listIdx) => {
      const driverIdx = CONFIG.drivers.findIndex((d) => d.id === driver.id);
      const gridSlot = driverIdx >= 0 ? driverIdx : listIdx;
      const distBack = CONFIG.race.gridStartOffsetMeters + gridSlot * CONFIG.race.gridRowSpacing;
      const tSlot = 1 - distBack / this.track!.totalLength;
      const col = gridSlot % 2 === 0 ? -CONFIG.race.gridColumnOffset : CONFIG.race.gridColumnOffset;
      const pt = this.track!.getPointAt(tSlot, col, 0);
      const heading = Math.atan2(pt.sample.tx, pt.sample.tz);

      const visual = this.carFactory!.buildCar(driver);
      visual.root.position.set(pt.x, pt.y, pt.z);
      visual.root.rotation.y = heading;
      this.scene!.add(visual.root);

      const idxKey = driverIdx >= 0 ? driverIdx : 0;
      this.actors.set(idxKey, {
        carIdx: idxKey,
        carId: driver.id,
        visual,
        targetX: pt.x,
        targetY: pt.y,
        targetZ: pt.z,
        targetHeading: heading,
        curX: pt.x,
        curY: pt.y,
        curZ: pt.z,
        curHeading: heading,
        steer: 0,
        speed: 0,
        brake: false,
        boost: false,
        drs: false,
        wheelSpin: 0,
        hasPose: false,
      });
    });
  }

  private getFollowActor(): ClientCarActor | null {
    const exact = this.actors.get(this.ownCarIdx);
    if (exact) return exact;
    const byId = Array.from(this.actors.values()).find((a) => a.carId === this.ownCarId);
    if (byId) return byId;
    if (!this.fallbackWarned) {
      this.fallbackWarned = true;
      this.recordError('Own car lookup', new Error(`carId=${this.ownCarId} idx=${this.ownCarIdx} not found; falling back to car 0`));
    }
    return this.actors.get(0) ?? Array.from(this.actors.values())[0] ?? null;
  }

  private snapCameraToFallbackGrid(): void {
    if (!this.camera) return;
    const actor = this.getFollowActor();
    if (!actor) return;
    const fx = Math.sin(actor.curHeading);
    const fz = Math.cos(actor.curHeading);
    this.camera.position.set(
      actor.curX - fx * 8.6,
      actor.curY + 3.25,
      actor.curZ - fz * 8.6
    );
    this._currentLook.set(actor.curX + fx * 12, actor.curY + 1.1, actor.curZ + fz * 12);
    this.camera.lookAt(this._currentLook);
    this.camera.updateProjectionMatrix();
    this.camInitialized = true;
  }

  applyInit(init: PartyInitPayload): void {
    this.initPayload = init;
    this.ownCarId = init.carId;
    const resolvedIdx = CONFIG.drivers.findIndex((d) => d.id === init.carId);
    this.ownCarIdx = resolvedIdx >= 0 ? resolvedIdx : (init.carIdx >= 0 ? init.carIdx : 0);
    this.phase = init.phase || 'title';
    this.fallbackWarned = false;
    if (typeof init.ambientSeed === 'number') this.ambientSeed = init.ambientSeed;
    if (init.circuitId && init.circuitId !== this.circuitId && this.scene && !this.safeMode) {
      this.circuitId = init.circuitId as CircuitId;
      // Rebuild track & deterministic ambient director to match host circuit
      this.track = new TrackGenerator(600, this.circuitId);
      if (this.trackBuilt) {
        this.scene.remove(this.trackBuilt.group);
        this.trackBuilt.disposables.geometries.forEach((g) => g.dispose());
        this.trackBuilt.disposables.materials.forEach((m) => m.dispose());
        this.trackBuilt.disposables.textures.forEach((t) => t.dispose());
      }
      const nextTrack = buildTrackMesh(this.track, 1);
      const phoneTexLimit = Math.min(2048, this.maxTextureSize || 1024);
      for (const tex of nextTrack.disposables.textures) {
        clampCanvasTextureSize(tex, phoneTexLimit);
        tex.anisotropy = 1;
      }
      this.trackBuilt = nextTrack;
      this.startLights = nextTrack.startLights;
      this.scene.add(nextTrack.group);
      if (this.ambientDirector) {
        this.scene.remove(this.ambientDirector.group);
        this.ambientDirector.dispose();
      }
      this.ambientDirector = new AmbientDirector(
        this.track,
        this.ambientSeed,
        'phone',
        DEFAULT_AMBIENT_SETTINGS
      );
      this.scene.add(this.ambientDirector.group);
    }

    if (init.timeOfDay === 'midday' || init.timeOfDay === 'golden' || init.timeOfDay === 'sunset' || init.timeOfDay === 'night') {
      this.applyTimeOfDay(init.timeOfDay);
    }
    if (this.safeMode) {
      // Ensure the single rendered car in safe mode is this phone's own car
      this.spawnActors();
    }
    this.snapCameraToFallbackGrid();
    this.emitDiagnostics();
  }

  private applyTimeOfDay(tod: TimeOfDay): void {
    if (this.timeOfDay === tod && this.skyDispose) return;
    this.timeOfDay = tod;
    const preset = CONFIG.timeOfDay[tod] ?? CONFIG.timeOfDay.midday;
    if (this.scene) {
      (this.scene.background as THREE.Color).setHex(preset.bgColor);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(preset.fogColor);
        this.scene.fog.density = preset.fogDensity * 0.75;
      }
      if (this.skyDispose) {
        this.skyDispose();
        this.skyDispose = null;
      }
      const sky = makeSimpleSkyDome(Math.min(1024, this.maxTextureSize || 1024), tod);
      this.scene.add(sky.mesh);
      this.skyDispose = () => {
        this.scene?.remove(sky.mesh);
        sky.geo.dispose();
        sky.mat.dispose();
        sky.tex.dispose();
      };
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(preset.hemiSky);
      this.hemiLight.groundColor.setHex(preset.hemiGround);
      this.hemiLight.intensity = tod === 'night' ? 0.95 : 1.25;
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(preset.sunColor);
      this.sunLight.intensity = tod === 'night' ? 0.85 : 1.9;
      this.sunLight.position.set(preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]);
    }
    this.trackBuilt?.setNightLights(preset.lightsOn);
  }

  applySnapshot(snap: PartySnapshotPayload): void {
    const now = performance.now();
    this.lastSnapshotAtMs = now;
    this.snapshotTimestamps.push(now);
    const cutoff = now - 2000;
    while (this.snapshotTimestamps.length > 0 && this.snapshotTimestamps[0] < cutoff) {
      this.snapshotTimestamps.shift();
    }

    this.phase = snap.phase || this.phase;
    if (typeof snap.t === 'number' && Number.isFinite(snap.t)) {
      this.sharedClock = snap.t;
    }
    if (
      snap.tod !== this.timeOfDay &&
      (snap.tod === 'midday' || snap.tod === 'golden' || snap.tod === 'sunset' || snap.tod === 'night')
    ) {
      this.applyTimeOfDay(snap.tod);
    }
    if (this.startLights) {
      this.startLights.lamps.forEach((mat, idx) => {
        mat.emissiveIntensity = idx < snap.lights ? 3.2 : 0.0;
        mat.color.setHex(idx < snap.lights ? 0xff3b3b : 0x2a0808);
      });
    }

    let foundOwn = false;
    for (const tuple of snap.cars) {
      const [idx, x, y, z, heading, speed, _gear, steer, brake01, boost01, drs01] = tuple;
      if (idx === this.ownCarIdx) foundOwn = true;
      const actor = this.actors.get(idx);
      if (!actor) continue;
      actor.targetX = x;
      actor.targetY = y;
      actor.targetZ = z;
      actor.targetHeading = heading;
      actor.speed = speed;
      actor.steer = steer;
      actor.brake = brake01 > 0;
      actor.boost = boost01 > 0;
      actor.drs = drs01 > 0;
      if (!actor.hasPose) {
        actor.curX = x;
        actor.curY = y;
        actor.curZ = z;
        actor.curHeading = heading;
        actor.hasPose = true;
      }
    }
    this.ownCarInSnapshot = foundOwn;
  }

  private measureSize(): { w: number; h: number } {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || window.innerWidth || 320));
    const h = Math.max(1, Math.floor(rect.height || window.innerHeight || 240));
    return { w, h };
  }

  private applyCanvasSize(): void {
    if (!this.renderer || !this.camera) return;
    const { w, h } = this.measureSize();
    this.cssWidth = w;
    this.cssHeight = h;
    this.effectiveDpr = Math.min(window.devicePixelRatio || 1, CONFIG.graphics.phone.maxPixelRatio);
    this.renderer.setPixelRatio(this.effectiveDpr);
    this.renderer.setSize(w, h, false);
    this.rendererWidth = this.renderer.domElement.width;
    this.rendererHeight = this.renderer.domElement.height;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private handleResize = (): void => {
    this.applyCanvasSize();
  };

  private handleOrientationChange = (): void => {
    this.applyCanvasSize();
    window.setTimeout(() => this.applyCanvasSize(), 120);
    window.setTimeout(() => this.applyCanvasSize(), 350);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.recordError('WebGL', new Error('webglcontextlost event fired'));
  };

  private handleContextRestored = (): void => {
    this.callbacks.onInfo?.('WebGL context restored');
    this.applyCanvasSize();
  };

  private tick = (): void => {
    if (this.disposed) return;
    this.frameId = requestAnimationFrame(this.tick);

    try {
      const now = performance.now();
      const rawDt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.elapsedSeconds += dt;

      if (rawDt > 0.0005 && rawDt < 1.0) {
        this.fpsSamples.push(1 / rawDt);
        if (this.fpsSamples.length > 24) this.fpsSamples.shift();
        this.fps = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
      }

      // Smoothly interpolate all actors between host snapshots
      const alpha = 1 - Math.exp(-16 * dt);
      const nightLights = CONFIG.timeOfDay[this.timeOfDay].lightsOn;
      for (const actor of this.actors.values()) {
        actor.curX += (actor.targetX - actor.curX) * alpha;
        actor.curY += (actor.targetY - actor.curY) * alpha;
        actor.curZ += (actor.targetZ - actor.curZ) * alpha;
        actor.curHeading = lerpAngle(actor.curHeading, actor.targetHeading, alpha);
        actor.wheelSpin += actor.speed * dt * 2.7;

        actor.visual.root.position.set(actor.curX, actor.curY, actor.curZ);
        actor.visual.root.rotation.y = actor.curHeading;
        for (const fw of actor.visual.frontWheels) {
          fw.rotation.y = actor.steer * 0.42;
        }
        for (const wm of actor.visual.wheelMeshes) {
          wm.rotation.x = actor.wheelSpin;
        }
        actor.visual.drsFlap.rotation.x = actor.drs ? -1.15 : -0.22;
        actor.visual.boostFlame.visible = actor.boost;
        actor.visual.headlightGlow.visible = nightLights;
        actor.visual.rearLightMat.emissiveIntensity = actor.brake ? 3.2 : 0.8;
      }

      // Follow own car with smooth chase camera
      const follow = this.getFollowActor();
      if (this.camera && follow) {
        const fx = Math.sin(follow.curHeading);
        const fz = Math.cos(follow.curHeading);
        const speedNorm = Math.min(1, follow.speed / CONFIG.vehicle.maxSpeed);
        const back = this.phase === 'countdown' ? 9.0 : 7.8 + speedNorm * 0.8;
        const up = this.phase === 'countdown' ? 3.4 : 2.95 + speedNorm * 0.25;

        this._desiredCamPos.set(follow.curX - fx * back, follow.curY + up, follow.curZ - fz * back);
        this._desiredLook.set(follow.curX + fx * 11, follow.curY + 1.05, follow.curZ + fz * 11);
        if (!this.camInitialized) {
          this.camera.position.copy(this._desiredCamPos);
          this._currentLook.copy(this._desiredLook);
          this.camInitialized = true;
        } else {
          const kPos = 1 - Math.exp(-9.5 * dt);
          const kLook = 1 - Math.exp(-12 * dt);
          this.camera.position.lerp(this._desiredCamPos, kPos);
          this._currentLook.lerp(this._desiredLook, kLook);
        }
        if (this.camera.position.y < follow.curY + 0.85) {
          this.camera.position.y = follow.curY + 0.85;
        }
        this.camera.lookAt(this._currentLook);

        const targetFov = CONFIG.camera.baseFov + 4 + speedNorm * 11 + (follow.boost ? 6 : 0);
        const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
        if (Math.abs(nextFov - this.camera.fov) > 0.05) {
          this.camera.fov = nextFov;
          this.camera.updateProjectionMatrix();
        }
      }

      // Deterministic ambient director synced to shared host clock (zero extra network traffic)
      if (this.ambientDirector) {
        const carRefs = Array.from(this.actors.values()).map((a) => ({
          x: a.curX,
          z: a.curZ,
          speed: a.speed,
          heading: a.curHeading,
        }));
        this.ambientDirector.update(this.sharedClock || this.elapsedSeconds, dt, carRefs);
      }

      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      this.diagTimer += dt;
      if (this.diagTimer >= 0.25) {
        this.diagTimer = 0;
        this.emitDiagnostics();
      }
    } catch (err) {
      this.recordError('Render loop error', err);
      cancelAnimationFrame(this.frameId);
    }
  };

  getDiagnostics(): ClientDiagnostics {
    const now = performance.now();
    const snapsPerSec = Math.round((this.snapshotTimestamps.length / 2) * 10) / 10;
    const ageMs = this.lastSnapshotAtMs !== null ? Math.round(now - this.lastSnapshotAtMs) : null;
    return {
      worldProgress: this.worldProgress,
      worldStatus: this.worldStatus,
      webglAvailable: this.webglAvailable,
      webglVersion: this.webglVersion,
      rendererWidth: this.rendererWidth,
      rendererHeight: this.rendererHeight,
      cssWidth: this.cssWidth,
      cssHeight: this.cssHeight,
      devicePixelRatio: this.effectiveDpr,
      maxTextureSize: this.maxTextureSize,
      fps: this.fps,
      qualityPreset: this.safeMode ? 'safe' : 'phone',
      ownCarId: this.initPayload?.carId ?? this.ownCarId,
      ownCarInSnapshot: this.ownCarInSnapshot,
      snapshotsPerSec: snapsPerSec,
      lastSnapshotAgeMs: ageMs,
      lastError: this.lastError,
    };
  }

  private emitDiagnostics(): void {
    this.callbacks.onDiagnostics?.(this.getDiagnostics());
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.ambientDirector) {
      this.scene?.remove(this.ambientDirector.group);
      this.ambientDirector.dispose();
      this.ambientDirector = null;
    }
    this.skyDispose?.();
    this.groundDispose?.();
    if (this.trackBuilt) {
      this.trackBuilt.disposables.geometries.forEach((g) => g.dispose());
      this.trackBuilt.disposables.materials.forEach((m) => m.dispose());
      this.trackBuilt.disposables.textures.forEach((t) => t.dispose());
    }
    this.carFactory?.dispose();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
    this.actors.clear();
  }
}
