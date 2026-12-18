import * as THREE from 'three';
import { mulberry32, part, mergeGeometries, colorize, smoothstep, hash2, pointInCollider } from './utils.js';
import { HALF, WATER, LIMIT } from './terrain.js';
import { rollLoot, ITEMS } from './items.js';
import { buildLootModel } from './lootModels.js';
import { buildDoorLeafGeo } from './structures.js';

const CELL = 125;
const NC = Math.ceil((HALF * 2) / CELL);
const cellOf = (x, z) => Math.min(NC - 1, Math.max(0, Math.floor((x + HALF) / CELL))) * NC + Math.min(NC - 1, Math.max(0, Math.floor((z + HALF) / CELL)));
// Looted crates refill after 12 minutes (in seconds)
export const CRATE_RESPAWN = 12 * 60;

// ---------- geometry builders ----------
function prism(hw, h, L, color, opts = {}) {
  const A = [-L / 2, 0, -hw], B = [-L / 2, 0, hw], Cc = [-L / 2, h, 0];
  const A2 = [L / 2, 0, -hw], B2 = [L / 2, 0, hw], C2 = [L / 2, h, 0];
  const tris = [A, B, Cc, A2, C2, B2, A, A2, B2, A, B2, B, A, Cc, C2, A, C2, A2, B, B2, C2, B, C2, Cc];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return part(g, color, opts);
}
const box = (w, h, d, color, o = {}) => part(new THREE.BoxGeometry(w, h, d), color, o);

function pineGeo(seed) {
  const p = [part(new THREE.CylinderGeometry(0.14, 0.26, 2.4, 6), 0x5a3d26, { y: 1.2, vary: 0.15 })];
  [[1.9, 2.2, 1.7], [1.55, 2.0, 2.8], [1.2, 1.8, 3.8], [0.8, 1.6, 4.7], [0.45, 1.2, 5.5]].forEach(([r, h, y], i) =>
    p.push(part(new THREE.ConeGeometry(r, h, 8, 1), i % 2 ? 0x2d5a2b : 0x23502a, { y, jit: 0.2, seed: seed + i, vary: 0.25 })));
  return mergeGeometries(p);
}
function oakGeo(seed) {
  const p = [part(new THREE.CylinderGeometry(0.2, 0.36, 3.2, 7), 0x5b4130, { y: 1.6, vary: 0.12 }),
    part(new THREE.CylinderGeometry(0.07, 0.13, 1.7, 5), 0x5b4130, { x: 0.55, y: 2.9, rz: -0.8 }),
    part(new THREE.CylinderGeometry(0.07, 0.13, 1.5, 5), 0x5b4130, { x: -0.5, y: 2.8, rz: 0.8 })];
  [[0, 4.3, 0, 1.75], [1.1, 3.8, 0.4, 1.2], [-1.0, 3.9, -0.3, 1.25], [0.2, 3.7, -1.1, 1.15], [-0.2, 5.1, 0.3, 1.2], [0.3, 4.0, 1.0, 1.1]].forEach(([x, y, z, r], i) =>
    p.push(part(new THREE.IcosahedronGeometry(r, 1), i % 2 ? 0x3f7a2a : 0x4b8a32, { x, y, z, jit: 0.4, seed: seed + i * 3, vary: 0.3 })));
  return mergeGeometries(p);
}
function birchGeo(seed) {
  const p = [part(new THREE.CylinderGeometry(0.1, 0.17, 5.2, 6), 0xd9d5c8, { y: 2.6, vary: 0.35, seed })];
  [[0, 5.3, 0, 1.0], [0.6, 4.6, 0.2, 0.8], [-0.5, 4.4, -0.3, 0.8], [0.1, 3.8, 0.5, 0.7]].forEach(([x, y, z, r], i) =>
    p.push(part(new THREE.IcosahedronGeometry(r, 1), i % 2 ? 0x8fb340 : 0x7ea83a, { x, y, z, jit: 0.3, seed: seed + i, vary: 0.3 })));
  return mergeGeometries(p);
}
function deadGeo(seed) {
  const c = 0x4a3a2e;
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.12, 0.3, 4.2, 6), c, { y: 2.1, jit: 0.05, seed }),
    part(new THREE.CylinderGeometry(0.05, 0.1, 1.8, 4), c, { x: 0.6, y: 3.0, rz: -0.9 }),
    part(new THREE.CylinderGeometry(0.04, 0.09, 1.4, 4), c, { x: -0.5, y: 3.5, rz: 1.0, ry: 0.5 }),
    part(new THREE.CylinderGeometry(0.04, 0.08, 1.2, 4), c, { z: 0.4, y: 2.4, rx: 0.9 }),
  ]);
}
function snowPineGeo(seed) {
  const p = [part(new THREE.CylinderGeometry(0.14, 0.26, 2.4, 6), 0x4c3728, { y: 1.2, vary: 0.15 })];
  [[1.9, 2.1, 1.7], [1.55, 1.9, 2.8], [1.2, 1.7, 3.8], [0.8, 1.5, 4.7], [0.46, 1.15, 5.5]].forEach(([r, h, y], i) => {
    p.push(part(new THREE.ConeGeometry(r, h, 8, 1), 0x1e4332, { y, jit: 0.18, seed: seed + i, vary: 0.15 }));
    p.push(part(new THREE.ConeGeometry(r * 0.88, h * 0.62, 8, 1), 0xeef5fc, { y: y + h * 0.24, jit: 0.14, seed: seed + i + 20, vary: 0.08 }));
  });
  return mergeGeometries(p);
}
function cactusGeo(seed) {
  const c = 0x3b7a38;
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.24, 0.28, 3.4, 7), c, { y: 1.7, vary: 0.15, seed }),
    part(new THREE.SphereGeometry(0.24, 7, 5), c, { y: 3.4 }),
    part(new THREE.CylinderGeometry(0.16, 0.18, 0.9, 6), c, { x: 0.48, y: 1.85, rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.16, 0.17, 1.15, 6), c, { x: 0.86, y: 2.4, vary: 0.12 }),
    part(new THREE.SphereGeometry(0.16, 6, 4), c, { x: 0.86, y: 2.98 }),
    part(new THREE.CylinderGeometry(0.15, 0.17, 0.78, 6), c, { x: -0.44, y: 1.4, rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.15, 0.16, 0.95, 6), c, { x: -0.78, y: 1.88, vary: 0.12 }),
    part(new THREE.SphereGeometry(0.15, 6, 4), c, { x: -0.78, y: 2.35 }),
  ]);
}
function rockGeo(v) {
  if (v === 0) return part(new THREE.IcosahedronGeometry(1, 1), 0x7d7a74, { jit: 0.45, seed: 11, sx: 1.3, sy: 0.8, sz: 1.1, vary: 0.2 });
  if (v === 1) return part(new THREE.DodecahedronGeometry(1, 0), 0x6e6a63, { jit: 0.3, seed: 12, sy: 1.2, sz: 0.9, vary: 0.2 });
  return mergeGeometries([
    part(new THREE.IcosahedronGeometry(1, 1), 0x8a857c, { jit: 0.4, seed: 13, sx: 1.4, sy: 0.7, vary: 0.15 }),
    part(new THREE.IcosahedronGeometry(0.9, 0), 0x56703a, { y: 0.35, jit: 0.3, seed: 14, sx: 1.2, sy: 0.35, vary: 0.2 }),
  ]);
}
// Deep Underwater Resource Veins: 0 = Coal (فحم), 1 = Iron (حديد), 2 = Gold (ذهب)
function underwaterOreGeo(kind) {
  const baseCol = kind === 0 ? 0x3b3f44 : kind === 1 ? 0x5c646d : 0x5f5548;
  const veinCol = kind === 0 ? 0x16181c : kind === 1 ? 0xc2ccd6 : 0xffcb38;
  const p = [
    part(new THREE.DodecahedronGeometry(0.95, 1), baseCol, { jit: 0.32, seed: 41 + kind, sx: 1.25, sy: 0.78, sz: 1.1, vary: 0.12 }),
  ];
  const crystals = [
    [0.42, 0.46, 0.22, 0.26, 0.3, 0.2],
    [-0.38, 0.50, -0.18, 0.24, -0.2, 0.3],
    [0.10, 0.62, -0.32, 0.28, 0.1, -0.25],
    [-0.18, 0.42, 0.44, 0.22, -0.3, -0.1],
    [0.52, 0.25, -0.28, 0.20, 0.4, 0.2],
  ];
  for (let i = 0; i < crystals.length; i++) {
    const [cx, cy, cz, r, rx, rz] = crystals[i];
    p.push(part(new THREE.OctahedronGeometry(r, 0), veinCol, { x: cx, y: cy, z: cz, rx, rz, vary: 0.08, seed: 60 + i + kind * 7 }));
  }
  return mergeGeometries(p);
}
function fishBodyGeo(colorHex, finHex) {
  return mergeGeometries([
    // Streamlined tapered fish body along +Z -> -Z (head at -Z, tail at +Z)
    part(new THREE.SphereGeometry(0.14, 8, 6), colorHex, { sx: 0.58, sy: 0.85, sz: 2.3 }),
    part(new THREE.ConeGeometry(0.09, 0.22, 5), finHex, { y: 0.13, z: 0.02, rx: -0.45 }), // dorsal fin
    part(new THREE.BoxGeometry(0.24, 0.02, 0.12), finHex, { y: -0.02, z: -0.05 }), // pectoral fins
    part(new THREE.SphereGeometry(0.024, 5, 4), 0x111518, { x: -0.065, y: 0.03, z: -0.21 }), // eyes
    part(new THREE.SphereGeometry(0.024, 5, 4), 0x111518, { x:  0.065, y: 0.03, z: -0.21 }),
  ]);
}
function fishTailGeo(finHex) {
  return part(new THREE.ConeGeometry(0.11, 0.24, 4), finHex, { z: 0.10, rx: -Math.PI / 2, sx: 0.22 });
}
function bushGeo() {
  const p = [];
  [[0, 0.5, 0, 0.65], [0.45, 0.4, 0.2, 0.5], [-0.4, 0.42, -0.15, 0.52], [0.05, 0.75, -0.3, 0.45]].forEach(([x, y, z, r], i) =>
    p.push(part(new THREE.IcosahedronGeometry(r, 1), i % 2 ? 0x2f5e25 : 0x386b2b, { x, y, z, jit: 0.18, seed: 30 + i, vary: 0.3 })));
  const r = mulberry32(5);
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, e = r() * 1.2;
    p.push(part(new THREE.IcosahedronGeometry(0.07, 0), r() < 0.5 ? 0xb0203a : 0x3a2a8a, {
      x: Math.cos(a) * Math.cos(e) * 0.62, y: 0.5 + Math.sin(e) * 0.55, z: Math.sin(a) * Math.cos(e) * 0.62,
    }));
  }
  return mergeGeometries(p);
}
function crateGeo(color, trim = 0x2a241c) {
  return mergeGeometries([
    box(1.12, 0.72, 0.72, color, { y: 0.36 }),
    box(1.16, 0.09, 0.76, trim, { y: 0.68 }),
    box(1.16, 0.09, 0.76, trim, { y: 0.06 }),
    box(0.09, 0.74, 0.76, trim, { x: -0.45, y: 0.36 }),
    box(0.09, 0.74, 0.76, trim, { x: 0.45, y: 0.36 }),
  ]);
}

// buildings in local space; returns {parts, walls, crates:[[x,z,table,y?]], floor/floors, sleepSpots}
function houseLayout(rng) {
  const w = 8.2, d = 7.2, H = 3.1, t = 0.3;
  const wallC = [0xcfc4a8, 0xa9b8c2, 0xd8d0c4, 0xb59a7a, 0x9aa58a][Math.floor(rng() * 5)];
  const roofC = [0x6a2e24, 0x3e4a52, 0x4a3a30][Math.floor(rng() * 3)];
  const trim = 0x524c46, frame = 0x2b2826, win = 0x18232b;
  const P = [];
  // Deep solid stone foundation so the house NEVER floats on hills/slopes
  P.push(box(w + 0.5, 3.6, d + 0.5, 0x77736d, { y: -1.8 }));
  // Solid floor + front doorstep
  P.push(box(w, 0.14, d, 0x6b5038, { y: 0.07, vary: 0.08 }));
  P.push(box(2.0, 0.12, 0.9, 0x807c76, { x: 1.5, y: 0.06, z: d / 2 + 0.45 }));
  // Corner reinforced pillars
  for (const [px, pz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
    P.push(box(0.42, H + 0.1, 0.42, trim, { x: px, y: H / 2, z: pz }));
  }
  // v1.7.0: Real carved-out open window apertures with breakable glass panes & volumetric sunbeams!
  const windows = [];
  const winH = 0.96, winBot = 1.12, winTop = winBot + winH; // [1.12..2.08]
  // Back wall (z = -d/2): carved windows at x=-2.0 and x=+2.0 (width 1.32 each)
  P.push(box(1.44, H, t, wallC, { x: -3.38, y: H / 2, z: -d / 2, vary: 0.06 }));
  P.push(box(2.68, H, t, wallC, { x: 0,     y: H / 2, z: -d / 2, vary: 0.06 }));
  P.push(box(1.44, H, t, wallC, { x: 3.38,  y: H / 2, z: -d / 2, vary: 0.06 }));
  for (const wx of [-2.0, 2.0]) {
    P.push(box(1.32, winBot, t, wallC, { x: wx, y: winBot / 2, z: -d / 2 }));
    P.push(box(1.32, H - winTop, t, wallC, { x: wx, y: winTop + (H - winTop) / 2, z: -d / 2 }));
    P.push(box(1.48, 0.10, t + 0.16, trim, { x: wx, y: winBot, z: -d / 2 }));
    P.push(box(1.44, 0.10, t + 0.10, frame, { x: wx, y: winTop, z: -d / 2 }));
    windows.push({ x: wx, y: winBot + winH / 2, z: -d / 2, w: 1.30, h: winH, ry: 0, inX: 0, inZ: 1 });
  }
  // Left wall (x = -w/2): carved window at z=0 (width 1.40)
  P.push(box(t, H, 2.90, wallC, { x: -w / 2, y: H / 2, z: -2.15, vary: 0.06 }));
  P.push(box(t, H, 2.90, wallC, { x: -w / 2, y: H / 2, z:  2.15, vary: 0.06 }));
  P.push(box(t, winBot, 1.40, wallC, { x: -w / 2, y: winBot / 2, z: 0 }));
  P.push(box(t, H - winTop, 1.40, wallC, { x: -w / 2, y: winTop + (H - winTop) / 2, z: 0 }));
  P.push(box(t + 0.16, 0.10, 1.54, trim, { x: -w / 2, y: winBot, z: 0 }));
  P.push(box(t + 0.10, 0.10, 1.50, frame, { x: -w / 2, y: winTop, z: 0 }));
  windows.push({ x: -w / 2, y: winBot + winH / 2, z: 0, w: 1.38, h: winH, ry: Math.PI / 2, inX: 1, inZ: 0 });
  // Right wall (x = +w/2): carved window at z=-0.8 (width 1.40)
  P.push(box(t, H, 2.10, wallC, { x: w / 2, y: H / 2, z: -2.55, vary: 0.06 }));
  P.push(box(t, H, 3.70, wallC, { x: w / 2, y: H / 2, z:  1.75, vary: 0.06 }));
  P.push(box(t, winBot, 1.40, wallC, { x: w / 2, y: winBot / 2, z: -0.8 }));
  P.push(box(t, H - winTop, 1.40, wallC, { x: w / 2, y: winTop + (H - winTop) / 2, z: -0.8 }));
  P.push(box(t + 0.16, 0.10, 1.54, trim, { x: w / 2, y: winBot, z: -0.8 }));
  P.push(box(t + 0.10, 0.10, 1.50, frame, { x: w / 2, y: winTop, z: -0.8 }));
  windows.push({ x: w / 2, y: winBot + winH / 2, z: -0.8, w: 1.38, h: winH, ry: Math.PI / 2, inX: -1, inZ: 0 });
  // Front wall with real framed doorway (x in [0.75..2.25]) AND carved window at x=-2.0
  P.push(box(1.44, H, t, wallC, { x: -3.38, y: H / 2, z: d / 2, vary: 0.06 }));
  P.push(box(2.09, H, t, wallC, { x: -0.295, y: H / 2, z: d / 2, vary: 0.06 }));
  P.push(box(1.32, winBot, t, wallC, { x: -2.0, y: winBot / 2, z: d / 2 }));
  P.push(box(1.32, H - winTop, t, wallC, { x: -2.0, y: winTop + (H - winTop) / 2, z: d / 2 }));
  P.push(box(1.48, 0.10, t + 0.16, trim, { x: -2.0, y: winBot, z: d / 2 }));
  P.push(box(1.44, 0.10, t + 0.10, frame, { x: -2.0, y: winTop, z: d / 2 }));
  windows.push({ x: -2.0, y: winBot + winH / 2, z: d / 2, w: 1.30, h: winH, ry: 0, inX: 0, inZ: -1 });
  P.push(box(1.85, H, t, wallC, { x: 3.175, y: H / 2, z: d / 2, vary: 0.06 }));
  P.push(box(1.6, 0.85, t, wallC, { x: 1.5, y: H - 0.425, z: d / 2 }));
  P.push(box(1.8, 0.16, t + 0.12, frame, { x: 1.5, y: 2.28, z: d / 2 }));
  P.push(box(0.14, 2.28, t + 0.1, frame, { x: 0.72, y: 1.14, z: d / 2 }));
  P.push(box(0.14, 2.28, t + 0.1, frame, { x: 2.28, y: 1.14, z: d / 2 }));
  // Real interior ceiling slab + exposed timber ceiling joists/rafters + layered architectural pitched roof!
  const roofDark = 0x3b261d, eaveC = 0x3f3731, brickChim = 0x7b4536;
  P.push(box(w + 0.32, 0.20, d + 0.32, 0x4b423a, { y: H + 0.08 }));
  // Interior ceiling beams visible from inside the house
  for (const bz of [-2.2, 0, 2.2]) {
    P.push(box(w - 0.35, 0.16, 0.18, 0x3b2c20, { y: H - 0.08, z: bz }));
  }
  // Overhanging eaves fascia boards & solid gable framing
  P.push(box(w + 0.72, 0.16, 0.14, eaveC, { y: H + 0.16, z: -d / 2 - 0.38 }));
  P.push(box(w + 0.72, 0.16, 0.14, eaveC, { y: H + 0.16, z:  d / 2 + 0.38 }));
  P.push(box(0.14, 0.16, d + 0.88, eaveC, { x: -w / 2 - 0.32, y: H + 0.16 }));
  P.push(box(0.14, 0.16, d + 0.88, eaveC, { x:  w / 2 + 0.32, y: H + 0.16 }));
  // Core solid gable roof prism + 5 layered shingled roof courses + ridge cap beam!
  P.push(prism(d / 2 + 0.44, 1.85, w + 0.68, roofC, { y: H + 0.14, vary: 0.07 }));
  const roofHalfZ = d / 2 + 0.44;
  const roofAng = Math.atan2(1.85, roofHalfZ);
  for (let ti = 0; ti < 5; ti++) {
    const f = (ti + 0.5) / 5;
    const zOff = roofHalfZ * (1 - f);
    const yOff = H + 0.14 + 1.85 * f + 0.05;
    const tierCol = ti % 2 === 0 ? roofC : roofDark;
    P.push(box(w + 0.76, 0.09, 0.88, tierCol, { y: yOff, z: -zOff, rx:  roofAng, vary: 0.06 }));
    P.push(box(w + 0.76, 0.09, 0.88, tierCol, { y: yOff, z:  zOff, rx: -roofAng, vary: 0.06 }));
  }
  // Heavy roof ridge beam running along the peak
  P.push(box(w + 0.82, 0.18, 0.26, roofDark, { y: H + 2.02, z: 0 }));
  // Real solid brick chimney piercing back-right roof slope + stone crown & dark flue
  P.push(box(0.84, 2.35, 0.84, brickChim, { x: 2.4, y: H + 1.25, z: -1.6, vary: 0.10 }));
  P.push(box(0.98, 0.14, 0.98, trim, { x: 2.4, y: H + 2.44, z: -1.6 }));
  P.push(box(0.54, 0.08, 0.54, 0x161414, { x: 2.4, y: H + 2.50, z: -1.6 }));
  // Solid grounded interior furniture (every piece has an exact collider below!)
  P.push(box(1.6, 0.82, 0.9, 0x5a4030, { x: 2.2, y: 0.48, z: -2.2 }));
  // Real dressed bed (was a flat crimson placeholder box with no actual bed shape)
  P.push(box(2.0, 0.26, 1.2, 0x6b4423, { x: -2.5, y: 0.13, z: 1.5 })); // frame base
  P.push(box(1.9, 0.18, 1.1, 0xe9e4d8, { x: -2.5, y: 0.35, z: 1.5, vary: 0.03 })); // mattress
  P.push(box(1.3, 0.07, 0.78, 0xb94a48, { x: -2.75, y: 0.47, z: 1.5 })); // blanket/sheet
  P.push(box(0.38, 0.14, 0.82, 0xf5f1e6, { x: -3.24, y: 0.50, z: 1.5, vary: 0.02 })); // pillow
  P.push(box(0.10, 0.62, 1.2, 0x6b4423, { x: -3.48, y: 0.31, z: 1.5 })); // headboard
  P.push(box(0.10, 0.40, 1.2, 0x6b4423, { x: -1.52, y: 0.20, z: 1.5 })); // footboard
  P.push(box(0.7, 1.9, 0.5, 0x4a3828, { x: 3.45, y: 1.02, z: 1.6 }));
  // Wall colliders are carved to match the visual window/door cutouts above — every window
  // is split into a sill (0..winBot) + lintel (winTop..H) collider pair with NOTHING solid in
  // between, so broken glass is actually walkable/shootable-through and not a "ghost" invisible
  // wall behind it (previously each wall used ONE full-span, full-height solid box that ignored
  // the window gap entirely).
  const winZ = (wx, wz, hw) => ([
    { x: wx, z: wz, hx: hw + 0.02, hz: t / 2 + 0.05, h: winBot },
    { x: wx, z: wz, hx: hw + 0.02, hz: t / 2 + 0.05, minY: winTop, h: H + 0.18, isCeiling: true },
  ]);
  const winX = (wx, wz, hw) => ([
    { x: wx, z: wz, hx: t / 2 + 0.05, hz: hw + 0.02, h: winBot },
    { x: wx, z: wz, hx: t / 2 + 0.05, hz: hw + 0.02, minY: winTop, h: H + 0.18, isCeiling: true },
  ]);
  const walls = [
    // 4 solid corner pillars matching visual reinforced pillars
    { x: -w / 2, z: -d / 2, hx: 0.23, hz: 0.23, h: H + 0.14 },
    { x:  w / 2, z: -d / 2, hx: 0.23, hz: 0.23, h: H + 0.14 },
    { x: -w / 2, z:  d / 2, hx: 0.23, hz: 0.23, h: H + 0.14 },
    { x:  w / 2, z:  d / 2, hx: 0.23, hz: 0.23, h: H + 0.14 },
    // back wall (z=-d/2): pillar | window | center | window | pillar
    { x: -3.38, z: -d / 2, hx: 0.72 + 0.03, hz: t / 2 + 0.05, h: H + 0.18 },
    ...winZ(-2.0, -d / 2, 0.66),
    { x: 0, z: -d / 2, hx: 1.34 + 0.03, hz: t / 2 + 0.05, h: H + 0.18 },
    ...winZ(2.0, -d / 2, 0.66),
    { x: 3.38, z: -d / 2, hx: 0.72 + 0.03, hz: t / 2 + 0.05, h: H + 0.18 },
    // left wall (x=-w/2): segment | window | segment
    { x: -w / 2, z: -2.15, hx: t / 2 + 0.05, hz: 1.45 + 0.03, h: H + 0.18 },
    ...winX(-w / 2, 0, 0.70),
    { x: -w / 2, z: 2.15, hx: t / 2 + 0.05, hz: 1.45 + 0.03, h: H + 0.18 },
    // right wall (x=w/2): segment | window | segment
    { x: w / 2, z: -2.55, hx: t / 2 + 0.05, hz: 1.05 + 0.03, h: H + 0.18 },
    ...winX(w / 2, -0.8, 0.70),
    { x: w / 2, z: 1.75, hx: t / 2 + 0.05, hz: 1.85 + 0.03, h: H + 0.18 },
    // front wall: pillar | window | connector | door | segment (doorway lintel unchanged)
    { x: -3.38, z: d / 2, hx: 0.72 + 0.03, hz: t / 2 + 0.05, h: H + 0.18 },
    ...winZ(-2.0, d / 2, 0.66),
    { x: -0.295, z: d / 2, hx: 1.045 + 0.03, hz: t / 2 + 0.05, h: H + 0.18 },
    { x: 3.175, z: d / 2, hx: 0.95, hz: t / 2 + 0.05, h: H + 0.18 },
    { x: 1.5, z: d / 2, hx: 0.85, hz: t / 2 + 0.05, minY: 2.25, h: H + 0.18, isCeiling: true }, // doorway header lintel
    // Interior furniture colliders
    { x: 2.2, z: -2.2, hx: 0.82, hz: 0.48, h: 0.90 },
    { x: -2.5, z: 1.5, hx: 1.02, hz: 0.62, h: 0.64 },
    { x: 3.45, z: 1.6, hx: 0.38, hz: 0.28, h: 1.98 },
    // Solid rooftop brick chimney collider
    { x: 2.4, z: -1.6, hx: 0.44, hz: 0.44, minY: H + 0.10, h: H + 2.52 },
  ];
  // Real 100% solid ceiling deck + 6 stepped walkable pitched roof tiers matching exact visual roof slope!
  const roofHalfW = w / 2 + 0.36;
  const ceilings = [
    { x: 0, z: 0, hx: roofHalfW, hz: d / 2 + 0.44, minY: H - 0.04, h: H + 0.22 },
  ];
  const roofSteps = 6;
  for (let si = 0; si < roofSteps; si++) {
    const f0 = si / roofSteps;
    const f1 = (si + 1) / roofSteps;
    const tierHz = Math.max(0.45, roofHalfZ * (1 - f0));
    ceilings.push({
      x: 0, z: 0,
      hx: roofHalfW,
      hz: tierHz,
      minY: H + 0.14 + 1.85 * f0 - 0.04,
      h: H + 0.16 + 1.85 * f1,
    });
  }
  const floors = [
    { x: 0, z: 0, hx: w / 2, hz: d / 2, y: 0.14 },
    { x: 1.5, z: d / 2 + 0.45, hx: 1.0, hz: 0.45, y: 0.12 }, // solid front doorstep
  ];
  const doorSlots = [{ x: 1.5, z: d / 2, y: 0.14, w: 1.44, h: 2.16, ry: 0, mode: 'house' }];
  return { parts: P, walls, ceilings, floors, windows, doorSlots, crates: [[-2.6, -2.3, 'green']], floor: floors[0], sleepSpots: [[0.2, -1.2, 0.14]], nav: { hx: w / 2, hz: d / 2, doors: [{ out: [1.5, d / 2 + 1.35], in: [1.5, d / 2 - 1.45], y: 0.14 }], stairs: [] } };
}

function stationLayout() {
  const P = [], walls = [], windows = [];
  // Deep concrete apron under both shop & pump island so nothing floats on slopes
  P.push(box(21, 3.4, 15, 0x6c6864, { x: -0.5, y: -1.7, z: -1 }));
  P.push(box(8.2, 0.18, 6.2, 0x777270, { x: -6, y: 0.09, z: -4 }));
  // Back wall, carved with a real breakable-glass window (was a single blind solid box)
  const winBot = 1.05, winH = 1.0, winTop = winBot + winH;
  P.push(box(3.3, 3, 0.28, 0xe0dcd0, { x: -8.45, y: 1.5, z: -7 }));
  P.push(box(3.3, 3, 0.28, 0xe0dcd0, { x: -3.55, y: 1.5, z: -7 }));
  P.push(box(1.6, winBot, 0.28, 0xe0dcd0, { x: -6, y: winBot / 2, z: -7 }));
  P.push(box(1.6, 3 - winTop, 0.28, 0xe0dcd0, { x: -6, y: winTop + (3 - winTop) / 2, z: -7 }));
  P.push(box(1.76, 0.10, 0.44, 0x4c4642, { x: -6, y: winBot, z: -7 }));
  P.push(box(1.70, 0.10, 0.38, 0x2b2826, { x: -6, y: winTop, z: -7 }));
  windows.push({ x: -6, y: winBot + winH / 2, z: -7, w: 1.58, h: winH, ry: 0, inX: 0, inZ: 1 });
  P.push(box(0.28, 3, 6, 0xe0dcd0, { x: -10, y: 1.5, z: -4 }));
  P.push(box(0.28, 3, 6, 0xe0dcd0, { x: -2, y: 1.5, z: -4 }));
  // Front wall (z=-1): carved REAL front display window (x=-7.2, width 3.2m) + open doorway (x=-3.7)
  P.push(box(1.2, 3, 0.28, 0xe0dcd0, { x: -9.4, y: 1.5, z: -1 }));
  P.push(box(1.2, 3, 0.28, 0xe0dcd0, { x: -5.0, y: 1.5, z: -1 }));
  P.push(box(3.2, winBot, 0.28, 0xe0dcd0, { x: -7.2, y: winBot / 2, z: -1 }));
  P.push(box(3.2, 3 - winTop, 0.28, 0xe0dcd0, { x: -7.2, y: winTop + (3 - winTop) / 2, z: -1 }));
  P.push(box(3.36, 0.10, 0.44, 0x4c4642, { x: -7.2, y: winBot, z: -1 }));
  P.push(box(3.32, 0.10, 0.38, 0x2b2826, { x: -7.2, y: winTop, z: -1 }));
  windows.push({ x: -7.2, y: winBot + winH / 2, z: -1, w: 3.16, h: winH, ry: 0, inX: 0, inZ: -1 });
  P.push(box(1.0, 3, 0.28, 0xe0dcd0, { x: -2.5, y: 1.5, z: -1 }));
  P.push(box(1.4, 0.8, 0.28, 0xe0dcd0, { x: -3.7, y: 2.6, z: -1 }));
  // Shop roof slab + raised roof parapet trim + fuel canopy fascia
  P.push(box(8.4, 0.34, 6.4, 0xb02020, { x: -6, y: 3.12, z: -4 }));
  P.push(box(8.56, 0.16, 0.20, 0x7e1818, { x: -6, y: 3.34, z: -7.12 }));
  P.push(box(8.56, 0.16, 0.20, 0x7e1818, { x: -6, y: 3.34, z: -0.88 }));
  P.push(box(10, 0.4, 7, 0xe8e4dc, { x: 4, y: 4.4, z: 1 }));
  P.push(box(10.1, 0.5, 7.1, 0xc02424, { x: 4, y: 4.0, z: 1 }));
  // Tall visible Gas Station landmark sign pole (6.2m tall) with red/yellow canopy beacon!
  P.push(box(0.32, 6.2, 0.32, 0x3b4048, { x: 9.2, y: 3.1, z: -5.2 }));
  P.push(box(2.2, 1.35, 0.34, 0xc82323, { x: 9.2, y: 5.7, z: -5.2 }));
  P.push(box(1.9, 0.86, 0.38, 0xfacc15, { x: 9.2, y: 5.7, z: -5.2 }));
  walls.push({ x: 9.2, z: -5.2, hx: 0.22, hz: 0.22, h: 6.2 });
  for (const [x, z] of [[0, -2], [8, -2], [0, 4], [8, 4]]) P.push(box(0.38, 4, 0.38, 0xd0d0d0, { x, y: 2, z }));
  for (const x of [2.5, 5.5]) {
    P.push(box(1.6, 0.3, 1.0, 0x888888, { x, y: 0.15, z: 1 }));
    P.push(box(0.7, 1.6, 0.5, 0xc8c8c0, { x, y: 1.1, z: 1 }));
    P.push(box(0.72, 0.4, 0.52, 0xc02424, { x, y: 1.75, z: 1 }));
    P.push(box(0.42, 0.28, 0.54, 0x16222c, { x, y: 1.36, z: 1 })); // digital fuel meter screen
  }
  walls.push(
    { x: -8.45, z: -7, hx: 1.65 + 0.02, hz: 0.2, h: 3.25 },
    { x: -3.55, z: -7, hx: 1.65 + 0.02, hz: 0.2, h: 3.25 },
    { x: -6, z: -7, hx: 0.8 + 0.02, hz: 0.2, h: winBot },
    { x: -6, z: -7, hx: 0.8 + 0.02, hz: 0.2, minY: winTop, h: 3.25, isCeiling: true },
    { x: -10, z: -4, hx: 0.2, hz: 3.1, h: 3.25 },
    { x: -2, z: -4, hx: 0.2, hz: 3.1, h: 3.25 },
    { x: -9.4, z: -1, hx: 0.62, hz: 0.2, h: 3.25 },
    { x: -5.0, z: -1, hx: 0.62, hz: 0.2, h: 3.25 },
    { x: -7.2, z: -1, hx: 1.6 + 0.02, hz: 0.2, h: winBot },
    { x: -7.2, z: -1, hx: 1.6 + 0.02, hz: 0.2, minY: winTop, h: 3.25, isCeiling: true },
    { x: -2.5, z: -1, hx: 0.55, hz: 0.2, h: 3.25 },
    { x: -3.7, z: -1, hx: 0.72, hz: 0.2, minY: 2.2, h: 3.25, isCeiling: true },
    { x: 2.5, z: 1, hx: 0.8, hz: 0.5, h: 1.98 },
    { x: 5.5, z: 1, hx: 0.8, hz: 0.5, h: 1.98 }
  );
  for (const [x, z] of [[0, -2], [8, -2], [0, 4], [8, 4]]) walls.push({ x, z, hx: 0.22, hz: 0.22, h: 4.0 });
  const ceilings = [
    { x: -6, z: -4, hx: 4.25, hz: 3.25, minY: 2.95, h: 3.38 }, // solid walkable shop roof
    { x: 4, z: 1, hx: 5.08, hz: 3.58, minY: 3.75, h: 4.65 },   // solid pump canopy roof
  ];
  const doorSlots = [{ x: -3.7, z: -1, y: 0.18, w: 1.38, h: 2.12, ry: 0, mode: 'station' }];
  const fuelPumps = [
    { x: 2.5, y: 0.30, z: 1.0, sideX: -0.44 },
    { x: 5.5, y: 0.30, z: 1.0, sideX:  0.44 },
  ];
  return { parts: P, walls, ceilings, windows, doorSlots, fuelPumps, crates: [[-8.5, -6, 'green'], [-3, -5.8, 'station']], floor: { hx: 4, hz: 3, x: -6, z: -4, y: 0.18 }, sleepSpots: [[-6, -4.5, 0.2]] };
}

function campLayout() {
  const P = [], walls = [], ceilings = [], S = 18, olive = 0x4b5320;
  // Jumpable military perimeter fence (1.18m tall so player can vault/jump over it cleanly!)
  for (let i = -S; i <= S; i += 3) {
    for (const [x, z] of [[i, -S], [i, S], [-S, i], [S, i]]) {
      if (z === S && Math.abs(x) < 4) continue;
      P.push(box(0.15, 1.18, 0.15, 0x6a6a60, { x, y: 0.59, z }));
    }
  }
  const rail = (x, z, w, d) => { for (const y of [0.48, 1.06]) P.push(box(w, 0.07, d, 0x8a8a80, { x, y, z })); };
  rail(0, -S, 2 * S, 0.06); rail(-S, 0, 0.06, 2 * S); rail(S, 0, 0.06, 2 * S);
  rail(-(S + 4) / 2 - 0.5, S, S - 4, 0.06); rail((S + 4) / 2 + 0.5, S, S - 4, 0.06);
  walls.push({ x: 0, z: -S, hx: S, hz: 0.2, h: 1.18 }, { x: -S, z: 0, hx: 0.2, hz: S, h: 1.18 }, { x: S, z: 0, hx: 0.2, hz: S, h: 1.18 },
    { x: -(S + 4) / 2, z: S, hx: (S - 4) / 2, hz: 0.2, h: 1.18 }, { x: (S + 4) / 2, z: S, hx: (S - 4) / 2, hz: 0.2, h: 1.18 });
  // Military canvas tents with ridge poles + stepped solid pitched colliders matching exact tent shape
  for (const [x, z, ry] of [[-10, -10, 0], [-10, -2, 0], [10, -10, 0], [10, -2, 0]]) {
    P.push(prism(1.8, 2.2, 4.2, olive, { x, z, ry, vary: 0.1 }));
    P.push(box(4.36, 0.12, 0.14, 0x3b3526, { x, y: 2.22, z }));
    walls.push({ x, z, hx: 2.12, hz: 1.82, h: 0.85 });
    walls.push({ x, z, hx: 2.12, hz: 1.22, minY: 0.78, h: 1.55 });
    walls.push({ x, z, hx: 2.12, hz: 0.62, minY: 1.48, h: 2.28 });
  }
  // Watchtower: 4 solid corner pillars extending to roof, solid platform deck, safety railings & real solid pitched roof!
  for (const [x, z] of [[11, 11], [14, 11], [11, 14], [14, 14]]) {
    P.push(box(0.25, 6.65, 0.25, 0x5a4a38, { x, y: 3.325, z }));
    walls.push({ x, z, hx: 0.16, hz: 0.16, h: 6.68 });
  }
  P.push(box(4.2, 0.26, 4.2, 0x6a5a40, { x: 12.5, y: 5.0, z: 12.5 }));
  // Watchtower platform safety railings (solid above platform y=5.13..6.08)
  for (const rz of [10.6, 14.4]) {
    P.push(box(3.8, 0.12, 0.12, 0x5a4a38, { x: 12.5, y: 6.02, z: rz }));
    walls.push({ x: 12.5, z: rz, hx: 1.92, hz: 0.12, minY: 5.12, h: 6.08 });
  }
  for (const rx of [10.6, 14.4]) {
    P.push(box(0.12, 0.12, 3.8, 0x5a4a38, { x: rx, y: 6.02, z: 12.5 }));
    walls.push({ x: rx, z: 12.5, hx: 0.12, hz: 1.92, minY: 5.12, h: 6.08 });
  }
  P.push(box(4.5, 0.16, 4.5, 0x3b3526, { x: 12.5, y: 6.62, z: 12.5 }));
  P.push(prism(2.3, 1.2, 4.5, olive, { x: 12.5, y: 6.68, z: 12.5 }));
  P.push(box(4.62, 0.14, 0.18, 0x383e18, { x: 12.5, y: 7.90, z: 12.5 }));
  ceilings.push(
    { x: 12.5, z: 12.5, hx: 2.12, hz: 2.12, minY: 4.86, h: 5.14 }, // solid watchtower deck
    { x: 12.5, z: 12.5, hx: 2.28, hz: 2.28, minY: 6.54, h: 7.12 }, // watchtower roof eaves
    { x: 12.5, z: 12.5, hx: 2.28, hz: 1.25, minY: 7.06, h: 7.92 }  // watchtower roof peak
  );
  for (const [x, z, w, d] of [[-6, 14, 5, 1], [6, 14, 5, 1], [0, 4, 6, 1]]) {
    P.push(box(w, 1.0, d, 0x9a8a62, { x, y: 0.5, z, vary: 0.15 }));
    walls.push({ x, z, hx: w / 2, hz: d / 2, h: 1.0 });
  }
  return { parts: P, walls, ceilings, crates: [[-10, -6, 'green'], [10, -6, 'green'], [0, -14, 'red'], [-14, 8, 'green']], floor: null, sleepSpots: [[0, -8, 0.05]] };
}

// Solid grounded ruined concrete & brick building (NO floating slabs or walk-through ghost walls!)
function ruinLayout(rng) {
  const w = 8.6, d = 7.4, H = 3.1, t = 0.34;
  const conc = [0x8b867e, 0x7d7870, 0x938a7c][Math.floor(rng() * 3)];
  const brick = [0x8a4d3a, 0x7b4534, 0x6e4a3d][Math.floor(rng() * 3)];
  const colC = 0x5d5a54, beamC = 0x3b3632;
  const P = [];
  const walls = [];
  const windows = [];

  // Deep concrete foundation plinth (3.6m deep -> never floats on hills!) + solid tiled slab
  P.push(box(w + 0.6, 3.6, d + 0.6, 0x6a6761, { y: -1.8, vary: 0.08 }));
  P.push(box(w, 0.16, d, 0x5d5a55, { y: 0.08, vary: 0.1 }));
  // Solid entrance steps at front doorway
  P.push(box(2.6, 0.14, 0.9, 0x76726b, { x: 0.2, y: 0.07, z: d / 2 + 0.45 }));

  // 4 grounded reinforced corner pillars + 1 interior support column — ALL 5 have exact solid colliders!
  for (const [px, pz, ph] of [
    [-w / 2, -d / 2, H], [w / 2, -d / 2, 2.2], [-w / 2, d / 2, H], [w / 2, d / 2, 2.4], [0.2, -0.3, H],
  ]) {
    P.push(box(0.46, ph, 0.46, colC, { x: px, y: ph / 2, z: pz }));
    walls.push({ x: px, z: pz, hx: 0.25, hz: 0.25, h: ph + 0.12 });
  }

  // Back wall: solid left full-height section + sturdy damaged right half-wall (both solid colliders!)
  P.push(box(4.8, H, t, conc, { x: -1.9, y: H / 2, z: -d / 2, vary: 0.1 }));
  P.push(box(3.8, 1.55, t, brick, { x: 2.4, y: 0.775, z: -d / 2, vary: 0.12 }));
  P.push(box(3.85, 0.14, t + 0.08, colC, { x: 2.4, y: 1.58, z: -d / 2 }));
  walls.push({ x: -1.9, z: -d / 2, hx: 2.45, hz: t / 2 + 0.08, h: H + 0.15 });
  walls.push({ x: 2.4, z: -d / 2, hx: 1.95, hz: t / 2 + 0.08, h: 1.62 });

  // Left wall: full height sturdy brick wall with a REAL framed breakable-glass window (was just
  // a painted dark recess with solid collision behind it — no actual glass, no actual gap)
  const winBot = 1.15, winH = 1.1, winTop = winBot + winH;
  P.push(box(t, H, 2.2, brick, { x: -w / 2, y: H / 2, z: -2.2, vary: 0.1 }));
  P.push(box(t, H, 1.25, brick, { x: -w / 2, y: H / 2, z: 2.5, vary: 0.1 }));
  P.push(box(t, winBot, 1.8, brick, { x: -w / 2, y: winBot / 2, z: 0.3 }));
  P.push(box(t, H - winTop, 1.8, brick, { x: -w / 2, y: winTop + (H - winTop) / 2, z: 0.3 }));
  P.push(box(t + 0.16, 0.14, 1.95, colC, { x: -w / 2, y: winBot, z: 0.3 }));
  P.push(box(t + 0.10, 0.14, 1.90, colC, { x: -w / 2, y: winTop, z: 0.3 }));
  windows.push({ x: -w / 2, y: winBot + winH / 2, z: 0.3, w: 1.78, h: winH, ry: Math.PI / 2, inX: 1, inZ: 0 });
  walls.push({ x: -w / 2, z: -2.2, hx: t / 2 + 0.08, hz: 1.1 + 0.03, h: H + 0.15 });
  walls.push({ x: -w / 2, z: 2.5, hx: t / 2 + 0.08, hz: 0.625 + 0.03, h: H + 0.15 });
  walls.push({ x: -w / 2, z: 0.3, hx: t / 2 + 0.08, hz: 0.9 + 0.02, h: winBot });
  walls.push({ x: -w / 2, z: 0.3, hx: t / 2 + 0.08, hz: 0.9 + 0.02, minY: winTop, h: H + 0.15, isCeiling: true });

  // Right wall: grounded lower masonry wall (1.30m — jumpable!) + taller front corner (2.4m), 100% solid collider!
  P.push(box(t, 1.30, 4.6, conc, { x: w / 2, y: 0.65, z: -1.4, vary: 0.12 }));
  P.push(box(t + 0.06, 0.14, 4.65, colC, { x: w / 2, y: 1.33, z: -1.4 }));
  P.push(box(t, 2.4, 2.8, conc, { x: w / 2, y: 1.2, z: 2.3, vary: 0.1 }));
  walls.push({ x: w / 2, z: -1.4, hx: t / 2 + 0.08, hz: 2.35, h: 1.38 });
  walls.push({ x: w / 2, z: 2.3, hx: t / 2 + 0.08, hz: 1.45, h: 2.45 });

  // Front wall with wide solid framed entrance (opening x in [-1.1..1.5])
  P.push(box(3.2, H, t, conc, { x: -2.7, y: H / 2, z: d / 2, vary: 0.1 }));
  P.push(box(2.8, 2.4, t, conc, { x: 2.9, y: 1.2, z: d / 2, vary: 0.1 }));
  P.push(box(0.18, 2.5, t + 0.08, beamC, { x: -1.1, y: 1.25, z: d / 2 }));
  P.push(box(0.18, 2.4, t + 0.08, beamC, { x: 1.5, y: 1.2, z: d / 2 }));
  walls.push({ x: -2.7, z: d / 2, hx: 1.65, hz: t / 2 + 0.08, h: H + 0.15 });
  walls.push({ x: 2.9, z: d / 2, hx: 1.45, hz: t / 2 + 0.08, h: 2.45 });

  // Sturdy horizontal partial roof slab resting squarely ON the left wall, back wall, front-left wall & center column!
  P.push(box(4.8, 0.22, d + 0.3, 0x524f4a, { x: -2.0, y: H + 0.11, vary: 0.08 }));
  P.push(box(4.95, 0.14, 0.24, colC, { x: -2.0, y: H + 0.26, z: -d / 2 }));
  P.push(box(4.95, 0.14, 0.24, colC, { x: -2.0, y: H + 0.26, z: d / 2 }));
  for (const bz of [-2.4, -0.3, 1.8]) {
    P.push(box(4.6, 0.18, 0.18, beamC, { x: -2.0, y: H - 0.09, z: bz }));
  }

  // Grounded interior stone counter + brick rubble block against back-right wall (with solid colliders!)
  P.push(box(2.1, 0.92, 0.8, 0x6d6860, { x: 2.6, y: 0.54, z: -2.7 }));
  walls.push({ x: 2.6, z: -2.7, hx: 1.08, hz: 0.44, h: 1.02 });
  P.push(box(1.1, 0.65, 1.0, brick, { x: 3.1, y: 0.4, z: -0.6, vary: 0.15 }));
  walls.push({ x: 3.1, z: -0.6, hx: 0.58, hz: 0.52, h: 0.74 });

  const ceilings = [
    { x: -2.0, z: 0, hx: 2.45, hz: d / 2 + 0.18, minY: H - 0.12, h: H + 0.30 },
  ];
  const floors = [
    { x: 0, z: 0, hx: w / 2, hz: d / 2, y: 0.16 },
    { x: 0.2, z: d / 2 + 0.45, hx: 1.3, hz: 0.45, y: 0.14 },
  ];

  const doorSlots = [{ x: 0.2, z: d / 2, y: 0.16, w: 1.45, h: 2.20, ry: 0, mode: 'ruin' }];
  return {
    parts: P,
    walls,
    ceilings,
    floors,
    windows,
    doorSlots,
    crates: [[-2.4, -2.0, 'green', 0.16], [2.4, 1.8, 'car', 0.16]],
    floor: floors[0],
    sleepSpots: [[-1.6, 0.6, 0.16]],
    nav: { hx: w / 2, hz: d / 2, doors: [{ out: [0.2, d / 2 + 1.35], in: [0.2, d / 2 - 1.45], y: 0.16 }], stairs: [] },
  };
}

function warehouseLayout() {
  const w = 14, d = 10, H = 4.4, t = 0.3;
  const steel = 0x5a6368, rust = 0x6f432c, conc = 0x7b7872, trim = 0x3b3d3e;
  const P = [];
  const windows = [];
  // Deep concrete foundation so warehouse never floats on hills
  P.push(box(w + 0.7, 3.6, d + 0.7, 0x65625d, { y: -1.8 }));
  P.push(box(w, 0.16, d, 0x5c5b58, { y: 0.08, vary: 0.08 }));
  // Back wall, carved with a real breakable-glass window (was a single blind solid box)
  const winBot = 1.3, winH = 1.3, winTop = winBot + winH;
  P.push(box(6, H, t, steel, { x: -4, y: H / 2, z: -d / 2, vary: 0.1 }));
  P.push(box(6, H, t, steel, { x: 4, y: H / 2, z: -d / 2, vary: 0.1 }));
  P.push(box(2.0, winBot, t, steel, { x: 0, y: winBot / 2, z: -d / 2 }));
  P.push(box(2.0, H - winTop, t, steel, { x: 0, y: winTop + (H - winTop) / 2, z: -d / 2 }));
  P.push(box(2.16, 0.10, t + 0.16, trim, { x: 0, y: winBot, z: -d / 2 }));
  P.push(box(2.10, 0.10, t + 0.10, trim, { x: 0, y: winTop, z: -d / 2 }));
  windows.push({ x: 0, y: winBot + winH / 2, z: -d / 2, w: 1.96, h: winH, ry: 0, inX: 0, inZ: 1 });
  P.push(box(t, H, d, steel, { x: -w / 2, y: H / 2, vary: 0.1 }));
  P.push(box(t, 2.4, 5.5, conc, { x: w / 2, y: 1.2, z: -2.0, vary: 0.12 }));
  P.push(box(t, H, 3.6, rust, { x: w / 2, y: H / 2, z: 3.2, vary: 0.12 }));
  P.push(box(4.6, H, t, steel, { x: -4.7, y: H / 2, z: d / 2, vary: 0.1 }));
  P.push(box(4.6, H, t, rust, { x: 4.7, y: H / 2, z: d / 2, vary: 0.1 }));
  // Door header lintel across wide warehouse bay
  P.push(box(5.0, 0.65, t + 0.1, trim, { x: 0, y: H - 0.32, z: d / 2 }));
  // Supported flat corrugated roof resting solidly on steel I-beams & columns + roof ribs & fascia trim!
  P.push(box(9.2, 0.24, d + 0.6, rust, { x: -2.5, y: H + 0.12, vary: 0.12 }));
  for (let rx = -6.8; rx <= 1.8; rx += 1.45) {
    P.push(box(0.14, 0.10, d + 0.56, trim, { x: rx, y: H + 0.28 }));
  }
  P.push(box(9.35, 0.18, 0.16, trim, { x: -2.5, y: H + 0.20, z: -d / 2 - 0.30 }));
  P.push(box(9.35, 0.18, 0.16, trim, { x: -2.5, y: H + 0.20, z:  d / 2 + 0.30 }));
  for (const bz of [-3.2, 0, 3.2]) P.push(box(w, 0.22, 0.24, trim, { y: H - 0.11, z: bz }));
  const cols = [[-4, -2.5], [-4, 2.5], [2.2, -2.5], [2.2, 2.5], [-w / 2, -d / 2], [-w / 2, d / 2], [w / 2, -d / 2], [w / 2, d / 2]];
  for (const [bx, bz] of cols) P.push(box(0.36, H, 0.36, trim, { x: bx, y: H / 2, z: bz }));
  P.push(box(2.4, 2.2, 1.2, 0x6e4b2e, { x: -5.2, y: 1.18, z: -3.2 }));
  P.push(box(1.8, 1.4, 1.2, 0x3e523a, { x: -5.4, y: 0.78, z: 2.2 }));
  const walls = [
    { x: -4, z: -d / 2, hx: 3 + 0.03, hz: 0.22, h: H + 0.18 },
    { x: 4, z: -d / 2, hx: 3 + 0.03, hz: 0.22, h: H + 0.18 },
    { x: 0, z: -d / 2, hx: 1.0 + 0.02, hz: 0.22, h: winBot },
    { x: 0, z: -d / 2, hx: 1.0 + 0.02, hz: 0.22, minY: winTop, h: H + 0.18, isCeiling: true },
    { x: -w / 2, z: 0, hx: 0.22, hz: d / 2 + 0.05, h: H + 0.18 },
    { x: w / 2, z: -2.0, hx: 0.22, hz: 2.8, h: 2.45 },
    { x: w / 2, z: 3.2, hx: 0.22, hz: 1.85, h: H + 0.18 },
    { x: -4.7, z: d / 2, hx: 2.35, hz: 0.22, h: H + 0.18 },
    { x: 4.7, z: d / 2, hx: 2.35, hz: 0.22, h: H + 0.18 },
    { x: 0, z: d / 2, hx: 2.5, hz: 0.22, minY: H - 0.65, h: H + 0.18, isCeiling: true },
    { x: -5.2, z: -3.2, hx: 1.22, hz: 0.62, h: 2.30 },
    { x: -5.4, z: 2.2, hx: 0.92, hz: 0.62, h: 1.50 },
    ...cols.map(([x, z]) => ({ x, z, hx: 0.22, hz: 0.22, h: H + 0.1 })),
  ];
  const ceilings = [
    { x: -2.5, z: 0, hx: 4.68, hz: d / 2 + 0.35, minY: H - 0.12, h: H + 0.34 },
  ];
  return { parts: P, walls, ceilings, windows, crates: [[-2.4, -3.5, 'green', 0.16], [3.6, 3.2, 'green', 0.16], [-1.8, 2.8, 'car', 0.16]], floor: { hx: w / 2, hz: d / 2, y: 0.16 }, sleepSpots: [[1.0, -2.5, 0.16]], nav: { hx: w / 2, hz: d / 2, doors: [{ out: [0, d / 2 + 1.45], in: [0, d / 2 - 1.7], y: 0.16 }], stairs: [] } };
}

// Huge 3-Story Multi-Floor Building (Ground 0.16m -> Floor 2 at 3.6m -> Top Roof Floor at 7.2m)
// Professional 12-step solid concrete staircases with handrails & realistic stand/crouch/prone underside clearance!
// Green Crates on Ground & 2nd floor, RED High-Tier Crate on Top Floor!
function megaLayout(rng) {
  const w = 16, d = 12, fh = 3.6, ry = fh * 2, t = 0.3;
  const conc = [0x828588, 0x7a7d79, 0x8b8378][Math.floor(rng() * 3)];
  const trim = 0x4c5156, dark = 0x2a2d30, stairC = 0x6f7478, nosingC = 0x3b4045, railC = 0x2f353b;
  const P = [];
  const floors = [];
  const ceilings = [];
  const walls = [];

  // Deep foundation + Ground floor slab
  P.push(box(w + 0.8, 3.2, d + 0.8, 0x5c5b58, { y: -1.6 }));
  P.push(box(w, 0.16, d, 0x62625e, { y: 0.08, vary: 0.08 }));
  floors.push({ x: 0, z: 0, hx: w / 2, hz: d / 2, y: 0.16 });

  // Outer Perimeter Structural Columns (full height ry + 1.4m) — ALL 8 columns have exact solid colliders!
  for (const cx of [-7.7, -2.6, 2.6, 7.7]) {
    for (const cz of [-5.7, 5.7]) {
      P.push(box(0.55, ry + 1.4, 0.55, trim, { x: cx, y: (ry + 1.4) / 2, z: cz }));
      walls.push({ x: cx, z: cz, hx: 0.29, hz: 0.29, h: ry + 1.42 });
    }
  }

  // v1.7.0: Story 1 & Story 2 outer walls with REAL open carved window bays + breakable glass & sunbeams!
  const windows = [];
  for (let fl = 0; fl < 2; fl++) {
    const by = fl * fh;
    const wb = 1.15, wh = 1.45, wt = wb + wh; // window opening y in [by+1.15 .. by+2.60]
    // Front & Back carved walls (windows at x=-5.2 and x=+5.2, width 2.6)
    for (const sideZ of [-d / 2, d / 2]) {
      const isFront = sideZ > 0;
      const inZ = isFront ? -1 : 1;
      P.push(box(1.5, fh, t, conc, { x: -7.25, y: by + fh / 2, z: sideZ, vary: 0.12 }));
      P.push(box(1.5, fh, t, conc, { x:  7.25, y: by + fh / 2, z: sideZ, vary: 0.12 }));
      if (isFront) {
        P.push(box(1.5, fh, t, conc, { x: -3.15, y: by + fh / 2, z: sideZ, vary: 0.12 }));
        P.push(box(1.5, fh, t, conc, { x:  3.15, y: by + fh / 2, z: sideZ, vary: 0.12 }));
      } else {
        P.push(box(7.8, fh, t, conc, { x: 0, y: by + fh / 2, z: sideZ, vary: 0.12 }));
      }
      for (const wx of [-5.2, 5.2]) {
        P.push(box(2.6, wb, t, conc, { x: wx, y: by + wb / 2, z: sideZ, vary: 0.10 }));
        P.push(box(2.6, fh - wt, t, conc, { x: wx, y: by + wt + (fh - wt) / 2, z: sideZ, vary: 0.10 }));
        P.push(box(2.74, 0.12, t + 0.14, trim, { x: wx, y: by + wb, z: sideZ }));
        P.push(box(2.70, 0.12, t + 0.10, trim, { x: wx, y: by + wt, z: sideZ }));
        windows.push({ x: wx, y: by + wb + wh / 2, z: sideZ, w: 2.56, h: wh, ry: 0, inX: 0, inZ });
      }
    }
    // Left & Right carved walls (windows at z=-2.6 and z=+2.6, width 2.4)
    for (const sideX of [-w / 2, w / 2]) {
      const inX = sideX < 0 ? 1 : -1;
      P.push(box(t, fh, 2.2, conc, { x: sideX, y: by + fh / 2, z: -4.9, vary: 0.12 }));
      P.push(box(t, fh, 2.8, conc, { x: sideX, y: by + fh / 2, z:  0.0, vary: 0.12 }));
      P.push(box(t, fh, 2.2, conc, { x: sideX, y: by + fh / 2, z:  4.9, vary: 0.12 }));
      for (const wz of [-2.6, 2.6]) {
        P.push(box(t, wb, 2.4, conc, { x: sideX, y: by + wb / 2, z: wz, vary: 0.10 }));
        P.push(box(t, fh - wt, 2.4, conc, { x: sideX, y: by + wt + (fh - wt) / 2, z: wz, vary: 0.10 }));
        P.push(box(t + 0.14, 0.12, 2.54, trim, { x: sideX, y: by + wb, z: wz }));
        P.push(box(t + 0.10, 0.12, 2.50, trim, { x: sideX, y: by + wt, z: wz }));
        windows.push({ x: sideX, y: by + wb + wh / 2, z: wz, w: 2.36, h: wh, ry: Math.PI / 2, inX, inZ: 0 });
      }
    }
    if (fl === 1) {
      P.push(box(4.8, 1.0, t, trim, { x: 0, y: by + 0.5, z: d / 2 }));
    } else {
      P.push(box(5.0, 0.6, t + 0.1, trim, { x: 0, y: by + fh - 0.3, z: d / 2 }));
    }
  }

  // Floor 2 slab (y = 3.6): leaves right stairwell open (x in [4.2..8.0], z in [-3.2..+6.0])
  P.push(box(12.2, 0.24, d, 0x6b6c6a, { x: -1.9, y: fh - 0.12, vary: 0.08 }));
  P.push(box(3.8, 0.24, 2.8, 0x6b6c6a, { x: 6.1, y: fh - 0.12, z: -4.6 }));
  floors.push({ x: -1.9, z: 0, hx: 6.1, hz: d / 2, y: fh });
  floors.push({ x: 6.1, z: -4.6, hx: 1.9, hz: 1.4, y: fh });
  ceilings.push({ x: -1.9, z: 0, hx: 6.1, hz: d / 2, minY: fh - 0.26, h: fh });
  ceilings.push({ x: 6.1, z: -4.6, hx: 1.9, hz: 1.4, minY: fh - 0.26, h: fh });

  // Floor 3 / Top Roof slab (y = 7.2): leaves left stairwell open (x in [-8.0..-4.2], z in [-6.0..+3.2])
  P.push(box(12.2, 0.26, d, 0x646668, { x: 1.9, y: ry - 0.13, vary: 0.1 }));
  P.push(box(3.8, 0.26, 2.8, 0x646668, { x: -6.1, y: ry - 0.13, z: 4.6 }));
  floors.push({ x: 1.9, z: 0, hx: 6.1, hz: d / 2, y: ry });
  floors.push({ x: -6.1, z: 4.6, hx: 1.9, hz: 1.4, y: ry });
  ceilings.push({ x: 1.9, z: 0, hx: 6.1, hz: d / 2, minY: ry - 0.28, h: ry });
  ceilings.push({ x: -6.1, z: 4.6, hx: 1.9, hz: 1.4, minY: ry - 0.28, h: ry });

  // Helper: Build a professional 12-step monolithic staircase with concrete stringers, anti-slip nosing,
  // steel safety handrail, ZERO landing gaps, and true 3D stance-aware underside step colliders!
  const addProStaircase = (sx, baseY, startZ, dirZ, railSideX) => {
    const steps = 12;
    const rise = fh / steps; // 0.30m per step (smooth climb in stand/crouch/prone!)
    const run = 0.56;        // 12 * 0.56 = 6.72m -> joins landing cleanly with 0.00m gap!
    const stairW = 3.16;
    const midZ = startZ + dirZ * (run * (steps - 1) * 0.5);
    const spanZ = run * steps;
    const slopeAng = Math.atan2(fh, spanZ);
    const diagLen = Math.hypot(fh, spanZ);

    for (let i = 0; i < steps; i++) {
      const sy = baseY + (i + 1) * rise;
      const sz = startZ + dirZ * (i * run);
      const thick = i === 0 ? rise : 0.34;
      const minY = i === 0 ? baseY : sy - thick;
      // Solid concrete step + dark front anti-slip nosing lip
      P.push(box(stairW, thick, run + 0.04, stairC, { x: sx, y: sy - thick * 0.5, z: sz, vary: 0.06 }));
      P.push(box(stairW + 0.02, 0.045, 0.07, nosingC, { x: sx, y: sy - 0.015, z: sz - dirZ * (run * 0.46) }));
      // Walkable tread top
      floors.push({ x: sx, z: sz, hx: stairW * 0.5, hz: run * 0.54, y: sy });
      // True 3D physical step collider: blocks standing/crouching/proning underneath at exact real head height!
      walls.push({ x: sx, z: sz, hx: stairW * 0.5, hz: run * 0.50, minY, h: sy, isCeiling: true, isStairStep: true });
    }

    // Sloped concrete side stringer beams & sleek steel safety handrail on the open inner side
    const innerX = sx + railSideX * (stairW * 0.5 + 0.06);
    const outerX = sx - railSideX * (stairW * 0.5 + 0.04);
    const pitchX = dirZ < 0 ? slopeAng : -slopeAng;
    P.push(box(0.14, 0.34, diagLen + 0.2, trim, { x: innerX, y: baseY + fh * 0.5 - 0.14, z: midZ, rx: pitchX }));
    P.push(box(0.10, 0.30, diagLen + 0.15, trim, { x: outerX, y: baseY + fh * 0.5 - 0.14, z: midZ, rx: pitchX }));
    // Handrail bar + 4 vertical balusters along open inner edge
    P.push(box(0.08, 0.08, diagLen + 0.25, railC, { x: innerX, y: baseY + fh * 0.5 + 0.88, z: midZ, rx: pitchX }));
    for (let k = 0; k < 4; k++) {
      const f = k / 3;
      const pz = startZ + dirZ * (f * (steps - 1) * run);
      const py = baseY + (0.5 + f * (steps - 1)) * rise;
      P.push(box(0.07, 0.94, 0.07, railC, { x: innerX, y: py + 0.47, z: pz }));
    }
    // Upper stairwell safety guardrail preventing accidental drops along the open floor edge
    const railEdgeX = railSideX < 0 ? 4.28 : -4.28;
    const guardMidZ = dirZ < 0 ? 1.35 : -1.35;
    const guardLen = 8.9;
    P.push(box(0.10, 0.08, guardLen, railC, { x: railEdgeX, y: baseY + fh + 0.95, z: guardMidZ }));
    P.push(box(0.10, 0.06, guardLen, railC, { x: railEdgeX, y: baseY + fh + 0.50, z: guardMidZ }));
    for (let p = -4.0; p <= 4.0; p += 2.0) {
      P.push(box(0.08, 1.0, 0.08, railC, { x: railEdgeX, y: baseY + fh + 0.50, z: guardMidZ + p }));
    }
    walls.push({ x: railEdgeX, z: guardMidZ, hx: 0.10, hz: guardLen * 0.5, minY: baseY + fh, h: baseY + fh + 1.02 });
  };

  // Staircase 1 (Ground -> Floor 2): right side x=6.1, z=+3.24 -> -2.92 (joins Floor 2 landing at z=-3.20 seamlessly!)
  addProStaircase(6.1, 0, 3.24, -1, -1);
  // Staircase 2 (Floor 2 -> Rooftop): left side x=-6.1, z=-3.24 -> +2.92 (joins Rooftop landing at z=+3.20 seamlessly!)
  addProStaircase(-6.1, fh, -3.24, 1, 1);

  // Rooftop low parapet walls + SOLID mechanical room & tall steel radio mast!
  P.push(box(w, 1.15, t, trim, { y: ry + 0.57, z: -d / 2 }));
  P.push(box(w, 1.15, t, trim, { y: ry + 0.57, z: d / 2 }));
  P.push(box(t, 1.15, d, trim, { x: -w / 2, y: ry + 0.57 }));
  P.push(box(t, 1.15, d, trim, { x: w / 2, y: ry + 0.57 }));

  // Rooftop mechanical room (under radio mast) with solid walls, solid roof & steel radio mast!
  P.push(box(3.8, 2.6, 3.2, 0x52575c, { x: 5.2, y: ry + 1.3, z: -3.4, vary: 0.08 }));
  P.push(box(3.96, 0.18, 3.36, trim, { x: 5.2, y: ry + 2.62, z: -3.4 }));
  P.push(box(1.1, 1.9, 0.12, dark, { x: 3.3, y: ry + 1.0, z: -3.4, ry: Math.PI / 2 })); // steel maintenance door panel
  P.push(part(new THREE.CylinderGeometry(0.14, 0.22, 6.2, 8), 0x8b3a2e, { x: 5.2, y: ry + 5.7, z: -3.4 }));
  P.push(box(1.8, 0.1, 0.1, 0xcc4433, { x: 5.2, y: ry + 7.7, z: -3.4 }));
  P.push(box(0.35, 0.35, 0.35, 0xff2222, { x: 5.2, y: ry + 8.8, z: -3.4 }));

  // Per-floor exterior wall colliders, carved to match every window bay above (sill 0..wb +
  // lintel wt..fh, nothing solid in between) so broken glass is actually walkable/shootable
  // through instead of hiding a full-height "ghost" slab behind it — mirrors the visual P.push
  // loop above segment-for-segment instead of the old single full-span-per-side solid box.
  for (let fl = 0; fl < 2; fl++) {
    const by = fl * fh;
    const wb = 1.15, wh = 1.45, wt = wb + wh;
    walls.push(
      { x: -7.25, z: -d / 2, hx: 0.75 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh },
      { x: 7.25, z: -d / 2, hx: 0.75 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh },
      { x: -7.25, z: d / 2, hx: 0.75 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh },
      { x: 7.25, z: d / 2, hx: 0.75 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh },
      { x: 0, z: -d / 2, hx: 3.9 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh }, // back center infill (no door)
      { x: -3.15, z: d / 2, hx: 0.75 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh }, // front mid, left of door/stairwell
      { x: 3.15, z: d / 2, hx: 0.75 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + fh },  // front mid, right of door/stairwell
    );
    for (const sideZ of [-d / 2, d / 2]) {
      for (const wx of [-5.2, 5.2]) {
        walls.push(
          { x: wx, z: sideZ, hx: 1.3 + 0.02, hz: t / 2 + 0.05, minY: by, h: by + wb },
          { x: wx, z: sideZ, hx: 1.3 + 0.02, hz: t / 2 + 0.05, minY: by + wt, h: by + fh, isCeiling: true },
        );
      }
    }
    for (const sideX of [-w / 2, w / 2]) {
      walls.push(
        { x: sideX, z: -4.9, hx: t / 2 + 0.05, hz: 1.1 + 0.02, minY: by, h: by + fh },
        { x: sideX, z: 0.0, hx: t / 2 + 0.05, hz: 1.4 + 0.02, minY: by, h: by + fh },
        { x: sideX, z: 4.9, hx: t / 2 + 0.05, hz: 1.1 + 0.02, minY: by, h: by + fh },
      );
      for (const wz of [-2.6, 2.6]) {
        walls.push(
          { x: sideX, z: wz, hx: t / 2 + 0.05, hz: 1.2 + 0.02, minY: by, h: by + wb },
          { x: sideX, z: wz, hx: t / 2 + 0.05, hz: 1.2 + 0.02, minY: by + wt, h: by + fh, isCeiling: true },
        );
      }
    }
  }
  // Rooftop parapet band (ry..ry+1.18) — solid full-width, no windows up here — plus the
  // front door/balcony/parapet center strip & mechanical room (all height-exact, no ghost walls).
  walls.push(
    { x: 0, z: -d / 2, hx: w / 2 + 0.02, hz: t / 2 + 0.05, minY: ry, h: ry + 1.18 },
    { x: -w / 2, z: 0, hx: t / 2 + 0.05, hz: d / 2 + 0.02, minY: ry, h: ry + 1.18 },
    { x: w / 2, z: 0, hx: t / 2 + 0.05, hz: d / 2 + 0.02, minY: ry, h: ry + 1.18 },
    { x: -5.2, z: d / 2, hx: 2.8, hz: t / 2 + 0.05, minY: ry, h: ry + 1.18 },
    { x: 5.2, z: d / 2, hx: 2.8, hz: t / 2 + 0.05, minY: ry, h: ry + 1.18 },
    { x: 0, z: d / 2, hx: 2.45, hz: 0.22, minY: fh - 0.62, h: fh, isCeiling: true }, // Ground doorway lintel
    { x: 0, z: d / 2, hx: 2.45, hz: 0.22, minY: fh, h: fh + 1.05 },                  // Floor 2 balcony rail
    { x: 0, z: d / 2, hx: 2.45, hz: 0.22, minY: ry, h: ry + 1.18 },                  // Rooftop front parapet
    // Rooftop mechanical room under radio mast — 100% REAL solid walls on rooftop (ZERO ghost wall!)
    { x: 5.2, z: -3.4, hx: 1.92, hz: 1.62, minY: ry - 0.05, h: ry + 2.70, isCeiling: true },
    { x: 5.2, z: -3.4, hx: 0.24, hz: 0.24, minY: ry + 2.65, h: ry + 9.0 }            // Solid radio mast column
  );
  floors.push({ x: 5.2, z: -3.4, hx: 1.92, hz: 1.62, y: ry + 2.70 }); // Walkable roof of mechanical shack!

  // Green medium crates on Ground & 2nd floor, RED powerful high-loot crate on Top Roof!
  const crates = [
    [-4.5, -2.5, 'green', 0.16],
    [1.8, -3.5, 'green', fh],
    [1.6, 1.2, 'red', ry],
  ];
  const sleepSpots = [
    [-1.2, -3.5, 0.16],
    [-0.5, 2.2, fh],
    [0.5, -2.4, ry],
  ];
  return {
    parts: P, walls, floors, ceilings, windows, crates, sleepSpots,
    nav: {
      hx: w / 2, hz: d / 2,
      doors: [{ out: [0, d / 2 + 1.6], in: [0, d / 2 - 1.8], y: 0.16 }],
      stairs: [
        { fromY: 0.16, toY: fh, bot: [6.1, 4.45], mid: [6.1, 0.15], top: [6.1, -4.35] },
        { fromY: fh, toY: ry, bot: [-6.1, -4.45], mid: [-6.1, -0.15], top: [-6.1, 4.35] },
      ],
    },
  };
}

function wreckGeo(seed) {
  const c = [0x5d3528, 0x454a4d, 0x644732, 0x3a3d38][seed % 4];
  const P = [
    box(1.85, 0.58, 4.1, c, { y: 0.55, jit: 0.06, seed, vary: 0.22 }),
    box(1.62, 0.52, 1.9, c, { y: 1.05, z: -0.2, rz: 0.08, jit: 0.05, seed: seed + 1, vary: 0.2 }),
    box(1.5, 0.38, 1.7, 0x161a1d, { y: 1.05, z: -0.2, rz: 0.08 }),
    box(1.75, 0.16, 0.2, 0x2a2a2a, { y: 0.35, z: 2.1 }),
    box(1.75, 0.16, 0.2, 0x2a2a2a, { y: 0.35, z: -2.1 }),
  ];
  for (const [wx, wz] of [[-0.95, 1.25], [0.95, 1.25], [-0.95, -1.25], [0.95, -1.25]]) {
    P.push(part(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10), 0x1e1e1e, { x: wx, y: 0.32, z: wz, rz: Math.PI / 2 }));
  }
  return mergeGeometries(P);
}

export class Props {
  constructor(G) {
    this.G = G;
    this.scene = G.scene; this.terrain = G.terrain; this.grid = G.grid;
    this.wind = { value: 0 };
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = this.wind;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float sw = max(position.y - 2.2, 0.0);
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 ip = vec2(0.0);
        #endif
        transformed.x += sin(uWind*1.3 + ip.x*0.2 + ip.y*0.1 + position.y*0.4) * sw * 0.035;
        transformed.z += cos(uWind*1.1 + ip.y*0.2) * sw * 0.025;`);
    };
    this.plainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.oreMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.48 });
    this.trees = []; this.rocks = []; this.ores = []; this.fish = []; this.bushes = []; this.crates = []; this.bags = []; this.corpses = []; this.drops = [];
    this.doors = [];
    this.fuelPumps = [];
    this.heldFuelPump = null;
    this._doorWoodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 });
    this._doorIronMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.62 });
    this._hoseMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85, metalness: 0.12 });
    this._nozzleMat = new THREE.MeshStandardMaterial({ color: 0x252b33, roughness: 0.45, metalness: 0.6 });
    this._nozzleTipMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });
    this._choppedIds = new Set(); this._minedIds = new Set(); this._minedOreIds = new Set();
    this.sleepSpots = [];
    this.falling = [];
    this.cellMeshes = [];
    this._m = new THREE.Matrix4(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  build(seed, save) {
    const t = this.terrain, rng = mulberry32(seed + 1234);
    const spawn = this.G.spawnPoint;
    t.clearZones.push({ x: spawn.x, z: spawn.z, r: 6 });
    this.treeGeos = [pineGeo(1), oakGeo(2), birchGeo(3), deadGeo(4), snowPineGeo(5), cactusGeo(6)];
    this.rockGeos = [rockGeo(0), rockGeo(1), rockGeo(2)];
    this.oreGeos = [underwaterOreGeo(0), underwaterOreGeo(1), underwaterOreGeo(2)];
    this.bushGeo = bushGeo();
    const valid = (x, z, roadM, clearM) => {
      if (Math.abs(x) > LIMIT || Math.abs(z) > LIMIT) return null;
      const h = t.getHeight(x, z);
      if (h < WATER + 0.8) return null;
      if (t.roadDist(x, z) < roadM) return null;
      if (!t.isClear(x, z, clearM)) return null;
      return h;
    };
    // trees & cacti matched to Forest / Snow / Desert biomes
    for (let i = 0; i < 11000 && this.trees.length < 2600; i++) {
      const x = (rng() - 0.5) * 2 * HALF, z = (rng() - 0.5) * 2 * HALF;
      const biome = t.biomeAt(x, z);
      if (biome === 'desert') {
        if (rng() > 0.22) continue; // sparse cacti & deadwood in desert
      } else {
        const f = t.n1(x * 0.004 + 100, z * 0.004);
        if (rng() > smoothstep(-0.25, 0.35, f) * 0.85 + 0.05) continue;
      }
      const h = valid(x, z, 8, 3);
      if (h === null || h > 58 || t.slope(x, z) > 1.0) continue;
      let type;
      if (biome === 'snow') type = rng() < 0.88 ? 4 : 3;
      else if (biome === 'desert') type = rng() < 0.78 ? 5 : 3;
      else {
        type = h > 25 ? (rng() < 0.85 ? 0 : 2) : [0, 1, 1, 2][Math.floor(rng() * 4)];
        if (rng() < 0.06) type = 3;
      }
      const s = biome === 'desert' ? (0.75 + rng() * 0.5) : (0.8 + rng() * 0.6);
      this.trees.push({ kind: 'tree', id: this.trees.length, type, x, z, y: h - 0.15, s, rot: rng() * 6.28, hp: 100 * s, alive: true });
    }
    // rocks
    for (let i = 0; i < 4000 && this.rocks.length < 750; i++) {
      const x = (rng() - 0.5) * 2 * HALF, z = (rng() - 0.5) * 2 * HALF;
      const h = valid(x, z, 7, 3);
      if (h === null) continue;
      const s = 0.5 + rng() * rng() * 1.8;
      this.rocks.push({ kind: 'rock', id: this.rocks.length, type: Math.floor(rng() * 3), x, z, y: h - 0.25 * s, s, rot: rng() * 6.28, hp: 120 * s, alive: true });
    }
    // bushes (skip deep snow and reduce in desert)
    for (let i = 0; i < 4000 && this.bushes.length < 800; i++) {
      const x = (rng() - 0.5) * 2 * HALF, z = (rng() - 0.5) * 2 * HALF;
      const biome = t.biomeAt(x, z);
      if (biome === 'snow' || (biome === 'desert' && rng() < 0.7)) continue;
      const h = valid(x, z, 6, 2);
      if (h === null || h > 40) continue;
      this.bushes.push({ kind: 'bush', id: this.bushes.length, x, z, y: h - 0.05, s: 0.8 + rng() * 0.5, rot: rng() * 6.28, harvested: -1 });
    }
    // Deep Underwater Resources: Coal (0), Iron (1), and Gold (2) veins resting on deep lake/river beds!
    const oreNames = ['coal', 'iron', 'gold'];
    const oreLabels = ['⬛ فحم مغمور', '⛓️ خام الحديد المغمور', '🪙 خام الذهب المغمور'];
    for (let i = 0; i < 6500 && this.ores.length < 300; i++) {
      const x = (rng() - 0.5) * 2 * (LIMIT - 12);
      const z = (rng() - 0.5) * 2 * (LIMIT - 12);
      const h = t.getHeight(x, z);
      const depth = WATER - h;
      if (depth < 1.45 || depth > 18) continue;
      // Deeper water spawns richer Iron & rare Gold veins!
      const roll = rng();
      let type = 0; // coal
      if (depth >= 3.0 && roll > 0.62) type = 2;      // gold in deep water!
      else if (depth >= 2.0 && roll > 0.30) type = 1; // iron in medium-deep water
      else if (roll > 0.52) type = 1;
      const s = 0.78 + rng() * 0.65;
      this.ores.push({
        kind: 'ore',
        id: this.ores.length,
        type,
        oreItem: oreNames[type],
        label: oreLabels[type],
        x, z, y: h - 0.18 * s,
        s, rot: rng() * 6.28,
        hp: (type === 2 ? 95 : type === 1 ? 80 : 65) * s,
        alive: true,
      });
    }
    if (save) {
      for (const id of save.chopped || []) if (this.trees[id]) { this.trees[id].alive = false; this._choppedIds.add(id); }
      for (const id of save.mined || []) if (this.rocks[id]) { this.rocks[id].alive = false; this._minedIds.add(id); }
      for (const id of save.minedOres || []) if (this.ores[id]) { this.ores[id].alive = false; this._minedOreIds.add(id); }
    }
    this._instance(this.trees, this.treeGeos, this.mat, true);
    this._instance(this.rocks, this.rockGeos, this.plainMat, true);
    this._instance(this.ores, this.oreGeos, this.oreMat, false);
    this._instance(this.bushes.map(b => (b.type = 0, b)), [this.bushGeo], this.mat, false);
    for (const tr of this.trees) if (tr.alive) tr.col = this.grid.add({ kind: 'circle', x: tr.x, z: tr.z, r: 0.32 * tr.s + 0.05, minY: tr.y - 0.25, top: tr.y + 5.6 * tr.s, ref: tr });
    for (const r of this.rocks) if (r.alive) r.col = this.grid.add({ kind: 'circle', x: r.x, z: r.z, r: 0.92 * r.s, top: r.y + 0.92 * r.s, ref: r });
    for (const o of this.ores) if (o.alive) o.col = this.grid.add({ kind: 'circle', x: o.x, z: o.z, r: 0.85 * o.s, minY: o.y - 0.2, top: o.y + 0.95 * o.s, ref: o });
    for (const b of this.bushes) b.col = this.grid.add({ kind: 'circle', x: b.x, z: b.z, r: 0.7, solid: false, ref: b });

    // Live 3D Swimming Fish Schools in underwater basins!
    const fishSpecs = [
      { body: fishBodyGeo(0x52a8d8, 0x9cd8f5), tail: fishTailGeo(0x9cd8f5) }, // silver-blue river trout
      { body: fishBodyGeo(0xf08c2b, 0xffd27a), tail: fishTailGeo(0xffd27a) }, // golden koi/carp
      { body: fishBodyGeo(0x3ba886, 0x8be2c4), tail: fishTailGeo(0x8be2c4) }, // emerald bass
    ];
    const fishMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.18 });
    const frng = mulberry32(seed + 4444);
    for (let i = 0; i < 3200 && this.fish.length < 85; i++) {
      const fx = (frng() - 0.5) * 2 * (LIMIT - 16);
      const fz = (frng() - 0.5) * 2 * (LIMIT - 16);
      const gh = t.getHeight(fx, fz);
      const depth = WATER - gh;
      if (depth < 1.8) continue;
      const spec = fishSpecs[this.fish.length % fishSpecs.length];
      const grp = new THREE.Group();
      const bm = new THREE.Mesh(spec.body, fishMat);
      const tm = new THREE.Mesh(spec.tail, fishMat);
      tm.position.set(0, 0, 0.26);
      grp.add(bm, tm);
      const sc = 0.85 + frng() * 0.65;
      grp.scale.setScalar(sc);
      const fy = WATER - 0.65 - frng() * Math.min(depth - 1.15, 5.5);
      grp.position.set(fx, fy, fz);
      this.scene.add(grp);
      this.fish.push({
        kind: 'fish',
        id: this.fish.length,
        mesh: grp,
        tail: tm,
        homeX: fx, homeZ: fz,
        x: fx, y: fy, z: fz,
        baseY: fy,
        ang: frng() * Math.PI * 2,
        orbitR: 2.2 + frng() * 4.5,
        spd: 0.42 + frng() * 0.45,
        phase: frng() * Math.PI * 2,
        alive: true,
        respawnT: 0,
      });
    }

    // stumps
    this.stumps = new THREE.InstancedMesh(part(new THREE.CylinderGeometry(0.25, 0.32, 0.45, 7), 0x6b4c33, { y: 0.2 }), this.plainMat, 3000);
    this.stumps.count = 0; this.stumps.castShadow = true; this.stumps.receiveShadow = true;
    this.stumps.frustumCulled = false;
    this.scene.add(this.stumps);
    for (const tr of this.trees) if (!tr.alive) this._addStump(tr);

    // buildings (huge 3-story towers, houses, ruins, warehouses, station, military camp)
    const brng = mulberry32(seed + 999);
    for (const s of t.sites) {
      let lay;
      if (s.type === 'trader') continue;
      if (s.type === 'mega') lay = megaLayout(brng);
      else if (s.type === 'house') lay = houseLayout(brng);
      else if (s.type === 'ruin') lay = ruinLayout(brng);
      else if (s.type === 'warehouse') lay = warehouseLayout();
      else if (s.type === 'station') lay = stationLayout();
      else lay = campLayout();
      this._placeBuilding(s, lay);
    }
    // rusted wrecked cars & loot crates beside roads
    const wGeos = [wreckGeo(1), wreckGeo(2), wreckGeo(3), wreckGeo(4)];
    let wi = 0;
    for (const rp of t.roadPoints) {
      const side = brng() < 0.5 ? -1 : 1;
      if (brng() < 0.08) {
        const x = rp.x + rp.nx * side * 6.5, z = rp.z + rp.nz * side * 6.5;
        const h = t.getHeight(x, z);
        if (h > WATER + 0.8 && Math.hypot(x - spawn.x, z - spawn.z) > 15) {
          const m = new THREE.Mesh(wGeos[wi++ % wGeos.length], this.plainMat);
          const wyaw = rp.yaw + (brng() - 0.5) * 0.9;
          m.position.set(x, h - 0.05, z);
          m.rotation.y = wyaw;
          m.castShadow = true; m.receiveShadow = true;
          this.scene.add(m);
          this.grid.add({ kind: 'obb', x, z, hx: 0.96, hz: 2.1, cos: Math.cos(wyaw), sin: Math.sin(wyaw), top: h + 1.32, ref: { kind: 'wreck' } });
          if (brng() < 0.7) this._addCrate(x + rp.nx * side * 2.4, z + rp.nz * side * 2.4, brng() * 6.28, 'car');
          continue;
        }
      }
      if (brng() > 0.1) continue;
      const x = rp.x + rp.nx * side * 7, z = rp.z + rp.nz * side * 7;
      if (t.getHeight(x, z) < WATER + 0.5) continue;
      this._addCrate(x, z, brng() * 6.28, 'car');
    }
    if (save && save.lootedT) {
      for (const [id, rem] of save.lootedT) if (this.crates[id]) this._markLooted(this.crates[id], rem);
    } else if (save && save.looted) {
      for (const id of save.looted) if (this.crates[id]) this._markLooted(this.crates[id]);
    }
    if (save && save.bushes) for (const [id, d] of save.bushes) if (this.bushes[id]) this._setBush(this.bushes[id], false, d);
    if (save && save.corpses) {
      for (const cp of save.corpses) this.spawnCorpse(cp.x, cp.y, cp.z, cp.yaw || 0, cp.items || {}, cp.mag || {}, cp.dur || {});
    }
  }

  _instance(list, geos, mat, shadow) {
    const groups = new Map();
    for (const o of list) {
      const key = o.type * 1000 + cellOf(o.x, o.z);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const [key, arr] of groups) {
      const mesh = new THREE.InstancedMesh(geos[Math.floor(key / 1000)], mat, arr.length);
      arr.forEach((o, i) => {
        o.mesh = mesh; o.idx = i;
        q.setFromAxisAngle(up, o.rot); p.set(o.x, o.y, o.z); sc.setScalar(o.s);
        m.compose(p, q, sc);
        o.matrix = m.clone();
        mesh.setMatrixAt(i, o.alive === false ? this._zero : m);
        const v = 0.85 + hash2(o.id, o.type, 4) * 0.3;
        mesh.setColorAt(i, col.setRGB(v, v, v * (0.95 + hash2(o.id, 2, 2) * 0.1)));
      });
      const shOn = this.G.settings.shadows !== false && this.G.settings.shadows !== 'off' && this.G.settings.shadows !== 0;
      mesh.castShadow = shadow && shOn;
      mesh.receiveShadow = true;
      mesh.userData.canShadow = shadow;
      mesh.computeBoundingSphere();
      const ci = key % 1000;
      mesh.userData.cx = -HALF + (Math.floor(ci / NC) + 0.5) * CELL;
      mesh.userData.cz = -HALF + ((ci % NC) + 0.5) * CELL;
      this.scene.add(mesh);
      this.cellMeshes.push(mesh);
    }
  }

  applyShadows(enabled) {
    const on = !!enabled;
    for (const m of this.cellMeshes) {
      if (m.userData && m.userData.canShadow) m.castShadow = on;
      m.receiveShadow = true;
    }
    if (this.buildingMeshes) {
      for (const bm of this.buildingMeshes) {
        bm.castShadow = on;
        bm.receiveShadow = true;
      }
    }
  }

  _placeBuilding(s, lay) {
    const cos = Math.cos(s.rot), sin = Math.sin(s.rot);
    const rot = (x, z) => [x * cos + z * sin, -x * sin + z * cos];
    const odd = Math.round(s.rot / (Math.PI / 2)) % 2 !== 0;
    const geo = mergeGeometries(lay.parts);
    const mesh = new THREE.Mesh(geo, this.plainMat);
    mesh.position.set(s.x, s.h, s.z); mesh.rotation.y = s.rot;
    const shOn = this.G.settings.shadows !== false && this.G.settings.shadows !== 'off' && this.G.settings.shadows !== 0;
    mesh.castShadow = shOn; mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (!this.buildingMeshes) this.buildingMeshes = [];
    this.buildingMeshes.push(mesh);
    if (lay.nav) {
      if (!this.navBuildings) this.navBuildings = [];
      const doors = (lay.nav.doors || []).map((dr) => {
        const [ox, oz] = rot(dr.out[0], dr.out[1]);
        const [ix, iz] = rot(dr.in[0], dr.in[1]);
        return { outX: s.x + ox, outZ: s.z + oz, inX: s.x + ix, inZ: s.z + iz, y: s.h + (dr.y || 0.16) };
      });
      const stairs = (lay.nav.stairs || []).map((st) => {
        const [bx, bz] = rot(st.bot[0], st.bot[1]);
        const [mx, mz] = rot(st.mid[0], st.mid[1]);
        const [tx, tz] = rot(st.top[0], st.top[1]);
        return {
          fromY: s.h + st.fromY, toY: s.h + st.toY,
          botX: s.x + bx, botZ: s.z + bz,
          midX: s.x + mx, midZ: s.z + mz,
          topX: s.x + tx, topZ: s.z + tz,
        };
      });
      this.navBuildings.push({
        type: s.type,
        cx: s.x, cz: s.z, baseY: s.h,
        hx: odd ? lay.nav.hz : lay.nav.hx,
        hz: odd ? lay.nav.hx : lay.nav.hz,
        doors, stairs,
      });
    }
    for (const w of lay.walls) {
      const [x, z] = rot(w.x, w.z);
      const col = { kind: 'box', x: s.x + x, z: s.z + z, hx: odd ? w.hz : w.hx, hz: odd ? w.hx : w.hz, ref: { kind: 'building' } };
      if (w.h !== undefined) col.top = s.h + w.h;
      if (w.minY !== undefined) col.minY = s.h + w.minY;
      if (w.isCeiling) col.isCeiling = true;
      if (w.isStairStep) col.isStairStep = true;
      this.grid.add(col);
    }
    if (lay.ceilings) {
      for (const cl of lay.ceilings) {
        const [x, z] = rot(cl.x || 0, cl.z || 0);
        this.grid.add({
          kind: 'box', x: s.x + x, z: s.z + z,
          hx: odd ? cl.hz : cl.hx, hz: odd ? cl.hx : cl.hz,
          solid: true, isCeiling: true,
          minY: s.h + cl.minY, top: s.h + cl.h,
          ref: { kind: 'ceiling' },
        });
      }
    }
    const floors = lay.floors || (lay.floor ? [{ ...lay.floor, y: lay.floor.y !== undefined ? lay.floor.y : 0.14 }] : []);
    for (const fl of floors) {
      const [x, z] = rot(fl.x || 0, fl.z || 0);
      this.grid.add({
        kind: 'box', x: s.x + x, z: s.z + z,
        hx: odd ? fl.hz : fl.hx, hz: odd ? fl.hx : fl.hz,
        solid: false, top: s.h + fl.y, ref: { kind: 'floor' },
      });
    }
    for (const cr of lay.crates) {
      const [cx, cz, table, ly] = cr;
      const [x, z] = rot(cx, cz);
      const cy = ly !== undefined ? s.h + ly : s.h + (lay.floor && lay.floor.y !== undefined ? lay.floor.y : 0.14);
      this._addCrate(s.x + x, s.z + z, s.rot, table, cy);
    }
    if (lay.windows && this.G && this.G.events && this.G.events.registerGlassWindow) {
      for (const wn of lay.windows) {
        const [wx, wz] = rot(wn.x, wn.z);
        const [ix, iz] = rot(wn.inX || 0, wn.inZ || 0);
        this.G.events.registerGlassWindow(s.x + wx, s.h + wn.y, s.z + wz, wn.w, wn.h, s.rot + (wn.ry || 0), ix, iz);
      }
    }
    // World Building Doors: mix of intact Wood doors (destructible + HP %), intact Iron doors (indestructible), & broken splintered doors!
    if (lay.doorSlots) {
      for (let di = 0; di < lay.doorSlots.length; di++) {
        const ds = lay.doorSlots[di];
        const [dx, dz] = rot(ds.x, ds.z);
        const roll = hash2(Math.round(s.x + dx), Math.round(s.z + dz), 881 + di);
        let state = 'wood';
        if (ds.mode === 'ruin') {
          state = roll < 0.56 ? 'broken' : 'wood';
        } else if (ds.mode === 'station') {
          state = roll < 0.25 ? 'broken' : roll < 0.78 ? 'iron' : 'wood';
        } else {
          // Houses: ~42% wood door, ~28% reinforced iron door, ~30% broken door!
          state = roll < 0.30 ? 'broken' : roll < 0.72 ? 'wood' : 'iron';
        }
        if (state === 'broken') {
          this._spawnBrokenDoorDebris(s.x + dx, s.h + (ds.y || 0.14), s.z + dz, s.rot + (ds.ry || 0));
        } else {
          this.addDoor(s.x + dx, s.h + (ds.y || 0.14), s.z + dz, ds.w, ds.h, s.rot + (ds.ry || 0), state);
        }
      }
    }
    // Interactive Gas Station Fuel Pumps with live 3D rubber hose & nozzle!
    if (lay.fuelPumps) {
      for (const fp of lay.fuelPumps) {
        const [px, pz] = rot(fp.x, fp.z);
        const [ox, oz] = rot(fp.x + (fp.sideX || 0.44), fp.z);
        this.addFuelPump(s.x + px, s.h + (fp.y || 0.3), s.z + pz, s.x + ox, s.z + oz, s.rot);
      }
    }
    if (lay.sleepSpots) {
      for (const [sx, sz, sy] of lay.sleepSpots) {
        const [x, z] = rot(sx, sz);
        this.sleepSpots.push({ x: s.x + x, y: s.h + sy, z: s.z + z });
      }
    }
  }

  _spawnBrokenDoorDebris(x, y, z, rot) {
    // Visual splintered broken wooden door planks lying inside/beside an open broken doorway
    const parts = [
      box(0.65, 0.06, 0.28, 0x6b472a, { x: -0.25, y: 0.04, z: -0.55, ry: 0.42, vary: 0.12 }),
      box(0.58, 0.06, 0.24, 0x5c3c22, { x:  0.30, y: 0.04, z: -0.78, ry: -0.55, vary: 0.12 }),
      box(0.32, 0.05, 0.16, 0x4b311b, { x:  0.05, y: 0.03, z: -0.22, ry: 1.1, vary: 0.10 }),
    ];
    const m = new THREE.Mesh(mergeGeometries(parts), this._doorWoodMat);
    m.position.set(x, y, z);
    m.rotation.y = rot;
    m.receiveShadow = true;
    this.scene.add(m);
  }

  addDoor(x, y, z, w = 1.4, h = 2.16, rot = 0, mat = 'wood', opts = {}) {
    const isIron = mat === 'iron';
    const root = new THREE.Group();
    root.position.set(x, y, z);
    root.rotation.y = rot;

    // Hinge pivot sits at left doorway jamb (-w/2) so door swings realistically!
    const pivot = new THREE.Group();
    pivot.position.set(-w / 2, 0, 0);
    const leafGeo = buildDoorLeafGeo(w, h, isIron ? 'iron' : 'wood');
    const leaf = new THREE.Mesh(leafGeo, isIron ? this._doorIronMat : this._doorWoodMat);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    pivot.add(leaf);
    root.add(pivot);
    this.scene.add(root);
    if (this.G.engine) this.G.engine.applyToObject(root);

    const maxHp = isIron ? Infinity : (opts.maxHp || 160);
    const hp = isIron ? Infinity : (opts.hp !== undefined && Number.isFinite(opts.hp) ? opts.hp : maxHp);
    const door = {
      kind: 'door',
      id: this.doors.length,
      mat: isIron ? 'iron' : 'wood',
      indestructible: isIron,
      x, y, z, w, h, rot,
      hp, maxHp,
      open: false,
      broken: false,
      ang: 0,
      targetAng: 0,
      knocks: 0,
      lastKnockT: 0,
      shakeT: 0,
      _toastCd: 0,
      root, pivot, leaf,
      structRef: null,
      col: null,
    };
    door.col = this.grid.add({
      kind: 'obb',
      x, z,
      hx: w * 0.5,
      hz: 0.14,
      cos: Math.cos(rot),
      sin: Math.sin(rot),
      solid: true,
      minY: y - 0.1,
      top: y + h,
      ref: door,
    });
    this.doors.push(door);
    return door;
  }

  toggleDoor(door) {
    if (!door || door.broken) return false;
    door.open = !door.open;
    door.targetAng = door.open ? (Math.PI * 0.52) : 0;
    if (door.col) door.col.solid = !door.open;
    if (this.G.audio && this.G.audio.doorOpen) this.G.audio.doorOpen(door.indestructible, door.open);
    return true;
  }

  hitDoor(door, dmg = 14) {
    if (!door || door.broken || door.open) return false;
    const G = this.G;
    const p = G.player;
    const dist = p ? Math.hypot(door.x - p.pos.x, door.z - p.pos.z) : 999;
    const vol = Math.max(0.2, Math.min(1, 1 - dist / 34));

    door.knocks++;
    door.lastKnockT = performance.now ? performance.now() : Date.now();
    door.shakeT = 0.28;

    if (door.indestructible) {
      // Iron/Metal door NEVER breaks and NEVER shows HP % — only heavy metallic knocks & sparks!
      if (dist < 42 && G.audio && G.audio.doorKnock) G.audio.doorKnock(true, vol, door.x, door.y + 1.1, door.z);
      if (G.particles) G.particles.burst(door.x, door.y + 1.1, door.z, 0xfbbf24, 6, 3.2, 6, 0.35, 0.25);
      if (dist < 18 && door._toastCd <= 0 && G.ui) {
        door._toastCd = 2.8;
        G.ui.toast(`🔨 طرقات الزومبي على الباب الحديدي: ${door.knocks} (لا يُكسر)`);
      }
      return true;
    }

    // Wood door: takes damage & breaks at 0% HP!
    door.hp = Math.max(0, door.hp - dmg);
    if (door.structRef) door.structRef.hp = door.hp;
    if (dist < 42 && G.audio && G.audio.doorKnock) G.audio.doorKnock(false, vol, door.x, door.y + 1.1, door.z);
    if (G.particles) G.particles.wood(door.x, door.y + 1.0, door.z);

    if (door.hp <= 0) {
      door.broken = true;
      if (door.col) { door.col.disabled = true; this.grid.remove(door.col); door.col = null; }
      if (door.root) this.scene.remove(door.root);
      this._spawnBrokenDoorDebris(door.x, door.y, door.z, door.rot);
      if (door.structRef && G.structures) {
        const idx = G.structures.list.indexOf(door.structRef);
        if (idx >= 0) G.structures.list.splice(idx, 1);
      }
      if (dist < 50 && G.audio && G.audio.doorBreak) G.audio.doorBreak(door.x, door.y + 1.1, door.z);
      if (G.particles) G.particles.burst(door.x, door.y + 1.1, door.z, 0x8b623b, 18, 4.5, 8, 0.7, 0.45);
      if (dist < 24 && G.ui) G.ui.toast('💥 كسر الزومبي الباب الخشبي!');
      return true;
    }
    return true;
  }

  removeDoor(door) {
    if (!door) return;
    door.broken = true;
    if (door.col) { door.col.disabled = true; this.grid.remove(door.col); door.col = null; }
    if (door.root) this.scene.remove(door.root);
    const idx = this.doors.indexOf(door);
    if (idx >= 0) this.doors.splice(idx, 1);
  }

  // ----- Interactive Gas Station Fuel Pumps & Live 3D Rubber Hose -----
  addFuelPump(x, y, z, outX, outZ, rot = 0) {
    const hoseStart = new THREE.Vector3(outX, y + 1.15, outZ);
    const holsterPos = new THREE.Vector3(outX, y + 0.92, outZ);

    // 3D Fuel Nozzle (handle + metal spout)
    const nozzle = new THREE.Group();
    const nBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.22), this._nozzleMat);
    const nHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.07), this._nozzleMat);
    nHandle.position.set(0, -0.10, -0.06);
    nHandle.rotation.x = 0.28;
    const nSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 7), this._nozzleTipMat);
    nSpout.rotation.x = Math.PI / 2 - 0.25;
    nSpout.position.set(0, 0.01, 0.20);
    nozzle.add(nBody, nHandle, nSpout);
    nozzle.position.copy(holsterPos);
    nozzle.rotation.y = rot;
    this.scene.add(nozzle);

    // 8-segment 3D flexible black rubber hose connecting pump outlet -> nozzle!
    const hoseSegs = [];
    const segGeo = new THREE.CylinderGeometry(0.026, 0.026, 1.0, 6);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(segGeo, this._hoseMat);
      this.scene.add(m);
      hoseSegs.push(m);
    }

    const pump = {
      kind: 'fuel_pump',
      id: this.fuelPumps.length,
      x, y, z, rot,
      hoseStart,
      holsterPos,
      nozzlePos: holsterPos.clone(),
      nozzle,
      hoseSegs,
      state: 'idle', // 'idle' | 'held' | 'fueling'
      targetVehicle: null,
      _soundCd: 0,
      _toastCd: 0,
      col: null,
    };
    pump.col = this.grid.add({
      kind: 'circle',
      x, z,
      r: 1.35,
      solid: false,
      minY: y - 0.3,
      top: y + 1.9,
      ref: pump,
    });
    this._syncPumpHoseMesh(pump);
    this.fuelPumps.push(pump);
    return pump;
  }

  _syncPumpHoseMesh(pump) {
    if (!pump || !pump.hoseSegs || !pump.hoseSegs.length) return;
    const a = pump.hoseStart;
    const b = pump.nozzlePos;
    const dist = a.distanceTo(b);
    const sag = Math.min(1.15, 0.28 + dist * 0.14);
    const n = pump.hoseSegs.length;
    if (!this._hP0) {
      this._hP0 = new THREE.Vector3();
      this._hP1 = new THREE.Vector3();
      this._hDir = new THREE.Vector3();
      this._hUp = new THREE.Vector3(0, 1, 0);
    }
    const p0 = this._hP0, p1 = this._hP1, dir = this._hDir, up = this._hUp;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      p0.lerpVectors(a, b, t0);
      p0.y -= Math.sin(t0 * Math.PI) * sag;
      p1.lerpVectors(a, b, t1);
      p1.y -= Math.sin(t1 * Math.PI) * sag;
      const seg = pump.hoseSegs[i];
      seg.position.addVectors(p0, p1).multiplyScalar(0.5);
      dir.subVectors(p1, p0);
      const len = dir.length();
      if (len > 1e-4) {
        seg.scale.set(1, len + 0.02, 1);
        dir.divideScalar(len);
        seg.quaternion.setFromUnitVectors(up, dir);
      }
    }
  }

  detachFuelPump(pump, msg = null) {
    if (!pump) return;
    if (this.heldFuelPump === pump) this.heldFuelPump = null;
    pump.state = 'idle';
    pump.targetVehicle = null;
    pump.nozzlePos.copy(pump.holsterPos);
    pump.nozzle.position.copy(pump.holsterPos);
    pump.nozzle.rotation.set(0, pump.rot, 0);
    this._syncPumpHoseMesh(pump);
    if (msg && this.G.ui) this.G.ui.toast(msg);
  }

  interactFuelPump(pump) {
    if (!pump) return false;
    if (pump.state === 'fueling') {
      this.detachFuelPump(pump, '⛽ فصلت خرطوم الوقود وأعدته إلى المضخة');
      if (this.G.audio) this.G.audio.pickup();
      return true;
    }
    if (this.heldFuelPump === pump) {
      this.detachFuelPump(pump, '⛽ أعدت خرطوم الوقود إلى المضخة');
      if (this.G.audio) this.G.audio.pickup();
      return true;
    }
    if (this.heldFuelPump) this.detachFuelPump(this.heldFuelPump);
    this.heldFuelPump = pump;
    pump.state = 'held';
    pump.targetVehicle = null;
    if (this.G.audio) this.G.audio.pickup();
    if (this.G.ui) this.G.ui.toast('⛽ أخذت خرطوم الوقود! اتجه إلى فتحة وقود السيارة لتعبئتها');
    return true;
  }

  attachNozzleToVehicle(v) {
    const pump = this.heldFuelPump;
    if (!pump || !v) return false;
    if (v.fuel >= 99.5) {
      if (this.G.ui) this.G.ui.toast(`⛽ خزان ${v.name} ممتلئ بالفعل (100%)!`);
      return false;
    }
    const capPos = v.getFuelCapWorldPos ? v.getFuelCapWorldPos(new THREE.Vector3()) : v.pos.clone();
    if (capPos.distanceTo(pump.hoseStart) > 12.8) {
      if (this.G.ui) this.G.ui.toast('⚠️ السيارة بعيدة جداً عن مضخة الوقود! قرّب السيارة من المحطة');
      return false;
    }
    this.heldFuelPump = null;
    pump.state = 'fueling';
    pump.targetVehicle = v;
    pump._soundCd = 0;
    pump._toastCd = 0;
    if (this.G.audio && this.G.audio.fuelPump) this.G.audio.fuelPump();
    if (this.G.ui) this.G.ui.toast(`⛽ تم إدخال الخرطوم في فتحة وقود ${v.name} — جاري التعبئة...`);
    return true;
  }

  _updateDoorsAndPumps(dt) {
    // 1. Smooth door swing & zombie knock rattle animation
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (d.broken) continue;
      if (d._toastCd > 0) d._toastCd = Math.max(0, d._toastCd - dt);
      if (Math.abs(d.targetAng - d.ang) > 0.002) {
        d.ang += (d.targetAng - d.ang) * Math.min(1, dt * 10);
      } else {
        d.ang = d.targetAng;
      }
      let shake = 0;
      if (d.shakeT > 0) {
        d.shakeT = Math.max(0, d.shakeT - dt);
        shake = Math.sin(d.shakeT * 52) * 0.07 * (d.shakeT / 0.28);
      }
      if (d.pivot) d.pivot.rotation.y = d.ang + shake;
    }

    // 2. Live 3D Gas Station Fuel Pumps & Hose Refueling
    const p = this.G.player;
    for (let i = 0; i < this.fuelPumps.length; i++) {
      const pump = this.fuelPumps[i];
      if (pump.state === 'held') {
        if (!p || p.hp <= 0 || p.vehicle) {
          this.detachFuelPump(pump);
          continue;
        }
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
        pump.nozzlePos.set(
          p.pos.x + fx * 0.52 + rx * 0.24,
          p.pos.y + Math.max(0.75, p.eyeH - 0.42),
          p.pos.z + fz * 0.52 + rz * 0.24
        );
        if (pump.nozzlePos.distanceTo(pump.hoseStart) > 13.0) {
          this.detachFuelPump(pump, '⛽ ابتعدت كثيراً عن المضخة — عاد خرطوم الوقود لمكانه');
          continue;
        }
        pump.nozzle.position.copy(pump.nozzlePos);
        pump.nozzle.rotation.set(0, p.yaw + Math.PI, 0);
        this._syncPumpHoseMesh(pump);
      } else if (pump.state === 'fueling') {
        const v = pump.targetVehicle;
        if (!v || v.hp <= 0) {
          this.detachFuelPump(pump);
          continue;
        }
        const capPos = v.getFuelCapWorldPos ? v.getFuelCapWorldPos(new THREE.Vector3()) : v.pos.clone();
        if (capPos.distanceTo(pump.hoseStart) > 13.2) {
          this.detachFuelPump(pump, '⛽ تحركت السيارة — انفصل خرطوم الوقود تلقائياً');
          continue;
        }
        pump.nozzlePos.copy(capPos);
        pump.nozzle.position.copy(capPos);
        pump.nozzle.rotation.set(0, v.yaw + Math.PI / 2, 0);
        this._syncPumpHoseMesh(pump);

        v.fuel = Math.min(100, (v.fuel || 0) + dt * 18);
        pump._soundCd -= dt;
        if (pump._soundCd <= 0) {
          pump._soundCd = 0.42;
          if (this.G.audio && this.G.audio.fuelPump) this.G.audio.fuelPump();
        }
        pump._toastCd -= dt;
        if (v.fuel >= 100) {
          this.detachFuelPump(pump, `✅ تم تعبئة وقود ${v.name} بالكامل (100%)!`);
          if (this.G.audio) this.G.audio.pickup();
        } else if (pump._toastCd <= 0 && this.G.ui) {
          pump._toastCd = 1.1;
          this.G.ui.toast(`⛽ تعبئة ${v.name}... ${Math.round(v.fuel)}%`);
        }
      }
    }
  }

  _addCrate(x, z, rotY, table, y) {
    if (!this._crateGeos) {
      this._crateGeos = {
        green: crateGeo(0x2e8540, 0x193820),
        red: crateGeo(0xd32f2f, 0xf6c343),
        wood: crateGeo(0x8a6a42, 0x3a2a1a),
      };
      this._lootedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0x4a4a4a });
    }
    const h = y !== undefined ? y : this.terrain.getHeight(x, z);
    const geo = table === 'red' ? this._crateGeos.red : table === 'green' ? this._crateGeos.green : this._crateGeos.wood;
    const mesh = new THREE.Mesh(geo, this.plainMat);
    mesh.position.set(x, h, z); mesh.rotation.y = rotY;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    const c = { kind: 'crate', id: this.crates.length, table, looted: false, mesh, x, y: h, z };
    c.col = this.grid.add({ kind: 'circle', x, z, r: 0.55, solid: true, minY: h - 0.15, top: h + 0.72, ref: c });
    this.crates.push(c);
    return c;
  }
  _markLooted(c, remaining = CRATE_RESPAWN) {
    c.looted = true;
    c.respawnT = remaining;
    c.mesh.material = this._lootedMat;
  }
  _refillCrate(c) {
    c.looted = false;
    c.respawnT = 0;
    c.mesh.material = this.plainMat;
  }
  lootCrate(c) {
    if (c.looted) return null;
    this._markLooted(c);
    if (this.G.ach) {
      this.G.ach.inc('crates', 1);
      if (c.table === 'red') this.G.ach.inc('redCrates', 1);
    }
    const rolls = c.table === 'red' ? 5 : c.table === 'green' ? 3 : 3;
    return rollLoot(c.table, rolls);
  }

  openCrateSynced(crateId) {
    const c = this.crates && this.crates[Number(crateId)];
    if (!c || c.looted) return null;
    this._markLooted(c);
    if (this.G.particles) {
      const col = c.table === 'red' ? 0xfacc15 : c.table === 'green' ? 0x4ade80 : 0xfbbf24;
      this.G.particles.burst(c.x, c.y + 0.72, c.z, col, 16, 4.2, 5.2, 0.7, 0.25);
    }
    return c;
  }

  _dropRarityColor(itemId) {
    const def = ITEMS[itemId];
    if (!def) return 0xe2e8f0;
    if (['sniper', 'm60', 'rifle', 'm4'].includes(itemId)) return 0xfacc15; // Legendary Gold
    if (['shotgun', 'pistol', 'bow', 'medkit', 'repair_kit'].includes(itemId)) return 0xc084fc; // Epic Purple
    if (def.type === 'ammo' || def.type === 'melee' || def.type === 'hammer' || itemId === 'fuel' || itemId === 'metal') return 0x38bdf8; // Rare Blue
    if (def.type === 'food' || def.type === 'med') return 0x4ade80; // Uncommon Green
    return 0xe2e8f0; // Common White
  }

  // Solid floor height query for physical drops: respects 1st/2nd/3rd/roof slabs, stairs, OBBs & caves (zero floor tunneling!)
  _dropFloorHeight(x, z, refY) {
    let cInfo = null;
    let h = this.terrain.getHeight(x, z);
    if (this.G && this.G.caves && this.G.caves.floorInfoAt) {
      cInfo = this.G.caves.floorInfoAt(x, z, refY);
      if (cInfo) h = cInfo.floorY;
    }
    if (this.grid) {
      const cols = this.grid.query(x, z, 2.2);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (c.disabled || c.top === undefined) continue;
        if (c.ref && c.ref.kind === 'crate') continue;
        if (cInfo && c.top > cInfo.ceilY + 0.5) continue;
        // Accept any walkable floor/ceiling slab/platform at or below refY + 0.45 (ignore walls taller than drop)
        if (c.top > refY + 0.45) continue;
        if (c.minY !== undefined && refY < c.minY - 0.18) continue;
        const pad = c.solid !== false ? 0.10 : 0.06;
        if (pointInCollider(x, z, c, pad) && c.top > h) h = c.top;
      }
    }
    return Math.max(h, WATER - 0.15);
  }

  _hitsDropWall(x, z, y) {
    if (!this.grid) return false;
    const cols = this.grid.query(x, z, 1.4);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      // Building walls leave solid undefined (only floors/ceilings/bushes set solid: false)
      if (c.disabled || c.solid === false || c.isCeiling) continue;
      if (c.ref && c.ref.kind === 'crate') continue;
      if (c.top !== undefined && c.top <= y + 0.24) continue; // floor slab, not a wall
      if (c.minY !== undefined && c.minY >= y + 0.65) continue; // overhead lintel/upper wall
      if (pointInCollider(x, z, c, 0.18)) return true;
    }
    return false;
  }

  _dropCeilingHeight(x, z, y) {
    if (!this.grid) return Infinity;
    let ceil = Infinity;
    const cols = this.grid.query(x, z, 1.8);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || c.minY === undefined) continue;
      if (c.minY > y + 0.15 && c.minY < ceil && pointInCollider(x, z, c, 0.04)) {
        ceil = c.minY;
      }
    }
    return ceil;
  }

  spawnDrop(itemId, count, x, y, z, opts = {}) {
    const def = ITEMS[itemId];
    const n = Math.max(1, Math.floor(Number(count) || 1));
    if (!def) return null;
    const dropId = opts.id || ('d_' + Math.random().toString(36).slice(2, 9) + '_' + (Date.now() % 10000));
    if (this.drops.some(d => d.id === dropId)) return null;

    const col = this._dropRarityColor(itemId);
    const grp = new THREE.Group();

    // Glowing Fortnite-style rarity ground ring + subtle vertical loot beacon
    const ringMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.84 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.36, 18), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;

    const beamMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.11, 1.15, 10, 1, true), beamMat);
    beam.position.y = 0.70;

    // Full detailed 3D item model (weapons, tools, meds, bullets, materials — NEVER a plain square!)
    const core = buildLootModel(itemId);
    core.position.y = 0.22;

    grp.add(ring, beam, core);
    grp.position.set(x, y, z);
    this.scene.add(grp);

    const floorY = opts.floorY !== undefined ? Number(opts.floorY) : this._dropFloorHeight(x, z, y);
    const drop = {
      kind: 'drop',
      id: dropId,
      itemId,
      count: n,
      x, y, z,
      vx: Number(opts.vx) || 0,
      vy: Number(opts.vy) || 3.4,
      vz: Number(opts.vz) || 0,
      floorY,
      bounced: false,
      settled: false,
      age: 0,
      highlighted: false,
      mesh: grp,
      core,
      ring,
      beam,
      ringMat,
      beamMat,
    };
    this.drops.push(drop);
    if (this.drops.length > 90) this.takeDrop(this.drops[0]);
    return drop;
  }

  takeDrop(dropOrId) {
    const idx = typeof dropOrId === 'string'
      ? this.drops.findIndex(d => d.id === dropOrId)
      : this.drops.indexOf(dropOrId);
    if (idx < 0) return null;
    const d = this.drops[idx];
    this.drops.splice(idx, 1);
    if (d.mesh) {
      this.scene.remove(d.mesh);
      d.mesh.traverse(o => {
        // NEVER dispose shared cached GLB geometries/materials (destroys all future drops of that weapon!)
        if (o.geometry && !(o.userData && o.userData.sharedGLB)) {
          try { o.geometry.dispose(); } catch {}
        }
        if (o.material && (!(o.userData && o.userData.sharedGLB) || (o.userData && o.userData.clonedDropMat))) {
          try { o.material.dispose(); } catch {}
        }
      });
    }
    return { id: d.id, itemId: d.itemId, count: d.count, x: d.x, y: d.y, z: d.z };
  }

  _setBush(b, visible, harvestedDay) {
    b.harvested = visible ? -1 : harvestedDay;
    b.mesh.setMatrixAt(b.idx, visible ? b.matrix : this._zero);
    b.mesh.instanceMatrix.needsUpdate = true;
    b.col.disabled = !visible;
  }
  harvestBush(b) {
    if (b.harvested >= 0) return null;
    this._setBush(b, false, this.G.sky.day);
    if (this.G.ach) this.G.ach.inc('bushes', 1);
    return { berries: 2 + Math.floor(Math.random() * 3), fiber: 1 + Math.floor(Math.random() * 3) };
  }

  _addStump(tr) {
    if (this.stumps.count >= 3000) return;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(tr.x, tr.y, tr.z), new THREE.Quaternion(), new THREE.Vector3(tr.s, tr.s, tr.s));
    this.stumps.setMatrixAt(this.stumps.count++, m);
    this.stumps.instanceMatrix.needsUpdate = true;
  }

  // returns {gained, destroyed}
  hitTree(tr, def, fromX, fromZ) {
    if (!tr.alive) return null;
    const dmg = def.dmg * (def.wood || 1) * 0.5;
    tr.hp -= dmg;
    const gained = { wood: Math.max(1, Math.round(def.wood || 1)) };
    if (tr.type === 3) gained.wood = Math.max(1, gained.wood - 1);
    if (tr.hp <= 0) {
      tr.alive = false;
      this._choppedIds.add(tr.id);
      tr.mesh.setMatrixAt(tr.idx, this._zero);
      tr.mesh.instanceMatrix.needsUpdate = true;
      this.grid.remove(tr.col);
      this._addStump(tr);
      if (this.G.ach) this.G.ach.inc(tr.type === 5 ? 'cacti' : 'trees', 1);
      gained.wood += 3 + Math.floor(tr.s * 2);
      if (Math.random() < 0.5) gained.fiber = 1 + Math.floor(Math.random() * 2);
      const fm = new THREE.Mesh(this.treeGeos[tr.type], this.mat);
      fm.castShadow = true;
      const pivot = new THREE.Group();
      pivot.position.set(tr.x, tr.y, tr.z);
      fm.rotation.y = tr.rot; fm.scale.setScalar(tr.s);
      pivot.add(fm);
      const ang = Math.atan2(tr.x - fromX, tr.z - fromZ);
      pivot.rotation.y = ang;
      this.scene.add(pivot);
      if (this.G.engine) this.G.engine.applyToObject(pivot);
      this.falling.push({ pivot, t: 0 });
      return { gained, destroyed: true };
    }
    return { gained, destroyed: false };
  }
  hitRock(r, def) {
    if (!r.alive) return null;
    r.hp -= def.dmg * (def.stone || 0.5) * 0.6;
    const st = def.stone >= 1 ? Math.round(def.stone) : (Math.random() < def.stone ? 1 : 0);
    const gained = st > 0 ? { stone: st } : {};
    if (def.stone >= 3 && Math.random() < 0.15) gained.scrap = 1;
    if (r.hp <= 0) {
      r.alive = false;
      this._minedIds.add(r.id);
      r.mesh.setMatrixAt(r.idx, this._zero);
      r.mesh.instanceMatrix.needsUpdate = true;
      this.grid.remove(r.col);
      gained.stone = (gained.stone || 0) + 3;
      return { gained, destroyed: true };
    }
    return { gained, destroyed: false };
  }

  // Mine deep underwater Coal, Iron & Gold ore veins!
  hitOre(o, def) {
    if (!o || !o.alive) return null;
    const toolPow = def ? Math.max(0.8, def.stone || 0.8) : 1.0;
    const dmg = (def ? def.dmg : 12) * toolPow * 0.72;
    o.hp -= dmg;
    const item = o.oreItem || 'iron';
    const gained = { [item]: toolPow >= 2.5 ? 2 : 1 };
    if (o.hp <= 0) {
      o.alive = false;
      this._minedOreIds.add(o.id);
      o.mesh.setMatrixAt(o.idx, this._zero);
      o.mesh.instanceMatrix.needsUpdate = true;
      if (o.col) this.grid.remove(o.col);
      gained[item] += o.type === 2 ? 2 : 3;
      gained.stone = 2;
      return { gained, destroyed: true };
    }
    return { gained, destroyed: false };
  }

  catchFish(f) {
    if (!f || !f.alive) return null;
    f.alive = false;
    f.respawnT = 75;
    if (f.mesh) f.mesh.visible = false;
    return { raw_fish: 1 };
  }

  // Vehicle rammed a tree or desert cactus: knock it down & spawn collectible fallen wood logs or cactus interior loot!
  knockDownByVehicle(tr, fromX, fromZ) {
    if (!tr || !tr.alive) return null;
    tr.alive = false;
    this._choppedIds.add(tr.id);
    tr.mesh.setMatrixAt(tr.idx, this._zero);
    tr.mesh.instanceMatrix.needsUpdate = true;
    this.grid.remove(tr.col);

    const ang = Math.atan2(tr.x - fromX, tr.z - fromZ);
    const fx = Math.sin(ang), fz = Math.cos(ang);

    if (tr.type === 5) {
      // Desert Cactus smashed! Drops water & juicy fruit inside the cactus + fiber!
      if (this.G.particles) {
        this.G.particles.burst(tr.x, tr.y + 1.0, tr.z, 0x3b7a38, 16, 4.8, 12, 1.15, 0.65);
        this.G.particles.burst(tr.x, tr.y + 1.1, tr.z, 0x66ccff, 8, 3.6, 10, 0.75, 0.45);
      }
      const dropX = tr.x + fx * 1.6, dropZ = tr.z + fz * 1.6;
      const items = { water_bottle: 1, berries: 2 + Math.floor(Math.random() * 2), fiber: 2, wood: 1 };
      this.dropCactusLoot(dropX, dropZ, items);
      if (this.G.ach) this.G.ach.inc('cacti', 1);
      return { kind: 'cactus', items };
    }

    // Tree knocked down! Add stump, topple tree visually, and spawn collectible stacked wood logs!
    this._addStump(tr);
    if (this.G.particles) {
      this.G.particles.wood(tr.x, tr.y + 1.2, tr.z);
      this.G.particles.burst(tr.x, tr.y + 2.8, tr.z, tr.type === 4 ? 0xecf4ff : 0x3c6b32, 12, 4.2, 8, 1.2, 0.7);
    }
    if (this.G.audio) this.G.audio.treeFall();
    const fm = new THREE.Mesh(this.treeGeos[tr.type], this.mat);
    fm.castShadow = true;
    const pivot = new THREE.Group();
    pivot.position.set(tr.x, tr.y, tr.z);
    fm.rotation.y = tr.rot; fm.scale.setScalar(tr.s);
    pivot.add(fm);
    pivot.rotation.y = ang;
    this.scene.add(pivot);
    if (this.G.engine) this.G.engine.applyToObject(pivot);
    this.falling.push({ pivot, t: 0 });

    const dropX = tr.x + fx * 2.4, dropZ = tr.z + fz * 2.4;
    const items = { wood: 4 + Math.floor(tr.s * 3), fiber: 1 + Math.floor(Math.random() * 2) };
    this.dropWoodLogs(dropX, dropZ, items);
    if (this.G.ach) this.G.ach.inc('trees', 1);
    return { kind: 'tree', items };
  }

  dropBag(x, z, items, label = '🎒 جمع الغنائم', style = 'bag', forcedY = null) {
    if (!this._bagGeo) this._bagGeo = part(new THREE.IcosahedronGeometry(0.3, 1), 0x6a5236, { sy: 0.7, y: 0.18, jit: 0.06, seed: 3 });
    if (!this._logsGeo) {
      this._logsGeo = mergeGeometries([
        part(new THREE.CylinderGeometry(0.11, 0.12, 0.95, 7), 0x704a2b, { x: -0.11, y: 0.12, rx: Math.PI / 2, vary: 0.15 }),
        part(new THREE.CylinderGeometry(0.11, 0.12, 0.95, 7), 0x5c3b20, { x: 0.11, y: 0.12, rx: Math.PI / 2, vary: 0.15 }),
        part(new THREE.CylinderGeometry(0.1, 0.11, 0.92, 7), 0x7c5433, { x: 0, y: 0.28, rx: Math.PI / 2, vary: 0.15 }),
      ]);
    }
    if (!this._cactusDropGeo) {
      this._cactusDropGeo = mergeGeometries([
        part(new THREE.CylinderGeometry(0.16, 0.17, 0.7, 7), 0x3a7a38, { y: 0.17, rz: Math.PI / 2 - 0.15, vary: 0.12 }),
        part(new THREE.CylinderGeometry(0.12, 0.13, 0.45, 6), 0x4b9446, { x: 0.18, y: 0.14, z: 0.22, rx: 1.2, ry: 0.5 }),
        part(new THREE.SphereGeometry(0.1, 6, 5), 0xe64a6f, { x: -0.1, y: 0.28, z: -0.08 }),
        part(new THREE.SphereGeometry(0.08, 6, 5), 0x4cc9ff, { x: 0.12, y: 0.26, z: 0.05 }),
      ]);
    }
    const geo = style === 'logs' ? this._logsGeo : style === 'cactus' ? this._cactusDropGeo : this._bagGeo;
    const mesh = new THREE.Mesh(geo, this.plainMat);
    const y = forcedY !== null && forcedY !== undefined ? forcedY : this.terrain.getHeight(x, z);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    this.scene.add(mesh);
    if (this.G.engine) this.G.engine.applyToObject(mesh);
    const b = { kind: 'bag', style, label, items, mesh, x, y, z, t: 0 };
    b.col = this.grid.add({ kind: 'circle', x, z, r: 0.72, solid: false, ref: b });
    this.bags.push(b);
    return b;
  }
  dropWoodLogs(x, z, items) { return this.dropBag(x, z, items, '🪵 جمع الحطب الساقط', 'logs'); }
  dropCactusLoot(x, z, items) { return this.dropBag(x, z, items, '🌵 جمع الصبار وما بداخله', 'cactus'); }
  takeBag(b) {
    const idx = this.bags.indexOf(b);
    if (idx < 0) return {};
    this.scene.remove(b.mesh);
    this.grid.remove(b.col);
    this.bags.splice(idx, 1);
    return b.items;
  }

  // Player Corpse (when Keep Inventory on Death is OFF): lies at death location until recovered!
  spawnCorpse(x, y, z, yaw, items, mag = {}, dur = {}) {
    if (!this._corpseGeo) {
      const skin = 0xd2a37e, jacket = 0x3b4f3a, pants = 0x2c343d, boots = 0x1d1b19, pack = 0x6b4e30;
      // Articulated fallen survivor lying flat on ground with tactical backpack
      this._corpseGeo = mergeGeometries([
        box(0.46, 0.24, 0.62, jacket, { y: 0.14, z: 0.05 }), // torso
        box(0.32, 0.16, 0.42, pack,   { y: 0.28, z: 0.08 }), // backpack on top
        box(0.26, 0.24, 0.26, skin,   { y: 0.15, z: -0.42 }), // head
        box(0.28, 0.12, 0.28, 0x2a241e, { y: 0.24, z: -0.44 }), // hair/cap
        box(0.14, 0.14, 0.56, jacket, { x: -0.34, y: 0.1, z: 0.02, ry: 0.25 }), // left arm
        box(0.14, 0.14, 0.56, jacket, { x: 0.34,  y: 0.1, z: -0.05, ry: -0.32 }), // right arm
        box(0.18, 0.18, 0.68, pants,  { x: -0.14, y: 0.11, z: 0.68, ry: 0.08 }), // left leg
        box(0.18, 0.18, 0.68, pants,  { x: 0.14,  y: 0.11, z: 0.68, ry: -0.12 }), // right leg
        box(0.18, 0.16, 0.22, boots,  { x: -0.17, y: 0.1, z: 1.04 }),
        box(0.18, 0.16, 0.22, boots,  { x: 0.18,  y: 0.1, z: 1.04 }),
      ]);
      this._corpseBeamMat = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
      this._corpseRingMat = new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    }
    const gy = y !== undefined ? y : this.terrain.getHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, gy, z);
    group.rotation.y = yaw || 0;

    const body = new THREE.Mesh(this._corpseGeo, this.plainMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Subtle golden vertical locator beam + ground halo so player can spot their corpse!
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.26, 7.5, 8, 1, true), this._corpseBeamMat);
    beam.position.y = 3.75;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 20), this._corpseRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(beam, ring);
    this.scene.add(group);
    if (this.G.engine) this.G.engine.applyToObject(group);

    const cp = {
      kind: 'corpse',
      x, y: gy, z, yaw: yaw || 0,
      items: { ...items },
      mag: { ...mag },
      dur: { ...dur },
      mesh: group,
      ring,
      t: 0,
    };
    cp.col = this.grid.add({ kind: 'circle', x, z, r: 0.95, solid: false, ref: cp });
    this.corpses.push(cp);
    return cp;
  }

  lootCorpse(cp) {
    const idx = this.corpses.indexOf(cp);
    if (idx === -1) return null;
    this.scene.remove(cp.mesh);
    this.grid.remove(cp.col);
    this.corpses.splice(idx, 1);
    return { items: cp.items, mag: cp.mag, dur: cp.dur || {} };
  }

  update(dt, cam) {
    this.wind.value += dt;
    const vd = (this.G.viewDist || this.G.quality.viewDist) + CELL * 0.65;
    const vd2 = vd * vd;
    const allowSh = !!(this.G.settings && this.G.settings.shadows);
    const shR = (this.G.quality.shadowRange || 55) + CELL * 0.6;
    const shR2 = shR * shR;
    for (const m of this.cellMeshes) {
      const dx = m.userData.cx - cam.x, dz = m.userData.cz - cam.z;
      const d2 = dx * dx + dz * dz;
      const vis = d2 < vd2;
      m.visible = vis;
      if (vis) m.castShadow = allowSh && m.userData.canShadow && d2 < shR2;
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const k = Math.min(1, f.t / 1.6);
      f.pivot.rotation.x = (k * k) * (Math.PI / 2 - 0.08);
      if (f.t > 3) f.pivot.position.y -= dt * 1.5;
      if (f.t > 5) { this.scene.remove(f.pivot); this.falling.splice(i, 1); }
    }
    for (let i = this.bags.length - 1; i >= 0; i--) {
      const b = this.bags[i];
      b.t += dt;
      if (b.style === 'bag') b.mesh.rotation.y += dt;
      if (b.t > 360) this.takeBag(b);
    }
    for (const cp of this.corpses) {
      cp.t += dt;
      const pulse = 1 + Math.sin(cp.t * 3.5) * 0.14;
      cp.ring.scale.setScalar(pulse);
    }
    // Animate live 3D underwater swimming fish schools!
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      if (!f.alive) {
        f.respawnT -= dt;
        if (f.respawnT <= 0) { f.alive = true; if (f.mesh) f.mesh.visible = true; }
        continue;
      }
      const dx = f.homeX - cam.x, dz = f.homeZ - cam.z;
      const near = (dx * dx + dz * dz) < 55 * 55;
      if (f.mesh) f.mesh.visible = near;
      if (!near) continue;
      f.ang += dt * f.spd;
      const nx = f.homeX + Math.cos(f.ang) * f.orbitR;
      const nz = f.homeZ + Math.sin(f.ang) * f.orbitR;
      const gh = this.terrain.getHeight(nx, nz);
      const ny = Math.max(gh + 0.45, Math.min(WATER - 0.45, f.baseY + Math.sin(f.ang * 2.2 + f.phase) * 0.35));
      const yaw = Math.atan2(f.x - nx, f.z - nz);
      f.x = nx; f.y = ny; f.z = nz;
      if (f.mesh) {
        f.mesh.position.set(nx, ny, nz);
        f.mesh.rotation.y = yaw;
      }
      if (f.tail) {
        f.tail.rotation.y = Math.sin(this.wind.value * 9.5 + f.phase) * 0.45;
      }
    }
    // Animate Fortnite-style physical ground loot drops (wall-safe + floor-aware bounce + float/spin + crosshair highlight)
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age > 900) { this.takeDrop(d); continue; }
      if (!d.settled) {
        const sdt = Math.min(dt, 0.05);
        const prevY = d.y;
        d.vy -= 14.0 * sdt;
        const nx = d.x + d.vx * sdt;
        const nz = d.z + d.vz * sdt;
        if (this._hitsDropWall(nx, nz, prevY)) {
          d.vx = -d.vx * 0.40;
          d.vz = -d.vz * 0.40;
        } else {
          d.x = nx;
          d.z = nz;
        }
        let ny = prevY + d.vy * sdt;
        // Prevent bouncing upward through a ceiling into the floor above
        if (d.vy > 0) {
          const ceilY = this._dropCeilingHeight(d.x, d.z, prevY);
          if (ny + 0.32 > ceilY) {
            ny = ceilY - 0.32;
            d.vy = -Math.abs(d.vy) * 0.25;
          }
        }
        // Use prevY (before downward step) so fast drops NEVER tunnel through 2nd/3rd-floor slabs!
        const gh = this._dropFloorHeight(d.x, d.z, Math.max(prevY, ny));
        d.floorY = gh;
        d.y = ny;
        if (d.y <= d.floorY) {
          d.y = d.floorY;
          if (!d.bounced && Math.abs(d.vy) > 1.6) {
            d.bounced = true;
            d.vy = Math.abs(d.vy) * 0.30;
            d.vx *= 0.35;
            d.vz *= 0.35;
          } else {
            d.vx = 0; d.vy = 0; d.vz = 0;
            d.settled = true;
          }
        }
        d.mesh.position.set(d.x, d.y, d.z);
      }
      const bob = Math.sin(this.wind.value * 3.4 + i) * 0.055;
      d.core.position.y = 0.28 + bob;
      d.core.rotation.y += dt * (d.highlighted ? 3.2 : 1.5);
      d.core.scale.setScalar(d.highlighted ? 1.24 : 1.0);
      d.ring.scale.setScalar(d.highlighted ? (1.28 + Math.sin(this.wind.value * 8) * 0.1) : 1.0);
      d.beamMat.opacity = d.highlighted ? 0.26 : 0.11;
    }
    this._updateDoorsAndPumps(dt);
    // bushes regrow after 2 days
    this._bt = (this._bt || 0) + dt;
    if (this._bt > 5) {
      this._bt = 0;
      const day = this.G.sky.day;
      for (const b of this.bushes) if (b.harvested >= 0 && day - b.harvested >= 2) this._setBush(b, true);
    }
    // v1.2.1: looted crates refill automatically after 12 minutes
    this._ct = (this._ct || 0) + dt;
    if (this._ct >= 1) {
      const step = this._ct;
      this._ct = 0;
      for (const c of this.crates) {
        if (!c.looted) continue;
        c.respawnT -= step;
        if (c.respawnT <= 0) this._refillCrate(c);
      }
    }
  }

  toJSON() {
    return {
      chopped: Array.from(this._choppedIds),
      mined: Array.from(this._minedIds),
      minedOres: Array.from(this._minedOreIds),
      lootedT: this.crates.filter(c => c.looted).map(c => [c.id, Math.max(1, Math.round(c.respawnT))]),
      bushes: this.bushes.filter(b => b.harvested >= 0).map(b => [b.id, b.harvested]),
      corpses: this.corpses.map(c => ({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, items: c.items, mag: c.mag, dur: c.dur || {} })),
    };
  }
}
