import type { AmbientActivityId } from '../track/circuits';

export type AmbientToggles = Record<AmbientActivityId, boolean>;

export interface AmbientSettings {
  enabled: boolean;
  toggles: AmbientToggles;
}

export const DEFAULT_AMBIENT_TOGGLES: AmbientToggles = {
  helicopter: true,
  blimp: true,
  banner_plane: true,
  drones: true,
  birds: true,
  crowd_fx: true,
  marshals: true,
  pit_crew: true,
  support_cars: true,
  highway_traffic: true,
  train: true,
  ships: true,
  cable_cars: true,
  wind_turbines: true,
  pumpjacks: true,
  balloons: true,
  clouds: true,
  day_night_drift: false,
};

export const DEFAULT_AMBIENT_SETTINGS: AmbientSettings = {
  enabled: true,
  toggles: { ...DEFAULT_AMBIENT_TOGGLES },
};

export const AMBIENT_ACTIVITY_LABELS: Record<AmbientActivityId, string> = {
  helicopter: 'TV Helicopter',
  blimp: 'Blimp',
  banner_plane: 'Banner Plane',
  drones: 'Camera Drones',
  birds: 'Scattering Birds',
  crowd_fx: 'Crowd Waves & Flashes',
  marshals: 'Flag Marshals',
  pit_crew: 'Pit Crew & Rehearsal',
  support_cars: 'Support & Medical Cars',
  highway_traffic: 'Highway Traffic',
  train: 'Trackside Train',
  ships: 'Ships & Sailboats',
  cable_cars: 'Cable Cars',
  wind_turbines: 'Wind Turbines',
  pumpjacks: 'Pumpjacks',
  balloons: 'Hot-Air Balloons',
  clouds: 'Drifting Clouds',
  day_night_drift: 'Slow Day-Night Cycle',
};

export const AMBIENT_BUDGET_BY_QUALITY = {
  phone: 6,
  low: 5,
  medium: 10,
  high: 16,
  ultra: 18,
} as const;

export interface AmbientCarRef {
  x: number;
  z: number;
  speed: number;
  heading: number;
}
