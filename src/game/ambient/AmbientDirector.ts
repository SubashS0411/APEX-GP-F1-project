import * as THREE from 'three';
import type { AmbientActivityId } from '../track/circuits';
import type { TrackGenerator } from '../track/TrackGenerator';
import type { GraphicsQuality } from '../types';
import { AmbientPool, hashSeed } from './actors/pool';
import {
  buildBalloons,
  buildBannerPlane,
  buildBirdFlock,
  buildBlimp,
  buildClouds,
  buildDrones,
  buildHelicopter,
  type SkyActorHandle,
} from './actors/skyActors';
import {
  buildCableCars,
  buildCrowdFx,
  buildFireworks,
  buildHighwayTraffic,
  buildMarshals,
  buildPitCrew,
  buildPumpjacks,
  buildShips,
  buildSupportCars,
  buildTrain,
  buildWindTurbines,
  type CrowdFxHandle,
  type FireworksHandle,
  type MarshalHandle,
} from './actors/tracksideActors';
import { AMBIENT_BUDGET_BY_QUALITY, type AmbientCarRef, type AmbientSettings } from './types';

/**
 * Deterministic Ambient World Director.
 * Driven purely from (trackId, seed, sharedClockSeconds) so the host and every
 * phone screen show identical ambient events with ZERO extra network traffic.
 */
export class AmbientDirector {
  readonly group = new THREE.Group();
  private readonly pool = new AmbientPool();
  private readonly handles: SkyActorHandle[] = [];
  private crowdHandle: CrowdFxHandle | null = null;
  private marshalHandle: MarshalHandle | null = null;
  private fireworksHandle: FireworksHandle | null = null;
  private activeActorCount = 0;

  private readonly track: TrackGenerator;
  private readonly seed: number;
  private quality: GraphicsQuality;
  private settings: AmbientSettings;

  constructor(
    track: TrackGenerator,
    seed: number,
    quality: GraphicsQuality,
    settings: AmbientSettings
  ) {
    this.track = track;
    this.seed = seed;
    this.quality = quality;
    this.settings = {
      enabled: settings.enabled,
      toggles: { ...settings.toggles },
    };
    this.rebuild();
  }

  setConfig(quality: GraphicsQuality, settings: AmbientSettings): void {
    this.quality = quality;
    this.settings = {
      enabled: settings.enabled,
      toggles: { ...settings.toggles },
    };
    this.rebuild();
  }

  getActiveActorCount(): number {
    return this.activeActorCount;
  }

  private clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.pool.dispose();
    this.handles.length = 0;
    this.crowdHandle = null;
    this.marshalHandle = null;
    this.fireworksHandle = null;
    this.activeActorCount = 0;
  }

  private rebuild(): void {
    this.clear();
    if (!this.settings.enabled) return;

    const budget = AMBIENT_BUDGET_BY_QUALITY[this.quality] ?? 10;
    const cx = (this.track.bounds.minX + this.track.bounds.maxX) * 0.5;
    const cz = (this.track.bounds.minZ + this.track.bounds.maxZ) * 0.5;
    const start = this.track.getSampleAtT(0);
    const seedInt = hashSeed(this.track.circuitId, this.seed);
    const allowed: AmbientActivityId[] = this.track.circuit.activities;
    const isPhone = this.quality === 'phone';
    const isLow = this.quality === 'low';

    let used = 0;
    const want = (id: AmbientActivityId): boolean =>
      used < budget && allowed.includes(id) && Boolean(this.settings.toggles[id]);

    if (want('helicopter')) {
      this.handles.push(buildHelicopter(this.group, this.pool, cx, cz, 195, 220, (seedInt % 628) / 100));
      used += 1;
    }
    if (want('drones')) {
      this.handles.push(buildDrones(this.group, this.pool, start.x, start.y, start.z));
      used += 1;
    }
    if (want('marshals')) {
      this.marshalHandle = buildMarshals(this.group, this.pool, this.track, isPhone ? 4 : isLow ? 6 : 12);
      this.handles.push(this.marshalHandle);
      used += 1;
    }
    if (want('crowd_fx')) {
      this.crowdHandle = buildCrowdFx(this.group, this.pool, this.track, seedInt + 17, isPhone ? 14 : isLow ? 20 : 42);
      this.handles.push(this.crowdHandle);
      used += 1;
    }
    if (want('clouds')) {
      this.handles.push(buildClouds(this.group, this.pool, seedInt + 99, cx, cz, isPhone ? 10 : isLow ? 14 : 26));
      used += 1;
    }
    if (want('birds')) {
      this.handles.push(buildBirdFlock(this.group, this.pool, seedInt + 31, cx, cz, isPhone ? 12 : isLow ? 16 : 36));
      used += 1;
    }
    if (want('blimp')) {
      this.handles.push(buildBlimp(this.group, this.pool, cx, cz, 310, 1.2));
      used += 1;
    }
    if (want('banner_plane')) {
      this.handles.push(buildBannerPlane(this.group, this.pool, cx, cz, 355, 2.4));
      used += 1;
    }
    if (want('pit_crew')) {
      this.handles.push(buildPitCrew(this.group, this.pool, this.track));
      used += 1;
    }
    if (want('support_cars')) {
      this.handles.push(buildSupportCars(this.group, this.pool, this.track));
      used += 1;
    }
    if (want('highway_traffic')) {
      this.handles.push(buildHighwayTraffic(this.group, this.pool, cx, cz, isPhone ? 8 : 20));
      used += 1;
    }
    if (want('train')) {
      this.handles.push(buildTrain(this.group, this.pool, cx, cz));
      used += 1;
    }
    if (want('ships')) {
      this.handles.push(buildShips(this.group, this.pool, cx, cz));
      used += 1;
    }
    if (want('cable_cars')) {
      this.handles.push(buildCableCars(this.group, this.pool, cx, cz));
      used += 1;
    }
    if (want('wind_turbines')) {
      this.handles.push(buildWindTurbines(this.group, this.pool, cx, cz, isPhone ? 3 : 6));
      used += 1;
    }
    if (want('pumpjacks')) {
      this.handles.push(buildPumpjacks(this.group, this.pool, cx, cz, isPhone ? 2 : 5));
      used += 1;
    }
    if (want('balloons')) {
      this.handles.push(buildBalloons(this.group, this.pool, seedInt + 55, cx, cz, isPhone ? 2 : 5));
      used += 1;
    }

    // Pooled finish-line fireworks (hidden until race finish)
    this.fireworksHandle = buildFireworks(this.group, this.pool, start.x, start.y, start.z, isPhone ? 30 : 72);
    this.handles.push(this.fireworksHandle);
    this.activeActorCount = used;
  }

  triggerOvertakeReaction(): void {
    this.crowdHandle?.triggerPulse(0.7);
  }

  triggerFastestLapReaction(): void {
    this.crowdHandle?.triggerPulse(1.0);
  }

  triggerFinishCelebration(): void {
    this.crowdHandle?.triggerPulse(1.0);
    this.fireworksHandle?.launch();
    this.marshalHandle?.setFlagState(false, true);
  }

  setFlagState(yellow: boolean, chequered: boolean): void {
    this.marshalHandle?.setFlagState(yellow, chequered);
  }

  update(sharedClock: number, dt: number, cars: readonly AmbientCarRef[]): void {
    if (!this.settings.enabled) return;
    for (let i = 0; i < this.handles.length; i++) {
      this.handles[i].update(sharedClock, dt, cars);
    }
  }

  dispose(): void {
    this.clear();
  }
}
