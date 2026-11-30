import * as THREE from 'three';
import type { ProceduralTextureSet } from './proceduralTextures';

export type ShowroomModelId =
  | 'tulasikota'
  | 'darwaja'
  | 'ketikilu'
  | 'ventilator'
  | 'well_ring'
  | 'compound_blocks';

export type ConcreteFinishId = 'opc_grey' | 'white_cement' | 'terracotta' | 'sandstone';

export interface ConcreteFinishPreset {
  id: ConcreteFinishId;
  label: string;
  labelTe: string;
  swatchHex: string;
  bodyHex: number;
  trimHex: number;
  accentHex: number;
}

export const CONCRETE_FINISHES: ConcreteFinishPreset[] = [
  {
    id: 'opc_grey',
    label: 'Raw OPC Grey',
    labelTe: 'సిమెంట్ గ్రే',
    swatchHex: '#9ba0a6',
    bodyHex: 0xb7bbc0,
    trimHex: 0xd4d7db,
    accentHex: 0x767c84,
  },
  {
    id: 'white_cement',
    label: 'White Cement',
    labelTe: 'వైట్ సిమెంట్',
    swatchHex: '#ece9e1',
    bodyHex: 0xeae6dc,
    trimHex: 0xf7f5ef,
    accentHex: 0xc2b9a7,
  },
  {
    id: 'terracotta',
    label: 'Terracotta Coat',
    labelTe: 'టెర్రకోట రంగు',
    swatchHex: '#b85c42',
    bodyHex: 0xc97054,
    trimHex: 0xe6c8a8,
    accentHex: 0x8e3d28,
  },
  {
    id: 'sandstone',
    label: 'Warm Sandstone',
    labelTe: 'సాండ్‌స్టోన్',
    swatchHex: '#cbb38a',
    bodyHex: 0xd8c39e,
    trimHex: 0xede2cc,
    accentHex: 0x9b825e,
  },
];

export interface ShowroomModelMeta {
  id: ShowroomModelId;
  name: string;
  nameTe: string;
  category: string;
  dimensions: string;
  grade: string;
  weight: string;
  priceHint: string;
  shadowRadius: number;
  heroCamera: [number, number, number];
  heroTarget: [number, number, number];
  frontCamera: [number, number, number];
  topCamera: [number, number, number];
  detailCamera: [number, number, number];
  detailTarget: [number, number, number];
}

export const SHOWROOM_MODELS: ShowroomModelMeta[] = [
  {
    id: 'tulasikota',
    name: 'Carved Tulasikota',
    nameTe: 'తులసికోట',
    category: 'Sacred Precast',
    dimensions: '2.5 × 2.5 × 3.2 ft',
    grade: 'M30 Vibrated RCC',
    weight: '85 kg',
    priceHint: '₹1,200 – ₹1,850',
    shadowRadius: 1.55,
    heroCamera: [2.7, 2.05, 3.1],
    heroTarget: [0, 0.92, 0],
    frontCamera: [0, 1.25, 3.7],
    topCamera: [0.05, 4.4, 0.9],
    detailCamera: [1.35, 1.65, 1.55],
    detailTarget: [0, 1.28, 0.15],
  },
  {
    id: 'darwaja',
    name: 'Kodada Darwaja Frame',
    nameTe: 'కొడద దర్వాజా',
    category: 'Door Frame',
    dimensions: '6.5 × 3.25 ft · 5"×4"',
    grade: 'M35 · 4×8mm TMT Rebar',
    weight: '142 kg',
    priceHint: '₹1,800 – ₹2,400',
    shadowRadius: 1.9,
    heroCamera: [3.2, 2.2, 3.8],
    heroTarget: [0, 1.28, 0],
    frontCamera: [0, 1.38, 4.5],
    topCamera: [0.05, 5.1, 1.1],
    detailCamera: [1.65, 2.1, 1.75],
    detailTarget: [0.42, 1.85, 0],
  },
  {
    id: 'ketikilu',
    name: 'Kodada Ketikilu Window',
    nameTe: 'కొడద కిటికీ',
    category: 'Window Frame',
    dimensions: '4 × 4 ft · Steel Grills',
    grade: 'M35 · 10mm Grill Rods',
    weight: '96 kg',
    priceHint: '₹1,450 – ₹2,100',
    shadowRadius: 1.8,
    heroCamera: [2.9, 1.85, 3.4],
    heroTarget: [0, 0.98, 0],
    frontCamera: [0, 1.05, 4.0],
    topCamera: [0.05, 4.6, 0.95],
    detailCamera: [1.45, 1.32, 1.65],
    detailTarget: [0.1, 1.02, 0],
  },
  {
    id: 'ventilator',
    name: 'Adjust Fan / Ventilator',
    nameTe: 'అడ్జస్ట్ ఫ్యాన్ / వెంటిలేటర్',
    category: 'Airflow Precast',
    dimensions: '18 × 18 in · 12" Bore',
    grade: 'M30 Molded Concrete',
    weight: '28 kg',
    priceHint: '₹450 – ₹750',
    shadowRadius: 1.35,
    heroCamera: [2.25, 1.55, 2.65],
    heroTarget: [0, 0.85, 0],
    frontCamera: [0, 0.95, 3.1],
    topCamera: [0.05, 3.7, 0.8],
    detailCamera: [1.15, 1.05, 1.35],
    detailTarget: [0, 0.88, 0.08],
  },
  {
    id: 'well_ring',
    name: 'Gajulu Bilalu (RCC Rings)',
    nameTe: 'గాజులు బిళ్ళలు',
    category: 'Well & Septic',
    dimensions: '36" Ø × 12" H (3 Stack)',
    grade: 'M35 Spigot-Socket RCC',
    weight: '115 kg / ring',
    priceHint: '₹650 – ₹950 / ring',
    shadowRadius: 2.05,
    heroCamera: [3.2, 2.25, 3.6],
    heroTarget: [0, 0.92, 0],
    frontCamera: [0, 1.15, 4.3],
    topCamera: [0.05, 4.9, 1.0],
    detailCamera: [1.65, 1.68, 1.75],
    detailTarget: [0, 1.28, 0],
  },
  {
    id: 'compound_blocks',
    name: 'Compound Wall & Etuka',
    nameTe: 'కాంపౌండ్ వాల్ & ఇటుక',
    category: 'Boundary & Masonry',
    dimensions: '6 ft Bay + 8"×4" Etuka',
    grade: 'M30 Precast + Hollow',
    weight: '240 kg bay · 11 kg block',
    priceHint: '₹1,650 bay · ₹20 / block',
    shadowRadius: 2.85,
    heroCamera: [4.2, 2.45, 4.6],
    heroTarget: [0.15, 0.92, 0],
    frontCamera: [0.15, 1.2, 5.7],
    topCamera: [0.15, 5.9, 1.3],
    detailCamera: [2.25, 1.18, 2.0],
    detailTarget: [1.28, 0.45, 0.25],
  },
];

export interface ShowroomMaterialLibrary {
  concreteBody: THREE.MeshStandardMaterial;
  concreteTrim: THREE.MeshStandardMaterial;
  concreteAccent: THREE.MeshStandardMaterial;
  mortarJoint: THREE.MeshStandardMaterial;
  steelRebar: THREE.MeshStandardMaterial;
  brassAccent: THREE.MeshStandardMaterial;
  terracottaRelief: THREE.MeshStandardMaterial;
  darkSoil: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  flameEmissive: THREE.MeshStandardMaterial;
  timberPallet: THREE.MeshStandardMaterial;
  etukaBlock: THREE.MeshStandardMaterial;
  applyFinish: (finish: ConcreteFinishPreset) => void;
  dispose: () => void;
}

export function createShowroomMaterials(
  textures: ProceduralTextureSet,
): ShowroomMaterialLibrary {
  const concreteBody = new THREE.MeshStandardMaterial({
    color: CONCRETE_FINISHES[0].bodyHex,
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.022,
    roughnessMap: textures.concreteRoughness,
    roughness: 0.9,
    metalness: 0.03,
  });

  const concreteTrim = new THREE.MeshStandardMaterial({
    color: CONCRETE_FINISHES[0].trimHex,
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.012,
    roughness: 0.68,
    metalness: 0.04,
  });

  const concreteAccent = new THREE.MeshStandardMaterial({
    color: CONCRETE_FINISHES[0].accentHex,
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.02,
    roughness: 0.86,
    metalness: 0.05,
  });

  const mortarJoint = new THREE.MeshStandardMaterial({
    color: 0x5c6066,
    bumpMap: textures.concreteBump,
    bumpScale: 0.028,
    roughness: 0.94,
    metalness: 0.02,
  });

  const steelRebar = new THREE.MeshStandardMaterial({
    color: 0x6f7a86,
    bumpMap: textures.rebarBump,
    bumpScale: 0.032,
    roughness: 0.34,
    metalness: 0.88,
  });

  const brassAccent = new THREE.MeshStandardMaterial({
    color: 0xd4a648,
    roughness: 0.24,
    metalness: 0.92,
  });

  const terracottaRelief = new THREE.MeshStandardMaterial({
    color: 0xb65239,
    bumpMap: textures.concreteBump,
    bumpScale: 0.014,
    roughness: 0.78,
    metalness: 0.04,
  });

  const darkSoil = new THREE.MeshStandardMaterial({
    color: 0x453224,
    bumpMap: textures.concreteBump,
    bumpScale: 0.035,
    roughness: 0.96,
    metalness: 0.0,
  });

  const foliage = new THREE.MeshStandardMaterial({
    color: 0x3b7a45,
    roughness: 0.52,
    metalness: 0.02,
  });

  const flameEmissive = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xff7b1a,
    emissiveIntensity: 1.5,
    roughness: 0.3,
    metalness: 0.0,
  });

  const timberPallet = new THREE.MeshStandardMaterial({
    color: 0x8b6745,
    bumpMap: textures.concreteBump,
    bumpScale: 0.015,
    roughness: 0.82,
    metalness: 0.02,
  });

  const etukaBlock = new THREE.MeshStandardMaterial({
    color: 0xffffff, // multiplied by per-instance tint colors
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.024,
    roughnessMap: textures.concreteRoughness,
    roughness: 0.92,
    metalness: 0.02,
  });

  const all = [
    concreteBody,
    concreteTrim,
    concreteAccent,
    mortarJoint,
    steelRebar,
    brassAccent,
    terracottaRelief,
    darkSoil,
    foliage,
    flameEmissive,
    timberPallet,
    etukaBlock,
  ];

  return {
    concreteBody,
    concreteTrim,
    concreteAccent,
    mortarJoint,
    steelRebar,
    brassAccent,
    terracottaRelief,
    darkSoil,
    foliage,
    flameEmissive,
    timberPallet,
    etukaBlock,
    applyFinish: (finish) => {
      concreteBody.color.setHex(finish.bodyHex);
      concreteTrim.color.setHex(finish.trimHex);
      concreteAccent.color.setHex(finish.accentHex);
    },
    dispose: () => {
      for (const mat of all) mat.dispose();
    },
  };
}

function registerPart(
  obj: THREE.Object3D,
  partLabel: string,
  explodeOffset: [number, number, number],
) {
  obj.userData.partLabel = partLabel;
  obj.userData.basePos = obj.position.clone();
  obj.userData.explodeOffset = new THREE.Vector3(...explodeOffset);
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.userData.partLabel = partLabel;
    }
  });
  return obj;
}

function createBeveledRectShape(w: number, h: number, r = 0.02) {
  const hw = w / 2;
  const hh = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function buildTulasikota(mats: ShowroomMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'tulasikota';

  // 1. Stepped Bottom Plinth (ExtrudeGeometry with chamfered bevels)
  const plinthGroup = new THREE.Group();
  const baseGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.36, 1.36, 0.04), {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  baseGeo.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, mats.concreteAccent);
  baseMesh.position.y = 0.025;
  plinthGroup.add(baseMesh);

  const stepGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.12, 1.12, 0.035), {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  stepGeo.rotateX(-Math.PI / 2);
  const stepMesh = new THREE.Mesh(stepGeo, mats.concreteTrim);
  stepMesh.position.y = 0.19;
  plinthGroup.add(stepMesh);
  root.add(registerPart(plinthGroup, 'Stepped Plinth Base · M30', [0, -0.05, 0]));

  // 2. Sculpted Pedestal Waist Collar (LatheGeometry with lotus flare)
  const waistPoints = [
    new THREE.Vector2(0.56, 0.0),
    new THREE.Vector2(0.52, 0.05),
    new THREE.Vector2(0.42, 0.12),
    new THREE.Vector2(0.40, 0.19),
    new THREE.Vector2(0.48, 0.25),
    new THREE.Vector2(0.54, 0.28),
  ];
  const waistGeo = new THREE.LatheGeometry(waistPoints, 8);
  waistGeo.rotateY(Math.PI / 8);
  const waistMesh = new THREE.Mesh(waistGeo, mats.concreteTrim);
  waistMesh.position.y = 0.31;
  root.add(registerPart(waistMesh, 'Molded Lotus Waist Collar', [0, 0.08, 0]));

  // 3. Main Sanctuary Body with Corner Pilasters & 4 Terracotta Arch Reliefs
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.59;

  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.84), mats.concreteBody);
  coreMesh.position.y = 0.36;
  bodyGroup.add(coreMesh);

  // 4 corner pilasters
  const pilasterGeo = new THREE.BoxGeometry(0.11, 0.74, 0.11);
  const corners: Array<[number, number]> = [
    [-0.4, -0.4],
    [0.4, -0.4],
    [-0.4, 0.4],
    [0.4, 0.4],
  ];
  for (const [cx, cz] of corners) {
    const p = new THREE.Mesh(pilasterGeo, mats.concreteTrim);
    p.position.set(cx, 0.36, cz);
    bodyGroup.add(p);
  }

  // 4 carved recessed arch niches with terracotta relief inlay
  const archShape = new THREE.Shape();
  archShape.moveTo(-0.2, 0);
  archShape.lineTo(0.2, 0);
  archShape.lineTo(0.2, 0.32);
  archShape.absarc(0, 0.32, 0.2, 0, Math.PI, false);
  archShape.lineTo(-0.2, 0);
  const reliefGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });

  const nicheRotations = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  for (const rot of nicheRotations) {
    const nicheWrap = new THREE.Group();
    nicheWrap.rotation.y = rot;
    const panel = new THREE.Mesh(reliefGeo, mats.terracottaRelief);
    panel.position.set(0, 0.11, 0.415);
    nicheWrap.add(panel);

    const brassEmblem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055, 0),
      mats.brassAccent,
    );
    brassEmblem.scale.set(1, 1.3, 0.45);
    brassEmblem.position.set(0, 0.35, 0.46);
    nicheWrap.add(brassEmblem);
    bodyGroup.add(nicheWrap);
  }
  root.add(registerPart(bodyGroup, 'Carved Sanctum Walls & Arch Reliefs', [0, 0.28, 0]));

  // 4. Overhanging Crown Cornice & Hollow Soil Rim (ExtrudeGeometry with square hole)
  const crownGroup = new THREE.Group();
  crownGroup.position.y = 1.31;

  const corniceGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.16, 1.16, 0.04), {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  corniceGeo.rotateX(-Math.PI / 2);
  const corniceMesh = new THREE.Mesh(corniceGeo, mats.concreteTrim);
  corniceMesh.position.y = 0.022;
  crownGroup.add(corniceMesh);

  // Hollow parapet rim
  const rimOuter = createBeveledRectShape(1.06, 1.06, 0.035);
  const rimHole = new THREE.Path();
  rimHole.moveTo(-0.36, -0.36);
  rimHole.lineTo(0.36, -0.36);
  rimHole.lineTo(0.36, 0.36);
  rimHole.lineTo(-0.36, 0.36);
  rimHole.closePath();
  rimOuter.holes.push(rimHole);

  const rimGeo = new THREE.ExtrudeGeometry(rimOuter, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  rimGeo.rotateX(-Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, mats.concreteBody);
  rimMesh.position.y = 0.13;
  crownGroup.add(rimMesh);

  // 4 corner lotus finials
  const finialGeo = new THREE.ConeGeometry(0.055, 0.11, 6);
  for (const [fx, fz] of [
    [-0.46, -0.46],
    [0.46, -0.46],
    [-0.46, 0.46],
    [0.46, 0.46],
  ]) {
    const f = new THREE.Mesh(finialGeo, mats.concreteTrim);
    f.position.set(fx, 0.35, fz);
    crownGroup.add(f);
  }
  root.add(registerPart(crownGroup, 'Crown Cornice & Planting Basin', [0, 0.62, 0]));

  // 5. Soil Bed & Stylized Sacred Tulasi Plant
  const plantGroup = new THREE.Group();
  plantGroup.position.y = 1.49;

  const soilMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.36, 0.12, 16),
    mats.darkSoil,
  );
  soilMesh.position.y = 0.06;
  plantGroup.add(soilMesh);

  // 3 graceful curved stems using TubeGeometry + paired leaf clusters
  const stemDirs: Array<[number, number, number]> = [
    [0, 0.44, 0],
    [-0.14, 0.34, 0.1],
    [0.14, 0.36, -0.09],
  ];
  const leafGeo = new THREE.SphereGeometry(0.052, 8, 6);
  leafGeo.scale(1.35, 0.28, 0.85);

  stemDirs.forEach(([tx, ty, tz], idx) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.08, 0),
      new THREE.Vector3(tx * 0.45, ty * 0.55 + 0.08, tz * 0.45),
      new THREE.Vector3(tx, ty + 0.08, tz),
    ]);
    const stemMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 12, 0.012, 6, false),
      mats.foliage,
    );
    plantGroup.add(stemMesh);

    for (let k = 0; k < 5; k++) {
      const t = 0.45 + k * 0.13;
      const pt = curve.getPoint(Math.min(1, t));
      const angle = idx * 2.1 + k * 1.45;
      const leaf = new THREE.Mesh(leafGeo, mats.foliage);
      leaf.position.set(
        pt.x + Math.cos(angle) * 0.055,
        pt.y + 0.01,
        pt.z + Math.sin(angle) * 0.055,
      );
      leaf.rotation.set(0.25, -angle, 0.3);
      plantGroup.add(leaf);
    }
  });
  root.add(registerPart(plantGroup, 'Sacred Tulasi Basin & Foliage', [0, 1.02, 0]));

  // 6. Spun-Brass Diya Lamp seated on Front Ledge
  const diyaGroup = new THREE.Group();
  diyaGroup.position.set(0, 1.33, 0.51);
  const diyaProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.048, 0.0),
    new THREE.Vector2(0.042, 0.018),
    new THREE.Vector2(0.072, 0.052),
    new THREE.Vector2(0.062, 0.056),
    new THREE.Vector2(0.036, 0.025),
    new THREE.Vector2(0.0, 0.024),
  ];
  const diyaMesh = new THREE.Mesh(new THREE.LatheGeometry(diyaProfile, 20), mats.brassAccent);
  diyaGroup.add(diyaMesh);

  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 10), mats.flameEmissive);
  flame.position.set(0, 0.07, 0.03);
  diyaGroup.add(flame);
  root.add(registerPart(diyaGroup, 'Spun-Brass Diya Lamp Accent', [0, 0.72, 0.45]));

  return root;
}

function buildDarwaja(mats: ShowroomMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'darwaja';

  // Authentic L-rebated precast jamb profile (5" x 4" section scaled to meters)
  const makeJambProfile = (mirror: boolean) => {
    const s = mirror ? -1 : 1;
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.09);
    shape.lineTo(s * 0.14, -0.09);
    shape.lineTo(s * 0.14, 0.02);
    // Rabbet door-stop step
    shape.lineTo(s * 0.105, 0.02);
    shape.lineTo(s * 0.105, 0.09);
    shape.lineTo(0, 0.09);
    shape.closePath();
    return shape;
  };

  // 1. Left Rebated Jamb Post
  const leftJambGeo = new THREE.ExtrudeGeometry(makeJambProfile(false), {
    depth: 2.28,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  leftJambGeo.rotateX(-Math.PI / 2);
  const leftJamb = new THREE.Mesh(leftJambGeo, mats.concreteBody);
  leftJamb.position.set(-0.68, 0.012, 0);
  root.add(registerPart(leftJamb, 'Left Rebated Precast Jamb · 5"×4"', [-0.48, 0, 0]));

  // 2. Right Rebated Jamb Post
  const rightJambGeo = new THREE.ExtrudeGeometry(makeJambProfile(true), {
    depth: 2.28,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  rightJambGeo.rotateX(-Math.PI / 2);
  const rightJamb = new THREE.Mesh(rightJambGeo, mats.concreteBody);
  rightJamb.position.set(0.68, 0.012, 0);
  root.add(registerPart(rightJamb, 'Right Rebated Precast Jamb · 5"×4"', [0.48, 0, 0]));

  // 3. Top Lintel Header Beam with Overhang Horns
  const headerGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.68, 0.20, 0.015), {
    depth: 0.15,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  headerGeo.rotateX(-Math.PI / 2);
  const headerMesh = new THREE.Mesh(headerGeo, mats.concreteTrim);
  headerMesh.position.set(0, 2.30, 0);
  root.add(registerPart(headerMesh, 'Reinforced Top Lintel Header', [0, 0.52, 0]));

  // 4. Bottom Tie Threshold Sill
  const sillGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.38, 0.18, 0.01), {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  sillGeo.rotateX(-Math.PI / 2);
  const sillMesh = new THREE.Mesh(sillGeo, mats.concreteAccent);
  sillMesh.position.set(0, 0.008, 0);
  root.add(registerPart(sillMesh, 'Precast Bottom Tie Threshold', [0, -0.02, 0.34]));

  // 5. Concealed Internal TMT Steel Rebar Cage (revealed dramatically in Exploded View!)
  const rebarGroup = new THREE.Group();
  const vertRodGeo = new THREE.CylinderGeometry(0.012, 0.012, 2.26, 10);
  const horizRodGeo = new THREE.CylinderGeometry(0.011, 0.011, 1.54, 10);
  horizRodGeo.rotateZ(Math.PI / 2);

  for (const x of [-0.63, -0.58, 0.58, 0.63]) {
    const rod = new THREE.Mesh(vertRodGeo, mats.steelRebar);
    rod.position.set(x, 1.18, x < 0 ? -0.025 : 0.025);
    rebarGroup.add(rod);
  }
  for (const z of [-0.035, 0.035]) {
    const topBar = new THREE.Mesh(horizRodGeo, mats.steelRebar);
    topBar.position.set(0, 2.37, z);
    rebarGroup.add(topBar);
  }

  // Stirrup tie loops along jambs
  const stirrupGeo = new THREE.TorusGeometry(0.042, 0.0055, 6, 4);
  stirrupGeo.rotateX(Math.PI / 2);
  stirrupGeo.rotateY(Math.PI / 4);
  for (let y = 0.25; y <= 2.15; y += 0.38) {
    const sL = new THREE.Mesh(stirrupGeo, mats.steelRebar);
    sL.position.set(-0.605, y, 0);
    rebarGroup.add(sL);
    const sR = new THREE.Mesh(stirrupGeo, mats.steelRebar);
    sR.position.set(0.605, y, 0);
    rebarGroup.add(sR);
  }
  root.add(registerPart(rebarGroup, 'Internal Fe500D TMT Steel Rebar Cage', [0, 0.06, 0.68]));

  // 6. Embedded Holdfast Anchor Lugs & Brass Hinge Plates
  const hardwareGroup = new THREE.Group();
  const holdfastGeo = new THREE.BoxGeometry(0.18, 0.035, 0.016);
  const hingeGeo = new THREE.BoxGeometry(0.016, 0.14, 0.065);
  for (const y of [0.42, 1.22, 2.02]) {
    // Outer wall holdfast anchors
    const hl = new THREE.Mesh(holdfastGeo, mats.steelRebar);
    hl.position.set(-0.76, y, 0);
    hardwareGroup.add(hl);
    const hr = new THREE.Mesh(holdfastGeo, mats.steelRebar);
    hr.position.set(0.76, y, 0);
    hardwareGroup.add(hr);

    // Inner brass hinge plates on left jamb
    const hinge = new THREE.Mesh(hingeGeo, mats.brassAccent);
    hinge.position.set(-0.535, y, 0.045);
    hardwareGroup.add(hinge);
  }
  root.add(registerPart(hardwareGroup, 'Holdfast Anchors & Brass Hinge Plates', [0, 0, -0.45]));

  return root;
}

function buildKetikilu(mats: ShowroomMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ketikilu';

  // 1. Sloped Weatherproof Precast Bottom Sill
  const sillGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.78, 0.26, 0.018), {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  sillGeo.rotateX(-Math.PI / 2);
  const sill = new THREE.Mesh(sillGeo, mats.concreteAccent);
  sill.position.set(0, 0.014, 0.02);
  root.add(registerPart(sill, 'Weatherproof Sloped Window Sill', [0, -0.04, 0.28]));

  // 2. Outer Precast Window Frame (ExtrudeGeometry with 2 window bay openings!)
  const frameShape = createBeveledRectShape(1.62, 1.56, 0.025);
  const leftBay = new THREE.Path();
  leftBay.moveTo(-0.66, -0.62);
  leftBay.lineTo(-0.07, -0.62);
  leftBay.lineTo(-0.07, 0.62);
  leftBay.lineTo(-0.66, 0.62);
  leftBay.closePath();

  const rightBay = new THREE.Path();
  rightBay.moveTo(0.07, -0.62);
  rightBay.lineTo(0.66, -0.62);
  rightBay.lineTo(0.66, 0.62);
  rightBay.lineTo(0.07, 0.62);
  rightBay.closePath();

  frameShape.holes.push(leftBay, rightBay);

  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  const frameMesh = new THREE.Mesh(frameGeo, mats.concreteBody);
  frameMesh.position.set(0, 0.92, -0.08);
  root.add(registerPart(frameMesh, 'Twin-Bay Kodada Precast Frame · M35', [0, 0.08, 0]));

  // 3. Top Projected Sunshade / Drip Hood Cornice
  const hoodGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.86, 0.34, 0.02), {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  hoodGeo.rotateX(-Math.PI / 2);
  const hood = new THREE.Mesh(hoodGeo, mats.concreteTrim);
  hood.position.set(0, 1.72, 0.05);
  root.add(registerPart(hood, 'Projected Rain Drip Canopy', [0, 0.48, 0.18]));

  // 4. Vertical Steel Security Grill Bars + Horizontal Tie Flats
  const grillGroup = new THREE.Group();
  grillGroup.position.y = 0.92;
  const vRodGeo = new THREE.CylinderGeometry(0.011, 0.011, 1.28, 10);
  const hFlatGeo = new THREE.BoxGeometry(1.38, 0.028, 0.012);

  for (const x of [-0.52, -0.37, -0.22, 0.22, 0.37, 0.52]) {
    const rod = new THREE.Mesh(vRodGeo, mats.steelRebar);
    rod.position.set(x, 0, 0);
    grillGroup.add(rod);
  }
  for (const y of [-0.34, 0, 0.34]) {
    const flat = new THREE.Mesh(hFlatGeo, mats.steelRebar);
    flat.position.set(0, y, 0.014);
    grillGroup.add(flat);
  }
  // Decorative brass centerpiece rosettes on the center tie flat
  for (const x of [-0.37, 0.37]) {
    const rosette = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.018, 8),
      mats.brassAccent,
    );
    rosette.rotation.x = Math.PI / 2;
    rosette.position.set(x, 0, 0.022);
    grillGroup.add(rosette);
  }
  root.add(registerPart(grillGroup, '10mm Steel Security Grill Assembly', [0, 0.06, 0.62]));

  // 5. Concealed Perimeter Reinforcement Ring (slides back on Exploded View)
  const ringGroup = new THREE.Group();
  ringGroup.position.set(0, 0.92, -0.02);
  const topRebar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, 1.54, 8).rotateZ(Math.PI / 2),
    mats.steelRebar,
  );
  topRebar.position.y = 0.7;
  const botRebar = topRebar.clone();
  botRebar.position.y = -0.7;
  const sideGeo = new THREE.CylinderGeometry(0.009, 0.009, 1.44, 8);
  const leftRebar = new THREE.Mesh(sideGeo, mats.steelRebar);
  leftRebar.position.x = -0.74;
  const rightRebar = new THREE.Mesh(sideGeo, mats.steelRebar);
  rightRebar.position.x = 0.74;
  ringGroup.add(topRebar, botRebar, leftRebar, rightRebar);
  root.add(registerPart(ringGroup, 'Internal Perimeter TMT Reinforcement', [0, 0.06, -0.55]));

  return root;
}

function buildVentilator(mats: ShowroomMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ventilator';

  // 1. Grounded Mounting Plinth Cradle so vertical ventilator stands cleanly at y=0
  const cradleGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.42, 0.42, 0.025), {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  cradleGeo.rotateX(-Math.PI / 2);
  const cradle = new THREE.Mesh(cradleGeo, mats.concreteAccent);
  cradle.position.y = 0.015;
  root.add(registerPart(cradle, 'Precast Wall Sill Mounting Base', [0, -0.04, 0]));

  // 2. Square Outer Mounting Flange with Circular Bore (ExtrudeGeometry + circular Path hole)
  const flangeShape = createBeveledRectShape(1.26, 1.26, 0.06);
  const boreHole = new THREE.Path();
  boreHole.absarc(0, 0, 0.44, 0, Math.PI * 2, true);
  flangeShape.holes.push(boreHole);

  const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  const flange = new THREE.Mesh(flangeGeo, mats.concreteBody);
  flange.position.set(0, 0.80, -0.08);
  root.add(registerPart(flange, '18"×18" Chamfered Wall Flange', [0, 0.1, 0]));

  // 3. Lathe-Turned Cylindrical Exhaust Fan Collar
  const ductProfile = [
    new THREE.Vector2(0.43, 0.0),
    new THREE.Vector2(0.51, 0.0),
    new THREE.Vector2(0.51, 0.28),
    new THREE.Vector2(0.47, 0.34),
    new THREE.Vector2(0.42, 0.34),
    new THREE.Vector2(0.42, 0.02),
  ];
  const ductGeo = new THREE.LatheGeometry(ductProfile, 32);
  ductGeo.rotateX(Math.PI / 2);
  const duct = new THREE.Mesh(ductGeo, mats.concreteTrim);
  duct.position.set(0, 0.80, -0.15);
  root.add(registerPart(duct, '12" Bore Exhaust Fan Collar', [0, 0.1, 0.44]));

  // 4. Angled Precast Airflow Louver Blades
  const louversGroup = new THREE.Group();
  louversGroup.position.set(0, 0.80, -0.06);
  const ys = [-0.30, -0.18, -0.06, 0.06, 0.18, 0.30];
  for (const y of ys) {
    const chord = 2 * Math.sqrt(Math.max(0.02, 0.41 * 0.41 - y * y));
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(chord, 0.022, 0.13),
      mats.concreteAccent,
    );
    blade.position.y = y;
    blade.rotation.x = 0.48;
    louversGroup.add(blade);
  }
  root.add(registerPart(louversGroup, 'Angled Rain-Shield Airflow Louvers', [0, 0.1, -0.52]));

  // 5. Brushed Brass Trim Bezel & Internal Steel Ring
  const trimGroup = new THREE.Group();
  trimGroup.position.set(0, 0.80, 0.19);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.445, 0.018, 12, 36), mats.brassAccent);
  trimGroup.add(bezel);
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), mats.steelRebar);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(Math.cos(ang) * 0.54, Math.sin(ang) * 0.54, -0.08);
    trimGroup.add(bolt);
  }
  root.add(registerPart(trimGroup, 'Fan Mount Ring & Anchor Bolts', [0, 0.1, 0.78]));

  return root;
}

function buildWellRings(mats: ShowroomMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'well_ring';

  // Spigot-and-socket interlocking precast concrete ring profile (LatheGeometry)
  const ringProfile = [
    new THREE.Vector2(0.76, 0.0),
    new THREE.Vector2(0.95, 0.0),
    new THREE.Vector2(0.98, 0.03),
    new THREE.Vector2(0.98, 0.45),
    new THREE.Vector2(0.95, 0.48),
    // Spigot lip on top for interlocking next ring
    new THREE.Vector2(0.89, 0.48),
    new THREE.Vector2(0.89, 0.53),
    new THREE.Vector2(0.79, 0.53),
    new THREE.Vector2(0.76, 0.49),
    new THREE.Vector2(0.76, 0.0),
  ];
  const ringGeo = new THREE.LatheGeometry(ringProfile, 40);
  const mortarGeo = new THREE.TorusGeometry(0.87, 0.022, 8, 36);
  mortarGeo.rotateX(Math.PI / 2);

  // 1. Bottom Ring
  const ring1 = new THREE.Mesh(ringGeo, mats.concreteBody);
  ring1.position.y = 0;
  root.add(registerPart(ring1, 'Base RCC Well Ring · 36" Ø', [0, 0, 0]));

  // 2. Middle Ring + Mortar Joint Ring
  const ring2Group = new THREE.Group();
  ring2Group.position.y = 0.49;
  ring2Group.add(new THREE.Mesh(ringGeo, mats.concreteBody));
  const m1 = new THREE.Mesh(mortarGeo, mats.mortarJoint);
  m1.position.y = 0.01;
  ring2Group.add(m1);
  root.add(registerPart(ring2Group, 'Middle Interlocking Spigot Ring', [0, 0.34, 0]));

  // 3. Top Ring + Mortar Joint
  const ring3Group = new THREE.Group();
  ring3Group.position.y = 0.98;
  ring3Group.add(new THREE.Mesh(ringGeo, mats.concreteTrim));
  const m2 = new THREE.Mesh(mortarGeo, mats.mortarJoint);
  m2.position.y = 0.01;
  ring3Group.add(m2);
  root.add(registerPart(ring3Group, 'Upper Crown RCC Ring · M35', [0, 0.72, 0]));

  // 4. Internal Circular Steel Rebar Cage (glides up dramatically in Exploded View)
  const cageGroup = new THREE.Group();
  cageGroup.position.y = 1.02;
  for (const hy of [0.08, 0.24, 0.40]) {
    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.87, 0.011, 8, 36).rotateX(Math.PI / 2),
      mats.steelRebar,
    );
    hoop.position.y = hy;
    cageGroup.add(hoop);
  }
  const vBarGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.42, 8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const vb = new THREE.Mesh(vBarGeo, mats.steelRebar);
    vb.position.set(Math.cos(a) * 0.87, 0.24, Math.sin(a) * 0.87);
    cageGroup.add(vb);
  }
  root.add(registerPart(cageGroup, 'Internal Welded Steel Rebar Cage', [0, 1.24, 0]));

  // 5. 4 Bent Steel Lifting Eye-Hooks (TubeGeometry)
  const hooksGroup = new THREE.Group();
  hooksGroup.position.y = 1.49;
  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, -0.02, 0),
    new THREE.Vector3(-0.04, 0.06, 0),
    new THREE.Vector3(0, 0.095, 0),
    new THREE.Vector3(0.04, 0.06, 0),
    new THREE.Vector3(0.04, -0.02, 0),
  ]);
  const hookGeo = new THREE.TubeGeometry(hookCurve, 14, 0.011, 8, false);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const h = new THREE.Mesh(hookGeo, mats.steelRebar);
    h.position.set(Math.cos(a) * 0.84, 0, Math.sin(a) * 0.84);
    h.rotation.y = -a + Math.PI / 2;
    hooksGroup.add(h);
  }
  root.add(registerPart(hooksGroup, 'Forged Steel Crane Lifting Hooks', [0, 1.56, 0]));

  return root;
}

function buildCompoundAndBlocks(mats: ShowroomMaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'compound_blocks';

  // Slotted H-Pillar cross section
  const makeHPillarShape = () => {
    const s = new THREE.Shape();
    s.moveTo(-0.09, -0.09);
    s.lineTo(0.09, -0.09);
    s.lineTo(0.09, -0.032);
    s.lineTo(0.04, -0.032);
    s.lineTo(0.04, 0.032);
    s.lineTo(0.09, 0.032);
    s.lineTo(0.09, 0.09);
    s.lineTo(-0.09, 0.09);
    s.lineTo(-0.09, 0.032);
    s.lineTo(-0.04, 0.032);
    s.lineTo(-0.04, -0.032);
    s.lineTo(-0.09, -0.032);
    s.closePath();
    return s;
  };

  const pillarGeo = new THREE.ExtrudeGeometry(makeHPillarShape(), {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  pillarGeo.rotateX(-Math.PI / 2);

  // 1. Left & Right Slotted H-Pillars with Pyramidal Caps
  const leftPillar = new THREE.Group();
  leftPillar.position.set(-1.38, 0.008, -0.22);
  leftPillar.add(new THREE.Mesh(pillarGeo, mats.concreteAccent));
  const capGeo = new THREE.ConeGeometry(0.135, 0.11, 4);
  capGeo.rotateY(Math.PI / 4);
  const capL = new THREE.Mesh(capGeo, mats.concreteTrim);
  capL.position.y = 1.78;
  leftPillar.add(capL);
  root.add(registerPart(leftPillar, 'Slotted H-Section Boundary Pillar', [-0.45, 0, 0]));

  const rightPillar = new THREE.Group();
  rightPillar.position.set(0.32, 0.008, -0.22);
  rightPillar.add(new THREE.Mesh(pillarGeo, mats.concreteAccent));
  const capR = new THREE.Mesh(capGeo, mats.concreteTrim);
  capR.position.y = 1.78;
  rightPillar.add(capR);
  root.add(registerPart(rightPillar, 'Slotted H-Section Boundary Pillar', [0.25, 0, 0]));

  // 2. Three Stacked Precast Boundary Slabs slotted cleanly between the H-pillars
  const slabGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.62, 0.055, 0.006), {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  slabGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 3; i++) {
    const slab = new THREE.Mesh(slabGeo, i === 1 ? mats.concreteTrim : mats.concreteBody);
    slab.position.set(-0.53, 0.04 + i * 0.47, -0.22);
    root.add(
      registerPart(slab, `Precast Compound Wall Slab #${i + 1}`, [
        0,
        0.16 * (i + 1),
        0.18 * (i + 1),
      ]),
    );
  }

  // 3. Top Beveled Coping Rail
  const copingGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.64, 0.11, 0.012), {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  copingGeo.rotateX(-Math.PI / 2);
  const coping = new THREE.Mesh(copingGeo, mats.concreteTrim);
  coping.position.set(-0.53, 1.48, -0.22);
  root.add(registerPart(coping, 'Beveled Weather Coping Cap', [0, 0.85, 0.25]));

  // 4. Internal Steel Rebar inside H-pillars
  const rebarGroup = new THREE.Group();
  const rodGeo = new THREE.CylinderGeometry(0.01, 0.01, 1.66, 8);
  for (const px of [-1.38, 0.32]) {
    for (const rz of [-0.05, 0.05]) {
      const r = new THREE.Mesh(rodGeo, mats.steelRebar);
      r.position.set(px, 0.86, -0.22 + rz);
      rebarGroup.add(r);
    }
  }
  root.add(registerPart(rebarGroup, 'Pillar TMT Steel Reinforcement Rods', [0, 0.15, -0.62]));

  // 5. Timber Pallet + InstancedMesh Stack of 24 Hollow Etuka Blocks (8"x4")
  const etukaGroup = new THREE.Group();
  etukaGroup.position.set(1.26, 0, 0.24);

  // Slatted timber pallet base
  const runnerGeo = new THREE.BoxGeometry(0.96, 0.055, 0.08);
  for (const pz of [-0.34, 0, 0.34]) {
    const runner = new THREE.Mesh(runnerGeo, mats.timberPallet);
    runner.position.set(0, 0.028, pz);
    etukaGroup.add(runner);
  }
  const slatGeo = new THREE.BoxGeometry(0.16, 0.022, 0.86);
  for (let s = -2; s <= 2; s++) {
    const slat = new THREE.Mesh(slatGeo, mats.timberPallet);
    slat.position.set(s * 0.2, 0.066, 0);
    etukaGroup.add(slat);
  }

  // Hollow Etuka concrete block geometry (2 rectangular cavities!)
  const blockShape = createBeveledRectShape(0.36, 0.18, 0.008);
  const cav1 = new THREE.Path();
  cav1.moveTo(-0.135, -0.052);
  cav1.lineTo(-0.025, -0.052);
  cav1.lineTo(-0.025, 0.052);
  cav1.lineTo(-0.135, 0.052);
  cav1.closePath();

  const cav2 = new THREE.Path();
  cav2.moveTo(0.025, -0.052);
  cav2.lineTo(0.135, -0.052);
  cav2.lineTo(0.135, 0.052);
  cav2.lineTo(0.025, 0.052);
  cav2.closePath();
  blockShape.holes.push(cav1, cav2);

  const blockGeo = new THREE.ExtrudeGeometry(blockShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  blockGeo.rotateX(-Math.PI / 2);

  // 2 cols x 4 rows x 3 layers = 24 hollow Etuka blocks via InstancedMesh
  const count = 24;
  const instanced = new THREE.InstancedMesh(blockGeo, mats.etukaBlock, count);
  instanced.castShadow = true;
  instanced.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color(0xbcc0c5);
  const instColor = new THREE.Color();
  let idx = 0;
  for (let layer = 0; layer < 3; layer++) {
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 2; col++) {
        const stagger = layer % 2 === 1 ? 0.015 : 0;
        dummy.position.set(
          (col - 0.5) * 0.39 + stagger,
          0.082 + layer * 0.174,
          (row - 1.5) * 0.20,
        );
        dummy.rotation.y = (idx % 3 === 0 ? 1 : -1) * 0.008;
        dummy.updateMatrix();
        instanced.setMatrixAt(idx, dummy.matrix);

        // Subtle ±6% per-instance natural concrete curing shade variation
        const delta = ((idx * 37) % 13) / 13 - 0.5;
        instColor.copy(baseColor).offsetHSL(0, 0, delta * 0.08);
        instanced.setColorAt(idx, instColor);
        idx++;
      }
    }
  }
  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  instanced.computeBoundingSphere();
  etukaGroup.add(instanced);

  root.add(registerPart(etukaGroup, '24× Hollow Etuka Blocks (8"×4" Pallet)', [0.42, 0.12, 0.38]));

  return root;
}

export function buildPrecastModel(
  id: ShowroomModelId,
  mats: ShowroomMaterialLibrary,
): THREE.Group {
  switch (id) {
    case 'tulasikota':
      return buildTulasikota(mats);
    case 'darwaja':
      return buildDarwaja(mats);
    case 'ketikilu':
      return buildKetikilu(mats);
    case 'ventilator':
      return buildVentilator(mats);
    case 'well_ring':
      return buildWellRings(mats);
    case 'compound_blocks':
      return buildCompoundAndBlocks(mats);
  }
}

export function disposeModelGroup(group: THREE.Group) {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry && !disposedGeometries.has(obj.geometry)) {
      obj.geometry.dispose();
      disposedGeometries.add(obj.geometry);
    }
  });
}
