import * as THREE from 'three';
import type { DriverConfig, TyreCompound } from '../config';

export interface CarVisualRefs {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  drsFlap: THREE.Mesh;
  boostFlame: THREE.Mesh;
  rearLightMat: THREE.MeshStandardMaterial;
}

const COMPOUND_COLOR: Record<TyreCompound, string> = {
  S: '#FF2A2A',
  M: '#FFD000',
  H: '#F2F4F8',
};

function makeNumberTexture(num: number, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = fg;
  ctx.font = 'bold 84px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWingTextTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTyreSidewallTexture(compound: TyreCompound): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#181A1F';
  ctx.fillRect(0, 0, 256, 256);

  // Colored compound stripe ring
  ctx.strokeStyle = COMPOUND_COLOR[compound];
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0.2, Math.PI * 2 - 0.2);
  ctx.stroke();

  // Subtle rim ring
  ctx.strokeStyle = '#4B525C';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 62, 0, Math.PI * 2);
  ctx.stroke();

  // Tiny white sidewall lettering
  ctx.fillStyle = 'rgba(235,240,245,0.75)';
  ctx.font = 'bold 16px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('APEX', 128, 26);
  ctx.fillText('SLICK', 128, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 118);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.30)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Shared procedural F1 car factory: creates reusable geometries and shared dark carbon/rubber
 * materials once, building distinct liveried open-wheel F1 cars with clearcoat paint, halo,
 * wings, exposed suspension, driver helmet, wheel compound stripes, boost flame, and contact shadow.
 */
export class CarModelFactory {
  private readonly geos: Record<string, THREE.BufferGeometry>;
  private readonly sharedMats: Record<string, THREE.Material>;
  private readonly sharedTextures: THREE.Texture[] = [];
  private readonly createdMats: THREE.Material[] = [];

  constructor() {
    this.geos = {
      floor: new THREE.BoxGeometry(1.78, 0.08, 4.15),
      chassis: new THREE.BoxGeometry(0.92, 0.42, 2.55),
      nose: new THREE.BoxGeometry(0.54, 0.28, 1.55),
      noseTip: new THREE.BoxGeometry(0.38, 0.16, 0.42),
      sidepod: new THREE.BoxGeometry(0.46, 0.34, 1.78),
      engineCover: new THREE.BoxGeometry(0.56, 0.42, 1.38),
      sharkFin: new THREE.BoxGeometry(0.05, 0.38, 0.95),
      airbox: new THREE.BoxGeometry(0.32, 0.28, 0.46),
      cockpitRim: new THREE.BoxGeometry(0.62, 0.14, 0.92),
      helmet: new THREE.SphereGeometry(0.18, 14, 12),
      visor: new THREE.BoxGeometry(0.26, 0.085, 0.14),
      frontWingMain: new THREE.BoxGeometry(1.96, 0.045, 0.44),
      frontWingFlap: new THREE.BoxGeometry(1.92, 0.04, 0.26),
      frontEndplate: new THREE.BoxGeometry(0.05, 0.26, 0.56),
      rearWingMain: new THREE.BoxGeometry(1.06, 0.05, 0.34),
      rearWingFlap: new THREE.BoxGeometry(1.06, 0.16, 0.05),
      rearEndplate: new THREE.BoxGeometry(0.05, 0.52, 0.48),
      rearPylon: new THREE.BoxGeometry(0.06, 0.48, 0.28),
      diffuser: new THREE.BoxGeometry(1.08, 0.18, 0.36),
      exhaust: new THREE.CylinderGeometry(0.065, 0.08, 0.24, 10),
      rainLight: new THREE.BoxGeometry(0.16, 0.1, 0.06),
      wishboneF: new THREE.BoxGeometry(0.62, 0.035, 0.06),
      wishboneR: new THREE.BoxGeometry(0.64, 0.04, 0.065),
      frontTyre: new THREE.CylinderGeometry(0.33, 0.33, 0.34, 20),
      rearTyre: new THREE.CylinderGeometry(0.35, 0.35, 0.44, 20),
      rim: new THREE.CylinderGeometry(0.19, 0.19, 0.46, 14),
      numberPlane: new THREE.PlaneGeometry(0.36, 0.36),
      wingTextPlane: new THREE.PlaneGeometry(0.92, 0.16),
      flame: new THREE.ConeGeometry(0.11, 0.85, 10),
      shadowDisc: new THREE.PlaneGeometry(2.55, 5.6),
      halo: new THREE.TorusGeometry(0.28, 0.032, 8, 16, Math.PI),
      haloPillar: new THREE.CylinderGeometry(0.025, 0.025, 0.3, 8),
    };

    // Pre-rotate wheel/exhaust/flame primitives for clean local transforms
    this.geos.frontTyre.rotateZ(Math.PI / 2);
    this.geos.rearTyre.rotateZ(Math.PI / 2);
    this.geos.rim.rotateZ(Math.PI / 2);
    this.geos.exhaust.rotateX(Math.PI / 2);
    this.geos.flame.rotateX(-Math.PI / 2);
    this.geos.shadowDisc.rotateX(-Math.PI / 2);

    const shadowTex = makeContactShadowTexture();
    this.sharedTextures.push(shadowTex);

    this.sharedMats = {
      carbon: new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.56, metalness: 0.25 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9, metalness: 0.02 }),
      rimMetal: new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.32, metalness: 0.82 }),
      exhaustMetal: new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.28, metalness: 0.9 }),
      visorDark: new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.08, metalness: 0.9, clearcoat: 1.0 }),
      flame: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.9 }),
      shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }),
    };
  }

  buildCar(driver: DriverConfig): CarVisualRefs {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // Contact shadow grounding plane
    const shadow = new THREE.Mesh(this.geos.shadowDisc, this.sharedMats.shadow);
    shadow.position.set(0, 0.03, 0);
    root.add(shadow);

    // Clearcoat glossy livery paint
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(driver.primaryColor),
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const secondaryMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(driver.secondaryColor),
      roughness: 0.3,
      metalness: 0.22,
      clearcoat: 0.65,
    });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(driver.helmetColor),
      roughness: 0.15,
      metalness: 0.25,
      clearcoat: 1.0,
    });
    const rearLightMat = new THREE.MeshStandardMaterial({
      color: 0x3b0808,
      emissive: 0xff1a1a,
      emissiveIntensity: 0.8,
      roughness: 0.3,
    });

    const tyreSideTex = makeTyreSidewallTexture(driver.compound);
    const tyreSideMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tyreSideTex, roughness: 0.62 });
    const numTex = makeNumberTexture(driver.number, driver.primaryColor, driver.secondaryColor);
    const numMat = new THREE.MeshBasicMaterial({ map: numTex });
    const wingTex = makeWingTextTexture(driver.code + ' GP', driver.secondaryColor, driver.accentColor);
    const wingTextMat = new THREE.MeshBasicMaterial({ map: wingTex });

    this.sharedTextures.push(tyreSideTex, numTex, wingTex);
    this.createdMats.push(paintMat, secondaryMat, helmetMat, rearLightMat, tyreSideMat, numMat, wingTextMat);

    // Forward direction is +Z
    // Floor / underbody aero plank
    const floor = new THREE.Mesh(this.geos.floor, this.sharedMats.carbon);
    floor.position.set(0, 0.16, -0.1);
    floor.castShadow = true;
    bodyGroup.add(floor);

    // Central monocoque chassis
    const chassis = new THREE.Mesh(this.geos.chassis, paintMat);
    chassis.position.set(0, 0.38, -0.05);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    // Tapered nose cone
    const nose = new THREE.Mesh(this.geos.nose, paintMat);
    nose.position.set(0, 0.32, 1.55);
    nose.rotation.x = 0.08;
    nose.castShadow = true;
    bodyGroup.add(nose);

    const noseTip = new THREE.Mesh(this.geos.noseTip, secondaryMat);
    noseTip.position.set(0, 0.22, 2.38);
    noseTip.castShadow = true;
    bodyGroup.add(noseTip);

    // Sculpted sidepods
    const leftPod = new THREE.Mesh(this.geos.sidepod, paintMat);
    leftPod.position.set(0.64, 0.36, -0.25);
    leftPod.castShadow = true;
    const rightPod = new THREE.Mesh(this.geos.sidepod, paintMat);
    rightPod.position.set(-0.64, 0.36, -0.25);
    rightPod.castShadow = true;
    bodyGroup.add(leftPod, rightPod);

    // Engine cover, airbox, and shark fin
    const cover = new THREE.Mesh(this.geos.engineCover, paintMat);
    cover.position.set(0, 0.62, -0.95);
    cover.rotation.x = -0.14;
    cover.castShadow = true;
    bodyGroup.add(cover);

    const sharkFin = new THREE.Mesh(this.geos.sharkFin, secondaryMat);
    sharkFin.position.set(0, 0.84, -1.2);
    bodyGroup.add(sharkFin);

    const airbox = new THREE.Mesh(this.geos.airbox, secondaryMat);
    airbox.position.set(0, 0.92, -0.45);
    bodyGroup.add(airbox);

    // Cockpit opening, halo safety arch & driver helmet
    const cockpitRim = new THREE.Mesh(this.geos.cockpitRim, this.sharedMats.carbon);
    cockpitRim.position.set(0, 0.56, 0.05);
    bodyGroup.add(cockpitRim);

    const halo = new THREE.Mesh(this.geos.halo, this.sharedMats.carbon);
    halo.position.set(0, 0.72, 0.16);
    halo.rotation.x = Math.PI / 2 - 0.18;
    bodyGroup.add(halo);

    const haloPillar = new THREE.Mesh(this.geos.haloPillar, this.sharedMats.carbon);
    haloPillar.position.set(0, 0.66, 0.44);
    haloPillar.rotation.x = -0.45;
    bodyGroup.add(haloPillar);

    const helmet = new THREE.Mesh(this.geos.helmet, helmetMat);
    helmet.position.set(0, 0.72, 0.02);
    const visor = new THREE.Mesh(this.geos.visor, this.sharedMats.visorDark);
    visor.position.set(0, 0.73, 0.16);
    bodyGroup.add(helmet, visor);

    // Number plates on nose and shark fin
    const noseNum = new THREE.Mesh(this.geos.numberPlane, numMat);
    noseNum.position.set(0, 0.47, 1.35);
    noseNum.rotation.x = -Math.PI / 2 + 0.08;
    bodyGroup.add(noseNum);

    // Multi-element front wing + endplates
    const fWingMain = new THREE.Mesh(this.geos.frontWingMain, this.sharedMats.carbon);
    fWingMain.position.set(0, 0.15, 2.38);
    fWingMain.castShadow = true;
    const fWingFlap = new THREE.Mesh(this.geos.frontWingFlap, paintMat);
    fWingFlap.position.set(0, 0.24, 2.26);
    fWingFlap.rotation.x = 0.22;
    const fEndL = new THREE.Mesh(this.geos.frontEndplate, secondaryMat);
    fEndL.position.set(0.98, 0.24, 2.32);
    const fEndR = new THREE.Mesh(this.geos.frontEndplate, secondaryMat);
    fEndR.position.set(-0.98, 0.24, 2.32);
    bodyGroup.add(fWingMain, fWingFlap, fEndL, fEndR);

    // Rear wing + DRS flap + endplates + sponsor strip
    const rPylon = new THREE.Mesh(this.geos.rearPylon, this.sharedMats.carbon);
    rPylon.position.set(0, 0.62, -2.05);
    const rWingMain = new THREE.Mesh(this.geos.rearWingMain, this.sharedMats.carbon);
    rWingMain.position.set(0, 0.88, -2.18);
    rWingMain.castShadow = true;
    const drsFlap = new THREE.Mesh(this.geos.rearWingFlap, paintMat);
    drsFlap.position.set(0, 0.99, -2.26);
    drsFlap.rotation.x = -0.22;
    const rEndL = new THREE.Mesh(this.geos.rearEndplate, secondaryMat);
    rEndL.position.set(0.55, 0.78, -2.16);
    const rEndR = new THREE.Mesh(this.geos.rearEndplate, secondaryMat);
    rEndR.position.set(-0.55, 0.78, -2.16);
    const rearText = new THREE.Mesh(this.geos.wingTextPlane, wingTextMat);
    rearText.position.set(0, 0.99, -2.30);
    rearText.rotation.y = Math.PI;
    bodyGroup.add(rPylon, rWingMain, drsFlap, rEndL, rEndR, rearText);

    // Diffuser, central exhaust, rear rain light, and boost flame cone
    const diffuser = new THREE.Mesh(this.geos.diffuser, this.sharedMats.carbon);
    diffuser.position.set(0, 0.24, -2.1);
    const exhaust = new THREE.Mesh(this.geos.exhaust, this.sharedMats.exhaustMetal);
    exhaust.position.set(0, 0.44, -2.02);
    const rainLight = new THREE.Mesh(this.geos.rainLight, rearLightMat);
    rainLight.position.set(0, 0.34, -2.26);
    const boostFlame = new THREE.Mesh(this.geos.flame, this.sharedMats.flame);
    boostFlame.position.set(0, 0.44, -2.52);
    boostFlame.visible = false;
    bodyGroup.add(diffuser, exhaust, rainLight, boostFlame);

    // Exposed suspension wishbones
    const wbPositions: [number, number, number, boolean][] = [
      [0.52, 0.3, 1.48, true],
      [-0.52, 0.3, 1.48, true],
      [0.52, 0.33, -1.62, false],
      [-0.52, 0.33, -1.62, false],
    ];
    for (const [wx, wy, wz, isFront] of wbPositions) {
      const wb = new THREE.Mesh(isFront ? this.geos.wishboneF : this.geos.wishboneR, this.sharedMats.carbon);
      wb.position.set(wx, wy, wz);
      bodyGroup.add(wb);
    }

    // Four exposed wheels with compound sidewall texture & rims
    const frontWheels: THREE.Group[] = [];
    const wheelMeshes: THREE.Object3D[] = [];
    const wheelSpecs: [number, number, number, boolean][] = [
      [0.86, 0.33, 1.48, true],
      [-0.86, 0.33, 1.48, true],
      [0.92, 0.35, -1.62, false],
      [-0.92, 0.35, -1.62, false],
    ];
    for (const [wx, wy, wz, isFront] of wheelSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy, wz);
      const wheelGrp = new THREE.Group();
      const tyre = new THREE.Mesh(
        isFront ? this.geos.frontTyre : this.geos.rearTyre,
        [this.sharedMats.rubber, tyreSideMat, tyreSideMat]
      );
      tyre.castShadow = true;
      const rim = new THREE.Mesh(this.geos.rim, this.sharedMats.rimMetal);
      wheelGrp.add(tyre, rim);
      pivot.add(wheelGrp);
      root.add(pivot);
      wheelMeshes.push(wheelGrp);
      if (isFront) frontWheels.push(pivot);
    }

    return {
      root,
      bodyGroup,
      frontWheels,
      wheelMeshes,
      drsFlap,
      boostFlame,
      rearLightMat,
    };
  }

  dispose(): void {
    Object.values(this.geos).forEach((g) => g.dispose());
    Object.values(this.sharedMats).forEach((m) => m.dispose());
    this.createdMats.forEach((m) => m.dispose());
    this.sharedTextures.forEach((t) => t.dispose());
  }
}
