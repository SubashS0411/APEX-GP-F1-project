import * as THREE from 'three';
import { CONFIG } from '../config';
import type { GraphicsQuality } from '../types';

interface ParticleItem {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
}

const _dummy = new THREE.Object3D();

function makeSmokeSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(242,245,248,0.85)');
  g.addColorStop(0.42, 'rgba(220,226,234,0.48)');
  g.addColorStop(0.76, 'rgba(200,208,218,0.16)');
  g.addColorStop(1.0, 'rgba(195,202,212,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Zero-GC pooled instanced particle & skid-mark system:
 * - Soft radial-gradient tyre smoke puffs during drifts/off-track
 * - Bright directional spark streaks on barrier or car-to-car impacts
 * - Persistent ring buffer of dark rubber skid marks on asphalt
 */
export class ParticleSystem {
  readonly group = new THREE.Group();

  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly skidMesh: THREE.InstancedMesh;

  private readonly smokePool: ParticleItem[] = [];
  private readonly sparkPool: ParticleItem[] = [];
  private smokeCursor = 0;
  private sparkCursor = 0;
  private skidCursor = 0;

  private readonly smokeCapacity: number;
  private readonly sparkCapacity: number;
  private readonly skidCapacity: number;
  private readonly disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  } = {
    geometries: [],
    materials: [],
    textures: [],
  };

  constructor(quality: GraphicsQuality = 'high') {
    const q = CONFIG.graphics[quality];
    this.smokeCapacity = q.smokeCapacity;
    this.sparkCapacity = q.sparkCapacity;
    this.skidCapacity = q.skidCapacity;

    // Soft sprite smoke quads facing upward slightly tilted for cheap volumetric look
    const smokeTex = makeSmokeSpriteTexture();
    const smokeGeo = new THREE.PlaneGeometry(1.1, 1.1);
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.smokeCapacity);
    this.smokeMesh.frustumCulled = false;

    // Elongated warm spark streaks
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.68);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd25e });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCapacity);
    this.sparkMesh.frustumCulled = false;

    // Skid mark decal quads
    const skidGeo = new THREE.PlaneGeometry(0.38, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x101216,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidCapacity);
    this.skidMesh.frustumCulled = false;

    this.disposables.geometries.push(smokeGeo, sparkGeo, skidGeo);
    this.disposables.materials.push(smokeMat, sparkMat, skidMat);
    this.disposables.textures.push(smokeTex);

    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();

    for (let i = 0; i < this.smokeCapacity; i++) {
      this.smokePool.push({ active: false, life: 0, maxLife: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 1 });
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    for (let i = 0; i < this.sparkCapacity; i++) {
      this.sparkPool.push({ active: false, life: 0, maxLife: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 0 });
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    for (let i = 0; i < this.skidCapacity; i++) {
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }

    this.group.add(this.smokeMesh, this.sparkMesh, this.skidMesh);
  }

  emitSmoke(x: number, y: number, z: number, vx = 0, vz = 0, size = 0.85): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokeCapacity;
    p.active = true;
    p.life = 0;
    p.maxLife = 0.6 + Math.random() * 0.4;
    p.x = x;
    p.y = y + 0.28;
    p.z = z;
    p.vx = vx * 0.14 + (Math.random() - 0.5) * 1.6;
    p.vy = 0.95 + Math.random() * 1.2;
    p.vz = vz * 0.14 + (Math.random() - 0.5) * 1.6;
    p.size = size;
    p.grow = 2.8;
  }

  emitSparks(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkCapacity;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.18 + Math.random() * 0.24;
      p.x = x;
      p.y = y + 0.36;
      p.z = z;
      const a = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 12;
      p.vx = Math.cos(a) * spd;
      p.vy = 3.5 + Math.random() * 6.5;
      p.vz = Math.sin(a) * spd;
      p.size = 0.75 + Math.random() * 0.7;
      p.grow = 0;
    }
  }

  placeSkidMark(x: number, y: number, z: number, heading: number): void {
    _dummy.position.set(x, y + 0.068, z);
    _dummy.rotation.set(0, heading, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, _dummy.matrix);
    this.skidCursor = (this.skidCursor + 1) % this.skidCapacity;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  clearAll(): void {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();
    for (const p of this.smokePool) p.active = false;
    for (const p of this.sparkPool) p.active = false;
    for (let i = 0; i < this.smokeCapacity; i++) this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    for (let i = 0; i < this.sparkCapacity; i++) this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    for (let i = 0; i < this.skidCapacity; i++) this.skidMesh.setMatrixAt(i, _dummy.matrix);
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, camX = 0, camY = 5, camZ = 0): void {
    let smokeDirty = false;
    for (let i = 0; i < this.smokeCapacity; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        const k = p.life / p.maxLife;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const s = (p.size + k * p.grow) * (1 - k * 0.42);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.lookAt(camX, camY, camZ);
        _dummy.scale.set(s, s, 1);
      }
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;

    let sparkDirty = false;
    for (let i = 0; i < this.sparkCapacity; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      sparkDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        p.vy -= 18 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const scale = p.size * (1 - p.life / p.maxLife);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, Math.atan2(p.vx, p.vz), 0);
        _dummy.scale.set(scale, scale, scale * 1.4);
      }
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
  }
}
