import * as THREE from 'three';
import { CONFIG } from '../config';
import type { TrackGenerator } from './TrackGenerator';

export interface StartLightRefs {
  lamps: THREE.MeshStandardMaterial[];
}

export interface TrackBuildResult {
  group: THREE.Group;
  startLights: StartLightRefs;
  setNightLights: (on: boolean) => void;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

function makeAsphaltTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightData = new Float32Array(w * h);

  // Base asphalt slate
  ctx.fillStyle = '#383C42';
  ctx.fillRect(0, 0, w, h);

  // Base roughness (~0.88)
  rCtx.fillStyle = 'rgb(225,225,225)';
  rCtx.fillRect(0, 0, w, h);

  // Subtle dusty lighter edges (off-line marbles/dust)
  const dustLeft = ctx.createLinearGradient(0, 0, w * 0.22, 0);
  dustLeft.addColorStop(0, 'rgba(112,108,100,0.22)');
  dustLeft.addColorStop(1, 'rgba(112,108,100,0)');
  ctx.fillStyle = dustLeft;
  ctx.fillRect(0, 0, w * 0.22, h);

  const dustRight = ctx.createLinearGradient(w, 0, w * 0.78, 0);
  dustRight.addColorStop(0, 'rgba(112,108,100,0.22)');
  dustRight.addColorStop(1, 'rgba(112,108,100,0)');
  ctx.fillStyle = dustRight;
  ctx.fillRect(w * 0.78, 0, w * 0.22, h);

  // Rubbered-in darker racing line (smoother in roughness map)
  const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
  lineGrad.addColorStop(0.0, 'rgba(18,20,24,0.0)');
  lineGrad.addColorStop(0.24, 'rgba(18,20,24,0.28)');
  lineGrad.addColorStop(0.5, 'rgba(14,16,20,0.34)');
  lineGrad.addColorStop(0.76, 'rgba(18,20,24,0.28)');
  lineGrad.addColorStop(1.0, 'rgba(18,20,24,0.0)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, 0, w, h);

  const rLineGrad = rCtx.createLinearGradient(0, 0, w, 0);
  rLineGrad.addColorStop(0.0, 'rgba(170,170,170,0.0)');
  rLineGrad.addColorStop(0.28, 'rgba(155,155,155,0.55)');
  rLineGrad.addColorStop(0.5, 'rgba(145,145,145,0.68)');
  rLineGrad.addColorStop(0.72, 'rgba(155,155,155,0.55)');
  rLineGrad.addColorStop(1.0, 'rgba(170,170,170,0.0)');
  rCtx.fillStyle = rLineGrad;
  rCtx.fillRect(0, 0, w, h);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Patched repair rectangles
  for (let i = 0; i < 4; i++) {
    const px = 48 + rand() * (w - 160);
    const py = rand() * (h - 90);
    const pw = 42 + rand() * 72;
    const ph = 36 + rand() * 68;
    const shade = rand() > 0.5 ? 'rgba(30,33,38,0.42)' : 'rgba(68,72,78,0.34)';
    ctx.fillStyle = shade;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(14,16,20,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
    rCtx.fillStyle = 'rgba(205,205,205,0.5)';
    rCtx.fillRect(px, py, pw, ph);
  }

  // Expansion joints running transversely
  ctx.fillStyle = 'rgba(16,18,22,0.48)';
  ctx.fillRect(24, 128, w - 48, 2);
  ctx.fillRect(24, 384, w - 48, 2);

  // Subtle hairline cracks
  ctx.strokeStyle = 'rgba(14,16,20,0.38)';
  ctx.lineWidth = 1.2;
  for (let c = 0; c < 6; c++) {
    let cx = 60 + rand() * (w - 120);
    let cy = rand() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 7; s++) {
      cx += (rand() - 0.5) * 26;
      cy += 8 + rand() * 16;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Fine mineral aggregate speckle + height field for normal map
  for (let i = 0; i < 28000; i++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    const v = 42 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 1, 1);
    heightData[y * w + x] = (v - 55) / 34;
  }

  // Engrave expansion joints into height data
  for (let x = 24; x < w - 24; x++) {
    heightData[128 * w + x] = -0.8;
    heightData[129 * w + x] = -0.5;
    heightData[384 * w + x] = -0.8;
    heightData[385 * w + x] = -0.5;
  }

  // Crisp white track-limit edge lines
  ctx.fillStyle = '#EAECEF';
  ctx.fillRect(10, 0, 10, h);
  ctx.fillRect(w - 20, 0, 10, h);
  rCtx.fillStyle = 'rgb(200,200,200)';
  rCtx.fillRect(10, 0, 10, h);
  rCtx.fillRect(w - 20, 0, 10, h);

  // Faint dashed centerline
  ctx.fillStyle = 'rgba(235, 240, 245, 0.2)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(w * 0.5 - 2, y + 10, 4, 28);
  }

  // Generate tangent-space normal map from heightData (Sobel-lite)
  const normCanvas = document.createElement('canvas');
  normCanvas.width = 256;
  normCanvas.height = 256;
  const nCtx = normCanvas.getContext('2d')!;
  const img = nCtx.createImageData(256, 256);
  const strength = 1.65;
  for (let y = 0; y < 256; y++) {
    const sy = y * 2;
    const syU = ((sy - 1 + h) % h) * w;
    const syD = ((sy + 1) % h) * w;
    const row = sy * w;
    for (let x = 0; x < 256; x++) {
      const sx = x * 2;
      const hL = heightData[row + ((sx - 1 + w) % w)];
      const hR = heightData[row + ((sx + 1) % w)];
      const hU = heightData[syU + sx];
      const hD = heightData[syD + sx];
      let nx = (hL - hR) * strength;
      let ny = (hU - hD) * strength;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      const idx = (y * 256 + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, normalMap };
}

function makeGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3C692C';
  ctx.fillRect(0, 0, 512, 512);
  // Crisp two-tone stadium mowing stripes
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(98,144,58,0.38)' : 'rgba(38,68,26,0.28)';
    ctx.fillRect(0, y, 512, 64);
  }
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 14000; i++) {
    const g = 70 + Math.floor(rand() * 58);
    ctx.fillStyle = `rgba(${Math.floor(g * 0.58)},${g},${Math.floor(g * 0.4)},0.44)`;
    ctx.fillRect(rand() * 512, rand() * 512, 2, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(44, 44);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeRunoffTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#204691';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle high-grip painted chevron lines
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 6;
  for (let y = -64; y < 320; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 36);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(18,34,74,0.28)';
  for (let i = 0; i < 3000; i++) {
    const x = (i * 73) % 256;
    const y = (i * 151) % 256;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeKerbTexture(primary: string, secondary: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const sh = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? primary : secondary;
    ctx.fillRect(0, i * sh, 128, sh);
  }
  ctx.fillStyle = 'rgba(20,22,25,0.22)';
  ctx.fillRect(0, 0, 20, 256);
  ctx.fillStyle = 'rgba(20,22,25,0.1)';
  ctx.fillRect(112, 0, 16, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#253978';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = '#1B2A5A';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 112, 1024, 16);

  // Subtle concrete seam shading
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(i * 256, 0, 4, 128);
  }

  const brands = ['APEX GP', 'VELO', 'CHRONO', 'SOLARIS'];
  ctx.font = 'bold 46px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < 4; i++) {
    const cx = i * 256 + 128;
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#00E5FF';
    ctx.fillText(brands[i], cx, 66);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(i * 256 + 252, 18, 4, 92);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeCatchFenceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.strokeStyle = 'rgba(185,195,205,0.68)';
  ctx.lineWidth = 2;
  for (let i = -64; i <= 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 64, 64);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 64, 0);
    ctx.lineTo(i, 64);
    ctx.stroke();
  }
  // Horizontal tension wires
  ctx.strokeStyle = 'rgba(140,150,162,0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(64, 16);
  ctx.moveTo(0, 48);
  ctx.lineTo(64, 48);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  return tex;
}

function makeCheckerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const size = 16;
  for (let y = 0; y < 64; y += size) {
    for (let x = 0; x < 256; x += size) {
      ctx.fillStyle = ((x / size) + (y / size)) % 2 === 0 ? '#F4F6F8' : '#14171D';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeGravelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#B8A688';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 9991;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 8500; i++) {
    const c = 132 + Math.floor(rand() * 88);
    ctx.fillStyle = `rgb(${c},${c - 14},${c - 34})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 2, 2 + rand() * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeSignTexture(label: string, bg: string, fg: string, accent: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 108, 256, 20);
  ctx.fillStyle = fg;
  ctx.font = 'bold 60px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 56);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeTimingScreenTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090F1A';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#00E5FF';
  ctx.fillRect(0, 0, 256, 24);
  ctx.fillStyle = '#090F1A';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('LIVE TELEMETRY', 10, 17);
  const rows = [
    { c: '#FF2A2A', t: '1  ROS   1:18.42' },
    { c: '#00E5FF', t: '2  VAN    +0.412' },
    { c: '#FFD000', t: '3  MOR    +1.108' },
    { c: '#BFC7D1', t: '4  LIN    +1.954' },
  ];
  ctx.font = 'bold 18px monospace';
  rows.forEach((r, i) => {
    ctx.fillStyle = r.c;
    ctx.fillRect(8, 34 + i * 22, 6, 16);
    ctx.fillStyle = '#E8EEF5';
    ctx.fillText(r.t, 20, 48 + i * 22);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildStripGeometry(
  track: TrackGenerator,
  latA: number,
  latB: number,
  yOffsetA: number,
  yOffsetB: number,
  vRepeatPerMeter: number,
  predicate?: (idx: number) => boolean
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    if (predicate && !predicate(i)) continue;

    const s0 = samples[i];
    const s1 = samples[next];
    const base = positions.length / 3;

    const d0 = s0.distance * vRepeatPerMeter;
    const d1 = (next === 0 ? track.totalLength : s1.distance) * vRepeatPerMeter;

    positions.push(
      s0.x + s0.rx * latA, s0.y + yOffsetA, s0.z + s0.rz * latA,
      s0.x + s0.rx * latB, s0.y + yOffsetB, s0.z + s0.rz * latB,
      s1.x + s1.rx * latA, s1.y + yOffsetA, s1.z + s1.rz * latA,
      s1.x + s1.rx * latB, s1.y + yOffsetB, s1.z + s1.rz * latB
    );
    uvs.push(0, d0, 1, d0, 0, d1, 1, d1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Ensure normals always point upward (+Y) regardless of spline winding
  const nArr = geo.attributes.normal.array as Float32Array;
  if (nArr.length >= 3 && nArr[1] < 0) {
    const idx = geo.index!;
    const a = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < a.length; i += 3) {
      const tmp = a[i + 1];
      a[i + 1] = a[i + 2];
      a[i + 2] = tmp;
    }
    idx.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

function buildBarrierWallGeometry(
  track: TrackGenerator,
  lateralOffset: number,
  height: number,
  faceInward: boolean,
  bottomY = -0.15,
  uvScale = 0.055,
  step = 4,
  predicate?: (idx: number) => boolean
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < n; i += step) {
    if (predicate && !predicate(i)) continue;
    const next = (i + step) % n;
    const s0 = samples[i];
    const s1 = samples[next];

    const x0 = s0.x + s0.rx * lateralOffset;
    const z0 = s0.z + s0.rz * lateralOffset;
    const x1 = s1.x + s1.rx * lateralOffset;
    const z1 = s1.z + s1.rz * lateralOffset;

    const u0 = s0.distance * uvScale;
    const u1 = (next <= i ? track.totalLength : s1.distance) * uvScale;

    const base = positions.length / 3;
    positions.push(
      x0, s0.y + bottomY, z0,
      x0, s0.y + height, z0,
      x1, s1.y + bottomY, z1,
      x1, s1.y + height, z1
    );
    if (faceInward) {
      uvs.push(u0, 0, u0, 1, u1, 0, u1, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    } else {
      uvs.push(-u0, 0, -u0, 1, -u1, 0, -u1, 1);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTrackMesh(track: TrackGenerator, maxAnisotropy: number): TrackBuildResult {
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

  // Flat mowed grass apron under circuit (blends seamlessly with rolling hills from Scenery.ts)
  const grassTex = trackTex(makeGrassTexture(maxAnisotropy));
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(2400, 2400, 1, 1));
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grassTex,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.position.set(160, -0.22, 0);
  terrain.receiveShadow = true;
  group.add(terrain);

  const halfRoad = CONFIG.track.roadWidth * 0.5;
  const kerbOut = halfRoad + CONFIG.track.kerbWidth;
  const runoffOut = halfRoad + CONFIG.track.runoffWidth;
  const barrierLat = CONFIG.track.barrierHalfWidth;

  // Blue painted runoff shoulders with chevron grip lines
  const runoffTex = trackTex(makeRunoffTexture(maxAnisotropy));
  const runoffMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: runoffTex,
      roughness: 0.84,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const leftRunoff = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, -runoffOut, -halfRoad + 0.1, 0.015, 0.015, 0.08)),
    runoffMat
  );
  const rightRunoff = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, halfRoad - 0.1, runoffOut, 0.015, 0.015, 0.08)),
    runoffMat
  );
  leftRunoff.receiveShadow = true;
  rightRunoff.receiveShadow = true;
  group.add(leftRunoff, rightRunoff);

  // Gravel traps outside heavy braking corners
  const gravelTex = trackTex(makeGravelTexture(maxAnisotropy));
  const gravelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gravelTex,
      roughness: 0.98,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const gravelLeft = new THREE.Mesh(
    trackGeo(
      buildStripGeometry(
        track,
        -barrierLat,
        -halfRoad - 1.5,
        0.026,
        0.026,
        0.09,
        (i) => track.samples[i].hasGravelLeft
      )
    ),
    gravelMat
  );
  const gravelRight = new THREE.Mesh(
    trackGeo(
      buildStripGeometry(
        track,
        halfRoad + 1.5,
        barrierLat,
        0.026,
        0.026,
        0.09,
        (i) => track.samples[i].hasGravelRight
      )
    ),
    gravelMat
  );
  gravelLeft.receiveShadow = true;
  gravelRight.receiveShadow = true;
  group.add(gravelLeft, gravelRight);

  // Main asphalt road surface with full procedural albedo + roughness + normal maps
  const asphalt = makeAsphaltTextures(maxAnisotropy);
  trackTex(asphalt.map);
  trackTex(asphalt.roughnessMap);
  trackTex(asphalt.normalMap);
  const roadGeo = trackGeo(buildStripGeometry(track, -halfRoad, halfRoad, 0.04, 0.04, 0.055));
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphalt.map,
      roughnessMap: asphalt.roughnessMap,
      normalMap: asphalt.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.9,
      metalness: 0.04,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 3D Raised red/white kerbs with sloped bevel lips
  const kerbRedTex = trackTex(makeKerbTexture('#D92121', '#F4F6F8', maxAnisotropy));
  const kerbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kerbRedTex,
      roughness: 0.68,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  const kerbLeftTop = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, -kerbOut + 0.14, -halfRoad + 0.08, 0.11, 0.095, 0.16, (i) => track.samples[i].hasKerbLeft)),
    kerbMat
  );
  const kerbLeftLip = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, -kerbOut - 0.08, -kerbOut + 0.14, 0.025, 0.11, 0.16, (i) => track.samples[i].hasKerbLeft)),
    kerbMat
  );
  const kerbRightTop = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, halfRoad - 0.08, kerbOut - 0.14, 0.095, 0.11, 0.16, (i) => track.samples[i].hasKerbRight)),
    kerbMat
  );
  const kerbRightLip = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, kerbOut - 0.14, kerbOut + 0.08, 0.11, 0.025, 0.16, (i) => track.samples[i].hasKerbRight)),
    kerbMat
  );
  kerbLeftTop.receiveShadow = true;
  kerbRightTop.receiveShadow = true;
  group.add(kerbLeftTop, kerbLeftLip, kerbRightTop, kerbRightLip);

  // Continuous blue sponsor barrier walls on both sides (UV-flipped on right wall so text reads forward)
  const barrierTex = trackTex(makeBarrierTexture(maxAnisotropy));
  const barrierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barrierTex,
      roughness: 0.56,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  const leftWall = new THREE.Mesh(
    trackGeo(buildBarrierWallGeometry(track, -barrierLat, CONFIG.track.barrierHeight, true)),
    barrierMat
  );
  const rightWall = new THREE.Mesh(
    trackGeo(buildBarrierWallGeometry(track, barrierLat, CONFIG.track.barrierHeight, false)),
    barrierMat
  );
  leftWall.castShadow = true;
  rightWall.castShadow = true;
  leftWall.receiveShadow = true;
  rightWall.receiveShadow = true;
  group.add(leftWall, rightWall);

  // Concrete top coping rail along barriers for crisp specular edge
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.42, metalness: 0.72 }));
  const concreteCapMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.76, metalness: 0.05 }));
  const leftCap = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, -barrierLat - 0.25, -barrierLat + 0.18, CONFIG.track.barrierHeight, CONFIG.track.barrierHeight, 0.05)),
    concreteCapMat
  );
  const rightCap = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, barrierLat - 0.18, barrierLat + 0.25, CONFIG.track.barrierHeight, CONFIG.track.barrierHeight, 0.05)),
    concreteCapMat
  );
  group.add(leftCap, rightCap);

  // Catch fences with steel posts above barriers along key spectator & braking sections
  const fenceTex = trackTex(makeCatchFenceTexture());
  const fenceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      map: fenceTex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      roughness: 0.5,
      metalness: 0.55,
    })
  );
  const fencePredicate = (i: number) => {
    const s = track.samples[i];
    return s.t < 0.16 || s.t > 0.84 || s.hasGravelLeft || s.hasGravelRight;
  };
  const leftFence = new THREE.Mesh(
    trackGeo(buildBarrierWallGeometry(track, -barrierLat - 0.35, 3.6, true, CONFIG.track.barrierHeight, 0.16, 4, fencePredicate)),
    fenceMat
  );
  const rightFence = new THREE.Mesh(
    trackGeo(buildBarrierWallGeometry(track, barrierLat + 0.35, 3.6, false, CONFIG.track.barrierHeight, 0.16, 4, fencePredicate)),
    fenceMat
  );
  group.add(leftFence, rightFence);

  // Instanced catch-fence posts
  const postPositions: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < track.samples.length; i += 8) {
    if (!fencePredicate(i)) continue;
    const s = track.samples[i];
    postPositions.push({ x: s.x - s.rx * (barrierLat + 0.35), y: s.y + 2.4, z: s.z - s.rz * (barrierLat + 0.35) });
    postPositions.push({ x: s.x + s.rx * (barrierLat + 0.35), y: s.y + 2.4, z: s.z + s.rz * (barrierLat + 0.35) });
  }
  const fencePostGeo = trackGeo(new THREE.BoxGeometry(0.14, 2.6, 0.14));
  const fencePosts = new THREE.InstancedMesh(fencePostGeo, steelMat, postPositions.length);
  const dummy = new THREE.Object3D();
  postPositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fencePosts.setMatrixAt(idx, dummy.matrix);
  });
  fencePosts.computeBoundingSphere();
  group.add(fencePosts);

  // Instanced tyre walls in front of barriers at heavy braking zones (gravel traps)
  const tyreStacks: { x: number; y: number; z: number; accent: boolean }[] = [];
  for (let i = 0; i < track.samples.length; i += 3) {
    const s = track.samples[i];
    if (s.hasGravelLeft) {
      tyreStacks.push({
        x: s.x - s.rx * (barrierLat - 0.65),
        y: s.y,
        z: s.z - s.rz * (barrierLat - 0.65),
        accent: Math.floor(i / 6) % 2 === 0,
      });
    }
    if (s.hasGravelRight) {
      tyreStacks.push({
        x: s.x + s.rx * (barrierLat - 0.65),
        y: s.y,
        z: s.z + s.rz * (barrierLat - 0.65),
        accent: Math.floor(i / 6) % 2 === 0,
      });
    }
  }
  if (tyreStacks.length > 0) {
    const stackGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 10));
    const stackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }));
    const tyreWallInst = new THREE.InstancedMesh(stackGeo, stackMat, tyreStacks.length * 3);
    const redC = new THREE.Color(0xd92121);
    const darkC = new THREE.Color(0x1f2228);
    let idx = 0;
    for (const ts of tyreStacks) {
      for (let tier = 0; tier < 3; tier++) {
        dummy.position.set(ts.x, ts.y + 0.21 + tier * 0.42, ts.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tyreWallInst.setMatrixAt(idx, dummy.matrix);
        tyreWallInst.setColorAt(idx, tier === 1 && ts.accent ? redC : darkC);
        idx++;
      }
    }
    tyreWallInst.computeBoundingSphere();
    group.add(tyreWallInst);
  }

  // Marshal posts & flag stations + TV camera towers around the circuit
  const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.5, metalness: 0.1 }));
  const orangeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.45 }));
  const flagYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffd000, side: THREE.DoubleSide, roughness: 0.65 }));
  const marshalTs = [0.11, 0.27, 0.44, 0.59, 0.76, 0.89];
  const mBoxGeo = trackGeo(new THREE.BoxGeometry(2.6, 2.2, 2.0));
  const mRoofGeo = trackGeo(new THREE.BoxGeometry(3.2, 0.25, 2.6));
  const mPoleGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 3.8, 6));
  const mFlagGeo = trackGeo(new THREE.PlaneGeometry(0.95, 0.62));
  const nightEmissiveMats: { mat: THREE.MeshStandardMaterial; onIntensity: number; offIntensity: number }[] = [];

  for (let i = 0; i < marshalTs.length; i++) {
    const s = track.getSampleAtT(marshalTs[i]);
    const side = i % 2 === 0 ? 1 : -1;
    const lat = side * (barrierLat + 2.6);
    const mp = new THREE.Group();
    mp.position.set(s.x + s.rx * lat, s.y, s.z + s.rz * lat);
    mp.rotation.y = Math.atan2(-s.rx * side, -s.rz * side);

    const booth = new THREE.Mesh(mBoxGeo, whiteMat);
    booth.position.y = 1.1;
    booth.castShadow = true;
    const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.66, 0.35, 2.06)), orangeMat);
    band.position.y = 1.5;
    const roof = new THREE.Mesh(mRoofGeo, steelMat);
    roof.position.y = 2.3;
    const pole = new THREE.Mesh(mPoleGeo, steelMat);
    pole.position.set(1.4, 1.9, 0.8);
    const flag = new THREE.Mesh(mFlagGeo, flagYellowMat);
    flag.position.set(1.88, 3.45, 0.8);
    mp.add(booth, band, roof, pole, flag);
    group.add(mp);
  }

  // TV camera towers overlooking dramatic corners
  const camTs = [0.19, 0.42, 0.66];
  const camTowerGeo = trackGeo(new THREE.BoxGeometry(0.85, 8.5, 0.85));
  const camDeckGeo = trackGeo(new THREE.BoxGeometry(2.8, 0.35, 2.8));
  const camBodyGeo = trackGeo(new THREE.BoxGeometry(0.65, 0.55, 1.25));
  for (let i = 0; i < camTs.length; i++) {
    const s = track.getSampleAtT(camTs[i]);
    const side = i === 1 ? -1 : 1;
    const lat = side * (barrierLat + 5.2);
    const tv = new THREE.Group();
    tv.position.set(s.x + s.rx * lat, s.y, s.z + s.rz * lat);
    tv.lookAt(s.x, s.y + 1, s.z);
    const mast = new THREE.Mesh(camTowerGeo, steelMat);
    mast.position.y = 4.25;
    mast.castShadow = true;
    const deck = new THREE.Mesh(camDeckGeo, steelMat);
    deck.position.y = 8.6;
    const cam = new THREE.Mesh(camBodyGeo, whiteMat);
    cam.position.set(0, 9.25, 0.5);
    tv.add(mast, deck, cam);
    group.add(tv);
  }

  // Corner number signs (T1..T6) & DRS zone signs
  const signPostGeo = trackGeo(new THREE.BoxGeometry(0.16, 2.1, 0.16));
  const signGeo = trackGeo(new THREE.BoxGeometry(2.8, 1.35, 0.16));
  const cornerDefs: { t: number; label: string; side: number; bg: string; accent: string }[] = [
    { t: 0.15, label: 'T1', side: 1, bg: '#11161F', accent: '#FF2A2A' },
    { t: 0.28, label: 'T2', side: -1, bg: '#11161F', accent: '#FF2A2A' },
    { t: 0.45, label: 'T3', side: 1, bg: '#11161F', accent: '#FF2A2A' },
    { t: 0.56, label: 'DRS', side: -1, bg: '#0A2E1A', accent: '#22C55E' },
    { t: 0.72, label: 'T4', side: 1, bg: '#11161F', accent: '#FF2A2A' },
    { t: 0.90, label: 'DRS', side: 1, bg: '#0A2E1A', accent: '#22C55E' },
  ];
  for (const cd of cornerDefs) {
    const s = track.getSampleAtT(cd.t);
    const lat = cd.side * (barrierLat + 1.4);
    const sg = new THREE.Group();
    sg.position.set(s.x + s.rx * lat, s.y, s.z + s.rz * lat);
    sg.rotation.y = Math.atan2(-s.tx, -s.tz);
    const tex = trackTex(makeSignTexture(cd.label, cd.bg, '#FFFFFF', cd.accent, maxAnisotropy));
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        emissive: cd.label === 'DRS' ? 0x16a34a : 0x334155,
        emissiveMap: tex,
        emissiveIntensity: 0.15,
        roughness: 0.42,
      })
    );
    nightEmissiveMats.push({ mat, onIntensity: 1.4, offIntensity: 0.15 });
    const panel = new THREE.Mesh(signGeo, mat);
    panel.position.y = 2.65;
    panel.castShadow = true;
    const p1 = new THREE.Mesh(signPostGeo, steelMat);
    p1.position.set(-0.95, 1.05, 0);
    const p2 = new THREE.Mesh(signPostGeo, steelMat);
    p2.position.set(0.95, 1.05, 0);
    sg.add(panel, p1, p2);
    group.add(sg);
  }

  // Start/finish checkered line
  const checkerTex = trackTex(makeCheckerTexture(maxAnisotropy));
  const startLineGeo = trackGeo(new THREE.PlaneGeometry(CONFIG.track.roadWidth - 0.4, 2.8));
  startLineGeo.rotateX(-Math.PI / 2);
  const startSample = track.getSampleAtT(0);
  const startLineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: checkerTex,
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    })
  );
  const startLine = new THREE.Mesh(startLineGeo, startLineMat);
  startLine.position.set(startSample.x, startSample.y + 0.055, startSample.z);
  startLine.rotation.y = Math.atan2(startSample.tx, startSample.tz);
  startLine.receiveShadow = true;
  group.add(startLine);

  // Painted starting grid boxes (4 staggered slots)
  const gridLineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf1f4f8 }));
  const boxSideGeo = trackGeo(new THREE.PlaneGeometry(0.18, 4.0));
  boxSideGeo.rotateX(-Math.PI / 2);
  const boxFrontGeo = trackGeo(new THREE.PlaneGeometry(2.8, 0.18));
  boxFrontGeo.rotateX(-Math.PI / 2);

  for (let slot = 0; slot < CONFIG.drivers.length; slot++) {
    const distBack = CONFIG.race.gridStartOffsetMeters + slot * CONFIG.race.gridRowSpacing;
    const tSlot = 1 - distBack / track.totalLength;
    const col = slot % 2 === 0 ? -CONFIG.race.gridColumnOffset : CONFIG.race.gridColumnOffset;
    const pt = track.getPointAt(tSlot, col, 0.06);
    const angle = Math.atan2(pt.sample.tx, pt.sample.tz);

    const gridGroup = new THREE.Group();
    gridGroup.position.set(pt.x, pt.y, pt.z);
    gridGroup.rotation.y = angle;

    const front = new THREE.Mesh(boxFrontGeo, gridLineMat);
    front.position.set(0, 0, 2.0);
    const left = new THREE.Mesh(boxSideGeo, gridLineMat);
    left.position.set(-1.35, 0, 0.1);
    const right = new THREE.Mesh(boxSideGeo, gridLineMat);
    right.position.set(1.35, 0, 0.1);
    gridGroup.add(front, left, right);
    group.add(gridGroup);
  }

  // Parallel Pit Lane on left side of main straight
  const pitGeo = trackGeo(new THREE.PlaneGeometry(CONFIG.track.pitWidth, 260));
  pitGeo.rotateX(-Math.PI / 2);
  const pitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3f47,
      roughness: 0.88,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const pitMesh = new THREE.Mesh(pitGeo, pitMat);
  pitMesh.position.set(CONFIG.track.pitOffsetX, 0.02, -30);
  pitMesh.receiveShadow = true;
  group.add(pitMesh);

  // Pit wall separating pit lane from main straight + pit-wall timing screens
  const pitWallGeo = trackGeo(new THREE.BoxGeometry(0.65, 1.1, 215));
  const pitWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x203263, roughness: 0.65, metalness: 0.15 }));
  const pitWall = new THREE.Mesh(pitWallGeo, pitWallMat);
  pitWall.position.set(-13.3, 0.55, -25);
  pitWall.castShadow = true;
  pitWall.receiveShadow = true;
  group.add(pitWall);

  // Pit-wall telemetry gantries & glowing screens
  const timingTex = trackTex(makeTimingScreenTexture(maxAnisotropy));
  const timingScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: timingTex,
      emissive: 0xffffff,
      emissiveMap: timingTex,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    })
  );
  nightEmissiveMats.push({ mat: timingScreenMat, onIntensity: 1.55, offIntensity: 0.45 });

  const pwStandGeo = trackGeo(new THREE.BoxGeometry(1.1, 2.4, 5.2));
  const pwScreenGeo = trackGeo(new THREE.PlaneGeometry(4.4, 1.15));
  for (let i = 0; i < 4; i++) {
    const z = -70 + i * 32;
    const stand = new THREE.Mesh(pwStandGeo, steelMat);
    stand.position.set(-13.3, 2.1, z);
    const screen = new THREE.Mesh(pwScreenGeo, timingScreenMat);
    screen.position.set(-12.73, 2.4, z);
    screen.rotation.y = Math.PI / 2;
    const screenBack = new THREE.Mesh(pwScreenGeo, timingScreenMat);
    screenBack.position.set(-13.87, 2.4, z);
    screenBack.rotation.y = -Math.PI / 2;
    group.add(stand, screen, screenBack);
  }

  // Yellow pit lane speed-limit stripe & pit box lines
  const yellowLineGeo = trackGeo(new THREE.PlaneGeometry(0.32, 230));
  yellowLineGeo.rotateX(-Math.PI / 2);
  const yellowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4c542 }));
  const pitLine = new THREE.Mesh(yellowLineGeo, yellowMat);
  pitLine.position.set(-15.0, 0.035, -30);
  const pitLineOuter = new THREE.Mesh(yellowLineGeo, yellowMat);
  pitLineOuter.position.set(-22.8, 0.035, -30);
  group.add(pitLine, pitLineOuter);

  const pitBoxMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6edf2 }));
  const pitBoxGeo = trackGeo(new THREE.PlaneGeometry(3.8, 0.2));
  pitBoxGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const z = -95 + i * 24;
    const mark = new THREE.Mesh(pitBoxGeo, pitBoxMat);
    mark.position.set(-21.2, 0.035, z);
    group.add(mark);
  }

  // Start/Finish Gantry with 5 interactive red countdown light pods (facing grid, left-to-right order)
  const gantry = new THREE.Group();
  gantry.position.set(startSample.x, startSample.y, startSample.z);
  gantry.rotation.y = Math.atan2(startSample.tx, startSample.tz);

  const legGeo = trackGeo(new THREE.BoxGeometry(1.1, 10.5, 1.3));
  const leftLeg = new THREE.Mesh(legGeo, steelMat);
  leftLeg.position.set(-10.2, 5.25, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, steelMat);
  rightLeg.position.set(10.2, 5.25, 0);
  rightLeg.castShadow = true;
  gantry.add(leftLeg, rightLeg);

  const beamGeo = trackGeo(new THREE.BoxGeometry(22.2, 1.5, 1.8));
  const beam = new THREE.Mesh(beamGeo, steelMat);
  beam.position.set(0, 9.6, 0);
  beam.castShadow = true;
  gantry.add(beam);

  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 512;
  bannerCanvas.height = 64;
  const bnCtx = bannerCanvas.getContext('2d')!;
  bnCtx.fillStyle = '#0E1420';
  bnCtx.fillRect(0, 0, 512, 64);
  bnCtx.fillStyle = '#00E5FF';
  bnCtx.fillRect(0, 54, 512, 10);
  bnCtx.fillStyle = '#FFFFFF';
  bnCtx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
  bnCtx.textAlign = 'center';
  bnCtx.textBaseline = 'middle';
  bnCtx.fillText('APEX GRAND PRIX', 256, 30);
  const bannerTex = trackTex(new THREE.CanvasTexture(bannerCanvas));
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.anisotropy = maxAnisotropy;

  const bannerGeo = trackGeo(new THREE.PlaneGeometry(16, 1.35));
  const bannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bannerTex,
      emissive: 0xffffff,
      emissiveMap: bannerTex,
      emissiveIntensity: 0.12,
      roughness: 0.45,
    })
  );
  nightEmissiveMats.push({ mat: bannerMat, onIntensity: 1.45, offIntensity: 0.12 });
  const bannerBack = new THREE.Mesh(bannerGeo, bannerMat);
  bannerBack.position.set(0, 9.6, -0.92);
  bannerBack.rotation.y = Math.PI;
  const bannerFront = new THREE.Mesh(bannerGeo, bannerMat);
  bannerFront.position.set(0, 9.6, 0.92);
  gantry.add(bannerBack, bannerFront);

  const podGeo = trackGeo(new THREE.BoxGeometry(1.15, 2.0, 0.75));
  const lampGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 16));
  lampGeo.rotateX(Math.PI / 2);
  const lamps: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < 5; i++) {
    // Reversed X order so pods fill left-to-right from the driver's viewpoint behind the line
    const lx = 4.2 - i * 2.1;
    const pod = new THREE.Mesh(podGeo, steelMat);
    pod.position.set(lx, 7.6, 0.25);
    gantry.add(pod);

    const lampMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x260808,
        emissive: 0xff1e1e,
        emissiveIntensity: 0.0,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    lamps.push(lampMat);

    // Red lenses face back (-Z) toward starting grid cars
    const upperLamp = new THREE.Mesh(lampGeo, lampMat);
    upperLamp.position.set(lx, 7.98, -0.14);
    const lowerLamp = new THREE.Mesh(lampGeo, lampMat);
    lowerLamp.position.set(lx, 7.22, -0.14);
    gantry.add(upperLamp, lowerLamp);

    const strut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 1.0, 0.22)), whiteMat);
    strut.position.set(lx, 8.75, 0.25);
    gantry.add(strut);
  }

  group.add(gantry);

  // Secondary overhead sponsor bridge near Turn 1 entry
  const bridgeSample = track.getSampleAtT(0.14);
  const bridge = new THREE.Group();
  bridge.position.set(bridgeSample.x, bridgeSample.y, bridgeSample.z);
  bridge.rotation.y = Math.atan2(bridgeSample.tx, bridgeSample.tz);
  const bLegL = new THREE.Mesh(legGeo, steelMat);
  bLegL.position.set(-12.5, 5.0, 0);
  const bLegR = new THREE.Mesh(legGeo, steelMat);
  bLegR.position.set(12.5, 5.0, 0);
  const bBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26.5, 1.4, 2.0)), bannerMat);
  bBeam.position.set(0, 9.2, 0);
  bridge.add(bLegL, bLegR, bBeam);
  group.add(bridge);

  const setNightLights = (on: boolean) => {
    for (const entry of nightEmissiveMats) {
      entry.mat.emissiveIntensity = on ? entry.onIntensity : entry.offIntensity;
    }
  };

  return {
    group,
    startLights: { lamps },
    setNightLights,
    disposables: { geometries, materials, textures },
  };
}
