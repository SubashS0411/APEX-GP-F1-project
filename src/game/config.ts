export type TyreCompound = 'S' | 'M' | 'H' | 'W';

export interface DriverConfig {
  id: string;
  name: string;
  code: string;
  team: string;
  number: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  helmetColor: string;
  compound: TyreCompound;
  isPlayer: boolean;
  /** Relative AI pace factor (1.0 = full theoretical potential). */
  aiSkill: number;
  /** Base racing-line lateral bias in meters. */
  aiLineBias: number;
  /** Frequency/severity of subtle braking or apex mistakes (0..1). */
  aiMistakeRate: number;
}

export const CONFIG = {
  /** Fixed simulation step in seconds (120 Hz). */
  fixedDt: 1 / 120,
  /** Maximum frame delta clamp to avoid tunneling after tab switch. */
  maxFrameDt: 0.05,
  /** Target HUD update push rate to React (Hz). */
  hudUpdateHz: 12,

  race: {
    totalLaps: 3,
    checkpointCount: 12,
    countdownLightInterval: 0.65,
    countdownGoHold: 0.9,
    /** Starting grid index for the player (1-based: 4 = P4 last row). */
    playerGridSlot: 4,
    gridRowSpacing: 8.5,
    gridColumnOffset: 3.1,
    /** Fraction along spline for start/finish line (0.0). */
    startFinishT: 0.0,
    /** Grid starts just behind the start/finish line. */
    gridStartOffsetMeters: 16,
  },

  track: {
    roadWidth: 14,
    kerbWidth: 1.45,
    /** Blue painted runoff strip / asphalt shoulder width. */
    runoffWidth: 4.5,
    /** Outer barrier distance from track centerline. */
    barrierHalfWidth: 12.2,
    /** Total flat grass/terrain corridor before hills/perimeter. */
    terrainMargin: 180,
    /** Lookup samples along the closed spline. */
    lookupSamples: 1000,
    /** Curvature threshold for automatic red/white or yellow/orange kerbs. */
    kerbCurvatureThreshold: 0.0085,
    /** Curvature threshold for heavy braking gravel traps. */
    gravelCurvatureThreshold: 0.0175,
    /** Height above road for tyre/concrete barriers. */
    barrierHeight: 1.25,
    /** Pit lane parallel range along main straight (spline t). */
    pitStartT: 0.88,
    pitEndT: 0.10,
    pitOffsetX: -18.5,
    pitWidth: 9.0,
  },

  vehicle: {
    /** Approximate 1 unit = 1 meter. Display top speed ~320 km/h (88.9 m/s). */
    maxSpeed: 89,
    maxReverseSpeed: 22,
    /** Boost/ERS extra top speed & acceleration multiplier. */
    boostMaxSpeedBonus: 11,
    boostAccelBonus: 16.5,
    boostDrainRate: 0.34,
    boostRechargeRate: 0.11,
    boostMinToActivate: 0.12,

    /** Engine acceleration force (m/s^2 at low speed). */
    engineAccel: 33.5,
    /** Throttle ramp-up speed (units/sec). */
    throttleRamp: 5.5,
    brakeDecel: 46,
    rollingResistance: 0.06,
    aeroDrag: 0.0033,
    downforceGripFactor: 0.0046,

    /** Base lateral friction limit (m/s^2) on asphalt. */
    baseLateralGrip: 33.0,
    /** Front vs rear grip balance; lower rear induces oversteer/drift. */
    rearGripMultiplier: 0.96,
    handbrakeRearGrip: 0.34,
    handbrakeDrag: 7.5,
    /** Drift slip factor controlling how smoothly tail kicks out. */
    driftFactor: 0.88,

    /** Steering geometry and speed-sensitivity (tuned for crisp turn-in & chicane snap). */
    maxSteerLowSpeed: 0.62,
    maxSteerHighSpeed: 0.175,
    steerSpeedFalloff: 0.027,
    steerInputRate: 10.5,
    steerReturnRate: 13.5,
    wheelbase: 3.4,

    /** Surface modifiers: [lateralGripMult, rollingDragMult, speedCapMult, shakeIntensity]. */
    surfaces: {
      asphalt: { grip: 1.0, drag: 1.0, speedCap: 1.0, shake: 0.0 },
      kerb: { grip: 0.92, drag: 1.06, speedCap: 0.99, shake: 0.38 },
      runoff: { grip: 0.82, drag: 1.25, speedCap: 0.94, shake: 0.06 },
      grass: { grip: 0.44, drag: 3.6, speedCap: 0.62, shake: 0.25 },
      gravel: { grip: 0.38, drag: 7.8, speedCap: 0.42, shake: 0.45 },
    },

    /** Collision bounds (approximate F1 car dimensions). */
    length: 5.1,
    width: 2.0,
    collisionRadius: 1.55,
    barrierRestitution: 0.26,
    barrierSpeedLoss: 0.84,
    carCollisionBounce: 0.45,
    carCollisionSpeedLoss: 0.9,

    /** Auto 8-speed gearbox thresholds in m/s. */
    gearSpeeds: [0, 18, 29, 40, 51, 62, 72, 81, 102],
    minRpm: 4200,
    maxRpm: 13200,
  },

  ai: {
    lookAheadShort: 16,
    lookAheadCurvature: 42,
    lookAheadBraking: 78,
    lateralGripBudget: 25.5,
    steeringGain: 2.25,
    avoidanceDistance: 13,
    avoidanceLateralOffset: 3.2,
    /** Mild rubber-banding range so pack stays competitive without unfair teleporting. */
    rubberBandMaxBoost: 0.045,
    rubberBandMaxSlow: 0.04,
    stuckSpeedThreshold: 2.2,
    stuckRespawnSeconds: 3.0,
    laneChangeSpeed: 1.8,
  },

  camera: {
    chaseOffsetBack: 8.1,
    chaseOffsetUp: 3.05,
    chaseLookAhead: 10.5,
    chasePosDamping: 8.5,
    chaseLookDamping: 11.5,
    chaseDriftSwing: 0.32,

    cockpitOffsetForward: -0.28,
    cockpitOffsetUp: 1.24,
    cockpitLookAhead: 26,

    baseFov: 58,
    maxSpeedFovBonus: 13,
    boostFovBonus: 7.5,
    fovDamping: 5.5,
  },

  drivers: [
    {
      id: 'player',
      name: 'V. ROSSI',
      code: 'ROS',
      team: 'SCUDERIA VELO',
      number: 16,
      primaryColor: '#D91A22',
      secondaryColor: '#F5F6F8',
      accentColor: '#FFD000',
      helmetColor: '#F7F7F7',
      compound: 'S',
      isPlayer: true,
      aiSkill: 1.0,
      aiLineBias: 0,
      aiMistakeRate: 0,
    },
    {
      id: 'ai-1',
      name: 'K. VANCE',
      code: 'VAN',
      team: 'AERO CYAN',
      number: 4,
      primaryColor: '#00A8C6',
      secondaryColor: '#121821',
      accentColor: '#00E5FF',
      helmetColor: '#00E5FF',
      compound: 'S',
      isPlayer: false,
      aiSkill: 0.965,
      aiLineBias: -1.1,
      aiMistakeRate: 0.14,
    },
    {
      id: 'ai-2',
      name: 'L. MORETTI',
      code: 'MOR',
      team: 'SOLARIS GP',
      number: 1,
      primaryColor: '#F2B705',
      secondaryColor: '#181E2B',
      accentColor: '#FFFFFF',
      helmetColor: '#1D2940',
      compound: 'M',
      isPlayer: false,
      aiSkill: 0.945,
      aiLineBias: 1.2,
      aiMistakeRate: 0.22,
    },
    {
      id: 'ai-3',
      name: 'E. LINDQVIST',
      code: 'LIN',
      team: 'NORD SILVER',
      number: 44,
      primaryColor: '#BFC7D1',
      secondaryColor: '#141B23',
      accentColor: '#00D2BE',
      helmetColor: '#11161D',
      compound: 'H',
      isPlayer: false,
      aiSkill: 0.92,
      aiLineBias: -0.4,
      aiMistakeRate: 0.28,
    },
    {
      id: 'ai-4',
      name: 'M. SATO',
      code: 'SAT',
      team: 'KAZE RACING',
      number: 22,
      primaryColor: '#FF5E1A',
      secondaryColor: '#141820',
      accentColor: '#FFD166',
      helmetColor: '#FF5E1A',
      compound: 'S',
      isPlayer: false,
      aiSkill: 0.978,
      aiLineBias: 0.6,
      aiMistakeRate: 0.19,
    },
    {
      id: 'ai-5',
      name: 'T. VERMEER',
      code: 'VER',
      team: 'COBALT GP',
      number: 10,
      primaryColor: '#2563EB',
      secondaryColor: '#F1F5F9',
      accentColor: '#38BDF8',
      helmetColor: '#F1F5F9',
      compound: 'M',
      isPlayer: false,
      aiSkill: 0.955,
      aiLineBias: -0.9,
      aiMistakeRate: 0.12,
    },
    {
      id: 'ai-6',
      name: 'A. PETROV',
      code: 'PET',
      team: 'EMERALD MOTOR',
      number: 18,
      primaryColor: '#10B981',
      secondaryColor: '#0F172A',
      accentColor: '#A7F3D0',
      helmetColor: '#064E3B',
      compound: 'M',
      isPlayer: false,
      aiSkill: 0.935,
      aiLineBias: 0.95,
      aiMistakeRate: 0.24,
    },
    {
      id: 'ai-7',
      name: 'R. ALMEIDA',
      code: 'ALM',
      team: 'VIOLET APEX',
      number: 7,
      primaryColor: '#8B5CF6',
      secondaryColor: '#18181B',
      accentColor: '#E879F9',
      helmetColor: '#DDD6FE',
      compound: 'H',
      isPlayer: false,
      aiSkill: 0.918,
      aiLineBias: -0.25,
      aiMistakeRate: 0.30,
    },
  ] as DriverConfig[],

  graphics: {
    phone: {
      shadowMapSize: 0,
      enableShadows: false,
      enablePostProcessing: false,
      crowdDensity: 0.0,
      treeScale: 0.0,
      smokeCapacity: 0,
      sparkCapacity: 0,
      skidCapacity: 0,
      maxPixelRatio: 1.5,
    },
    low: {
      shadowMapSize: 0,
      enableShadows: false,
      enablePostProcessing: false,
      crowdDensity: 0.25,
      treeScale: 0.35,
      smokeCapacity: 48,
      sparkCapacity: 32,
      skidCapacity: 100,
      maxPixelRatio: 1.0,
    },
    medium: {
      shadowMapSize: 1024,
      enableShadows: true,
      enablePostProcessing: false,
      crowdDensity: 0.55,
      treeScale: 0.65,
      smokeCapacity: 96,
      sparkCapacity: 60,
      skidCapacity: 200,
      maxPixelRatio: 1.25,
    },
    high: {
      shadowMapSize: 1024,
      enableShadows: true,
      enablePostProcessing: true,
      crowdDensity: 0.85,
      treeScale: 0.9,
      smokeCapacity: 140,
      sparkCapacity: 90,
      skidCapacity: 280,
      maxPixelRatio: 1.5,
    },
    ultra: {
      shadowMapSize: 2048,
      enableShadows: true,
      enablePostProcessing: true,
      crowdDensity: 1.0,
      treeScale: 1.0,
      smokeCapacity: 220,
      sparkCapacity: 140,
      skidCapacity: 420,
      maxPixelRatio: 2.0,
    },
  },

  timeOfDay: {
    midday: {
      label: 'Midday',
      sunPos: [95, 130, 75] as [number, number, number],
      sunColor: 0xfff0cf,
      sunIntensity: 1.75,
      hemiSky: 0x9bc8f0,
      hemiGround: 0x2a4520,
      hemiIntensity: 0.58,
      fillColor: 0x88b8ff,
      fillIntensity: 0.35,
      fogColor: 0xb2d2ea,
      fogDensity: 0.00095,
      bgColor: 0x9dc7e8,
      exposure: 0.88,
      envIntensity: 0.55,
      skyStops: ['#2866B0', '#5897D4', '#A2C8E8', '#D8E7F2', '#95B0A4', '#54735C'] as string[],
      sunDiscColor: 'rgba(255,252,235,0.95)',
      lightsOn: false,
      bloomStrength: 0.14,
      bloomThreshold: 0.92,
      flareOpacity: 0.32,
    },
    golden: {
      label: 'Golden Hour',
      sunPos: [165, 58, 120] as [number, number, number],
      sunColor: 0xffc882,
      sunIntensity: 2.05,
      hemiSky: 0x7aa0d4,
      hemiGround: 0x3b3520,
      hemiIntensity: 0.52,
      fillColor: 0x6b92cc,
      fillIntensity: 0.30,
      fogColor: 0xd9b896,
      fogDensity: 0.00125,
      bgColor: 0xd0a87e,
      exposure: 0.92,
      envIntensity: 0.58,
      skyStops: ['#28487D', '#627EA8', '#C9986E', '#F2CB96', '#9C7E5E', '#4F4432'] as string[],
      sunDiscColor: 'rgba(255,222,155,0.98)',
      lightsOn: false,
      bloomStrength: 0.22,
      bloomThreshold: 0.86,
      flareOpacity: 0.52,
    },
    sunset: {
      label: 'Sunset',
      sunPos: [-175, 28, -95] as [number, number, number],
      sunColor: 0xff7b42,
      sunIntensity: 1.65,
      hemiSky: 0x6b5280,
      hemiGround: 0x2a1f24,
      hemiIntensity: 0.48,
      fillColor: 0x5c68a8,
      fillIntensity: 0.32,
      fogColor: 0xa66962,
      fogDensity: 0.00135,
      bgColor: 0x8f5557,
      exposure: 0.95,
      envIntensity: 0.48,
      skyStops: ['#1A2042', '#4F3561', '#A64D58', '#F28B50', '#6E3A3C', '#2E1F24'] as string[],
      sunDiscColor: 'rgba(255,160,92,0.96)',
      lightsOn: true,
      bloomStrength: 0.34,
      bloomThreshold: 0.78,
      flareOpacity: 0.58,
    },
    night: {
      label: 'Night',
      sunPos: [-65, 110, -85] as [number, number, number],
      sunColor: 0x6b8fd4,
      sunIntensity: 0.55,
      hemiSky: 0x223254,
      hemiGround: 0x10141c,
      hemiIntensity: 0.52,
      fillColor: 0x3b6cb8,
      fillIntensity: 0.42,
      fogColor: 0x0e1526,
      fogDensity: 0.00155,
      bgColor: 0x0a0f1c,
      exposure: 1.18,
      envIntensity: 0.38,
      skyStops: ['#050814', '#0A1228', '#121E3A', '#1B2A48', '#121824', '#0A0E16'] as string[],
      sunDiscColor: 'rgba(210,225,255,0.45)',
      lightsOn: true,
      bloomStrength: 0.52,
      bloomThreshold: 0.70,
      flareOpacity: 0.0,
    },
  },
} as const;

