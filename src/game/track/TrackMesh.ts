import * as THREE from 'three';
import { CONFIG } from '../config';
import type { TrackGenerator } from './TrackGenerator';

export interface StartLightRefs {
  lamps: THREE.MeshStandardMaterial[];
}

export interface TrackBuildResult {
  group: THREE.Group;
  startLights: StartLightRefs;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

function makeAsphaltTexture(maxAnisotropy: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Dark cool slate-blue asphalt matching reference screenshots
  ctx.fillStyle = '#363A40';
  ctx.fillRect(0, 0, w, h);

  // Subtle darker rubbered racing line in center
  const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
  lineGrad.addColorStop(0.0, 'rgba(30,33,38,0.0)');
  lineGrad.addColorStop(0.28, 'rgba(22,24,28,0.22)');
  lineGrad.addColorStop(0.5, 'rgba(18,20,24,0.28)');
  lineGrad.addColorStop(0.72, 'rgba(22,24,28,0.22)');
  lineGrad.addColorStop(1.0, 'rgba(30,33,38,0.0)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, 0, w, h);

  // Aggregate mineral speckle
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 20000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 46 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 1, 1);
  }

  // Crisp white track-limit edge lines
  ctx.fillStyle = '#EAECEF';
  ctx.fillRect(10, 0, 10, h);
  ctx.fillRect(w - 20, 0, 10, h);

  // Subtle faint dashed centerline
  ctx.fillStyle = 'rgba(235, 240, 245, 0.22)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(w * 0.5 - 2, y + 10, 4, 28);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Grayscale aggregate bump map (linear)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const v = 90 + Math.floor(rand() * 80);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAnisotropy;

  return { map, bump };
}

function makeGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Lush mowed circuit turf matching reference daylight green
  ctx.fillStyle = '#3E6B2E';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(92,138,54,0.34)' : 'rgba(42,74,30,0.22)';
    ctx.fillRect(0, y, 512, 64);
  }
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 12000; i++) {
    const g = 75 + Math.floor(rand() * 55);
    ctx.fillStyle = `rgba(${Math.floor(g * 0.6)},${g},${Math.floor(g * 0.42)},0.42)`;
    ctx.fillRect(rand() * 512, rand() * 512, 2, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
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
  // Subtle rubber scuffing
  ctx.fillStyle = 'rgba(20,22,25,0.16)';
  ctx.fillRect(0, 0, 18, 256);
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

  // Royal/slate blue sponsor barrier inspired by attached screenshots
  ctx.fillStyle = '#253978';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = '#1B2A5A';
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 114, 1024, 14);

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
  ctx.fillStyle = '#B8A88A';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 9991;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const c = 140 + Math.floor(rand() * 75);
    ctx.fillStyle = `rgb(${c},${c - 12},${c - 32})`;
    ctx.fillRect(rand() * 256, rand() * 256, 3, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a closed ribbon BufferGeometry along track samples between lateral offsets [latA, latB].
 */
function buildStripGeometry(
  track: TrackGenerator,
  latA: number,
  latB: number,
  yOffset: number,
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
      s0.x + s0.rx * latA, s0.y + yOffset, s0.z + s0.rz * latA,
      s0.x + s0.rx * latB, s0.y + yOffset, s0.z + s0.rz * latB,
      s1.x + s1.rx * latA, s1.y + yOffset, s1.z + s1.rz * latA,
      s1.x + s1.rx * latB, s1.y + yOffset, s1.z + s1.rz * latB
    );
    uvs.push(0, d0, 1, d0, 0, d1, 1, d1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Ensure normals always point upward (+Y) regardless of spline direction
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

/**
 * Generates vertical barrier wall geometry along lateralOffset with height h.
 */
function buildBarrierWallGeometry(
  track: TrackGenerator,
  lateralOffset: number,
  height: number,
  faceInward: boolean
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const step = 4; // low-poly smooth wall segments
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < n; i += step) {
    const next = (i + step) % n;
    const s0 = samples[i];
    const s1 = samples[next];

    const x0 = s0.x + s0.rx * lateralOffset;
    const z0 = s0.z + s0.rz * lateralOffset;
    const x1 = s1.x + s1.rx * lateralOffset;
    const z1 = s1.z + s1.rz * lateralOffset;

    const u0 = s0.distance * 0.055;
    const u1 = (next <= i ? track.totalLength : s1.distance) * 0.055;

    const base = positions.length / 3;
    positions.push(
      x0, s0.y - 0.15, z0,
      x0, s0.y + height, z0,
      x1, s1.y - 0.15, z1,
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

  // Grass terrain extending far beyond circuit to horizon fog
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
  terrain.position.set(160, -0.18, 0);
  terrain.receiveShadow = true;
  group.add(terrain);

  const halfRoad = CONFIG.track.roadWidth * 0.5;
  const kerbOut = halfRoad + CONFIG.track.kerbWidth;
  const runoffOut = halfRoad + CONFIG.track.runoffWidth;
  const barrierLat = CONFIG.track.barrierHalfWidth;

  // Blue painted runoff shoulders (as seen in reference aerial & chase screenshots)
  const runoffMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x20458e,
      roughness: 0.85,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const leftRunoff = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, -runoffOut, -halfRoad + 0.1, 0.015, 0.05)),
    runoffMat
  );
  const rightRunoff = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, halfRoad - 0.1, runoffOut, 0.015, 0.05)),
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
        -halfRoad - 1.6,
        0.025,
        0.08,
        (i) => track.samples[i].hasGravelLeft
      )
    ),
    gravelMat
  );
  const gravelRight = new THREE.Mesh(
    trackGeo(
      buildStripGeometry(
        track,
        halfRoad + 1.6,
        barrierLat,
        0.025,
        0.08,
        (i) => track.samples[i].hasGravelRight
      )
    ),
    gravelMat
  );
  gravelLeft.receiveShadow = true;
  gravelRight.receiveShadow = true;
  group.add(gravelLeft, gravelRight);

  // Main asphalt road surface
  const { map: asphaltMap, bump: asphaltBump } = makeAsphaltTexture(maxAnisotropy);
  trackTex(asphaltMap);
  trackTex(asphaltBump);
  const roadGeo = trackGeo(buildStripGeometry(track, -halfRoad, halfRoad, 0.04, 0.06));
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltMap,
      bumpMap: asphaltBump,
      bumpScale: 0.04,
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Red/white & yellow/orange alternating kerbs on corners
  const kerbRedTex = trackTex(makeKerbTexture('#D92121', '#F4F6F8', maxAnisotropy));
  const kerbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kerbRedTex,
      roughness: 0.72,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  const kerbLeftMesh = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, -kerbOut, -halfRoad + 0.12, 0.065, 0.16, (i) => track.samples[i].hasKerbLeft)),
    kerbMat
  );
  const kerbRightMesh = new THREE.Mesh(
    trackGeo(buildStripGeometry(track, halfRoad - 0.12, kerbOut, 0.065, 0.16, (i) => track.samples[i].hasKerbRight)),
    kerbMat
  );
  kerbLeftMesh.receiveShadow = true;
  kerbRightMesh.receiveShadow = true;
  group.add(kerbLeftMesh, kerbRightMesh);

  // Continuous blue sponsor barrier walls on both sides (matching screenshots 1 & 2)
  const barrierTex = trackTex(makeBarrierTexture(maxAnisotropy));
  const barrierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barrierTex,
      roughness: 0.55,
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

  // Pit wall separating pit lane from main straight
  const pitWallGeo = trackGeo(new THREE.BoxGeometry(0.65, 1.1, 215));
  const pitWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x203263, roughness: 0.65, metalness: 0.15 }));
  const pitWall = new THREE.Mesh(pitWallGeo, pitWallMat);
  pitWall.position.set(-13.3, 0.55, -25);
  pitWall.castShadow = true;
  pitWall.receiveShadow = true;
  group.add(pitWall);

  // Yellow pit lane speed-limit stripe & pit box lines
  const yellowLineGeo = trackGeo(new THREE.PlaneGeometry(0.32, 230));
  yellowLineGeo.rotateX(-Math.PI / 2);
  const yellowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4c542 }));
  const pitLine = new THREE.Mesh(yellowLineGeo, yellowMat);
  pitLine.position.set(-15.0, 0.035, -30);
  group.add(pitLine);

  const pitBoxMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6edf2 }));
  const pitBoxGeo = trackGeo(new THREE.PlaneGeometry(3.8, 0.2));
  pitBoxGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const z = -95 + i * 24;
    const mark = new THREE.Mesh(pitBoxGeo, pitBoxMat);
    mark.position.set(-21.2, 0.035, z);
    group.add(mark);
  }

  // Start/Finish Gantry with 5 interactive red countdown light pods
  const gantry = new THREE.Group();
  gantry.position.set(startSample.x, startSample.y, startSample.z);
  gantry.rotation.y = Math.atan2(startSample.tx, startSample.tz);

  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.42, metalness: 0.72 }));
  const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.5, metalness: 0.1 }));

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

  // Overhead gantry banner strip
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
  const bannerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: bannerTex, roughness: 0.45 }));
  const bannerBack = new THREE.Mesh(bannerGeo, bannerMat);
  bannerBack.position.set(0, 9.6, -0.92);
  bannerBack.rotation.y = Math.PI;
  const bannerFront = new THREE.Mesh(bannerGeo, bannerMat);
  bannerFront.position.set(0, 9.6, 0.92);
  gantry.add(bannerBack, bannerFront);

  // 5 Countdown Light Pods facing cars arriving from -Z/+Z (facing grid at +Z)
  const podGeo = trackGeo(new THREE.BoxGeometry(1.15, 2.0, 0.75));
  const lampGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 16));
  lampGeo.rotateX(Math.PI / 2);
  const lamps: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < 5; i++) {
    const lx = -4.2 + i * 2.1;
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

    // Pair of red lenses per pod facing back toward starting grid
    const upperLamp = new THREE.Mesh(lampGeo, lampMat);
    upperLamp.position.set(lx, 7.98, -0.14);
    const lowerLamp = new THREE.Mesh(lampGeo, lampMat);
    lowerLamp.position.set(lx, 7.22, -0.14);
    gantry.add(upperLamp, lowerLamp);

    // Supporting strut to beam
    const strut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 1.0, 0.22)), whiteMat);
    strut.position.set(lx, 8.75, 0.25);
    gantry.add(strut);
  }

  group.add(gantry);

  // Secondary overhead sponsor bridge near Turn 1 entry for depth & scale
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

  return {
    group,
    startLights: { lamps },
    disposables: { geometries, materials, textures },
  };
}
