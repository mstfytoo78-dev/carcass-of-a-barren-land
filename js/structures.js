import * as THREE from 'three';
import { part, mergeGeometries, clamp, pointInCollider } from './utils.js';
import { WATER } from './terrain.js';
import { ITEMS, BUILD_MATS, BUILD_PIECES } from './items.js';
import { tr } from './i18n.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

const GRID = 3.0;
const WALL_H = 2.8;
const FOUND_H = 0.28;
const ROOF_H = 0.22;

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
    this._uidSeq = 1;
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
    this.ghostBlockReason = null;
    this.ghostPos = new THREE.Vector3();
    this.ghostRot = 0;

    // Free-Build Hammer active selection & v1.7.9.5 Free-Move / Move / Dismantle state
    this.buildPiece = 'foundation';
    this.buildMat = 'wood';
    this.buildRotStep = 0; // 0..3 -> 0°, 90°, 180°, 270° (Grid-Snap)
    this.buildRotDeg = 0;  // 0..359° (Free-Move continuous angle)
    this.freeMove = true;  // v1.7.9.5: Smooth Free-Move placement by default (toggleable with Grid-Snap!)
    this.aimedStruct = null;
    this.movingStruct = null;
    this._moveOrig = null;
    this._raycaster = new THREE.Raycaster();
    this._aimOrig = new THREE.Vector3();
    this._aimDir = new THREE.Vector3();
    this._aimTmpBox = new THREE.Box3();
    this._aimTmpSize = new THREE.Vector3();
    this._aimTmpCenter = new THREE.Vector3();
    this._aimBox = null;
  }

  _makeUid(uid) {
    if (uid && typeof uid === 'string') return uid;
    return `s_${Math.random().toString(36).slice(2, 7)}_${this._uidSeq++}`;
  }

  _tagStructMesh(obj, s) {
    if (!obj) return;
    obj.userData = obj.userData || {};
    obj.userData.structRef = s;
    if (obj.traverse) {
      obj.traverse(ch => {
        ch.userData = ch.userData || {};
        ch.userData.structRef = s;
      });
    }
  }

  _doorCenterOf(x, z, rot) {
    const edgeZ = -GRID / 2;
    return [x + edgeZ * Math.sin(rot || 0), z + edgeZ * Math.cos(rot || 0)];
  }

  _pieceCenterOf(piece, x, z, rot) {
    if (piece === 'wall_full' || piece === 'wall_door' || piece === 'wall_win' || piece === 'door') {
      return this._doorCenterOf(x, z, rot);
    }
    return [x, z];
  }

  // Strict check preventing duplicate/overlapping doors in ANY world doorway OR player-built doorway!
  _hasDoorAt(wx, y, wz, ignoreStruct = null) {
    const props = this.G.props;
    if (props && Array.isArray(props.doors)) {
      for (let i = 0; i < props.doors.length; i++) {
        const d = props.doors[i];
        if (!d || d.broken) continue;
        if (ignoreStruct && d.structRef === ignoreStruct) continue;
        if (Math.hypot(d.x - wx, d.z - wz) < 1.15 && Math.abs((d.y || 0) - y) < 1.95) {
          return true;
        }
      }
    }
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s || s === ignoreStruct || s.type !== 'freebuild' || s.piece !== 'door') continue;
      const dx = s.door ? s.door.x : this._doorCenterOf(s.x, s.z, s.rot || 0)[0];
      const dz = s.door ? s.door.z : this._doorCenterOf(s.x, s.z, s.rot || 0)[1];
      if (Math.hypot(dx - wx, dz - wz) < 1.15 && Math.abs((s.y || 0) - y) < 1.95) {
        return true;
      }
    }
    return false;
  }

  // Prevents duplicate overlapping doors or stacking identical pieces onto the exact same spot
  _checkPieceOverlap(piece, x, y, z, rot, ignoreStruct = null) {
    if (piece === 'door') {
      const [dx, dz] = this._doorCenterOf(x, z, rot);
      return this._hasDoorAt(dx, y, dz, ignoreStruct) ? 'door_exists' : null;
    }
    const [cx, cz] = this._pieceCenterOf(piece, x, z, rot);
    const directional = piece === 'wall_full' || piece === 'wall_door' || piece === 'wall_win' || piece === 'stairs';
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s || s === ignoreStruct || s.type !== 'freebuild' || s.piece !== piece) continue;
      const [scx, scz] = this._pieceCenterOf(s.piece, s.x, s.z, s.rot || 0);
      if (Math.hypot(scx - cx, scz - cz) < 0.50 && Math.abs((s.y || 0) - y) < 0.65) {
        if (!directional || Math.abs(Math.sin((rot || 0) - (s.rot || 0))) < 0.35) {
          return 'overlap';
        }
      }
    }
    return null;
  }

  hasWorkbenchNear(x, z, radius = 5.5) {
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (s.type === 'workbench' && Math.hypot(s.x - x, s.z - z) <= radius) return true;
    }
    return false;
  }

  selectBuild(piece, mat) {
    if (this.movingStruct) this.cancelMoveStructure(true);
    if (piece && BUILD_PIECES.some(p => p.id === piece)) this.buildPiece = piece;
    if (mat && BUILD_MATS.some(m => m.id === mat)) this.buildMat = mat;
    if (this.G.ui && this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
  }

  toggleFreeMove(force) {
    this.freeMove = force !== undefined ? !!force : !this.freeMove;
    if (this.G.audio) this.G.audio.empty();
    if (this.G.ui) {
      if (this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
      this.G.ui.toast(this.freeMove
        ? '🧭 وضع التحريك الحر: يتحرك المجسم معك بسلاسة لأي مكان!'
        : '🧲 وضع الالتصاق الشبكي (3م): محاذاة تلقائية سريعة للجدران!');
    }
    return this.freeMove;
  }

  rotateBuild() {
    if (this.freeMove) {
      this.buildRotDeg = (this.buildRotDeg + 30) % 360;
      this.buildRotStep = Math.round(this.buildRotDeg / 90) % 4;
      if (this.G.audio) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast(`🔄 تدوير البناء (${this.buildRotDeg}°)`);
    } else {
      this.buildRotStep = (this.buildRotStep + 1) % 4;
      this.buildRotDeg = this.buildRotStep * 90;
      if (this.G.audio) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast(`🔄 تدوير البناء (${this.buildRotStep * 90}°)`);
    }
  }

  // Exact walkable support surface at (x,z) matching player's elevation refY:
  // checks caves, terrain, ALL world building floors/upper-floors/roofs, and player foundations/roofs!
  _getSupportSurfaceAt(x, z, refY, ignoreStruct = null) {
    const cInfo = this.G.caves ? this.G.caves.floorInfoAt(x, z, refY) : null;
    let h = cInfo ? cInfo.floorY : (this.G.terrain ? this.G.terrain.getHeight(x, z) : 0);
    if (!this.grid) return h;
    const cols = this.grid.query(x, z, 2.6);
    const maxSurf = refY + 1.65;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.disabled || c.top === undefined || c.top > maxSurf) continue;
      if (ignoreStruct && c.ref === ignoreStruct) continue;
      if (cInfo && c.top > cInfo.ceilY + 0.5) continue;
      const r = c.ref;
      let isWalkableSurf = false;
      if (r && (r.kind === 'floor' || r.kind === 'ceiling')) {
        isWalkableSurf = true;
      } else if (r && r.kind === 'structure' && r.type === 'freebuild' && (r.piece === 'foundation' || r.piece === 'roof')) {
        isWalkableSurf = true;
      } else if (c.isCeiling && !c.isStairStep) {
        if (!r || (r.kind !== 'building' && r.kind !== 'structure')) {
          isWalkableSurf = true;
        } else if (r.kind === 'building' && (c.hx || 0) >= 0.8 && (c.hz || 0) >= 0.8) {
          isWalkableSurf = true;
        }
      }
      if (!isWalkableSurf) continue;
      if (pointInCollider(x, z, c, 0.18) && c.top > h) {
        h = c.top;
      }
    }
    return h;
  }

  load(saved) {
    if (!saved) return;
    for (const s of saved) {
      if (s.type === 'freebuild' && s.piece && s.mat) {
        this.placeFreeBuild(s.piece, s.mat, s.x, s.y !== undefined ? s.y : this.G.terrain.getHeight(s.x, s.z), s.z, s.rot || 0, s.hp, s.uid);
      } else {
        this.place(s.type, s.x, s.z, s.rot || 0, s.hp, s.uid, s.y);
      }
    }
  }

  _clearStructColliders(s) {
    if (!s) return;
    if (s.cols && s.cols.length) {
      for (const c of s.cols) {
        if (c) this.grid.remove(c);
      }
    } else if (s.col) {
      this.grid.remove(s.col);
    }
    s.cols = [];
    s.col = null;
  }

  _rebuildPlaceableColliders(s) {
    this._clearStructColliders(s);
    const { type, x, y, z, rot } = s;
    const minY = y - 0.10;
    if (type === 'workbench') {
      s.col = this.grid.add({ kind: 'obb', x, z, hx: 0.90, hz: 0.50, cos: Math.cos(rot), sin: Math.sin(rot), minY, top: y + 0.96, ref: s });
      s.cols.push(s.col);
    } else if (type === 'wall') {
      s.col = this.grid.add({ kind: 'obb', x, z, hx: 1.35, hz: 0.28, cos: Math.cos(rot), sin: Math.sin(rot), minY, top: y + 1.36, ref: s });
      s.cols.push(s.col);
    } else if (type === 'campfire') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.65, minY, top: y + 0.45, ref: s });
      s.cols.push(s.col);
    } else if (type === 'torch_post') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.22, minY, top: y + 2.45, ref: s });
      s.cols.push(s.col);
    } else if (type === 'turret') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.55, minY, top: y + 1.25, ref: s });
      s.cols.push(s.col);
    } else if (type === 'bed') {
      s.col = this.grid.add({ kind: 'obb', x, z, hx: 0.56, hz: 1.05, cos: Math.cos(rot), sin: Math.sin(rot), minY, top: y + 0.55, ref: s });
      s.cols.push(s.col);
    } else if (type === 'landmine') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.35, minY, top: y + 0.16, solid: false, ref: s });
      s.cols.push(s.col);
    } else if (type === 'spikes') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.9, minY, top: y + 0.85, solid: false, ref: s });
      s.cols.push(s.col);
    }
  }

  _rebuildFreeBuildColliders(s) {
    this._clearStructColliders(s);
    const { piece, x, y, z, rot } = s;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const toW = (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
    const edgeZ = -GRID / 2;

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
      addOBB(0, 0, GRID / 2 + 0.08, GRID / 2 + 0.08, y + ROOF_H, true, 0, y - 0.04, true);
    } else if (piece === 'wall_full') {
      addOBB(0, edgeZ, GRID / 2, 0.18, y + WALL_H, true, 0, y - 0.15);
    } else if (piece === 'wall_win') {
      addOBB(0, edgeZ, GRID / 2, 0.18, y + 1.05, true, 0, y - 0.15);
      addOBB(0, edgeZ, GRID / 2, 0.18, y + WALL_H, true, 0, y + 2.12, true);
      addOBB(-1.08, edgeZ, 0.42, 0.18, y + 2.14, true, 0, y + 1.02);
      addOBB( 1.08, edgeZ, 0.42, 0.18, y + 2.14, true, 0, y + 1.02);
    } else if (piece === 'wall_door') {
      addOBB(-1.04, edgeZ, 0.46, 0.18, y + WALL_H, true, 0, y - 0.15);
      addOBB( 1.04, edgeZ, 0.46, 0.18, y + WALL_H, true, 0, y - 0.15);
      addOBB(0, edgeZ, 0.62, 0.18, y + WALL_H, true, 0, y + 2.16, true);
    } else if (piece === 'corner') {
      addOBB(0, edgeZ, GRID / 2, 0.18, y + WALL_H, true, 0, y - 0.15);
      addOBB(edgeZ, 0, 0.18, GRID / 2, y + WALL_H, true, 0, y - 0.15);
    } else if (piece === 'stairs') {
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
  }

  place(type, x, z, rot, hp, uid = null, yOverride = undefined) {
    const geo = this.geos[type];
    if (!geo) return null;
    const y = Number.isFinite(yOverride) ? yOverride : this.G.terrain.getHeight(x, z);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const s = {
      uid: this._makeUid(uid),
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

    this._rebuildPlaceableColliders(s);
    this._tagStructMesh(mesh, s);
    if (this.G.engine) this.G.engine.applyToObject(mesh);
    this.list.push(s);
    return s;
  }

  placeFreeBuild(piece, matId, x, y, z, rot, hp, uid = null) {
    const key = `${piece}_${matId}`;
    const geo = this.buildGeos[key];
    const matObj = this.buildMats[matId];
    const pDef = BUILD_PIECES.find(p => p.id === piece);
    const mDef = BUILD_MATS.find(m => m.id === matId);
    if (!geo || !matObj || !pDef || !mDef) return null;

    const [dx, dz] = this._doorCenterOf(x, z, rot);

    // Interactive hinged door piece (wood/stone = destructible with HP %; iron = indestructible with knock feedback!)
    if (piece === 'door' && this.G.props && typeof this.G.props.addDoor === 'function') {
      const doorMat = matId === 'iron' ? 'iron' : 'wood';
      const maxHp = matId === 'iron' ? Infinity : Math.round(pDef.hp * (matId === 'stone' ? 1.75 : 1.0));
      const door = this.G.props.addDoor(dx, y, dz, 1.12, 2.12, rot, doorMat, {
        hp: hp !== undefined ? hp : maxHp,
        maxHp,
        fromBuild: true,
      });
      const s = {
        uid: this._makeUid(uid),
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
        col: door.col || null,
        t: 0,
      };
      door.structRef = s;
      this._tagStructMesh(door.root, s);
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
      uid: this._makeUid(uid),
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

    this._rebuildFreeBuildColliders(s);
    this._tagStructMesh(mesh, s);
    this.list.push(s);
    return s;
  }

  _relocateStructure(s, nx, ny, nz, nrot) {
    if (!s) return false;
    s.x = nx;
    s.y = ny;
    s.z = nz;
    s.rot = nrot;

    if (s.piece === 'door' && s.door) {
      const door = s.door;
      const [dx, dz] = this._doorCenterOf(nx, nz, nrot);
      if (door.col) {
        door.col.disabled = true;
        this.grid.remove(door.col);
        door.col = null;
      }
      door.x = dx;
      door.y = ny;
      door.z = dz;
      door.rot = nrot;
      door.open = false;
      door.ang = 0;
      door.targetAng = 0;
      if (door.pivot) door.pivot.rotation.y = 0;
      if (door.root) {
        door.root.position.set(dx, ny, dz);
        door.root.rotation.y = nrot;
        door.root.visible = true;
      }
      door.col = this.grid.add({
        kind: 'obb',
        x: dx,
        z: dz,
        hx: (door.w || 1.12) * 0.5,
        hz: 0.14,
        cos: Math.cos(nrot),
        sin: Math.sin(nrot),
        solid: true,
        minY: ny - 0.1,
        top: ny + (door.h || 2.12),
        ref: door,
      });
      s.cols = [door.col];
      s.col = door.col;
      return true;
    }

    if (s.mesh) {
      s.mesh.position.set(nx, ny, nz);
      s.mesh.rotation.y = nrot;
      s.mesh.visible = true;
    }
    if (s.type === 'freebuild') {
      this._rebuildFreeBuildColliders(s);
    } else {
      if (s.lightSpec) {
        s.lightSpec.y = s.type === 'campfire' ? ny + 0.85 : ny + 2.7;
      }
      this._rebuildPlaceableColliders(s);
    }
    return true;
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
    if (this.movingStruct === s) {
      this.movingStruct = null;
      this._moveOrig = null;
    }
    if (this.aimedStruct === s) {
      this.aimedStruct = null;
      this._updateAimHighlight(null);
    }
    this.list.splice(idx, 1);
    if (s.door && this.G.props && this.G.props.removeDoor) {
      this.G.props.removeDoor(s.door);
    } else {
      if (s.mesh) this.scene.remove(s.mesh);
      if (s.light) this.scene.remove(s.light);
      this._clearStructColliders(s);
    }
    if (s.mat === 'stone' || s.mat === 'iron') this.G.particles.stone(s.x, s.y + 0.6, s.z);
    else this.G.particles.wood(s.x, s.y + 0.6, s.z);
  }

  // ----- v1.7.9.5 Aimed Built Structure Highlight, Move & Remove with Full Resource Refund -----

  _updateAimHighlight(s) {
    if (!s || !s.mesh) {
      if (this._aimBox) this._aimBox.visible = false;
      return;
    }
    if (!this._aimBox) {
      const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
      const boxMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92, depthTest: false });
      this._aimBox = new THREE.LineSegments(boxGeo, boxMat);
      this._aimBox.renderOrder = 25;
      this.scene.add(this._aimBox);
    }
    try {
      s.mesh.updateMatrixWorld(true);
      this._aimTmpBox.setFromObject(s.mesh);
      if (!this._aimTmpBox.isEmpty()) {
        this._aimTmpBox.getSize(this._aimTmpSize);
        this._aimTmpBox.getCenter(this._aimTmpCenter);
        this._aimBox.position.copy(this._aimTmpCenter);
        this._aimBox.scale.set(
          Math.max(0.35, this._aimTmpSize.x + 0.08),
          Math.max(0.30, this._aimTmpSize.y + 0.08),
          Math.max(0.26, this._aimTmpSize.z + 0.08)
        );
        this._aimBox.visible = true;
      } else {
        this._aimBox.visible = false;
      }
    } catch {
      if (this._aimBox) this._aimBox.visible = false;
    }
  }

  findAimedStructure(player) {
    if (!player || this.list.length === 0) return null;
    const G = this.G;
    const cp = Math.cos(player.pitch || 0), sp = Math.sin(player.pitch || 0);
    const fx = -Math.sin(player.yaw || 0), fz = -Math.cos(player.yaw || 0);
    if (G.camera && G.camera.getWorldPosition && G.camera.getWorldDirection && player.viewMode !== 'front') {
      G.camera.getWorldPosition(this._aimOrig);
      G.camera.getWorldDirection(this._aimDir);
      if (player.viewMode === 'tp') {
        const aimPtX = this._aimOrig.x + this._aimDir.x * 12;
        const aimPtY = this._aimOrig.y + this._aimDir.y * 12;
        const aimPtZ = this._aimOrig.z + this._aimDir.z * 12;
        this._aimOrig.set(player.pos.x, player.pos.y + (player.eyeH || 1.65) - 0.1, player.pos.z);
        this._aimDir.set(aimPtX - this._aimOrig.x, aimPtY - this._aimOrig.y, aimPtZ - this._aimOrig.z).normalize();
      }
    } else {
      this._aimOrig.set(player.pos.x, player.pos.y + (player.eyeH || 1.65) - 0.08, player.pos.z);
      this._aimDir.set(fx * cp, sp, fz * cp).normalize();
    }

    // 1. Exact 3D mesh raycast against nearby player-built structures (walls, doors, stairs, roofs, benches, etc.)
    const maxDist = 7.6;
    const targets = [];
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s || !s.mesh || !s.mesh.visible || s === this.movingStruct) continue;
      if (Math.hypot(s.x - player.pos.x, s.z - player.pos.z) > maxDist + 3.0) continue;
      targets.push(s.mesh);
    }
    if (targets.length > 0) {
      this._raycaster.set(this._aimOrig, this._aimDir);
      this._raycaster.near = 0.2;
      this._raycaster.far = maxDist;
      const hits = this._raycaster.intersectObjects(targets, true);
      if (hits && hits.length > 0) {
        for (let hi = 0; hi < hits.length; hi++) {
          let obj = hits[hi].object;
          while (obj) {
            if (obj.userData && obj.userData.structRef) {
              return obj.userData.structRef;
            }
            obj = obj.parent;
          }
        }
      }
    }

    // 2. Fallback aim-cone check for thin pieces (torches/landmines) or non-rendered test cameras
    let best = null, bestScore = Infinity;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s || s === this.movingStruct || (s.mesh && !s.mesh.visible)) continue;
      const [cx, cz] = s.type === 'freebuild' ? this._pieceCenterOf(s.piece, s.x, s.z, s.rot) : [s.x, s.z];
      const cy = s.y + (s.type === 'freebuild' ? (s.piece === 'foundation' || s.piece === 'roof' ? 0.2 : 1.25) : 0.6);
      const dx = cx - this._aimOrig.x, dy = cy - this._aimOrig.y, dz = cz - this._aimOrig.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 6.8 || dist < 0.2) continue;
      const proj = dx * this._aimDir.x + dy * this._aimDir.y + dz * this._aimDir.z;
      if (proj < 0.2) continue;
      const perp = Math.sqrt(Math.max(0, dist * dist - proj * proj));
      if (perp > 1.35) continue;
      const score = perp * 2.4 + dist * 0.25;
      if (score < bestScore) { bestScore = score; best = s; }
    }
    return best;
  }

  getStructureLabel(s) {
    if (!s) return '';
    if (s.type === 'freebuild') {
      const pDef = BUILD_PIECES.find(p => p.id === s.piece);
      const mDef = BUILD_MATS.find(m => m.id === s.mat);
      return `${pDef ? pDef.icon + ' ' + pDef.name : s.piece}${mDef ? ' (' + mDef.name + ')' : ''}`;
    }
    const it = ITEMS[s.type];
    return it ? `${it.icon} ${it.name}` : s.type;
  }

  startMoveStructure(target = null) {
    const s = target || this.aimedStruct;
    if (!s || this.list.indexOf(s) < 0) return false;
    if (this.movingStruct && this.movingStruct !== s) this.cancelMoveStructure(true);
    this.movingStruct = s;
    this._moveOrig = { x: s.x, y: s.y, z: s.z, rot: s.rot };
    if (s.mesh) s.mesh.visible = false;
    if (s.cols) {
      for (const c of s.cols) { if (c) c.disabled = true; }
    }
    if (s.door && s.door.col) s.door.col.disabled = true;
    if (s.type === 'freebuild') {
      this.buildPiece = s.piece;
      this.buildMat = s.mat;
    }
    this.aimedStruct = null;
    this._updateAimHighlight(null);
    if (this.G.audio) this.G.audio.empty();
    if (this.G.ui) {
      if (this.G.ui.closeBuildMenu) this.G.ui.closeBuildMenu();
      if (this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
      this.G.ui.toast(`✋ تحريك ${this.getStructureLabel(s)} — وجّهه للمكان الجديد واضغط ✅ تثبيت`);
    }
    return true;
  }

  cancelMoveStructure(silent = false) {
    const s = this.movingStruct;
    if (!s) return false;
    if (s.mesh) s.mesh.visible = true;
    if (s.cols) {
      for (const c of s.cols) { if (c) c.disabled = false; }
    }
    if (s.door && s.door.col) s.door.col.disabled = false;
    this.movingStruct = null;
    this._moveOrig = null;
    if (!silent && this.G.ui) {
      if (this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
      this.G.ui.toast('↩️ تم إلغاء التحريك وعاد المجسم لمكانه');
    } else if (this.G.ui && this.G.ui.syncBuildBar) {
      this.G.ui.syncBuildBar();
    }
    return true;
  }

  confirmMoveStructure() {
    const s = this.movingStruct;
    if (!s) return false;
    if (!this.ghostValid) {
      if (this.G.audio) this.G.audio.empty();
      if (this.G.ui) {
        if (this.ghostBlockReason === 'door_exists') this.G.ui.toast('⚠️ يوجد باب بالفعل في هذا المكان!');
        else if (this.ghostBlockReason === 'no_support') this.G.ui.toast(tr('roofNeedSupport') || '⚠️ لا يمكن بناء السقف في الهواء بدون جدار أو عمود!');
        else if (this.ghostBlockReason === 'overlap') this.G.ui.toast('⚠️ يوجد مجسم مماثل بالفعل في هذا المكان!');
        else if (this.ghostBlockReason === 'water') this.G.ui.toast('⚠️ لا يمكن النقل داخل الماء العميق');
        else this.G.ui.toast('⚠️ مكان غير صالح لتثبيت المجسم');
      }
      return false;
    }
    const oldX = this._moveOrig ? this._moveOrig.x : s.x;
    const oldY = this._moveOrig ? this._moveOrig.y : s.y;
    const oldZ = this._moveOrig ? this._moveOrig.z : s.z;
    const nx = this.ghostPos.x, ny = this.ghostPos.y, nz = this.ghostPos.z, nrot = this.ghostRot;

    this._relocateStructure(s, nx, ny, nz, nrot);
    this.movingStruct = null;
    this._moveOrig = null;

    if (this.G.mp && typeof this.G.mp.broadcastStructureMove === 'function') {
      this.G.mp.broadcastStructureMove(
        s.uid, oldX, oldY, oldZ, nx, ny, nz, nrot,
        s.type === 'freebuild' ? s.piece : s.type,
        s.type === 'freebuild' ? s.mat : 'place'
      );
    }
    if (this.G.audio) {
      if (s.type === 'freebuild' && this.G.audio.hammerBuild) this.G.audio.hammerBuild(s.mat || 'wood');
      else if (this.G.audio.place) this.G.audio.place();
    }
    if (this.G.particles) {
      if (s.mat === 'stone' || s.mat === 'iron') this.G.particles.stone(nx, ny + 0.6, nz);
      else this.G.particles.wood(nx, ny + 0.6, nz);
    }
    if (this.G.ui) {
      if (this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
      this.G.ui.toast(`✅ تم نقل ${this.getStructureLabel(s)} بنجاح!`);
    }
    return true;
  }

  // Dismantles/removes a player-built structure and refunds 100% of its building resources + syncs Co-Op!
  dismantleStructure(target = null) {
    const s = target || this.aimedStruct;
    if (!s || this.list.indexOf(s) < 0) return false;
    if (this.movingStruct === s) this.cancelMoveStructure(true);

    let refundText = '';
    const refund = {};
    if (s.type === 'freebuild') {
      const pDef = BUILD_PIECES.find(p => p.id === s.piece);
      const mDef = BUILD_MATS.find(m => m.id === s.mat);
      if (pDef && mDef) {
        const amt = Math.max(1, pDef.cost || 1);
        this.G.inv.add(mDef.res, amt);
        refund[mDef.res] = amt;
        refundText = `+${amt} ${mDef.icon} ${mDef.name}`;
      }
    } else if (ITEMS[s.type]) {
      this.G.inv.add(s.type, 1);
      refund[s.type] = 1;
      refundText = `+1 ${ITEMS[s.type].icon} ${ITEMS[s.type].name}`;
    }

    const label = this.getStructureLabel(s);
    const uid = s.uid, sx = s.x, sy = s.y, sz = s.z;
    const sType = s.type === 'freebuild' ? s.piece : s.type;

    this.remove(s);
    if (this.G.mp && typeof this.G.mp.broadcastStructureRemove === 'function') {
      this.G.mp.broadcastStructureRemove(uid, sx, sy, sz, sType);
    }
    if (this.G.audio) this.G.audio.pickup();
    if (this.G.ui) {
      if (this.G.ui.updateHotbar) this.G.ui.updateHotbar();
      if (this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
      this.G.ui.toast(refundText ? `🗑️ تمت إزالة ${label} واسترجاع ${refundText}` : `🗑️ تمت إزالة ${label}`);
    }
    return { ok: true, refund };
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
    if (this.movingStruct && !type) this.cancelMoveStructure(true);
    this.aimedStruct = null;
    this._updateAimHighlight(null);
    if (!type || !this.geos[type]) {
      if (this.ghost) this.ghost.visible = false;
      this.ghostType = null;
      this.ghostBlockReason = null;
      return;
    }
    this._setGhostMesh(`item_${type}`, this.geos[type]);
    this.ghostType = type;

    const dist = 3.5;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const x = player.pos.x + fx * dist;
    const z = player.pos.z + fz * dist;
    const terrainY = this.G.terrain.getHeight(x, z);
    const y = this._getSupportSurfaceAt(x, z, player.pos.y, null);
    const onBuilding = y > terrainY + 0.14;
    const valid = y > WATER + 0.25 && (onBuilding || this.G.terrain.slope(x, z) < 0.88);
    this.ghostPos.set(x, y, z);
    this.ghostRot = player.yaw;
    this.ghostValid = valid;
    this.ghostBlockReason = valid ? null : 'water';
    this.ghost.position.set(x, y + 0.02, z);
    this.ghost.rotation.y = player.yaw;
    this.ghost.visible = true;
    this.ghostMat.color.set(valid ? 0x33ff88 : 0xff3344);
  }

  // v1.8.1 Multi-Story, Roof & Build-On-Any-Building Free-Move / Grid-Snap ghost preview + Aimed Built Structure detector!
  updateBuildGhost(player) {
    const moving = this.movingStruct;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const aimDist = this.freeMove
      ? clamp(4.1 + Math.sin(player.pitch || 0) * 2.2, 2.2, 5.8)
      : 4.2;
    const rawX = player.pos.x + fx * aimDist;
    const rawZ = player.pos.z + fz * aimDist;
    const t = this.G.terrain;

    // Moving a placeable utility structure (workbench / campfire / bed / turret / wall / spikes / torch)
    if (moving && moving.type !== 'freebuild') {
      const geo = this.geos[moving.type];
      if (!geo) {
        if (this.ghost) this.ghost.visible = false;
        return;
      }
      this._setGhostMesh(`item_${moving.type}`, geo);
      this.ghostType = 'freebuild';
      const baseY = t.getHeight(rawX, rawZ);
      const y = this._getSupportSurfaceAt(rawX, rawZ, player.pos.y, moving);
      const onBuilding = y > baseY + 0.14;
      const rot = player.yaw + (this.buildRotDeg * Math.PI / 180);
      const valid = y > WATER + 0.25 && (onBuilding || t.slope(rawX, rawZ) < 0.92);
      this.ghostPos.set(rawX, y, rawZ);
      this.ghostRot = rot;
      this.ghostValid = valid;
      this.ghostBlockReason = valid ? null : 'water';
      this.ghost.position.set(rawX, y + 0.02, rawZ);
      this.ghost.rotation.y = rot;
      this.ghost.visible = true;
      this.ghostMat.color.set(valid ? 0x38bdf8 : 0xff3344);
      this.aimedStruct = null;
      this._updateAimHighlight(null);
      return;
    }

    const piece = moving ? moving.piece : this.buildPiece;
    const matId = moving ? moving.mat : this.buildMat;
    const key = `${piece}_${matId}`;
    const geo = this.buildGeos[key];
    if (!geo) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    this._setGhostMesh(`fb_${key}`, geo);
    this.ghostType = 'freebuild';

    let gx, gz, rot;
    if (this.freeMove) {
      // Smooth continuous Free-Move placement following player movement & camera aim!
      rot = player.yaw + (this.buildRotDeg * Math.PI / 180);
      if (piece === 'wall_full' || piece === 'wall_door' || piece === 'wall_win' || piece === 'door') {
        // Keep visible wall/door centered right on player's crosshair aim point so rotation pivots in place!
        const edgeZ = -GRID / 2;
        gx = rawX - edgeZ * Math.sin(rot);
        gz = rawZ - edgeZ * Math.cos(rot);
      } else {
        gx = rawX;
        gz = rawZ;
      }
    } else {
      // Classic 3.0m architectural Grid-Snap mode
      gx = Math.round(rawX / GRID) * GRID;
      gz = Math.round(rawZ / GRID) * GRID;
      const autoStep = Math.round(player.yaw / (Math.PI / 2));
      rot = (autoStep + this.buildRotStep) * (Math.PI / 2);
    }

    const sampleX = this.freeMove ? rawX : gx;
    const sampleZ = this.freeMove ? rawZ : gz;
    const baseY = t.getHeight(sampleX, sampleZ);
    const maxCornerY = Math.max(
      baseY,
      t.getHeight(sampleX - 1.35, sampleZ - 1.35),
      t.getHeight(sampleX + 1.35, sampleZ - 1.35),
      t.getHeight(sampleX - 1.35, sampleZ + 1.35),
      t.getHeight(sampleX + 1.35, sampleZ + 1.35)
    );

    // Detect exact walkable floor/roof/world-building surface under the aim point AND under the player's feet!
    const playerSurfY = this._getSupportSurfaceAt(player.pos.x, player.pos.z, player.pos.y, moving);
    const aimSurfY = this._getSupportSurfaceAt(sampleX, sampleZ, player.pos.y, moving);
    const aimOnBuilding = aimSurfY > baseY + 0.14;
    const playerOnBuilding = playerSurfY > (t.getHeight(player.pos.x, player.pos.z) + 0.24) && Math.abs(player.pos.y - playerSurfY) < 1.45;

    // Find closest player-built foundation/roof STRICTLY at the player's CURRENT floor elevation!
    // (Prioritizes vertical match so a 1st-floor foundation 3m below NEVER steals snap when building on Floor 2, 3, 4...!)
    let snapDeck = null;
    let bestDeckScore = Infinity;
    const maxDeckDist = this.freeMove ? 2.85 : 3.65;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s || s === moving || s.type !== 'freebuild') continue;
      if (s.piece !== 'foundation' && s.piece !== 'roof') continue;
      const d = Math.hypot(s.x - sampleX, s.z - sampleZ);
      if (d > maxDeckDist) continue;
      const topY = s.piece === 'foundation' ? s.y + FOUND_H : s.y + ROOF_H;
      const dy = Math.abs(topY - player.pos.y);
      if (dy > 1.75) continue;
      const score = dy * 4.5 + d;
      if (score < bestDeckScore) {
        bestDeckScore = score;
        snapDeck = { y: s.y, topY, piece: s.piece, s };
      }
    }

    // Current walkable floor surface for building on Floor 1, 2, 3... OR on top of ANY world building!
    let currentFloorY = baseY;
    if (snapDeck) {
      currentFloorY = snapDeck.topY;
    } else if (aimOnBuilding) {
      currentFloorY = aimSurfY;
    } else if (playerOnBuilding && aimSurfY < playerSurfY - 0.85) {
      // Standing on a building roof/upper floor aiming slightly past the perimeter -> keep piece UP at roof level!
      currentFloorY = playerSurfY;
    }

    let y = maxCornerY;
    if (piece === 'foundation') {
      if (snapDeck && snapDeck.piece === 'foundation') {
        y = aimOnBuilding ? snapDeck.y : Math.max(snapDeck.y, maxCornerY - 0.15);
      } else if (aimOnBuilding) {
        // Place foundation cleanly ON TOP of any world building roof / upper floor!
        y = aimSurfY;
      } else if (snapDeck && snapDeck.piece === 'roof') {
        // Extending a 2nd/3rd-floor deck flush with the roof the player is standing on!
        y = snapDeck.topY - FOUND_H;
      } else if (playerOnBuilding) {
        y = playerSurfY;
      } else {
        y = maxCornerY;
      }
    } else if (piece === 'roof') {
      // Smart multi-story Roof elevation solver:
      // 1) upperRoofY = caps walls built ON the player's current floor (Floor 1, Floor 2, Floor 3, or walls on top of a world building!)
      // 2) footRoofY  = finishes/extends the roof deck the player is currently standing ON (e.g. climbed stairs to finish roofing!)
      const wallPieces = new Set(['wall_full', 'wall_door', 'wall_win', 'corner', 'stairs']);
      let upperRoofY = null, bestUpperScore = Infinity;
      let footRoofY = null, bestFootScore = Infinity;
      const maxReach = GRID + 1.05;

      for (let i = 0; i < this.list.length; i++) {
        const s = this.list[i];
        if (!s || s === moving) continue;
        let cx = s.x, cz = s.z;
        if (s.type === 'freebuild' && (s.piece === 'wall_full' || s.piece === 'wall_door' || s.piece === 'wall_win')) {
          const [wx, wz] = this._doorCenterOf(s.x, s.z, s.rot || 0);
          cx = wx; cz = wz;
        }
        const d = Math.hypot(cx - gx, cz - gz);
        if (d > maxReach) continue;

        if (s.type === 'freebuild' && wallPieces.has(s.piece)) {
          const topY = (s.y || 0) + WALL_H;
          const dyBase = Math.abs((s.y || 0) - currentFloorY);
          const dyFoot = Math.abs(topY - player.pos.y);
          if (dyBase <= 1.35) {
            const sc = dyBase * 2.5 + d;
            if (sc < bestUpperScore) { bestUpperScore = sc; upperRoofY = topY; }
          }
          if (dyFoot <= 1.25) {
            const sc = dyFoot * 2.5 + d;
            if (sc < bestFootScore) { bestFootScore = sc; footRoofY = topY; }
          }
        } else if (s.type === 'wall') {
          const topY = (s.y || 0) + 2.4;
          const dyBase = Math.abs((s.y || 0) - currentFloorY);
          const dyFoot = Math.abs(topY - player.pos.y);
          if (dyBase <= 1.35 && d < bestUpperScore) { bestUpperScore = d; upperRoofY = topY; }
          if (dyFoot <= 1.25 && d < bestFootScore) { bestFootScore = d; footRoofY = topY; }
        } else if (s.type === 'freebuild' && s.piece === 'roof') {
          const rTop = (s.y || 0) + ROOF_H;
          const dyUpper = Math.abs((s.y || 0) - (currentFloorY + WALL_H));
          const dyFoot = Math.abs(rTop - player.pos.y);
          if (dyUpper <= 1.1 && d >= 0.75) {
            const sc = dyUpper * 2.5 + d + 0.25;
            if (sc < bestUpperScore) { bestUpperScore = sc; upperRoofY = s.y; }
          }
          if (dyFoot <= 1.25 && d >= 0.75) {
            const sc = dyFoot * 2.5 + d + 0.25;
            if (sc < bestFootScore) { bestFootScore = sc; footRoofY = s.y; }
          }
        }
      }

      // Also detect adjacent world building roofs/ceilings so roofs can extend seamlessly off ANY world building!
      if (footRoofY === null && this.grid && playerOnBuilding) {
        const wCols = this.grid.query(gx, gz, GRID * 0.5 + 1.2);
        for (let i = 0; i < wCols.length; i++) {
          const c = wCols[i];
          if (!c || c.disabled || c.top === undefined || !c.isCeiling || c.isStairStep) continue;
          if (!c.ref || (c.ref.kind !== 'ceiling' && c.ref.kind !== 'building')) continue;
          const dyFoot = Math.abs(c.top - player.pos.y);
          if (dyFoot <= 1.05) {
            footRoofY = c.top - ROOF_H;
            break;
          }
        }
      }

      if (upperRoofY !== null && footRoofY !== null) {
        const footOccupied = !!this._checkPieceOverlap('roof', gx, footRoofY, gz, rot, moving);
        y = ((player.pitch || 0) < -0.22 && !footOccupied) ? footRoofY : upperRoofY;
      } else if (upperRoofY !== null) {
        y = upperRoofY;
      } else if (footRoofY !== null) {
        y = footRoofY;
      } else {
        y = currentFloorY + WALL_H;
      }
    } else {
      // Walls, Door-Walls, Window-Walls, Corners, Stairs & Doors ALWAYS sit cleanly on currentFloorY
      // (Floor 1, Floor 2, Floor 3+, or ON TOP OF any existing world building/roof — NEVER below!)
      y = currentFloorY;
    }

    // Smart doorway snap for Doors: snaps flush into same-floor wall_door frame OR empty/broken world doorway!
    if (piece === 'door') {
      let bestFrame = null, bestFScore = Infinity;
      const maxFD = this.freeMove ? 2.1 : 3.6;
      for (let i = 0; i < this.list.length; i++) {
        const s = this.list[i];
        if (!s || s === moving || s.type !== 'freebuild' || s.piece !== 'wall_door') continue;
        const dy = Math.abs((s.y || 0) - player.pos.y);
        if (dy > 1.85) continue;
        const [fxW, fzW] = this._doorCenterOf(s.x, s.z, s.rot || 0);
        const fd = Math.hypot(fxW - rawX, fzW - rawZ);
        if (fd < maxFD) {
          const score = dy * 3.0 + fd;
          if (score < bestFScore) { bestFScore = score; bestFrame = s; }
        }
      }
      if (bestFrame) {
        gx = bestFrame.x;
        y = bestFrame.y;
        gz = bestFrame.z;
        rot = bestFrame.rot || 0;
      } else if (this.G.props && Array.isArray(this.G.props.navBuildings)) {
        // Snap neatly into open/broken world building doorways as well (overlap check below blocks occupied doors!)
        let bestWD = null, bestWDist = 2.0;
        for (let bi = 0; bi < this.G.props.navBuildings.length; bi++) {
          const b = this.G.props.navBuildings[bi];
          if (!b || !Array.isArray(b.doors)) continue;
          for (let di = 0; di < b.doors.length; di++) {
            const dr = b.doors[di];
            const dwx = (dr.outX + dr.inX) * 0.5;
            const dwz = (dr.outZ + dr.inZ) * 0.5;
            const dwy = dr.y !== undefined ? dr.y : (b.baseY || baseY);
            const fd = Math.hypot(dwx - rawX, dwz - rawZ);
            if (fd < bestWDist && Math.abs(dwy - player.pos.y) < 2.2) {
              bestWDist = fd;
              bestWD = { x: dwx, y: dwy, z: dwz, rot: Math.atan2(dr.outX - dr.inX, dr.outZ - dr.inZ) };
            }
          }
        }
        if (bestWD) {
          const edgeZ = -GRID / 2;
          rot = bestWD.rot;
          gx = bestWD.x - edgeZ * Math.sin(rot);
          gz = bestWD.z - edgeZ * Math.cos(rot);
          y = bestWD.y;
        }
      }
    }

    const pDef = BUILD_PIECES.find(p => p.id === piece);
    const mDef = BUILD_MATS.find(m => m.id === matId);
    const hasRes = moving ? true : !!(pDef && mDef && this.G.inv.has(mDef.res, pDef.cost));
    const groundOk = Math.max(baseY, y) > WATER + 0.2;
    const overlapReason = this._checkPieceOverlap(piece, gx, y, gz, rot, moving);
    const roofSupported = piece !== 'roof' || this._hasRoofSupport(gx, y, gz, rot, moving);

    let blockReason = null;
    if (!groundOk) blockReason = 'water';
    else if (!roofSupported) blockReason = 'no_support';
    else if (overlapReason) blockReason = overlapReason;
    else if (!hasRes) blockReason = 'res';
    const valid = !blockReason;

    this.ghostPos.set(gx, y, gz);
    this.ghostRot = rot;
    this.ghostValid = valid;
    this.ghostBlockReason = blockReason;
    this.ghost.position.set(gx, y + 0.02, gz);
    this.ghost.rotation.y = rot;
    this.ghost.visible = true;
    this.ghostMat.color.set(valid ? (moving ? 0x38bdf8 : 0x33ff88) : 0xff3344);

    // Update crosshair-aimed built structure for contextual Move (تحريك) & Remove (إزالة) buttons!
    if (!moving) {
      const aimed = this.findAimedStructure(player);
      this.aimedStruct = aimed;
      this._updateAimHighlight(aimed);
    } else {
      this.aimedStruct = null;
      this._updateAimHighlight(null);
    }
  }

  // Structural support check: a roof CANNOT float in mid-air — it must rest on at least one
  // wall (full/door/window/corner/legacy wall), staircase, adjacent supported roof, OR world building wall/roof!
  _hasRoofSupport(gx, y, gz, rot = 0, ignoreStruct = null) {
    const half = GRID * 0.5; // 1.5m
    const wallPieces = new Set(['wall_full', 'wall_door', 'wall_win', 'corner', 'stairs']);
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s || s === ignoreStruct) continue;
      if (s.type === 'wall') {
        // Legacy placed wooden/stone wall
        const topY = (s.y || 0) + 2.4;
        if (Math.abs(topY - y) <= 1.25 && Math.hypot(s.x - gx, s.z - gz) <= half + 1.35) return true;
        continue;
      }
      if (s.type !== 'freebuild') continue;
      if (wallPieces.has(s.piece)) {
        const topY = (s.y || 0) + WALL_H;
        if (Math.abs(topY - y) > 0.95) continue;
        // Check wall center / edge midpoint against the roof footprint (3x3m + generous snap margin)
        if (s.piece === 'wall_full' || s.piece === 'wall_door' || s.piece === 'wall_win') {
          const sr = s.rot || 0;
          const edgeZ = -GRID / 2;
          const wx = s.x + edgeZ * Math.sin(sr);
          const wz = s.z + edgeZ * Math.cos(sr);
          if (Math.hypot(wx - gx, wz - gz) <= half + 1.05) return true;
        } else {
          // corner or stairs: centered on (s.x, s.z)
          if (Math.hypot(s.x - gx, s.z - gz) <= half + 1.30) return true;
        }
      } else if (s.piece === 'roof') {
        // Adjacent supported roof tile at same elevation (bridges across room cleanly!)
        if (Math.abs((s.y || 0) - y) <= 0.65) {
          const d = Math.hypot(s.x - gx, s.z - gz);
          if (d >= 0.85 && d <= GRID + 0.85) return true;
        }
      }
    }
    // Also allow structural support from ANY world building wall, roof, or upper-floor slab!
    if (this.grid) {
      const cols = this.grid.query(gx, gz, half + 1.5);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c || c.disabled || !c.solid || c.top === undefined || !c.ref) continue;
        const k = c.ref.kind;
        if (k !== 'building' && k !== 'ceiling' && k !== 'wall') continue;
        if (Math.abs(c.top - y) <= 0.95 || (c.isCeiling && Math.abs(c.top - (y + ROOF_H)) <= 0.95)) {
          if (pointInCollider(gx, gz, c, half + 0.45)) return true;
        }
      }
    }
    return false;
  }

  tryPlaceCurrent() {
    if (!this.ghostType || this.ghostType === 'freebuild' || !this.ghostValid) return false;
    if (!this.G.inv.has(this.ghostType)) return false;
    const placedType = this.ghostType;
    this.G.inv.remove(placedType, 1);
    const created = this.place(placedType, this.ghostPos.x, this.ghostPos.z, this.ghostRot, undefined, null, this.ghostPos.y);
    if (this.G.mp) this.G.mp.broadcastStructurePlace(placedType, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot, 'place', created ? created.uid : '');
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
    // If actively moving an existing built piece, pressing Build/Fire confirms the relocation!
    if (this.movingStruct) {
      return this.confirmMoveStructure();
    }
    const pDef = BUILD_PIECES.find(p => p.id === this.buildPiece);
    const mDef = BUILD_MATS.find(m => m.id === this.buildMat);
    if (!pDef || !mDef) return false;

    // Require wall/pillar/stairs/adjacent roof support when building a roof!
    if (this.buildPiece === 'roof' && !this._hasRoofSupport(this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot, null)) {
      if (this.G.audio) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast(tr('roofNeedSupport') || '⚠️ لا يمكن بناء السقف في الهواء بدون جدار أو عمود!');
      return false;
    }

    // Strict overlap check (re-evaluated live so rapid taps NEVER stack two doors in the same doorway!)
    const overlapReason = this._checkPieceOverlap(this.buildPiece, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot, null);
    if (overlapReason === 'door_exists') {
      if (this.G.audio) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast('⚠️ يوجد باب بالفعل في هذا المكان!');
      return false;
    }
    if (overlapReason === 'overlap') {
      if (this.G.audio) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast('⚠️ يوجد مجسم مماثل بالفعل في هذا المكان!');
      return false;
    }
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
    const created = this.placeFreeBuild(this.buildPiece, this.buildMat, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot);
    if (this.G.mp) {
      this.G.mp.broadcastStructurePlace(this.buildPiece, this.ghostPos.x, this.ghostPos.y, this.ghostPos.z, this.ghostRot, this.buildMat, created ? created.uid : '');
    }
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

  _findByUidOrPos(uid, x, y, z, sType) {
    if (uid) {
      const byId = this.list.find(s => s && s.uid === uid);
      if (byId) return byId;
    }
    const nx = Number(x) || 0, ny = Number(y) || 0, nz = Number(z) || 0;
    let best = null, bestD = 0.95;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (!s) continue;
      if (sType && s.type !== sType && s.piece !== sType) continue;
      const d = Math.hypot(s.x - nx, s.z - nz);
      if (d < bestD && Math.abs((s.y || 0) - ny) < 1.1) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  spawnRemotePiece(type, x, y, z, yaw, mat, silent = false, uid = null) {
    try {
      const nx = Number(x) || 0, nz = Number(z) || 0, nrot = Number(yaw) || 0;
      const hasY = y !== undefined && y !== null && Number.isFinite(Number(y));
      const ny = hasY ? Number(y) : (this.G.terrain ? this.G.terrain.getHeight(nx, nz) : 0);
      if (uid && this.list.some(s => s && s.uid === uid)) return null;
      if (mat === 'place') {
        if (this._hasStructureAt(type, null, nx, ny, nz)) return null;
        const created = this.place(type, nx, nz, nrot, undefined, uid, ny);
        if (!silent && created && this.G.audio) this.G.audio.place();
        return created;
      } else {
        if (type === 'door') {
          const [dx, dz] = this._doorCenterOf(nx, nz, nrot);
          if (this._hasDoorAt(dx, ny, dz, null)) return null;
        } else if (this._hasStructureAt('freebuild', type, nx, ny, nz)) {
          return null;
        }
        const created = this.placeFreeBuild(type, mat || 'wood', nx, ny, nz, nrot, undefined, uid);
        if (!silent && created && this.G.audio) this.G.audio.hammerBuild(mat || 'wood');
        return created;
      }
    } catch { return null; }
  }

  moveRemotePiece(uid, ox, oy, oz, x, y, z, yaw, sType, mat) {
    try {
      const s = this._findByUidOrPos(uid, ox, oy, oz, sType);
      if (!s) {
        // Fallback: if structure didn't exist yet locally, spawn it at its new position!
        return this.spawnRemotePiece(sType, x, y, z, yaw, mat || 'wood', false, uid);
      }
      if (this.movingStruct === s) this.cancelMoveStructure(true);
      const nx = Number(x) || 0, ny = Number(y) || 0, nz = Number(z) || 0, nrot = Number(yaw) || 0;
      this._relocateStructure(s, nx, ny, nz, nrot);
      if (this.G.particles) {
        if (s.mat === 'stone' || s.mat === 'iron') this.G.particles.stone(nx, ny + 0.6, nz);
        else this.G.particles.wood(nx, ny + 0.6, nz);
      }
      return s;
    } catch { return null; }
  }

  removeRemotePiece(uid, x, y, z, sType) {
    try {
      const s = this._findByUidOrPos(uid, x, y, z, sType);
      if (!s) return false;
      this.remove(s);
      return true;
    } catch { return false; }
  }

  applyNetSnapshot(arr) {
    if (!Array.isArray(arr)) return;
    for (const s of arr) {
      if (!s) continue;
      const sy = s.y !== undefined ? s.y : (this.G.terrain ? this.G.terrain.getHeight(s.x, s.z) : 0);
      if (s.type === 'freebuild' && s.piece && s.mat) {
        this.spawnRemotePiece(s.piece, s.x, sy, s.z, s.rot || 0, s.mat, true, s.uid);
      } else if (s.type) {
        this.spawnRemotePiece(s.type, s.x, sy, s.z, s.rot || 0, 'place', true, s.uid);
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
        if (s.type === 'campfire' && d2 < 4.5 * 4.5 && Math.abs(p.pos.y - s.y) < 3.0 && p.hp > 0 && p.hp < 100 && p.food > 20) {
          p.hp = Math.min(100, p.hp + dt * 2.5);
        }
      } else if (s.type === 'campfire') {
        const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        if (d < 4.5 && Math.abs(p.pos.y - s.y) < 3.0 && p.hp > 0 && p.hp < 100 && p.food > 20) {
          p.hp = Math.min(100, p.hp + dt * 2.5);
        }
      }
    }
  }

  toJSON() {
    return this.list.map(s => {
      const hpVal = s.door ? s.door.hp : s.hp;
      if (s.type === 'freebuild') {
        const out = { uid: s.uid, type: 'freebuild', piece: s.piece, mat: s.mat, x: s.x, y: s.y, z: s.z, rot: s.rot };
        if (Number.isFinite(hpVal)) out.hp = Math.round(hpVal);
        return out;
      }
      return { uid: s.uid, type: s.type, x: s.x, y: s.y, z: s.z, rot: s.rot, hp: Math.round(hpVal) };
    });
  }
}
