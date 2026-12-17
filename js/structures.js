import * as THREE from 'three';
import { part, mergeGeometries } from './utils.js';
import { WATER } from './terrain.js';
import { BUILD_MATS, BUILD_PIECES } from './items.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

const GRID = 3.0;
const WALL_H = 2.8;
const FOUND_H = 0.28;

function campfireGeo() {
  const P = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    P.push(part(new THREE.DodecahedronGeometry(0.18, 0), 0x77746d, { x: Math.cos(a) * 0.55, y: 0.11, z: Math.sin(a) * 0.55, vary: 0.2 }));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    P.push(part(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 6), 0x5c3c22, { y: 0.14, rx: Math.PI / 2 - 0.35, ry: a }));
  }
  P.push(part(new THREE.ConeGeometry(0.28, 0.55, 6), 0xff7722, { y: 0.32 }));
  return mergeGeometries(P);
}

function workbenchGeo() {
  const P = [];
  const wood = 0x7d5532, darkWood = 0x56381e, steel = 0x7d8790, red = 0xb52b24, dark = 0x26292d;
  // 4 sturdy legs + lower tool shelf
  for (const [lx, lz] of [[-0.72, -0.34], [0.72, -0.34], [-0.72, 0.34], [0.72, 0.34]]) {
    P.push(box(0.12, 0.86, 0.12, darkWood, { x: lx, y: 0.43, z: lz }));
  }
  P.push(box(1.48, 0.08, 0.72, darkWood, { y: 0.24 }));
  // Thick plank tabletop
  P.push(box(1.72, 0.12, 0.92, wood, { y: 0.90, vary: 0.1 }));
  // Back tool pegboard rail
  P.push(box(1.64, 0.48, 0.06, darkWood, { y: 1.18, z: -0.42 }));
  // Red steel toolbox on top-left
  P.push(box(0.46, 0.24, 0.28, red, { x: -0.46, y: 1.08, z: -0.05 }));
  P.push(box(0.18, 0.05, 0.05, dark, { x: -0.46, y: 1.22, z: -0.05 }));
  // Forged steel mini-anvil / bench vise on right
  P.push(box(0.32, 0.14, 0.18, steel, { x: 0.48, y: 1.03, z: 0.08 }));
  P.push(box(0.16, 0.12, 0.24, dark, { x: 0.55, y: 0.96, z: 0.38 }));
  // Spare plank & hammer lying on bench
  P.push(box(0.38, 0.04, 0.05, wood, { x: 0.04, y: 0.98, z: 0.14, ry: 0.35 }));
  P.push(box(0.12, 0.06, 0.06, steel, { x: 0.18, y: 0.99, z: 0.08, ry: 0.35 }));
  return mergeGeometries(P);
}

function wallGeo() {
  const P = [];
  for (let i = -3; i <= 3; i++) {
    const h = 1.22 + ((i * 7) % 3) * 0.06;
    P.push(part(new THREE.CylinderGeometry(0.15, 0.17, h, 6), 0x6f4c2f, { x: i * 0.35, y: h / 2, vary: 0.15 }));
    P.push(part(new THREE.ConeGeometry(0.15, 0.24, 6), 0x7c5737, { x: i * 0.35, y: h + 0.12 }));
  }
  P.push(box(2.6, 0.16, 0.12, 0x5a3b22, { y: 0.45, z: 0.16 }));
  P.push(box(2.6, 0.16, 0.12, 0x5a3b22, { y: 1.0, z: 0.16 }));
  return mergeGeometries(P);
}

function spikesGeo() {
  const P = [box(1.7, 0.14, 1.3, 0x5d3e24, { y: 0.07 })];
  for (let ix = -1; ix <= 1; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      P.push(part(new THREE.ConeGeometry(0.08, 0.78, 5), 0x86613e, {
        x: ix * 0.48, y: 0.42, z: iz * 0.38, rx: (iz * 0.15), rz: (-ix * 0.15),
      }));
    }
  }
  return mergeGeometries(P);
}

function torchGeo() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.06, 0.09, 2.3, 6), 0x5b3d24, { y: 1.15 }),
    part(new THREE.CylinderGeometry(0.11, 0.07, 0.28, 6), 0x2e241c, { y: 2.35 }),
    part(new THREE.ConeGeometry(0.11, 0.32, 6), 0xffaa22, { y: 2.6 }),
  ]);
}

// ----- Procedural Free-Build House Piece Geometries (7 pieces × 3 materials) -----
function buildPieceGeo(piece, matDef) {
  const c = matDef.col, t = matDef.trim, v = matDef.id === 'iron' ? 0.05 : 0.12;
  const P = [];
  const edgeZ = -GRID / 2; // -1.5m aligns flush on foundation edge; rotating 0/90/180/270 covers all 4 sides!

  if (piece === 'foundation') {
    // Deep support skirt so uneven hillsides NEVER leave floating gaps under foundations
    P.push(box(GRID + 0.06, 1.4, GRID + 0.06, t, { y: -0.7, vary: v }));
    // Walkable 3x3 top slab
    P.push(box(GRID + 0.04, FOUND_H, GRID + 0.04, c, { y: FOUND_H / 2, vary: v }));
    // Edge beams / plank lines
    P.push(box(GRID + 0.08, 0.08, 0.12, t, { y: FOUND_H - 0.02, z: -GRID / 2 }));
    P.push(box(GRID + 0.08, 0.08, 0.12, t, { y: FOUND_H - 0.02, z: GRID / 2 }));
    P.push(box(0.12, 0.08, GRID + 0.08, t, { x: -GRID / 2, y: FOUND_H - 0.02 }));
    P.push(box(0.12, 0.08, GRID + 0.08, t, { x: GRID / 2, y: FOUND_H - 0.02 }));
  } else if (piece === 'wall_full') {
    P.push(box(GRID, WALL_H, 0.22, c, { y: WALL_H / 2, z: edgeZ, vary: v }));
    // Structural studs / trim pillars at both ends + top & bottom beams
    P.push(box(0.16, WALL_H + 0.04, 0.28, t, { x: -GRID / 2 + 0.06, y: WALL_H / 2, z: edgeZ }));
    P.push(box(0.16, WALL_H + 0.04, 0.28, t, { x:  GRID / 2 - 0.06, y: WALL_H / 2, z: edgeZ }));
    P.push(box(GRID + 0.06, 0.14, 0.28, t, { y: WALL_H - 0.06, z: edgeZ }));
    P.push(box(GRID + 0.06, 0.14, 0.28, t, { y: 0.07, z: edgeZ }));
  } else if (piece === 'wall_door') {
    // Real walk-through doorway (1.16m clear opening in center, 2.15m tall!)
    P.push(box(0.92, WALL_H, 0.22, c, { x: -1.04, y: WALL_H / 2, z: edgeZ, vary: v }));
    P.push(box(0.92, WALL_H, 0.22, c, { x:  1.04, y: WALL_H / 2, z: edgeZ, vary: v }));
    P.push(box(1.20, 0.65, 0.22, c, { x: 0, y: WALL_H - 0.325, z: edgeZ, vary: v }));
    // Door jamb frame
    P.push(box(0.10, 2.20, 0.28, t, { x: -0.58, y: 1.10, z: edgeZ }));
    P.push(box(0.10, 2.20, 0.28, t, { x:  0.58, y: 1.10, z: edgeZ }));
    P.push(box(1.26, 0.12, 0.28, t, { x: 0, y: 2.18, z: edgeZ }));
    P.push(box(GRID + 0.04, 0.14, 0.28, t, { y: WALL_H - 0.06, z: edgeZ }));
  } else if (piece === 'wall_win') {
    // Wall with framed open window (sill at 1.05m, header at 2.15m)
    P.push(box(GRID, 1.05, 0.22, c, { y: 0.525, z: edgeZ, vary: v }));
    P.push(box(GRID, 0.65, 0.22, c, { y: WALL_H - 0.325, z: edgeZ, vary: v }));
    P.push(box(0.84, 1.15, 0.22, c, { x: -1.08, y: 1.60, z: edgeZ, vary: v }));
    P.push(box(0.84, 1.15, 0.22, c, { x:  1.08, y: 1.60, z: edgeZ, vary: v }));
    // Window sill, lintel & center mullion
    P.push(box(1.42, 0.10, 0.30, t, { y: 1.05, z: edgeZ }));
    P.push(box(1.42, 0.10, 0.30, t, { y: 2.15, z: edgeZ }));
    P.push(box(0.08, 1.10, 0.14, t, { y: 1.60, z: edgeZ }));
    P.push(box(GRID + 0.04, 0.14, 0.28, t, { y: WALL_H - 0.06, z: edgeZ }));
  } else if (piece === 'corner') {
    // 90-degree L-corner wall joint spanning North (-Z) & West (-X) edges meeting at (-1.5, -1.5)
    P.push(box(GRID, WALL_H, 0.22, c, { y: WALL_H / 2, z: edgeZ, vary: v }));
    P.push(box(0.22, WALL_H, GRID, c, { x: edgeZ, y: WALL_H / 2, vary: v }));
    // Heavy reinforced corner column + top beams
    P.push(box(0.32, WALL_H + 0.06, 0.32, t, { x: edgeZ, y: WALL_H / 2, z: edgeZ }));
    P.push(box(GRID + 0.06, 0.14, 0.28, t, { y: WALL_H - 0.06, z: edgeZ }));
    P.push(box(0.28, 0.14, GRID + 0.06, t, { x: edgeZ, y: WALL_H - 0.06 }));
  } else if (piece === 'roof') {
    // Walkable 3x3 roof/ceiling slab with slight eaves trim
    P.push(box(GRID + 0.18, 0.22, GRID + 0.18, c, { y: 0.11, vary: v }));
    P.push(box(GRID + 0.24, 0.10, 0.14, t, { y: 0.19, z: -GRID / 2 - 0.06 }));
    P.push(box(GRID + 0.24, 0.10, 0.14, t, { y: 0.19, z:  GRID / 2 + 0.06 }));
    P.push(box(0.14, 0.10, GRID + 0.24, t, { x: -GRID / 2 - 0.06, y: 0.19 }));
    P.push(box(0.14, 0.10, GRID + 0.24, t, { x:  GRID / 2 + 0.06, y: 0.19 }));
  } else if (piece === 'stairs') {
    // 8-step smooth walkable staircase climbing from z = +1.5 (0m) up to z = -1.5 (2.8m)
    const steps = 8;
    const stepH = WALL_H / steps;
    const stepD = GRID / steps;
    for (let i = 0; i < steps; i++) {
      const h = (i + 1) * stepH;
      const sz = GRID / 2 - (i + 0.5) * stepD;
      const thick = i === 0 ? stepH : 0.34;
      P.push(box(GRID - 0.16, thick, stepD + 0.04, c, { y: h - thick * 0.5, z: sz, vary: v }));
      P.push(box(GRID - 0.12, 0.045, 0.07, t, { y: h, z: sz + stepD * 0.42 }));
    }
    // Side stringer beams / railings
    P.push(box(0.14, 0.30, 3.9, t, { x: -GRID / 2 + 0.07, y: WALL_H / 2 + 0.15, rx: Math.atan2(WALL_H, GRID) }));
    P.push(box(0.14, 0.30, 3.9, t, { x:  GRID / 2 - 0.07, y: WALL_H / 2 + 0.15, rx: Math.atan2(WALL_H, GRID) }));
  } else if (piece === 'door') {
    // Ghost preview of hinged door sitting centered in doorway edgeZ (-1.5m)
    const isIron = matDef.id === 'iron';
    const dc = isIron ? 0x52606d : 0x7b5230;
    const dt = isIron ? 0x2f3942 : 0x4b311b;
    const dw = 1.12, dh = 2.12;
    P.push(box(dw, dh, 0.10, dc, { x: 0, y: dh / 2, z: edgeZ, vary: isIron ? 0.04 : 0.10 }));
    P.push(box(dw + 0.04, 0.12, 0.13, dt, { x: 0, y: 0.34, z: edgeZ }));
    P.push(box(dw + 0.04, 0.12, 0.13, dt, { x: 0, y: dh - 0.34, z: edgeZ }));
    if (isIron) {
      P.push(box(dw + 0.04, 0.12, 0.14, dt, { x: 0, y: dh * 0.5, z: edgeZ }));
      P.push(box(0.42, 0.22, 0.14, 0x161b20, { x: 0, y: 1.56, z: edgeZ }));
    } else {
      P.push(box(dw * 0.96, 0.10, 0.12, dt, { x: 0, y: dh * 0.5, z: edgeZ, rz: 0.72 }));
    }
    P.push(box(0.14, 0.06, 0.22, isIron ? 0xd0d8e0 : 0xd4a644, { x: dw * 0.36, y: 1.02, z: edgeZ }));
  }
  return mergeGeometries(P);
}

// Shared hinged door leaf builder (hinge at local x=0, leaf extends +X by w, bottom at y=0)
export function buildDoorLeafGeo(w, h, matType = 'wood') {
  const isIron = matType === 'iron';
  const dc = isIron ? 0x52606d : 0x7b5230;
  const dt = isIron ? 0x2d3740 : 0x4b311b;
  const knob = isIron ? 0xcbd5e1 : 0xd9a441;
  const P = [
    box(w, h, 0.10, dc, { x: w / 2, y: h / 2, vary: isIron ? 0.04 : 0.11 }),
    // Top & bottom horizontal cross-bars
    box(w + 0.02, 0.12, 0.13, dt, { x: w / 2, y: 0.28 }),
    box(w + 0.02, 0.12, 0.13, dt, { x: w / 2, y: h - 0.28 }),
    // Heavy strap hinges on hinge side (x near 0)
    box(0.24, 0.09, 0.14, 0x22262b, { x: 0.12, y: 0.42 }),
    box(0.24, 0.09, 0.14, 0x22262b, { x: 0.12, y: h - 0.42 }),
    // Handle / doorknob on BOTH front & back faces
    box(0.15, 0.06, 0.24, knob, { x: w - 0.16, y: 1.02 }),
  ];
  if (isIron) {
    // Reinforced steel middle cross-bar, outer steel frame rails, rivets & barred peep-grate!
    P.push(box(w + 0.02, 0.13, 0.14, dt, { x: w / 2, y: h * 0.50 }));
    P.push(box(0.10, h, 0.13, dt, { x: 0.05, y: h / 2 }));
    P.push(box(0.10, h, 0.13, dt, { x: w - 0.05, y: h / 2 }));
    P.push(box(0.40, 0.22, 0.14, 0x11161c, { x: w / 2, y: Math.min(h - 0.48, 1.56) }));
    P.push(box(0.05, 0.22, 0.15, dt, { x: w / 2 - 0.10, y: Math.min(h - 0.48, 1.56) }));
    P.push(box(0.05, 0.22, 0.15, dt, { x: w / 2 + 0.10, y: Math.min(h - 0.48, 1.56) }));
  } else {
    // Diagonal timber brace & plank grooves for rustic wood door
    P.push(box(w * 0.92, 0.10, 0.12, dt, { x: w / 2, y: h * 0.52, rz: 0.68 }));
    P.push(box(0.05, h - 0.12, 0.12, dt, { x: w * 0.33, y: h / 2 }));
    P.push(box(0.05, h - 0.12, 0.12, dt, { x: w * 0.67, y: h / 2 }));
  }
  return mergeGeometries(P);
}

function turretGeo() {
  const P = [
    part(new THREE.CylinderGeometry(0.26, 0.42, 0.72, 8), 0x334155, { y: 0.36 }),
    part(new THREE.BoxGeometry(0.46, 0.34, 0.56), 0x475569, { y: 0.95 }),
    part(new THREE.CylinderGeometry(0.055, 0.06, 0.82, 8), 0x1e293b, { y: 0.98, z: 0.56, rx: Math.PI / 2 }),
    part(new THREE.BoxGeometry(0.18, 0.14, 0.24), 0x991b1b, { x: 0.26, y: 0.92, z: -0.05 }),
    part(new THREE.SphereGeometry(0.07, 8, 8), 0xef4444, { y: 1.20 }),
  ];
  return mergeGeometries(P);
}
function landmineGeo() {
  const P = [
    part(new THREE.CylinderGeometry(0.28, 0.32, 0.10, 12), 0x3f4f3a, { y: 0.05 }),
    part(new THREE.CylinderGeometry(0.10, 0.12, 0.04, 10), 0xef4444, { y: 0.12 }),
  ];
  return mergeGeometries(P);
}
function bedGeo() {
  const frame = 0x6b4423, wool = 0xe9e4d8, sheet = 0xb94a48, pillow = 0xf5f1e6;
  const P = [
    box(1.06, 0.26, 2.06, frame, { y: 0.13 }),
    box(1.0, 0.18, 1.96, wool, { y: 0.35, vary: 0.04 }),
    box(1.0, 0.07, 1.30, sheet, { y: 0.47, z: -0.30 }),
    box(0.80, 0.14, 0.38, pillow, { y: 0.50, z: 0.74, vary: 0.03 }),
    box(1.06, 0.62, 0.10, frame, { y: 0.40, z: 1.0 }),
    box(1.06, 0.40, 0.10, frame, { y: 0.28, z: -1.0 }),
  ];
  return mergeGeometries(P);
}
const HP_MAX = { workbench: 180, campfire: 80, wall: 220, spikes: 140, torch_post: 70, turret: 260, landmine: 40, bed: 100 };

export class Structures {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.grid = G.grid;
    this.list = [];
    this.geos = {
      workbench: workbenchGeo(),
      campfire: campfireGeo(),
      wall: wallGeo(),
      spikes: spikesGeo(),
      torch_post: torchGeo(),
      turret: turretGeo(),
      landmine: landmineGeo(),
      bed: bedGeo(),
    };
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
    this.buildMats = {};
    this.buildGeos = {};
    for (const m of BUILD_MATS) {
      this.buildMats[m.id] = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: m.rough, metalness: m.metal,
      });
      for (const p of BUILD_PIECES) {
        this.buildGeos[`${p.id}_${m.id}`] = buildPieceGeo(p.id, m);
      }
    }

    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x33ff88, transparent: true, opacity: 0.46, depthWrite: false });
    this.ghost = null;
    this.ghostKey = null;
    this.ghostType = null;
    this.ghostValid = false;
    this.ghostPos = new THREE.Vector3();
    this.ghostRot = 0;

    // Free-Build Hammer active selection
    this.buildPiece = 'foundation';
    this.buildMat = 'wood';
    this.buildRotStep = 0; // 0..3 -> 0°, 90°, 180°, 270°
  }

  hasWorkbenchNear(x, z, radius = 5.5) {
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (s.type === 'workbench' && Math.hypot(s.x - x, s.z - z) <= radius) return true;
    }
    return false;
  }

  selectBuild(piece, mat) {
    if (piece && BUILD_PIECES.some(p => p.id === piece)) this.buildPiece = piece;
    if (mat && BUILD_MATS.some(m => m.id === mat)) this.buildMat = mat;
    if (this.G.ui && this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
  }

  rotateBuild() {
    this.buildRotStep = (this.buildRotStep + 1) % 4;
    if (this.G.audio) this.G.audio.empty();
    if (this.G.ui) this.G.ui.toast(`🔄 تدوير البناء (${this.buildRotStep * 90}°)`);
  }

  load(saved) {
    if (!saved) return;
    for (const s of saved) {
      if (s.type === 'freebuild' && s.piece && s.mat) {
        this.placeFreeBuild(s.piece, s.mat, s.x, s.y !== undefined ? s.y : this.G.terrain.getHeight(s.x, s.z), s.z, s.rot || 0, s.hp);
      } else {
        this.place(s.type, s.x, s.z, s.rot || 0, s.hp);
      }
    }
  }

  place(type, x, z, rot, hp) {
    const geo = this.geos[type];
    if (!geo) return null;
    const y = this.G.terrain.getHeight(x, z);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const s = {
      kind: 'structure',
      type, x, y, z, rot,
      hp: hp !== undefined ? hp : (HP_MAX[type] || 120),
      mesh,
      light: null,
      lightSpec: null,
      cols: [],
      t: Math.random() * 10,
    };

    if (type === 'campfire' || type === 'torch_post') {
      const ly = type === 'campfire' ? y + 0.85 : y + 2.7;
      const base = type === 'campfire' ? 8 : 6;
      const dist = type === 'campfire' ? 18 : 15;
      // Fed dynamically into fixed LightPool (ZERO WebGL shader recompiles when placing or destroying!)
      s.lightSpec = { y: ly, base, intensity: base, dist };
    }

    if (type === 'workbench') {
      s.col = this.grid.add({ kind: 'obb', x, z, hx: 0.90, hz: 0.50, cos: Math.cos(rot), sin: Math.sin(rot), top: y + 0.96, ref: s });
      s.cols.push(s.col);
    } else if (type === 'wall') {
      s.col = this.grid.add({ kind: 'obb', x, z, hx: 1.35, hz: 0.28, cos: Math.cos(rot), sin: Math.sin(rot), top: y + 1.36, ref: s });
      s.cols.push(s.col);
    } else if (type === 'campfire') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.65, top: y + 0.45, ref: s });
      s.cols.push(s.col);
    } else if (type === 'torch_post') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.22, ref: s });
      s.cols.push(s.col);
    } else if (type === 'turret') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.55, top: y + 1.25, ref: s });
    } else if (type === 'bed') {
      s.col = this.grid.add({ kind: 'obb', x, z, hx: 0.56, hz: 1.05, cos: Math.cos(rot), sin: Math.sin(rot), top: y + 0.55, ref: s });
      s.cols.push(s.col);
    } else if (type === 'landmine') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.35, solid: false, ref: s });
    } else if (type === 'spikes') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.9, solid: false, ref: s });
      s.cols.push(s.col);
    }

    if (this.G.engine) this.G.engine.applyToObject(mesh);
    this.list.push(s);
    return s;
  }

  placeFreeBuild(piece, matId, x, y, z, rot, hp) {
    const key = `${piece}_${matId}`;
    const geo = this.buildGeos[key];
    const matObj = this.buildMats[matId];
    const pDef = BUILD_PIECES.find(p => p.id === piece);
    const mDef = BUILD_MATS.find(m => m.id === matId);
    if (!geo || !matObj || !pDef || !mDef) return null;

    const cos = Math.cos(rot), sin = Math.sin(rot);
    const toW = (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
    const edgeZ = -GRID / 2;

    // Interactive hinged door piece (wood/stone = destructible with HP %; iron = indestructible with knock feedback!)
    if (piece === 'door' && this.G.props && typeof this.G.props.addDoor === 'function') {
      const [dx, dz] = toW(0, edgeZ);
      const doorMat = matId === 'iron' ? 'iron' : 'wood';
      const maxHp = matId === 'iron' ? Infinity : Math.round(pDef.hp * (matId === 'stone' ? 1.75 : 1.0));
      const door = this.G.props.addDoor(dx, y, dz, 1.12, 2.12, rot, doorMat, {
        hp: hp !== undefined ? hp : maxHp,
        maxHp,
        fromBuild: true,
      });
      const s = {
        kind: 'structure',
        type: 'freebuild',
        piece: 'door',
        mat: matId,
        x, y, z, rot,
        hp: door.hp,
        maxHp: door.maxHp,
        mesh: door.root,
        door,
        light: null,
        cols: door.col ? [door.col] : [],
        t: 0,
      };
      door.structRef = s;
      this.list.push(s);
      return s;
    }

    const mesh = new THREE.Mesh(geo, matObj);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (this.G.engine) this.G.engine.applyToObject(mesh);

    const maxHp = Math.round(pDef.hp * mDef.hpMult);
    const s = {
      kind: 'structure',
      type: 'freebuild',
      piece,
      mat: matId,
      x, y, z, rot,
      hp: hp !== undefined ? hp : maxHp,
      maxHp,
      mesh,
      light: null,
      cols: [],
      t: 0,
    };

    const addOBB = (lx, lz, hx, hz, top, solid = true, rExtra = 0, minY = undefined, isCeiling = false, isStairStep = false) => {
      const [wx, wz] = toW(lx, lz);
      const c2 = Math.cos(rot + rExtra), s2 = Math.sin(rot + rExtra);
      const colObj = { kind: 'obb', x: wx, z: wz, hx, hz, cos: c2, sin: s2, solid, top, ref: s };
      if (minY !== undefined) colObj.minY = minY;
      if (isCeiling) colObj.isCeiling = true;
      if (isStairStep) colObj.isStairStep = true;
      const col = this.grid.add(colObj);
      s.cols.push(col);
      return col;
    };

    if (piece === 'foundation') {
      addOBB(0, 0, GRID / 2, GRID / 2, y + FOUND_H, true, 0, y - 0.20, true);
    } else if (piece === 'roof') {
      addOBB(0, 0, GRID / 2 + 0.08, GRID / 2 + 0.08, y + 0.22, true, 0, y - 0.04, true);
    } else if (piece === 'wall_full') {
      addOBB(0, edgeZ, GRID / 2, 0.18, y + WALL_H, true, 0, y - 0.15);
    } else if (piece === 'wall_win') {
      // Real architectural window opening (x in [-0.66..0.66], y in [1.05..2.12]): solid to players, open to Sun rays!
      addOBB(0, edgeZ, GRID / 2, 0.18, y + 1.05, true, 0, y - 0.15);
      addOBB(0, edgeZ, GRID / 2, 0.18, y + WALL_H, true, 0, y + 2.12, true);
      addOBB(-1.08, edgeZ, 0.42, 0.18, y + 2.14, true, 0, y + 1.02);
      addOBB( 1.08, edgeZ, 0.42, 0.18, y + 2.14, true, 0, y + 1.02);
    } else if (piece === 'wall_door') {
      // Left & right solid wall sections + overhead doorway lintel leaving a real 1.16m open doorway!
      addOBB(-1.04, edgeZ, 0.46, 0.18, y + WALL_H, true, 0, y - 0.15);
      addOBB( 1.04, edgeZ, 0.46, 0.18, y + WALL_H, true, 0, y - 0.15);
      addOBB(0, edgeZ, 0.62, 0.18, y + WALL_H, true, 0, y + 2.16, true);
    } else if (piece === 'corner') {
      // Solid 90° L-corner (two perpendicular solid wall arms!)
      addOBB(0, edgeZ, GRID / 2, 0.18, y + WALL_H, true, 0, y - 0.15);
      addOBB(edgeZ, 0, 0.18, GRID / 2, y + WALL_H, true, 0, y - 0.15);
    } else if (piece === 'stairs') {
      // 8 walkable 3D steps with realistic underside clearance for stand / crouch / prone!
      const steps = 8;
      const stepH = WALL_H / steps;
      const stepD = GRID / steps;
      for (let i = 0; i < steps; i++) {
        const sz = GRID / 2 - (i + 0.5) * stepD;
        const top = y + (i + 1) * stepH;
        const minY = i === 0 ? y : top - 0.34;
        addOBB(0, sz, GRID / 2 - 0.08, stepD / 2 + 0.03, top, true, 0, minY, true, true);
      }
    }
    s.col = s.cols[0] || null;
    this.list.push(s);
    return s;
  }

  damage(s, amt) {
    if (s && s.door && this.G.props && this.G.props.hitDoor) {
      this.G.props.hitDoor(s.door, amt);
      return;
    }
    s.hp -= amt;
    if (s.hp <= 0) this.remove(s);
  }

  remove(s) {
    const idx = this.list.indexOf(s);
    if (idx < 0) return;
    this.list.splice(idx, 1);
    if (s.door && this.G.props && this.G.props.removeDoor) {
      this.G.props.removeDoor(s.door);
    } else {
      if (s.mesh) this.scene.remove(s.mesh);
      if (s.light) this.scene.remove(s.light);
      if (s.cols && s.cols.length) {
        for (const c of s.cols) this.grid.remove(c);
      } else if (s.col) {
        this.grid.remove(s.col);
      }
    }
    if (s.mat === 'stone' || s.mat === 'iron') this.G.particles.stone(s.x, s.y + 0.6, s.z);
    else this.G.particles.wood(s.x, s.y + 0.6, s.z);
  }

  _setGhostMesh(key, geo) {
    if (this.ghostKey !== key) {
      if (this.ghost) this.scene.remove(this.ghost);
      this.ghost = new THREE.Mesh(geo, this.ghostMat);
      this.scene.add(this.ghost);
      this.ghostKey = key;
    }
  }

  updateGhost(type, player) {
    if (!type || !this.geos[type]) {
      if (this.ghost) this.ghost.visible = false;
      this.ghostType = null;
      return;
    }
    this._setGhostMesh(`item_${type}`, this.geos[type]);
    this.ghostType = type;

    const dist = 3.5;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const x = player.pos.x + fx * dist;
    const z = player.pos.z + fz * dist;
    const y = this.G.terrain.getHeight(x, z);
    const valid = y > WATER + 0.35 && this.G.terrain.slope(x, z) < 0.88;
    this.ghostPos.set(x, y, z);
    this.ghostRot = player.yaw;
    this.ghostValid = valid;
    this.ghost.position.set(x, y + 0.02, z);
    this.ghost.rotation.y = player.yaw;
    this.ghost.visible = true;
    this.ghostMat.color.set(valid ? 0x33ff88 : 0xff3344);
  }

  // Smart 3.0m grid-snapping ghost preview for 🔨 Construction Hammer!
  updateBuildGhost(player) {
    const piece = this.buildPiece;
    const matId = this.buildMat;
    const key = `${piece}_${matId}`;
    const geo = this.buildGeos[key];
    if (!geo) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    this._setGhostMesh(`fb_${key}`, geo);
    this.ghostType = 'freebuild';

    const dist = 4.2;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const rawX = player.pos.x + fx * dist;
    const rawZ = player.pos.z + fz * dist;

    // Snap cleanly onto the 3m architectural house grid!
    let gx = Math.round(rawX / GRID) * GRID;
    let gz = Math.round(rawZ / GRID) * GRID;

    // Sample all 4 corners of the 3x3 tile so foundation floors NEVER let terrain grass poke through!
    const t = this.G.terrain;
    const baseY = t.getHeight(gx, gz);
    const maxCornerY = Math.max(
      baseY,
      t.getHeight(gx - 1.45, gz - 1.45),
      t.getHeight(gx + 1.45, gz - 1.45),
      t.getHeight(gx - 1.45, gz + 1.45),
      t.getHeight(gx + 1.45, gz + 1.45)
    );
    let snapFloorY = null;
    let bestD = 3.6;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (s.type !== 'freebuild') continue;
      if (s.piece !== 'foundation' && s.piece !== 'roof') continue;
      const d = Math.hypot(s.x - gx, s.z - gz);
      if (d < bestD) {
        const topY = s.piece === 'foundation' ? s.y + FOUND_H : s.y + 0.22;
        if (Math.abs(topY - player.pos.y) < 3.6) {
          bestD = d;
          snapFloorY = s.piece === 'foundation' ? s.y : topY;
        }
      }
    }

    let y = maxCornerY;
    if (piece === 'foundation') {
      y = snapFloorY !== null ? Math.max(snapFloorY, maxCornerY - 0.15) : maxCornerY;
    } else if (piece === 'roof') {
      // Roof always snaps cleanly to ceiling level (+WALL_H) above foundation/floor!
      const floorSurf = snapFloorY !== null ? (snapFloorY + FOUND_H) : Math.max(maxCornerY, player.pos.y);
      y = floorSurf + WALL_H;
    } else {
      // Walls, doors, windows, corners, stairs sit flush on top of the foundation (or ground)
      if (snapFloorY !== null) {
        const firstFloor = snapFloorY + FOUND_H;
        y = player.pos.y > firstFloor + 2.1 ? firstFloor + WALL_H : firstFloor;
      } else {
        y = baseY;
      }
    }

    // Orient facing nearest 90° increment + user manual rotation offset
    const autoStep = Math.round(player.yaw / (Math.PI / 2));
    let rot = (autoStep + this.buildRotStep) * (Math.PI / 2);

    // Smart auto-snap: when placing a Door piece, snap flush inside the nearest open wall_door frame!
    if (piece === 'door') {
      let bestFrame = null, bestFD = 3.6;
      for (let i = 0; i < this.list.length; i++) {
        const s = this.list[i];
        if (s.type !== 'freebuild' || s.piece !== 'wall_door') continue;
        if (Math.abs((s.y || 0) - player.pos.y) > 2.4) continue;
        const c = Math.cos(s.rot || 0), sn = Math.sin(s.rot || 0);
        const fxW = s.x + (-GRID / 2) * sn;
        const fzW = s.z + (-GRID / 2) * c;
        const fd = Math.hypot(fxW - rawX, fzW - rawZ);
        if (fd < bestFD) { bestFD = fd; bestFrame = s; }
      }
      if (bestFrame) {
        gx = bestFrame.x;
        y = bestFrame.y;
        gz = bestFrame.z;
        rot = bestFrame.rot || 0;
      }
    }

    const pDef = BUILD_PIECES.find(p => p.id === piece);
    const mDef = BUILD_MATS.find(m => m.id === matId);
    const hasRes = !!(pDef && mDef && this.G.inv.has(mDef.res, pDef.cost));
    const groundOk = baseY > WATER + 0.2;
    const valid = groundOk && hasRes;

    this.ghostPos.set(gx, y, gz);
    this.ghostRot = rot;
    this.ghostValid = valid;
    this.ghost.position.set(gx, y + 0.02, gz);
    this.ghost.rotation.y = rot;
    this.ghost.visible = true;
    this.ghostMat.color.set(valid ? 0x33ff88 : 0xff3344);
  }

  tryPlaceCurrent() {
    if (!this.ghostType || this.ghostType === 'freebuild' || !this.ghostValid) return false;
    if (!this.G.inv.has(this.ghostType)) return false;
    const placedType = this.ghostType;
    this.G.inv.remove(placedType, 1);
    this.place(placedType, this.ghostPos.x, this.ghostPos.z, this.ghostRot);
    if (this.G.mp) this.G.mp.broadcastStructurePlace(placedType, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot, 'place');
    this.G.audio.place();
    if (this.G.ach) {
      if (placedType === 'workbench') this.G.ach.inc('workbenchPlaced', 1);
      else if (placedType === 'campfire' || placedType === 'torch_post') this.G.ach.inc('campfirePlaced', 1);
      else this.G.ach.inc('built', 1);
    }
    if (placedType === 'workbench') {
      this.G.ui.toast('🧰 وضعت طاولة التصنيع! اقترب منها لصنع الأسلحة والذخيرة والأدوات');
    } else if (placedType === 'bed') {
      this.G.ui.toast('🛏️ وضعت السرير! اقترب منه واضغط تفاعل للنوم وتخطي الليل (ليس في القمر الأحمر)');
    } else {
      this.G.ui.toast('تم البناء بنجاح');
    }
    return true;
  }

  tryBuildPiece() {
    const pDef = BUILD_PIECES.find(p => p.id === this.buildPiece);
    const mDef = BUILD_MATS.find(m => m.id === this.buildMat);
    if (!pDef || !mDef) return false;
    if (!this.G.inv.has(mDef.res, pDef.cost)) {
      this.G.audio.empty();
      this.G.ui.toast(`⚠️ تحتاج ${pDef.cost} ${mDef.icon} ${mDef.name} لبناء ${pDef.name}`);
      return false;
    }
    if (this.ghostPos.y <= WATER + 0.15) {
      this.G.audio.empty();
      this.G.ui.toast('⚠️ لا يمكن البناء داخل الماء العميق');
      return false;
    }
    this.G.inv.remove(mDef.res, pDef.cost);
    this.placeFreeBuild(this.buildPiece, this.buildMat, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot);
    if (this.G.mp) this.G.mp.broadcastStructurePlace(this.buildPiece, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot, this.buildMat);
    if (this.G.ach) this.G.ach.inc('built', 1);
    this.G.audio.hammerBuild(this.buildMat);
    if (this.buildMat === 'wood') this.G.particles.wood(this.ghostPos.x, this.ghostPos.y + 0.8, this.ghostPos.z);
    else this.G.particles.stone(this.ghostPos.x, this.ghostPos.y + 0.8, this.ghostPos.z);
    if (this.G.ui && this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
    this.G.ui.toast(`🔨 بنيت ${pDef.icon} ${pDef.name} (${mDef.name})`);
    return true;
  }

  _hasStructureAt(type, piece, x, y, z) {
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (s.type !== type) continue;
      if (type === 'freebuild' && s.piece !== piece) continue;
      if (Math.hypot(s.x - x, s.z - z) < 0.35 && Math.abs((s.y || 0) - (y || 0)) < 0.6) return true;
    }
    return false;
  }

  spawnRemotePiece(type, x, y, z, yaw, mat, silent = false) {
    try {
      const nx = Number(x) || 0, ny = Number(y) || 0, nz = Number(z) || 0, nrot = Number(yaw) || 0;
      if (mat === 'place') {
        const gy = this.G.terrain ? this.G.terrain.getHeight(nx, nz) : ny;
        if (this._hasStructureAt(type, null, nx, gy, nz)) return null;
        const created = this.place(type, nx, nz, nrot);
        if (!silent && created && this.G.audio) this.G.audio.place();
        return created;
      } else {
        if (this._hasStructureAt('freebuild', type, nx, ny, nz)) return null;
        const created = this.placeFreeBuild(type, mat || 'wood', nx, ny, nz, nrot);
        if (!silent && created && this.G.audio) this.G.audio.hammerBuild(mat || 'wood');
        return created;
      }
    } catch { return null; }
  }

  applyNetSnapshot(arr) {
    if (!Array.isArray(arr)) return;
    for (const s of arr) {
      if (!s) continue;
      if (s.type === 'freebuild' && s.piece && s.mat) {
        this.spawnRemotePiece(s.piece, s.x, s.y !== undefined ? s.y : this.G.terrain.getHeight(s.x, s.z), s.z, s.rot || 0, s.mat, true);
      } else if (s.type) {
        this.spawnRemotePiece(s.type, s.x, s.y || 0, s.z, s.rot || 0, 'place', true);
      }
    }
  }

  update(dt) {
    const p = this.G.player;
    for (const s of this.list) {
      s.t += dt;
      if (s.lightSpec) {
        const dx = p.pos.x - s.x, dz = p.pos.z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 38 * 38) {
          s.lightSpec.intensity = s.lightSpec.base + Math.sin(s.t * 11) * 1.2 + Math.sin(s.t * 23) * 0.6;
          if (Math.random() < dt * (s.type === 'campfire' ? 9 : 4)) {
            this.G.particles.fire(s.x, s.y + (s.type === 'campfire' ? 0.35 : 2.55), s.z);
          }
        }
        if (s.type === 'campfire' && d2 < 4.5 * 4.5 && p.hp > 0 && p.hp < 100 && p.food > 20) {
          p.hp = Math.min(100, p.hp + dt * 2.5);
        }
      } else if (s.type === 'campfire') {
        const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        if (d < 4.5 && p.hp > 0 && p.hp < 100 && p.food > 20) {
          p.hp = Math.min(100, p.hp + dt * 2.5);
        }
      }
    }
  }

  toJSON() {
    return this.list.map(s => {
      const hpVal = s.door ? s.door.hp : s.hp;
      if (s.type === 'freebuild') {
        const out = { type: 'freebuild', piece: s.piece, mat: s.mat, x: s.x, y: s.y, z: s.z, rot: s.rot };
        if (Number.isFinite(hpVal)) out.hp = Math.round(hpVal);
        return out;
      }
      return { type: s.type, x: s.x, z: s.z, rot: s.rot, hp: Math.round(hpVal) };
    });
  }
}
