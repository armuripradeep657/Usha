import * as THREE from 'three';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralTextureSet {
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  rebarBump: THREE.CanvasTexture;
  plinthFloorMap: THREE.CanvasTexture;
  plinthFloorBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function createConcreteMaps(maxAnisotropy: number) {
  const size = 512;
  const rand = mulberry32(41029);

  // 1. Albedo — fine Portland cement mottling, formwork sheen, and micro-aggregate speckles
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  actx.fillStyle = '#c8c6c1';
  actx.fillRect(0, 0, size, size);

  // Soft cloudy cement-hydration variation
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 78;
    const shade = Math.floor(182 + (rand() - 0.5) * 34);
    const grad = actx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, `rgba(${shade}, ${shade - 1}, ${shade - 3}, 0.14)`);
    grad.addColorStop(1, `rgba(${shade}, ${shade - 1}, ${shade - 3}, 0)`);
    actx.fillStyle = grad;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Subtle horizontal mold-casting striations
  for (let y = 0; y < size; y += 6) {
    const alpha = 0.02 + rand() * 0.03;
    actx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(60,64,68,${alpha})`;
    actx.fillRect(0, y, size, 1 + Math.floor(rand() * 2));
  }

  // Fine sand & stone aggregate speckles + tiny air-bubble pinholes
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 0.7 + rand() * 1.6;
    const pick = rand();
    if (pick < 0.45) {
      actx.fillStyle = 'rgba(72, 74, 76, 0.24)';
    } else if (pick < 0.85) {
      actx.fillStyle = 'rgba(238, 236, 232, 0.22)';
    } else {
      actx.fillStyle = 'rgba(42, 44, 48, 0.36)';
    }
    actx.fillRect(x, y, s, s);
  }

  // 2. Bump map — granular surface micro-relief and pinholes
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 64;
    const v = Math.floor(110 + rand() * 38);
    const grad = bctx.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, `rgba(${v},${v},${v},0.22)`);
    grad.addColorStop(1, `rgba(${v},${v},${v},0)`);
    bctx.fillStyle = grad;
    bctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 9500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 168 + Math.floor(rand() * 50) : 65 + Math.floor(rand() * 48);
    const s = 0.8 + rand() * 1.8;
    bctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    bctx.fillRect(x, y, s, s);
  }

  // Subtle air voids (dark pits in bump)
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.7;
    bctx.fillStyle = 'rgba(26,26,26,0.55)';
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  // 3. Roughness map — porous recesses stay deeply matte while troweled ridges have subtle sheen
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#dadada';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 72;
    const v = Math.floor(196 + rand() * 52);
    const grad = rctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, `rgba(${v},${v},${v},0.26)`);
    grad.addColorStop(1, `rgba(${v},${v},${v},0)`);
    rctx.fillStyle = grad;
    rctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 4000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(185 + rand() * 68);
    rctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    rctx.fillRect(x, y, 1.5, 1.5);
  }

  const concreteAlbedo = new THREE.CanvasTexture(albedoCanvas);
  concreteAlbedo.colorSpace = THREE.SRGBColorSpace;
  concreteAlbedo.wrapS = THREE.RepeatWrapping;
  concreteAlbedo.wrapT = THREE.RepeatWrapping;
  concreteAlbedo.repeat.set(2, 2);
  concreteAlbedo.anisotropy = maxAnisotropy;

  const concreteBump = new THREE.CanvasTexture(bumpCanvas);
  concreteBump.wrapS = THREE.RepeatWrapping;
  concreteBump.wrapT = THREE.RepeatWrapping;
  concreteBump.repeat.set(2, 2);
  concreteBump.anisotropy = maxAnisotropy;

  const concreteRoughness = new THREE.CanvasTexture(roughCanvas);
  concreteRoughness.wrapS = THREE.RepeatWrapping;
  concreteRoughness.wrapT = THREE.RepeatWrapping;
  concreteRoughness.repeat.set(2, 2);
  concreteRoughness.anisotropy = maxAnisotropy;

  return { concreteAlbedo, concreteBump, concreteRoughness };
}

function createRebarBumpMap(maxAnisotropy: number) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#585858';
  ctx.fillRect(0, 0, w, h);

  // Diagonal TMT deformed steel ribs
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 7;
  for (let y = -w; y < h + w; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 36);
    ctx.stroke();
  }

  // Longitudinal seam ribs
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(10, 0, 8, h);
  ctx.fillRect(w / 2 - 4, 0, 8, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPlinthFloorMaps(maxAnisotropy: number) {
  const size = 512;
  const rand = mulberry32(99103);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = '#d2cec6';
  ctx.fillRect(0, 0, size, size);

  // Architectural courtyard concrete slabs with soft mottling
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 88;
    const v = Math.floor(194 + (rand() - 0.5) * 28);
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, `rgba(${v},${v - 2},${v - 6},0.16)`);
    grad.addColorStop(1, `rgba(${v},${v - 2},${v - 6},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral grain
  for (let i = 0; i < 5500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 232 : 124;
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.16)`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Subtle architectural expansion joint grid
  ctx.strokeStyle = 'rgba(72, 68, 62, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Floor bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#828282';
  bctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 160 : 100;
    bctx.fillStyle = `rgba(${v},${v},${v},0.3)`;
    bctx.fillRect(x, y, 1.5, 1.5);
  }
  bctx.strokeStyle = '#383838';
  bctx.lineWidth = 3;
  bctx.strokeRect(1, 1, size - 2, size - 2);
  bctx.beginPath();
  bctx.moveTo(size / 2, 0);
  bctx.lineTo(size / 2, size);
  bctx.moveTo(0, size / 2);
  bctx.lineTo(size, size / 2);
  bctx.stroke();

  const plinthFloorMap = new THREE.CanvasTexture(colorCanvas);
  plinthFloorMap.colorSpace = THREE.SRGBColorSpace;
  plinthFloorMap.wrapS = THREE.RepeatWrapping;
  plinthFloorMap.wrapT = THREE.RepeatWrapping;
  plinthFloorMap.repeat.set(9, 9);
  plinthFloorMap.anisotropy = maxAnisotropy;

  const plinthFloorBump = new THREE.CanvasTexture(bumpCanvas);
  plinthFloorBump.wrapS = THREE.RepeatWrapping;
  plinthFloorBump.wrapT = THREE.RepeatWrapping;
  plinthFloorBump.repeat.set(9, 9);
  plinthFloorBump.anisotropy = maxAnisotropy;

  return { plinthFloorMap, plinthFloorBump };
}

function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(14, 18, 24, 0.92)');
  grad.addColorStop(0.42, 'rgba(18, 22, 28, 0.58)');
  grad.addColorStop(0.75, 'rgba(20, 24, 30, 0.18)');
  grad.addColorStop(1, 'rgba(20, 24, 30, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const { concreteAlbedo, concreteBump, concreteRoughness } = createConcreteMaps(maxAnisotropy);
  const rebarBump = createRebarBumpMap(maxAnisotropy);
  const { plinthFloorMap, plinthFloorBump } = createPlinthFloorMaps(maxAnisotropy);
  const contactShadow = createContactShadowTexture();

  return {
    concreteAlbedo,
    concreteBump,
    concreteRoughness,
    rebarBump,
    plinthFloorMap,
    plinthFloorBump,
    contactShadow,
    dispose: () => {
      concreteAlbedo.dispose();
      concreteBump.dispose();
      concreteRoughness.dispose();
      rebarBump.dispose();
      plinthFloorMap.dispose();
      plinthFloorBump.dispose();
      contactShadow.dispose();
    },
  };
}
