import * as THREE from 'three';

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

/**
 * Zero-GC pooled instanced particle & skid-mark system:
 * - Tyre smoke puffs during drifts/handbrake
 * - Bright spark bursts on barrier or car-to-car impacts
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
  private readonly disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] } = {
    geometries: [],
    materials: [],
  };

  constructor(highQuality = true) {
    this.smokeCapacity = highQuality ? 160 : 60;
    this.sparkCapacity = highQuality ? 100 : 36;
    this.skidCapacity = highQuality ? 260 : 120;

    // Smoke puffs
    const smokeGeo = new THREE.SphereGeometry(0.42, 6, 5);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xe6eaf0,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.smokeCapacity);
    this.smokeMesh.frustumCulled = false;

    // Sparks
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd24d });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCapacity);
    this.sparkMesh.frustumCulled = false;

    // Skid mark decal quads
    const skidGeo = new THREE.PlaneGeometry(0.38, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x101216,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidCapacity);
    this.skidMesh.frustumCulled = false;

    this.disposables.geometries.push(smokeGeo, sparkGeo, skidGeo);
    this.disposables.materials.push(smokeMat, sparkMat, skidMat);

    // Hide all instances initially below ground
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

  emitSmoke(x: number, y: number, z: number, vx = 0, vz = 0, size = 0.7): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokeCapacity;
    p.active = true;
    p.life = 0;
    p.maxLife = 0.55 + Math.random() * 0.35;
    p.x = x;
    p.y = y + 0.16;
    p.z = z;
    p.vx = vx * 0.15 + (Math.random() - 0.5) * 1.4;
    p.vy = 0.9 + Math.random() * 1.2;
    p.vz = vz * 0.15 + (Math.random() - 0.5) * 1.4;
    p.size = size;
    p.grow = 2.6;
  }

  emitSparks(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkCapacity;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.18 + Math.random() * 0.24;
      p.x = x;
      p.y = y + 0.38;
      p.z = z;
      const a = Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * 11;
      p.vx = Math.cos(a) * spd;
      p.vy = 3.5 + Math.random() * 6.5;
      p.vz = Math.sin(a) * spd;
      p.size = 0.7 + Math.random() * 0.7;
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

  update(dt: number): void {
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
        const s = (p.size + k * p.grow) * (1 - k * 0.4);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(s, s * 0.72, s);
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
        _dummy.scale.set(scale, scale, scale);
      }
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
  }
}
