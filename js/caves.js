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
  const rockDark = 0x26292e, rockMid = 0x353940, rockFloor = 0x2d3036, rockCap = 0x45474a;
  const crystalA = 0x2fd4ff, crystalB = 0x70f0ff;
  const P = [];

  // 1. ENTRANCE STONE THRESHOLD APRON (seals front edge of terrain cutout seamlessly!)
  P.push(box(20.0, 3.0, 7.5, rockFloor, { x: 0, y: -1.5, z: 15.2, vary: 0.14 }));

  // 2. MASSIVE SOLID ROCK CLIFF SIDE WALLS & PORTAL ARCH (extends ±10m wide & overlaps terrain cutout by >4.5m!)
  // Left & Right thick solid rock cliff walls flanking the entire entrance + descending tunnel (z = -12..+14)
  P.push(box(6.4, DEPTH + 8.5, 27.5, rockDark, { x: -TUN_HW - 3.2, y: (6.5 - DEPTH) / 2, z: 0.5, vary: 0.16 }));
  P.push(box(6.4, DEPTH + 8.5, 27.5, rockDark, { x:  TUN_HW + 3.2, y: (6.5 - DEPTH) / 2, z: 0.5, vary: 0.16 }));

  // Dramatic jagged exterior cliff boulders crowning the cave entrance portal (above tunnel opening!)
  P.push(part(new THREE.DodecahedronGeometry(3.4, 1), rockMid, { x: -TUN_HW - 2.0, y: 2.2, z: 12.6, sy: 1.2, jit: 0.45, seed: 71, vary: 0.15 }));
  P.push(part(new THREE.DodecahedronGeometry(3.4, 1), rockMid, { x:  TUN_HW + 2.0, y: 2.2, z: 12.6, sy: 1.2, jit: 0.45, seed: 72, vary: 0.15 }));
  P.push(part(new THREE.DodecahedronGeometry(3.6, 1), rockCap, { x: 0, y: 5.5, z: 10.6, sx: 2.8, sy: 0.72, jit: 0.45, seed: 73, vary: 0.16 }));

  // 3. DESCENDING UNDERGROUND STONE TUNNEL (12 solid wide stone ramp segments from z=+12 down to z=-12, y=0 -> -12m!)
  const segs = 12;
  const segLen = (RAMP_Z0 - RAMP_Z1) / segs; // 2.0m each
  const slopeAng = Math.atan2(DEPTH, RAMP_Z0 - RAMP_Z1); // ~26.5° comfortable descent
  for (let i = 0; i < segs; i++) {
    const zMid = RAMP_Z0 - (i + 0.5) * segLen;
    const t = (RAMP_Z0 - zMid) / (RAMP_Z0 - RAMP_Z1);
    const yMid = -t * DEPTH;
    // Thick solid sloped rock floor slab (2.4m thick beneath feet -> 100% solid, zero gaps!)
    P.push(box(TUN_HW * 2 + 1.0, 2.4, segLen + 0.65, rockFloor, {
      x: 0, y: yMid - 1.2, z: zMid, rx: slopeAng, vary: 0.14,
    }));
    // Sloped solid arched tunnel ceiling overhead (+5.6m above ramp floor, overlapping terrain smoothly!)
    if (i >= 1) {
      P.push(box(TUN_HW * 2 + 6.0, 2.6, segLen + 0.85, rockDark, {
        x: 0, y: yMid + 6.7, z: zMid, rx: slopeAng, vary: 0.16,
      }));
    }
    // Natural rocky wall rib reliefs hugging the solid tunnel walls (flush inside wall plane!)
    if (i % 2 === 0) {
      P.push(box(0.55, 5.4, 0.9, rockMid, { x: -TUN_HW + 0.15, y: yMid + 2.6, z: zMid, vary: 0.18 }));
      P.push(box(0.55, 5.4, 0.9, rockMid, { x:  TUN_HW - 0.15, y: yMid + 2.6, z: zMid, vary: 0.18 }));
    }
  }
  // Extra heavy ceiling cap plugging the upper tunnel mouth between z = +10.5 and z = +6
  P.push(box(TUN_HW * 2 + 8.0, 2.4, 5.5, rockCap, { x: 0, y: 5.2, z: 7.5, vary: 0.16 }));

  // 4. MASSIVE UNDERGROUND GREAT CAVERN (26m wide × 34m long × 9.2m tall at y = -12m!)
  const hallCenterZ = (RAMP_Z1 + HALL_Z1) * 0.5; // -29.0
  const hallLen = RAMP_Z1 - HALL_Z1;             // 34.0
  const fy = -DEPTH;                             // -12.0

  // Thick solid cavern rock floor slab (3.0m thick!)
  P.push(box(HALL_HW * 2 + 3.0, 3.0, hallLen + 3.0, rockFloor, { x: 0, y: fy - 1.5, z: hallCenterZ, vary: 0.15 }));
  // Massive solid vaulted cavern rock ceiling (2.6m thick!)
  P.push(box(HALL_HW * 2 + 4.0, 2.6, hallLen + 4.0, rockDark, { x: 0, y: fy + HALL_H + 1.3, z: hallCenterZ, vary: 0.16 }));

  // Solid perimeter cavern rock walls (100% matching exact colliders!)
  // Left & Right cavern walls
  P.push(box(2.4, HALL_H + 1.4, hallLen + 2.4, rockDark, { x: -HALL_HW - 1.0, y: fy + HALL_H / 2, z: hallCenterZ, vary: 0.18 }));
  P.push(box(2.4, HALL_H + 1.4, hallLen + 2.4, rockDark, { x:  HALL_HW + 1.0, y: fy + HALL_H / 2, z: hallCenterZ, vary: 0.18 }));
  // Deep Back cavern wall
  P.push(box(HALL_HW * 2 + 4.0, HALL_H + 1.4, 2.6, rockDark, { x: 0, y: fy + HALL_H / 2, z: HALL_Z1 - 1.1, vary: 0.18 }));
  // Front cavern shoulder walls flanking the tunnel opening (x = -13..-3.6 and +3.6..+13 at z = -12)
  P.push(box(HALL_HW - TUN_HW + 1.0, HALL_H + 1.4, 2.2, rockDark, { x: -(HALL_HW + TUN_HW) / 2 - 0.3, y: fy + HALL_H / 2, z: RAMP_Z1, vary: 0.18 }));
  P.push(box(HALL_HW - TUN_HW + 1.0, HALL_H + 1.4, 2.2, rockDark, { x:  (HALL_HW + TUN_HW) / 2 + 0.3, y: fy + HALL_H / 2, z: RAMP_Z1, vary: 0.18 }));
  // Header arch beam spanning above the tunnel exit into the great cavern (between y = -6.6 and ceiling y = -2.8)
  P.push(box(TUN_HW * 2 + 1.2, 4.2, 2.4, rockMid, { x: 0, y: fy + HALL_H - 1.8, z: RAMP_Z1, vary: 0.16 }));

  // 5. FOUR MASSIVE SOLID SUBTERRANEAN ROCK PILLARS (each has exact solid circle collider!)
  const pillarCoords = [[-6.5, -22], [6.5, -22], [-6.5, -36], [6.5, -36]];
  for (let pi = 0; pi < pillarCoords.length; pi++) {
    const [px, pz] = pillarCoords[pi];
    P.push(cyl(1.35, 1.55, HALL_H + 0.4, 8, rockMid, { x: px, y: fy + HALL_H / 2, z: pz, jit: 0.22, seed: 100 + pi, vary: 0.16 }));
    P.push(cyl(1.9, 1.4, 1.2, 8, rockDark, { x: px, y: fy + HALL_H - 0.5, z: pz, vary: 0.15 }));
    P.push(cyl(1.45, 1.85, 0.9, 8, rockDark, { x: px, y: fy + 0.45, z: pz, vary: 0.15 }));
  }

  // 6. CEILING STALACTITES & GLOWING UNDERGROUND MINERAL CRYSTALS
  for (let i = 0; i < 26; i++) {
    const sx = (rng() - 0.5) * (HALL_HW * 2 - 4.0);
    const sz = HALL_Z1 + 3.0 + rng() * (hallLen - 6.0);
    const sh = 1.2 + rng() * 1.9;
    P.push(part(new THREE.ConeGeometry(0.28 + rng() * 0.22, sh, 5), 0x3b3e46, {
      x: sx, y: fy + HALL_H - sh * 0.45, z: sz, rx: Math.PI, vary: 0.16,
    }));
  }
  const crystalSpots = [
    [-HALL_HW + 0.8, -18], [HALL_HW - 0.8, -24],
    [-HALL_HW + 0.8, -32], [HALL_HW - 0.8, -38],
    [-4.2, HALL_Z1 + 1.0], [4.2, HALL_Z1 + 1.0],
  ];
  for (const [cx, cz] of crystalSpots) {
    const sgn = cx < 0 ? -1 : 1;
    P.push(part(new THREE.ConeGeometry(0.20, 1.15, 5), crystalA, { x: cx, y: fy + 0.58, z: cz, rz: -sgn * 0.28 }));
    P.push(part(new THREE.ConeGeometry(0.14, 0.78, 5), crystalB, { x: cx - sgn * 0.22, y: fy + 0.39, z: cz + 0.24, rz: -sgn * 0.48 }));
  }

  // 7. SEVEN DEAD HUMAN SKELETONS (هياكل عظمية ميتة) SCATTERED DEEP INSIDE THE CAVE!
  // Warning bone pile + fallen explorer inside tunnel & 5 haunting skeletons inside the massive hall!
  addSkeletonParts(P, -2.1, -DEPTH * 0.72, -5.2, 0.55, 2);           // 1. Warning skull & bones pile down the dark tunnel
  addSkeletonParts(P,  2.0, fy + 0.02, -14.2, -0.7, 0);              // 2. Fallen explorer just inside the great hall
  addSkeletonParts(P, -5.0, fy + 0.02, -21.5, 1.45, 1);              // 3. Seated skeleton slumped against left front pillar!
  addSkeletonParts(P,  5.0, fy + 0.02, -35.8, -1.6, 1);              // 4. Seated skeleton slumped against right rear pillar!
  addSkeletonParts(P, -11.4, fy + 0.02, -28.5, 1.55, 0);             // 5. Fallen skeleton along deep left stone wall
  addSkeletonParts(P,  11.2, fy + 0.02, -20.5, -1.4, 2);             // 6. Skull & crossed bones pile near right wall
  addSkeletonParts(P,  0.2, fy + 0.02, HALL_Z1 + 4.4, 0.25, 0);      // 7. Fallen adventurer right in front of the Red Treasure Shrine!

  return {
    geo: mergeGeometries(P),
    pillars: pillarCoords,
    walls: [
      // Portal & Tunnel solid rock side walls (full height from deep floor up to cliff crown!)
      { x: -TUN_HW - 3.2, z: 0.5, hx: 3.2, hz: 13.8, minY: fy - 2, top: 6.5 },
      { x:  TUN_HW + 3.2, z: 0.5, hx: 3.2, hz: 13.8, minY: fy - 2, top: 6.5 },
      // Underground Great Cavern perimeter walls (below mountain surface so surface walking stays unobstructed!)
      { x: -HALL_HW - 1.0, z: hallCenterZ, hx: 1.2, hz: hallLen / 2 + 1.2, minY: fy - 2, top: fy + HALL_H + 0.6 },
      { x:  HALL_HW + 1.0, z: hallCenterZ, hx: 1.2, hz: hallLen / 2 + 1.2, minY: fy - 2, top: fy + HALL_H + 0.6 },
      { x: 0, z: HALL_Z1 - 1.1, hx: HALL_HW + 2.0, hz: 1.3, minY: fy - 2, top: fy + HALL_H + 0.6 },
      { x: -(HALL_HW + TUN_HW) / 2 - 0.3, z: RAMP_Z1, hx: (HALL_HW - TUN_HW) / 2 + 0.5, hz: 1.15, minY: fy - 2, top: fy + HALL_H + 0.6 },
      { x:  (HALL_HW + TUN_HW) / 2 + 0.3, z: RAMP_Z1, hx: (HALL_HW - TUN_HW) / 2 + 0.5, hz: 1.15, minY: fy - 2, top: fy + HALL_H + 0.6 },
    ],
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

      // Register 100% solid cave wall colliders (exact minY & top!)
      for (const w of built.walls) {
        const [wx, wz] = toW(w.x, w.z);
        this.grid.add({
          kind: 'box',
          x: wx, z: wz,
          hx: odd ? w.hz : w.hx,
          hz: odd ? w.hx : w.hz,
          minY: surfY + w.minY,
          top: surfY + w.top,
          ref: { kind: 'cave' },
        });
      }
      // Register 4 solid underground rock pillar colliders!
      for (const [px, pz] of built.pillars) {
        const [wx, wz] = toW(px, pz);
        this.grid.add({
          kind: 'circle',
          x: wx, z: wz, r: 1.55,
          minY: surfY - DEPTH - 2,
          top: surfY - DEPTH + HALL_H + 0.6,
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
  // Returns null if outside or walking on TOP of the mountain above the cave.
  floorInfoAt(x, z, curY) {
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const rx = x - c.x, rz = z - c.z;
      const lx = rx * c.cos - rz * c.sin;
      const lz = rx * c.sin + rz * c.cos;

      // 1. Entrance ramp & descending underground tunnel (z = +12.5 down to -12.0)
      if (Math.abs(lx) <= TUN_HW + 0.6 && lz >= RAMP_Z1 - 0.5 && lz <= RAMP_Z0 + 0.8) {
        const tRamp = clamp((RAMP_Z0 - lz) / (RAMP_Z0 - RAMP_Z1), 0, 1);
        const floorY = c.y - tRamp * DEPTH;
        const ceilY = floorY + 5.4;
        // Inside the open mouth cutout (lz >= 0.5), ALWAYS use ramp floor; deeper under mountain, only if below roof!
        if (lz >= 0.5 || curY < c.y - 0.6) {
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
      if (this.G.audio) this.G.audio.goblinDeath(vol);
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
      this.G.audio.goblinHurt(vol);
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
      if (d.chatCd <= 0 && dist < 38 && dy < 10) {
        d.chatCd = d.alert ? (2.2 + Math.random() * 2.8) : (4.2 + Math.random() * 5.5);
        if (G.audio) G.audio.goblinChatter(clamp((1 - dist / 38) * 0.72, 0.1, 0.72), d.alert);
      }

      // Detect player inside the underground cavern/tunnel (must share cave elevation & strict wall LOS!)
      const canSee = dist < 28 && dy < 5.0 && hasLineOfSight(this.grid, d.pos.x, d.pos.z, p.pos.x, p.pos.z, d.pos.y + 1.1, p.pos.y + (p.eyeH || 1.4));
      if (canSee) d.alert = true;
      else if (dist > 34 || dy > 9.0) d.alert = false;

      let spd = 0, targetYaw = d.yaw;
      if (d.alert && dist > 1.85) {
        targetYaw = Math.atan2(dx, dz);
        spd = 5.0;
      } else if (!d.alert) {
        d.wanderT -= dt;
        if (d.wanderT <= 0) {
          d.wanderT = 2 + Math.random() * 3.5;
          const hdx = d.homeX - d.pos.x, hdz = d.homeZ - d.pos.z;
          d.wanderYaw = Math.hypot(hdx, hdz) > 6.5 ? Math.atan2(hdx, hdz) : Math.random() * Math.PI * 2;
        }
        targetYaw = d.wanderYaw;
        spd = 1.7;
      }

      d.yaw = angleLerp(d.yaw, targetYaw, Math.min(1, dt * 8));
      d.vel.x *= Math.max(0, 1 - dt * 6);
      d.vel.z *= Math.max(0, 1 - dt * 6);
      d.pos.x = clamp(d.pos.x + (Math.sin(d.yaw) * spd + d.vel.x) * dt, -LIMIT, LIMIT);
      d.pos.z = clamp(d.pos.z + (Math.cos(d.yaw) * spd + d.vel.z) * dt, -LIMIT, LIMIT);
      resolveCollisions(this.grid, d.pos, 0.44, null, null, d.pos.y);

      // Keep dweller solidly planted on exact underground cave floor!
      const cInfo = this.floorInfoAt(d.pos.x, d.pos.z, d.pos.y);
      d.pos.y = cInfo ? cInfo.floorY : (d.cave ? d.cave.deepY : this.terrain.getHeight(d.pos.x, d.pos.z));

      // Spear thrust attack (strict wall-tight LOS!)
      if (dist < 2.25 && dy < 2.0 && d.atkCd <= 0 && p.hp > 0 && hasLineOfSight(this.grid, d.pos.x, d.pos.z, p.pos.x, p.pos.z, d.pos.y + 1.0, p.pos.y + 1.0)) {
        d.atkCd = 1.05;
        if (G.audio) G.audio.goblinAttack(0.72);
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
