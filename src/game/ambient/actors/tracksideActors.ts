import * as THREE from 'three';
import type { TrackGenerator } from '../../track/TrackGenerator';
import { _ambColor, _ambDummy, AmbientPool, createRng } from './pool';
import type { SkyActorHandle } from './skyActors';

export interface MarshalHandle extends SkyActorHandle {
  setFlagState: (yellow: boolean, chequered: boolean) => void;
}

export interface CrowdFxHandle extends SkyActorHandle {
  triggerPulse: (intensity: number) => void;
}

export interface FireworksHandle extends SkyActorHandle {
  launch: () => void;
}

export function buildCrowdFx(
  group: THREE.Group,
  pool: AmbientPool,
  track: TrackGenerator,
  seed: number,
  flashCount: number
): CrowdFxHandle {
  const rng = createRng(seed);
  const s = track.getSampleAtT(0.02);
  const flashGeo = pool.trackGeo(new THREE.SphereGeometry(0.42, 6, 4));
  const flashMat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
  const flashes = new THREE.InstancedMesh(flashGeo, flashMat, flashCount);
  flashes.frustumCulled = false;
  group.add(flashes);

  const flagGeo = pool.trackGeo(new THREE.PlaneGeometry(2.4, 1.4));
  const flagMat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xff2a2a, side: THREE.DoubleSide }));
  const flagCount = Math.min(10, Math.max(4, Math.floor(flashCount / 3)));
  const flags = new THREE.InstancedMesh(flagGeo, flagMat, flagCount);
  flags.frustumCulled = false;
  group.add(flags);

  const px = new Float32Array(flashCount);
  const py = new Float32Array(flashCount);
  const pz = new Float32Array(flashCount);
  const ph = new Float32Array(flashCount);
  for (let i = 0; i < flashCount; i++) {
    const along = (rng() - 0.5) * 90;
    const row = rng();
    px[i] = s.x + s.rx * (21 + row * 11) + s.tx * along;
    py[i] = s.y + 3 + row * 8;
    pz[i] = s.z + s.rz * (21 + row * 11) + s.tz * along;
    ph[i] = rng() * 100;
  }

  let pulse = 0;

  return {
    triggerPulse: (intensity) => {
      pulse = Math.max(pulse, Math.min(1, intensity));
    },
    update: (clock, dt) => {
      pulse = Math.max(0, pulse - dt * 0.45);
      const thresh = 0.92 - pulse * 0.48;
      for (let i = 0; i < flashCount; i++) {
        const wave = (Math.sin(clock * 14 + ph[i]) + 1) * 0.5;
        const on = wave > thresh;
        _ambDummy.position.set(px[i], py[i], pz[i]);
        _ambDummy.scale.setScalar(on ? 1.0 + pulse * 0.8 : 0.001);
        _ambDummy.updateMatrix();
        flashes.setMatrixAt(i, _ambDummy.matrix);
      }
      flashes.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < flagCount; i++) {
        const along = -40 + (i / Math.max(1, flagCount - 1)) * 80;
        const fx = s.x + s.rx * 22 + s.tx * along;
        const fz = s.z + s.rz * 22 + s.tz * along;
        const waveY = Math.sin(clock * (3.5 + pulse * 6) + i * 0.65) * (0.9 + pulse * 1.4);
        _ambDummy.position.set(fx, s.y + 9.5 + waveY, fz);
        _ambDummy.rotation.set(0, Math.atan2(s.rx, s.rz), Math.sin(clock * 7 + i) * 0.28);
        _ambDummy.scale.set(1, 1, 1);
        _ambDummy.updateMatrix();
        flags.setMatrixAt(i, _ambDummy.matrix);
      }
      flags.instanceMatrix.needsUpdate = true;
    },
  };
}

export function buildMarshals(
  group: THREE.Group,
  pool: AmbientPool,
  track: TrackGenerator,
  count: number
): MarshalHandle {
  const posts: { x: number; y: number; z: number; flag: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  const bodyGeo = pool.trackGeo(new THREE.BoxGeometry(0.65, 1.75, 0.45));
  const bodyMat = pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xff6a00 }));
  const flagGeo = pool.trackGeo(new THREE.PlaneGeometry(1.15, 0.8));

  for (let i = 0; i < count; i++) {
    const t = i / count;
    const s = track.getSampleAtT(t);
    const side = i % 2 === 0 ? 1 : -1;
    const x = s.x + s.rx * side * 13.5;
    const z = s.z + s.rz * side * 13.5;
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.set(x, s.y + 0.9, z);
    const mat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }));
    const flag = new THREE.Mesh(flagGeo, mat);
    flag.position.set(x, s.y + 2.35, z);
    group.add(body, flag);
    posts.push({ x, y: s.y, z, flag, mat });
  }

  let yellow = false;
  let chequered = false;

  return {
    setFlagState: (y, c) => {
      yellow = y;
      chequered = c;
    },
    update: (clock) => {
      for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        if (chequered && i === 0) {
          p.mat.color.setHex(Math.sin(clock * 14) > 0 ? 0xffffff : 0x111111);
        } else if (yellow) {
          p.mat.color.setHex(0xffd000);
        } else {
          p.mat.color.setHex(0x22c55e);
        }
        const waveSpeed = yellow || chequered ? 13 : 4;
        p.flag.rotation.z = Math.sin(clock * waveSpeed + i) * 0.55;
      }
    },
  };
}

export function buildPitCrew(
  group: THREE.Group,
  pool: AmbientPool,
  track: TrackGenerator
): SkyActorHandle {
  const s = track.getSampleAtT(0.01);
  const bodyGeo = pool.trackGeo(new THREE.BoxGeometry(0.6, 1.6, 0.45));
  const bodyMat = pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xd91a22 }));
  const tyreGeo = pool.trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.35, 10));
  const tyreMat = pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x15181e }));
  const crew: { m: THREE.Mesh; bx: number; bz: number; y: number; phase: number }[] = [];
  const tyres: THREE.Mesh[] = [];

  for (let i = 0; i < 6; i++) {
    const along = -18 + i * 7;
    const bx = s.x - s.rx * 20.5 + s.tx * along;
    const bz = s.z - s.rz * 20.5 + s.tz * along;
    const m = new THREE.Mesh(bodyGeo, bodyMat);
    m.position.set(bx, s.y + 0.8, bz);
    group.add(m);
    crew.push({ m, bx, bz, y: s.y, phase: i * 1.3 });

    const ty = new THREE.Mesh(tyreGeo, tyreMat);
    ty.position.set(bx + s.rx * 1.5, s.y + 0.35, bz + s.rz * 1.5);
    group.add(ty);
    tyres.push(ty);
  }

  return {
    update: (clock) => {
      for (let i = 0; i < crew.length; i++) {
        const c = crew[i];
        const hop = Math.abs(Math.sin(clock * 2.4 + c.phase)) * 0.25;
        c.m.position.set(c.bx + Math.sin(clock * 0.9 + c.phase) * 0.6, c.y + 0.8 + hop, c.bz);
        tyres[i].position.y = c.y + 0.35 + Math.abs(Math.sin(clock * 1.9 + c.phase)) * 0.55;
      }
    },
  };
}

export function buildSupportCars(
  group: THREE.Group,
  pool: AmbientPool,
  track: TrackGenerator
): SkyActorHandle {
  const geo = pool.trackGeo(new THREE.BoxGeometry(2.0, 1.25, 4.4));
  const med = new THREE.Mesh(geo, pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xf4f6f9 })));
  const sup = new THREE.Mesh(geo, pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xffd000 })));
  const lightBar = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(1.4, 0.25, 0.45)),
    pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff }))
  );
  lightBar.position.set(0, 0.78, 0.2);
  med.add(lightBar);
  group.add(med, sup);

  return {
    update: (clock) => {
      const t1 = (clock * 0.018) % 1;
      const t2 = (0.5 + clock * 0.015) % 1;
      const p1 = track.getPointAt(t1, 18.5, 0.65);
      const p2 = track.getPointAt(t2, -18.5, 0.65);
      med.position.set(p1.x, p1.y, p1.z);
      med.rotation.y = Math.atan2(p1.sample.tx, p1.sample.tz);
      sup.position.set(p2.x, p2.y, p2.z);
      sup.rotation.y = Math.atan2(p2.sample.tx, p2.sample.tz);
      (lightBar.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(clock * 14) > 0 ? 0xff2a2a : 0x00e5ff);
    },
  };
}

export function buildHighwayTraffic(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number,
  count: number
): SkyActorHandle {
  const geo = pool.trackGeo(new THREE.BoxGeometry(2.1, 1.3, 4.6));
  const mat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const road = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(1100, 0.3, 14)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e2430 }))
  );
  road.position.set(cx, -0.1, cz - 470);
  group.add(road, mesh);

  const palette = [0xe2e8f0, 0x3b82f6, 0xef4444, 0xf59e0b, 0x10b981];
  for (let i = 0; i < count; i++) {
    _ambColor.setHex(palette[i % palette.length]);
    mesh.setColorAt(i, _ambColor);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    update: (clock) => {
      for (let i = 0; i < count; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const speed = 28 + (i % 4) * 6;
        const offset = (i / Math.max(1, count)) * 1050;
        const x = cx - 525 + (((offset + clock * speed * dir) % 1050) + 1050) % 1050;
        _ambDummy.position.set(x, 0.8, cz - 470 + dir * 3.2);
        _ambDummy.rotation.set(0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
        _ambDummy.scale.set(1, 1, 1);
        _ambDummy.updateMatrix();
        mesh.setMatrixAt(i, _ambDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function buildTrain(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number
): SkyActorHandle {
  const rail = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(1080, 0.4, 5)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x3b3f47 }))
  );
  rail.position.set(cx, 0.1, cz + 465);
  group.add(rail);

  const carGeo = pool.trackGeo(new THREE.BoxGeometry(18, 4.2, 3.6));
  const cars: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(
      carGeo,
      pool.trackMat(new THREE.MeshLambertMaterial({ color: i === 0 ? 0xff2a2a : 0xf4f6f9 }))
    );
    group.add(m);
    cars.push(m);
  }
  return {
    update: (clock) => {
      const lead = -520 + ((clock * 54) % 1160);
      for (let i = 0; i < cars.length; i++) {
        cars[i].position.set(cx + lead - i * 19.5, 2.5, cz + 465);
      }
    },
  };
}

export function buildShips(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number
): SkyActorHandle {
  const water = new THREE.Mesh(
    pool.trackGeo(new THREE.PlaneGeometry(1400, 520)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x0e6ba8 }))
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, -0.35, cz - 610);
  group.add(water);

  const hullGeo = pool.trackGeo(new THREE.BoxGeometry(22, 4, 8));
  const sailGeo = pool.trackGeo(new THREE.ConeGeometry(4.5, 16, 4));
  const ships: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(hullGeo, pool.trackMat(new THREE.MeshLambertMaterial({ color: i % 2 === 0 ? 0xffffff : 0x1e293b })));
    const sail = new THREE.Mesh(sailGeo, pool.trackMat(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x00e5ff : 0xf8fafc })));
    sail.position.set(0, 10, 0);
    g.add(hull, sail);
    group.add(g);
    ships.push(g);
  }
  return {
    update: (clock) => {
      for (let i = 0; i < ships.length; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const x = cx - 500 + (((i * 260 + clock * 12 * dir) % 1000) + 1000) % 1000;
        ships[i].position.set(x, 1.8 + Math.sin(clock * 1.6 + i) * 0.6, cz - 480 - i * 65);
        ships[i].rotation.z = Math.sin(clock * 1.4 + i) * 0.04;
      }
    },
  };
}

export function buildCableCars(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number
): SkyActorHandle {
  const cableMat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b }));
  const cable = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(480, 0.25, 0.25)), cableMat);
  cable.position.set(cx + 380, 48, cz - 140);
  cable.rotation.z = 0.08;
  const cabGeo = pool.trackGeo(new THREE.BoxGeometry(4.2, 3.2, 3.0));
  const c1 = new THREE.Mesh(cabGeo, pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xff2a2a })));
  const c2 = new THREE.Mesh(cabGeo, pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xffd000 })));
  group.add(cable, c1, c2);
  return {
    update: (clock) => {
      const s = Math.sin(clock * 0.22);
      c1.position.set(cx + 380 + s * 210, 46 + s * 16.8, cz - 140);
      c2.position.set(cx + 380 - s * 210, 46 - s * 16.8, cz - 140);
    },
  };
}

export function buildWindTurbines(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number,
  count: number
): SkyActorHandle {
  const towerGeo = pool.trackGeo(new THREE.CylinderGeometry(1.0, 2.1, 48, 8));
  const towerMat = pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xf1f5f9 }));
  const bladeGeo = pool.trackGeo(new THREE.BoxGeometry(1.4, 24, 0.45));
  const bladeMat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const rotors: { hub: THREE.Group; phase: number }[] = [];

  for (let i = 0; i < count; i++) {
    const x = cx - 220 + i * 95;
    const z = cz - 390 - (i % 2) * 65;
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(x, 24, z);
    const hub = new THREE.Group();
    hub.position.set(x, 48, z + 1.6);
    for (let b = 0; b < 3; b++) {
      const bl = new THREE.Mesh(bladeGeo, bladeMat);
      bl.rotation.z = (b / 3) * Math.PI * 2;
      bl.position.set(Math.sin(-bl.rotation.z) * 11.5, Math.cos(bl.rotation.z) * 11.5, 0);
      hub.add(bl);
    }
    group.add(tower, hub);
    rotors.push({ hub, phase: i * 1.1 });
  }
  return {
    update: (clock) => {
      for (const r of rotors) {
        r.hub.rotation.z = clock * 1.35 + r.phase;
      }
    },
  };
}

export function buildPumpjacks(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number,
  count: number
): SkyActorHandle {
  const baseGeo = pool.trackGeo(new THREE.BoxGeometry(3.2, 10, 2.4));
  const beamGeo = pool.trackGeo(new THREE.BoxGeometry(16, 1.4, 1.8));
  const mat = pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x334155 }));
  const beams: { b: THREE.Mesh; phase: number }[] = [];

  for (let i = 0; i < count; i++) {
    const x = cx - 180 + i * 110;
    const z = cz + 400 + (i % 2) * 55;
    const base = new THREE.Mesh(baseGeo, mat);
    base.position.set(x, 5, z);
    const beam = new THREE.Mesh(beamGeo, mat);
    beam.position.set(x, 10.5, z);
    group.add(base, beam);
    beams.push({ b: beam, phase: i * 0.9 });
  }
  return {
    update: (clock) => {
      for (const it of beams) {
        it.b.rotation.z = Math.sin(clock * 1.2 + it.phase) * 0.38;
      }
    },
  };
}

export function buildFireworks(
  group: THREE.Group,
  pool: AmbientPool,
  startX: number,
  startY: number,
  startZ: number,
  count: number
): FireworksHandle {
  const geo = pool.trackGeo(new THREE.SphereGeometry(0.65, 6, 4));
  const mat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  group.add(mesh);

  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const pz = new Float32Array(count);
  const vx = new Float32Array(count);
  const vy = new Float32Array(count);
  const vz = new Float32Array(count);
  const palette = [0xff2a2a, 0xffd000, 0x00e5ff, 0x22c55e, 0xd946ef];
  for (let i = 0; i < count; i++) {
    _ambColor.setHex(palette[i % palette.length]);
    mesh.setColorAt(i, _ambColor);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  let activeTimer = 0;

  return {
    launch: () => {
      activeTimer = 7.0;
      const rng = createRng(Math.floor(performance.now()) & 0xffffff);
      for (let i = 0; i < count; i++) {
        const theta = rng() * Math.PI * 2;
        const phi = rng() * Math.PI;
        const spd = 12 + rng() * 26;
        px[i] = startX + (rng() - 0.5) * 28;
        py[i] = startY + 26 + rng() * 14;
        pz[i] = startZ + (rng() - 0.5) * 28;
        vx[i] = Math.sin(phi) * Math.cos(theta) * spd;
        vy[i] = Math.abs(Math.cos(phi)) * spd * 0.9 + 6;
        vz[i] = Math.sin(phi) * Math.sin(theta) * spd;
      }
    },
    update: (_clock, dt) => {
      if (activeTimer <= 0) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      activeTimer -= dt;
      for (let i = 0; i < count; i++) {
        vy[i] -= 14 * dt;
        px[i] += vx[i] * dt;
        py[i] += vy[i] * dt;
        pz[i] += vz[i] * dt;
        _ambDummy.position.set(px[i], Math.max(0.5, py[i]), pz[i]);
        _ambDummy.scale.setScalar(Math.max(0.01, Math.min(1.4, activeTimer * 0.3)));
        _ambDummy.updateMatrix();
        mesh.setMatrixAt(i, _ambDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
