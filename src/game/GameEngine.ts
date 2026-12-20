import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AIDriver } from './ai/AIDriver';
import { ChaseCamera } from './camera/ChaseCamera';
import { CONFIG } from './config';
import { AudioEngine } from './effects/Audio';
import { ParticleSystem } from './effects/Particles';
import { InputManager } from './input/InputManager';
import { RaceManager } from './race/RaceManager';
import { CheckpointSystem } from './track/Checkpoints';
import { buildScenery } from './track/Scenery';
import { TrackGenerator } from './track/TrackGenerator';
import { buildTrackMesh, type StartLightRefs } from './track/TrackMesh';
import type { GamePhase, GraphicsQuality, HudSnapshot, StandingEntry } from './types';
import { CarModelFactory } from './vehicle/CarModel';
import { Vehicle } from './vehicle/Vehicle';
import { resolveCarCollision, stepVehiclePhysics } from './vehicle/VehiclePhysics';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly chaseCam: ChaseCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly input = new InputManager();
  private readonly aiDriver = new AIDriver();
  private readonly race = new RaceManager();
  private readonly audio = new AudioEngine();

  private track!: TrackGenerator;
  private checkpoints!: CheckpointSystem;
  private carFactory!: CarModelFactory;
  private particles!: ParticleSystem;
  private startLights: StartLightRefs | null = null;
  private cars: Vehicle[] = [];
  private playerCar!: Vehicle;

  private disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] } = {
    geometries: [],
    materials: [],
    textures: [],
  };

  private phase: GamePhase = 'loading';
  private graphicsQuality: GraphicsQuality = 'high';
  private loadingProgress = 0;
  private loadingStage = 'Initializing renderer';

  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private accumulator = 0;
  private elapsedSeconds = 0;
  private hudTimer = 0;
  private skidEmitTimer = 0;
  private cachedStandings: StandingEntry[] = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Horizon-matched atmospheric haze blending into sky dome
    this.scene.background = new THREE.Color(0x9dc7e8);
    this.scene.fog = new THREE.FogExp2(0xb2d2ea, 0.00095);

    this.chaseCam = new ChaseCamera(width / height);

    // Studio environment map via PMREMGenerator + RoomEnvironment for crisp glossy paint reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    // Warm key sun light + cool sky / rich turf hemisphere fill
    const hemi = new THREE.HemisphereLight(0x9bc8f0, 0x2a4520, 0.58);
    hemi.position.set(0, 120, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff0cf, 1.75);
    this.sunLight.position.set(95, 130, 75);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 360;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool rim fill light for crisp car separation
    const fillLight = new THREE.DirectionalLight(0x88b8ff, 0.35);
    fillLight.position.set(-80, 55, -90);
    this.scene.add(fillLight);

    // Wire race audio cues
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

  private async initWorld(): Promise<void> {
    const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 16));
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.setLoading(0.15, 'Building circuit spline');
    await yieldFrame();
    if (this.disposed) return;
    this.track = new TrackGenerator();
    this.checkpoints = new CheckpointSystem(this.track);

    this.setLoading(0.38, 'Generating track & asphalt textures');
    await yieldFrame();
    if (this.disposed) return;
    const trackBuilt = buildTrackMesh(this.track, maxAniso);
    this.scene.add(trackBuilt.group);
    this.startLights = trackBuilt.startLights;
    this.disposables.geometries.push(...trackBuilt.disposables.geometries);
    this.disposables.materials.push(...trackBuilt.disposables.materials);
    this.disposables.textures.push(...trackBuilt.disposables.textures);

    this.setLoading(0.62, 'Populating grandstands, pit lane & trees');
    await yieldFrame();
    if (this.disposed) return;
    const sceneryBuilt = buildScenery(this.track, maxAniso);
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

    this.particles = new ParticleSystem(true);
    this.scene.add(this.particles.group);

    this.setLoading(1.0, 'Ready');
    await yieldFrame();
    if (this.disposed) return;

    // Pre-warm shaders on GPU devices to avoid first-frame stutter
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

    // Immediately render the opening frame so the live sunlit circuit appears with the title screen
    this.chaseCam.update(this.phase, this.playerCar, this.track, 0.016, this.elapsedSeconds);
    this.renderer.render(this.scene, this.chaseCam.camera);

    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  private setLoading(progress: number, stage: string): void {
    this.loadingProgress = progress;
    this.loadingStage = stage;
    this.pushHudSnapshot();
  }

  private spawnGridCars(): void {
    // Assign grid order: AI cars fill P1..P3, player starts P4 by default (configurable)
    const drivers = CONFIG.drivers;
    const playerSlotIdx = CONFIG.race.playerGridSlot - 1;
    const ordered = drivers.filter((d) => !d.isPlayer);
    const playerCfg = drivers.find((d) => d.isPlayer)!;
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
    this.cachedStandings = this.race.computeStandings(this.cars, this.track.totalLength);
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
    // Re-use existing car meshes cleanly without page reload
    const drivers = CONFIG.drivers;
    const playerSlotIdx = CONFIG.race.playerGridSlot - 1;
    const orderedIds = drivers.filter((d) => !d.isPlayer).map((d) => d.id);
    orderedIds.splice(Math.min(orderedIds.length, Math.max(0, playerSlotIdx)), 0, 'player');

    orderedIds.forEach((id, slotIdx) => {
      const car = this.cars.find((c) => c.config.id === id);
      if (!car) return;
      const pose = this.getGridPose(slotIdx);
      car.reset(pose.x, pose.y, pose.z, pose.heading, pose.t, this.checkpoints.createInitialProgress(pose.t));
    });

    this.particles?.clearAll();
    this.race.reset();
    this.accumulator = 0;
    this.updateGantryLights(0);
    this.cachedStandings = this.race.computeStandings(this.cars, this.track.totalLength);
  }

  startRace(): void {
    if (!this.track || !this.playerCar) return;
    this.audio.unlock();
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
      this.syncBodyDataset();
      this.pushHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = this.race.totalRaceTime > 0 ? 'racing' : 'countdown';
      this.lastFrameMs = performance.now();
      this.input.clearAll();
      this.syncBodyDataset();
      this.pushHudSnapshot();
    }
  }

  goToMainMenu(): void {
    this.audio.silenceLoops();
    this.input.clearAll();
    this.resetGrid();
    this.phase = 'title';
    this.syncBodyDataset();
    this.pushHudSnapshot();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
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

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const high = quality === 'high';
    const enableShadows = high && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : high ? Math.min(window.devicePixelRatio || 1, 2) : 1
    );
    // Rebuild particle pool size cleanly
    if (this.particles) {
      this.scene.remove(this.particles.group);
      this.particles.dispose();
    }
    this.particles = new ParticleSystem(high);
    this.scene.add(this.particles.group);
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

  /**
   * Waits for CPU/SwiftShader WebGL draw to finish before scheduling the next tick,
   * preventing headless Chromium main-thread starvation.
   */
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

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), CONFIG.maxFrameDt);

    // Handle edge-triggered keys
    const edges = this.input.consumeEdges();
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

    // Update shadow frustum to follow player car tightly
    if (this.playerCar && !this.isSoftwareGl && this.graphicsQuality === 'high') {
      this.sunLight.position.set(
        this.playerCar.physics.x + 75,
        this.playerCar.physics.y + 115,
        this.playerCar.physics.z + 60
      );
      this.sunLight.target.position.set(
        this.playerCar.physics.x,
        this.playerCar.physics.y,
        this.playerCar.physics.z
      );
    }

    this.chaseCam.update(this.phase, this.playerCar, this.track, dt, this.elapsedSeconds);
    this.renderer.render(this.scene, this.chaseCam.camera);

    // Push React HUD updates at ~12 Hz only
    this.hudTimer += dt;
    if (this.hudTimer >= 1 / CONFIG.hudUpdateHz) {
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
        this.syncBodyDataset();
        this.pushHudSnapshot();
      }
    } else if (this.phase === 'racing') {
      this.race.updateActive(dt);
    }

    const controlsLocked = this.phase === 'countdown' || this.phase === 'title';
    const playerInput = this.input.readState();

    while (this.accumulator >= fixedDt) {
      this.accumulator -= fixedDt;

      // Capture previous transforms for interpolation
      for (const car of this.cars) {
        car.capturePrevState();
      }

      if (this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'finished') {
        for (const car of this.cars) {
          const info = this.track.getTrackInfo(car.physics.x, car.physics.z, car.physics.trackT);

          if (car.config.isPlayer) {
            if (this.phase === 'finished') {
              const ai = this.aiDriver.computeInput(car, this.cars, this.playerCar, this.track, this.elapsedSeconds, true);
              stepVehiclePhysics(car.physics, ai.input, fixedDt, info, ai.paceMultiplier, false);
            } else {
              stepVehiclePhysics(car.physics, playerInput, fixedDt, info, 1.0, controlsLocked);
            }
          } else {
            const isCooldown = this.phase === 'finished';
            const ai = this.aiDriver.computeInput(car, this.cars, this.playerCar, this.track, this.elapsedSeconds, isCooldown);
            stepVehiclePhysics(car.physics, ai.input, fixedDt, info, ai.paceMultiplier, controlsLocked);
            if (!controlsLocked) {
              this.aiDriver.checkStuckRecovery(car, this.track, fixedDt);
            }
          }

          // Sparks & sound on barrier impact
          if (car.physics.lastCollisionStrength > 0.08) {
            this.particles.emitSparks(car.physics.lastCollisionX, car.physics.y, car.physics.lastCollisionZ, 7);
            if (car.config.isPlayer) {
              this.chaseCam.addTrauma(car.physics.lastCollisionStrength * 0.65);
              this.audio.playCollision(car.physics.lastCollisionStrength);
            }
          }

          // Ordered checkpoint & lap updates
          if (this.phase === 'racing') {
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
            if (finishedNow) {
              this.race.freezeResults(this.cars, this.track.totalLength);
              this.phase = 'finished';
              this.syncBodyDataset();
              this.pushHudSnapshot();
            }
          }
        }

        // Car-to-car collision checks
        if (this.phase === 'racing') {
          for (let i = 0; i < this.cars.length; i++) {
            for (let j = i + 1; j < this.cars.length; j++) {
              const hit = resolveCarCollision(this.cars[i].physics, this.cars[j].physics);
              if (hit.strength > 0.05) {
                this.particles.emitSparks(hit.cx, this.cars[i].physics.y, hit.cz, 10);
                if (this.cars[i].config.isPlayer || this.cars[j].config.isPlayer) {
                  this.chaseCam.addTrauma(hit.strength * 0.72);
                  this.audio.playCollision(hit.strength);
                }
              }
            }
          }
        }
      }
    }

    // Interpolated visual sync
    const alpha = Math.min(1, this.accumulator / fixedDt);
    for (const car of this.cars) {
      car.syncVisuals(alpha, this.elapsedSeconds);
    }

    // Emit tyre smoke & skid marks during drifts / off-track dust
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

          this.particles.emitSmoke(rearX + rx * 0.85, p.y, rearZ + rz * 0.85, p.vx, p.vz, p.surface === 'gravel' ? 0.9 : 0.65);
          this.particles.emitSmoke(rearX - rx * 0.85, p.y, rearZ - rz * 0.85, p.vx, p.vz, p.surface === 'gravel' ? 0.9 : 0.65);

          if (p.surface === 'asphalt' && p.isDrifting) {
            this.particles.placeSkidMark(rearX + rx * 0.85, p.y, rearZ + rz * 0.85, p.heading);
            this.particles.placeSkidMark(rearX - rx * 0.85, p.y, rearZ - rz * 0.85, p.heading);
          }
        }
      }
    }

    this.particles.update(dt);

    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.cachedStandings = this.race.computeStandings(this.cars, this.track.totalLength);
    }

    // Audio updates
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
    const standings =
      this.phase === 'finished' ? this.race.finishedSnapshot : this.cachedStandings;
    const playerStanding = standings.find((s) => s.isPlayer);
    const lapDisplay = Math.min(CONFIG.race.totalLaps, (this.playerCar?.lapTimes.length ?? 0) + 1);

    let lapDelta: number | null = null;
    if (this.playerCar?.bestLapTime !== null && this.playerCar?.lastLapTime !== null && this.playerCar) {
      lapDelta = this.playerCar.lastLapTime - this.playerCar.bestLapTime;
    }

    const offTrack =
      this.phase === 'racing' &&
      (p?.surface === 'grass' || p?.surface === 'gravel');

    this.onHudUpdate({
      phase: this.phase,
      loadingProgress: this.loadingProgress,
      loadingStage: this.loadingStage,

      speedKmh: Math.round(Math.abs(p?.forwardSpeed ?? 0) * 3.6),
      gear: p?.gear ?? 1,
      rpm: Math.round(p?.rpm ?? CONFIG.vehicle.minRpm),
      maxRpm: CONFIG.vehicle.maxRpm,
      rpmRatio: p?.rpmRatio ?? 0,
      boostEnergy: p?.boostEnergy ?? 1,
      isBoosting: p?.isBoosting ?? false,
      isHandbraking: p?.isHandbraking ?? false,
      isDrsActive: p?.isDrsActive ?? false,
      surface: p?.surface ?? 'asphalt',

      countdownLights: this.race.countdownLights,
      showGo: this.race.showGo,
      position: playerStanding?.position ?? CONFIG.race.playerGridSlot,
      totalCars: this.cars.length || CONFIG.drivers.length,
      lap: lapDisplay,
      totalLaps: CONFIG.race.totalLaps,
      totalTime: this.race.totalRaceTime,
      currentLapTime: this.phase === 'racing' ? this.race.totalRaceTime - (this.playerCar?.lapStartTime ?? 0) : 0,
      lastLapTime: this.playerCar?.lastLapTime ?? null,
      bestLapTime: this.playerCar?.bestLapTime ?? null,
      lapDelta,
      sectorStates: this.playerCar ? [...this.playerCar.sectorStates] : ['none', 'none', 'none'],
      activeSector: this.playerCar?.progress.currentSector ?? 0,
      standings,

      wrongWay: this.phase === 'racing' && (this.playerCar?.progress.wrongWay ?? false),
      offTrack,
      bannerText: this.race.banner?.text ?? null,
      bannerTone: this.race.banner?.tone ?? null,

      cameraMode: this.chaseCam.mode,
      graphicsQuality: this.graphicsQuality,
      muted: this.audio.isMuted(),
      minimapCars: this.cars.map((c) => ({
        id: c.config.id,
        x: c.physics.x,
        z: c.physics.z,
        heading: c.physics.heading,
        color: c.config.primaryColor,
        isPlayer: c.config.isPlayer,
      })),
      results: this.race.finishedSnapshot,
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

    this.particles?.dispose();
    this.carFactory?.dispose();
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
