import type { DifficultyLevel } from '../types';

export interface DifficultyConfig {
  label: string;
  /** Global AI pace multiplier (applied on top of driver personality pace). */
  paceScale: number;
  /** Multiplier for realistic mistake chance (late braking, missed apex, rare spin). */
  mistakeScale: number;
  /** Multiplier for overtaking/defending aggression. */
  aggressionScale: number;
  /** Reaction time multiplier (higher = slower to react). */
  reactionScale: number;
  /** Defensive inside-cover skill multiplier. */
  defenseScale: number;
  /** Maximum mild rubber-banding pace boost/slow (0 = disabled). */
  rubberBandMax: number;
}

export const AI_CONFIG = {
  /** Fixed rate for high-level AI decisions (Hz). Physics still runs at CONFIG.fixedDt (120 Hz). */
  decisionHz: 30,

  /** Selectable race options on the intro screen. */
  lapOptions: [3, 5, 8] as readonly number[],
  gridOptions: ['front', 'middle', 'back'] as const,

  /** Difficulty presets persisted in localStorage. */
  difficulties: {
    rookie: {
      label: 'Rookie',
      paceScale: 0.89,
      mistakeScale: 1.9,
      aggressionScale: 0.65,
      reactionScale: 1.45,
      defenseScale: 0.55,
      rubberBandMax: 0.03,
    },
    pro: {
      label: 'Pro',
      paceScale: 0.96,
      mistakeScale: 1.0,
      aggressionScale: 1.0,
      reactionScale: 1.0,
      defenseScale: 0.88,
      rubberBandMax: 0.025,
    },
    legend: {
      label: 'Legend',
      paceScale: 1.025,
      mistakeScale: 0.42,
      aggressionScale: 1.25,
      reactionScale: 0.72,
      defenseScale: 1.12,
      rubberBandMax: 0.0, // Disabled on Legend for pure fair racing
    },
  } as Record<DifficultyLevel, DifficultyConfig>,

  /** Racing line geometry & speed profile precomputation. */
  racingLine: {
    /** Maximum lateral offset used from track centerline (keeps tyres on track edge / kerbs). */
    maxLateralOffset: 5.55,
    /** Curvature threshold above which cars actively seek apex clipping. */
    apexCurvatureThreshold: 0.0045,
    /** Smoothing kernel radius (in spline samples) to keep line drivable. */
    smoothRadius: 14,
    /** Baseline lateral grip budget (m/s^2) used to compute cornering v_max along the line. */
    baseCornerGrip: 24.8,
    /** Speed-dependent downforce grip factor matching VehiclePhysics feel. */
    downforceFactor: 0.0041,
    /** Conservative braking deceleration limit (m/s^2) for backward speed pass. */
    brakingDecelBudget: 35.0,
    /** Acceleration budget (m/s^2) for forward speed pass. */
    accelBudget: 24.5,
    /** Offset applied when blending onto inside/outside/defensive lines (m). */
    altLineOffset: 3.1,
    /** Maximum lateral blend speed (m/s) so cars never snap sideways. */
    maxLateralBlendRate: 4.8,
  },

  /** Pure-pursuit steering & PID-style speed controller. */
  controller: {
    minLookahead: 11.5,
    maxLookahead: 30.0,
    lookaheadSpeedScale: 0.27,
    steerKp: 2.35,
    speedKp: 0.19,
    speedKi: 0.015,
    speedKd: 0.045,
    /** Maximum speed error (m/s) before full braking triggers. */
    brakeThreshold: -2.4,
    /** Traction-aware throttle cap when steering hard out of tight corners. */
    exitTractionSteerStart: 0.11,
    exitTractionMinThrottle: 0.42,
    /** Base cooldown between realistic driving mistakes per car (seconds). */
    mistakeCooldownSeconds: 8.5,
    /** First-lap Turn 1 caution window (seconds after lights out). */
    lapOneCautionSeconds: 10.5,
  },

  /** Overtaking, defending, slipstream, and DRS-style overtaking aid. */
  overtake: {
    /** Cone detection distance ahead (m). */
    detectRange: 38.0,
    /** Cone half-width check (m) for following/slipstream. */
    coneHalfWidth: 3.2,
    /** Distance behind car ahead to enter PREPARE_OVERTAKE (m). */
    prepareRange: 26.0,
    /** Distance behind car ahead to commit to OVERTAKING (m). */
    commitRange: 17.0,
    /** Longitudinal overlap threshold considered "alongside" (m). */
    alongsideRange: 4.6,
    /** Minimum lateral spacing kept between side-by-side cars (m). */
    sideBySideSpacing: 2.55,
    /** Forward distance from defender to attacker to trigger one-move defense (m). */
    defendRange: 24.0,
    /** Maximum lateral distance from centerline during inside defense (m). */
    defendMaxOffset: 3.6,
    /** Slipstream cone length (m) and max top-speed/accel drag relief. */
    slipstreamRange: 28.0,
    slipstreamHalfWidth: 2.4,
    slipstreamSpeedBonus: 4.4,
    /** DRS-style overtaking aid flag & parameters. */
    enableDrsAid: true,
    drsGapSeconds: 1.0,
    drsSpeedBonus: 6.2,
    drsCurvatureLimit: 0.0042,
  },

  /** OBB collision & impulse physics tuning. */
  collision: {
    /** Effective car OBB half-extents (m). Slightly tighter than visual wingtips for fair side-by-side racing. */
    halfWidth: 0.96,
    halfLength: 2.38,
    restitution: 0.24,
    tangentialFriction: 0.32,
    /** Maximum angular impulse kick per collision (rad/s) to prevent crazy spinning. */
    maxAngularImpulse: 2.4,
    /** Speed-loss multiplier applied to colliding cars. */
    speedRetention: 0.93,
    /** Minimum closing speed (m/s) to trigger collision log & penalty evaluation. */
    minLogClosingSpeed: 4.5,
    /** High rear-end closing speed threshold (m/s) causing rear aggressor penalty. */
    penaltyClosingSpeed: 10.5,
    /** Sub-step wall check threshold (m/s) so cars never tunnel at 300+ km/h. */
    wallSubstepSpeed: 55.0,
  },

  /** Light motorsport penalty system. */
  penalties: {
    /** Warnings granted before receiving a time penalty. */
    warningsBeforePenalty: 3,
    /** Time penalty added per 3 track-limits warnings (seconds). */
    trackLimitPenaltySeconds: 5.0,
    /** Time penalty for causing a high-speed rear collision (seconds). */
    collisionPenaltySeconds: 5.0,
    /** Grace period between track-limits warnings for the same car (seconds). */
    warningCooldownSeconds: 3.5,
    /** Extra margin beyond white line edge before all 4 wheels are considered off-track (m). */
    fourWheelsMargin: 0.85,
  },

  /** Maximum number of live toasts shown on the HUD. */
  maxToasts: 3,
} as const;
