import { CONFIG } from '../config';
import type { TrackGenerator } from '../track/TrackGenerator';
import type { AIState, DifficultyLevel, InputState } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import { AI_CONFIG } from './aiConfig';
import { getDriverPersonality, type ScaledPersonality } from './AIPersonality';
import { OvertakeLogic, type OvertakeDecision } from './OvertakeLogic';
import type { RacingLine, RacingLineTarget } from './RacingLine';

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/** Deterministic Mulberry32 PRNG step returning [0, 1). */
function nextSeededRandom(state: { rngState: number }): number {
  let t = (state.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

interface DriverRuntimeState {
  decisionTimer: number;
  reactionTimer: number;
  mistakeCooldown: number;
  mistakeActiveTimer: number;
  mistakeKind: 'none' | 'wide' | 'lockup' | 'spin';
  mistakeLatBias: number;
  smoothedLatOffset: number;
  prevSpeedError: number;
  speedIntegral: number;
  pendingSteer: number;
  pendingThrottle: number;
  pendingBrake: number;
  lastDecision: OvertakeDecision;
  targetScratch: RacingLineTarget;
  noisePhase: number;
  lastRaceRank: number;
  rngState: number;
}

export interface AIDebugSample {
  id: string;
  code: string;
  state: AIState;
  carX: number;
  carY: number;
  carZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  speedKmh: number;
  targetKmh: number;
}

/**
 * Intelligent racing driver controller running high-level decisions at 30 Hz
 * while providing smooth pure-pursuit steering & PID throttle/brake every physics tick.
 * Uses the exact same VehiclePhysics as the player car.
 */
export class AIController {
  private readonly overtake = new OvertakeLogic();
  private readonly states = new Map<string, DriverRuntimeState>();
  private readonly personalities = new Map<string, ScaledPersonality>();
  private difficulty: DifficultyLevel = 'pro';
  private baseSeed = 20260401;

  constructor(private readonly racingLine: RacingLine) {}

  setSeed(seed: number): void {
    this.baseSeed = seed >>> 0;
    this.states.clear();
  }

  setDifficulty(difficulty: DifficultyLevel): void {
    this.difficulty = difficulty;
    this.personalities.clear();
  }

  resetAll(): void {
    this.states.clear();
    this.personalities.clear();
  }

  private getPersonality(car: Vehicle): ScaledPersonality {
    let p = this.personalities.get(car.config.id);
    if (!p) {
      p = getDriverPersonality(car.config.id, this.difficulty);
      this.personalities.set(car.config.id, p);
    }
    return p;
  }

  private getState(car: Vehicle): DriverRuntimeState {
    let st = this.states.get(car.config.id);
    if (!st) {
      st = {
        decisionTimer: (car.config.number % 5) * 0.006,
        reactionTimer: 0,
        mistakeCooldown: 4 + (car.config.number % 7) * 1.1,
        mistakeActiveTimer: 0,
        mistakeKind: 'none',
        mistakeLatBias: 0,
        smoothedLatOffset: 0,
        prevSpeedError: 0,
        speedIntegral: 0,
        pendingSteer: 0,
        pendingThrottle: 0,
        pendingBrake: 0,
        lastDecision: {
          state: 'FOLLOW',
          desiredLatOffset: 0,
          lateBrakeBias: 1,
          speedCapFactor: 1,
          slipstreamStrength: 0,
          drsAvailable: false,
          yieldApex: false,
          targetCode: null,
          overtakeSide: 0,
        },
        targetScratch: {
          x: 0,
          y: 0,
          z: 0,
          targetSpeed: 0,
          curvature: 0,
          baseLateral: 0,
          isBraking: false,
        },
        noisePhase: car.config.number * 1.93,
        lastRaceRank: 1,
        rngState: (this.baseSeed ^ Math.imul(car.config.number + 13, 0x9e3779b1)) >>> 0,
      };
      this.states.set(car.config.id, st);
    }
    return st;
  }

  /**
   * Computes racing control inputs obeying the exact same VehiclePhysics as the player.
   * Decisions run at AI_CONFIG.decisionHz (30 Hz) to minimize CPU cost and emulate reaction lag.
   */
  computeInput(
    car: Vehicle,
    allCars: Vehicle[],
    playerCar: Vehicle,
    track: TrackGenerator,
    dt: number,
    elapsedSeconds: number,
    raceTime: number,
    isCooldown: boolean,
    outInput: InputState,
    tyreGrip = 1.0
  ): { paceMultiplier: number; slipstreamStrength: number; drsAvailable: boolean } {
    const cfg = AI_CONFIG.controller;
    const diffCfg = AI_CONFIG.difficulties[this.difficulty];
    const personality = this.getPersonality(car);
    const st = this.getState(car);
    const decisionStep = 1 / AI_CONFIG.decisionHz;

    st.decisionTimer += dt;
    const shouldDecide = st.decisionTimer >= decisionStep;
    const decisionDt = shouldDecide ? st.decisionTimer : dt;

    if (shouldDecide) {
      st.decisionTimer = 0;
      const lapOneCaution = !isCooldown && raceTime < cfg.lapOneCautionSeconds;

      // 1. Tactical state & overtaking/defending decision
      this.overtake.decide(car, allCars, track, personality, lapOneCaution, st.lastDecision);
      car.aiState = st.lastDecision.state;
      car.aiTargetCode = st.lastDecision.targetCode;
      car.aiOvertakeSide = st.lastDecision.overtakeSide;
      car.slipstreamActive = st.lastDecision.slipstreamStrength > 0.08;
      car.drsAvailable = st.lastDecision.drsAvailable;

      // 2. Occasional realistic human-like mistakes (late brake/lockup, run wide, rare spin)
      if (!isCooldown && raceTime > 4.0) {
        if (st.mistakeActiveTimer > 0) {
          st.mistakeActiveTimer -= decisionDt;
          if (st.mistakeActiveTimer <= 0) {
            st.mistakeKind = 'none';
            st.mistakeLatBias = 0;
          }
        } else {
          st.mistakeCooldown -= decisionDt;
          if (st.mistakeCooldown <= 0 && st.lastDecision.state !== 'RECOVER') {
            st.mistakeCooldown = cfg.mistakeCooldownSeconds * (0.75 + nextSeededRandom(st) * 0.7);
            const roll = nextSeededRandom(st);
            if (roll < personality.effectiveMistakeChance * 0.35) {
              const sNow = track.getSampleAtT(car.physics.trackT);
              if (sNow.absCurvature > 0.008) {
                car.mistakeCount += 1;
                if (roll < personality.effectiveMistakeChance * 0.04 && car.physics.speed > 34) {
                  // Rare spin off-apex
                  st.mistakeKind = 'spin';
                  st.mistakeActiveTimer = 0.85;
                  st.mistakeLatBias = -Math.sign(sNow.curvature) * 3.8;
                } else if (roll < personality.effectiveMistakeChance * 0.19) {
                  // Minor brake lock-up with tyre smoke
                  st.mistakeKind = 'lockup';
                  st.mistakeActiveTimer = 0.65;
                  st.mistakeLatBias = -Math.sign(sNow.curvature) * 2.4;
                } else {
                  // Missed apex / run wide onto kerb
                  st.mistakeKind = 'wide';
                  st.mistakeActiveTimer = 0.95;
                  st.mistakeLatBias = -Math.sign(sNow.curvature) * 3.1;
                }
              }
            }
          }
        }
      }

      // 3. Smoothly blend lateral offset toward tactical line + subtle per-lap human noise
      const noiseLat = Math.sin(elapsedSeconds * 0.42 + st.noisePhase + car.progress.lap * 1.1) * (1 - personality.consistency) * 1.25;
      const desiredLat = st.lastDecision.desiredLatOffset + st.mistakeLatBias + noiseLat;
      const maxDeltaLat = AI_CONFIG.racingLine.maxLateralBlendRate * decisionDt;
      const latDiff = desiredLat - st.smoothedLatOffset;
      st.smoothedLatOffset += Math.max(-maxDeltaLat, Math.min(maxDeltaLat, latDiff));

      // 4. Pure-pursuit target point with speed-scaled lookahead
      const lookahead = Math.min(
        cfg.maxLookahead,
        Math.max(cfg.minLookahead, cfg.minLookahead + car.physics.speed * cfg.lookaheadSpeedScale)
      );
      this.racingLine.getTargetInto(
        car.physics.trackT,
        lookahead,
        st.smoothedLatOffset,
        personality.apexStyle,
        st.targetScratch
      );

      // Update debug target coords on car
      car.aiTargetX = st.targetScratch.x;
      car.aiTargetY = st.targetScratch.y;
      car.aiTargetZ = st.targetScratch.z;

      // Pure pursuit angle error
      const desiredHeading = Math.atan2(st.targetScratch.x - car.physics.x, st.targetScratch.z - car.physics.z);
      const angleErr = normalizeAngle(desiredHeading - car.physics.heading);
      st.pendingSteer = Math.max(-1, Math.min(1, angleErr * cfg.steerKp));

      // 5. Mild rubber-banding (disabled on Legend!)
      let pace = isCooldown ? 0.58 : personality.effectivePace;
      if (!isCooldown && !car.config.isPlayer && diffCfg.rubberBandMax > 0) {
        const progressGap = playerCar.progress.raceScore - car.progress.raceScore;
        const rb = Math.max(-diffCfg.rubberBandMax, Math.min(diffCfg.rubberBandMax, progressGap * 0.12));
        pace += rb;
      }

      // 6. PID-style speed control toward grip- & weather-adjusted cornering target speed
      const gripScale = Math.sqrt(Math.max(0.45, Math.min(1.12, tyreGrip)));
      let targetSpeed = isCooldown
        ? 36
        : st.targetScratch.targetSpeed * pace * st.lastDecision.speedCapFactor * personality.brakingOffset * gripScale;

      // Late-braking boost when alongside an opponent
      if (st.lastDecision.state === 'OVERTAKING' && !st.lastDecision.yieldApex) {
        targetSpeed *= st.lastDecision.lateBrakeBias;
      }
      if (st.mistakeKind === 'wide') {
        targetSpeed *= 1.07; // overshot entry slightly
      } else if (st.mistakeKind === 'lockup') {
        targetSpeed *= 0.88;
      }

      const speedErr = targetSpeed - car.physics.forwardSpeed;
      st.speedIntegral = Math.max(-25, Math.min(25, st.speedIntegral + speedErr * decisionDt));
      const speedDeriv = (speedErr - st.prevSpeedError) / Math.max(0.01, decisionDt);
      st.prevSpeedError = speedErr;
      const pidOut = speedErr * cfg.speedKp + st.speedIntegral * cfg.speedKi + speedDeriv * cfg.speedKd;

      car.aiTargetSpeedKmh = Math.round(targetSpeed * 3.6);
      const effDecel = Math.max(12, AI_CONFIG.racingLine.brakingDecelBudget * Math.max(0.55, tyreGrip));
      const excessSq = car.physics.forwardSpeed * car.physics.forwardSpeed - targetSpeed * targetSpeed;
      car.aiBrakeDistMeters = excessSq > 0 ? Math.min(120, excessSq / (2 * effDecel)) : 0;
      car.aiLockup = st.mistakeKind === 'lockup' && car.physics.speed > 18;

      // Continuous traction-aware throttle modulation exiting tight corners
      let throttleCmd = Math.max(0, Math.min(1, pidOut > -0.15 ? 0.55 + Math.max(0, pidOut) * 0.45 : 0));
      if (throttleCmd > 0 && Math.abs(angleErr) > cfg.exitTractionSteerStart && car.physics.speed < 48) {
        throttleCmd = Math.max(cfg.exitTractionMinThrottle, throttleCmd * (1 - Math.abs(angleErr) * 1.15));
      }
      let brakeCmd = 0;
      if (st.mistakeKind === 'lockup') {
        brakeCmd = 1;
      } else if (speedErr < cfg.brakeThreshold || pidOut < -0.55) {
        brakeCmd = Math.max(0.35, Math.min(1, (-speedErr) / 9.5));
      }

      // Soften response by driver reaction delay
      const blend = Math.min(1, decisionDt / personality.effectiveReactionTime);
      st.pendingThrottle += (throttleCmd - st.pendingThrottle) * blend;
      st.pendingBrake += (brakeCmd - st.pendingBrake) * blend;
    }

    const analogSteer = Math.abs(st.pendingSteer) > 0.008 ? st.pendingSteer : 0;
    const analogBrake = st.pendingBrake > 0.08 ? st.pendingBrake : 0;
    const analogThrottle = analogBrake < 0.25 && st.pendingThrottle > 0.05 ? st.pendingThrottle : 0;

    outInput.left = analogSteer > 0.04;
    outInput.right = analogSteer < -0.04;
    outInput.throttle = analogThrottle > 0.2;
    outInput.brake = analogBrake > 0.2;
    outInput.steerValue = analogSteer;
    outInput.throttleValue = analogThrottle;
    outInput.brakeValue = analogBrake;
    outInput.handbrake = st.mistakeKind === 'spin' && car.physics.speed > 20;
    outInput.boost =
      !isCooldown &&
      st.lastDecision.state === 'OVERTAKING' &&
      Math.abs(st.pendingSteer) < 0.16 &&
      car.physics.boostEnergy > 0.42 &&
      !st.targetScratch.isBraking;

    return {
      paceMultiplier: isCooldown ? 0.58 : personality.effectivePace,
      slipstreamStrength: st.lastDecision.slipstreamStrength,
      drsAvailable: st.lastDecision.drsAvailable,
    };
  }

  /**
   * Respawns stuck AI cars cleanly back on the racing line after stuckRespawnSeconds.
   */
  checkStuckRecovery(car: Vehicle, track: TrackGenerator, dt: number): void {
    if (car.config.isPlayer) return;
    if (car.physics.speed < CONFIG.ai.stuckSpeedThreshold) {
      car.stuckTimer += dt;
      if (car.stuckTimer >= CONFIG.ai.stuckRespawnSeconds) {
        const s = track.getSampleAtT(car.physics.trackT);
        const heading = Math.atan2(s.tx, s.tz);
        car.resetToPose(s.x, s.y, s.z, heading, s.t);
        const st = this.states.get(car.config.id);
        if (st) {
          st.mistakeKind = 'none';
          st.mistakeActiveTimer = 0;
          st.speedIntegral = 0;
        }
      }
    } else {
      car.stuckTimer = 0;
    }
  }
}
