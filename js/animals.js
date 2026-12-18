// Animals V1.7.9.9 — Realistic sculpted 3D Cows & Sheep + Chickens + Animated Flying Birds, hunting, shearing, night sleep, co-op sync.
import * as THREE from 'three';
import { WATER, LIMIT } from './terrain.js';
import { clamp, lerp, mulberry32 } from './utils.js';
import { tr } from './i18n.js';

const HERD_COUNT = 16;
const CHICKEN_FLOCK_COUNT = 7;
const BIRD_FLOCK_COUNT = 6;
const ACTIVE_DIST = 155;
const RESPAWN_S = 240;
const WOOL_REGROW_S = 150;
const WANDER_R = 14;

const KINDS = {
  cow: { hp: 32, speed: 0.95, flee: 3.5, r: 0.80, bodyY: 0.98, drops: { raw_meat: 3, leather: 2 } },
  sheep: { hp: 20, speed: 0.82, flee: 3.1, r: 0.60, bodyY: 0.74, drops: { raw_meat: 2, wool: 1 } },
  chicken: { hp: 8, speed: 1.05, flee: 3.7, r: 0.32, bodyY: 0.34, drops: { raw_meat: 1 } },
};

const M = {};
function mat(c, r = 0.88, m = 0.04) {
  const k = `${c}_${r}_${m}`;
  return M[k] || (M[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
}

const GEO_CACHE = {};
function getGeo(key, factory) {
  return GEO_CACHE[key] || (GEO_CACHE[key] = factory());
}

function addPart(geoKey, geoFactory, color, x, y, z, parent, opts = {}) {
  const m = new THREE.Mesh(getGeo(geoKey, geoFactory), mat(color, opts.rough ?? 0.88, opts.metal ?? 0.04));
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  if (opts.sx || opts.sy || opts.sz) m.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ============================================================
// 1. REALISTIC SCULPTED 3D COW (Holstein / Brown / Russet)
// ============================================================
function buildCow(variant = 0) {
  const palettes = [
    { base: 0xf4f0e8, patch: 0x22201e, leg: 0x272422, muzzle: 0xe6b8ad, horn: 0xe9dec6 }, // Classic Black & White Holstein
    { base: 0x7c4f2c, patch: 0xf1e9dc, leg: 0x56351c, muzzle: 0xd9b09c, horn: 0xebe0c8 }, // Warm Brown & Cream Hereford
    { base: 0x5a3622, patch: 0x3b2316, leg: 0x361f13, muzzle: 0x785648, horn: 0xded3bb }, // Rich Russet Angus
  ];
  const P = palettes[Math.abs(variant | 0) % palettes.length];

  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);

  // Sculpted muscular barrel torso (ribcage + shoulders + rump + spine)
  addPart('cow_rib', () => new THREE.SphereGeometry(0.50, 12, 10), P.base, 0, 1.04, 0.06, body, { sx: 0.94, sy: 0.96, sz: 1.56 });
  addPart('cow_sh', () => new THREE.SphereGeometry(0.45, 10, 8), P.base, 0, 1.07, 0.50, body, { sx: 0.92, sy: 0.96, sz: 0.88 });
  addPart('cow_rump', () => new THREE.SphereGeometry(0.45, 10, 8), P.base, 0, 1.04, -0.52, body, { sx: 0.94, sy: 0.90, sz: 0.86 });
  addPart('cow_belly', () => new THREE.SphereGeometry(0.42, 10, 8), P.base, 0, 0.78, 0.02, body, { sx: 0.86, sy: 0.60, sz: 1.48 });

  // Natural asymmetric cow coat patches
  addPart('cow_p1', () => new THREE.SphereGeometry(0.36, 9, 8), P.patch, -0.26, 1.12, 0.24, body, { sx: 0.72, sy: 0.85, sz: 1.10 });
  addPart('cow_p2', () => new THREE.SphereGeometry(0.34, 9, 8), P.patch, 0.27, 1.04, -0.28, body, { sx: 0.72, sy: 0.84, sz: 1.12 });
  addPart('cow_p3', () => new THREE.SphereGeometry(0.28, 8, 7), P.patch, -0.18, 1.18, -0.52, body, { sx: 0.88, sy: 0.65, sz: 0.85 });

  // Pink udder & teats beneath hind belly
  addPart('cow_udder', () => new THREE.SphereGeometry(0.18, 8, 7), 0xeba9a5, 0, 0.64, -0.34, body, { sx: 1.05, sy: 0.78, sz: 1.12, rough: 0.78 });
  for (const [tx, tz] of [[-0.07, -0.28], [0.07, -0.28], [-0.07, -0.40], [0.07, -0.40]]) {
    addPart('cow_teat', () => new THREE.CylinderGeometry(0.018, 0.015, 0.08, 6), 0xe09490, tx, 0.52, tz, body, { rough: 0.78 });
  }

  // Articulated neck + head pivot (smooth grazing bob & alert look!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.16, 0.74);
  body.add(headPivot);

  // Sloped muscular neck + hanging dewlap
  addPart('cow_neck', () => new THREE.CylinderGeometry(0.23, 0.32, 0.56, 10), P.patch, 0, 0.06, 0.16, headPivot, { rx: 0.92 });
  addPart('cow_dewlap', () => new THREE.BoxGeometry(0.12, 0.22, 0.36), P.base, 0, -0.16, 0.14, headPivot, { rx: 0.35 });

  // Sculpted skull, cheek & broad soft pink muzzle
  addPart('cow_skull', () => new THREE.BoxGeometry(0.40, 0.38, 0.44), P.patch, 0, 0.18, 0.42, headPivot, { rx: 0.26 });
  addPart('cow_brow', () => new THREE.SphereGeometry(0.21, 9, 8), P.base, 0, 0.27, 0.43, headPivot, { sx: 0.96, sy: 0.68, sz: 0.92 });
  addPart('cow_snout', () => new THREE.BoxGeometry(0.32, 0.26, 0.34), P.patch, 0, 0.07, 0.62, headPivot, { rx: 0.32 });
  addPart('cow_muzzle', () => new THREE.SphereGeometry(0.16, 9, 8), P.muzzle, 0, 0.01, 0.78, headPivot, { sx: 1.12, sy: 0.78, sz: 0.78, rough: 0.68 });
  // Twin dark nostrils
  addPart('cow_nos', () => new THREE.SphereGeometry(0.028, 6, 6), 0x3b2420, -0.065, 0.03, 0.89, headPivot, { rough: 0.45 });
  addPart('cow_nos', () => new THREE.SphereGeometry(0.028, 6, 6), 0x3b2420, 0.065, 0.03, 0.89, headPivot, { rough: 0.45 });

  // Expressive eyes (sclera + glossy dark pupil)
  for (const side of [-1, 1]) {
    addPart('cow_scl', () => new THREE.SphereGeometry(0.044, 7, 7), 0xf6f3ee, side * 0.19, 0.21, 0.54, headPivot, { rough: 0.25 });
    addPart('cow_eye', () => new THREE.SphereGeometry(0.030, 7, 7), 0x161210, side * 0.215, 0.21, 0.56, headPivot, { rough: 0.12 });
    // Angled soft ears with inner pink tint
    addPart('cow_ear', () => new THREE.SphereGeometry(0.09, 7, 6), P.patch, side * 0.29, 0.28, 0.34, headPivot, { sx: 1.35, sy: 0.45, sz: 0.62, rz: side * -0.22, ry: side * -0.28 });
    addPart('cow_earin', () => new THREE.SphereGeometry(0.055, 6, 5), 0xd8a39c, side * 0.29, 0.27, 0.37, headPivot, { sx: 1.2, sy: 0.35, sz: 0.42, rz: side * -0.22, ry: side * -0.28 });
    // Curved tapered ivory horns
    addPart('cow_h1', () => new THREE.CylinderGeometry(0.030, 0.048, 0.20, 7), P.horn, side * 0.20, 0.38, 0.36, headPivot, { rz: side * -0.82, rx: 0.18, rough: 0.62 });
    addPart('cow_h2', () => new THREE.ConeGeometry(0.030, 0.16, 7), P.horn, side * 0.30, 0.48, 0.40, headPivot, { rz: side * -0.18, rx: 0.36, rough: 0.58 });
  }

  // Animated swishing tail + dark hair tassel
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 1.10, -0.88);
  body.add(tailPivot);
  addPart('cow_tail', () => new THREE.CylinderGeometry(0.034, 0.022, 0.66, 6), P.base, 0, -0.32, -0.05, tailPivot, { rx: -0.14 });
  addPart('cow_tuft', () => new THREE.SphereGeometry(0.065, 7, 6), P.patch, 0, -0.66, -0.10, tailPivot, { sx: 0.85, sy: 1.45, sz: 0.85 });

  // Reusable blood splatter blotches revealed on injury/vehicle smash
  const bloodStains = [
    addPart('cow_b1', () => new THREE.SphereGeometry(0.32, 8, 7), 0x7a0808, 0, 1.04, 0.16, body, { sx: 1.58, sy: 0.55, sz: 0.72, rough: 0.38 }),
    addPart('cow_b2', () => new THREE.SphereGeometry(0.30, 8, 7), 0x5c0505, 0, 0.96, -0.34, body, { sx: 1.58, sy: 0.50, sz: 0.80, rough: 0.38 }),
  ];
  bloodStains.forEach(s => { s.visible = false; });

  // 4 jointed anatomical legs (thigh/shoulder + knee + cannon bone + dark split hoof)
  const legs = [];
  for (const [lx, lz, front] of [[-0.29, 0.54, true], [0.29, 0.54, true], [-0.29, -0.54, false], [0.29, -0.54, false]]) {
    const pv = new THREE.Group();
    pv.position.set(lx, 0.78, lz);
    const legCol = front ? P.base : P.leg;
    addPart('cow_upL', () => new THREE.CylinderGeometry(0.115, 0.082, 0.38, 8), legCol, 0, -0.16, 0, pv);
    addPart('cow_knee', () => new THREE.SphereGeometry(0.076, 7, 6), legCol, 0, -0.36, 0.01, pv);
    addPart('cow_loL', () => new THREE.CylinderGeometry(0.066, 0.056, 0.34, 7), P.leg, 0, -0.54, 0, pv);
    addPart('cow_hoof', () => new THREE.CylinderGeometry(0.064, 0.078, 0.11, 7), 0x1b1918, 0, -0.73, 0.015, pv, { rough: 0.55 });
    g.add(pv);
    legs.push(pv);
  }

  return { root: g, body, headPivot, tailPivot, legs, wool: null, wings: null, bloodStains };
}

// ============================================================
// 2. REALISTIC SCULPTED 3D SHEEP (Fluffy Layered Fleece + Ram Horns)
// ============================================================
function buildSheep(variant = 0) {
  const isRam = (variant % 3) === 0;
  const woolCol = (variant % 4) === 3 ? 0xe7dfd1 : 0xf6f3ea;
  const faceCol = (variant % 3) === 2 ? 0x4b423c : 0x2c2927;

  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);

  // Shorn inner body (clean slender torso revealed after shearing)
  addPart('sh_in', () => new THREE.SphereGeometry(0.36, 10, 8), 0xd5cab8, 0, 0.74, 0, body, { sx: 0.92, sy: 0.86, sz: 1.46 });

  // Lush layered fluffy wool fleece group (hides when shorn!)
  const wool = new THREE.Group();
  addPart('sh_w0', () => new THREE.IcosahedronGeometry(0.47, 1), woolCol, 0, 0.80, 0.0, wool, { sx: 0.98, sy: 0.92, sz: 1.38, rough: 0.96 });
  addPart('sh_w1', () => new THREE.IcosahedronGeometry(0.36, 1), woolCol, 0, 0.88, 0.36, wool, { sx: 1.02, sy: 0.96, sz: 0.92, rough: 0.96 });
  addPart('sh_w2', () => new THREE.IcosahedronGeometry(0.36, 1), woolCol, 0, 0.84, -0.38, wool, { sx: 1.04, sy: 0.92, sz: 0.90, rough: 0.96 });
  addPart('sh_w3', () => new THREE.IcosahedronGeometry(0.28, 1), woolCol, -0.24, 0.78, 0.04, wool, { sx: 0.82, sy: 0.92, sz: 1.24, rough: 0.96 });
  addPart('sh_w4', () => new THREE.IcosahedronGeometry(0.28, 1), woolCol, 0.24, 0.78, 0.04, wool, { sx: 0.82, sy: 0.92, sz: 1.24, rough: 0.96 });
  addPart('sh_w5', () => new THREE.IcosahedronGeometry(0.24, 1), woolCol, 0, 1.06, 0.04, wool, { sx: 1.05, sy: 0.65, sz: 1.25, rough: 0.96 });
  body.add(wool);

  // Articulated sheep head & neck pivot (grazing bob!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.88, 0.56);
  body.add(headPivot);

  addPart('sh_neck', () => new THREE.CylinderGeometry(0.16, 0.22, 0.34, 8), woolCol, 0, 0.02, 0.08, headPivot, { rx: 0.85, rough: 0.95 });
  addPart('sh_skull', () => new THREE.SphereGeometry(0.18, 9, 8), faceCol, 0, 0.14, 0.24, headPivot, { sx: 0.94, sy: 0.92, sz: 1.12 });
  addPart('sh_snout', () => new THREE.SphereGeometry(0.13, 8, 7), faceCol, 0, 0.06, 0.40, headPivot, { sx: 0.88, sy: 0.76, sz: 1.18 });
  addPart('sh_nose', () => new THREE.SphereGeometry(0.048, 6, 6), 0x1b1716, 0, 0.05, 0.54, headPivot, { sx: 1.2, sy: 0.75, sz: 0.65, rough: 0.45 });
  // Fluffy wool tuft on forehead
  addPart('sh_tuft', () => new THREE.IcosahedronGeometry(0.13, 1), woolCol, 0, 0.26, 0.20, headPivot, { sx: 1.1, sy: 0.72, sz: 1.0, rough: 0.96 });

  for (const side of [-1, 1]) {
    addPart('sh_scl', () => new THREE.SphereGeometry(0.032, 6, 6), 0xd8c37c, side * 0.13, 0.17, 0.31, headPivot, { rough: 0.22 });
    addPart('sh_eye', () => new THREE.BoxGeometry(0.018, 0.016, 0.034), 0x12100e, side * 0.155, 0.17, 0.32, headPivot, { rough: 0.12 });
    // Soft drooping side ears
    addPart('sh_ear', () => new THREE.SphereGeometry(0.065, 7, 6), faceCol, side * 0.20, 0.18, 0.18, headPivot, { sx: 1.4, sy: 0.45, sz: 0.55, rz: side * 0.42, ry: side * -0.25 });
    if (isRam) {
      // Curled textured ram horns
      addPart('sh_rh1', () => new THREE.CylinderGeometry(0.032, 0.042, 0.18, 7), 0xc5b28c, side * 0.15, 0.27, 0.18, headPivot, { rz: side * -0.95, rx: -0.35, rough: 0.72 });
      addPart('sh_rh2', () => new THREE.CylinderGeometry(0.024, 0.032, 0.16, 7), 0xb39f79, side * 0.24, 0.24, 0.10, headPivot, { rx: 0.85, rz: side * -0.25, rough: 0.72 });
      addPart('sh_rh3', () => new THREE.ConeGeometry(0.024, 0.13, 6), 0xa6916a, side * 0.25, 0.14, 0.16, headPivot, { rx: 1.55, rough: 0.72 });
    }
  }

  // Fluffy bobtail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.82, -0.64);
  body.add(tailPivot);
  addPart('sh_tail', () => new THREE.SphereGeometry(0.11, 7, 6), woolCol, 0, -0.06, -0.04, tailPivot, { sx: 0.85, sy: 1.35, sz: 0.80, rough: 0.96 });

  const bloodStains = [
    addPart('sh_b1', () => new THREE.SphereGeometry(0.28, 7, 6), 0x7a0808, 0, 0.82, 0.10, body, { sx: 1.65, sy: 0.55, sz: 0.68, rough: 0.38 }),
    addPart('sh_b2', () => new THREE.SphereGeometry(0.26, 7, 6), 0x5c0505, 0, 0.76, -0.28, body, { sx: 1.65, sy: 0.50, sz: 0.74, rough: 0.38 }),
  ];
  bloodStains.forEach(s => { s.visible = false; });

  const legs = [];
  for (const [lx, lz] of [[-0.22, 0.34], [0.22, 0.34], [-0.22, -0.34], [0.22, -0.34]]) {
    const pv = new THREE.Group();
    pv.position.set(lx, 0.54, lz);
    addPart('sh_upL', () => new THREE.CylinderGeometry(0.075, 0.056, 0.24, 7), woolCol, 0, -0.10, 0, pv, { rough: 0.95 });
    addPart('sh_loL', () => new THREE.CylinderGeometry(0.046, 0.040, 0.28, 7), faceCol, 0, -0.33, 0, pv);
    addPart('sh_hoof', () => new THREE.CylinderGeometry(0.044, 0.052, 0.07, 6), 0x1a1817, 0, -0.50, 0.01, pv, { rough: 0.55 });
    g.add(pv);
    legs.push(pv);
  }

  return { root: g, body, headPivot, tailPivot, legs, wool, wings: null, bloodStains };
}

// ============================================================
// 3. NEW REALISTIC 3D CHICKEN (White Hen / Red Hen / Rooster)
// ============================================================
function buildChicken(variant = 0) {
  const palettes = [
    { body: 0xf7f3ea, wing: 0xe6dfd0, tail: 0xddd4c3, comb: 0xd92626, beak: 0xe8a832 }, // White Leghorn
    { body: 0x9e4b28, wing: 0x7b3519, tail: 0x3b2416, comb: 0xdc2626, beak: 0xdf9e2d }, // Rhode Island Red
    { body: 0xc98b42, wing: 0x8d5222, tail: 0x26352f, comb: 0xe11d2e, beak: 0xeab038 }, // Golden Speckled Rooster
  ];
  const P = palettes[Math.abs(variant | 0) % palettes.length];
  const isRooster = (variant % 3) === 2;

  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);

  // Plump rounded chicken torso & breast
  addPart('ch_body', () => new THREE.SphereGeometry(0.19, 10, 8), P.body, 0, 0.34, 0.0, body, { sx: 0.92, sy: 0.88, sz: 1.24 });
  addPart('ch_breast', () => new THREE.SphereGeometry(0.14, 8, 7), P.body, 0, 0.33, 0.14, body, { sx: 0.92, sy: 0.96, sz: 0.90 });

  // Layered fanned tail feathers
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.40, -0.20);
  body.add(tailPivot);
  addPart('ch_t1', () => new THREE.BoxGeometry(0.06, 0.22, 0.14), P.tail, 0, 0.09, -0.05, tailPivot, { rx: -0.58 });
  addPart('ch_t2', () => new THREE.BoxGeometry(0.05, 0.18, 0.12), P.wing, -0.04, 0.07, -0.04, tailPivot, { rx: -0.45, rz: 0.22 });
  addPart('ch_t3', () => new THREE.BoxGeometry(0.05, 0.18, 0.12), P.wing, 0.04, 0.07, -0.04, tailPivot, { rx: -0.45, rz: -0.22 });
  if (isRooster) {
    addPart('ch_t4', () => new THREE.BoxGeometry(0.04, 0.26, 0.12), 0x1e3830, 0, 0.15, -0.09, tailPivot, { rx: -0.85, rough: 0.65 });
  }

  // Articulated flapping wings
  const wingL = new THREE.Group();
  wingL.position.set(-0.16, 0.38, 0.01);
  addPart('ch_w', () => new THREE.SphereGeometry(0.11, 8, 6), P.wing, -0.03, -0.04, -0.02, wingL, { sx: 0.38, sy: 0.82, sz: 1.55 });
  body.add(wingL);

  const wingR = new THREE.Group();
  wingR.position.set(0.16, 0.38, 0.01);
  addPart('ch_w', () => new THREE.SphereGeometry(0.11, 8, 6), P.wing, 0.03, -0.04, -0.02, wingR, { sx: 0.38, sy: 0.82, sz: 1.55 });
  body.add(wingR);

  // Bobbing head + neck + scalloped red comb + wattle + yellow beak + glossy eyes
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.42, 0.16);
  body.add(headPivot);
  addPart('ch_neck', () => new THREE.CylinderGeometry(0.068, 0.095, 0.16, 8), P.body, 0, 0.06, 0.03, headPivot, { rx: 0.24 });
  addPart('ch_head', () => new THREE.SphereGeometry(0.088, 8, 7), P.body, 0, 0.16, 0.06, headPivot, { sx: 0.90, sy: 0.96, sz: 1.05 });
  // Red comb on crown
  const combH = isRooster ? 0.078 : 0.052;
  addPart('ch_comb', () => new THREE.BoxGeometry(0.024, 0.06, 0.11), P.comb, 0, 0.24 + (combH - 0.052) * 0.5, 0.06, headPivot, { sy: combH / 0.06, rough: 0.65 });
  // Chin wattle
  addPart('ch_wat', () => new THREE.SphereGeometry(0.026, 6, 5), P.comb, 0, 0.10, 0.13, headPivot, { sx: 0.95, sy: 1.35, sz: 0.72, rough: 0.65 });
  // Pointed yellow beak
  addPart('ch_beak', () => new THREE.ConeGeometry(0.030, 0.095, 6), P.beak, 0, 0.15, 0.175, headPivot, { rx: Math.PI / 2 + 0.10, rough: 0.52 });
  // Eyes
  addPart('ch_eye', () => new THREE.SphereGeometry(0.015, 6, 5), 0x111111, -0.072, 0.18, 0.105, headPivot, { rough: 0.15 });
  addPart('ch_eye', () => new THREE.SphereGeometry(0.015, 6, 5), 0x111111, 0.072, 0.18, 0.105, headPivot, { rough: 0.15 });

  const bloodStains = [
    addPart('ch_b1', () => new THREE.SphereGeometry(0.14, 6, 5), 0x7a0808, 0, 0.34, 0.02, body, { sx: 1.4, sy: 0.65, sz: 1.0, rough: 0.38 }),
  ];
  bloodStains.forEach(s => { s.visible = false; });

  // Skinny yellow chicken legs with splayed feet
  const legs = [];
  for (const lx of [-0.075, 0.075]) {
    const pv = new THREE.Group();
    pv.position.set(lx, 0.20, 0.0);
    addPart('ch_leg', () => new THREE.CylinderGeometry(0.016, 0.013, 0.18, 5), P.beak, 0, -0.09, 0, pv, { rough: 0.65 });
    addPart('ch_foot', () => new THREE.BoxGeometry(0.06, 0.016, 0.09), P.beak, 0, -0.185, 0.025, pv, { rough: 0.65 });
    g.add(pv);
    legs.push(pv);
  }

  return { root: g, body, headPivot, tailPivot, legs, wool: null, wings: [wingL, wingR], bloodStains };
}

// ============================================================
// 4. NEW REALISTIC 3D FLYING SKY BIRD (Hawk / Gull / Songbird)
// ============================================================
function buildBird(variant = 0) {
  const styles = [
    { body: 0x3b332d, wing: 0x26201c, belly: 0x7a6a58, beak: 0xd99b26, scale: 1.25 }, // Soaring Mountain Hawk
    { body: 0xf4f4f6, wing: 0xbec7d4, belly: 0xffffff, beak: 0xe6a122, scale: 1.05 }, // Coastal White Gull
    { body: 0x22262f, wing: 0x151820, belly: 0x2e3440, beak: 0x4b5563, scale: 0.95 }, // Forest Raven / Crow
    { body: 0x4d6b8a, wing: 0x30475e, belly: 0xe5d6be, beak: 0xd99028, scale: 0.78 }, // Blue-Grey Songbird
  ];
  const S = styles[Math.abs(variant | 0) % styles.length];

  const root = new THREE.Group();
  root.scale.setScalar(S.scale);

  // Aerodynamic tapered fuselage & chest
  addPart('bd_body', () => new THREE.SphereGeometry(0.11, 8, 7), S.body, 0, 0, 0, root, { sx: 0.88, sy: 0.76, sz: 2.15 });
  addPart('bd_belly', () => new THREE.SphereGeometry(0.088, 7, 6), S.belly, 0, -0.035, 0.02, root, { sx: 0.85, sy: 0.65, sz: 1.85 });
  // Head + sharp beak
  addPart('bd_head', () => new THREE.SphereGeometry(0.072, 7, 6), S.body, 0, 0.035, 0.24, root, { sx: 0.92, sy: 0.92, sz: 1.08 });
  addPart('bd_beak', () => new THREE.ConeGeometry(0.024, 0.10, 5), S.beak, 0, 0.02, 0.34, root, { rx: Math.PI / 2, rough: 0.5 });
  // Fanned tail feathers
  addPart('bd_tail', () => new THREE.BoxGeometry(0.22, 0.022, 0.24), S.wing, 0, 0.01, -0.28, root, { rx: 0.08 });

  // Articulated swept wings (inner wing + outer wingtip per side)
  const wingL = new THREE.Group();
  wingL.position.set(-0.08, 0.03, 0.04);
  addPart('bd_wi', () => new THREE.BoxGeometry(0.42, 0.026, 0.20), S.body, -0.21, 0, -0.02, wingL, { ry: -0.10 });
  addPart('bd_wo', () => new THREE.BoxGeometry(0.32, 0.020, 0.14), S.wing, -0.54, 0.01, -0.07, wingL, { ry: -0.24 });
  root.add(wingL);

  const wingR = new THREE.Group();
  wingR.position.set(0.08, 0.03, 0.04);
  addPart('bd_wi', () => new THREE.BoxGeometry(0.42, 0.026, 0.20), S.body, 0.21, 0, -0.02, wingR, { ry: 0.10 });
  addPart('bd_wo', () => new THREE.BoxGeometry(0.32, 0.020, 0.14), S.wing, 0.54, 0.01, -0.07, wingR, { ry: 0.24 });
  root.add(wingR);

  return { root, wings: [wingL, wingR], scale: S.scale };
}

export class Animals {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.birds = [];
    this._netAcc = 0;
  }

  build(seed) {
    const G = this.G;
    const T = G.terrain;
    const rng = mulberry32((seed | 0) ^ 0x51ed27);
    let id = 0;
    let made = 0;
    // 1. Spawn Cows & Sheep herds
    for (let attempt = 0; attempt < 420 && made < HERD_COUNT; attempt++) {
      const hx = (rng() * 2 - 1) * (LIMIT - 40);
      const hz = (rng() * 2 - 1) * (LIMIT - 40);
      const h = T.getHeight(hx, hz);
      if (h < WATER + 1.6) continue;
      if (Math.hypot(hx, hz) < 28) continue;
      const s1 = Math.abs(T.getHeight(hx + 3, hz) - h) + Math.abs(T.getHeight(hx, hz + 3) - h);
      if (s1 > 2.2) continue;
      let blocked = false;
      for (const s of T.sites || []) {
        if (Math.hypot(hx - s.x, hz - s.z) < s.r + 12) { blocked = true; break; }
      }
      if (blocked) continue;
      const kind = rng() < 0.5 ? 'cow' : 'sheep';
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const ax = hx + (rng() - 0.5) * 7, az = hz + (rng() - 0.5) * 7;
        if (T.getHeight(ax, az) < WATER + 1.0) continue;
        this._spawn(id++, kind, ax, az, rng() * Math.PI * 2, Math.floor(rng() * 6));
      }
      made++;
    }

    // 2. Spawn Chicken flocks on grassy plains & near clearings (including 1 cozy flock close to spawn!)
    let cMade = 0;
    for (let attempt = 0; attempt < 260 && cMade < CHICKEN_FLOCK_COUNT; attempt++) {
      const nearStart = cMade === 0;
      const rSpan = nearStart ? 46 : (LIMIT - 45);
      const hx = nearStart ? (18 + (rng() - 0.5) * 28) : (rng() * 2 - 1) * rSpan;
      const hz = nearStart ? (16 + (rng() - 0.5) * 28) : (rng() * 2 - 1) * rSpan;
      const h = T.getHeight(hx, hz);
      if (h < WATER + 1.2) continue;
      if (!nearStart && Math.hypot(hx, hz) < 22) continue;
      const s1 = Math.abs(T.getHeight(hx + 2.5, hz) - h) + Math.abs(T.getHeight(hx, hz + 2.5) - h);
      if (s1 > 2.0) continue;
      const n = 3 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const ax = hx + (rng() - 0.5) * 4.5, az = hz + (rng() - 0.5) * 4.5;
        if (T.getHeight(ax, az) < WATER + 0.8) continue;
        this._spawn(id++, 'chicken', ax, az, rng() * Math.PI * 2, i + cMade);
      }
      cMade++;
    }

    // 3. Spawn Animated Sky Bird Flocks soaring overhead across the world!
    this.birds = [];
    for (let fi = 0; fi < BIRD_FLOCK_COUNT; fi++) {
      const nearSpawn = fi < 2;
      const cx = nearSpawn ? ((fi === 0 ? 12 : -28) + (rng() - 0.5) * 24) : (rng() * 2 - 1) * (LIMIT - 65);
      const cz = nearSpawn ? ((fi === 0 ? -18 : 26) + (rng() - 0.5) * 24) : (rng() * 2 - 1) * (LIMIT - 65);
      const baseH = Math.max(WATER, T.getHeight(cx, cz));
      const radius = 22 + rng() * 34;
      const altitude = baseH + 16 + rng() * 20;
      const angularSpd = (0.14 + rng() * 0.14) * (rng() < 0.5 ? 1 : -1);
      const count = 4 + Math.floor(rng() * 3);
      const style = fi % 4;
      for (let bi = 0; bi < count; bi++) {
        const rig = buildBird(style);
        G.scene.add(rig.root);
        const phase = (bi / count) * Math.PI * 2 + rng() * 0.45;
        const b = {
          id: this.birds.length,
          isBird: true,
          cx, cz,
          radius: radius + (rng() - 0.5) * 7,
          alt: altitude + (rng() - 0.5) * 4.5,
          angle: phase,
          speed: angularSpd * (0.94 + rng() * 0.12),
          flapT: rng() * 12,
          glideT: rng() * 6,
          bobPhase: rng() * Math.PI * 2,
          pos: new THREE.Vector3(cx, altitude, cz),
          alive: true,
          respawnT: 0,
          rig,
        };
        this.birds.push(b);
      }
    }
  }

  _spawn(id, kind, x, z, yaw, variant = 0) {
    const K = KINDS[kind];
    const rig = kind === 'cow' ? buildCow(variant) : kind === 'sheep' ? buildSheep(variant) : buildChicken(variant);
    const y = this.G.terrain.getHeight(x, z);
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = yaw;
    this.G.scene.add(rig.root);
    const a = {
      id, kind, homeX: x, homeZ: z,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw, tx: x, tz: z, tyaw: yaw,
      hp: K.hp, maxHp: K.hp, alive: true, deadT: 0,
      state: 'idle', t: 1 + Math.random() * 4, wx: x, wz: z, fleeT: 0, fx: 0, fz: 0,
      shorn: 0, flashT: 0, anim: Math.random() * 10, grazePhase: Math.random() * 10, sleepK: 0,
      carHitCd: 0, ragSpinX: 0, ragSpinZ: 0, ragBounced: false, ragActive: false, bloodHits: 0,
      rig,
    };
    rig.root.visible = false;
    this.list.push(a);
    return a;
  }

  _isGuest() {
    const mp = this.G.mp;
    return !!(mp && mp.roomCode && !mp.isHost);
  }

  raycast(origin, dir, maxDist) {
    let best = null, bestD = maxDist;
    const c = new THREE.Vector3();
    for (const a of this.list) {
      if (!a.alive || !a.rig.root.visible) continue;
      const K = KINDS[a.kind];
      const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
      c.set(a.pos.x, a.pos.y + K.bodyY, a.pos.z);
      const tb = this._raySphere(origin, dir, c, K.r);
      if (tb < bestD) { bestD = tb; best = { animal: a, dist: tb, head: false }; }
      const headOffY = a.kind === 'chicken' ? 0.16 : 0.35;
      const headR = a.kind === 'chicken' ? 0.16 : 0.30;
      c.set(a.pos.x + fx * K.r * 1.08, a.pos.y + K.bodyY + headOffY, a.pos.z + fz * K.r * 1.08);
      const th = this._raySphere(origin, dir, c, headR);
      if (th < bestD) { bestD = th; best = { animal: a, dist: th, head: true }; }
    }
    // Sharpshooters can also hunt soaring sky birds!
    for (const b of this.birds) {
      if (!b.alive || !b.rig.root.visible) continue;
      const tb = this._raySphere(origin, dir, b.pos, 0.55 * (b.rig.scale || 1));
      if (tb < bestD) {
        bestD = tb;
        best = { animal: b, bird: b, dist: tb, head: true };
      }
    }
    if (best) best.point = origin.clone().addScaledVector(dir, best.dist);
    return best;
  }

  _raySphere(o, d, c, r) {
    const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
    const b = ox * d.x + oy * d.y + oz * d.z;
    const cc = ox * ox + oy * oy + oz * oz - r * r;
    const disc = b * b - cc;
    if (disc < 0) return Infinity;
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : Infinity;
  }

  hitSegment(a, b, dmg) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) return null;
    dir.divideScalar(len);
    const hit = this.raycast(a, dir, len);
    if (!hit) return null;
    if (hit.bird) {
      this._hitBird(hit.bird, hit.point);
      return hit;
    }
    this.damage(hit.animal, dmg, hit.head, dir.x, dir.z, hit.point);
    return hit;
  }

  _hitBird(b, point) {
    if (!b || !b.alive) return;
    b.alive = false;
    b.respawnT = 95;
    b.rig.root.visible = false;
    const G = this.G;
    if (G.particles) {
      G.particles.burst(point.x, point.y, point.z, 0xe8e2d8, 12, 3.6, 8, 0.85, 0.55);
      G.particles.burst(point.x, point.y, point.z, 0xa01515, 6, 2.5, 11, 0.65, 0.45);
    }
    if (G.audio && G.audio.splat) G.audio.splat();
    if (G.ach && G.ach.inc) G.ach.inc('animalsHunted', 1);
    if (G.props) {
      const gy = G.terrain ? G.terrain.getHeight(b.pos.x, b.pos.z) : 0;
      if (gy > WATER + 0.3) {
        try {
          G.props.spawnDrop('raw_meat', 1, b.pos.x, gy + 0.5, b.pos.z, { id: `bd_${b.id}_${Date.now() & 0xffff}` });
        } catch { /* ignore */ }
      }
    }
  }

  _markBlood(a, count = 1) {
    a.bloodHits = (a.bloodHits || 0) + count;
    if (a.rig && a.rig.bloodStains) {
      if (a.bloodHits >= 1 && a.rig.bloodStains[0]) a.rig.bloodStains[0].visible = true;
      if (a.bloodHits >= 2 && a.rig.bloodStains[1]) a.rig.bloodStains[1].visible = true;
    }
  }

  // Real physical vehicle collision against ground animals (ramming launch + blood explosion + death!)
  vehicleImpact(a, v, hSpd, fx, fz, fromNet = false) {
    if (!a || !a.alive) return false;
    const G = this.G;
    const d = Math.hypot(a.pos.x - (v ? v.pos.x : a.pos.x), a.pos.z - (v ? v.pos.z : a.pos.z)) || 1;
    const sideX = v ? (a.pos.x - v.pos.x) / d : fx;
    const sideZ = v ? (a.pos.z - v.pos.z) / d : fz;
    const launchX = (fx * 0.85 + sideX * 0.45) * Math.max(6.5, hSpd * 1.05);
    const launchZ = (fz * 0.85 + sideZ * 0.45) * Math.max(6.5, hSpd * 1.05);
    const launchY = clamp(3.4 + hSpd * 0.34, 3.8, 10.5);

    a.vel.set(launchX, launchY, launchZ);
    a.ragSpinX = (Math.random() < 0.5 ? 1 : -1) * (4.5 + hSpd * 0.28);
    a.ragSpinZ = (Math.random() < 0.5 ? 1 : -1) * (5.2 + hSpd * 0.32);
    a.ragBounced = false;
    a.ragActive = true;
    a.carHitCd = 0.45;
    this._markBlood(a, 2);

    const K = KINDS[a.kind] || KINDS.sheep;
    const ptY = a.pos.y + K.bodyY;
    if (G.particles) {
      if (G.particles.bloodSpray) {
        G.particles.bloodSpray(a.pos.x, ptY, a.pos.z, launchX, 1.8, launchZ, a.kind === 'chicken' ? 12 : 22, 6.8, true);
      } else {
        G.particles.burst(a.pos.x, ptY, a.pos.z, 0xa01010, 18, 5.2, 12, 1.1, 0.65);
      }
      if (G.particles.bloodPool) G.particles.bloodPool(a.pos.x, a.pos.y, a.pos.z, a.kind === 'cow' ? 1.15 : a.kind === 'chicken' ? 0.5 : 0.85, true);
    }
    if (G.audio) {
      if (G.audio.carHit) G.audio.carHit();
      if (G.audio.boneCrunch) G.audio.boneCrunch(0.88, a.pos.x, a.pos.y + 0.8, a.pos.z, 1.1);
      if (G.audio.cowHit && a.kind !== 'chicken') G.audio.cowHit(0.85, a.pos.x, a.pos.y + 0.8, a.pos.z);
    }

    const dmg = hSpd >= 6.8 ? (a.maxHp + 25) : Math.max(14, hSpd * 4.8);
    if (!fromNet && G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('a_impact', {
        aid: a.id, dmg: Math.round(dmg),
        vx: Math.round(launchX * 10) / 10, vy: Math.round(launchY * 10) / 10, vz: Math.round(launchZ * 10) / 10,
      });
    }

    if (this._isGuest() && !fromNet) {
      if (G.mp && G.mp.sendAnimalHit) G.mp.sendAnimalHit(a.id, dmg, true);
      if (a.hp - dmg <= 0) {
        a.hp = 0;
        this._die(a, false);
      }
      return true;
    }

    a.hp -= dmg;
    a.flashT = 0.18;
    a.fx = fx; a.fz = fz;
    a.state = 'flee';
    a.fleeT = 5.0;
    if (a.hp <= 0) {
      this._die(a, !fromNet);
    }
    return true;
  }

  applyRemoteImpact(aid, dmg, vx, vy, vz) {
    const a = this.list[Number(aid)];
    if (!a || !a.alive) return;
    a.vel.set(Number(vx) || 0, Number(vy) || 4.5, Number(vz) || 0);
    a.ragSpinX = 5.5;
    a.ragSpinZ = 6.2;
    a.ragBounced = false;
    a.ragActive = true;
    this._markBlood(a, 2);
    const G = this.G;
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(a.pos.x, a.pos.y + 0.9, a.pos.z, a.vel.x, 1.6, a.vel.z, 18, 6.2, true);
      if (G.particles.bloodPool) G.particles.bloodPool(a.pos.x, a.pos.y, a.pos.z, 1.05, true);
    }
    if (G.audio && G.audio.cowHit && a.kind !== 'chicken') G.audio.cowHit(0.75, a.pos.x, a.pos.y + 0.8, a.pos.z);
    if (!this._isGuest()) {
      a.hp -= Number(dmg) || 35;
      if (a.hp <= 0) this._die(a, true);
    }
  }

  damage(a, dmg, head = false, kx = 0, kz = 0, point = null, fromNet = false) {
    if (!a || !a.alive) return;
    if (a.isBird) {
      this._hitBird(a, point || a.pos);
      return;
    }
    const G = this.G;
    const K = KINDS[a.kind] || KINDS.sheep;
    const pt = point || new THREE.Vector3(a.pos.x, a.pos.y + K.bodyY, a.pos.z);
    if (G.particles) {
      if (a.kind === 'chicken') {
        G.particles.burst(pt.x, pt.y, pt.z, 0xf2ece1, 8, 2.8, 7, 0.65, 0.45);
      }
      if (G.particles.bloodSpray) G.particles.bloodSpray(pt.x, pt.y, pt.z, kx || 0, 0.45, kz || 0, head ? 14 : 9, 4.4, true);
      else G.particles.burst(pt.x, pt.y, pt.z, 0xa01818, head ? 12 : 7, 3.4, 12, 0.9, 0.5);
    }
    this._markBlood(a, 1);
    a.vel.x += (kx || 0) * 1.15;
    a.vel.z += (kz || 0) * 1.15;
    a.flashT = 0.15;
    if (this._isGuest() && !fromNet) {
      if (G.mp && G.mp.sendAnimalHit) G.mp.sendAnimalHit(a.id, dmg, head);
      return;
    }
    a.hp -= dmg * (head ? 2 : 1);
    const p = G.player ? G.player.pos : a.pos;
    const dx = a.pos.x - p.x, dz = a.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
    a.fx = dx / d; a.fz = dz / d;
    a.state = 'flee';
    a.fleeT = 4.5;
    if (G.audio && G.audio.splat) G.audio.splat();
    if (a.hp <= 0) {
      if (!a.ragActive) {
        a.vel.y = Math.max(a.vel.y, 1.4);
        a.ragSpinZ = (Math.random() < 0.5 ? 1 : -1) * 3.8;
        a.ragActive = true;
      }
      this._die(a, true);
    }
  }

  _die(a, announce) {
    if (!a.alive) return;
    a.alive = false;
    a.deadT = 0;
    a.kills = (a.kills || 0) + 1;
    a.state = 'dead';
    this._markBlood(a, 2);
    const G = this.G;
    const K = KINDS[a.kind];
    if (G.particles && G.particles.bloodPool) {
      G.particles.bloodPool(a.pos.x, a.pos.y, a.pos.z, a.kind === 'cow' ? 1.1 : a.kind === 'chicken' ? 0.45 : 0.82, true);
    }
    if (G.ach && G.ach.inc) G.ach.inc('animalsHunted', 1);
    if (G.props) {
      let i = 0;
      for (const [itemId, base] of Object.entries(K.drops)) {
        let n = base;
        if (itemId === 'wool') n = a.shorn > 0 ? 0 : 2;
        if (n <= 0) continue;
        const ang = (i++ / 3) * Math.PI * 2;
        try {
          G.props.spawnDrop(itemId, n, a.pos.x + Math.cos(ang) * 0.7, a.pos.y + 0.6, a.pos.z + Math.sin(ang) * 0.7, { id: `an${a.id}_${itemId}_${a.kills}` });
        } catch { /* drop model failure must never break hunting */ }
      }
    }
    if (announce && G.mp && G.mp.broadcastAnimalDeath) G.mp.broadcastAnimalDeath(a.id);
  }

  shear(a, fromNet = false) {
    if (!a || !a.alive || a.kind !== 'sheep' || a.shorn > 0) return false;
    a.shorn = WOOL_REGROW_S;
    if (!fromNet) {
      const G = this.G;
      const n = 2 + Math.floor(Math.random() * 2);
      G.inv.add('wool', n);
      if (G.ui) {
        G.ui.toast(`${tr('shearedWool') || '🧶 جززت الصوف'} ×${n}`);
        if (G.ui.updateHotbar) G.ui.updateHotbar();
      }
      if (G.audio && G.audio.pickup) G.audio.pickup();
      if (G.mp && G.mp.sendAnimalShear) G.mp.sendAnimalShear(a.id);
    }
    return true;
  }

  findShearable(px, pz, fx, fz) {
    let best = null, bestS = Infinity;
    for (const a of this.list) {
      if (!a.alive || a.kind !== 'sheep' || a.shorn > 0 || !a.rig.root.visible) continue;
      const dx = a.pos.x - px, dz = a.pos.z - pz;
      const d = Math.hypot(dx, dz);
      if (d > 2.7) continue;
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot < 0.1 && d > 1.3) continue;
      const s = d - dot * 0.6;
      if (s < bestS) { bestS = s; best = a; }
    }
    return best;
  }

  _canWalk(x, z) {
    const G = this.G;
    const gy = G.terrain.getHeight(x, z);
    if (gy < WATER + 0.7) return false;
    if (Math.abs(x) > LIMIT - 8 || Math.abs(z) > LIMIT - 8) return false;
    if (G.grid) {
      const cols = G.grid.query(x, z, 1.1);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c.solid || c.disabled) continue;
        if (c.minY !== undefined && c.minY > gy + 1.55) continue;
        if (c.top !== undefined && c.top < gy - 0.35) continue;
        return false;
      }
    }
    return true;
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    if (!p) return;
    const guest = this._isGuest();
    const night = !!(G.sky && G.sky.isNight);

    // 1. Update Ground Animals (Cows, Sheep, Chickens)
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      if (a.carHitCd > 0) a.carHitCd = Math.max(0, a.carHitCd - dt);
      const dx = p.pos.x - a.pos.x, dz = p.pos.z - a.pos.z;
      const dist2 = dx * dx + dz * dz;
      const near = dist2 < ACTIVE_DIST * ACTIVE_DIST;
      if (!a.alive) {
        a.deadT += dt;
        if (a.ragActive) {
          const sdt = Math.min(dt, 0.05);
          a.vel.y -= 18.0 * sdt;
          a.pos.x = clamp(a.pos.x + a.vel.x * sdt, -LIMIT + 4, LIMIT - 4);
          a.pos.z = clamp(a.pos.z + a.vel.z * sdt, -LIMIT + 4, LIMIT - 4);
          a.pos.y += a.vel.y * sdt;
          a.rig.root.rotation.x += a.ragSpinX * sdt;
          a.rig.root.rotation.z += a.ragSpinZ * sdt;
          const gy = G.terrain.getHeight(a.pos.x, a.pos.z);
          const restH = a.kind === 'chicken' ? 0.14 : 0.32;
          if (a.pos.y <= gy + restH) {
            a.pos.y = gy + restH;
            if (!a.ragBounced && Math.abs(a.vel.y) > 2.6) {
              a.ragBounced = true;
              a.vel.y = Math.abs(a.vel.y) * 0.34;
              a.vel.x *= 0.48;
              a.vel.z *= 0.48;
              a.ragSpinX *= 0.45;
              a.ragSpinZ *= 0.45;
              if (G.particles) {
                G.particles.burst(a.pos.x, gy + 0.25, a.pos.z, 0x990e0e, 10, 3.5, 13, 0.9, 0.5);
                if (G.particles.bloodPool) G.particles.bloodPool(a.pos.x, gy, a.pos.z, a.kind === 'cow' ? 1.2 : 0.85, true);
              }
            } else {
              a.vel.x *= Math.max(0, 1 - sdt * 7.5);
              a.vel.z *= Math.max(0, 1 - sdt * 7.5);
              a.vel.y = 0;
              a.rig.root.rotation.x = lerp(a.rig.root.rotation.x, 0, Math.min(1, sdt * 8));
              a.rig.root.rotation.z = lerp(a.rig.root.rotation.z, Math.PI / 2, Math.min(1, sdt * 8));
              if (Math.hypot(a.vel.x, a.vel.z) < 0.25) a.ragActive = false;
            }
          }
          a.rig.root.position.copy(a.pos);
        } else {
          const f = Math.min(1, a.deadT / 0.5);
          const gy = G.terrain.getHeight(a.pos.x, a.pos.z);
          a.rig.root.rotation.x = lerp(a.rig.root.rotation.x, 0, Math.min(1, dt * 8));
          a.rig.root.rotation.z = lerp(a.rig.root.rotation.z, f * (Math.PI / 2), Math.min(1, dt * 8));
          a.rig.root.position.set(a.pos.x, gy + f * (a.kind === 'chicken' ? 0.14 : 0.35), a.pos.z);
        }
        if (!guest && a.deadT > RESPAWN_S && dist2 > 70 * 70) this._respawn(a);
        a.rig.root.visible = near;
        continue;
      }
      if (!near) { a.rig.root.visible = false; continue; }
      a.rig.root.visible = true;
      if (a.shorn > 0) {
        a.shorn -= dt;
        if (a.rig.wool) a.rig.wool.visible = a.shorn <= 0;
      } else if (a.rig.wool && !a.rig.wool.visible) a.rig.wool.visible = true;
      if (a.shorn > 0 && a.rig.wool) a.rig.wool.visible = false;

      if (guest) {
        a.pos.x = lerp(a.pos.x, a.tx, Math.min(1, dt * 6));
        a.pos.z = lerp(a.pos.z, a.tz, Math.min(1, dt * 6));
        let dy = a.tyaw - a.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        a.yaw += dy * Math.min(1, dt * 8);
      } else this._think(a, dt, night);

      const gy = G.terrain.getHeight(a.pos.x, a.pos.z);
      if (a.ragActive || Math.hypot(a.vel.x, a.vel.z) > 0.15 || a.pos.y > gy + 0.05) {
        const sdt = Math.min(dt, 0.05);
        a.vel.y -= 18.0 * sdt;
        a.pos.x = clamp(a.pos.x + a.vel.x * sdt, -LIMIT + 4, LIMIT - 4);
        a.pos.z = clamp(a.pos.z + a.vel.z * sdt, -LIMIT + 4, LIMIT - 4);
        a.pos.y += a.vel.y * sdt;
        const ngy = G.terrain.getHeight(a.pos.x, a.pos.z);
        if (a.pos.y <= ngy) {
          a.pos.y = ngy;
          a.vel.y = 0;
          a.vel.x *= Math.max(0, 1 - sdt * 7.5);
          a.vel.z *= Math.max(0, 1 - sdt * 7.5);
          if (Math.hypot(a.vel.x, a.vel.z) < 0.25) { a.vel.set(0, 0, 0); a.ragActive = false; }
        }
      } else {
        a.pos.y = gy;
      }

      const moving = a.state === 'wander' || a.state === 'flee';
      const isChick = a.kind === 'chicken';
      a.anim += dt * (a.state === 'flee' ? (isChick ? 16 : 11) : (isChick ? 9.5 : 5.5));
      a.grazePhase = (a.grazePhase || 0) + dt * (isChick ? 3.2 : 1.35);

      const sw = moving ? Math.sin(a.anim) * (isChick ? 0.68 : 0.52) : 0;
      a.rig.legs.forEach((leg, k) => { leg.rotation.x = (k % 2 === 0 ? sw : -sw); });

      // Lifelike head grazing / pecking + tail swish + chicken wing flapping!
      if (a.rig.headPivot) {
        let targetHeadRX = 0;
        let targetHeadRY = 0;
        if (a.state === 'sleep') {
          targetHeadRX = 0.42;
        } else if (a.state === 'flee') {
          targetHeadRX = isChick ? -0.15 : -0.10;
        } else if (!moving) {
          if (isChick) {
            const peck = Math.max(0, Math.sin(a.grazePhase * 2.2));
            targetHeadRX = Math.pow(peck, 4) * 0.85;
            targetHeadRY = Math.sin(a.grazePhase * 0.7) * 0.35;
          } else {
            const graze = Math.max(0, Math.sin(a.grazePhase * 0.65));
            targetHeadRX = graze > 0.35 ? 0.55 + Math.sin(a.grazePhase * 3.8) * 0.08 : Math.sin(a.grazePhase) * 0.08;
            targetHeadRY = Math.sin(a.grazePhase * 0.45) * 0.22;
          }
        } else if (isChick) {
          targetHeadRX = Math.sin(a.anim * 2) * 0.14;
        }
        a.rig.headPivot.rotation.x = lerp(a.rig.headPivot.rotation.x, targetHeadRX, Math.min(1, dt * 7));
        a.rig.headPivot.rotation.y = lerp(a.rig.headPivot.rotation.y, targetHeadRY, Math.min(1, dt * 6));
      }
      if (a.rig.tailPivot) {
        a.rig.tailPivot.rotation.z = Math.sin(a.grazePhase * 2.4) * (a.kind === 'cow' ? 0.26 : 0.12);
      }
      if (a.rig.wings) {
        const flapAmp = a.state === 'flee' ? 0.95 : (moving ? 0.28 : 0.04);
        const flap = Math.abs(Math.sin(a.anim * (a.state === 'flee' ? 1.5 : 0.8))) * flapAmp;
        a.rig.wings[0].rotation.z = flap;
        a.rig.wings[1].rotation.z = -flap;
      }

      const target = a.state === 'sleep' ? 1 : 0;
      a.sleepK = lerp(a.sleepK, target, Math.min(1, dt * 2.5));
      const sleepSink = isChick ? 0.10 : 0.28;
      a.rig.root.position.set(a.pos.x, a.pos.y - a.sleepK * sleepSink, a.pos.z);
      const tiltZ = a.ragActive ? clamp(a.vel.x * 0.06, -0.45, 0.45) : 0;
      a.rig.root.rotation.set(0, a.yaw, tiltZ);
      a.rig.legs.forEach(l => { l.visible = a.sleepK < 0.6; });
      if (a.flashT > 0) a.flashT -= dt;
    }

    // 2. Update Animated Flying Sky Birds (graceful circling flocks, wing flaps + soaring glides!)
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      if (!b.alive) {
        b.respawnT -= dt;
        if (b.respawnT <= 0) b.alive = true;
        continue;
      }
      b.angle += b.speed * dt;
      b.flapT += dt * 11.5;
      b.glideT += dt;
      const bx = b.cx + Math.cos(b.angle) * b.radius;
      const bz = b.cz + Math.sin(b.angle) * b.radius;
      const by = b.alt + Math.sin(b.angle * 2 + b.bobPhase) * 2.2;
      b.pos.set(bx, by, bz);

      const d2 = (bx - p.pos.x) * (bx - p.pos.x) + (bz - p.pos.z) * (bz - p.pos.z);
      const vis = d2 < 230 * 230;
      b.rig.root.visible = vis;
      if (!vis) continue;

      // Tangent heading along circular flight path + gentle inward bank angle
      const vx = -Math.sin(b.angle) * b.speed;
      const vz = Math.cos(b.angle) * b.speed;
      const yaw = Math.atan2(vx, vz);
      const bank = b.speed > 0 ? 0.24 : -0.24;

      b.rig.root.position.copy(b.pos);
      b.rig.root.rotation.set(Math.sin(b.angle * 2 + b.bobPhase) * 0.08, yaw, bank);

      // Natural bird rhythm: 3s active flapping alternating with 2.4s calm soaring glide
      const cycle = b.glideT % 5.4;
      const flapAngle = cycle < 3.0 ? Math.sin(b.flapT) * 0.62 : (0.10 + Math.sin(b.glideT * 1.4) * 0.05);
      b.rig.wings[0].rotation.z = flapAngle;
      b.rig.wings[1].rotation.z = -flapAngle;
    }
  }

  _think(a, dt, night) {
    const G = this.G;
    const K = KINDS[a.kind];
    a.t -= dt;
    if (a.state === 'flee') {
      a.fleeT -= dt;
      this._step(a, a.fx, a.fz, K.flee, dt);
      if (a.fleeT <= 0) { a.state = 'idle'; a.t = 2; }
      return;
    }
    if (night && a.state !== 'wander') {
      if (a.state !== 'sleep') { a.state = 'sleep'; a.t = 6 + Math.random() * 6; }
      const p = G.player.pos;
      const pv = G.player.vel;
      if (pv && Math.hypot(p.x - a.pos.x, p.z - a.pos.z) < 3 && Math.hypot(pv.x, pv.z) > 4) { a.state = 'idle'; a.t = 2; }
      return;
    }
    if (a.state === 'sleep' && !night) { a.state = 'idle'; a.t = 1 + Math.random() * 3; }
    if (a.state === 'wander') {
      const dx = a.wx - a.pos.x, dz = a.wz - a.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.6 || a.t <= 0) { a.state = 'idle'; a.t = 3 + Math.random() * 6; return; }
      if (!this._step(a, dx / d, dz / d, K.speed, dt)) { a.state = 'idle'; a.t = 1.5; }
      return;
    }
    if (a.t <= 0) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * (a.kind === 'chicken' ? 8 : WANDER_R);
      a.wx = a.homeX + Math.cos(ang) * r;
      a.wz = a.homeZ + Math.sin(ang) * r;
      a.state = this._canWalk(a.wx, a.wz) ? 'wander' : 'idle';
      a.t = a.state === 'wander' ? 12 : 2;
    }
  }

  _step(a, dirX, dirZ, speed, dt) {
    const nx = a.pos.x + dirX * speed * dt, nz = a.pos.z + dirZ * speed * dt;
    if (!this._canWalk(nx, nz)) return false;
    a.pos.x = nx; a.pos.z = nz;
    const ty = Math.atan2(dirX, dirZ);
    let dy = ty - a.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    a.yaw += dy * Math.min(1, dt * 6);
    return true;
  }

  _respawn(a) {
    a.alive = true;
    a.hp = a.maxHp;
    a.pos.set(a.homeX, this.G.terrain.getHeight(a.homeX, a.homeZ), a.homeZ);
    a.vel.set(0, 0, 0);
    a.ragActive = false;
    a.ragBounced = false;
    a.bloodHits = 0;
    a.tx = a.homeX; a.tz = a.homeZ;
    a.state = 'idle'; a.t = 2;
    a.shorn = 0;
    a.rig.root.rotation.set(0, a.yaw, 0);
    if (a.rig.wool) a.rig.wool.visible = true;
    if (a.rig.bloodStains) a.rig.bloodStains.forEach(s => { s.visible = false; });
  }

  getNetSnapshot() {
    return this.list.map(a => [
      a.id,
      Math.round(a.pos.x * 10),
      Math.round(a.pos.z * 10),
      Math.round(a.yaw * 100),
      (a.alive ? 1 : 0) | (a.shorn > 0 ? 2 : 0) | (a.state === 'sleep' ? 4 : 0) | (a.state === 'flee' ? 8 : 0),
    ]);
  }

  applyNetSnapshot(rows) {
    for (const r of rows) {
      const a = this.list[r[0]];
      if (!a || a.id !== r[0]) continue;
      a.tx = r[1] / 10; a.tz = r[2] / 10; a.tyaw = r[3] / 100;
      const f = r[4];
      if (Math.hypot(a.pos.x - a.tx, a.pos.z - a.tz) > 8) { a.pos.x = a.tx; a.pos.z = a.tz; }
      const alive = !!(f & 1);
      if (!alive && a.alive) this._die(a, false);
      else if (alive && !a.alive) this._respawn(a);
      a.shorn = (f & 2) ? Math.max(a.shorn, 1) : 0;
      if (a.alive) a.state = (f & 4) ? 'sleep' : (f & 8) ? 'flee' : 'idle';
    }
  }

  applyRemoteHit(id, dmg, head) {
    const a = this.list[id];
    if (a) this.damage(a, Number(dmg) || 10, !!head, 0, 0, null, true);
  }

  applyRemoteDeath(id) {
    const a = this.list[id];
    if (a) this._die(a, false);
  }

  applyRemoteShear(id) {
    const a = this.list[id];
    if (a) this.shear(a, true);
  }
}
