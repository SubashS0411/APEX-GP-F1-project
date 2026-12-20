import * as THREE from 'three';
import { AI_CONFIG } from './aiConfig';
import type { RacingLine } from './RacingLine';
import type { Vehicle } from '../vehicle/Vehicle';

const MAX_DEBUG_CARS = 12;
const SLIP_VERTS_PER_CAR = 8; // 4 segments (left, right, near cap, far cap)
const LINK_VERTS_PER_CAR = 6; // 3 segments (shaft + 2 chevron wings)
const BRK_VERTS_PER_CAR = 4; // 2 segments (forward vector + perpendicular T-cap)
const LABEL_W = 288;
const LABEL_H = 68;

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
 * Lightweight F4 AI Debug Overlay using pooled single-draw-call geometries and throttled canvas sprites.
 * Renders:
 * - Precomputed optimal racing line (cyan) with braking zones colored red
 * - Late-apex / defensive alternative reference line (amber)
 * - Per-car pure-pursuit line (yellow) and pooled target point markers
 * - Live slipstream wake cones behind cars (bright sky-blue when actively drafted)
 * - Overtaking / defending target link arrows between cars
 * - Grip-scaled braking distance vectors ahead of AI cars
 * - Floating AI state / target / braking label above each AI car
 */
export class AIDebugOverlay {
  readonly group = new THREE.Group();
  private visible = false;
  private readonly lineGeo: THREE.BufferGeometry;
  private readonly lineMat: THREE.LineBasicMaterial;
  private readonly altLineGeo: THREE.BufferGeometry;
  private readonly altLineMat: THREE.LineBasicMaterial;
  private readonly targetLineMat: THREE.LineBasicMaterial;
  private readonly targetPointsGeo: THREE.BufferGeometry;
  private readonly targetPointsAttr: THREE.BufferAttribute;
  private readonly targetPointsMat: THREE.PointsMaterial;
  private readonly targetPointsMesh: THREE.Points;

  // Pooled single-draw-call LineSegments for slipstream cones, overtake links, and braking vectors
  private readonly slipGeo: THREE.BufferGeometry;
  private readonly slipPosAttr: THREE.BufferAttribute;
  private readonly slipColAttr: THREE.BufferAttribute;
  private readonly slipMat: THREE.LineBasicMaterial;
  private readonly slipMesh: THREE.LineSegments;

  private readonly linkGeo: THREE.BufferGeometry;
  private readonly linkPosAttr: THREE.BufferAttribute;
  private readonly linkColAttr: THREE.BufferAttribute;
  private readonly linkMat: THREE.LineBasicMaterial;
  private readonly linkMesh: THREE.LineSegments;

  private readonly brakeGeo: THREE.BufferGeometry;
  private readonly brakePosAttr: THREE.BufferAttribute;
  private readonly brakeColAttr: THREE.BufferAttribute;
  private readonly brakeMat: THREE.LineBasicMaterial;
  private readonly brakeMesh: THREE.LineSegments;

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

    // Subtle alternative late-apex / defensive reference line preview
    const altPts = racingLine.getDebugPoints('late');
    const altPos = new Float32Array((altPts.length + 1) * 3);
    for (let i = 0; i <= altPts.length; i++) {
      const p = altPts[i % altPts.length];
      altPos[i * 3] = p.x;
      altPos[i * 3 + 1] = p.y - 0.03;
      altPos[i * 3 + 2] = p.z;
    }
    this.altLineGeo = new THREE.BufferGeometry();
    this.altLineGeo.setAttribute('position', new THREE.BufferAttribute(altPos, 3));
    this.altLineMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.42 });
    const altLineMesh = new THREE.Line(this.altLineGeo, this.altLineMat);
    altLineMesh.frustumCulled = false;
    this.group.add(altLineMesh);

    // Pooled single-draw-call target point markers (up to 12 AI cars)
    const ptArray = new Float32Array(MAX_DEBUG_CARS * 3);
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

    // Pooled slipstream cones
    const slipTotal = MAX_DEBUG_CARS * SLIP_VERTS_PER_CAR * 3;
    this.slipGeo = new THREE.BufferGeometry();
    this.slipPosAttr = new THREE.BufferAttribute(new Float32Array(slipTotal), 3);
    this.slipColAttr = new THREE.BufferAttribute(new Float32Array(slipTotal), 3);
    this.slipGeo.setAttribute('position', this.slipPosAttr);
    this.slipGeo.setAttribute('color', this.slipColAttr);
    this.slipGeo.setDrawRange(0, 0);
    this.slipMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    this.slipMesh = new THREE.LineSegments(this.slipGeo, this.slipMat);
    this.slipMesh.frustumCulled = false;
    this.group.add(this.slipMesh);

    // Pooled overtaking / defending target links
    const linkTotal = MAX_DEBUG_CARS * LINK_VERTS_PER_CAR * 3;
    this.linkGeo = new THREE.BufferGeometry();
    this.linkPosAttr = new THREE.BufferAttribute(new Float32Array(linkTotal), 3);
    this.linkColAttr = new THREE.BufferAttribute(new Float32Array(linkTotal), 3);
    this.linkGeo.setAttribute('position', this.linkPosAttr);
    this.linkGeo.setAttribute('color', this.linkColAttr);
    this.linkGeo.setDrawRange(0, 0);
    this.linkMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.linkMesh = new THREE.LineSegments(this.linkGeo, this.linkMat);
    this.linkMesh.frustumCulled = false;
    this.group.add(this.linkMesh);

    // Pooled braking distance vectors
    const brkTotal = MAX_DEBUG_CARS * BRK_VERTS_PER_CAR * 3;
    this.brakeGeo = new THREE.BufferGeometry();
    this.brakePosAttr = new THREE.BufferAttribute(new Float32Array(brkTotal), 3);
    this.brakeColAttr = new THREE.BufferAttribute(new Float32Array(brkTotal), 3);
    this.brakeGeo.setAttribute('position', this.brakePosAttr);
    this.brakeGeo.setAttribute('color', this.brakeColAttr);
    this.brakeGeo.setDrawRange(0, 0);
    this.brakeMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    this.brakeMesh = new THREE.LineSegments(this.brakeGeo, this.brakeMat);
    this.brakeMesh.frustumCulled = false;
    this.group.add(this.brakeMesh);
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
      canvas.width = LABEL_W;
      canvas.height = LABEL_H;
      const ctx = canvas.getContext('2d')!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sMat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
      const label = new THREE.Sprite(sMat);
      label.scale.set(3.65, 0.86, 1);

      this.group.add(line, label);
      cv = { line, posAttr, label, canvas, ctx, texture, lastText: '' };
      this.carVisuals.set(car.config.id, cv);
    }
    return cv;
  }

  private writeSegment(
    posArr: Float32Array,
    colArr: Float32Array,
    vertIdx: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    r: number,
    g: number,
    b: number
  ): number {
    const i0 = vertIdx * 3;
    posArr[i0] = ax;
    posArr[i0 + 1] = ay;
    posArr[i0 + 2] = az;
    colArr[i0] = r;
    colArr[i0 + 1] = g;
    colArr[i0 + 2] = b;

    const i1 = (vertIdx + 1) * 3;
    posArr[i1] = bx;
    posArr[i1 + 1] = by;
    posArr[i1 + 2] = bz;
    colArr[i1] = r;
    colArr[i1 + 1] = g;
    colArr[i1 + 2] = b;
    return vertIdx + 2;
  }

  update(cars: Vehicle[], dt: number): void {
    if (!this.visible) return;
    this.updateTimer += dt;
    const refreshLabels = this.updateTimer >= 0.1;
    if (refreshLabels) this.updateTimer = 0;

    const ptArr = this.targetPointsAttr.array as Float32Array;
    const slipPos = this.slipPosAttr.array as Float32Array;
    const slipCol = this.slipColAttr.array as Float32Array;
    const linkPos = this.linkPosAttr.array as Float32Array;
    const linkCol = this.linkColAttr.array as Float32Array;
    const brkPos = this.brakePosAttr.array as Float32Array;
    const brkCol = this.brakeColAttr.array as Float32Array;

    let ptCount = 0;
    let slipVerts = 0;
    let linkVerts = 0;
    let brkVerts = 0;

    const slipRange = AI_CONFIG.overtake.slipstreamRange;
    const slipHalfW = AI_CONFIG.overtake.slipstreamHalfWidth;
    const nearDist = 3.0;
    const nearHalfW = 1.2;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const fx = Math.sin(car.physics.heading);
      const fz = Math.cos(car.physics.heading);
      const rx = Math.cos(car.physics.heading);
      const rz = -Math.sin(car.physics.heading);

      // 1. Live slipstream wake cone behind every car (brightened when drafted)
      if (i < MAX_DEBUG_CARS) {
        let isDrafted = false;
        for (let j = 0; j < cars.length; j++) {
          if (i === j) continue;
          const other = cars[j];
          const dx = other.physics.x - car.physics.x;
          const dz = other.physics.z - car.physics.z;
          const fwd = dx * fx + dz * fz;
          if (fwd > -nearDist || fwd < -slipRange) continue;
          const lat = Math.abs(dx * rx + dz * rz);
          if (lat <= slipHalfW && (other.slipstreamActive || other.physics.forwardSpeed > 22)) {
            isDrafted = true;
            break;
          }
        }

        const fast = car.physics.forwardSpeed > 22;
        const cr = isDrafted ? 0.22 : fast ? 0.14 : 0.10;
        const cg = isDrafted ? 0.78 : fast ? 0.54 : 0.34;
        const cb = isDrafted ? 1.0 : fast ? 0.80 : 0.52;
        const cy = car.physics.y + 0.22;

        const nlx = car.physics.x - fx * nearDist - rx * nearHalfW;
        const nlz = car.physics.z - fz * nearDist - rz * nearHalfW;
        const nrx = car.physics.x - fx * nearDist + rx * nearHalfW;
        const nrz = car.physics.z - fz * nearDist + rz * nearHalfW;

        const flx = car.physics.x - fx * slipRange - rx * slipHalfW;
        const flz = car.physics.z - fz * slipRange - rz * slipHalfW;
        const frx = car.physics.x - fx * slipRange + rx * slipHalfW;
        const frz = car.physics.z - fz * slipRange + rz * slipHalfW;

        slipVerts = this.writeSegment(slipPos, slipCol, slipVerts, nlx, cy, nlz, flx, cy, flz, cr, cg, cb);
        slipVerts = this.writeSegment(slipPos, slipCol, slipVerts, nrx, cy, nrz, frx, cy, frz, cr, cg, cb);
        slipVerts = this.writeSegment(slipPos, slipCol, slipVerts, nlx, cy, nlz, nrx, cy, nrz, cr, cg, cb);
        slipVerts = this.writeSegment(slipPos, slipCol, slipVerts, flx, cy, flz, frx, cy, frz, cr, cg, cb);
      }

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

      if (ptCount < MAX_DEBUG_CARS) {
        ptArr[ptCount * 3] = car.aiTargetX;
        ptArr[ptCount * 3 + 1] = car.aiTargetY + 0.45;
        ptArr[ptCount * 3 + 2] = car.aiTargetZ;
        ptCount++;
      }

      // 2. Overtaking / defending target link arrow to rival car
      if (
        car.aiTargetCode !== null &&
        linkVerts + LINK_VERTS_PER_CAR <= MAX_DEBUG_CARS * LINK_VERTS_PER_CAR &&
        (car.aiState === 'OVERTAKING' || car.aiState === 'PREPARE_OVERTAKE' || car.aiState === 'DEFENDING')
      ) {
        let targetCar: Vehicle | null = null;
        for (let k = 0; k < cars.length; k++) {
          if (cars[k].config.code === car.aiTargetCode) {
            targetCar = cars[k];
            break;
          }
        }
        if (targetCar) {
          let lr = 0.0;
          let lg = 0.90;
          let lb = 1.0;
          if (car.aiState === 'OVERTAKING') {
            lr = 0.13;
            lg = 0.77;
            lb = 0.37;
          } else if (car.aiState === 'DEFENDING') {
            lr = 0.96;
            lg = 0.62;
            lb = 0.04;
          }

          const ax = car.physics.x;
          const ay = car.physics.y + 0.78;
          const az = car.physics.z;
          const bx = targetCar.physics.x;
          const by = targetCar.physics.y + 0.78;
          const bz = targetCar.physics.z;

          linkVerts = this.writeSegment(linkPos, linkCol, linkVerts, ax, ay, az, bx, by, bz, lr, lg, lb);

          const vx = bx - ax;
          const vz = bz - az;
          const len = Math.hypot(vx, vz);
          if (len > 1.5) {
            const ux = vx / len;
            const uz = vz / len;
            const px = -uz;
            const pz = ux;
            const tipX = ax + vx * 0.78;
            const tipZ = az + vz * 0.78;
            const tipY = ay + (by - ay) * 0.78;
            const back = Math.min(1.6, len * 0.22);
            const wing = back * 0.55;
            linkVerts = this.writeSegment(
              linkPos,
              linkCol,
              linkVerts,
              tipX,
              tipY,
              tipZ,
              tipX - ux * back + px * wing,
              tipY,
              tipZ - uz * back + pz * wing,
              lr,
              lg,
              lb
            );
            linkVerts = this.writeSegment(
              linkPos,
              linkCol,
              linkVerts,
              tipX,
              tipY,
              tipZ,
              tipX - ux * back - px * wing,
              tipY,
              tipZ - uz * back - pz * wing,
              lr,
              lg,
              lb
            );
          }
        }
      }

      // 3. Braking distance vector ahead of AI car
      if (car.aiBrakeDistMeters > 2 && brkVerts + BRK_VERTS_PER_CAR <= MAX_DEBUG_CARS * BRK_VERTS_PER_CAR) {
        const dist = car.aiBrakeDistMeters;
        const by = car.physics.y + 0.28;
        const ex = car.physics.x + fx * dist;
        const ez = car.physics.z + fz * dist;
        const hard = dist > 35 || car.aiLockup;
        const br = 1.0;
        const bg = hard ? 0.12 : 0.30;
        const bb = hard ? 0.12 : 0.16;
        const capW = 1.1;

        brkVerts = this.writeSegment(brkPos, brkCol, brkVerts, car.physics.x, by, car.physics.z, ex, by, ez, br, bg, bb);
        brkVerts = this.writeSegment(
          brkPos,
          brkCol,
          brkVerts,
          ex - rx * capW,
          by,
          ez - rz * capW,
          ex + rx * capW,
          by,
          ez + rz * capW,
          br,
          bg,
          bb
        );
      }

      cv.label.position.set(car.physics.x, car.physics.y + 2.02, car.physics.z);

      if (refreshLabels) {
        const curKmh = Math.round(car.physics.speed * 3.6);
        const sideTag =
          car.aiOvertakeSide !== 0 &&
          (car.aiState === 'OVERTAKING' || car.aiState === 'PREPARE_OVERTAKE' || car.aiState === 'DEFENDING')
            ? car.aiOvertakeSide < 0
              ? ' L'
              : ' R'
            : '';
        const targetTag = car.aiTargetCode ? ` → ${car.aiTargetCode}${sideTag}` : '';
        const text = `${car.config.code} · ${car.aiState}${targetTag}`;
        const brkTag = car.aiBrakeDistMeters > 2 ? ` · BRK ${Math.round(car.aiBrakeDistMeters)}m` : '';
        const sub = `${curKmh}/${car.aiTargetSpeedKmh} KM/H${brkTag}`;
        const key = text + sub;
        if (key !== cv.lastText) {
          cv.lastText = key;
          const ctx = cv.ctx;
          ctx.clearRect(0, 0, LABEL_W, LABEL_H);
          ctx.fillStyle = 'rgba(10,14,22,0.88)';
          ctx.fillRect(0, 0, LABEL_W, LABEL_H);
          ctx.strokeStyle =
            car.aiState === 'OVERTAKING'
              ? '#22C55E'
              : car.aiState === 'DEFENDING'
                ? '#F59E0B'
                : car.aiState === 'RECOVER'
                  ? '#FF2A2A'
                  : '#00E5FF';
          ctx.lineWidth = 3;
          ctx.strokeRect(2, 2, LABEL_W - 4, LABEL_H - 4);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 17px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(text, LABEL_W * 0.5, 27);
          ctx.fillStyle = car.aiBrakeDistMeters > 2 ? '#FF8A65' : '#00E5FF';
          ctx.font = 'bold 16px monospace';
          ctx.fillText(sub, LABEL_W * 0.5, 53);
          cv.texture.needsUpdate = true;
        }
      }
    }

    this.targetPointsGeo.setDrawRange(0, ptCount);
    this.targetPointsAttr.needsUpdate = true;

    this.slipGeo.setDrawRange(0, slipVerts);
    this.slipPosAttr.needsUpdate = true;
    this.slipColAttr.needsUpdate = true;

    this.linkGeo.setDrawRange(0, linkVerts);
    this.linkPosAttr.needsUpdate = true;
    this.linkColAttr.needsUpdate = true;

    this.brakeGeo.setDrawRange(0, brkVerts);
    this.brakePosAttr.needsUpdate = true;
    this.brakeColAttr.needsUpdate = true;
  }

  dispose(): void {
    this.lineGeo.dispose();
    this.lineMat.dispose();
    this.altLineGeo.dispose();
    this.altLineMat.dispose();
    this.targetLineMat.dispose();
    this.targetPointsGeo.dispose();
    this.targetPointsMat.dispose();
    this.slipGeo.dispose();
    this.slipMat.dispose();
    this.linkGeo.dispose();
    this.linkMat.dispose();
    this.brakeGeo.dispose();
    this.brakeMat.dispose();
    this.carVisuals.forEach((cv) => {
      cv.line.geometry.dispose();
      (cv.label.material as THREE.SpriteMaterial).dispose();
      cv.texture.dispose();
    });
    this.carVisuals.clear();
  }
}
