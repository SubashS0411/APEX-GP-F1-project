import { CONFIG } from '../config';
import type { InputState, SurfaceType, TrackInfo } from '../types';

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  angularVelocity: number;
  steerAngle: number;
  throttleValue: number;
  brakeValue: number;
  speed: number;
  forwardSpeed: number;
  lateralSpeed: number;
  slipAngle: number;
  gear: number;
  rpm: number;
  rpmRatio: number;
  boostEnergy: number;
  isBoosting: boolean;
  isHandbraking: boolean;
  isDrifting: boolean;
  isDrsActive: boolean;
  surface: SurfaceType;
  wheelSpinAngle: number;
  bodyPitch: number;
  bodyRoll: number;
  surfaceShake: number;
  /** Emitted when hitting barrier or another car in this substep. */
  lastCollisionStrength: number;
  lastCollisionX: number;
  lastCollisionZ: number;
  trackT: number;
  lateralOffset: number;
}

export function createPhysicsState(x: number, y: number, z: number, heading: number, trackT: number): VehiclePhysicsState {
  return {
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    heading,
    angularVelocity: 0,
    steerAngle: 0,
    throttleValue: 0,
    brakeValue: 0,
    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    slipAngle: 0,
    gear: 1,
    rpm: CONFIG.vehicle.minRpm,
    rpmRatio: 0,
    boostEnergy: 1.0,
    isBoosting: false,
    isHandbraking: false,
    isDrifting: false,
    isDrsActive: false,
    surface: 'asphalt',
    wheelSpinAngle: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    surfaceShake: 0,
    lastCollisionStrength: 0,
    lastCollisionX: x,
    lastCollisionZ: z,
    trackT,
    lateralOffset: 0,
  };
}

/**
 * Computes auto 8-speed gear and RPM from forward speed (m/s).
 */
export function computeGearAndRpm(forwardSpeed: number): { gear: number; rpm: number; rpmRatio: number } {
  const speeds = CONFIG.vehicle.gearSpeeds;
  const absSpeed = Math.max(0, Math.abs(forwardSpeed));

  let gear = 1;
  for (let g = 1; g < speeds.length; g++) {
    if (absSpeed >= speeds[g - 1]) {
      gear = g;
    }
  }
  gear = Math.min(8, Math.max(1, gear));

  const lo = speeds[gear - 1];
  const hi = speeds[gear];
  const span = Math.max(1, hi - lo);
  const ratioInGear = Math.min(1, Math.max(0, (absSpeed - lo) / span));

  const minRpm = gear === 1 ? CONFIG.vehicle.minRpm : CONFIG.vehicle.minRpm + 2600;
  const rpm = minRpm + ratioInGear * (CONFIG.vehicle.maxRpm - minRpm);
  const rpmRatio = Math.min(1, Math.max(0, (rpm - CONFIG.vehicle.minRpm) / (CONFIG.vehicle.maxRpm - CONFIG.vehicle.minRpm)));
  return { gear, rpm, rpmRatio };
}

/**
 * Computes smooth speed-sensitive steering angle limit (radians).
 */
export function getMaxSteerAngle(speed: number): number {
  const cfg = CONFIG.vehicle;
  const t = 1 - Math.exp(-Math.max(0, speed) * cfg.steerSpeedFalloff);
  return cfg.maxSteerLowSpeed + (cfg.maxSteerHighSpeed - cfg.maxSteerLowSpeed) * t;
}

/**
 * Advances one vehicle by a fixed simulation step dt using a simplified bicycle model
 * with lateral grip limit, downforce, drifting, surface physics, boost, and barrier deflection.
 */
export interface AeroAssistOptions {
  /** Slipstream strength behind car ahead (0..1). */
  slipstreamStrength?: number;
  /** DRS overtaking aid active on straight within 1s gap. */
  drsActive?: boolean;
  /** Tyre compound + wear + weather lateral grip multiplier (default 1.0). */
  gripMultiplier?: number;
  /** Track wetness extra rolling drag (default 0). */
  wetDragBonus?: number;
}

export function stepVehiclePhysics(
  state: VehiclePhysicsState,
  input: InputState,
  dt: number,
  trackInfo: TrackInfo,
  paceMultiplier = 1.0,
  controlsLocked = false,
  aeroAssist?: AeroAssistOptions
): void {
  const cfg = CONFIG.vehicle;
  state.lastCollisionStrength = 0;

  // Update track state
  state.trackT = trackInfo.t;
  state.lateralOffset = trackInfo.lateralOffset;
  state.surface = trackInfo.surface;
  const surf = cfg.surfaces[state.surface];
  state.surfaceShake = surf.shake * Math.min(1, state.speed / 35);

  // Smooth elevation follow
  const elevLerp = 1 - Math.exp(-18 * dt);
  state.y += (trackInfo.py - state.y) * elevLerp;

  // Controls locked during pre-race countdown: allow engine rev feel without moving
  if (controlsLocked) {
    state.throttleValue = input.throttle ? Math.min(1, state.throttleValue + dt * 5) : Math.max(0, state.throttleValue - dt * 4);
    state.brakeValue = input.brake ? 1 : 0;
    state.vx = 0;
    state.vz = 0;
    state.speed = 0;
    state.forwardSpeed = 0;
    state.lateralSpeed = 0;
    state.gear = 1;
    state.rpm = cfg.minRpm + state.throttleValue * 5800;
    state.rpmRatio = (state.rpm - cfg.minRpm) / (cfg.maxRpm - cfg.minRpm);
    state.isBoosting = false;
    state.isHandbraking = false;
    state.isDrifting = false;
    state.isDrsActive = false;
    state.bodyPitch = 0;
    state.bodyRoll = 0;
    return;
  }

  // Throttle & brake ramping (honors optional continuous AI analog inputs)
  const targetThrottle =
    input.throttleValue !== undefined
      ? Math.max(0, Math.min(1, input.throttleValue))
      : input.throttle
        ? 1
        : 0;
  const throttleRate = targetThrottle > state.throttleValue ? cfg.throttleRamp : cfg.throttleRamp * 1.6;
  state.throttleValue += (targetThrottle - state.throttleValue) * Math.min(1, throttleRate * dt);
  state.brakeValue =
    input.brakeValue !== undefined
      ? Math.max(0, Math.min(1, input.brakeValue))
      : input.brake
        ? 1
        : 0;
  state.isHandbraking = input.handbrake;

  // Steering smoothing with speed sensitivity & instant counter-steer snap
  const rawSteer =
    input.steerValue !== undefined
      ? Math.max(-1, Math.min(1, input.steerValue))
      : (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const maxSteer = getMaxSteerAngle(state.speed);
  const targetSteer = rawSteer * maxSteer;
  const isCounterSteer =
    Math.abs(rawSteer) > 0.05 && Math.abs(state.steerAngle) > 0.02 && Math.sign(rawSteer) !== Math.sign(state.steerAngle);
  const baseSteerRate = Math.abs(rawSteer) > 0.01 ? cfg.steerInputRate : cfg.steerReturnRate;
  const steerRate = isCounterSteer ? baseSteerRate * 1.85 : baseSteerRate;
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, steerRate * dt);

  // Boost / ERS management
  const canBoost = input.boost && state.throttleValue > 0.35 && state.forwardSpeed > 8;
  if (canBoost && (state.isBoosting ? state.boostEnergy > 0.01 : state.boostEnergy >= cfg.boostMinToActivate)) {
    state.isBoosting = true;
    state.boostEnergy = Math.max(0, state.boostEnergy - cfg.boostDrainRate * dt);
  } else {
    state.isBoosting = false;
    state.boostEnergy = Math.min(1, state.boostEnergy + cfg.boostRechargeRate * dt);
  }

  // DRS visually activates at high speed on straights or while overtaking DRS is active
  const slipBonus = (aeroAssist?.slipstreamStrength ?? 0) * 4.4;
  const drsOvertakeBonus = aeroAssist?.drsActive ? 6.2 : 0;
  state.isDrsActive =
    Boolean(aeroAssist?.drsActive) ||
    (state.forwardSpeed > 56 && Math.abs(state.steerAngle) < 0.08 && !input.brake);

  // Car local basis vectors on XZ plane
  const fx = Math.sin(state.heading);
  const fz = Math.cos(state.heading);
  const rx = Math.cos(state.heading);
  const rz = -Math.sin(state.heading);

  // Project velocity onto forward and right axes
  let fwdVel = state.vx * fx + state.vz * fz;
  let latVel = state.vx * rx + state.vz * rz;

  // Longitudinal engine / brake force
  const effectiveMaxSpeed =
    (cfg.maxSpeed + (state.isBoosting ? cfg.boostMaxSpeedBonus : 0) + slipBonus + drsOvertakeBonus) *
    surf.speedCap *
    paceMultiplier;
  const speedFraction = Math.min(1, Math.max(0, fwdVel / Math.max(1, effectiveMaxSpeed)));

  let longAccel = 0;
  if (state.throttleValue > 0.01) {
    // Power falls smoothly toward top speed
    const powerCurve = Math.pow(Math.max(0, 1 - speedFraction * 0.92), 0.72);
    const enginePush = (cfg.engineAccel * paceMultiplier) * state.throttleValue * (0.35 + 0.65 * powerCurve);
    const boostPush = state.isBoosting ? cfg.boostAccelBonus : 0;
    longAccel += enginePush + boostPush;
  }

  if (state.brakeValue > 0) {
    if (fwdVel > 1.2) {
      longAccel -= cfg.brakeDecel * state.brakeValue;
    } else if (fwdVel > -cfg.maxReverseSpeed) {
      longAccel -= 21 * state.brakeValue;
    }
  }

  if (input.handbrake && Math.abs(fwdVel) > 1.5) {
    longAccel -= Math.sign(fwdVel) * cfg.handbrakeDrag;
  }

  // Rolling resistance + aerodynamic drag
  const wetDrag = 1 + (aeroAssist?.wetDragBonus ?? 0) * 0.14;
  const rollingDrag = (cfg.rollingResistance * surf.drag * wetDrag) * fwdVel;
  const aeroDrag = cfg.aeroDrag * fwdVel * Math.abs(fwdVel);
  longAccel -= rollingDrag + aeroDrag;

  fwdVel += longAccel * dt;

  // Soft speed cap enforcement
  if (fwdVel > effectiveMaxSpeed) {
    fwdVel += (effectiveMaxSpeed - fwdVel) * Math.min(1, 5.0 * dt);
  }
  if (fwdVel < -cfg.maxReverseSpeed) {
    fwdVel = -cfg.maxReverseSpeed;
  }

  // Downforce boosts available lateral grip at high speed; tyre wear/weather scales grip
  const tyreGrip = aeroAssist?.gripMultiplier ?? 1.0;
  const downforceBonus = cfg.downforceGripFactor * fwdVel * fwdVel;
  const gripBudget = (cfg.baseLateralGrip + downforceBonus) * surf.grip * tyreGrip;
  const rearGrip = gripBudget * (input.handbrake ? cfg.handbrakeRearGrip : cfg.rearGripMultiplier);

  // Bicycle-model angular turning rate
  let desiredYawRate = 0;
  if (Math.abs(fwdVel) > 0.35) {
    const dirSign = fwdVel >= 0 ? 1 : -1;
    // Slight low-speed responsiveness boost so tight hairpins feel crisp
    const bicycleRate = (Math.tan(state.steerAngle) * Math.abs(fwdVel)) / cfg.wheelbase;
    const maxYawFromGrip = (gripBudget / Math.max(8, Math.abs(fwdVel))) * 1.12;
    const handbrakeBoost = input.handbrake && Math.abs(fwdVel) > 8 ? 1.48 : 1.0;
    desiredYawRate = Math.max(-maxYawFromGrip * handbrakeBoost, Math.min(maxYawFromGrip * handbrakeBoost, bicycleRate)) * dirSign;
  }

  const yawLerp = input.handbrake ? 8.2 : 13.0;
  state.angularVelocity += (desiredYawRate - state.angularVelocity) * Math.min(1, yawLerp * dt);
  state.heading += state.angularVelocity * dt;

  // Update basis after yaw
  const nfx = Math.sin(state.heading);
  const nfz = Math.cos(state.heading);
  const nrx = Math.cos(state.heading);
  const nrz = -Math.sin(state.heading);

  // Lateral grip damping / slip model
  const latStiffness = input.handbrake ? 2.4 : 8.5 * surf.grip;
  const maxLatCorrection = rearGrip * dt;
  const desiredLatDelta = -latVel * Math.min(1, latStiffness * dt);
  const appliedLatDelta = Math.max(-maxLatCorrection, Math.min(maxLatCorrection, desiredLatDelta));
  latVel += appliedLatDelta;

  // Induce subtle tail-out drift on aggressive steering or handbrake
  if (input.handbrake && Math.abs(fwdVel) > 10 && Math.abs(rawSteer) > 0.1) {
    latVel += -rawSteer * Math.min(14, Math.abs(fwdVel) * 0.25) * dt * (1 - cfg.driftFactor + 0.5);
  }

  // Recombine velocity in world space (sub-stepped at 300+ km/h to prevent wall tunneling)
  state.vx = nfx * fwdVel + nrx * latVel;
  state.vz = nfz * fwdVel + nrz * latVel;
  const maxAllowedLat = CONFIG.track.barrierHalfWidth - 1.1;
  const substeps = Math.hypot(state.vx, state.vz) > 55 ? 2 : 1;
  const subDt = dt / substeps;
  let finalLat = 0;

  for (let s = 0; s < substeps; s++) {
    state.x += state.vx * subDt;
    state.z += state.vz * subDt;

    const gdx = state.x - trackInfo.px;
    const gdz = state.z - trackInfo.pz;
    const projectedLat = gdx * trackInfo.rx + gdz * trackInfo.rz;

    if (Math.abs(projectedLat) > maxAllowedLat) {
      const side = Math.sign(projectedLat);
      const excess = Math.abs(projectedLat) - maxAllowedLat;
      // Push car cleanly inside barrier along normal
      state.x -= trackInfo.rx * side * excess;
      state.z -= trackInfo.rz * side * excess;

      const vDotNormal = state.vx * trackInfo.rx * side + state.vz * trackInfo.rz * side;
      if (vDotNormal > 0) {
        const impact = vDotNormal;
        state.vx -= trackInfo.rx * side * (1 + cfg.barrierRestitution) * vDotNormal;
        state.vz -= trackInfo.rz * side * (1 + cfg.barrierRestitution) * vDotNormal;
        state.vx *= cfg.barrierSpeedLoss;
        state.vz *= cfg.barrierSpeedLoss;
        const strength = Math.min(1, impact / 22);
        if (strength > state.lastCollisionStrength) {
          state.lastCollisionStrength = strength;
          state.lastCollisionX = state.x + trackInfo.rx * side * 0.9;
          state.lastCollisionZ = state.z + trackInfo.rz * side * 0.9;
        }
      }
      finalLat = side * maxAllowedLat;
    } else {
      finalLat = projectedLat;
    }
  }
  state.lateralOffset = finalLat;

  // Update derived kinematics
  state.forwardSpeed = state.vx * nfx + state.vz * nfz;
  state.lateralSpeed = state.vx * nrx + state.vz * nrz;
  state.speed = Math.hypot(state.vx, state.vz);
  state.slipAngle = Math.atan2(state.lateralSpeed, Math.max(4, Math.abs(state.forwardSpeed)));
  state.isDrifting =
    state.speed > 11 && (Math.abs(state.slipAngle) > 0.16 || (input.handbrake && Math.abs(state.lateralSpeed) > 2.2));

  // Auto gear & RPM
  const gr = computeGearAndRpm(state.forwardSpeed);
  state.gear = gr.gear;
  state.rpm = gr.rpm;
  state.rpmRatio = gr.rpmRatio;

  // Visual wheel spin & suspension pitch/roll
  state.wheelSpinAngle += (state.forwardSpeed / 0.34) * dt;
  const targetPitch = Math.max(-0.045, Math.min(0.045, -longAccel * 0.0011));
  const targetRoll = Math.max(-0.06, Math.min(0.06, state.lateralSpeed * 0.0045 + rawSteer * 0.015 * speedFraction));
  state.bodyPitch += (targetPitch - state.bodyPitch) * Math.min(1, 10 * dt);
  state.bodyRoll += (targetRoll - state.bodyRoll) * Math.min(1, 10 * dt);
}

/**
 * Resolves car-to-car circle collision with small bounce and speed loss.
 * Returns collision strength (0 if no overlap) and contact point on XZ plane.
 */
export function resolveCarCollision(
  a: VehiclePhysicsState,
  b: VehiclePhysicsState
): { strength: number; cx: number; cz: number } {
  const minDist = CONFIG.vehicle.collisionRadius * 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist || distSq < 0.0001) {
    return { strength: 0, cx: 0, cz: 0 };
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;

  // Separate cars evenly
  a.x -= nx * overlap * 0.52;
  a.z -= nz * overlap * 0.52;
  b.x += nx * overlap * 0.52;
  b.z += nz * overlap * 0.52;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const velAlongNormal = rvx * nx + rvz * nz;

  let strength = 0;
  if (velAlongNormal < 0) {
    const impulse = -(1 + CONFIG.vehicle.carCollisionBounce) * velAlongNormal * 0.5;
    a.vx -= nx * impulse;
    a.vz -= nz * impulse;
    b.vx += nx * impulse;
    b.vz += nz * impulse;
    a.vx *= CONFIG.vehicle.carCollisionSpeedLoss;
    a.vz *= CONFIG.vehicle.carCollisionSpeedLoss;
    b.vx *= CONFIG.vehicle.carCollisionSpeedLoss;
    b.vz *= CONFIG.vehicle.carCollisionSpeedLoss;
    strength = Math.min(1, Math.abs(velAlongNormal) / 18);
  }

  return {
    strength,
    cx: (a.x + b.x) * 0.5,
    cz: (a.z + b.z) * 0.5,
  };
}
