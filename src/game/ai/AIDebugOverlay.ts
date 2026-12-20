import * as THREE from 'three';
import type { RacingLine } from './RacingLine';
import type { Vehicle } from '../vehicle/Vehicle';

interface CarDebugVisual {
  line: THREE.Line;
  posAttr: THREE.BufferAttribute;
  label: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lastText: string;
}

/**
 * Lightweight F4 AI Debug Overlay using reusable line geometry and throttled canvas sprites.
 * Renders:
 * - Precomputed optimal racing line (cyan) with braking zones colored red
 * - Per-car target pursuit line (yellow)
 * - Floating AI state / speed-vs-target label above each AI car
 */
export class AIDebugOverlay {
  readonly group = new THREE.Group();
  private visible = false;
  private readonly lineGeo: THREE.BufferGeometry;
  private readonly lineMat: THREE.LineBasicMaterial;
  private readonly targetLineMat: THREE.LineBasicMaterial;
  private readonly targetPointsGeo: THREE.BufferGeometry;
  private readonly targetPointsAttr: THREE.BufferAttribute;
  private readonly targetPointsMat: THREE.PointsMaterial;
  private readonly targetPointsMesh: THREE.Points;
  private readonly carVisuals = new Map<string, CarDebugVisual>();
  private updateTimer = 0;

  constructor(racingLine: RacingLine) {
    this.group.visible = false;

    const pts = racingLine.getDebugPoints('normal');
    const positions = new Float32Array((pts.length + 1) * 3);
    const colors = new Float32Array((pts.length + 1) * 3);
    const cNormal = new THREE.Color(0x00e5ff);
    const cBrake = new THREE.Color(0xff2a2a);

    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      const c = p.braking ? cBrake : cNormal;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.lineGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 });
    this.targetLineMat = new THREE.LineBasicMaterial({ color: 0xffd000, transparent: true, opacity: 0.85 });

    const racingLineMesh = new THREE.Line(this.lineGeo, this.lineMat);
    racingLineMesh.frustumCulled = false;
    this.group.add(racingLineMesh);

    // Pooled single-draw-call target point markers (up to 12 AI cars)
    const ptArray = new Float32Array(12 * 3);
    this.targetPointsGeo = new THREE.BufferGeometry();
    this.targetPointsAttr = new THREE.BufferAttribute(ptArray, 3);
    this.targetPointsGeo.setAttribute('position', this.targetPointsAttr);
    this.targetPointsGeo.setDrawRange(0, 0);
    this.targetPointsMat = new THREE.PointsMaterial({
      color: 0xffd000,
      size: 1.05,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.targetPointsMesh = new THREE.Points(this.targetPointsGeo, this.targetPointsMat);
    this.targetPointsMesh.frustumCulled = false;
    this.group.add(this.targetPointsMesh);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.group.visible = v;
    if (v) this.updateTimer = 1;
  }

  isVisible(): boolean {
    return this.visible;
  }

  private getOrCreateCarVisual(car: Vehicle): CarDebugVisual {
    let cv = this.carVisuals.get(car.config.id);
    if (!cv) {
      const arr = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(arr, 3);
      geo.setAttribute('position', posAttr);
      const line = new THREE.Line(geo, this.targetLineMat);
      line.frustumCulled = false;

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 60;
      const ctx = canvas.getContext('2d')!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sMat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
      const label = new THREE.Sprite(sMat);
      label.scale.set(3.45, 0.81, 1);

      this.group.add(line, label);
      cv = { line, posAttr, label, canvas, ctx, texture, lastText: '' };
      this.carVisuals.set(car.config.id, cv);
    }
    return cv;
  }

  update(cars: Vehicle[], dt: number): void {
    if (!this.visible) return;
    this.updateTimer += dt;
    const refreshLabels = this.updateTimer >= 0.1;
    if (refreshLabels) this.updateTimer = 0;

    const ptArr = this.targetPointsAttr.array as Float32Array;
    let ptCount = 0;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.config.isPlayer) continue;
      const cv = this.getOrCreateCarVisual(car);

      const arr = cv.posAttr.array as Float32Array;
      arr[0] = car.physics.x;
      arr[1] = car.physics.y + 0.45;
      arr[2] = car.physics.z;
      arr[3] = car.aiTargetX;
      arr[4] = car.aiTargetY + 0.35;
      arr[5] = car.aiTargetZ;
      cv.posAttr.needsUpdate = true;

      if (ptCount < 12) {
        ptArr[ptCount * 3] = car.aiTargetX;
        ptArr[ptCount * 3 + 1] = car.aiTargetY + 0.45;
        ptArr[ptCount * 3 + 2] = car.aiTargetZ;
        ptCount++;
      }

      cv.label.position.set(car.physics.x, car.physics.y + 1.95, car.physics.z);

      if (refreshLabels) {
        const curKmh = Math.round(car.physics.speed * 3.6);
        const text = `${car.config.code} · ${car.aiState}`;
        const sub = `${curKmh}/${car.aiTargetSpeedKmh} KM/H`;
        const key = text + sub;
        if (key !== cv.lastText) {
          cv.lastText = key;
          const ctx = cv.ctx;
          ctx.clearRect(0, 0, 256, 60);
          ctx.fillStyle = 'rgba(10,14,22,0.88)';
          ctx.fillRect(0, 0, 256, 60);
          ctx.strokeStyle =
            car.aiState === 'OVERTAKING'
              ? '#22C55E'
              : car.aiState === 'DEFENDING'
                ? '#F59E0B'
                : car.aiState === 'RECOVER'
                  ? '#FF2A2A'
                  : '#00E5FF';
          ctx.lineWidth = 3;
          ctx.strokeRect(2, 2, 252, 56);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 19px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(text, 128, 25);
          ctx.fillStyle = '#00E5FF';
          ctx.font = 'bold 17px monospace';
          ctx.fillText(sub, 128, 48);
          cv.texture.needsUpdate = true;
        }
      }
    }

    this.targetPointsGeo.setDrawRange(0, ptCount);
    this.targetPointsAttr.needsUpdate = true;
  }

  dispose(): void {
    this.lineGeo.dispose();
    this.lineMat.dispose();
    this.targetLineMat.dispose();
    this.targetPointsGeo.dispose();
    this.targetPointsMat.dispose();
    this.carVisuals.forEach((cv) => {
      cv.line.geometry.dispose();
      (cv.label.material as THREE.SpriteMaterial).dispose();
      cv.texture.dispose();
    });
    this.carVisuals.clear();
  }
}
