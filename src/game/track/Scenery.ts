import * as THREE from 'three';
import type { TrackGenerator } from './TrackGenerator';

export interface SceneryBuildResult {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

function makeCrowdTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2B313B';
  ctx.fillRect(0, 0, 512, 128);

  const palette = ['#E63946', '#F1FAEE', '#457B9D', '#F4A261', '#2A9D8F', '#FFD166', '#A8DADC', '#FFFFFF'];
  let seed = 7771;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let row = 0; row < 10; row++) {
    const y = 8 + row * 12;
    ctx.fillStyle = '#1E232B';
    ctx.fillRect(0, y + 6, 512, 3);
    for (let x = 2; x < 510; x += 6) {
      if (rand() < 0.88) {
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.fillRect(x, y, 4, 6);
        ctx.fillStyle = '#F2C9A5';
        ctx.fillRect(x + 1, y - 3, 2.5, 2.5);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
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

function makeSkyDomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Bright crisp sunlit European GP sky gradient matching screenshots 1, 3, and 4
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#2C6CB5');
  grad.addColorStop(0.28, '#5C9BD6');
  grad.addColorStop(0.46, '#A6CBE8');
  grad.addColorStop(0.54, '#D9E8F2');
  grad.addColorStop(0.62, '#9CB5A8');
  grad.addColorStop(1.0, '#5E7C64');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft wispy daytime clouds above horizon
  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 42; i++) {
    const cx = rand() * 1024;
    const cy = 95 + rand() * 145;
    const rx = 45 + rand() * 110;
    const ry = 10 + rand() * 26;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255,255,255,0.42)');
    cg.addColorStop(0.5, 'rgba(246,250,255,0.20)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sun disc glow
  const sx = 720;
  const sy = 152;
  const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, 140);
  sg.addColorStop(0, 'rgba(255,252,235,0.95)');
  sg.addColorStop(0.18, 'rgba(255,244,210,0.48)');
  sg.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sx, sy, 140, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  // Sky dome sphere
  const skyTex = trackTex(makeSkyDomeTexture());
  const skyGeo = trackGeo(new THREE.SphereGeometry(1400, 32, 20));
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

  // Distant low-poly mountain & hill horizon ring (blends with horizon fog)
  const hillGeo = trackGeo(new THREE.ConeGeometry(160, 95, 7));
  const hillMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6c8a72,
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
    const radius = 690 + (i % 3) * 110;
    const hx = 175 + Math.cos(angle) * radius;
    const hz = Math.sin(angle) * radius;
    const sx = 0.8 + ((i * 37) % 10) * 0.09;
    const sy = 0.55 + ((i * 23) % 10) * 0.14;
    dummy.position.set(hx, sy * 42 - 8, hz);
    dummy.rotation.set(0, angle + i * 0.4, 0);
    dummy.scale.set(sx, sy, sx);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
    hillColor.setHSL(0.32 + (i % 5) * 0.012, 0.14, 0.42 + (i % 4) * 0.04);
    hills.setColorAt(i, hillColor);
  }
  hills.computeBoundingSphere();
  group.add(hills);

  // Shared architectural materials
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.78, metalness: 0.05 }));
  const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x222934, roughness: 0.42, metalness: 0.68 }));
  const glassMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x1b3048, roughness: 0.12, metalness: 0.85, clearcoat: 1.0 }));
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3644, roughness: 0.58, metalness: 0.35 }));
  const redAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd92424, roughness: 0.42, metalness: 0.25 }));

  // Pit Building along left side of main straight (beside pit lane)
  const pitBuilding = new THREE.Group();
  pitBuilding.position.set(-34, 0, -25);
  const pitBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 8.5, 165)), concreteMat);
  pitBase.position.y = 4.25;
  pitBase.castShadow = true;
  pitBase.receiveShadow = true;
  const pitGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 3.4, 155)), glassMat);
  pitGlass.position.set(8.05, 5.8, 0);
  const pitRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20, 1.4, 172)), roofMat);
  pitRoof.position.set(1.8, 9.2, 0);
  pitRoof.castShadow = true;
  const pitTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.7, 172)), redAccentMat);
  pitTrim.position.set(11.8, 9.2, 0);
  pitBuilding.add(pitBase, pitGlass, pitRoof, pitTrim);

  // Garage bay openings
  const bayMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.9 }));
  const bayGeo = trackGeo(new THREE.BoxGeometry(0.4, 3.2, 8.0));
  for (let i = 0; i < 8; i++) {
    const bay = new THREE.Mesh(bayGeo, bayMat);
    bay.position.set(8.02, 1.6, -64 + i * 18);
    pitBuilding.add(bay);
  }
  group.add(pitBuilding);

  // Towering race scoring pylon (landmark inspired by screenshot 4)
  const pylon = new THREE.Group();
  pylon.position.set(-28, 0, -130);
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
  const pylonBoardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: pylonTex, roughness: 0.3 }));
  const pylonBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 18, 4.2)), pylonBoardMat);
  pylonBoard.position.y = 22;
  pylon.add(pylonShaft, pylonBoard);
  group.add(pylon);

  // Grandstands with colorful crowd CanvasTexture
  const crowdTex = trackTex(makeCrowdTexture(maxAnisotropy));
  const crowdMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: crowdTex,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const buildGrandstand = (x: number, y: number, z: number, rotY: number, length: number) => {
    const stand = new THREE.Group();
    stand.position.set(x, y, z);
    stand.rotation.y = rotY;

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 3.2, length)), concreteMat);
    base.position.set(0, 1.6, 0);
    base.castShadow = true;
    base.receiveShadow = true;

    const tiers = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12, 9.5, length - 1)), crowdMat);
    tiers.position.set(-1.5, 6.2, 0);
    tiers.rotation.z = -0.36;
    tiers.castShadow = true;

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18, 1.0, length + 4)), roofMat);
    roof.position.set(-0.5, 13.8, 0);
    roof.rotation.z = 0.08;
    roof.castShadow = true;

    const strutGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 13.5, 8));
    for (let s = -length * 0.42; s <= length * 0.42; s += length * 0.42) {
      const strut = new THREE.Mesh(strutGeo, darkMetalMat);
      strut.position.set(-6.5, 6.75, s);
      stand.add(strut);
    }

    stand.add(base, tiers, roof);
    group.add(stand);
  };

  // Main straight opposite grandstand + Turn 1 + Hairpin grandstands
  buildGrandstand(27, 0, -20, Math.PI, 150);
  buildGrandstand(95, 1.2, -395, Math.PI * 0.46, 85);
  buildGrandstand(345, 0.2, 378, -Math.PI * 0.42, 75);

  // Light towers around the circuit
  const towerPositions: [number, number][] = [
    [22, -110], [22, 65], [-38, 80], [210, -320],
    [340, -180], [240, 20], [420, 260], [185, 345], [50, 220],
  ];
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.45, 22, 8));
  const headGeo = trackGeo(new THREE.BoxGeometry(4.6, 1.8, 0.8));
  const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8e2 }));

  for (const [tx, tz] of towerPositions) {
    const info = track.getTrackInfo(tx, tz);
    const tower = new THREE.Group();
    tower.position.set(tx, info.py, tz);
    tower.lookAt(info.px, info.py + 2, info.pz);

    const pole = new THREE.Mesh(poleGeo, darkMetalMat);
    pole.position.y = 11;
    pole.castShadow = true;
    const head = new THREE.Mesh(headGeo, darkMetalMat);
    head.position.set(0, 21.8, 0.4);
    const face = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.1, 1.25)), bulbMat);
    face.position.set(0, 21.8, 0.82);
    tower.add(pole, head, face);
    group.add(tower);
  }

  // Distance braking boards ("150", "100", "50") outside heavy braking zones
  const boardTextures: Record<'150' | '100' | '50', THREE.MeshStandardMaterial> = {
    '150': trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeBoardTexture('150', maxAnisotropy), roughness: 0.45 })),
    '100': trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeBoardTexture('100', maxAnisotropy), roughness: 0.45 })),
    '50': trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeBoardTexture('50', maxAnisotropy), roughness: 0.45 })),
  };
  const boardGeo = trackGeo(new THREE.BoxGeometry(2.1, 1.35, 0.14));
  const postGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.1, 0.14));
  for (const b of track.brakingBoards) {
    const s = track.samples[b.sampleIndex];
    const lat = b.side * 10.6;
    const bGroup = new THREE.Group();
    bGroup.position.set(s.x + s.rx * lat, s.y, s.z + s.rz * lat);
    // Face approaching cars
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

  // Paddock white tents behind pit building (matching aerial reference screenshot)
  const tentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.72 }));
  const tentBodyGeo = trackGeo(new THREE.BoxGeometry(8, 3.2, 8));
  const tentRoofGeo = trackGeo(new THREE.ConeGeometry(6.2, 2.6, 4));
  for (let i = 0; i < 6; i++) {
    const tx = -58;
    const tz = -70 + i * 20;
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);
    const body = new THREE.Mesh(tentBodyGeo, tentMat);
    body.position.y = 1.6;
    body.castShadow = true;
    const roof = new THREE.Mesh(tentRoofGeo, tentMat);
    roof.position.y = 4.4;
    roof.rotation.y = Math.PI / 4;
    tGroup.add(body, roof);
    group.add(tGroup);
  }

  // Instanced composite trees around track perimeter (trunk + canopy layers)
  const treePositions: { x: number; y: number; z: number; scale: number; tint: number }[] = [];
  let seed = 8801;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 240; i++) {
    const t = rand();
    const s = track.getSampleAtT(t);
    const side = rand() > 0.5 ? 1 : -1;
    const dist = 22 + rand() * 88;
    const x = s.x + s.rx * side * dist;
    const z = s.z + s.rz * side * dist;

    // Keep pit lane, pit building, and grandstand zones clear
    if (Math.abs(x + 28) < 30 && z > -135 && z < 80) continue;
    if (x > 16 && x < 42 && z > -105 && z < 65) continue;

    // Ensure tree is never placed on top of any other part of the track
    const check = track.getTrackInfo(x, z);
    if (Math.abs(check.lateralOffset) < 18.5) continue;

    treePositions.push({
      x,
      y: check.py,
      z,
      scale: 0.78 + rand() * 0.65,
      tint: rand(),
    });
  }

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.52, 4.2, 6));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 }));
  const canopyGeo = trackGeo(new THREE.IcosahedronGeometry(3.4, 1));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length);
  const canopiesUpper = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length);

  trunks.castShadow = true;
  canopies.castShadow = true;

  const cColor = new THREE.Color();
  treePositions.forEach((tp, idx) => {
    dummy.position.set(tp.x, tp.y + 2.0 * tp.scale, tp.z);
    dummy.rotation.set(0, tp.tint * Math.PI * 2, 0);
    dummy.scale.set(tp.scale, tp.scale, tp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tp.x, tp.y + 5.6 * tp.scale, tp.z);
    dummy.scale.set(tp.scale * 1.12, tp.scale * 0.9, tp.scale * 1.05);
    dummy.updateMatrix();
    canopies.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tp.x + 0.6 * tp.scale, tp.y + 7.8 * tp.scale, tp.z - 0.5 * tp.scale);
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

  return {
    group,
    skyMesh,
    disposables: { geometries, materials, textures },
  };
}
