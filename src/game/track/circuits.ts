export type CircuitId =
  | 'apex_gp'
  | 'azure_coast'
  | 'dune_ring'
  | 'alpine_pass'
  | 'neon_harbor'
  | 'north_winds';

export type CircuitTheme =
  | 'parkland'
  | 'coastal'
  | 'desert'
  | 'mountain'
  | 'city'
  | 'windfarm';

export type AmbientActivityId =
  | 'helicopter'
  | 'blimp'
  | 'banner_plane'
  | 'drones'
  | 'birds'
  | 'crowd_fx'
  | 'marshals'
  | 'pit_crew'
  | 'support_cars'
  | 'highway_traffic'
  | 'train'
  | 'ships'
  | 'cable_cars'
  | 'wind_turbines'
  | 'pumpjacks'
  | 'balloons'
  | 'clouds'
  | 'day_night_drift';

export interface CircuitDefinition {
  id: CircuitId;
  name: string;
  country: string;
  theme: CircuitTheme;
  groundColor: number;
  skyTint: string;
  goldLapSeconds: number;
  silverLapSeconds: number;
  bronzeLapSeconds: number;
  activities: AmbientActivityId[];
  controlPoints: [number, number, number][];
}

export const CIRCUIT_LIST: readonly CircuitDefinition[] = [
  {
    id: 'apex_gp',
    name: 'Apex GP Circuit',
    country: 'Italy',
    theme: 'parkland',
    groundColor: 0x2f5a2d,
    skyTint: '#5897D4',
    goldLapSeconds: 26,
    silverLapSeconds: 31,
    bronzeLapSeconds: 38,
    activities: [
      'helicopter',
      'blimp',
      'banner_plane',
      'drones',
      'birds',
      'crowd_fx',
      'marshals',
      'pit_crew',
      'support_cars',
      'balloons',
      'clouds',
      'day_night_drift',
    ],
    controlPoints: [
      [0, 0, 120], [0, 0, 0], [0, 0, -130], [0, 0.2, -245],
      [18, 0.8, -325], [85, 1.4, -365], [175, 1.8, -355],
      [255, 1.0, -300], [295, 0.2, -225], [260, 0.0, -145], [200, 0.0, -90],
      [170, 0.6, -15], [215, 1.5, 55], [305, 2.2, 95],
      [380, 2.0, 155], [405, 1.2, 245],
      [370, 0.4, 330], [295, 0.0, 355], [225, 0.0, 315], [185, 0.2, 250],
      [140, 0.4, 215], [95, 0.2, 265], [55, 0.0, 315],
      [12, 0.0, 295], [-4, 0.0, 235],
    ],
  },
  {
    id: 'azure_coast',
    name: 'Azure Coast',
    country: 'Monaco',
    theme: 'coastal',
    groundColor: 0x2a6d82,
    skyTint: '#4DA8DA',
    goldLapSeconds: 25,
    silverLapSeconds: 30,
    bronzeLapSeconds: 37,
    activities: [
      'helicopter',
      'drones',
      'birds',
      'crowd_fx',
      'marshals',
      'pit_crew',
      'ships',
      'banner_plane',
      'support_cars',
      'clouds',
      'day_night_drift',
    ],
    controlPoints: [
      [0, 0, 110], [0, 0, -10], [0, 0.2, -135], [15, 0.8, -245],
      [90, 1.2, -305], [190, 1.0, -290], [240, 0.4, -210],
      [210, 0.2, -120], [160, 0.2, -40], [215, 0.6, 40],
      [300, 1.0, 90], [340, 0.8, 195], [285, 0.2, 285],
      [190, 0.0, 315], [95, 0.0, 290], [25, 0.0, 240],
      [-5, 0.0, 185],
    ],
  },
  {
    id: 'dune_ring',
    name: 'Dune Ring',
    country: 'Bahrain',
    theme: 'desert',
    groundColor: 0xb99864,
    skyTint: '#E0A96D',
    goldLapSeconds: 27,
    silverLapSeconds: 32,
    bronzeLapSeconds: 39,
    activities: [
      'helicopter',
      'blimp',
      'drones',
      'crowd_fx',
      'marshals',
      'pit_crew',
      'pumpjacks',
      'balloons',
      'highway_traffic',
      'clouds',
      'day_night_drift',
    ],
    controlPoints: [
      [0, 0, 125], [0, 0, 0], [0, 0, -155], [0, 0.4, -280],
      [45, 0.8, -365], [145, 1.2, -385], [245, 0.6, -340],
      [295, 0.2, -250], [250, 0.0, -150], [180, 0.0, -70],
      [220, 0.4, 25], [320, 0.8, 70], [415, 0.6, 130],
      [420, 0.2, 240], [340, 0.0, 325], [210, 0.0, 345],
      [95, 0.0, 320], [20, 0.0, 260], [-5, 0.0, 195],
    ],
  },
  {
    id: 'alpine_pass',
    name: 'Alpine Pass',
    country: 'Austria',
    theme: 'mountain',
    groundColor: 0x3a643c,
    skyTint: '#6EA8D8',
    goldLapSeconds: 28,
    silverLapSeconds: 33,
    bronzeLapSeconds: 40,
    activities: [
      'helicopter',
      'birds',
      'crowd_fx',
      'marshals',
      'pit_crew',
      'cable_cars',
      'train',
      'wind_turbines',
      'balloons',
      'clouds',
      'day_night_drift',
    ],
    controlPoints: [
      [0, 0, 115], [0, 0.2, -10], [0, 1.0, -145], [20, 2.2, -265],
      [105, 3.0, -345], [215, 2.6, -330], [295, 1.8, -245],
      [330, 1.2, -125], [265, 0.8, -35], [190, 0.8, 35],
      [245, 1.4, 125], [335, 1.6, 205], [315, 0.8, 305],
      [220, 0.2, 340], [110, 0.0, 305], [25, 0.0, 255],
      [-5, 0.0, 185],
    ],
  },
  {
    id: 'neon_harbor',
    name: 'Neon Harbor',
    country: 'Singapore',
    theme: 'city',
    groundColor: 0x262c38,
    skyTint: '#2E4057',
    goldLapSeconds: 26,
    silverLapSeconds: 31,
    bronzeLapSeconds: 38,
    activities: [
      'helicopter',
      'blimp',
      'drones',
      'crowd_fx',
      'marshals',
      'pit_crew',
      'highway_traffic',
      'train',
      'ships',
      'support_cars',
      'clouds',
      'day_night_drift',
    ],
    controlPoints: [
      [0, 0, 120], [0, 0, 0], [0, 0, -140], [20, 0.2, -255],
      [115, 0.2, -295], [235, 0.2, -290], [320, 0.2, -215],
      [320, 0.2, -90], [240, 0.2, -30], [175, 0.2, 35],
      [245, 0.2, 115], [335, 0.2, 165], [330, 0.2, 275],
      [225, 0.2, 325], [105, 0.2, 315], [20, 0.2, 255],
      [-4, 0.0, 190],
    ],
  },
  {
    id: 'north_winds',
    name: 'North Winds',
    country: 'Netherlands',
    theme: 'windfarm',
    groundColor: 0x3b6a48,
    skyTint: '#7AA6C2',
    goldLapSeconds: 25,
    silverLapSeconds: 30,
    bronzeLapSeconds: 37,
    activities: [
      'helicopter',
      'banner_plane',
      'birds',
      'crowd_fx',
      'marshals',
      'pit_crew',
      'wind_turbines',
      'train',
      'highway_traffic',
      'support_cars',
      'clouds',
      'day_night_drift',
    ],
    controlPoints: [
      [0, 0, 110], [0, 0, -15], [0, 0, -140], [35, 0.3, -245],
      [125, 0.5, -310], [235, 0.4, -295], [305, 0.2, -205],
      [285, 0.1, -95], [215, 0.1, -15], [260, 0.2, 85],
      [345, 0.3, 175], [310, 0.2, 285], [205, 0.0, 325],
      [95, 0.0, 300], [20, 0.0, 240], [-4, 0.0, 175],
    ],
  },
];

export const DEFAULT_CIRCUIT_ID: CircuitId = 'apex_gp';

export function getCircuitById(id: string): CircuitDefinition {
  return CIRCUIT_LIST.find((c) => c.id === id) ?? CIRCUIT_LIST[0];
}
