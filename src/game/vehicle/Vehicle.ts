import type { DriverConfig, TyreCompound } from '../config';
import type { CarProgress } from '../track/Checkpoints';
import type { AIState } from '../types';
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

  /** Stage 3 AI & Race Intelligence state (also clean hook for Stage 4 pit/tyre/fuel) */
  aiState: AIState = 'FOLLOW';
  aiDefenseCommitted = false;
  aiDefenseSide = 0;
  aiTargetX = 0;
  aiTargetY = 0;
  aiTargetZ = 0;
  aiTargetSpeedKmh = 0;
  aiTargetCode: string | null = null;
  aiOvertakeSide: -1 | 0 | 1 = 0;
  aiBrakeDistMeters = 0;
  slipstreamActive = false;
  drsAvailable = false;
  overtakeCount = 0;
  mistakeCount = 0;
  collisionCount = 0;
  aiLockup = false;

  /** Stage 4 Strategy state: tyres, fuel, and pit stops */
  tyreCompound: TyreCompound;
  tyreWear = 100;
  fuel = 100;
  pitStops = 0;
  pitRequested = false;
  targetCompound: TyreCompound;
  pitTimer = 0;
  pitCooldown = 0;

  /** Brake disc heat glow intensity (0..1) */
  private brakeHeat = 0;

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
    this.tyreCompound = config.compound;
    this.targetCompound = config.compound;
    this.visual = factory.buildCar(config);
    this.physics = createPhysicsState(startX, startY, startZ, startHeading, startT);
    this.progress = initialProgress;
    this.capturePrevState();
    this.syncVisuals(1, 0, false);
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
    this.aiState = 'FOLLOW';
    this.aiDefenseCommitted = false;
    this.aiDefenseSide = 0;
    this.aiTargetSpeedKmh = 0;
    this.aiTargetCode = null;
    this.aiOvertakeSide = 0;
    this.aiBrakeDistMeters = 0;
    this.slipstreamActive = false;
    this.drsAvailable = false;
    this.overtakeCount = 0;
    this.mistakeCount = 0;
    this.collisionCount = 0;
    this.aiLockup = false;
    this.tyreCompound = this.config.compound;
    this.targetCompound = this.config.compound;
    this.tyreWear = 100;
    this.fuel = 100;
    this.pitStops = 0;
    this.pitRequested = false;
    this.pitTimer = 0;
    this.pitCooldown = 0;
    this.brakeHeat = 0;
    this.stuckTimer = 0;
    this.capturePrevState();
    this.syncVisuals(1, 0, false);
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
    this.brakeHeat = 0;
    this.aiLockup = false;
    this.aiTargetCode = null;
    this.aiOvertakeSide = 0;
    this.aiBrakeDistMeters = 0;
    this.stuckTimer = 0;
    this.capturePrevState();
    this.syncVisuals(1, 0, false);
  }

  /**
   * Synchronizes Three.js car group with interpolated physics state.
   */
  syncVisuals(alpha: number, elapsedSeconds: number, nightLightsOn: boolean): void {
    const x = this.prevX + (this.physics.x - this.prevX) * alpha;
    const y = this.prevY + (this.physics.y - this.prevY) * alpha;
    const z = this.prevZ + (this.physics.z - this.prevZ) * alpha;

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

    // Headlights at Sunset/Night
    this.visual.headlightGlow.visible = nightLightsOn;
    this.visual.headlightMat.emissiveIntensity = nightLightsOn ? 3.2 : 0.2;

    // Brake disc glowing orange-red under heavy braking at speed
    const isHardBrake = this.physics.brakeValue > 0.2 && this.physics.speed > 12;
    const targetHeat = isHardBrake ? 1.0 : 0.0;
    this.brakeHeat += (targetHeat - this.brakeHeat) * (isHardBrake ? 0.18 : 0.04);
    this.visual.brakeDiscMat.emissiveIntensity = this.brakeHeat * 2.6;

    // Rear brake / rain light
    const braking = this.physics.brakeValue > 0.1;
    this.visual.rearLightMat.emissiveIntensity = braking
      ? 3.4
      : Math.sin(elapsedSeconds * 16) > 0.2
        ? (nightLightsOn ? 1.8 : 1.1)
        : 0.25;
  }
}
