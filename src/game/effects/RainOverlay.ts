import * as THREE from 'three';

const RAIN_COUNT_HIGH = 360;
const BOX_W = 56;
const BOX_H = 26;
const BOX_D = 56;

/**
 * Lightweight camera-anchored rain streak overlay using a single LineSegments draw call.
 * Zero per-frame allocations; completely hidden when rainIntensity < 0.04.
 */
export class RainOverlay {
  readonly lines: THREE.LineSegments;
  private readonly positions: Float32Array;
  private readonly speeds: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly mat: THREE.LineBasicMaterial;
  private readonly geo: THREE.BufferGeometry;
  private readonly count: number;

  constructor(count = RAIN_COUNT_HIGH) {
    this.count = count;
    this.positions = new Float32Array(count * 6);
    this.speeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * BOX_W;
      const ry = Math.random() * BOX_H;
      const rz = (Math.random() - 0.5) * BOX_D;
      const len = 1.6 + Math.random() * 1.4;
      this.speeds[i] = 32 + Math.random() * 16;

      this.positions[i * 6] = rx;
      this.positions[i * 6 + 1] = ry;
      this.positions[i * 6 + 2] = rz;
      this.positions[i * 6 + 3] = rx - 0.16;
      this.positions[i * 6 + 4] = ry - len;
      this.positions[i * 6 + 5] = rz - 0.12;
    }

    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.geo.setAttribute('position', this.posAttr);

    this.mat = new THREE.LineBasicMaterial({
      color: 0xcbe6ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    this.lines = new THREE.LineSegments(this.geo, this.mat);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  update(dt: number, camX: number, camY: number, camZ: number, rainIntensity: number): void {
    if (rainIntensity < 0.04) {
      this.lines.visible = false;
      return;
    }

    this.lines.visible = true;
    this.mat.opacity = Math.min(0.42, 0.12 + rainIntensity * 0.34);
    this.lines.position.set(camX, camY - 2, camZ);

    const activeCount = Math.max(40, Math.floor(this.count * Math.min(1, rainIntensity * 1.15)));
    this.geo.setDrawRange(0, activeCount * 2);

    const pos = this.positions;
    for (let i = 0; i < activeCount; i++) {
      const drop = this.speeds[i] * dt;
      const driftX = -drop * 0.08;
      const idx = i * 6;
      pos[idx] += driftX;
      pos[idx + 1] -= drop;
      pos[idx + 3] += driftX;
      pos[idx + 4] -= drop;

      if (pos[idx + 1] < -BOX_H * 0.45) {
        const rx = (Math.random() - 0.5) * BOX_W;
        const ry = BOX_H * 0.55 + Math.random() * 6;
        const rz = (Math.random() - 0.5) * BOX_D;
        const len = 1.6 + Math.random() * 1.4;
        pos[idx] = rx;
        pos[idx + 1] = ry;
        pos[idx + 2] = rz;
        pos[idx + 3] = rx - 0.16;
        pos[idx + 4] = ry - len;
        pos[idx + 5] = rz - 0.12;
      }
    }
    this.posAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
