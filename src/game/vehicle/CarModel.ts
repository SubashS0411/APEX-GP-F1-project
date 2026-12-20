import * as THREE from 'three';
import type { DriverConfig, TyreCompound } from '../config';

export interface CarVisualRefs {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lod: THREE.LOD;
  frontWheels: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  drsFlap: THREE.Mesh;
  boostFlame: THREE.Mesh;
  rearLightMat: THREE.MeshStandardMaterial;
  brakeDiscMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightGlow: THREE.Mesh;
  contactShadow: THREE.Mesh;
}

const COMPOUND_COLOR: Record<TyreCompound, string> = {
  S: '#FF2A2A',
  M: '#FFD000',
  H: '#F2F4F8',
  W: '#38BDF8',
};

function makeCarbonWeaveTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171D';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = alt ? '#232832' : '#12151B';
      ctx.fillRect(x, y, 7, 3);
      ctx.fillStyle = alt ? '#181C24' : '#262C37';
      ctx.fillRect(x, y + 4, 7, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

function makeSponsorTexture(text: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 56, 256, 8);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 30);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTyreSidewallTexture(compound: TyreCompound): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14161A';
  ctx.fillRect(0, 0, 256, 256);

  // Colored compound stripe ring
  ctx.strokeStyle = COMPOUND_COLOR[compound];
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0.14, Math.PI * 2 - 0.14);
  ctx.stroke();

  // Inner metallic wheel lip
  ctx.strokeStyle = '#4B525C';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 62, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle tread-less slick sidewall lettering
  ctx.fillStyle = 'rgba(235,240,245,0.82)';
  ctx.font = 'bold 17px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('APEX ZERO', 128, 25);
  ctx.fillText(compound === 'W' ? 'WET' : 'SLICK', 128, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 14, 64, 128, 118);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(canvas);
}

/** Builds a sculpted nose + monocoque profile extruded cleanly along Z. */
function buildSculptedChassisGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.46, 0.16);
  shape.lineTo(0.46, 0.16);
  shape.lineTo(0.50, 0.42);
  shape.quadraticCurveTo(0.42, 0.58, 0.24, 0.58);
  shape.lineTo(-0.24, 0.58);
  shape.quadraticCurveTo(-0.42, 0.58, -0.50, 0.42);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.35,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -1.22);
  return geo;
}

/** Builds a sleek tapered nose cone using LatheGeometry (squashed gently). */
function buildNoseConeGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.02, 0.0),
    new THREE.Vector2(0.14, 0.10),
    new THREE.Vector2(0.22, 0.50),
    new THREE.Vector2(0.29, 1.10),
    new THREE.Vector2(0.36, 1.65),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.rotateX(-Math.PI / 2);
  geo.scale(0.95, 0.52, 1.0);
  geo.translate(0, 0.30, 2.55);
  return geo;
}

/** Builds sculpted aero sidepod with beveled top sweep. */
function buildSidepodGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.24, 0.16);
  shape.lineTo(0.24, 0.16);
  shape.lineTo(0.26, 0.44);
  shape.quadraticCurveTo(0.12, 0.54, -0.22, 0.48);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -1.06);
  return geo;
}

/**
 * Shared procedural F1 car factory with LOD:
 * - Sculpted monocoque, tapered nose cone, sidepods with air inlets, shark fin, airbox
 * - Carbon-fibre weave CanvasTexture on wings, floor, diffuser, halo, and wishbones
 * - Multi-element front wing + footplates, rear wing with DRS flap + beam wing + diffuser strakes
 * - Halo with struts, side mirrors, exposed wishbones & pushrods, brake discs glowing on hard braking
 * - Headlights (for Sunset/Night), blinking rear rain/brake lights, exhaust flame, contact shadow
 */
function makeHeadlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  // Dual overlapping warm-white racing headlight beams fading softly away from the nose (bottom = nose)
  const drawBeam = (bx: number) => {
    const g = ctx.createRadialGradient(bx, 504, 6, bx, 180, 340);
    g.addColorStop(0.0, 'rgba(255,250,235,0.88)');
    g.addColorStop(0.28, 'rgba(245,244,220,0.38)');
    g.addColorStop(0.68, 'rgba(220,232,250,0.10)');
    g.addColorStop(1.0, 'rgba(200,220,255,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - 12, 512);
    ctx.lineTo(bx - 96, 0);
    ctx.lineTo(bx + 96, 0);
    ctx.lineTo(bx + 12, 512);
    ctx.closePath();
    ctx.fill();
  };
  drawBeam(108);
  drawBeam(148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CarModelFactory {
  private readonly geos: Record<string, THREE.BufferGeometry>;
  private readonly sharedMats: Record<string, THREE.Material>;
  private readonly sharedTextures: THREE.Texture[] = [];
  private readonly createdMats: THREE.Material[] = [];

  constructor() {
    const carbonTex = makeCarbonWeaveTexture();
    const shadowTex = makeContactShadowTexture();
    const beamTex = makeHeadlightBeamTexture();
    this.sharedTextures.push(carbonTex, shadowTex, beamTex);

    this.geos = {
      floor: new THREE.BoxGeometry(1.86, 0.07, 4.28),
      floorEdge: new THREE.BoxGeometry(0.06, 0.12, 2.2),
      chassis: buildSculptedChassisGeo(),
      nose: buildNoseConeGeo(),
      sidepod: buildSidepodGeo(),
      sideInlet: new THREE.BoxGeometry(0.36, 0.20, 0.08),
      engineCover: new THREE.BoxGeometry(0.50, 0.42, 1.48),
      sharkFin: new THREE.BoxGeometry(0.045, 0.42, 1.05),
      airbox: new THREE.BoxGeometry(0.30, 0.28, 0.44),
      cockpitRim: new THREE.BoxGeometry(0.60, 0.12, 0.92),
      helmet: new THREE.SphereGeometry(0.175, 14, 12),
      visor: new THREE.BoxGeometry(0.25, 0.085, 0.14),
      halo: new THREE.TorusGeometry(0.285, 0.032, 8, 18, Math.PI),
      haloPillar: new THREE.CylinderGeometry(0.022, 0.026, 0.34, 8),
      haloSideStrut: new THREE.CylinderGeometry(0.02, 0.02, 0.32, 8),
      mirrorStalk: new THREE.BoxGeometry(0.18, 0.025, 0.05),
      mirrorHead: new THREE.BoxGeometry(0.18, 0.085, 0.10),
      frontWingMain: new THREE.BoxGeometry(2.02, 0.04, 0.42),
      frontWingFlap: new THREE.BoxGeometry(1.94, 0.038, 0.24),
      frontWingUpper: new THREE.BoxGeometry(1.82, 0.032, 0.18),
      frontEndplate: new THREE.BoxGeometry(0.05, 0.28, 0.58),
      frontFootplate: new THREE.BoxGeometry(0.14, 0.03, 0.56),
      rearWingMain: new THREE.BoxGeometry(1.08, 0.05, 0.34),
      rearWingFlap: new THREE.BoxGeometry(1.08, 0.17, 0.05),
      beamWing: new THREE.BoxGeometry(0.92, 0.045, 0.24),
      rearEndplate: new THREE.BoxGeometry(0.05, 0.54, 0.52),
      rearPylon: new THREE.BoxGeometry(0.055, 0.50, 0.28),
      diffuser: new THREE.BoxGeometry(1.10, 0.18, 0.38),
      diffuserStrake: new THREE.BoxGeometry(0.035, 0.19, 0.42),
      exhaust: new THREE.CylinderGeometry(0.065, 0.08, 0.26, 12),
      rainLight: new THREE.BoxGeometry(0.16, 0.11, 0.06),
      headlightBar: new THREE.BoxGeometry(0.16, 0.05, 0.06),
      headlightCone: new THREE.PlaneGeometry(7.2, 22),
      wishboneF: new THREE.BoxGeometry(0.64, 0.032, 0.055),
      pushrod: new THREE.BoxGeometry(0.56, 0.024, 0.035),
      wishboneR: new THREE.BoxGeometry(0.66, 0.038, 0.06),
      frontTyre: new THREE.CylinderGeometry(0.33, 0.33, 0.35, 22),
      rearTyre: new THREE.CylinderGeometry(0.35, 0.35, 0.45, 22),
      rim: new THREE.CylinderGeometry(0.195, 0.195, 0.47, 16),
      brakeDisc: new THREE.CylinderGeometry(0.155, 0.155, 0.07, 16),
      numberPlane: new THREE.PlaneGeometry(0.34, 0.34),
      wingTextPlane: new THREE.PlaneGeometry(0.94, 0.16),
      sideDecalPlane: new THREE.PlaneGeometry(0.92, 0.20),
      flame: new THREE.ConeGeometry(0.12, 0.92, 10),
      shadowDisc: new THREE.PlaneGeometry(2.65, 5.75),
      lodHull: new THREE.BoxGeometry(1.82, 0.56, 4.75),
    };

    this.geos.frontTyre.rotateZ(Math.PI / 2);
    this.geos.rearTyre.rotateZ(Math.PI / 2);
    this.geos.rim.rotateZ(Math.PI / 2);
    this.geos.brakeDisc.rotateZ(Math.PI / 2);
    this.geos.exhaust.rotateX(Math.PI / 2);
    this.geos.flame.rotateX(-Math.PI / 2);
    this.geos.shadowDisc.rotateX(-Math.PI / 2);
    this.geos.headlightCone.rotateX(-Math.PI / 2);
    this.geos.headlightCone.rotateY(Math.PI);

    this.sharedMats = {
      carbon: new THREE.MeshStandardMaterial({ color: 0xffffff, map: carbonTex, roughness: 0.44, metalness: 0.28 }),
      darkInlet: new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.92, metalness: 0.1 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x131519, roughness: 0.90, metalness: 0.02 }),
      rimMetal: new THREE.MeshStandardMaterial({ color: 0x3b434f, roughness: 0.26, metalness: 0.88 }),
      exhaustMetal: new THREE.MeshStandardMaterial({ color: 0x7a828f, roughness: 0.24, metalness: 0.92 }),
      visorDark: new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.06, metalness: 0.95, clearcoat: 1.0 }),
      flame: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.92 }),
      headlightGlow: new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -6,
      }),
      shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.86 }),
    };
  }

  buildCar(driver: DriverConfig): CarVisualRefs {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // Contact shadow grounding plane (used as fallback on Low quality and grounds tyres nicely on High)
    const contactShadow = new THREE.Mesh(this.geos.shadowDisc, this.sharedMats.shadow);
    contactShadow.position.set(0, 0.032, 0);
    root.add(contactShadow);

    // Clearcoat glossy livery paint
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(driver.primaryColor),
      roughness: 0.20,
      metalness: 0.38,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const secondaryMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(driver.secondaryColor),
      roughness: 0.28,
      metalness: 0.24,
      clearcoat: 0.72,
    });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(driver.helmetColor),
      roughness: 0.14,
      metalness: 0.32,
      clearcoat: 1.0,
    });
    const rearLightMat = new THREE.MeshStandardMaterial({
      color: 0x3b0808,
      emissive: 0xff1a1a,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });
    const brakeDiscMat = new THREE.MeshStandardMaterial({
      color: 0x525864,
      emissive: 0xff4500,
      emissiveIntensity: 0.0,
      roughness: 0.38,
      metalness: 0.85,
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdff2ff,
      emissiveIntensity: 0.2,
      roughness: 0.15,
    });

    const tyreSideTex = makeTyreSidewallTexture(driver.compound);
    const tyreSideMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tyreSideTex, roughness: 0.62 });
    const numTex = makeNumberTexture(driver.number, driver.primaryColor, driver.secondaryColor);
    const numMat = new THREE.MeshBasicMaterial({ map: numTex });
    const wingTex = makeSponsorTexture(driver.code + ' GP', driver.secondaryColor, driver.accentColor, driver.primaryColor);
    const wingTextMat = new THREE.MeshBasicMaterial({ map: wingTex });
    const sideTex = makeSponsorTexture('VELO · APEX', driver.primaryColor, driver.secondaryColor, driver.accentColor);
    const sideDecalMat = new THREE.MeshBasicMaterial({ map: sideTex });

    this.sharedTextures.push(tyreSideTex, numTex, wingTex, sideTex);
    this.createdMats.push(paintMat, secondaryMat, helmetMat, rearLightMat, brakeDiscMat, headlightMat, tyreSideMat, numMat, wingTextMat, sideDecalMat);

    // Build High-Detail group & Far-LOD simplified hull
    const detail = new THREE.Group();
    const far = new THREE.Group();
    const farHull = new THREE.Mesh(this.geos.lodHull, paintMat);
    farHull.position.set(0, 0.42, -0.05);
    far.add(farHull);

    // Floor & aero side strakes
    const floor = new THREE.Mesh(this.geos.floor, this.sharedMats.carbon);
    floor.position.set(0, 0.16, -0.10);
    floor.castShadow = true;
    const fEdgeL = new THREE.Mesh(this.geos.floorEdge, this.sharedMats.carbon);
    fEdgeL.position.set(0.92, 0.19, -0.20);
    const fEdgeR = new THREE.Mesh(this.geos.floorEdge, this.sharedMats.carbon);
    fEdgeR.position.set(-0.92, 0.19, -0.20);
    detail.add(floor, fEdgeL, fEdgeR);

    // Sculpted monocoque chassis & tapered nose cone
    const chassis = new THREE.Mesh(this.geos.chassis, paintMat);
    chassis.castShadow = true;
    const nose = new THREE.Mesh(this.geos.nose, paintMat);
    nose.castShadow = true;
    detail.add(chassis, nose);

    // Sculpted sidepods + dark inlets + sponsor decals
    const leftPod = new THREE.Mesh(this.geos.sidepod, paintMat);
    leftPod.position.set(0.64, 0, -0.05);
    leftPod.castShadow = true;
    const rightPod = new THREE.Mesh(this.geos.sidepod, paintMat);
    rightPod.position.set(-0.64, 0, -0.05);
    rightPod.castShadow = true;
    const inletL = new THREE.Mesh(this.geos.sideInlet, this.sharedMats.darkInlet);
    inletL.position.set(0.64, 0.36, 0.68);
    const inletR = new THREE.Mesh(this.geos.sideInlet, this.sharedMats.darkInlet);
    inletR.position.set(-0.64, 0.36, 0.68);
    const decalL = new THREE.Mesh(this.geos.sideDecalPlane, sideDecalMat);
    decalL.position.set(0.925, 0.33, -0.26);
    decalL.rotation.y = Math.PI / 2;
    const decalR = new THREE.Mesh(this.geos.sideDecalPlane, sideDecalMat);
    decalR.position.set(-0.925, 0.33, -0.26);
    decalR.rotation.y = -Math.PI / 2;
    detail.add(leftPod, rightPod, inletL, inletR, decalL, decalR);

    // Engine cover, airbox roll-hoop & shark fin
    const cover = new THREE.Mesh(this.geos.engineCover, paintMat);
    cover.position.set(0, 0.62, -0.96);
    cover.rotation.x = -0.14;
    cover.castShadow = true;
    const sharkFin = new THREE.Mesh(this.geos.sharkFin, secondaryMat);
    sharkFin.position.set(0, 0.85, -1.24);
    const airbox = new THREE.Mesh(this.geos.airbox, secondaryMat);
    airbox.position.set(0, 0.92, -0.45);
    detail.add(cover, sharkFin, airbox);

    // Cockpit, halo with proper front & side struts, driver helmet & visor
    const cockpitRim = new THREE.Mesh(this.geos.cockpitRim, this.sharedMats.carbon);
    cockpitRim.position.set(0, 0.56, 0.05);
    const halo = new THREE.Mesh(this.geos.halo, this.sharedMats.carbon);
    halo.position.set(0, 0.74, 0.14);
    halo.rotation.x = Math.PI / 2 - 0.16;
    const haloPillar = new THREE.Mesh(this.geos.haloPillar, this.sharedMats.carbon);
    haloPillar.position.set(0, 0.65, 0.44);
    haloPillar.rotation.x = -0.44;
    const hStrutL = new THREE.Mesh(this.geos.haloSideStrut, this.sharedMats.carbon);
    hStrutL.position.set(0.27, 0.67, -0.10);
    hStrutL.rotation.z = -0.35;
    const hStrutR = new THREE.Mesh(this.geos.haloSideStrut, this.sharedMats.carbon);
    hStrutR.position.set(-0.27, 0.67, -0.10);
    hStrutR.rotation.z = 0.35;
    const helmet = new THREE.Mesh(this.geos.helmet, helmetMat);
    helmet.position.set(0, 0.73, 0.02);
    const visor = new THREE.Mesh(this.geos.visor, this.sharedMats.visorDark);
    visor.position.set(0, 0.74, 0.16);
    detail.add(cockpitRim, halo, haloPillar, hStrutL, hStrutR, helmet, visor);

    // Side mirrors with stalks
    const mStalkL = new THREE.Mesh(this.geos.mirrorStalk, this.sharedMats.carbon);
    mStalkL.position.set(0.56, 0.60, 0.36);
    const mHeadL = new THREE.Mesh(this.geos.mirrorHead, paintMat);
    mHeadL.position.set(0.68, 0.62, 0.36);
    const mStalkR = new THREE.Mesh(this.geos.mirrorStalk, this.sharedMats.carbon);
    mStalkR.position.set(-0.56, 0.60, 0.36);
    const mHeadR = new THREE.Mesh(this.geos.mirrorHead, paintMat);
    mHeadR.position.set(-0.68, 0.62, 0.36);
    detail.add(mStalkL, mHeadL, mStalkR, mHeadR);

    // Nose & shark fin numbers
    const noseNum = new THREE.Mesh(this.geos.numberPlane, numMat);
    noseNum.position.set(0, 0.49, 1.38);
    noseNum.rotation.x = -Math.PI / 2 + 0.12;
    const finNumL = new THREE.Mesh(this.geos.numberPlane, numMat);
    finNumL.position.set(0.026, 0.86, -1.24);
    finNumL.rotation.y = Math.PI / 2;
    const finNumR = new THREE.Mesh(this.geos.numberPlane, numMat);
    finNumR.position.set(-0.026, 0.86, -1.24);
    finNumR.rotation.y = -Math.PI / 2;
    detail.add(noseNum, finNumL, finNumR);

    // Headlight LED strips + volumetric beam cone for Night/Sunset
    const hlL = new THREE.Mesh(this.geos.headlightBar, headlightMat);
    hlL.position.set(0.18, 0.34, 2.34);
    const hlR = new THREE.Mesh(this.geos.headlightBar, headlightMat);
    hlR.position.set(-0.18, 0.34, 2.34);
    const headlightGlow = new THREE.Mesh(this.geos.headlightCone, this.sharedMats.headlightGlow);
    headlightGlow.position.set(0, 0.085, 13.3);
    headlightGlow.visible = false;
    detail.add(hlL, hlR, headlightGlow);

    // Layered multi-element front wing + endplates + footplates
    const fWingMain = new THREE.Mesh(this.geos.frontWingMain, this.sharedMats.carbon);
    fWingMain.position.set(0, 0.15, 2.38);
    fWingMain.castShadow = true;
    const fWingFlap = new THREE.Mesh(this.geos.frontWingFlap, paintMat);
    fWingFlap.position.set(0, 0.22, 2.26);
    fWingFlap.rotation.x = 0.22;
    const fWingUpper = new THREE.Mesh(this.geos.frontWingUpper, secondaryMat);
    fWingUpper.position.set(0, 0.29, 2.15);
    fWingUpper.rotation.x = 0.32;
    const fEndL = new THREE.Mesh(this.geos.frontEndplate, secondaryMat);
    fEndL.position.set(1.0, 0.25, 2.30);
    const fEndR = new THREE.Mesh(this.geos.frontEndplate, secondaryMat);
    fEndR.position.set(-1.0, 0.25, 2.30);
    const fFootL = new THREE.Mesh(this.geos.frontFootplate, this.sharedMats.carbon);
    fFootL.position.set(0.95, 0.12, 2.30);
    const fFootR = new THREE.Mesh(this.geos.frontFootplate, this.sharedMats.carbon);
    fFootR.position.set(-0.95, 0.12, 2.30);
    detail.add(fWingMain, fWingFlap, fWingUpper, fEndL, fEndR, fFootL, fFootR);

    // Rear wing + DRS flap + beam wing + dual pylons + sponsor strip
    const rPylonL = new THREE.Mesh(this.geos.rearPylon, this.sharedMats.carbon);
    rPylonL.position.set(0.14, 0.62, -2.06);
    const rPylonR = new THREE.Mesh(this.geos.rearPylon, this.sharedMats.carbon);
    rPylonR.position.set(-0.14, 0.62, -2.06);
    const beamWing = new THREE.Mesh(this.geos.beamWing, this.sharedMats.carbon);
    beamWing.position.set(0, 0.48, -2.14);
    const rWingMain = new THREE.Mesh(this.geos.rearWingMain, this.sharedMats.carbon);
    rWingMain.position.set(0, 0.89, -2.20);
    rWingMain.castShadow = true;
    const drsFlap = new THREE.Mesh(this.geos.rearWingFlap, paintMat);
    drsFlap.position.set(0, 1.01, -2.28);
    drsFlap.rotation.x = -0.22;
    const rEndL = new THREE.Mesh(this.geos.rearEndplate, secondaryMat);
    rEndL.position.set(0.56, 0.78, -2.18);
    const rEndR = new THREE.Mesh(this.geos.rearEndplate, secondaryMat);
    rEndR.position.set(-0.56, 0.78, -2.18);
    const rearText = new THREE.Mesh(this.geos.wingTextPlane, wingTextMat);
    rearText.position.set(0, 1.01, -2.32);
    rearText.rotation.y = Math.PI;
    detail.add(rPylonL, rPylonR, beamWing, rWingMain, drsFlap, rEndL, rEndR, rearText);

    // Diffuser with vertical aero strakes, exhaust, rear rain light, boost flame
    const diffuser = new THREE.Mesh(this.geos.diffuser, this.sharedMats.carbon);
    diffuser.position.set(0, 0.24, -2.12);
    detail.add(diffuser);
    for (const sx of [-0.38, -0.14, 0.14, 0.38]) {
      const strake = new THREE.Mesh(this.geos.diffuserStrake, this.sharedMats.carbon);
      strake.position.set(sx, 0.22, -2.18);
      detail.add(strake);
    }
    const exhaust = new THREE.Mesh(this.geos.exhaust, this.sharedMats.exhaustMetal);
    exhaust.position.set(0, 0.44, -2.04);
    const rainLight = new THREE.Mesh(this.geos.rainLight, rearLightMat);
    rainLight.position.set(0, 0.34, -2.28);
    const boostFlame = new THREE.Mesh(this.geos.flame, this.sharedMats.flame);
    boostFlame.position.set(0, 0.44, -2.56);
    boostFlame.visible = false;
    detail.add(exhaust, rainLight, boostFlame);

    // Exposed suspension wishbones & pushrods
    const wbSpecs: [number, number, number, boolean][] = [
      [0.52, 0.28, 1.48, true],
      [-0.52, 0.28, 1.48, true],
      [0.52, 0.32, -1.62, false],
      [-0.52, 0.32, -1.62, false],
    ];
    for (const [wx, wy, wz, isFront] of wbSpecs) {
      const wb = new THREE.Mesh(isFront ? this.geos.wishboneF : this.geos.wishboneR, this.sharedMats.carbon);
      wb.position.set(wx, wy, wz);
      const pr = new THREE.Mesh(this.geos.pushrod, this.sharedMats.carbon);
      pr.position.set(wx * 0.85, wy + 0.12, wz);
      pr.rotation.z = wx > 0 ? -0.45 : 0.45;
      detail.add(wb, pr);
    }

    const lod = new THREE.LOD();
    lod.addLevel(detail, 0);
    lod.addLevel(far, 72);
    bodyGroup.add(lod);

    // Four exposed wheels (kept outside LOD so wheels always spin & steer!)
    const frontWheels: THREE.Group[] = [];
    const wheelMeshes: THREE.Object3D[] = [];
    const wheelSpecs: [number, number, number, boolean][] = [
      [0.88, 0.33, 1.48, true],
      [-0.88, 0.33, 1.48, true],
      [0.94, 0.35, -1.62, false],
      [-0.94, 0.35, -1.62, false],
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
      const disc = new THREE.Mesh(this.geos.brakeDisc, brakeDiscMat);
      disc.position.x = wx > 0 ? -0.14 : 0.14;
      wheelGrp.add(tyre, rim);
      pivot.add(wheelGrp, disc);
      root.add(pivot);
      wheelMeshes.push(wheelGrp);
      if (isFront) frontWheels.push(pivot);
    }

    return {
      root,
      bodyGroup,
      lod,
      frontWheels,
      wheelMeshes,
      drsFlap,
      boostFlame,
      rearLightMat,
      brakeDiscMat,
      headlightMat,
      headlightGlow,
      contactShadow,
    };
  }

  dispose(): void {
    Object.values(this.geos).forEach((g) => g.dispose());
    Object.values(this.sharedMats).forEach((m) => m.dispose());
    this.createdMats.forEach((m) => m.dispose());
    this.sharedTextures.forEach((t) => t.dispose());
  }
}
