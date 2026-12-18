// MASSIVE Deep Underground Dark Caves (-12m below ground, 66m long, 26m x 34m Subterranean Great Hall)
// Features:
// - Physically carved rocky entrance portal descending smoothly -12m deep underground (ZERO fake floors/walls!)
// - 100% solid rock perimeter walls, tunnel walls, cliff buttresses & 4 huge cavern pillars matching exact colliders
// - 7 detailed 3D Dead Human Skeletons (هياكل عظمية ميتة) scattered across tunnel & deep cavern
// - Green Long-Eared Cave Dwellers (عفاريت الكهف — NOT Zombies!) carrying Spears & Blazing Fire Torches
//   who speak an eerie incomprehensible alien cave dialect!
import * as THREE from 'three';
import { clamp, angleLerp, mulberry32, part, mergeGeometries, resolveCollisions, raySphere, hasLineOfSight } from './utils.js';
import { LIMIT } from './terrain.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);
const cyl = (rt, rb, h, seg, c, o = {}) => part(new THREE.CylinderGeometry(rt, rb, h, seg), c, o);

// Cave architectural constants (local space: entrance at +Z, descending tunnel +12..-12, great hall -12..-46)
const DEPTH = 12.0;        // 12 meters deep underground!
const RAMP_Z0 = 12.0;      // tunnel ramp start at surface
const RAMP_Z1 = -12.0;     // tunnel ramp ends at deep cavern floor (-12m)
const TUN_HW = 3.6;        // clear tunnel half-width (7.2m wide!)
const HALL_HW = 13.0;      // massive subterranean hall half-width (26m wide!)
const HALL_Z1 = -46.0;     // back wall of cavern (34m long hall, 66m total cave!)
const HALL_H = 9.2;        // soaring 9.2m vaulted underground ceiling!

// Shared geometries & materials for Green Long-Eared Cave Dwellers
const CGEO = {
  torso: new THREE.BoxGeometry(0.40, 0.52, 0.22),
  loin:  new THREE.BoxGeometry(0.42, 0.20, 0.24),
  head:  new THREE.BoxGeometry(0.28, 0.26, 0.26),
  ear:   new THREE.ConeGeometry(0.065, 0.36, 5), // LONG POINTED EARS!
  eye:   new THREE.BoxGeometry(0.055, 0.036, 0.03),
  arm:   new THREE.BoxGeometry(0.13, 0.48, 0.13),
  leg:   new THREE.BoxGeometry(0.14, 0.52, 0.14),
  spearShaft: new THREE.CylinderGeometry(0.02, 0.024, 1.6, 6),
  spearTip:   new THREE.ConeGeometry(0.058, 0.25, 5),
  torchStick: new THREE.CylinderGeometry(0.024, 0.03, 0.52, 6),
  torchFlame: new THREE.ConeGeometry(0.095, 0.24, 6),
};

const CMAT = {
  skin:  new THREE.MeshStandardMaterial({ color: 0x3b8f34, roughness: 0.78 }),
  ear:   new THREE.MeshStandardMaterial({ color: 0x4ca843, roughness: 0.78 }),
  cloth: new THREE.MeshStandardMaterial({ color: 0x4a3522, roughness: 0.92 }),
  eye:   new THREE.MeshBasicMaterial({ color: 0xffd026 }),
  wood:  new THREE.MeshStandardMaterial({ color: 0x6b472a, roughness: 0.9 }),
  flint: new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.45, metalness: 0.4 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xff8c1a }),
  flash: new THREE.MeshBasicMaterial({ color: 0xff5555 }),
};

function buildDwellerRig() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(CGEO.torso, CMAT.skin);
  torso.position.y = 0.82;
  torso.rotation.x = 0.22;
  torso.castShadow = true;
  const loin = new THREE.Mesh(CGEO.loin, CMAT.cloth);
  loin.position.y = 0.58;
  body.add(torso, loin);

  // Head + TWO LONG POINTED EARS + glowing yellow eyes
  const head = new THREE.Group();
  head.position.set(0, 1.18, 0.08);
  const skull = new THREE.Mesh(CGEO.head, CMAT.skin);
  skull.castShadow = true;
  const eyeL = new THREE.Mesh(CGEO.eye, CMAT.eye); eyeL.position.set(-0.075, 0.02, 0.135);
  const eyeR = new THREE.Mesh(CGEO.eye, CMAT.eye); eyeR.position.set(0.075, 0.02, 0.135);
  const earL = new THREE.Mesh(CGEO.ear, CMAT.ear);
  earL.position.set(-0.25, 0.06, -0.02);
  earL.rotation.z = 1.25;
  earL.rotation.y = -0.25;
  const earR = new THREE.Mesh(CGEO.ear, CMAT.ear);
  earR.position.set(0.25, 0.06, -0.02);
  earR.rotation.z = -1.25;
  earR.rotation.y = 0.25;
  head.add(skull, eyeL, eyeR, earL, earR);
  body.add(head);

  // Right Arm holding LONG SPEAR
  const armR = new THREE.Group();
  armR.position.set(0.28, 1.02, 0.05);
  const aRMesh = new THREE.Mesh(CGEO.arm, CMAT.skin);
  aRMesh.position.y = -0.22;
  const spear = new THREE.Group();
  spear.position.set(0, -0.44, 0.16);
  spear.rotation.x = Math.PI / 2 - 0.18;
  const shaft = new THREE.Mesh(CGEO.spearShaft, CMAT.wood);
  const tip = new THREE.Mesh(CGEO.spearTip, CMAT.flint);
  tip.position.y = 0.9;
  spear.add(shaft, tip);
  armR.add(aRMesh, spear);
  body.add(armR);

  // Left Arm holding BLAZING FIRE TORCH (lit via Fixed-Pool LightPool -> ZERO shader bloat or freezes!)
  const armL = new THREE.Group();
  armL.position.set(-0.28, 1.02, 0.05);
  const aLMesh = new THREE.Mesh(CGEO.arm, CMAT.skin);
  aLMesh.position.y = -0.22;
  const torch = new THREE.Group();
  torch.position.set(0, -0.42, 0.14);
  torch.rotation.x = 0.65;
  const stick = new THREE.Mesh(CGEO.torchStick, CMAT.wood);
  stick.position.y = 0.22;
  const flame = new THREE.Mesh(CGEO.torchFlame, CMAT.flame);
  flame.position.y = 0.56;
  const torchLight = { intensity: 0 };
  torch.add(stick, flame);
  armL.add(aLMesh, torch);
  body.add(armL);

  const mkLeg = (x) => {
    const p = new THREE.Group();
    p.position.set(x, 0.52, 0);
    const m = new THREE.Mesh(CGEO.leg, CMAT.skin);
    m.position.y = -0.26;
    p.add(m);
    body.add(p);
    return p;
  };
  const legL = mkLeg(-0.11);
  const legR = mkLeg(0.11);

  return { root, body, head, skull, torso, armR, armL, legL, legR, flame, torchLight, spear };
}

// Detailed 3D Dead Human Skeletons (هياكل عظمية ميتة) for underground cave atmosphere!
// pose: 0 = lying fallen explorer, 1 = seated slumped against rock wall/pillar, 2 = scattered skull & bones pile
function addSkeletonParts(P, sx, sy, sz, rotY, pose = 0) {
  const bone = 0xded5bf, boneDark = 0xc2b79e, socket = 0x141210;
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  const addLocal = (geo, col, lx, ly, lz, rx = 0, ry = 0, rz = 0) => {
    const wx = sx + lx * cos + lz * sin;
    const wz = sz - lx * sin + lz * cos;
    P.push(part(geo, col, { x: wx, y: sy + ly, z: wz, rx, ry: ry + rotY, rz, vary: 0.08 }));
  };

  if (pose === 1) {
    // Seated skeleton slumped against a cave wall or stone pillar!
    // Pelvis & stretched legs on cavern floor
    addLocal(new THREE.BoxGeometry(0.32, 0.14, 0.2), boneDark, 0, 0.10, 0.05);
    addLocal(new THREE.CylinderGeometry(0.036, 0.032, 0.48, 6), bone, -0.14, 0.08, 0.34, Math.PI / 2, 0.16, 0);
    addLocal(new THREE.CylinderGeometry(0.036, 0.032, 0.48, 6), bone,  0.14, 0.08, 0.34, Math.PI / 2, -0.22, 0);
    addLocal(new THREE.CylinderGeometry(0.03, 0.026, 0.44, 6), bone, -0.22, 0.07, 0.74, Math.PI / 2, -0.15, 0);
    addLocal(new THREE.CylinderGeometry(0.03, 0.026, 0.44, 6), bone,  0.24, 0.07, 0.74, Math.PI / 2, 0.18, 0);
    // Upright slightly slumped spine + ribcage
    addLocal(new THREE.CylinderGeometry(0.04, 0.045, 0.56, 6), boneDark, 0, 0.42, 0, 0.14, 0, 0);
    for (let r = 0; r < 5; r++) {
      const ry = 0.28 + r * 0.085;
      addLocal(new THREE.BoxGeometry(0.36 - r * 0.02, 0.032, 0.18), bone, 0, ry, 0.05, 0.12, 0, 0);
    }
    // Slumped skull with dark hollow eye sockets & jaw
    addLocal(new THREE.SphereGeometry(0.135, 8, 7), bone, 0.05, 0.80, 0.08, 0.25, 0.2, -0.28);
    addLocal(new THREE.BoxGeometry(0.11, 0.075, 0.11), boneDark, 0.05, 0.71, 0.13, 0.25, 0.2, -0.28);
    addLocal(new THREE.BoxGeometry(0.04, 0.038, 0.03), socket, 0.01, 0.80, 0.20, 0.25, 0.2, -0.28);
    addLocal(new THREE.BoxGeometry(0.04, 0.038, 0.03), socket, 0.10, 0.79, 0.19, 0.25, 0.2, -0.28);
    // Arms resting limply by sides
    addLocal(new THREE.CylinderGeometry(0.028, 0.025, 0.38, 5), bone, -0.23, 0.44, 0.08, 0.25, 0, 0.22);
    addLocal(new THREE.CylinderGeometry(0.028, 0.025, 0.38, 5), bone,  0.23, 0.44, 0.08, 0.25, 0, -0.22);
    addLocal(new THREE.CylinderGeometry(0.024, 0.022, 0.34, 5), bone, -0.28, 0.16, 0.22, 1.15, 0.2, 0);
    addLocal(new THREE.CylinderGeometry(0.024, 0.022, 0.34, 5), bone,  0.28, 0.16, 0.22, 1.15, -0.2, 0);
  } else if (pose === 2) {
    // Spooky scattered skulls & crossed bones pile!
    addLocal(new THREE.SphereGeometry(0.14, 8, 7), bone, 0, 0.13, 0, -0.15, 0.4, 0.2);
    addLocal(new THREE.BoxGeometry(0.042, 0.04, 0.03), socket, -0.045, 0.14, 0.125, -0.15, 0.4, 0.2);
    addLocal(new THREE.BoxGeometry(0.042, 0.04, 0.03), socket,  0.045, 0.14, 0.125, -0.15, 0.4, 0.2);
    addLocal(new THREE.SphereGeometry(0.13, 8, 7), boneDark, 0.36, 0.12, -0.22, 0.3, -0.9, 0.35);
    addLocal(new THREE.CylinderGeometry(0.034, 0.03, 0.56, 6), bone, -0.18, 0.05, 0.22, Math.PI / 2, 0.75, 0);
    addLocal(new THREE.CylinderGeometry(0.034, 0.03, 0.52, 6), bone,  0.15, 0.06, 0.18, Math.PI / 2, -0.68, 0);
    addLocal(new THREE.BoxGeometry(0.32, 0.07, 0.24), boneDark, -0.25, 0.06, -0.24, 0.2, 0.5, 0.1);
  } else {
    // Pose 0: Complete fallen human skeleton lying flat on the dark stone floor!
    // Skull + jaw + hollow eye sockets
    addLocal(new THREE.SphereGeometry(0.135, 8, 7), bone, 0, 0.13, -0.72, -0.2, 0.25, 0.3);
    addLocal(new THREE.BoxGeometry(0.10, 0.065, 0.10), boneDark, 0.02, 0.08, -0.66, 0, 0.25, 0);
    addLocal(new THREE.BoxGeometry(0.038, 0.036, 0.03), socket, -0.04, 0.20, -0.63, -0.8, 0.2, 0);
    addLocal(new THREE.BoxGeometry(0.038, 0.036, 0.03), socket,  0.05, 0.20, -0.64, -0.8, 0.2, 0);
    // Spine & full 5-rib ribcage lying on floor
    addLocal(new THREE.CylinderGeometry(0.036, 0.04, 0.62, 6), boneDark, 0, 0.06, -0.32, Math.PI / 2, 0, 0);
    for (let r = 0; r < 5; r++) {
      addLocal(new THREE.BoxGeometry(0.36 - r * 0.02, 0.14, 0.034), bone, 0, 0.09, -0.52 + r * 0.085);
    }
    // Pelvis
    addLocal(new THREE.BoxGeometry(0.32, 0.10, 0.18), boneDark, 0, 0.07, 0.02);
    // Legs (femurs + tibias slightly splayed)
    addLocal(new THREE.CylinderGeometry(0.036, 0.032, 0.48, 6), bone, -0.14, 0.06, 0.30, Math.PI / 2, -0.16, 0);
    addLocal(new THREE.CylinderGeometry(0.036, 0.032, 0.48, 6), bone,  0.15, 0.06, 0.30, Math.PI / 2, 0.22, 0);
    addLocal(new THREE.CylinderGeometry(0.03, 0.026, 0.44, 6), bone, -0.22, 0.05, 0.72, Math.PI / 2, -0.06, 0);
    addLocal(new THREE.CylinderGeometry(0.03, 0.026, 0.44, 6), bone,  0.27, 0.05, 0.70, Math.PI / 2, 0.34, 0);
    // Outstretched arms
    addLocal(new THREE.CylinderGeometry(0.028, 0.025, 0.38, 5), bone, -0.30, 0.06, -0.44, Math.PI / 2, 0.55, 0);
    addLocal(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 5), bone, -0.48, 0.05, -0.68, Math.PI / 2, 0.25, 0);
    addLocal(new THREE.CylinderGeometry(0.028, 0.025, 0.38, 5), bone,  0.30, 0.06, -0.36, Math.PI / 2, -0.75, 0);
    addLocal(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 5), bone,  0.46, 0.05, -0.14, Math.PI / 2, -0.35, 0);
  }
}

// Build a MASSIVE watertight underground cave mesh descending -12m below ground!
// Coordinates are relative to (cx, surfY, cz):
//   y = 0 is surfY (surface entrance), y = -DEPTH (-12m) is deep subterranean cavern floor!
function buildDeepCaveMesh(rng) {
  const rockDark = 0x343941, rockMid = 0x454b54, rockFloor = 0x3b4048, rockCap = 0x555b65, rockRib = 0x4c525c;
  const crystalA = 0x2fd4ff, crystalB = 0x70f0ff;
  const P = [];
  const wallCols = [];
  const circleCols = []; // [lx, lz, radius, minY, top]

  // 1. GROUNDED SOLID STONE ENTRANCE THRESHOLD + LEFT/RIGHT CORNER APPROACH APRON
  //    - Front flat threshold ends STRICTLY at z = 12.0 (RAMP_Z0) so players walking onto the descending ramp NEVER sink under a horizontal slab!
  P.push(box(TUN_HW * 2 + 6.4, 3.2, 4.2, rockFloor, { x: 0, y: -1.62, z: 14.1, vary: 0.12 }));
  //    - Clean grounded left & right corner stone terraces hugging the outside of the portal piers (z = 6.0..15.8) so corners look super neat & solid!
  for (const sgn of [-1, 1]) {
    P.push(box(5.6, 3.4, 9.8, rockFloor, { x: sgn * (TUN_HW + 3.0), y: -1.72, z: 10.9, vary: 0.13 }));
    P.push(box(4.8, 3.8, 8.2, rockDark,  { x: sgn * (TUN_HW + 4.4), y: -1.94, z: 4.5, vary: 0.14 }));
  }

  // 2. SCULPTED SOLID ROCK TUNNEL SIDE WALLS + STEPPED SLOPE COLLIDERS (ZERO invisible hillside walls!)
  const segs = 12;
  const segLen = (RAMP_Z0 - RAMP_Z1) / segs; // 2.0m each
  const slopeAng = Math.atan2(DEPTH, RAMP_Z0 - RAMP_Z1); // ~26.5° comfortable descent
  for (let i = 0; i < segs; i++) {
    const zMid = RAMP_Z0 - (i + 0.5) * segLen;
    const t = (RAMP_Z0 - zMid) / (RAMP_Z0 - RAMP_Z1);
    const yMid = -t * DEPTH;

    // Thick solid sloped rock floor slab (2.4m thick beneath feet -> 100% solid, zero gaps!)
    P.push(box(TUN_HW * 2 + 1.4, 2.4, segLen + 0.85, rockFloor, {
      x: 0, y: yMid - 1.2, z: zMid, rx: slopeAng, vary: 0.12,
    }));

    // Tapered solid rock side walls hugging the tunnel slope (exact match to stepped wall colliders!)
    P.push(box(3.2, 7.6, segLen + 0.85, rockDark, {
      x: -TUN_HW - 1.6, y: yMid + 2.4, z: zMid, rx: slopeAng, vary: 0.14,
    }));
    P.push(box(3.2, 7.6, segLen + 0.85, rockDark, {
      x:  TUN_HW + 1.6, y: yMid + 2.4, z: zMid, rx: slopeAng, vary: 0.14,
    }));
    // Exact per-segment tunnel wall colliders: strictly inside visible cliff wings at i=0..4 & 100% underground at i>=5!
    const wallTop = i <= 3 ? Math.min(4.8 - i * 0.7, yMid + 5.35) : (yMid + 5.25);
    wallCols.push(
      { x: -TUN_HW - 1.6, z: zMid, hx: 1.60, hz: segLen * 0.5 + 0.22, minY: yMid - 2.4, top: wallTop },
      { x:  TUN_HW + 1.6, z: zMid, hx: 1.60, hz: segLen * 0.5 + 0.22, minY: yMid - 2.4, top: wallTop }
    );

    // WATERTIGHT SLOPED ARCHED TUNNEL CEILING on ALL segments (i = 0..segs-1, ZERO sky gaps!)
    // Center thick stone roof slab (+5.4m clearance above ramp floor)
    P.push(box(TUN_HW * 2 + 5.2, 2.8, segLen + 1.25, rockDark, {
      x: 0, y: yMid + 6.65, z: zMid, rx: slopeAng, vary: 0.14,
    }));
    // Overhead ceiling-only collider (enforces jump cap & walking on ridge above, NEVER acts as a horizontal wall!)
    wallCols.push({
      x: 0, z: zMid, hx: TUN_HW + 2.4, hz: segLen * 0.5 + 0.30,
      minY: yMid + 5.15, top: yMid + 7.55, isCeiling: true, ceilingOnly: true,
    });
    // Angled left & right vaulted arch haunches sealing wall-to-ceiling corners tightly!
    P.push(box(2.2, 1.8, segLen + 1.1, rockRib, {
      x: -TUN_HW + 0.35, y: yMid + 5.1, z: zMid, rx: slopeAng, rz: -0.48, vary: 0.14,
    }));
    P.push(box(2.2, 1.8, segLen + 1.1, rockRib, {
      x:  TUN_HW - 0.35, y: yMid + 5.1, z: zMid, rx: slopeAng, rz:  0.48, vary: 0.14,
    }));

    // Natural rocky interior wall ribs (deep tunnel only i >= 2, recessed into wall for wide 6.88m clear passage!)
    if (i >= 2 && i % 2 === 0) {
      P.push(box(0.40, 5.0, 0.84, rockMid, { x: -TUN_HW + 0.04, y: yMid + 2.4, z: zMid, vary: 0.16 }));
      P.push(box(0.40, 5.0, 0.84, rockMid, { x:  TUN_HW - 0.04, y: yMid + 2.4, z: zMid, vary: 0.16 }));
      wallCols.push(
        { x: -TUN_HW + 0.04, z: zMid, hx: 0.20, hz: 0.42, minY: yMid - 0.4, top: Math.min(wallTop, yMid + 4.9) },
        { x:  TUN_HW - 0.04, z: zMid, hx: 0.20, hz: 0.42, minY: yMid - 0.4, top: Math.min(wallTop, yMid + 4.9) }
      );
    }
    if (i >= 1 && i % 2 === 1) {
      const sh = 0.75 + (i % 3) * 0.28;
      P.push(part(new THREE.ConeGeometry(0.22, sh, 5), rockCap, {
        x: (i % 4 === 1 ? -1.4 : 1.5), y: yMid + 5.3 - sh * 0.4, z: zMid, rx: Math.PI, vary: 0.14,
      }));
    }
  }

  // 3. v1.7.9.9 REBUILT NATURAL SOLID ROCK CAVE ENTRANCE FACADE + DEEPLY GROUNDED LEFT/RIGHT CORNERS & REAR MASSIF
  //    - Front doorway stays wide open (7.2m × 5.15m) with ZERO sinking & ZERO floating side rocks!
  //    - Rear & sides (z = -8..+12) are deeply seated into the earth down to y = -4.2m with 1:1 solid colliders!
  const tunnelFloorAt = (z) => -clamp((RAMP_Z0 - z) / (RAMP_Z0 - RAMP_Z1), 0, 1) * DEPTH;
  for (const sgn of [-1, 1]) {
    const sBase = sgn < 0 ? 710 : 750;

    // Tier 1: Massive Sculpted Portal Cliff Pier seated deep into the ground (bottom at y = -3.8m, ZERO floating!)
    P.push(box(3.05, 6.8, 3.85, rockDark, { x: sgn * 5.20, y: -0.40, z: 11.4, vary: 0.15 }));
    P.push(box(2.65, 3.2, 3.35, rockMid,  { x: sgn * 5.20, y: 3.85, z: 11.4, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(1.52, 1), rockCap,  { x: sgn * 5.25, y: 1.15, z: 12.15, sx: 0.96, sy: 1.38, sz: 0.85, jit: 0.11, seed: sBase + 1, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(1.42, 1), rockMid,  { x: sgn * 5.28, y: 3.65, z: 11.75, sx: 0.96, sy: 1.30, sz: 0.88, jit: 0.11, seed: sBase + 2, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(1.40, 1), rockDark, { x: sgn * 5.22, y: 2.10, z: 10.45, sx: 0.98, sy: 1.55, sz: 0.92, jit: 0.11, seed: sBase + 3, vary: 0.15 }));
    wallCols.push({ x: sgn * 5.20, z: 11.4, hx: 1.55, hz: 1.95, minY: -4.0, top: 5.85 });

    // Tier 2A: Heavy Mid Natural Cliff Wing extending deep down to y = -4.2m (seals left/right corners completely!)
    P.push(box(4.60, 12.2, 4.90, rockDark, { x: sgn * 6.05, y: 1.85, z: 7.4, vary: 0.16 }));
    P.push(part(new THREE.DodecahedronGeometry(2.25, 1), rockMid, { x: sgn * 6.05, y: 5.10, z: 7.6, sx: 1.08, sy: 1.25, sz: 1.10, jit: 0.13, seed: sBase + 4, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(2.15, 1), rockCap, { x: sgn * 6.25, y: 1.85, z: 6.4, sx: 1.12, sy: 1.35, sz: 1.12, jit: 0.13, seed: sBase + 5, vary: 0.15 }));
    wallCols.push({ x: sgn * 6.05, z: 7.4, hx: 2.35, hz: 2.50, minY: -4.8, top: 7.90 });

    // Tier 2B: Rear Hillside Cliff Buttress extending deep down to y = -4.5m!
    P.push(box(4.80, 13.0, 5.60, rockDark, { x: sgn * 6.20, y: 2.10, z: 2.6, vary: 0.16 }));
    P.push(part(new THREE.DodecahedronGeometry(2.45, 1), rockMid, { x: sgn * 6.20, y: 5.75, z: 2.8, sx: 1.10, sy: 1.20, sz: 1.15, jit: 0.13, seed: sBase + 6, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(2.35, 1), rockCap, { x: sgn * 5.95, y: 5.50, z: -1.4, sx: 1.15, sy: 1.15, sz: 1.15, jit: 0.14, seed: sBase + 7, vary: 0.15 }));
    wallCols.push({ x: sgn * 6.20, z: 2.6, hx: 2.45, hz: 2.85, minY: -5.5, top: 8.60 });

    // Tier 3: Grounded Solid Flanking, Side & Rear Scree Boulders (deeply seated into ground — ZERO floating edges!)
    const sideBoulders = [
      { x: sgn * 7.85, z: 8.8,  r: 2.15, cr: 2.00, y: 1.45, sy: 1.65, minY: -4.0, top: 5.10, seed: sBase + 10, col: rockMid },
      { x: sgn * 8.15, z: 4.8,  r: 2.35, cr: 2.18, y: 2.35, sy: 1.75, minY: -4.2, top: 6.50, seed: sBase + 11, col: rockDark },
      { x: sgn * 7.85, z: 0.6,  r: 2.45, cr: 2.30, y: 3.65, sy: 1.65, minY: -4.2, top: 7.75, seed: sBase + 12, col: rockCap },
      { x: sgn * 7.15, z: -3.8, r: 2.50, cr: 2.35, y: 4.55, sy: 1.55, minY: -4.2, top: 8.50, seed: sBase + 13, col: rockMid },
      { x: sgn * 9.85, z: 6.8,  r: 2.05, cr: 1.90, y: 0.95, sy: 1.55, minY: -4.0, top: 4.25, seed: sBase + 14, col: rockCap },
      { x: sgn * 9.95, z: 2.0,  r: 2.25, cr: 2.08, y: 2.20, sy: 1.65, minY: -4.0, top: 6.00, seed: sBase + 15, col: rockDark },
      { x: sgn * 9.45, z: -2.8, r: 2.30, cr: 2.12, y: 3.55, sy: 1.55, minY: -4.0, top: 7.20, seed: sBase + 16, col: rockMid },
      { x: sgn * 7.55, z: 12.1, r: 1.75, cr: 1.60, y: 0.55, sy: 1.35, minY: -3.5, top: 2.95, seed: sBase + 17, col: rockCap },
      { x: sgn * 5.95, z: 14.1, r: 1.48, cr: 1.35, y: 0.35, sy: 1.15, minY: -3.5, top: 2.05, seed: sBase + 18, col: rockMid },
    ];
    for (const rk of sideBoulders) {
      P.push(part(new THREE.DodecahedronGeometry(rk.r, 1), rk.col, {
        x: rk.x, y: rk.y, z: rk.z, sy: rk.sy, jit: 0.13, seed: rk.seed, vary: 0.15,
      }));
      circleCols.push([rk.x, rk.z, rk.cr, rk.minY, rk.top]);
    }
  }

  // Tier 4: Sculpted Natural Arched Rock Brow / Overhead Crown (5.15m clear doorway below, solid walkable ridge above!)
  // High vaulted arch springers seated cleanly atop Tier 1 pillars (never narrow player-height doorway!)
  P.push(box(2.1, 1.45, 4.1, rockMid, { x: -3.45, y: 5.40, z: 11.4, rz: -0.42, vary: 0.15 }));
  P.push(box(2.1, 1.45, 4.1, rockMid, { x:  3.45, y: 5.40, z: 11.4, rz:  0.42, vary: 0.15 }));
  // Interlocking sculpted keystone & crown boulders forming an organic rocky cave brow
  P.push(part(new THREE.DodecahedronGeometry(2.55, 1), rockCap,  { x:  0.00, y: 6.55, z: 11.50, sx: 1.55, sy: 0.62, sz: 0.96, jit: 0.16, seed: 730, vary: 0.15 }));
  P.push(part(new THREE.DodecahedronGeometry(2.15, 1), rockDark, { x: -2.55, y: 6.20, z: 11.75, sx: 1.15, sy: 0.60, sz: 0.95, jit: 0.16, seed: 731, vary: 0.15 }));
  P.push(part(new THREE.DodecahedronGeometry(2.15, 1), rockDark, { x:  2.55, y: 6.20, z: 11.75, sx: 1.15, sy: 0.60, sz: 0.95, jit: 0.16, seed: 732, vary: 0.15 }));
  P.push(part(new THREE.DodecahedronGeometry(1.95, 1), rockMid,  { x: -4.75, y: 5.75, z: 11.40, sx: 1.05, sy: 0.58, sz: 1.05, jit: 0.15, seed: 733, vary: 0.15 }));
  P.push(part(new THREE.DodecahedronGeometry(1.95, 1), rockMid,  { x:  4.75, y: 5.75, z: 11.40, sx: 1.05, sy: 0.58, sz: 1.05, jit: 0.15, seed: 734, vary: 0.15 }));
  // High overhanging cave arch teeth (y = 4.95m — dramatic silhouette, well above players & vehicles!)
  for (const tx of [-2.4, -0.9, 0.9, 2.4]) {
    P.push(part(new THREE.ConeGeometry(0.28, 0.85, 5), rockMid, { x: tx, y: 4.95, z: 12.8, rx: Math.PI, vary: 0.16 }));
  }
  // Overhead arch crown ceiling collider (above the open front doorway ONLY!)
  wallCols.push(
    { x: 0, z: 11.5, hx: 6.1, hz: 2.35, minY: 5.15, top: 7.55, isCeiling: true, ceilingOnly: true }
  );

  // Tier 5: MASSIVE REAL SOLID REAR ROCK MASSIF (completely buries the tunnel roof & back entrance in stacked craggy rocks!)
  // Every single boulder has a real solid non-ceilingOnly collider positioned strictly ABOVE the interior tunnel ceiling (minY >= floorY + 5.05)
  // so players inside walk freely underneath while anyone approaching from behind/sides hits 100% real solid rock and NEVER falls underground!
  const rearMassif = [
    // Row A: Crest boulders right behind the arch crown (z = 8.4)
    { x:  0.00, z: 8.6,  r: 2.65, cr: 2.55, y: 6.85, sx: 1.35, sy: 0.85, sz: 1.05, seed: 801, col: rockDark },
    { x: -3.25, z: 8.2,  r: 2.45, cr: 2.35, y: 6.55, sx: 1.15, sy: 0.92, sz: 1.05, seed: 802, col: rockMid },
    { x:  3.25, z: 8.2,  r: 2.45, cr: 2.35, y: 6.55, sx: 1.15, sy: 0.92, sz: 1.05, seed: 803, col: rockMid },
    // Row B: Heavy central mountain cap rocks burying mid-upper tunnel (z = 4.8)
    { x:  0.00, z: 4.8,  r: 2.95, cr: 2.85, y: 7.45, sx: 1.30, sy: 0.95, sz: 1.10, seed: 804, col: rockCap },
    { x: -3.65, z: 4.6,  r: 2.60, cr: 2.50, y: 7.15, sx: 1.12, sy: 0.95, sz: 1.08, seed: 805, col: rockDark },
    { x:  3.65, z: 4.6,  r: 2.60, cr: 2.50, y: 7.15, sx: 1.12, sy: 0.95, sz: 1.08, seed: 806, col: rockDark },
    // Row C: Tall rear cliff barrier boulders burying tunnel back slope (z = 0.8)
    { x:  0.00, z: 0.8,  r: 3.10, cr: 3.00, y: 7.80, sx: 1.32, sy: 0.92, sz: 1.12, seed: 807, col: rockMid },
    { x: -3.90, z: 0.6,  r: 2.75, cr: 2.65, y: 7.45, sx: 1.15, sy: 0.94, sz: 1.10, seed: 808, col: rockCap },
    { x:  3.90, z: 0.6,  r: 2.75, cr: 2.65, y: 7.45, sx: 1.15, sy: 0.94, sz: 1.10, seed: 809, col: rockCap },
    // Row D: Outer rear mountain rock wall (z = -3.6) merging smoothly into the raised rocky hillside!
    { x:  0.00, z: -3.6, r: 3.15, cr: 3.05, y: 7.90, sx: 1.38, sy: 0.88, sz: 1.12, seed: 810, col: rockDark },
    { x: -4.10, z: -3.8, r: 2.70, cr: 2.60, y: 7.35, sx: 1.18, sy: 0.88, sz: 1.10, seed: 811, col: rockMid },
    { x:  4.10, z: -3.8, r: 2.70, cr: 2.60, y: 7.35, sx: 1.18, sy: 0.88, sz: 1.10, seed: 812, col: rockMid },
    // Row E: Rear hillside scree apron (z = -7.6) preventing any smooth step-drop from behind!
    { x: -1.85, z: -7.6, r: 2.55, cr: 2.45, y: 7.55, sx: 1.25, sy: 0.78, sz: 1.05, seed: 813, col: rockCap },
    { x:  2.10, z: -7.6, r: 2.55, cr: 2.45, y: 7.55, sx: 1.25, sy: 0.78, sz: 1.05, seed: 814, col: rockDark },
  ];
  for (const rb of rearMassif) {
    P.push(part(new THREE.DodecahedronGeometry(rb.r, 1), rb.col, {
      x: rb.x, y: rb.y, z: rb.z, sx: rb.sx, sy: rb.sy, sz: rb.sz, jit: 0.15, seed: rb.seed, vary: 0.15,
    }));
    // Strictly above interior tunnel ceiling so players inside never hit it, yet 100% solid horizontally & vertically for anyone behind/above!
    const safeMinY = Math.abs(rb.x) > 4.2 ? -3.0 : (tunnelFloorAt(Math.min(RAMP_Z0, rb.z + rb.cr)) + 5.05);
    const rockTop = rb.y + rb.r * rb.sy * 0.92;
    circleCols.push([rb.x, rb.z, rb.cr, safeMinY, rockTop]);
  }
  // Continuous solid rear rock core block above tunnel ceiling (z = -5..+9.2) guaranteeing zero gaps between boulders!
  wallCols.push(
    { x: 0, z: 6.8, hx: 5.4, hz: 2.4, minY: tunnelFloorAt(9.0) + 5.05, top: 9.2 },
    { x: 0, z: 1.8, hx: 6.2, hz: 3.0, minY: tunnelFloorAt(4.6) + 5.05, top: 9.8 },
    { x: 0, z: -3.4, hx: 6.4, hz: 2.8, minY: tunnelFloorAt(-0.6) + 5.05, top: 10.0 }
  );

  // 4. MASSIVE UNDERGROUND GREAT CAVERN (26m wide × 34m long × 9.2m tall at y = -12m!)
  const hallCenterZ = (RAMP_Z1 + HALL_Z1) * 0.5; // -29.0
  const hallLen = RAMP_Z1 - HALL_Z1;             // 34.0
  const fy = -DEPTH;                             // -12.0

  // Thick solid cavern rock floor slab (3.0m thick!)
  P.push(box(HALL_HW * 2 + 3.0, 3.0, hallLen + 3.0, rockFloor, { x: 0, y: fy - 1.5, z: hallCenterZ, vary: 0.14 }));
  // Massive solid watertight vaulted cavern rock ceiling (3.2m thick + arched perimeter coves on ALL 4 SIDES!)
  P.push(box(HALL_HW * 2 + 5.0, 3.2, hallLen + 5.0, rockDark, { x: 0, y: fy + HALL_H + 1.5, z: hallCenterZ, vary: 0.15 }));
  // Solid cavern ceiling collider (completely underground & ceilingOnly!)
  wallCols.push({
    x: 0, z: hallCenterZ, hx: HALL_HW + 2.0, hz: hallLen / 2 + 2.0,
    minY: fy + HALL_H - 0.15, top: fy + HALL_H + 2.6, isCeiling: true, ceilingOnly: true,
  });
  // Vaulted ceiling coves along left, right, back AND front shoulder edges for a true closed dome!
  P.push(box(3.4, 2.4, hallLen + 2.0, rockRib, { x: -HALL_HW + 0.6, y: fy + HALL_H - 0.5, z: hallCenterZ, rz: -0.45, vary: 0.14 }));
  P.push(box(3.4, 2.4, hallLen + 2.0, rockRib, { x:  HALL_HW - 0.6, y: fy + HALL_H - 0.5, z: hallCenterZ, rz:  0.45, vary: 0.14 }));
  P.push(box(HALL_HW * 2 + 2.0, 2.4, 3.4, rockRib, { x: 0, y: fy + HALL_H - 0.5, z: HALL_Z1 + 0.6, rx: 0.45, vary: 0.14 }));
  P.push(box(HALL_HW - TUN_HW + 1.4, 2.4, 3.4, rockRib, { x: -(HALL_HW + TUN_HW) / 2 - 0.3, y: fy + HALL_H - 0.5, z: RAMP_Z1 - 0.6, rx: -0.45, vary: 0.14 }));
  P.push(box(HALL_HW - TUN_HW + 1.4, 2.4, 3.4, rockRib, { x:  (HALL_HW + TUN_HW) / 2 + 0.3, y: fy + HALL_H - 0.5, z: RAMP_Z1 - 0.6, rx: -0.45, vary: 0.14 }));

  // Solid perimeter cavern rock walls (100% matching exact colliders!)
  P.push(box(2.6, HALL_H + 2.0, hallLen + 2.8, rockDark, { x: -HALL_HW - 1.1, y: fy + HALL_H / 2, z: hallCenterZ, vary: 0.16 }));
  P.push(box(2.6, HALL_H + 2.0, hallLen + 2.8, rockDark, { x:  HALL_HW + 1.1, y: fy + HALL_H / 2, z: hallCenterZ, vary: 0.16 }));
  P.push(box(HALL_HW * 2 + 4.4, HALL_H + 2.0, 2.8, rockDark, { x: 0, y: fy + HALL_H / 2, z: HALL_Z1 - 1.2, vary: 0.16 }));
  // Front cavern shoulder walls flanking the tunnel opening (x = -13..-3.6 and +3.6..+13 at z = -12)
  P.push(box(HALL_HW - TUN_HW + 1.2, HALL_H + 2.0, 2.6, rockDark, { x: -(HALL_HW + TUN_HW) / 2 - 0.3, y: fy + HALL_H / 2, z: RAMP_Z1, vary: 0.16 }));
  P.push(box(HALL_HW - TUN_HW + 1.2, HALL_H + 2.0, 2.6, rockDark, { x:  (HALL_HW + TUN_HW) / 2 + 0.3, y: fy + HALL_H / 2, z: RAMP_Z1, vary: 0.16 }));
  // Heavy watertight header arch collar bridging tunnel ceiling seamlessly into great cavern ceiling (WITH SOLID CEILING COLLIDER!)
  P.push(box(TUN_HW * 2 + 2.6, 5.2, 3.2, rockMid, { x: 0, y: fy + HALL_H - 1.6, z: RAMP_Z1 - 0.2, vary: 0.15 }));
  wallCols.push(
    { x: -HALL_HW - 1.1, z: hallCenterZ, hx: 1.3, hz: hallLen / 2 + 1.4, minY: fy - 2, top: fy + HALL_H + 0.8 },
    { x:  HALL_HW + 1.1, z: hallCenterZ, hx: 1.3, hz: hallLen / 2 + 1.4, minY: fy - 2, top: fy + HALL_H + 0.8 },
    { x: 0, z: HALL_Z1 - 1.2, hx: HALL_HW + 2.2, hz: 1.4, minY: fy - 2, top: fy + HALL_H + 0.8 },
    { x: -(HALL_HW + TUN_HW) / 2 - 0.3, z: RAMP_Z1, hx: (HALL_HW - TUN_HW) / 2 + 0.3, hz: 1.3, minY: fy - 2, top: fy + HALL_H + 0.8 },
    { x:  (HALL_HW + TUN_HW) / 2 + 0.3, z: RAMP_Z1, hx: (HALL_HW - TUN_HW) / 2 + 0.3, hz: 1.3, minY: fy - 2, top: fy + HALL_H + 0.8 },
    { x: 0, z: RAMP_Z1 - 0.2, hx: TUN_HW + 1.3, hz: 1.6, minY: fy + 5.15, top: fy + HALL_H + 1.0, isCeiling: true, ceilingOnly: true }
  );

  // 4B. REAL SCULPTED SOLID CORNER ROCK BUTTRESSES AT EVERY SINGLE CAVERN CORNER (ZERO fake/hollow 90° corners!)
  // 2 sculpted tunnel-to-cavern transition portal piers (flush with TUN_HW — zero narrowing of tunnel exit!)
  for (const sgn of [-1, 1]) {
    const px = sgn * (TUN_HW + 1.05), pz = RAMP_Z1 - 0.25;
    P.push(cyl(1.15, 1.35, HALL_H + 0.4, 7, rockMid, { x: px, y: fy + HALL_H / 2, z: pz, jit: 0.16, seed: 210 + sgn, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(1.30, 1), rockCap, { x: px, y: fy + 0.8, z: pz - 0.4, sy: 0.85, jit: 0.16, seed: 215 + sgn, vary: 0.14 }));
    circleCols.push([px, pz, 1.25, fy - 1.5, fy + HALL_H + 0.6]);
  }
  // 4 massive sculpted corner rock formations filling ALL 4 Great Cavern corners floor-to-ceiling!
  const hallCorners = [
    [-HALL_HW + 1.35, RAMP_Z1 - 1.35,  1, -1, 301], // Front-Left corner
    [ HALL_HW - 1.35, RAMP_Z1 - 1.35, -1, -1, 302], // Front-Right corner
    [-HALL_HW + 1.35, HALL_Z1 + 1.35,  1,  1, 303], // Back-Left corner
    [ HALL_HW - 1.35, HALL_Z1 + 1.35, -1,  1, 304], // Back-Right corner
  ];
  for (const [cx0, cz0, ix, iz, seed] of hallCorners) {
    // Full-height natural corner rock column/buttress seamlessly sealing the corner wall-to-ceiling!
    P.push(cyl(2.35, 2.75, HALL_H + 0.8, 7, rockMid, { x: cx0, y: fy + HALL_H / 2, z: cz0, jit: 0.34, seed, vary: 0.16 }));
    // Grounded layered corner boulders & diagonal rock shelf at floor base
    P.push(part(new THREE.DodecahedronGeometry(2.15, 1), rockCap, { x: cx0 + ix * 0.55, y: fy + 1.2, z: cz0 + iz * 0.55, sy: 0.95, jit: 0.32, seed: seed + 10, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(1.45, 1), rockDark, { x: cx0 + ix * 1.15, y: fy + 0.65, z: cz0 + iz * 0.25, sy: 0.72, jit: 0.28, seed: seed + 20, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(1.45, 1), rockDark, { x: cx0 + ix * 0.25, y: fy + 0.65, z: cz0 + iz * 1.15, sy: 0.72, jit: 0.28, seed: seed + 30, vary: 0.15 }));
    // Exact matching solid colliders so players, dwellers, camera & bullets hit real solid rock in EVERY corner!
    circleCols.push([cx0, cz0, 2.55, fy - 1.5, fy + HALL_H + 0.6]);
    circleCols.push([cx0 + ix * 0.95, cz0 + iz * 0.95, 1.55, fy - 0.5, fy + 2.4]);
  }

  // 5. FOUR MASSIVE SOLID SUBTERRANEAN ROCK PILLARS (each has exact solid circle collider!)
  const pillarCoords = [[-6.5, -22], [6.5, -22], [-6.5, -36], [6.5, -36]];
  for (let pi = 0; pi < pillarCoords.length; pi++) {
    const [px, pz] = pillarCoords[pi];
    P.push(cyl(1.35, 1.55, HALL_H + 0.4, 8, rockMid, { x: px, y: fy + HALL_H / 2, z: pz, jit: 0.22, seed: 100 + pi, vary: 0.15 }));
    P.push(cyl(1.9, 1.4, 1.2, 8, rockDark, { x: px, y: fy + HALL_H - 0.5, z: pz, vary: 0.14 }));
    P.push(cyl(1.45, 1.85, 0.9, 8, rockDark, { x: px, y: fy + 0.45, z: pz, vary: 0.14 }));
    circleCols.push([px, pz, 1.65, fy - 2, fy + HALL_H + 0.6]);
  }

  // 6. CEILING STALACTITES, SOLID FLOOR STALAGMITES & SOLID MINERAL CRYSTALS
  for (let i = 0; i < 28; i++) {
    const sx = (rng() - 0.5) * (HALL_HW * 2 - 4.0);
    const sz = HALL_Z1 + 3.0 + rng() * (hallLen - 6.0);
    const sh = 1.2 + rng() * 1.9;
    P.push(part(new THREE.ConeGeometry(0.28 + rng() * 0.22, sh, 5), rockCap, {
      x: sx, y: fy + HALL_H - sh * 0.45, z: sz, rx: Math.PI, vary: 0.15,
    }));
  }
  const stalagmites = [
    [-9.8, -19.5, 1.9, 0.68], [9.8, -19.5, 2.1, 0.72],
    [-9.6, -34.5, 2.3, 0.75], [9.6, -34.5, 1.8, 0.65],
    [-6.2, -43.0, 2.0, 0.70], [6.2, -43.0, 2.2, 0.72],
  ];
  for (let si = 0; si < stalagmites.length; si++) {
    const [sx, sz, sh, sr] = stalagmites[si];
    P.push(part(new THREE.ConeGeometry(sr, sh, 6), rockMid, { x: sx, y: fy + sh * 0.5, z: sz, jit: 0.14, seed: 410 + si, vary: 0.15 }));
    P.push(part(new THREE.DodecahedronGeometry(sr * 1.15, 0), rockDark, { x: sx, y: fy + 0.35, z: sz, sy: 0.55, seed: 420 + si, vary: 0.14 }));
    circleCols.push([sx, sz, sr * 0.95, fy - 0.3, fy + sh]);
  }
  const crystalSpots = [
    [-HALL_HW + 0.9, -18], [HALL_HW - 0.9, -24],
    [-HALL_HW + 0.9, -32], [HALL_HW - 0.9, -38],
    [-4.2, HALL_Z1 + 1.0], [4.2, HALL_Z1 + 1.0],
  ];
  for (const [cx, cz] of crystalSpots) {
    const sgn = cx < 0 ? -1 : 1;
    P.push(part(new THREE.ConeGeometry(0.24, 1.25, 5), crystalA, { x: cx, y: fy + 0.62, z: cz, rz: -sgn * 0.25 }));
    P.push(part(new THREE.ConeGeometry(0.16, 0.85, 5), crystalB, { x: cx - sgn * 0.24, y: fy + 0.42, z: cz + 0.24, rz: -sgn * 0.45 }));
    circleCols.push([cx, cz, 0.55, fy - 0.2, fy + 1.25]);
  }

  // 7. SEVEN DEAD HUMAN SKELETONS (هياكل عظمية ميتة) SCATTERED DEEP INSIDE THE CAVE!
  addSkeletonParts(P, -2.1, -DEPTH * 0.72, -5.2, 0.55, 2);
  addSkeletonParts(P,  2.0, fy + 0.02, -14.2, -0.7, 0);
  addSkeletonParts(P, -5.0, fy + 0.02, -21.5, 1.45, 1);
  addSkeletonParts(P,  5.0, fy + 0.02, -35.8, -1.6, 1);
  addSkeletonParts(P, -11.4, fy + 0.02, -28.5, 1.55, 0);
  addSkeletonParts(P,  11.2, fy + 0.02, -20.5, -1.4, 2);
  addSkeletonParts(P,  0.2, fy + 0.02, HALL_Z1 + 4.4, 0.25, 0);

  return {
    geo: mergeGeometries(P),
    walls: wallCols,
    circles: circleCols,
  };
}

export class Caves {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.terrain = G.terrain;
    this.grid = G.grid;
    this.caves = [];
    this.dwellers = [];
    this._respawnQ = [];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.04 });
    this._t = 0;
  }

  build(seed) {
    const rng = mulberry32(seed + 7777);
    const sites = (this.terrain && this.terrain.caveSites) ? this.terrain.caveSites : [];

    for (let ci = 0; ci < sites.length; ci++) {
      const cs = sites[ci];
      const cx = cs.x, cz = cs.z, surfY = cs.h;
      const rot = cs.rot, cos = cs.cos, sin = cs.sin;
      const toW = (lx, lz) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];
      const odd = Math.round(rot / (Math.PI / 2)) % 2 !== 0;

      const built = buildDeepCaveMesh(rng);
      const mesh = new THREE.Mesh(built.geo, this.mat);
      mesh.position.set(cx, surfY, cz);
      mesh.rotation.y = rot;
      mesh.castShadow = false; // Underground cavern hull never needs to cast directional sunlight shadows!
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Register 100% solid cave wall, tunnel slope, rib & roof cap colliders (exact minY & top!)
      for (const w of built.walls) {
        const [wx, wz] = toW(w.x, w.z);
        const col = {
          kind: 'box',
          x: wx, z: wz,
          hx: odd ? w.hz : w.hx,
          hz: odd ? w.hx : w.hz,
          solid: true,
          minY: surfY + w.minY,
          top: surfY + w.top,
          ref: { kind: 'cave' },
        };
        if (w.isCeiling) col.isCeiling = true;
        if (w.ceilingOnly) col.ceilingOnly = true;
        this.grid.add(col);
      }
      // Register ALL solid rock corner buttresses, portal boulders, pillars, stalagmites & crystal clusters!
      for (const [bx, bz, br, bMinY, bTop] of built.circles) {
        const [wx, wz] = toW(bx, bz);
        this.grid.add({
          kind: 'circle',
          x: wx, z: wz, r: br,
          solid: true,
          minY: surfY + bMinY,
          top: surfY + bTop,
          ref: { kind: 'cave' },
        });
      }

      const deepY = surfY - DEPTH;
      // Place 2 high-tier RED Cave Treasure Crates deep inside the huge subterranean cavern!
      if (this.G.props && this.G.props._addCrate) {
        const [cr1X, cr1Z] = toW(-2.2, HALL_Z1 + 2.4);
        const [cr2X, cr2Z] = toW( 2.2, HALL_Z1 + 2.4);
        this.G.props._addCrate(cr1X, cr1Z, rot, 'red', deepY);
        this.G.props._addCrate(cr2X, cr2Z, rot, 'red', deepY);
      }

      // Mineral crystal glow position fed into Fixed-Pool LightPool (ZERO extra scene PointLights!)
      const glowPos = toW(0, HALL_Z1 + 5.0);
      const crystalPos = new THREE.Vector3(glowPos[0], deepY + 2.8, glowPos[1]);

      const [mouthX, mouthZ] = toW(0, RAMP_Z0 + 1.5);
      const cave = {
        id: ci, x: cx, y: surfY, deepY, z: cz,
        mouthX, mouthZ, rot, cos, sin, mesh, crystalPos,
      };
      this.caves.push(cave);

      // Spawn 5 Green Long-Eared Cave Dwellers patrolling the deep underground hall & lower tunnel!
      const spots = [
        [0, -16.5],
        [-7.5, -26.0],
        [ 7.5, -27.5],
        [-4.5, -39.5],
        [ 4.8, -40.5],
      ];
      for (const [dlx, dlz] of spots) {
        const [dx, dz] = toW(dlx, dlz);
        this.spawnDweller(dx, deepY, dz, cave);
      }
    }
  }

  spawnDweller(x, y, z, cave) {
    const rig = buildDwellerRig();
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);
    const d = {
      kind: 'dweller',
      name: 'عفريت الكهف',
      cave,
      homeX: x, homeZ: z,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: 110,
      maxHp: 110,
      dmg: 16,
      alive: true,
      deathT: 0,
      alert: false,
      lostT: 0,
      lastSeenX: x,
      lastSeenZ: z,
      steerAng: 0,
      steerT: 0,
      flankSign: Math.random() < 0.5 ? -1 : 1,
      atkCd: 0,
      chatCd: 1.5 + Math.random() * 4.5,
      wanderT: 2 + Math.random() * 3,
      wanderYaw: Math.random() * Math.PI * 2,
      flashT: 0,
      animT: Math.random() * 10,
      torchIntensity: 0,
      rig,
    };
    this.dwellers.push(d);
    return d;
  }

  // Exact solid underground floor & ceiling query for Player, Dwellers, Camera & Projectiles!
  // Returns null if outside or walking on TOP of the mountain/arch above the cave.
  floorInfoAt(x, z, curY) {
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const rx = x - c.x, rz = z - c.z;
      const lx = rx * c.cos - rz * c.sin;
      const lz = rx * c.sin + rz * c.cos;

      // 1. Entrance ramp & descending underground tunnel (z = +13.5 down to -12.0)
      if (Math.abs(lx) <= TUN_HW + 0.35 && lz >= RAMP_Z1 - 0.5 && lz <= RAMP_Z0 + 1.5) {
        const tRamp = clamp((RAMP_Z0 - lz) / (RAMP_Z0 - RAMP_Z1), 0, 1);
        const floorY = c.y - tRamp * DEPTH;
        const ceilY = floorY + 5.35;
        // Player/entity is inside the tunnel ONLY when cleanly below the interior arch/ceiling;
        // behind the front portal (lz < 8.5) must ALSO be below surface elevation (c.y - 0.25) so walking behind/over the cave NEVER drops underground!
        if (curY < floorY + 3.35 && (lz >= 8.5 || curY < c.y - 0.25)) {
          const dark = clamp((RAMP_Z0 - 2.0 - lz) / 11.0, 0, 1);
          return { inCave: true, cave: c, floorY, ceilY, darkness: dark };
        }
      }

      // 2. Massive Deep Underground Great Cavern (26m x 34m, -12m below ground!)
      if (Math.abs(lx) <= HALL_HW + 0.6 && lz >= HALL_Z1 - 0.6 && lz <= RAMP_Z1 + 0.6) {
        if (curY < c.y - 2.0) {
          return {
            inCave: true,
            cave: c,
            floorY: c.deepY,
            ceilY: c.deepY + HALL_H,
            darkness: 1.0,
          };
        }
      }
    }
    return null;
  }

  // Returns 0 (outside / on mountain top) to 1 (deep inside underground cavern)
  darknessAt(x, z, curY = null) {
    if (curY !== null) {
      const info = this.floorInfoAt(x, z, curY);
      return info ? info.darkness : 0;
    }
    // Backwards-compatible fallback when curY omitted
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const rx = x - c.x, rz = z - c.z;
      const lx = rx * c.cos - rz * c.sin;
      const lz = rx * c.sin + rz * c.cos;
      if (Math.abs(lx) <= HALL_HW && lz >= HALL_Z1 && lz <= RAMP_Z0) {
        return clamp((RAMP_Z0 - 2.0 - lz) / 11.0, 0, 1);
      }
    }
    return 0;
  }

  alertNoise(x, z, radius) {
    const py = this.G.player ? this.G.player.pos.y : 0;
    for (const d of this.dwellers) {
      if (!d.alive) continue;
      const dist = Math.hypot(d.pos.x - x, d.pos.z - z);
      if (dist > radius * 0.55 || Math.abs(d.pos.y - py) > 14) continue;
      if (!d.alert) {
        d.alert = true;
        d.lostT = 0;
        d.lastSeenX = x;
        d.lastSeenZ = z;
      }
    }
  }

  raycast(origin, dir, maxDist) {
    let best = null, bestD = maxDist;
    const c = new THREE.Vector3();
    for (const d of this.dwellers) {
      if (!d.alive) continue;
      c.set(d.pos.x, d.pos.y + 1.18, d.pos.z);
      const th = raySphere(origin, dir, c, 0.28);
      if (th < bestD) { bestD = th; best = { dweller: d, dist: th, head: true }; }
      c.set(d.pos.x, d.pos.y + 0.72, d.pos.z);
      const tb = raySphere(origin, dir, c, 0.44);
      if (tb < bestD) { bestD = tb; best = { dweller: d, dist: tb, head: false }; }
    }
    if (best) best.point = origin.clone().addScaledVector(dir, best.dist);
    return best;
  }

  hitSegment(a, b, dmg) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) return null;
    dir.divideScalar(len);
    const hit = this.raycast(a, dir, len);
    if (!hit) return null;
    this.damage(hit.dweller, dmg, hit.head, dir.x * 3, dir.z * 3, hit.point);
    return hit;
  }

  damage(d, dmg, head = false, kx = 0, kz = 0, hitPoint = null) {
    if (!d.alive) return;
    d.hp -= dmg * (head ? 2.1 : 1.0);
    d.flashT = 0.14;
    d.alert = true;
    d.vel.x += kx; d.vel.z += kz;
    const pt = hitPoint || new THREE.Vector3(d.pos.x, d.pos.y + 0.9, d.pos.z);
    if (this.G.particles) this.G.particles.burst(pt.x, pt.y, pt.z, 0x35b832, head ? 14 : 8, 4.5, 11, 1.0, 0.55);
    const dist = Math.hypot(d.pos.x - this.G.player.pos.x, d.pos.z - this.G.player.pos.z);
    const vol = clamp((1 - dist / 42) * 0.75, 0.1, 0.75);
    if (d.hp <= 0) {
      d.alive = false;
      d.deathT = 0;
      d.torchIntensity = 0;
      d.rig.torchLight.intensity = 0;
      if (this.G.zombies) this.G.zombies.kills++;
      if (this.G.ach) {
        this.G.ach.inc('caveKills', 1);
        this.G.ach.inc('kills', 1);
        if (head) this.G.ach.inc('headshots', 1);
      }
      if (this.G.rankings) this.G.rankings.recordKill(1);
      if (this.G.audio) this.G.audio.goblinDeath(vol, d.pos.x, d.pos.y + 1.1, d.pos.z);
      if (this.G.ui) this.G.ui.onKill('عفريت الكهف 👺', head);
      if (this.G.props) {
        this.G.props.dropBag(d.pos.x, d.pos.z, {
          scrap: 4 + Math.floor(Math.random() * 4),
          stone: 3,
          medkit: Math.random() < 0.35 ? 1 : 0,
          ammo_556: 12,
        }, '👺 غنائم عفريت الكهف', 'bag', d.pos.y);
      }
    } else if (this.G.audio) {
      this.G.audio.goblinHurt(vol, d.pos.x, d.pos.y + 1.1, d.pos.z);
    }
  }

  update(dt) {
    this._t += dt;
    const G = this.G;
    const p = G.player;
    if (!p) return;

    // Distance-cull massive underground cave meshes far from the player!
    const caveCullD = (G.viewDist || 265) + 85;
    const caveCullD2 = caveCullD * caveCullD;
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const dx = c.x - p.pos.x, dz = c.z - p.pos.z;
      c.mesh.visible = (dx * dx + dz * dz) < caveCullD2;
    }

    for (let q = this._respawnQ.length - 1; q >= 0; q--) {
      const e = this._respawnQ[q];
      e.t += dt;
      if (e.t < 300) continue;
      if (Math.hypot(e.x - p.pos.x, e.z - p.pos.z) < 70 && Math.abs(e.y - p.pos.y) < 30) continue;
      this._respawnQ.splice(q, 1);
      this.spawnDweller(e.x, e.y, e.z, e.cave);
    }

    for (let i = this.dwellers.length - 1; i >= 0; i--) {
      const d = this.dwellers[i];
      if (!d.alive) {
        d.deathT += dt;
        const f = Math.min(1, d.deathT / 0.45);
        d.rig.body.rotation.x = -f * (Math.PI / 2);
        d.rig.body.position.y = f * 0.2;
        if (d.deathT > 10) {
          this.scene.remove(d.rig.root);
          this.dwellers.splice(i, 1);
          this._respawnQ.push({ x: d.homeX, y: d.pos.y, z: d.homeZ, cave: d.cave, t: 0 });
        }
        continue;
      }

      const dx = p.pos.x - d.pos.x, dz = p.pos.z - d.pos.z, dy = Math.abs(p.pos.y - d.pos.y);
      const dist2 = dx * dx + dz * dz;

      // Sleep & hide distant underground cave dwellers (saves 100% AI, LOS, physics & draw calls when far!)
      if (dist2 > 75 * 75 || dy > 22) {
        d.rig.root.visible = false;
        d.torchIntensity = 0;
        d.rig.torchLight.intensity = 0;
        continue;
      }
      d.rig.root.visible = true;
      const dist = Math.sqrt(dist2);

      // Feed blazing torch glow into Fixed-Pool LightPool when player is near cavern!
      const activeLight = dist < 46 && dy < 15;
      const tInt = activeLight ? (8.8 + Math.sin(this._t * 16 + i * 2) * 1.6) : 0;
      d.torchIntensity = tInt;
      d.rig.torchLight.intensity = tInt;
      d.rig.flame.scale.setScalar(0.9 + Math.sin(this._t * 19 + i) * 0.16);

      if (d.flashT > 0) {
        d.flashT -= dt;
        const m = d.flashT > 0 ? CMAT.flash : CMAT.skin;
        if (d.rig.skull.material !== m) { d.rig.skull.material = m; d.rig.torso.material = m; }
      }
      if (d.atkCd > 0) d.atkCd -= dt;

      // Eerie alien/goblin cave dialect echoing underground when player descends!
      d.chatCd -= dt;
      if (d.chatCd <= 0 && dist < 42 && dy < 12) {
        d.chatCd = d.alert ? (2.2 + Math.random() * 2.8) : (4.2 + Math.random() * 5.5);
        if (G.audio) G.audio.goblinChatter(0.85, d.alert, d.pos.x, d.pos.y + 1.1, d.pos.z);
      }

      // Smart Cave Dweller (العثاريد) detection: sight + sound + pack-alerting + 10s last-seen pursuit memory!
      const canSee = dist < 32 && dy < 8.5 && hasLineOfSight(this.grid, d.pos.x, d.pos.z, p.pos.x, p.pos.z, d.pos.y + 1.1, p.pos.y + (p.eyeH || 1.4));
      const canHear = dist < 11 && dy < 6.0 && (p.vel && Math.hypot(p.vel.x, p.vel.z) > 2.2);
      if (canSee || canHear) {
        const wasAlert = d.alert;
        d.alert = true;
        d.lostT = 0;
        d.lastSeenX = p.pos.x;
        d.lastSeenZ = p.pos.z;
        d.searchT = 0; // fresh sighting cancels any in-progress search pattern
        // Pack Alert: warn nearby cave dwellers in the same cave so they coordinate an ambush!
        if (!wasAlert) {
          for (let k = 0; k < this.dwellers.length; k++) {
            const ally = this.dwellers[k];
            if (!ally.alive || ally === d || ally.cave !== d.cave) continue;
            if (Math.hypot(ally.pos.x - d.pos.x, ally.pos.z - d.pos.z) < 22) {
              ally.alert = true;
              ally.lostT = 0;
              ally.lastSeenX = p.pos.x;
              ally.lastSeenZ = p.pos.z;
              ally.searchT = 0;
            }
          }
        }
      } else if (d.alert) {
        d.lostT += dt;
        // Give up and head home once the chase has dragged the dweller far from its own cave,
        // instead of pursuing across the whole map forever now that cave-exit actually works.
        const farFromHome = Math.hypot(d.pos.x - d.homeX, d.pos.z - d.homeZ) > 55;
        if (d.lostT > 10.5 || dist > 42 || dy > 13.0 || farFromHome) {
          d.alert = false;
          d.lostT = 0;
        }
      }

      if (d.steerT > 0) d.steerT -= dt;

      let spd = 0, targetYaw = d.yaw;
      if (d.alert) {
        const tx = canSee ? p.pos.x : d.lastSeenX;
        const tz = canSee ? p.pos.z : d.lastSeenZ;
        const tdx = tx - d.pos.x, tdz = tz - d.pos.z;
        const tdist = Math.hypot(tdx, tdz);
        if (tdist > 1.75) {
          let baseYaw = Math.atan2(tdx, tdz);
          // Tactical flanking offset when closing in at mid-range (5m..14m) so pack surrounds player!
          if (canSee && tdist > 4.2 && tdist < 14.0 && d.steerT <= 0) {
            baseYaw += d.flankSign * 0.24;
          }
          targetYaw = baseYaw + (d.steerT > 0 ? d.steerAng : 0);
          spd = canSee ? 5.35 : 4.5;
        } else if (!canSee) {
          // Reached last-seen spot without seeing player -> actually search a few nearby points
          // (not just spin in place) before giving up via the existing lostT timeout.
          d.searchT -= dt;
          if (!(d.searchT > 0)) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 2.5 + Math.random() * 1.8;
            d.searchX = d.lastSeenX + Math.sin(ang) * rad;
            d.searchZ = d.lastSeenZ + Math.cos(ang) * rad;
            d.searchT = 1.4 + Math.random() * 0.9;
          }
          const sdx = d.searchX - d.pos.x, sdz = d.searchZ - d.pos.z;
          if (Math.hypot(sdx, sdz) > 0.6) targetYaw = Math.atan2(sdx, sdz);
          spd = 2.6;
        }
      } else {
        d.wanderT -= dt;
        if (d.wanderT <= 0) {
          d.wanderT = 2 + Math.random() * 3.5;
          const hdx = d.homeX - d.pos.x, hdz = d.homeZ - d.pos.z;
          d.wanderYaw = Math.hypot(hdx, hdz) > 6.5 ? Math.atan2(hdx, hdz) : Math.random() * Math.PI * 2;
        }
        targetYaw = d.wanderYaw;
        spd = 1.75;
      }

      d.yaw = angleLerp(d.yaw, targetYaw, Math.min(1, dt * 9));
      d.vel.x *= Math.max(0, 1 - dt * 6);
      d.vel.z *= Math.max(0, 1 - dt * 6);
      const prevX = d.pos.x, prevZ = d.pos.z;
      d.pos.x = clamp(d.pos.x + (Math.sin(d.yaw) * spd + d.vel.x) * dt, -LIMIT, LIMIT);
      d.pos.z = clamp(d.pos.z + (Math.cos(d.yaw) * spd + d.vel.z) * dt, -LIMIT, LIMIT);
      const hitCaveCol = resolveCollisions(this.grid, d.pos, 0.44, null, null, d.pos.y);

      // Smart Obstacle-Avoidance Steering around pillars & tunnel walls (never stuck on pillars!)
      const blockedNow = hitCaveCol || Math.hypot(d.pos.x - prevX, d.pos.z - prevZ) < spd * dt * 0.35;
      if (d.alert && spd > 1.0 && blockedNow) {
        d.stuckT = (d.stuckT || 0) + dt;
        if (d.steerT <= 0.05) {
          const baseYaw = Math.atan2((canSee ? p.pos.x : d.lastSeenX) - d.pos.x, (canSee ? p.pos.z : d.lastSeenZ) - d.pos.z);
          // Widen the probe fan (and eventually try straight back) once stuck for a while, so it
          // doesn't loop forever between the same two failing offsets against complex geometry.
          const probes = d.stuckT > 1.6
            ? [0.65, -0.65, 1.25, -1.25, 1.9, -1.9, 2.5, -2.5, Math.PI]
            : [0.65, -0.65, 1.25, -1.25, 1.9, -1.9];
          let chosen = d.flankSign * 0.9;
          for (let pi = 0; pi < probes.length; pi++) {
            const ang = baseYaw + probes[pi];
            const px = d.pos.x + Math.sin(ang) * 1.45;
            const pz = d.pos.z + Math.cos(ang) * 1.45;
            if (hasLineOfSight(this.grid, d.pos.x, d.pos.z, px, pz, d.pos.y + 0.9, d.pos.y + 0.9)) {
              chosen = probes[pi];
              break;
            }
          }
          d.steerAng = chosen;
          d.steerT = 0.55;
        }
      } else if (!blockedNow) {
        d.stuckT = 0;
      }

      // Keep dweller solidly planted on exact underground cave floor!
      // Outside the cave's own floor region (e.g. just past the mouth, chasing the player into the
      // open world), snap to real outdoor terrain — NOT the deep-cavern floor, which used to yank the
      // dweller ~12m straight down the instant it crossed the threshold, reading as it "disappearing".
      const cInfo = this.floorInfoAt(d.pos.x, d.pos.z, d.pos.y);
      d.pos.y = cInfo ? cInfo.floorY : this.terrain.getHeight(d.pos.x, d.pos.z);

      // Spear thrust attack (strict wall-tight LOS!)
      if (dist < 2.25 && dy < 2.0 && d.atkCd <= 0 && p.hp > 0 && hasLineOfSight(this.grid, d.pos.x, d.pos.z, p.pos.x, p.pos.z, d.pos.y + 1.0, p.pos.y + 1.0)) {
        d.atkCd = 1.05;
        if (G.audio) G.audio.goblinAttack(0.85, d.pos.x, d.pos.y + 1.1, d.pos.z);
        if (p.vehicle) {
          p.vehicle.hp = Math.max(0, p.vehicle.hp - d.dmg * 0.6);
          G.audio.carHit();
        } else {
          p.damage(d.dmg, 'رمح عفريت الكهف');
        }
      }

      d.animT += dt * (spd * 2.2 + 1.8);
      const sw = Math.sin(d.animT);
      d.rig.legL.rotation.x = sw * 0.65;
      d.rig.legR.rotation.x = -sw * 0.65;
      d.rig.armL.rotation.x = -1.25 + Math.sin(this._t * 3 + i) * 0.08;
      const thrust = d.atkCd > 0.65 ? Math.sin(((d.atkCd - 0.65) / 0.4) * Math.PI) * 0.85 : 0;
      d.rig.armR.rotation.x = -0.85 - thrust + sw * 0.15;
      d.rig.spear.position.z = 0.16 + thrust * 0.45;
      d.rig.root.position.copy(d.pos);
      d.rig.root.rotation.y = d.yaw;
    }
  }
}
