import * as THREE from 'three';
import { mulberry32, part, mergeGeometries, colorize, smoothstep, hash2 } from './utils.js';
import { HALF, WATER, LIMIT } from './terrain.js';
import { rollLoot } from './items.js';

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
  const w = 8, d = 7, H = 3, t = 0.2;
  const wallC = [0xcfc4a8, 0xa9b8c2, 0xd8d0c4, 0xb59a7a, 0x9aa58a][Math.floor(rng() * 5)];
  const roofC = [0x6a2e24, 0x3e4a52, 0x4a3a30][Math.floor(rng() * 3)];
  const win = 0x161e24, trim = 0xeeeeea;
  const P = [];
  P.push(box(w + 0.3, 2.4, d + 0.3, 0x85807a, { y: -1.2 }));
  P.push(box(w - 0.1, 0.06, d - 0.1, 0x6b5038, { y: 0.03, vary: 0.1 }));
  P.push(box(w, H, t, wallC, { y: H / 2, z: -d / 2 }));
  P.push(box(t, H, d, wallC, { x: -w / 2, y: H / 2 }));
  P.push(box(t, H, d, wallC, { x: w / 2, y: H / 2 }));
  P.push(box(4.8, H, t, wallC, { x: -1.6, y: H / 2, z: d / 2 }));
  P.push(box(1.8, H, t, wallC, { x: 3.1, y: H / 2, z: d / 2 }));
  P.push(box(1.4, 0.8, t, wallC, { x: 1.5, y: 2.6, z: d / 2 }));
  P.push(box(1.6, 0.12, 0.3, trim, { x: 1.5, y: 2.2, z: d / 2 }));
  for (const [x, z, ry] of [[-2, -d / 2, 0], [2, -d / 2, 0], [-w / 2, 0, Math.PI / 2], [w / 2, -1, Math.PI / 2], [-2, d / 2, 0]]) {
    P.push(box(1.3, 1.0, t + 0.06, win, { x, y: 1.6, z, ry }));
    P.push(box(1.5, 0.1, t + 0.12, trim, { x, y: 1.05, z, ry }));
  }
  P.push(prism(d / 2 + 0.5, 1.9, w + 0.7, roofC, { y: H, vary: 0.08 }));
  P.push(box(1.6, 0.8, 0.9, 0x5a4030, { x: 2.2, y: 0.4, z: -2.2 }));
  P.push(box(2.0, 0.5, 1.2, 0x7a3030, { x: -2.6, y: 0.25, z: 1.6 }));
  P.push(box(0.6, 1.8, 0.4, 0x4a3828, { x: 3.6, y: 0.9, z: 1.6 }));
  const walls = [
    { x: 0, z: -d / 2, hx: w / 2, hz: t / 2 }, { x: -w / 2, z: 0, hx: t / 2, hz: d / 2 }, { x: w / 2, z: 0, hx: t / 2, hz: d / 2 },
    { x: -1.6, z: d / 2, hx: 2.4, hz: t / 2 }, { x: 3.1, z: d / 2, hx: 0.9, hz: t / 2 },
    { x: 2.2, z: -2.2, hx: 0.8, hz: 0.45 }, { x: -2.6, z: 1.6, hx: 1.0, hz: 0.6 },
  ];
  return { parts: P, walls, crates: [[-2.6, -2.4, 'green']], floor: { hx: w / 2, hz: d / 2 }, sleepSpots: [[0.2, -1.2, 0.06]] };
}
function stationLayout() {
  const P = [], walls = [];
  P.push(box(8, 0.2, 6, 0x777270, { x: -6, y: 0.1, z: -4 }));
  P.push(box(8, 3, 0.2, 0xe0dcd0, { x: -6, y: 1.5, z: -7 }));
  P.push(box(0.2, 3, 6, 0xe0dcd0, { x: -10, y: 1.5, z: -4 }));
  P.push(box(0.2, 3, 6, 0xe0dcd0, { x: -2, y: 1.5, z: -4 }));
  P.push(box(5.6, 3, 0.2, 0xe0dcd0, { x: -7.2, y: 1.5, z: -1 }));
  P.push(box(1.0, 3, 0.2, 0xe0dcd0, { x: -2.5, y: 1.5, z: -1 }));
  P.push(box(1.4, 0.8, 0.2, 0xe0dcd0, { x: -3.7, y: 2.6, z: -1 }));
  P.push(box(4, 1.2, 0.26, 0x18232a, { x: -7, y: 1.6, z: -1 }));
  P.push(box(8.4, 0.3, 6.4, 0xb02020, { x: -6, y: 3.1, z: -4 }));
  P.push(box(10, 0.4, 7, 0xe8e4dc, { x: 4, y: 4.4, z: 1 }));
  P.push(box(10.1, 0.5, 7.1, 0xc02424, { x: 4, y: 4.0, z: 1 }));
  for (const [x, z] of [[0, -2], [8, -2], [0, 4], [8, 4]]) P.push(box(0.35, 4, 0.35, 0xd0d0d0, { x, y: 2, z }));
  for (const x of [2.5, 5.5]) {
    P.push(box(1.6, 0.3, 1.0, 0x888888, { x, y: 0.15, z: 1 }));
    P.push(box(0.7, 1.6, 0.5, 0xc8c8c0, { x, y: 1.1, z: 1 }));
    P.push(box(0.72, 0.4, 0.52, 0xc02424, { x, y: 1.75, z: 1 }));
  }
  walls.push({ x: -6, z: -7, hx: 4, hz: 0.1 }, { x: -10, z: -4, hx: 0.1, hz: 3 }, { x: -2, z: -4, hx: 0.1, hz: 3 },
    { x: -7.2, z: -1, hx: 2.8, hz: 0.1 }, { x: -2.5, z: -1, hx: 0.5, hz: 0.1 },
    { x: 2.5, z: 1, hx: 0.5, hz: 0.4 }, { x: 5.5, z: 1, hx: 0.5, hz: 0.4 });
  for (const [x, z] of [[0, -2], [8, -2], [0, 4], [8, 4]]) walls.push({ x, z, hx: 0.25, hz: 0.25 });
  return { parts: P, walls, crates: [[-8.5, -6, 'green'], [-3, -5.8, 'station']], floor: { hx: 4, hz: 3, x: -6, z: -4 }, sleepSpots: [[-6, -4.5, 0.2]] };
}
function campLayout() {
  const P = [], walls = [], S = 18, olive = 0x4b5320;
  for (let i = -S; i <= S; i += 3) {
    for (const [x, z] of [[i, -S], [i, S], [-S, i], [S, i]]) {
      if (z === S && Math.abs(x) < 4) continue;
      P.push(box(0.15, 2.2, 0.15, 0x6a6a60, { x, y: 1.1, z }));
    }
  }
  const rail = (x, z, w, d) => { for (const y of [0.7, 1.4, 2.0]) P.push(box(w, 0.06, d, 0x8a8a80, { x, y, z })); };
  rail(0, -S, 2 * S, 0.06); rail(-S, 0, 0.06, 2 * S); rail(S, 0, 0.06, 2 * S);
  rail(-(S + 4) / 2 - 0.5, S, S - 4, 0.06); rail((S + 4) / 2 + 0.5, S, S - 4, 0.06);
  walls.push({ x: 0, z: -S, hx: S, hz: 0.2 }, { x: -S, z: 0, hx: 0.2, hz: S }, { x: S, z: 0, hx: 0.2, hz: S },
    { x: -(S + 4) / 2, z: S, hx: (S - 4) / 2, hz: 0.2 }, { x: (S + 4) / 2, z: S, hx: (S - 4) / 2, hz: 0.2 });
  for (const [x, z, ry] of [[-10, -10, 0], [-10, -2, 0], [10, -10, 0], [10, -2, 0]]) {
    P.push(prism(1.8, 2.2, 4.2, olive, { x, z, ry, vary: 0.1 }));
    walls.push({ x, z, hx: 2.1, hz: 1.8 });
  }
  for (const [x, z] of [[11, 11], [14, 11], [11, 14], [14, 14]]) P.push(box(0.25, 5, 0.25, 0x5a4a38, { x, y: 2.5, z }));
  P.push(box(4, 0.25, 4, 0x6a5a40, { x: 12.5, y: 5, z: 12.5 }));
  P.push(prism(2.3, 1.2, 4.4, olive, { x: 12.5, y: 6.6, z: 12.5 }));
  walls.push({ x: 12.5, z: 12.5, hx: 1.8, hz: 1.8 });
  for (const [x, z, w, d] of [[-6, 14, 5, 1], [6, 14, 5, 1], [0, 4, 6, 1]]) {
    P.push(box(w, 1.0, d, 0x9a8a62, { x, y: 0.5, z, vary: 0.15 }));
    walls.push({ x, z, hx: w / 2, hz: d / 2 });
  }
  return { parts: P, walls, crates: [[-10, -6, 'green'], [10, -6, 'green'], [0, -14, 'red'], [-14, 8, 'green']], floor: null, sleepSpots: [[0, -8, 0.05]] };
}

function ruinLayout(rng) {
  const w = 8.4, d = 7.4, t = 0.25;
  const conc = [0x8b867e, 0x7a756d, 0x938a7c][Math.floor(rng() * 3)];
  const brick = [0x8a4d3a, 0x7b4534, 0x6e4a3d][Math.floor(rng() * 3)];
  const scorch = 0x2d2a28, rebar = 0x4b3224;
  const P = [];
  // cracked concrete slab foundation
  P.push(box(w + 0.5, 2.4, d + 0.5, 0x73706a, { y: -1.2, vary: 0.12 }));
  P.push(box(w, 0.1, d, 0x5d5a55, { y: 0.05, vary: 0.15 }));
  // jagged back wall (partially collapsed on one side)
  P.push(box(4.6, 3.1, t, conc, { x: -1.9, y: 1.55, z: -d / 2, vary: 0.15 }));
  P.push(box(2.8, 1.3, t, conc, { x: 2.2, y: 0.65, z: -d / 2, vary: 0.2 }));
  P.push(box(1.5, 0.9, t, brick, { x: 0.8, y: 1.65, z: -d / 2, rz: -0.25, vary: 0.15 }));
  // left wall (standing with blown gap)
  P.push(box(t, 3.0, 3.2, brick, { x: -w / 2, y: 1.5, z: -2.0, vary: 0.15 }));
  P.push(box(t, 1.4, 2.6, brick, { x: -w / 2, y: 0.7, z: 2.0, vary: 0.18 }));
  // right wall (mostly rubble)
  P.push(box(t, 2.5, 2.4, conc, { x: w / 2, y: 1.25, z: 2.3, vary: 0.15 }));
  P.push(box(t, 0.9, 3.0, conc, { x: w / 2, y: 0.45, z: -1.6, vary: 0.2 }));
  // front broken pillar + doorway ruin
  P.push(box(2.6, 2.6, t, conc, { x: -2.9, y: 1.3, z: d / 2, vary: 0.15 }));
  P.push(box(2.1, 2.2, t, conc, { x: 3.1, y: 1.1, z: d / 2, vary: 0.15 }));
  // collapsed tilted roof slab + exposed charred rafters
  P.push(box(4.8, 0.18, 4.2, 0x4c4844, { x: -1.7, y: 2.2, z: -1.4, rz: -0.38, rx: 0.12, vary: 0.14 }));
  for (let i = 0; i < 4; i++) {
    P.push(box(0.14, 0.14, 4.6, scorch, { x: -3.2 + i * 1.1, y: 2.8 - i * 0.28, z: -1.2, rx: 0.15, rz: -0.35 }));
  }
  // exposed rusty rebar sticking up from broken wall tops
  for (const [rx, ry, rz] of [[2.1, 1.4, -d / 2], [2.6, 1.35, -d / 2], [-w / 2, 1.5, 1.6], [w / 2, 1.0, -1.8]]) {
    P.push(box(0.05, 0.75, 0.05, rebar, { x: rx, y: ry + 0.25, z: rz, rz: (rng() - 0.5) * 0.5 }));
  }
  // rubble piles inside and around the ruin
  for (let i = 0; i < 14; i++) {
    const rx = (rng() - 0.5) * (w + 1.5), rz = (rng() - 0.5) * (d + 1.5);
    if (Math.hypot(rx - 0.5, rz - 0.8) < 1.8) continue; // keep entrance & crate clear
    const s = 0.28 + rng() * 0.45;
    P.push(part(new THREE.DodecahedronGeometry(s, 0), rng() < 0.5 ? conc : brick, {
      x: rx, y: s * 0.45, z: rz, rx: rng() * 3, ry: rng() * 3, jit: 0.1, seed: 40 + i, vary: 0.2,
    }));
  }
  const walls = [
    { x: -1.9, z: -d / 2, hx: 2.3, hz: 0.2 }, { x: 2.2, z: -d / 2, hx: 1.4, hz: 0.2 },
    { x: -w / 2, z: -2.0, hx: 0.2, hz: 1.6 }, { x: -w / 2, z: 2.0, hx: 0.2, hz: 1.3 },
    { x: w / 2, z: 2.3, hx: 0.2, hz: 1.2 }, { x: -2.9, z: d / 2, hx: 1.3, hz: 0.2 },
    { x: 3.1, z: d / 2, hx: 1.05, hz: 0.2 },
  ];
  return { parts: P, walls, crates: [[-2.0, -1.8, 'green'], [1.9, 1.6, 'car']], floor: { hx: w / 2, hz: d / 2 }, sleepSpots: [[0, -1.2, 0.1]] };
}

function warehouseLayout() {
  const w = 14, d = 10, H = 4.4, t = 0.25;
  const steel = 0x5a6368, rust = 0x6f432c, conc = 0x7b7872;
  const P = [];
  P.push(box(w + 0.6, 2.5, d + 0.6, 0x6c6964, { y: -1.25 }));
  P.push(box(w, 0.12, d, 0x5c5b58, { y: 0.06, vary: 0.1 }));
  P.push(box(w, H, t, steel, { y: H / 2, z: -d / 2, vary: 0.12 }));
  P.push(box(t, H, d, steel, { x: -w / 2, y: H / 2, vary: 0.12 }));
  P.push(box(t, 2.2, 5.5, conc, { x: w / 2, y: 1.1, z: -2.0, vary: 0.15 }));
  P.push(box(t, H, 3.2, rust, { x: w / 2, y: H / 2, z: 3.3, vary: 0.15 }));
  P.push(box(4.5, H, t, steel, { x: -4.75, y: H / 2, z: d / 2, vary: 0.12 }));
  P.push(box(4.5, H, t, rust, { x: 4.75, y: H / 2, z: d / 2, vary: 0.12 }));
  P.push(box(7.5, 0.2, d + 0.6, rust, { x: -3.4, y: H + 0.1, vary: 0.15 }));
  P.push(box(5.5, 0.2, 7.2, 0x50463f, { x: 3.2, y: 2.3, z: -0.8, rz: -0.46, vary: 0.15 }));
  for (const [bx, bz] of [[-4, -2], [-4, 2], [4, -2]]) P.push(box(0.3, H, 0.3, 0x3b3d3e, { x: bx, y: H / 2, z: bz }));
  P.push(box(2.4, 2.2, 1.2, 0x6e4b2e, { x: -5.2, y: 1.1, z: -3.2 }));
  P.push(box(1.8, 1.4, 1.2, 0x3e523a, { x: -5.4, y: 0.7, z: 2.2 }));
  const walls = [
    { x: 0, z: -d / 2, hx: w / 2, hz: 0.2 }, { x: -w / 2, z: 0, hx: 0.2, hz: d / 2 },
    { x: w / 2, z: -2.0, hx: 0.2, hz: 2.8 }, { x: w / 2, z: 3.3, hx: 0.2, hz: 1.6 },
    { x: -4.75, z: d / 2, hx: 2.25, hz: 0.2 }, { x: 4.75, z: d / 2, hx: 2.25, hz: 0.2 },
    { x: -5.2, z: -3.2, hx: 1.2, hz: 0.6 }, { x: -5.4, z: 2.2, hx: 0.9, hz: 0.6 },
  ];
  return { parts: P, walls, crates: [[-2.4, -3.5, 'green'], [3.0, 3.2, 'green'], [-2.0, 2.8, 'car']], floor: { hx: w / 2, hz: d / 2 }, sleepSpots: [[1.0, -2.5, 0.12]] };
}

// Huge 3-Story Multi-Floor Building (Ground 0m -> Floor 2 at 3.6m -> Top Roof Floor at 7.2m)
// Green Crates on Ground & 2nd floor, RED High-Tier Crate on Top Floor!
function megaLayout(rng) {
  const w = 16, d = 12, fh = 3.6, t = 0.3;
  const conc = [0x828588, 0x7a7d79, 0x8b8378][Math.floor(rng() * 3)];
  const trim = 0x4c5156, dark = 0x2a2d30, stairC = 0x676b6e;
  const P = [];
  const floors = [];

  // Deep foundation + Ground floor slab
  P.push(box(w + 0.8, 3.2, d + 0.8, 0x5c5b58, { y: -1.6 }));
  P.push(box(w, 0.16, d, 0x62625e, { y: 0.08, vary: 0.08 }));
  floors.push({ x: 0, z: 0, hx: w / 2, hz: d / 2, y: 0.16 });

  // Outer Perimeter Columns (full height 10.2m)
  for (const cx of [-7.7, -2.6, 2.6, 7.7]) {
    for (const cz of [-5.7, 5.7]) {
      P.push(box(0.55, fh * 2 + 1.4, 0.55, trim, { x: cx, y: (fh * 2 + 1.4) / 2, z: cz }));
    }
  }

  // Story 1 & Story 2 outer walls (with wide open entrance at front z=+6, x in [-2.4..2.4], plus big window bays!)
  for (let fl = 0; fl < 2; fl++) {
    const by = fl * fh;
    // Back wall solid with broken upper windows
    P.push(box(w, fh, t, conc, { y: by + fh / 2, z: -d / 2, vary: 0.12 }));
    // Left & Right walls
    P.push(box(t, fh, d, conc, { x: -w / 2, y: by + fh / 2, vary: 0.12 }));
    P.push(box(t, fh, d, conc, { x: w / 2, y: by + fh / 2, vary: 0.12 }));
    // Front wall left & right of wide doorway
    P.push(box(5.6, fh, t, conc, { x: -5.2, y: by + fh / 2, z: d / 2, vary: 0.12 }));
    P.push(box(5.6, fh, t, conc, { x: 5.2, y: by + fh / 2, z: d / 2, vary: 0.12 }));
    if (fl === 1) {
      // Balcony rail above entrance on floor 2
      P.push(box(4.8, 1.0, t, trim, { x: 0, y: by + 0.5, z: d / 2 }));
    } else {
      P.push(box(5.0, 0.6, t + 0.1, trim, { x: 0, y: by + fh - 0.3, z: d / 2 }));
    }
    // Dark broken window openings visually recessed on walls
    for (const wx of [-5.2, 5.2]) {
      P.push(box(2.6, 1.4, t + 0.08, dark, { x: wx, y: by + 1.9, z: d / 2 }));
      P.push(box(2.6, 1.4, t + 0.08, dark, { x: wx, y: by + 1.9, z: -d / 2 }));
    }
    for (const wz of [-2.6, 2.6]) {
      P.push(box(t + 0.08, 1.4, 2.4, dark, { x: -w / 2, y: by + 1.9, z: wz }));
      P.push(box(t + 0.08, 1.4, 2.4, dark, { x: w / 2, y: by + 1.9, z: wz }));
    }
  }

  // Floor 2 slab (y = 3.6): leaves right stairwell open (x > 4.2, z > -3.4)
  P.push(box(12.2, 0.24, d, 0x6b6c6a, { x: -1.9, y: fh - 0.12, vary: 0.08 }));
  P.push(box(3.8, 0.24, 2.8, 0x6b6c6a, { x: 6.1, y: fh - 0.12, z: -4.6 }));
  floors.push({ x: -1.9, z: 0, hx: 6.1, hz: d / 2, y: fh });
  floors.push({ x: 6.1, z: -4.6, hx: 1.9, hz: 1.4, y: fh });

  // Staircase 1 (Ground -> Floor 2): right side x=6.1, z goes +4.2 -> -3.0 (8 steps, +0.45m each)
  for (let i = 0; i < 8; i++) {
    const sy = (i + 1) * (fh / 8);
    const sz = 4.2 - i * 0.92;
    P.push(box(3.2, 0.35, 1.0, stairC, { x: 6.1, y: sy - 0.17, z: sz }));
    floors.push({ x: 6.1, z: sz, hx: 1.65, hz: 0.56, y: sy });
  }

  // Floor 3 / Top Roof slab (y = 7.2): leaves left stairwell open (x < -4.2, z < 3.4)
  P.push(box(12.2, 0.26, d, 0x646668, { x: 1.9, y: fh * 2 - 0.13, vary: 0.1 }));
  P.push(box(3.8, 0.26, 2.8, 0x646668, { x: -6.1, y: fh * 2 - 0.13, z: 4.6 }));
  floors.push({ x: 1.9, z: 0, hx: 6.1, hz: d / 2, y: fh * 2 });
  floors.push({ x: -6.1, z: 4.6, hx: 1.9, hz: 1.4, y: fh * 2 });

  // Staircase 2 (Floor 2 -> Top Roof): left side x=-6.1, z goes -4.2 -> +3.0 (8 steps, +0.45m each)
  for (let i = 0; i < 8; i++) {
    const sy = fh + (i + 1) * (fh / 8);
    const sz = -4.2 + i * 0.92;
    P.push(box(3.2, 0.35, 1.0, stairC, { x: -6.1, y: sy - 0.17, z: sz }));
    floors.push({ x: -6.1, z: sz, hx: 1.65, hz: 0.56, y: sy });
  }

  // Rooftop low parapet walls + roof shack + tall radio tower (so player spots huge buildings from far away!)
  const ry = fh * 2;
  P.push(box(w, 1.15, t, trim, { y: ry + 0.57, z: -d / 2 }));
  P.push(box(w, 1.15, t, trim, { y: ry + 0.57, z: d / 2 }));
  P.push(box(t, 1.15, d, trim, { x: -w / 2, y: ry + 0.57 }));
  P.push(box(t, 1.15, d, trim, { x: w / 2, y: ry + 0.57 }));
  // Rooftop mechanical room & steel radio mast
  P.push(box(3.8, 2.6, 3.2, 0x52575c, { x: 5.2, y: ry + 1.3, z: -3.4 }));
  P.push(part(new THREE.CylinderGeometry(0.12, 0.2, 6.2, 6), 0x8b3a2e, { x: 5.2, y: ry + 5.4, z: -3.4 }));
  P.push(box(1.8, 0.1, 0.1, 0xcc4433, { x: 5.2, y: ry + 7.5, z: -3.4 }));
  // Red beacon box at mast top
  P.push(box(0.35, 0.35, 0.35, 0xff2222, { x: 5.2, y: ry + 8.6, z: -3.4 }));

  // Outer perimeter walls act as solid walls on all floors (keeping doorway open)
  const walls = [
    { x: 0, z: -d / 2, hx: w / 2, hz: 0.25 },
    { x: -w / 2, z: 0, hx: 0.25, hz: d / 2 },
    { x: w / 2, z: 0, hx: 0.25, hz: d / 2 },
    { x: -5.2, z: d / 2, hx: 2.8, hz: 0.25 },
    { x: 5.2, z: d / 2, hx: 2.8, hz: 0.25 },
  ];

  // Green medium crates on Ground & 2nd floor, RED powerful high-loot crate on Top Roof!
  const crates = [
    [-4.5, -2.5, 'green', 0.16],
    [1.8, -3.5, 'green', fh],
    [1.6, 1.2, 'red', fh * 2],
  ];
  const sleepSpots = [
    [-1.2, -3.5, 0.16],
    [-0.5, 2.2, fh],
    [0.5, -2.4, fh * 2],
  ];
  return { parts: P, walls, floors, crates, sleepSpots };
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
    this.trees = []; this.rocks = []; this.bushes = []; this.crates = []; this.bags = [];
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
    if (save) {
      for (const id of save.chopped || []) if (this.trees[id]) { this.trees[id].alive = false; }
      for (const id of save.mined || []) if (this.rocks[id]) { this.rocks[id].alive = false; }
    }
    this._instance(this.trees, this.treeGeos, this.mat, true);
    this._instance(this.rocks, this.rockGeos, this.plainMat, true);
    this._instance(this.bushes.map(b => (b.type = 0, b)), [this.bushGeo], this.mat, false);
    for (const tr of this.trees) if (tr.alive) tr.col = this.grid.add({ kind: 'circle', x: tr.x, z: tr.z, r: 0.32 * tr.s + 0.05, ref: tr });
    for (const r of this.rocks) if (r.alive) r.col = this.grid.add({ kind: 'circle', x: r.x, z: r.z, r: 0.95 * r.s, ref: r });
    for (const b of this.bushes) b.col = this.grid.add({ kind: 'circle', x: b.x, z: b.z, r: 0.7, solid: false, ref: b });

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
          m.position.set(x, h - 0.05, z);
          m.rotation.y = rp.yaw + (brng() - 0.5) * 0.9;
          m.castShadow = true; m.receiveShadow = true;
          this.scene.add(m);
          this.grid.add({ kind: 'circle', x, z, r: 1.9, ref: { kind: 'wreck' } });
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
      mesh.castShadow = shadow && this.G.settings.shadows;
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

  _placeBuilding(s, lay) {
    const cos = Math.cos(s.rot), sin = Math.sin(s.rot);
    const rot = (x, z) => [x * cos + z * sin, -x * sin + z * cos];
    const odd = Math.round(s.rot / (Math.PI / 2)) % 2 !== 0;
    const geo = mergeGeometries(lay.parts);
    const mesh = new THREE.Mesh(geo, this.plainMat);
    mesh.position.set(s.x, s.h, s.z); mesh.rotation.y = s.rot;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    for (const w of lay.walls) {
      const [x, z] = rot(w.x, w.z);
      this.grid.add({ kind: 'box', x: s.x + x, z: s.z + z, hx: odd ? w.hz : w.hx, hz: odd ? w.hx : w.hz, ref: { kind: 'building' } });
    }
    const floors = lay.floors || (lay.floor ? [{ ...lay.floor, y: 0.06 }] : []);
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
      const cy = ly !== undefined ? s.h + ly : s.h + (lay.floor ? 0.06 : 0);
      this._addCrate(s.x + x, s.z + z, s.rot, table, cy);
    }
    if (lay.sleepSpots) {
      for (const [sx, sz, sy] of lay.sleepSpots) {
        const [x, z] = rot(sx, sz);
        this.sleepSpots.push({ x: s.x + x, y: s.h + sy, z: s.z + z });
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
    c.col = this.grid.add({ kind: 'circle', x, z, r: 0.55, solid: y === undefined || y < this.terrain.getHeight(x, z) + 1.5, ref: c });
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
    const rolls = c.table === 'red' ? 5 : c.table === 'green' ? 3 : 3;
    return rollLoot(c.table, rolls);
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
      tr.mesh.setMatrixAt(tr.idx, this._zero);
      tr.mesh.instanceMatrix.needsUpdate = true;
      this.grid.remove(tr.col);
      this._addStump(tr);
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
      r.mesh.setMatrixAt(r.idx, this._zero);
      r.mesh.instanceMatrix.needsUpdate = true;
      this.grid.remove(r.col);
      gained.stone = (gained.stone || 0) + 3;
      return { gained, destroyed: true };
    }
    return { gained, destroyed: false };
  }

  dropBag(x, z, items) {
    if (!this._bagGeo) this._bagGeo = part(new THREE.IcosahedronGeometry(0.3, 1), 0x6a5236, { sy: 0.7, y: 0.18, jit: 0.06, seed: 3 });
    const mesh = new THREE.Mesh(this._bagGeo, this.plainMat);
    mesh.position.set(x, this.terrain.getHeight(x, z), z);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const b = { kind: 'bag', items, mesh, t: 0 };
    b.col = this.grid.add({ kind: 'circle', x, z, r: 0.6, solid: false, ref: b });
    this.bags.push(b);
  }
  takeBag(b) {
    this.scene.remove(b.mesh);
    this.grid.remove(b.col);
    this.bags.splice(this.bags.indexOf(b), 1);
    return b.items;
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
      b.mesh.rotation.y += dt;
      if (b.t > 300) this.takeBag(b);
    }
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
      chopped: this.trees.filter(t => !t.alive).map(t => t.id),
      mined: this.rocks.filter(r => !r.alive).map(r => r.id),
      lootedT: this.crates.filter(c => c.looted).map(c => [c.id, Math.max(1, Math.round(c.respawnT))]),
      bushes: this.bushes.filter(b => b.harvested >= 0).map(b => [b.id, b.harvested]),
    };
  }
}
