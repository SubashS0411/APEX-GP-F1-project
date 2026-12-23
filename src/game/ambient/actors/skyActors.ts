import * as THREE from 'three';
import { _ambDummy, AmbientPool, createRng } from './pool';
import type { AmbientCarRef } from '../types';

export interface SkyActorHandle {
  update: (clock: number, dt: number, cars: readonly AmbientCarRef[]) => void;
}

export function buildHelicopter(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  phase: number
): SkyActorHandle {
  const root = new THREE.Group();
  const body = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(2.2, 1.8, 5.2)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xf4f6f9 }))
  );
  const tail = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(0.55, 0.7, 5.0)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xd91a22 }))
  );
  tail.position.set(0, 0.35, -4.4);
  const mainRotor = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(10.5, 0.14, 0.45)),
    pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x11161f }))
  );
  mainRotor.position.set(0, 1.25, 0);
  const tailRotor = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(0.15, 2.2, 0.32)),
    pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x11161f }))
  );
  tailRotor.position.set(0.38, 0.55, -6.5);
  root.add(body, tail, mainRotor, tailRotor);
  group.add(root);

  return {
    update: (clock) => {
      const a = phase + clock * 0.11;
      const nx = cx + Math.cos(a) * rx;
      const nz = cz + Math.sin(a) * rz;
      const tx = -Math.sin(a) * rx;
      const tz = Math.cos(a) * rz;
      root.position.set(nx, 44 + Math.sin(clock * 0.65) * 2.5, nz);
      root.rotation.y = Math.atan2(tx, tz);
      mainRotor.rotation.y = clock * 26;
      tailRotor.rotation.x = clock * 34;
    },
  };
}

export function buildBlimp(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number,
  radius: number,
  phase: number
): SkyActorHandle {
  const root = new THREE.Group();
  const hull = new THREE.Mesh(
    pool.trackGeo(new THREE.SphereGeometry(1, 14, 10)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x0b3a66 }))
  );
  hull.scale.set(9.5, 8.5, 26);
  const stripe = new THREE.Mesh(
    pool.trackGeo(new THREE.CylinderGeometry(9.6, 9.6, 2.2, 12)),
    pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff }))
  );
  stripe.rotation.x = Math.PI / 2;
  const gondola = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(3.2, 2.2, 6.2)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e293b }))
  );
  gondola.position.set(0, -9.2, 0);
  root.add(hull, stripe, gondola);
  group.add(root);

  return {
    update: (clock) => {
      const a = phase + clock * 0.032;
      const x = cx + Math.cos(a) * radius;
      const z = cz + Math.sin(a) * (radius * 0.85);
      root.position.set(x, 86 + Math.sin(clock * 0.25) * 3, z);
      root.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a) * 0.85);
    },
  };
}

export function buildBannerPlane(
  group: THREE.Group,
  pool: AmbientPool,
  cx: number,
  cz: number,
  radius: number,
  phase: number
): SkyActorHandle {
  const root = new THREE.Group();
  const fuse = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(1.1, 1.1, 6.5)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xffd000 }))
  );
  const wing = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(9.6, 0.22, 1.8)),
    pool.trackMat(new THREE.MeshLambertMaterial({ color: 0xf4f6f9 }))
  );
  wing.position.set(0, 0.25, 0.5);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0E1116';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#00E5FF';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX GP LIVE', 128, 32);
  const tex = pool.trackTex(new THREE.CanvasTexture(canvas));
  const banner = new THREE.Mesh(
    pool.trackGeo(new THREE.PlaneGeometry(18, 4.2)),
    pool.trackMat(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }))
  );
  banner.position.set(0, 0, -15.5);
  banner.rotation.y = Math.PI / 2;
  root.add(fuse, wing, banner);
  group.add(root);

  return {
    update: (clock) => {
      const a = phase + clock * 0.068;
      root.position.set(cx + Math.cos(a) * radius, 64 + Math.sin(clock * 0.8) * 1.4, cz + Math.sin(a) * radius);
      root.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      banner.rotation.z = Math.sin(clock * 5.2) * 0.06;
    },
  };
}

export function buildDrones(
  group: THREE.Group,
  pool: AmbientPool,
  startX: number,
  startY: number,
  startZ: number
): SkyActorHandle {
  const count = 3;
  const bodyGeo = pool.trackGeo(new THREE.BoxGeometry(0.9, 0.35, 0.9));
  const bodyMat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
  const drones: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(bodyGeo, bodyMat);
    group.add(m);
    drones.push(m);
  }
  return {
    update: (clock) => {
      for (let i = 0; i < count; i++) {
        const a = clock * (0.9 + i * 0.25) + i * 2.1;
        drones[i].position.set(
          startX + Math.cos(a) * (12 + i * 5),
          startY + 12 + i * 3 + Math.sin(clock * 2.1 + i) * 1.8,
          startZ + Math.sin(a) * (18 + i * 4)
        );
        drones[i].rotation.y = a;
      }
    },
  };
}

export function buildBirdFlock(
  group: THREE.Group,
  pool: AmbientPool,
  seed: number,
  cx: number,
  cz: number,
  count: number
): SkyActorHandle {
  const rng = createRng(seed);
  const geo = pool.trackGeo(new THREE.ConeGeometry(0.38, 1.35, 4));
  geo.rotateX(Math.PI / 2);
  const mat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }));
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  group.add(mesh);

  const baseAngle = new Float32Array(count);
  const baseRadius = new Float32Array(count);
  const baseAlt = new Float32Array(count);
  const scatter = new Float32Array(count);
  const scatterY = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    baseAngle[i] = rng() * Math.PI * 2;
    baseRadius[i] = 45 + rng() * 180;
    baseAlt[i] = 18 + rng() * 34;
  }

  return {
    update: (clock, dt, cars) => {
      for (let i = 0; i < count; i++) {
        const a = baseAngle[i] + clock * (0.14 + (i % 5) * 0.02);
        const r = baseRadius[i] + scatter[i] * 26;
        const bx = cx + Math.cos(a) * r;
        const bz = cz + Math.sin(a) * r;
        let near = false;
        for (let c = 0; c < cars.length; c++) {
          const dx = cars[c].x - bx;
          const dz = cars[c].z - bz;
          if (dx * dx + dz * dz < 1900 && cars[c].speed > 18) {
            near = true;
            break;
          }
        }
        if (near) {
          scatter[i] = Math.min(1, scatter[i] + dt * 2.4);
          scatterY[i] = Math.min(18, scatterY[i] + dt * 14);
        } else {
          scatter[i] = Math.max(0, scatter[i] - dt * 0.35);
          scatterY[i] = Math.max(0, scatterY[i] - dt * 3.0);
        }
        _ambDummy.position.set(bx, baseAlt[i] + scatterY[i] + Math.sin(clock * 6 + i) * 1.1, bz);
        _ambDummy.rotation.set(0, -a, Math.sin(clock * 11 + i) * 0.25);
        _ambDummy.scale.set(1, 1, 1);
        _ambDummy.updateMatrix();
        mesh.setMatrixAt(i, _ambDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function buildBalloons(
  group: THREE.Group,
  pool: AmbientPool,
  seed: number,
  cx: number,
  cz: number,
  count: number
): SkyActorHandle {
  const rng = createRng(seed);
  const colors = [0xff4d4d, 0xffd000, 0x00e5ff, 0xa855f7, 0x22c55e];
  const envGeo = pool.trackGeo(new THREE.SphereGeometry(8.5, 10, 8));
  const basketGeo = pool.trackGeo(new THREE.BoxGeometry(2.2, 1.8, 2.2));
  const basketMat = pool.trackMat(new THREE.MeshLambertMaterial({ color: 0x5c3a21 }));
  const items: { root: THREE.Group; baseX: number; baseZ: number; baseY: number; phase: number }[] = [];

  for (let i = 0; i < count; i++) {
    const a = (i / Math.max(1, count)) * Math.PI * 2 + rng() * 0.5;
    const dist = 260 + rng() * 140;
    const root = new THREE.Group();
    const env = new THREE.Mesh(
      envGeo,
      pool.trackMat(new THREE.MeshLambertMaterial({ color: colors[i % colors.length] }))
    );
    env.scale.set(1, 1.25, 1);
    const basket = new THREE.Mesh(basketGeo, basketMat);
    basket.position.y = -12.5;
    root.add(env, basket);
    group.add(root);
    items.push({ root, baseX: cx + Math.cos(a) * dist, baseZ: cz + Math.sin(a) * dist, baseY: 58 + rng() * 44, phase: rng() * Math.PI * 2 });
  }

  return {
    update: (clock) => {
      for (const it of items) {
        it.root.position.set(
          it.baseX + Math.sin(clock * 0.08 + it.phase) * 14,
          it.baseY + Math.sin(clock * 0.25 + it.phase) * 6,
          it.baseZ + Math.cos(clock * 0.07 + it.phase) * 12
        );
      }
    },
  };
}

export function buildClouds(
  group: THREE.Group,
  pool: AmbientPool,
  seed: number,
  cx: number,
  cz: number,
  count: number
): SkyActorHandle {
  const rng = createRng(seed);
  const geo = pool.trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const mat = pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62 }));
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  group.add(mesh);

  const bx = new Float32Array(count);
  const bz = new Float32Array(count);
  const by = new Float32Array(count);
  const sx = new Float32Array(count);
  const sz = new Float32Array(count);
  const spd = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    bx[i] = cx + (rng() - 0.5) * 1400;
    bz[i] = cz + (rng() - 0.5) * 1400;
    by[i] = 155 + rng() * 55;
    sx[i] = 36 + rng() * 75;
    sz[i] = 22 + rng() * 42;
    spd[i] = 4 + rng() * 8;
  }

  return {
    update: (clock) => {
      for (let i = 0; i < count; i++) {
        const x = cx + (((bx[i] - cx + clock * spd[i] + 700) % 1400) + 1400) % 1400 - 700;
        _ambDummy.position.set(x, by[i], bz[i]);
        _ambDummy.rotation.set(0, 0, 0);
        _ambDummy.scale.set(sx[i], 8.5, sz[i]);
        _ambDummy.updateMatrix();
        mesh.setMatrixAt(i, _ambDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
