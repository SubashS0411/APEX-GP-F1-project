import * as THREE from 'three';
import { CONFIG } from '../config';
import type { GraphicsQuality, TimeOfDay } from '../types';
import type { TrackGenerator } from './TrackGenerator';

export interface SceneryBuildResult {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  update: (elapsedSeconds: number, dt: number, playerX: number, playerZ: number) => void;
  applyTimeOfDay: (tod: TimeOfDay) => void;
  applyQuality: (quality: GraphicsQuality) => void;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

function makeBoardTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F4F6F9';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#18202C';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 150);
  ctx.fillStyle = '#10141C';
  ctx.font = 'bold 96px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 86);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeSponsorBillboardTexture(brand: string, bg: string, fg: string, accent: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 108, 512, 20);
  ctx.fillStyle = fg;
  ctx.font = 'bold 62px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, 256, 58);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeLedScreenTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090D14';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#D91A22';
  ctx.fillRect(0, 0, 512, 46);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px "Segoe UI", Arial, sans-serif';
  ctx.fillText('APEX GRAND PRIX  ·  LIVE', 20, 32);
  ctx.fillStyle = '#00E5FF';
  ctx.fillRect(20, 68, 150, 162);
  ctx.fillStyle = '#090D14';
  ctx.font = 'bold 54px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('P1', 95, 134);
  ctx.font = 'bold 24px monospace';
  ctx.fillText('ROS', 95, 178);
  ctx.textAlign = 'left';
  const rows = ['1. V. ROSSI     1:18.42', '2. K. VANCE      +0.412', '3. L. MORETTI    +1.108', '4. E. LINDQVIST  +1.954'];
  ctx.font = 'bold 24px monospace';
  rows.forEach((r, idx) => {
    ctx.fillStyle = idx === 0 ? '#FFD000' : '#E2E8F0';
    ctx.fillText(r, 192, 102 + idx * 36);
  });
  ctx.fillStyle = '#22C55E';
  ctx.fillRect(0, 244, 512, 12);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeCityWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18202E';
  ctx.fillRect(0, 0, 128, 256);
  let seed = 31337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 12; y < 244; y += 16) {
    for (let x = 10; x < 118; x += 18) {
      if (rand() < 0.45) {
        ctx.fillStyle = rand() < 0.7 ? '#FFE5A3' : '#9BE0FF';
        ctx.fillRect(x, y, 10, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  const blobs = [
    [128, 68, 72, 34, 0.52],
    [82, 76, 52, 26, 0.42],
    [176, 76, 56, 28, 0.4],
    [118, 52, 48, 28, 0.36],
  ];
  for (const [cx, cy, rx, ry, a] of blobs) {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloodlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(235,245,255,0.65)');
  g.addColorStop(0.35, 'rgba(220,238,255,0.22)');
  g.addColorStop(0.75, 'rgba(205,228,255,0.05)');
  g.addColorStop(1.0, 'rgba(200,224,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawSkyDomeCanvas(canvas: HTMLCanvasElement, tod: TimeOfDay): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const preset = CONFIG.timeOfDay[tod];
  const stops = preset.skyStops;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, stops[0]);
  grad.addColorStop(0.24, stops[1]);
  grad.addColorStop(0.45, stops[2]);
  grad.addColorStop(0.53, stops[3]);
  grad.addColorStop(0.64, stops[4]);
  grad.addColorStop(1.0, stops[5]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (tod === 'night') {
    // Fine crisp starfield
    for (let i = 0; i < 650; i++) {
      const x = Math.floor(rand() * w);
      const y = Math.floor(rand() * (h * 0.46));
      const sz = rand() < 0.88 ? 1 : 2;
      const alpha = 0.25 + rand() * 0.7;
      ctx.fillStyle = `rgba(225,238,255,${alpha})`;
      ctx.fillRect(x, y, sz, sz);
    }
  } else {
    // Soft painted horizon clouds
    const cloudRgb = tod === 'sunset' ? '255,188,150' : tod === 'golden' ? '255,234,200' : '255,255,255';
    for (let i = 0; i < 42; i++) {
      const cx = rand() * w;
      const cy = (95 + rand() * 145) * (h / 512);
      const rx = (45 + rand() * 110) * (w / 1024);
      const ry = (10 + rand() * 26) * (h / 512);
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, `rgba(${cloudRgb},0.42)`);
      cg.addColorStop(0.5, `rgba(${cloudRgb},0.18)`);
      cg.addColorStop(1, `rgba(${cloudRgb},0)`);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sun / moon disc positioned based on preset vector
  const [sxW, syW, szW] = preset.sunPos;
  const az = Math.atan2(szW, sxW);
  const el = Math.atan2(syW, Math.hypot(sxW, szW));
  const sx = (((az / (Math.PI * 2)) + 0.5) % 1) * w;
  const sy = Math.max(40, Math.min(h * 0.52, (0.5 - el / Math.PI) * h));
  const radius = (tod === 'night' ? 95 : 145) * (w / 1024);
  const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, radius);
  sg.addColorStop(0, preset.sunDiscColor);
  sg.addColorStop(0.22, tod === 'night' ? 'rgba(155,190,255,0.22)' : 'rgba(255,220,165,0.45)');
  sg.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fill();
}

function hashNoise(x: number, z: number): number {
  return (
    Math.sin(x * 0.011) * Math.cos(z * 0.013) * 0.55 +
    Math.sin(x * 0.023 + 1.4) * Math.sin(z * 0.019 + 0.7) * 0.3 +
    Math.cos((x + z) * 0.008) * 0.35
  );
}

interface CrowdSection {
  startIdx: number;
  count: number;
  cx: number;
  cz: number;
}

interface CrowdBaseEntry {
  x: number;
  y: number;
  z: number;
  phase: number;
  scale: number;
}

export function buildScenery(track: TrackGenerator, maxAnisotropy: number): SceneryBuildResult {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Dynamic higher-res sky dome canvas so night stars stay crisp and time-of-day updates cleanly
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 2048;
  skyCanvas.height = 1024;
  drawSkyDomeCanvas(skyCanvas, 'midday');
  const skyTex = trackTex(new THREE.CanvasTexture(skyCanvas));
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyGeo = trackGeo(new THREE.SphereGeometry(1450, 32, 20));
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    })
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.position.set(160, 0, 0);

  // Rolling noise-displaced surrounding terrain smoothly blended flat around the circuit
  const rollGeo = trackGeo(new THREE.PlaneGeometry(1350, 1350, 64, 64));
  rollGeo.rotateX(-Math.PI / 2);
  const rPos = rollGeo.attributes.position as THREE.BufferAttribute;
  const rColors = new Float32Array(rPos.count * 3);
  const tmpCol = new THREE.Color();
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i) + 180;
    const vz = rPos.getZ(i);
    const info = track.getTrackInfo(vx, vz);
    const d = Math.abs(info.lateralOffset);
    // Stay strictly below flat grass plane near track/pits/grandstands so nothing ever clips
    let h = -0.35;
    if (d > 48) {
      const blend = Math.min(1, (d - 48) / 95);
      const smooth = blend * blend * (3 - 2 * blend);
      const n = hashNoise(vx, vz);
      const ridge = Math.max(0, n + 0.35);
      h = -0.35 + smooth * (4 + ridge * 38);
    }
    rPos.setX(i, vx);
    rPos.setY(i, h);
    rPos.setZ(i, vz);
    const shade = Math.min(1, Math.max(0, (h + 2) / 42));
    tmpCol.setHSL(0.27 + shade * 0.02, 0.36 - shade * 0.06, 0.20 + shade * 0.07);
    rColors[i * 3] = tmpCol.r;
    rColors[i * 3 + 1] = tmpCol.g;
    rColors[i * 3 + 2] = tmpCol.b;
  }
  rollGeo.setAttribute('color', new THREE.BufferAttribute(rColors, 3));
  rollGeo.computeVertexNormals();
  const rollMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const rollingHills = new THREE.Mesh(rollGeo, rollMat);
  rollingHills.receiveShadow = true;
  group.add(rollingHills);

  // Distant mountain horizon ring
  const hillGeo = trackGeo(new THREE.ConeGeometry(165, 108, 7));
  const hillMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67806f,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const hillCount = 34;
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const dummy = new THREE.Object3D();
  const hillColor = new THREE.Color();
  for (let i = 0; i < hillCount; i++) {
    const angle = (i / hillCount) * Math.PI * 2;
    const radius = 730 + (i % 3) * 115;
    const hx = 175 + Math.cos(angle) * radius;
    const hz = Math.sin(angle) * radius;
    const sx = 0.8 + ((i * 37) % 10) * 0.09;
    const sy = 0.55 + ((i * 23) % 10) * 0.14;
    dummy.position.set(hx, sy * 44 - 8, hz);
    dummy.rotation.set(0, angle + i * 0.4, 0);
    dummy.scale.set(sx, sy, sx);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
    hillColor.setHSL(0.32 + (i % 5) * 0.012, 0.14, 0.36 + (i % 4) * 0.04);
    hills.setColorAt(i, hillColor);
  }
  hills.computeBoundingSphere();
  group.add(hills);

  // Distant city skyline silhouette with glowing night windows
  const cityTex = trackTex(makeCityWindowTexture());
  const cityMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263242,
      emissive: 0xffe0a0,
      emissiveMap: cityTex,
      emissiveIntensity: 0.0,
      roughness: 0.85,
      metalness: 0.2,
    })
  );
  const cityCount = 46;
  const cityGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cityMesh = new THREE.InstancedMesh(cityGeo, cityMat, cityCount);
  for (let i = 0; i < cityCount; i++) {
    const ang = -0.75 + (i / cityCount) * 1.5;
    const dist = 620 + ((i * 19) % 5) * 28;
    const cx = 180 + Math.cos(ang + Math.PI * 0.92) * dist;
    const cz = Math.sin(ang + Math.PI * 0.92) * dist;
    const h = 38 + ((i * 31) % 11) * 11;
    const w = 18 + ((i * 13) % 5) * 6;
    dummy.position.set(cx, h * 0.5 - 4, cz);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(w, h, w * 0.85);
    dummy.updateMatrix();
    cityMesh.setMatrixAt(i, dummy.matrix);
  }
  cityMesh.computeBoundingSphere();
  group.add(cityMesh);

  // Shared architectural materials
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.78, metalness: 0.05 }));
  const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x222934, roughness: 0.42, metalness: 0.68 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1b3048,
      emissive: 0xffdba0,
      emissiveIntensity: 0.0,
      roughness: 0.12,
      metalness: 0.82,
      clearcoat: 1.0,
    })
  );
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3644, roughness: 0.58, metalness: 0.35 }));
  const redAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd92424, roughness: 0.42, metalness: 0.25 }));

  // Pit Building along left side of main straight with glass facade & garage bays
  const pitBuilding = new THREE.Group();
  pitBuilding.position.set(-34, 0, -25);
  const pitBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 8.8, 165)), concreteMat);
  pitBase.position.y = 4.4;
  pitBase.castShadow = true;
  pitBase.receiveShadow = true;
  const pitGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 3.6, 155)), glassMat);
  pitGlass.position.set(8.05, 5.9, 0);
  const pitRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20, 1.4, 172)), roofMat);
  pitRoof.position.set(1.8, 9.5, 0);
  pitRoof.castShadow = true;
  const pitTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.72, 172)), redAccentMat);
  pitTrim.position.set(11.8, 9.5, 0);
  pitBuilding.add(pitBase, pitGlass, pitRoof, pitTrim);

  // Garage bays + rooftop HVAC units
  const bayMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.9 }));
  const bayGeo = trackGeo(new THREE.BoxGeometry(0.4, 3.2, 8.0));
  const hvacGeo = trackGeo(new THREE.BoxGeometry(2.8, 1.4, 4.2));
  for (let i = 0; i < 8; i++) {
    const bay = new THREE.Mesh(bayGeo, bayMat);
    bay.position.set(8.02, 1.6, -64 + i * 18);
    pitBuilding.add(bay);
    if (i % 2 === 0) {
      const hvac = new THREE.Mesh(hvacGeo, concreteMat);
      hvac.position.set(-1.5, 10.9, -56 + i * 18);
      pitBuilding.add(hvac);
    }
  }
  group.add(pitBuilding);

  // Cantilevered Race Control Tower at north end of pit building
  const controlTower = new THREE.Group();
  controlTower.position.set(-31, 0, -116);
  const ctCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9, 20, 9)), concreteMat);
  ctCore.position.y = 10;
  ctCore.castShadow = true;
  const ctDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 4.6, 13)), darkMetalMat);
  ctDeck.position.set(2.0, 21.2, 0);
  ctDeck.castShadow = true;
  const ctGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.3, 2.8, 13.3)), glassMat);
  ctGlass.position.set(2.0, 21.4, 0);
  const ctCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.6, 0.8, 14.6)), roofMat);
  ctCap.position.set(2.0, 23.9, 0);
  controlTower.add(ctCore, ctDeck, ctGlass, ctCap);
  group.add(controlTower);

  // Towering race scoring pylon
  const pylon = new THREE.Group();
  pylon.position.set(-28, 0, -138);
  const pylonShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 26, 2.6)), darkMetalMat);
  pylonShaft.position.y = 13;
  pylonShaft.castShadow = true;
  const pylonCanvas = document.createElement('canvas');
  pylonCanvas.width = 128;
  pylonCanvas.height = 512;
  const pCtx = pylonCanvas.getContext('2d')!;
  pCtx.fillStyle = '#0D1219';
  pCtx.fillRect(0, 0, 128, 512);
  pCtx.fillStyle = '#00E5FF';
  pCtx.fillRect(0, 0, 128, 54);
  pCtx.fillStyle = '#0D1219';
  pCtx.font = 'bold 28px Arial';
  pCtx.textAlign = 'center';
  pCtx.fillText('APEX', 64, 36);
  const codes = ['ROS', 'VAN', 'MOR', 'LIN', 'S1', 'S2', 'S3'];
  for (let i = 0; i < codes.length; i++) {
    pCtx.fillStyle = i === 0 ? '#D91A22' : '#1A222E';
    pCtx.fillRect(8, 72 + i * 60, 112, 48);
    pCtx.fillStyle = '#FFFFFF';
    pCtx.font = 'bold 24px Arial';
    pCtx.fillText(`${i + 1} ${codes[i]}`, 64, 104 + i * 60);
  }
  const pylonTex = trackTex(new THREE.CanvasTexture(pylonCanvas));
  pylonTex.colorSpace = THREE.SRGBColorSpace;
  pylonTex.anisotropy = maxAnisotropy;
  const pylonBoardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pylonTex,
      emissive: 0xffffff,
      emissiveMap: pylonTex,
      emissiveIntensity: 0.25,
      roughness: 0.3,
    })
  );
  const pylonBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 18, 4.2)), pylonBoardMat);
  pylonBoard.position.y = 22;
  pylon.add(pylonShaft, pylonBoard);
  group.add(pylon);

  // Pedestrian enclosed skybridge over the main straight south end
  const pedSample = track.getSampleAtT(0.92);
  const pedBridge = new THREE.Group();
  pedBridge.position.set(pedSample.x, pedSample.y, pedSample.z);
  pedBridge.rotation.y = Math.atan2(pedSample.tx, pedSample.tz);
  const pLegGeo = trackGeo(new THREE.BoxGeometry(2.8, 9.2, 3.6));
  const pLegL = new THREE.Mesh(pLegGeo, concreteMat);
  pLegL.position.set(-14.2, 4.6, 0);
  const pLegR = new THREE.Mesh(pLegGeo, concreteMat);
  pLegR.position.set(14.2, 4.6, 0);
  const pSpan = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(31, 2.8, 4.2)), glassMat);
  pSpan.position.set(0, 9.6, 0);
  const pRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(31.8, 0.5, 4.6)), roofMat);
  pRoof.position.set(0, 11.2, 0);
  const pFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(31.4, 0.45, 4.4)), darkMetalMat);
  pFloor.position.set(0, 8.1, 0);
  pedBridge.add(pLegL, pLegR, pSpan, pRoof, pFloor);
  group.add(pedBridge);

  // Multi-tier grandstands + instanced crowd with nearest-section idle cheer animation
  const crowdBaseList: CrowdBaseEntry[] = [];
  const crowdColors: THREE.Color[] = [];
  const crowdSections: CrowdSection[] = [];
  const crowdPalette = ['#E63946', '#F1FAEE', '#457B9D', '#F4A261', '#2A9D8F', '#FFD166', '#A8DADC', '#FFFFFF', '#D91A22', '#00E5FF'];
  let cSeed = 7771;
  const cRand = () => {
    cSeed = (cSeed * 16807) % 2147483647;
    return (cSeed - 1) / 2147483646;
  };

  const buildGrandstand = (x: number, y: number, z: number, rotY: number, length: number, rows: number) => {
    const stand = new THREE.Group();
    stand.position.set(x, y, z);
    stand.rotation.y = rotY;

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 3.0, length)), concreteMat);
    base.position.set(0, 1.5, 0);
    base.castShadow = true;
    base.receiveShadow = true;

    // Stepped tier risers
    const riserGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.72, length - 0.8));
    const deckMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.86 }));
    for (let r = 0; r < rows; r++) {
      const lx = 5.0 - r * 1.1;
      const ly = 3.2 + r * 0.86;
      const riser = new THREE.Mesh(riserGeo, deckMat);
      riser.position.set(lx, ly, 0);
      stand.add(riser);
    }

    const roofH = 4.8 + rows * 0.86;
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18, 0.9, length + 4)), roofMat);
    roof.position.set(-0.5, roofH, 0);
    roof.rotation.z = 0.08;
    roof.castShadow = true;

    const strutGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.38, roofH, 8));
    for (let s = -length * 0.42; s <= length * 0.42; s += length * 0.42) {
      const strut = new THREE.Mesh(strutGeo, darkMetalMat);
      strut.position.set(-6.5, roofH * 0.5, s);
      stand.add(strut);
    }

    stand.add(base, roof);
    group.add(stand);

    // Populate instanced spectators in world coordinates
    const startIdx = crowdBaseList.length;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const seatsAlong = Math.floor(length / 1.9);
    for (let r = 0; r < rows; r++) {
      const lx = 5.0 - r * 1.1;
      const ly = 3.8 + r * 0.86;
      for (let seat = 0; seat < seatsAlong; seat++) {
        if (cRand() > 0.82) continue;
        const lz = -length * 0.46 + (seat / Math.max(1, seatsAlong - 1)) * length * 0.92;
        const wx = x + lx * cosR + lz * sinR;
        const wz = z - lx * sinR + lz * cosR;
        crowdBaseList.push({
          x: wx,
          y: y + ly,
          z: wz,
          phase: cRand() * Math.PI * 2,
          scale: 0.88 + cRand() * 0.25,
        });
        crowdColors.push(new THREE.Color(crowdPalette[Math.floor(cRand() * crowdPalette.length)]));
      }
    }
    crowdSections.push({ startIdx, count: crowdBaseList.length - startIdx, cx: x, cz: z });
  };

  buildGrandstand(27, 0, -20, Math.PI, 150, 9);
  buildGrandstand(95, 1.0, -395, Math.PI * 0.46, 86, 8);
  buildGrandstand(345, 0.2, 378, -Math.PI * 0.42, 78, 7);

  // General-admission grassy embankment with spectators
  const gaBank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(55, 4.2, 16)), trackMat(new THREE.MeshStandardMaterial({ color: 0x3a642a, roughness: 0.96 })));
  gaBank.position.set(170, 1.5, -188);
  gaBank.rotation.set(0.28, 0.45, 0);
  gaBank.receiveShadow = true;
  group.add(gaBank);

  const specGeo = trackGeo(new THREE.BoxGeometry(0.55, 1.05, 0.42));
  const specMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }));
  const crowdInst = new THREE.InstancedMesh(specGeo, specMat, crowdBaseList.length);
  crowdBaseList.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(p.scale, p.scale, p.scale);
    dummy.updateMatrix();
    crowdInst.setMatrixAt(idx, dummy.matrix);
    crowdInst.setColorAt(idx, crowdColors[idx]);
  });
  crowdInst.computeBoundingSphere();
  group.add(crowdInst);

  // Waving flags & banners using custom vertex shader
  const flagUniforms = { uTime: { value: 0 } };
  const makeFlagMat = (hex: number) =>
    trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: flagUniforms.uTime,
          uColor: { value: new THREE.Color(hex) },
        },
        vertexShader: `
          uniform float uTime;
          varying float vU;
          void main() {
            vU = uv.x;
            vec3 pos = position;
            float wave = sin(uv.x * 6.5 - uTime * 5.2) * 0.22 * uv.x;
            pos.z += wave;
            pos.y += sin(uv.x * 4.0 - uTime * 3.8) * 0.06 * uv.x;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying float vU;
          void main() {
            float shade = 0.82 + 0.18 * (1.0 - vU * 0.3);
            gl_FragColor = vec4(uColor * shade, 1.0);
          }
        `,
        side: THREE.DoubleSide,
      })
    );
  const fPoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 14, 6));
  const fClothGeo = trackGeo(new THREE.PlaneGeometry(3.6, 1.8, 10, 2));
  fClothGeo.translate(1.8, 0, 0);
  const flagMats = [makeFlagMat(0xff2a2a), makeFlagMat(0x00e5ff), makeFlagMat(0xffd000), makeFlagMat(0xffffff)];
  const flagSpots: [number, number][] = [
    [22, -98], [22, -45], [22, 12], [22, 62],
    [72, -395], [116, -395], [326, 376], [362, 376],
  ];
  flagSpots.forEach(([fx, fz], i) => {
    const fg = new THREE.Group();
    fg.position.set(fx, 0, fz);
    const pole = new THREE.Mesh(fPoleGeo, darkMetalMat);
    pole.position.y = 7;
    const cloth = new THREE.Mesh(fClothGeo, flagMats[i % flagMats.length]);
    cloth.position.set(0, 12.6, 0);
    fg.add(pole, cloth);
    group.add(fg);
  });

  // Big trackside LED screens (CanvasTexture)
  const ledTex = trackTex(makeLedScreenTexture(maxAnisotropy));
  const ledMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ledTex,
      emissive: 0xffffff,
      emissiveMap: ledTex,
      emissiveIntensity: 0.35,
      roughness: 0.28,
    })
  );
  const ledSpots = [
    { t: 0.04, side: 1, lat: 21 },
    { t: 0.31, side: -1, lat: 21 },
    { t: 0.63, side: 1, lat: 21 },
  ];
  const ledFrameGeo = trackGeo(new THREE.BoxGeometry(12.6, 6.8, 0.8));
  const ledFaceGeo = trackGeo(new THREE.PlaneGeometry(11.8, 6.0));
  const ledPillarGeo = trackGeo(new THREE.BoxGeometry(0.9, 6.5, 0.9));
  for (const ls of ledSpots) {
    const s = track.getSampleAtT(ls.t);
    const lg = new THREE.Group();
    lg.position.set(s.x + s.rx * ls.side * ls.lat, s.y, s.z + s.rz * ls.side * ls.lat);
    lg.lookAt(s.x, s.y + 4, s.z);
    const frame = new THREE.Mesh(ledFrameGeo, darkMetalMat);
    frame.position.y = 9.0;
    const face = new THREE.Mesh(ledFaceGeo, ledMat);
    face.position.set(0, 9.0, 0.44);
    const p1 = new THREE.Mesh(ledPillarGeo, darkMetalMat);
    p1.position.set(-4.2, 3.25, 0);
    const p2 = new THREE.Mesh(ledPillarGeo, darkMetalMat);
    p2.position.set(4.2, 3.25, 0);
    lg.add(frame, face, p1, p2);
    group.add(lg);
  }

  // Stadium floodlight towers with emissive faces + fake translucent light cones for Night/Sunset
  const towerPositions: [number, number][] = [
    [22, -110], [22, 65], [-38, 80], [210, -320],
    [340, -180], [240, 20], [420, 260], [185, 345], [50, 220],
  ];
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.52, 24, 8));
  const headGeo = trackGeo(new THREE.BoxGeometry(5.2, 2.0, 0.9));
  const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xd8e0eb }));
  const beamGradTex = trackTex(makeFloodlightBeamTexture());
  const coneGeo = trackGeo(new THREE.ConeGeometry(16, 44, 14, 1, true));
  coneGeo.translate(0, -22, 0);
  const coneMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdbeeff,
      map: beamGradTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const lightCones: THREE.Mesh[] = [];

  for (const [tx, tz] of towerPositions) {
    const info = track.getTrackInfo(tx, tz);
    const tower = new THREE.Group();
    tower.position.set(tx, info.py, tz);
    tower.lookAt(info.px, info.py + 2, info.pz);

    const pole = new THREE.Mesh(poleGeo, darkMetalMat);
    pole.position.y = 12;
    pole.castShadow = true;
    const head = new THREE.Mesh(headGeo, darkMetalMat);
    head.position.set(0, 23.6, 0.4);
    head.rotation.x = 0.25;
    const face = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.6, 1.45)), bulbMat);
    face.position.set(0, 23.5, 0.92);
    face.rotation.x = 0.25;

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(0, 23.2, 1.0);
    cone.rotation.x = -0.62;
    cone.visible = false;
    lightCones.push(cone);

    tower.add(pole, head, face, cone);
    group.add(tower);
  }

  // Distance braking boards ("150", "100", "50") outside heavy braking zones
  const boardTextures: Record<'150' | '100' | '50', THREE.MeshStandardMaterial> = {
    '150': trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: trackTex(makeBoardTexture('150', maxAnisotropy)), roughness: 0.45 })),
    '100': trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: trackTex(makeBoardTexture('100', maxAnisotropy)), roughness: 0.45 })),
    '50': trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: trackTex(makeBoardTexture('50', maxAnisotropy)), roughness: 0.45 })),
  };
  const boardGeo = trackGeo(new THREE.BoxGeometry(2.1, 1.35, 0.14));
  const postGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.1, 0.14));
  for (const b of track.brakingBoards) {
    const s = track.samples[b.sampleIndex];
    const lat = b.side * 10.6;
    const bGroup = new THREE.Group();
    bGroup.position.set(s.x + s.rx * lat, s.y, s.z + s.rz * lat);
    bGroup.rotation.y = Math.atan2(-s.tx, -s.tz);

    const panel = new THREE.Mesh(boardGeo, boardTextures[b.label]);
    panel.position.y = 1.65;
    panel.castShadow = true;
    const p1 = new THREE.Mesh(postGeo, darkMetalMat);
    p1.position.set(-0.7, 0.55, 0);
    const p2 = new THREE.Mesh(postGeo, darkMetalMat);
    p2.position.set(0.7, 0.55, 0);
    bGroup.add(panel, p1, p2);
    group.add(bGroup);
  }

  // Sponsor billboards placed around major corners
  const sponsorSpecs = [
    { brand: 'VELO MOTOR', bg: '#131A26', fg: '#FFFFFF', accent: '#00E5FF' },
    { brand: 'SOLARIS ENERGY', bg: '#F2B705', fg: '#11161D', accent: '#11161D' },
    { brand: 'CHRONO LABS', bg: '#D91A22', fg: '#FFFFFF', accent: '#FFFFFF' },
    { brand: 'AEROX COMPOSITE', bg: '#1E3C78', fg: '#FFFFFF', accent: '#FFD000' },
  ];
  const sponsorMats = sponsorSpecs.map((sp) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: trackTex(makeSponsorBillboardTexture(sp.brand, sp.bg, sp.fg, sp.accent, maxAnisotropy)),
        roughness: 0.42,
      })
    )
  );
  const bbGeo = trackGeo(new THREE.BoxGeometry(10.5, 2.4, 0.4));
  const bbTs = [0.22, 0.34, 0.48, 0.62, 0.72, 0.82];
  for (let i = 0; i < bbTs.length; i++) {
    const s = track.getSampleAtT(bbTs[i]);
    const side = i % 2 === 0 ? 1 : -1;
    const lat = side * 16.5;
    const bb = new THREE.Mesh(bbGeo, sponsorMats[i % sponsorMats.length]);
    bb.position.set(s.x + s.rx * lat, s.y + 1.8, s.z + s.rz * lat);
    bb.lookAt(s.x, s.y + 1.8, s.z);
    bb.castShadow = true;
    group.add(bb);
  }

  // Paddock white tents + access road + spectator parking lot with instanced parked cars
  const tentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.72 }));
  const tentBodyGeo = trackGeo(new THREE.BoxGeometry(8, 3.2, 8));
  const tentRoofGeo = trackGeo(new THREE.ConeGeometry(6.2, 2.6, 4));
  for (let i = 0; i < 6; i++) {
    const tGroup = new THREE.Group();
    tGroup.position.set(-58, 0, -70 + i * 20);
    const body = new THREE.Mesh(tentBodyGeo, tentMat);
    body.position.y = 1.6;
    body.castShadow = true;
    const roof = new THREE.Mesh(tentRoofGeo, tentMat);
    roof.position.y = 4.4;
    roof.rotation.y = Math.PI / 4;
    tGroup.add(body, roof);
    group.add(tGroup);
  }

  const lotGeo = trackGeo(new THREE.PlaneGeometry(54, 130));
  lotGeo.rotateX(-Math.PI / 2);
  const lotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.92 }));
  const lot = new THREE.Mesh(lotGeo, lotMat);
  lot.position.set(76, -0.1, -20);
  lot.receiveShadow = true;
  group.add(lot);

  const carGeo = trackGeo(new THREE.BoxGeometry(1.9, 1.35, 4.2));
  const carMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.35 }));
  const parkedCars = new THREE.InstancedMesh(carGeo, carMat, 48);
  const carPalette = [0xe2e8f0, 0x1e293b, 0xd91a22, 0x2563eb, 0x64748b, 0xf59e0b];
  let pc = 0;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 12; col++) {
      dummy.position.set(58 + row * 12, 0.62, -74 + col * 9.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      parkedCars.setMatrixAt(pc, dummy.matrix);
      parkedCars.setColorAt(pc, new THREE.Color(carPalette[(pc * 7) % carPalette.length]));
      pc++;
    }
  }
  parkedCars.computeBoundingSphere();
  group.add(parkedCars);

  // Two distinct tree variants (broadleaf oak + tall conifer) + bushes + rocks + hay bales
  const broadleafList: { x: number; y: number; z: number; scale: number; tint: number }[] = [];
  const coniferList: { x: number; y: number; z: number; scale: number; tint: number }[] = [];
  const bushList: { x: number; y: number; z: number; scale: number }[] = [];
  const rockList: { x: number; y: number; z: number; scale: number }[] = [];
  let seed = 8801;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const t = rand();
    const s = track.getSampleAtT(t);
    const side = rand() > 0.5 ? 1 : -1;
    const dist = 21 + rand() * 115;
    const x = s.x + s.rx * side * dist;
    const z = s.z + s.rz * side * dist;

    // Keep pit lane, pit building, control tower, parking lot, and grandstand zones clear
    if (Math.abs(x + 28) < 36 && z > -150 && z < 85) continue;
    if (x > 14 && x < 110 && z > -108 && z < 70) continue;

    const check = track.getTrackInfo(x, z);
    if (Math.abs(check.lateralOffset) < 18.5) continue;

    const entry = { x, y: check.py, z, scale: 0.78 + rand() * 0.72, tint: rand() };
    if (rand() < 0.6) {
      broadleafList.push(entry);
    } else {
      coniferList.push(entry);
    }
    if (rand() < 0.32) {
      bushList.push({ x: x + (rand() - 0.5) * 6, y: check.py, z: z + (rand() - 0.5) * 6, scale: 0.65 + rand() * 0.75 });
    }
    if (rand() < 0.14) {
      rockList.push({ x: x + (rand() - 0.5) * 8, y: check.py, z: z + (rand() - 0.5) * 8, scale: 0.6 + rand() * 1.1 });
    }
  }

  // Broadleaf instanced trees
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.52, 4.4, 6));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 }));
  const canopyGeo = trackGeo(new THREE.IcosahedronGeometry(3.4, 1));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, broadleafList.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, broadleafList.length);
  const canopiesUpper = new THREE.InstancedMesh(canopyGeo, canopyMat, broadleafList.length);
  trunks.castShadow = true;
  canopies.castShadow = true;

  const cColor = new THREE.Color();
  broadleafList.forEach((tp, idx) => {
    dummy.position.set(tp.x, tp.y + 2.0 * tp.scale, tp.z);
    dummy.rotation.set(0, tp.tint * Math.PI * 2, 0);
    dummy.scale.set(tp.scale, tp.scale, tp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tp.x, tp.y + 5.6 * tp.scale, tp.z);
    dummy.scale.set(tp.scale * 1.14, tp.scale * 0.9, tp.scale * 1.06);
    dummy.updateMatrix();
    canopies.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tp.x + 0.6 * tp.scale, tp.y + 7.9 * tp.scale, tp.z - 0.5 * tp.scale);
    dummy.scale.set(tp.scale * 0.72, tp.scale * 0.68, tp.scale * 0.72);
    dummy.updateMatrix();
    canopiesUpper.setMatrixAt(idx, dummy.matrix);

    cColor.setHSL(0.28 + tp.tint * 0.05, 0.42 + tp.tint * 0.14, 0.20 + tp.tint * 0.09);
    canopies.setColorAt(idx, cColor);
    cColor.offsetHSL(0.01, 0.02, 0.05);
    canopiesUpper.setColorAt(idx, cColor);
  });
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  canopiesUpper.computeBoundingSphere();
  group.add(trunks, canopies, canopiesUpper);

  // Conifer / pine instanced trees
  const pineTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.36, 4.0, 5));
  const pineConeGeo = trackGeo(new THREE.ConeGeometry(2.8, 7.6, 7));
  const pineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }));
  const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, coniferList.length);
  const pineLow = new THREE.InstancedMesh(pineConeGeo, pineMat, coniferList.length);
  const pineHigh = new THREE.InstancedMesh(pineConeGeo, pineMat, coniferList.length);
  pineLow.castShadow = true;

  coniferList.forEach((tp, idx) => {
    dummy.position.set(tp.x, tp.y + 1.8 * tp.scale, tp.z);
    dummy.rotation.set(0, tp.tint * Math.PI, 0);
    dummy.scale.set(tp.scale, tp.scale, tp.scale);
    dummy.updateMatrix();
    pineTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tp.x, tp.y + 6.2 * tp.scale, tp.z);
    dummy.scale.set(tp.scale, tp.scale, tp.scale);
    dummy.updateMatrix();
    pineLow.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tp.x, tp.y + 10.2 * tp.scale, tp.z);
    dummy.scale.set(tp.scale * 0.68, tp.scale * 0.78, tp.scale * 0.68);
    dummy.updateMatrix();
    pineHigh.setMatrixAt(idx, dummy.matrix);

    cColor.setHSL(0.31 + tp.tint * 0.03, 0.38, 0.16 + tp.tint * 0.06);
    pineLow.setColorAt(idx, cColor);
    cColor.offsetHSL(0, 0.02, 0.03);
    pineHigh.setColorAt(idx, cColor);
  });
  pineTrunks.computeBoundingSphere();
  pineLow.computeBoundingSphere();
  pineHigh.computeBoundingSphere();
  group.add(pineTrunks, pineLow, pineHigh);

  // Bushes & rocks
  const bushGeo = trackGeo(new THREE.DodecahedronGeometry(1.35, 0));
  const bushMesh = new THREE.InstancedMesh(bushGeo, canopyMat, Math.max(1, bushList.length));
  bushList.forEach((b, idx) => {
    dummy.position.set(b.x, b.y + 0.55 * b.scale, b.z);
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.scale.set(b.scale * 1.2, b.scale * 0.75, b.scale);
    dummy.updateMatrix();
    bushMesh.setMatrixAt(idx, dummy.matrix);
    cColor.setHSL(0.28, 0.38, 0.22 + (idx % 3) * 0.04);
    bushMesh.setColorAt(idx, cColor);
  });
  bushMesh.computeBoundingSphere();
  group.add(bushMesh);

  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 0));
  const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a8086, roughness: 0.94, flatShading: true }));
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rockList.length));
  rockList.forEach((r, idx) => {
    dummy.position.set(r.x, r.y + 0.3 * r.scale, r.z);
    dummy.rotation.set(idx * 0.4, idx * 0.8, 0);
    dummy.scale.set(r.scale * 1.3, r.scale * 0.65, r.scale);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(idx, dummy.matrix);
  });
  rockMesh.computeBoundingSphere();
  group.add(rockMesh);

  // Drifting overhead cloud planes
  const cloudTex = trackTex(makeCloudTexture());
  const cloudMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const cloudGeo = trackGeo(new THREE.PlaneGeometry(180, 90));
  cloudGeo.rotateX(Math.PI / 2);
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const cm = new THREE.Mesh(cloudGeo, cloudMat);
    cm.position.set(-400 + i * 115, 195 + (i % 3) * 28, -420 + ((i * 197) % 820));
    cm.scale.set(0.85 + (i % 4) * 0.3, 1, 0.9 + (i % 3) * 0.25);
    clouds.push(cm);
    group.add(cm);
  }

  let activeCrowdLimit = crowdBaseList.length;

  const update = (elapsedSeconds: number, dt: number, playerX: number, playerZ: number) => {
    flagUniforms.uTime.value = elapsedSeconds;

    // Gentle cloud drift
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].position.x += dt * (4.5 + (i % 3) * 1.4);
      if (clouds[i].position.x > 880) clouds[i].position.x = -560;
    }

    // Subtle bobbing cheer animation only for nearest visible grandstand section(s)
    let dirty = false;
    for (const sec of crowdSections) {
      const distSq = (sec.cx - playerX) ** 2 + (sec.cz - playerZ) ** 2;
      if (distSq > 145 * 145) continue;
      const end = Math.min(sec.startIdx + sec.count, activeCrowdLimit);
      for (let i = sec.startIdx; i < end; i++) {
        const p = crowdBaseList[i];
        const bob = Math.max(0, Math.sin(elapsedSeconds * 5.2 + p.phase)) * 0.14;
        dummy.position.set(p.x, p.y + bob, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.scale, p.scale, p.scale);
        dummy.updateMatrix();
        crowdInst.setMatrixAt(i, dummy.matrix);
      }
      dirty = true;
    }
    if (dirty) crowdInst.instanceMatrix.needsUpdate = true;
  };

  const applyTimeOfDay = (tod: TimeOfDay) => {
    drawSkyDomeCanvas(skyCanvas, tod);
    skyTex.needsUpdate = true;

    const preset = CONFIG.timeOfDay[tod];
    const lightsOn = preset.lightsOn;

    bulbMat.color.setHex(lightsOn ? 0xffffff : 0xd8e0eb);
    coneMat.opacity = tod === 'night' ? 0.34 : tod === 'sunset' ? 0.12 : 0.0;
    for (const c of lightCones) {
      c.visible = lightsOn;
    }
    cityMat.emissiveIntensity = tod === 'night' ? 1.45 : tod === 'sunset' ? 0.55 : 0.0;
    glassMat.emissiveIntensity = tod === 'night' ? 0.55 : tod === 'sunset' ? 0.22 : 0.0;
    ledMat.emissiveIntensity = tod === 'night' ? 1.5 : tod === 'sunset' ? 0.8 : 0.35;
    pylonBoardMat.emissiveIntensity = tod === 'night' ? 1.4 : tod === 'sunset' ? 0.7 : 0.25;
    cloudMat.opacity = tod === 'night' ? 0.12 : tod === 'sunset' ? 0.42 : 0.62;
    cloudMat.color.setHex(tod === 'sunset' ? 0xffb38a : tod === 'golden' ? 0xffe4bd : tod === 'night' ? 0x2a3b5c : 0xffffff);
  };

  const applyQuality = (quality: GraphicsQuality) => {
    const q = CONFIG.graphics[quality];
    activeCrowdLimit = Math.max(20, Math.floor(crowdBaseList.length * q.crowdDensity));
    crowdInst.count = activeCrowdLimit;

    const blCount = Math.max(12, Math.floor(broadleafList.length * q.treeScale));
    trunks.count = blCount;
    canopies.count = blCount;
    canopiesUpper.count = blCount;

    const cfCount = Math.max(10, Math.floor(coniferList.length * q.treeScale));
    pineTrunks.count = cfCount;
    pineLow.count = cfCount;
    pineHigh.count = cfCount;

    bushMesh.count = Math.max(1, Math.floor(bushList.length * q.treeScale));
    rockMesh.count = Math.max(1, Math.floor(rockList.length * q.treeScale));
  };

  return {
    group,
    skyMesh,
    update,
    applyTimeOfDay,
    applyQuality,
    disposables: { geometries, materials, textures },
  };
}
