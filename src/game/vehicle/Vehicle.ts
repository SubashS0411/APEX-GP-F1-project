import type { DriverConfig } from '../config';
import type { CarProgress } from '../track/Checkpoints';
import type { CarModelFactory, CarVisualRefs } from './CarModel';
import { createPhysicsState, type VehiclePhysicsState } from './VehiclePhysics';

export class Vehicle {
  readonly config: DriverConfig;
  readonly visual: CarVisualRefs;
  physics: VehiclePhysicsState;
  progress: CarProgress;

  /** Lap timing statistics */
  lapStartTime = 0;
  lastLapTime: number | null = null;
  bestLapTime: number | null = null;
  lapTimes: number[] = [];
  sectorStates: ('none' | 'green' | 'purple' | 'yellow')[] = ['none', 'none', 'none'];
  bestSectorTimes: (number | null)[] = [null, null, null];
  finished = false;
  finishTime: number | null = null;

  /** Interpolation snapshot for smooth 120Hz->60Hz rendering */
  prevX = 0;
  prevY = 0;
  prevZ = 0;
  prevHeading = 0;

  /** AI stuck-recovery timer */
  stuckTimer = 0;

  constructor(
    config: DriverConfig,
    factory: CarModelFactory,
    startX: number,
    startY: number,
    startZ: number,
    startHeading: number,
    startT: number,
    initialProgress: CarProgress
  ) {
    this.config = config;
    this.visual = factory.buildCar(config);
    this.physics = createPhysicsState(startX, startY, startZ, startHeading, startT);
    this.progress = initialProgress;
    this.capturePrevState();
    this.syncVisuals(1, 0);
  }

  capturePrevState(): void {
    this.prevX = this.physics.x;
    this.prevY = this.physics.y;
    this.prevZ = this.physics.z;
    this.prevHeading = this.physics.heading;
  }

  reset(x: number, y: number, z: number, heading: number, trackT: number, progress: CarProgress): void {
    this.physics = createPhysicsState(x, y, z, heading, trackT);
    this.progress = progress;
    this.lapStartTime = 0;
    this.lastLapTime = null;
    this.bestLapTime = null;
    this.lapTimes = [];
    this.sectorStates = ['none', 'none', 'none'];
    this.bestSectorTimes = [null, null, null];
    this.finished = false;
    this.finishTime = null;
    this.stuckTimer = 0;
    this.capturePrevState();
    this.syncVisuals(1, 0);
  }

  resetToPose(x: number, y: number, z: number, heading: number, trackT: number): void {
    this.physics.x = x;
    this.physics.y = y;
    this.physics.z = z;
    this.physics.vx = 0;
    this.physics.vz = 0;
    this.physics.heading = heading;
    this.physics.angularVelocity = 0;
    this.physics.speed = 0;
    this.physics.forwardSpeed = 0;
    this.physics.lateralSpeed = 0;
    this.physics.trackT = trackT;
    this.stuckTimer = 0;
    this.capturePrevState();
    this.syncVisuals(1, 0);
  }

  /**
   * Synchronizes Three.js car group with interpolated physics state.
   */
  syncVisuals(alpha: number, elapsedSeconds: number): void {
    const x = this.prevX + (this.physics.x - this.prevX) * alpha;
    const y = this.prevY + (this.physics.y - this.prevY) * alpha;
    const z = this.prevZ + (this.physics.z - this.prevZ) * alpha;

    // Shortest angle interpolation
    let dH = this.physics.heading - this.prevHeading;
    while (dH > Math.PI) dH -= Math.PI * 2;
    while (dH < -Math.PI) dH += Math.PI * 2;
    const heading = this.prevHeading + dH * alpha;

    this.visual.root.position.set(x, y, z);
    this.visual.root.rotation.y = heading;

    // Dynamic chassis pitch & roll
    this.visual.bodyGroup.rotation.x = this.physics.bodyPitch;
    this.visual.bodyGroup.rotation.z = this.physics.bodyRoll;

    // Steer front wheels & spin all 4
    for (const fw of this.visual.frontWheels) {
      fw.rotation.y = this.physics.steerAngle * 0.9;
    }
    for (const wm of this.visual.wheelMeshes) {
      wm.rotation.x = this.physics.wheelSpinAngle;
    }

    // DRS flap tilts flat when open
    this.visual.drsFlap.rotation.x = this.physics.isDrsActive ? -1.15 : -0.22;

    // Boost flame pulse
    if (this.physics.isBoosting) {
      this.visual.boostFlame.visible = true;
      const flick = 0.8 + Math.sin(elapsedSeconds * 55) * 0.25;
      this.visual.boostFlame.scale.set(1, flick, 1);
    } else {
      this.visual.boostFlame.visible = false;
    }

    // Blink rear ERS/rain light when braking or charging
    const braking = this.physics.brakeValue > 0.1;
    this.visual.rearLightMat.emissiveIntensity = braking
      ? 2.8
      : Math.sin(elapsedSeconds * 16) > 0.2
        ? 1.1
        : 0.25;
  }
}
