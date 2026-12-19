import * as THREE from 'three';
import { ITEMS } from './items.js';
import { WATER } from './terrain.js';
import { part, mergeGeometries, rayCollider2D, raycastSolid3D, clamp } from './utils.js';
import { preloadWeaponGLB, cloneAlignedWeaponGLB } from './glb.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

// Build a cylinder or tapered limb segment welded 100% seamlessly between exact 3D points A and B!
function limbSeg(ax, ay, az, bx, by, bz, rA, rB, color, segs = 8) {
  const va = new THREE.Vector3(ax, ay, az);
  const vb = new THREE.Vector3(bx, by, bz);
  const dir = vb.clone().sub(va);
  const len = Math.max(0.005, dir.length());
  const g = new THREE.CylinderGeometry(rB, rA, len, segs);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = va.add(vb).multiplyScalar(0.5);
  const mat4 = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(mat4);
  return part(g, color);
}

export function buildWeaponMesh(id, withHands = false, outfit = null) {
  const skin = (outfit && outfit.skin !== undefined) ? outfit.skin : 0xd2a37e;
  const sleeve = (outfit && outfit.jacket !== undefined) ? outfit.jacket : 0x3b4f3a;
  const cuff = (outfit && outfit.vest !== undefined) ? outfit.vest : 0x2a372a;
  const glove = (outfit && outfit.jacket !== undefined)
    ? new THREE.Color(outfit.jacket).lerp(new THREE.Color(outfit.vest !== undefined ? outfit.vest : 0x202328), 0.38).getHex()
    : 0x202328;
  const knuckle = (outfit && outfit.jacket !== undefined)
    ? new THREE.Color(outfit.jacket).lerp(new THREE.Color(0xcbd5e1), 0.28).getHex()
    : 0x4c545e;
  const wood = 0x6f4a2b, steel = 0x8f969c, dark = 0x222528, grip = 0x2d241e;
  const P = [];

  // Anatomically correct, 100% WRIST-WELDED 1st-person tactical hands & forearms!
  // side = +1 => RIGHT hand/arm (thumb strictly on INNER -X side, connected to right shoulder)
  // side = -1 => LEFT  hand/arm (thumb strictly on INNER +X side, connected to left shoulder)
  // Remember Weapons.rig sits at (0.28, -0.26, -0.45), so camera center X = -0.28 in rig-local space.
  const SH_R = [0.22, -0.34, 0.56];
  const SH_L = [-0.66, -0.34, 0.52];

  const addArm = (gx, gy, gz, side, style = 'trigger', shOverride = null) => {
    const inX = -side;  // inward toward chest/gun (-1 for Right hand, +1 for Left hand)
    const outX = side;  // outward back-of-hand (+1 for Right hand, -1 for Left hand)
    const sh = shOverride || (side > 0 ? SH_R : SH_L);
    let wx = gx + outX * 0.014, wy = gy - 0.016, wz = gz + 0.052;

    if (style === 'fist') {
      // Properly oriented combat guard fist: palm inward (inX), thumb on INNER top (inX), knuckles forward (-Z)!
      P.push(box(0.056, 0.068, 0.072, glove, { x: gx, y: gy, z: gz })); // palm & back
      P.push(box(0.060, 0.022, 0.024, knuckle, { x: gx + outX * 0.004, y: gy + 0.022, z: gz - 0.028 })); // knuckle armor
      // 4 curled fingers wrapping across front (-Z) inward (inX)
      for (let i = 0; i < 4; i++) {
        const fy = gy + 0.022 - i * 0.0155;
        P.push(box(0.022, 0.013, 0.028, glove, { x: gx + inX * 0.018, y: fy, z: gz - 0.032 }));
        P.push(box(0.020, 0.012, 0.016, skin,  { x: gx + inX * 0.026, y: fy, z: gz - 0.018 }));
      }
      // Thumb tucked naturally on INNER-TOP (inX) — NEVER reversed!
      P.push(box(0.024, 0.020, 0.036, glove, { x: gx + inX * 0.028, y: gy + 0.026, z: gz - 0.002 }));
      P.push(box(0.020, 0.018, 0.024, skin,  { x: gx + inX * 0.024, y: gy + 0.030, z: gz - 0.024 }));
      wx = gx + outX * 0.010; wy = gy - 0.018; wz = gz + 0.048;
    } else if (style === 'forend') {
      // Left support hand cradling the FRONT HANDGUARD / FOREND (مقدمة السلاح) from underneath & left!
      P.push(box(0.062, 0.036, 0.072, glove, { x: gx + outX * 0.008, y: gy - 0.024, z: gz })); // palm cradle under handguard
      P.push(box(0.022, 0.044, 0.068, glove, { x: gx + outX * 0.026, y: gy - 0.002, z: gz })); // outer side wall
      P.push(box(0.024, 0.020, 0.052, knuckle, { x: gx + outX * 0.030, y: gy + 0.006, z: gz - 0.004 }));
      // 4 fingers curling UP the opposite (+X) side of the handguard!
      for (let i = 0; i < 4; i++) {
        const fz = gz - 0.024 + i * 0.016;
        P.push(box(0.022, 0.032, 0.013, glove, { x: gx + inX * 0.032, y: gy - 0.002, z: fz }));
        P.push(box(0.018, 0.018, 0.012, skin,  { x: gx + inX * 0.030, y: gy + 0.018, z: fz }));
      }
      // Left thumb resting along the upper-left side of the handguard pointing forward (-Z)!
      P.push(box(0.020, 0.020, 0.040, glove, { x: gx + outX * 0.028, y: gy + 0.022, z: gz - 0.012 }));
      P.push(box(0.018, 0.016, 0.024, skin,  { x: gx + outX * 0.022, y: gy + 0.024, z: gz - 0.036 }));
      wx = gx + outX * 0.032; wy = gy - 0.030; wz = gz + 0.044;
    } else if (style === 'pistol_support') {
      // Left hand wrapping tightly OVER & AROUND right hand on the pistol firing grip (اثنان يدان على مقبض الرمي)!
      P.push(box(0.024, 0.064, 0.068, glove, { x: gx + outX * 0.022, y: gy, z: gz + 0.004 })); // left palm on left side of grip
      P.push(box(0.026, 0.020, 0.046, knuckle, { x: gx + outX * 0.026, y: gy + 0.018, z: gz - 0.008 }));
      // 4 left fingers wrapping directly across the front of the grip over right fingers
      for (let i = 0; i < 4; i++) {
        const fy = gy + 0.020 - i * 0.015;
        P.push(box(0.036, 0.013, 0.020, glove, { x: gx + inX * 0.004, y: fy, z: gz - 0.032 }));
        P.push(box(0.020, 0.012, 0.016, skin,  { x: gx + inX * 0.026, y: fy, z: gz - 0.026 }));
      }
      // Left thumb pointing forward along the left side of the pistol frame
      P.push(box(0.018, 0.018, 0.044, glove, { x: gx + outX * 0.024, y: gy + 0.030, z: gz - 0.022 }));
      P.push(box(0.016, 0.015, 0.026, skin,  { x: gx + outX * 0.020, y: gy + 0.032, z: gz - 0.048 }));
      wx = gx + outX * 0.026; wy = gy - 0.020; wz = gz + 0.048;
    } else {
      // 'trigger' / 'handle': Right (or left) hand gripping pistol grip / vertical tool handle tightly!
      P.push(box(0.024, 0.066, 0.064, glove, { x: gx + outX * 0.022, y: gy, z: gz + 0.006 })); // back of hand on outer side
      P.push(box(0.028, 0.018, 0.044, knuckle, { x: gx + outX * 0.026, y: gy + 0.018, z: gz - 0.006 }));
      // Index finger reaching forward to trigger guard (for trigger style) + 3 fingers wrapped around grip
      for (let i = 0; i < 4; i++) {
        const fy = gy + 0.022 - i * 0.0155;
        const trigFwd = (style === 'trigger' && i === 0) ? -0.016 : 0;
        P.push(box(0.028, 0.013, 0.026, glove, { x: gx + outX * 0.006, y: fy, z: gz - 0.024 + trigFwd }));
        P.push(box(0.024, 0.012, 0.018, skin,  { x: gx + inX * 0.016, y: fy, z: gz - 0.026 + trigFwd }));
      }
      // Thumb wrapping around INNER side (inX) of the grip — 100% anatomically correct!
      P.push(box(0.022, 0.020, 0.036, glove, { x: gx + inX * 0.022, y: gy + 0.026, z: gz + 0.002 }));
      P.push(box(0.018, 0.018, 0.024, skin,  { x: gx + inX * 0.024, y: gy + 0.026, z: gz - 0.022 }));
      wx = gx + outX * 0.020; wy = gy - 0.018; wz = gz + 0.044;
    }

    // Weld wrist ball/cuff directly onto palm back (0.00mm gap!) and run outfit jacket sleeve prominently to shoulder!
    const wristEndX = wx + (sh[0] - wx) * 0.08;
    const wristEndY = wy + (sh[1] - wy) * 0.08;
    const wristEndZ = wz + (sh[2] - wz) * 0.08;
    P.push(limbSeg(gx + outX * 0.012, gy - 0.008, gz + 0.012, wx, wy, wz, 0.028, 0.032, glove, 8));
    P.push(limbSeg(wx, wy, wz, wristEndX, wristEndY, wristEndZ, 0.034, 0.041, cuff, 8));
    P.push(limbSeg(wristEndX, wristEndY, wristEndZ, sh[0], sh[1], sh[2], 0.042, 0.056, sleeve, 8));
  };

  // Unified real 3D GLB weapon mounter (instant when cached, seamless hot-swap while loading!)
  const mountGLB = (glbId, fallbackParts) => {
    const grp = new THREE.Group();
    grp.name = `weapon_${glbId}_group`;
    if (withHands && P.length) {
      const handMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.16 });
      const handMesh = new THREE.Mesh(mergeGeometries(P), handMat);
      handMesh.name = `${glbId}_hands_1p`;
      grp.add(handMesh);
    }
    const ready = cloneAlignedWeaponGLB(glbId);
    if (ready) {
      grp.add(ready);
    } else {
      const fbMesh = new THREE.Mesh(
        mergeGeometries(fallbackParts),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 })
      );
      fbMesh.name = `${glbId}_fallback`;
      fbMesh.castShadow = true;
      grp.add(fbMesh);
      preloadWeaponGLB(glbId).then((tpl) => {
        if (!tpl) return;
        const real = cloneAlignedWeaponGLB(glbId, tpl);
        if (!real) return;
        grp.remove(fbMesh);
        try { fbMesh.geometry.dispose(); fbMesh.material.dispose(); } catch {}
        grp.add(real);
      });
    }
    return grp;
  };

  if (id === 'hands') {
    if (withHands) {
      // Symmetric survival/boxing fists centered around camera center (x_rig = -0.28),
      // both palms inward, both thumbs on inner side, forearms welded cleanly to shoulders!
      addArm(-0.06, -0.02, -0.10,  1, 'fist', [ 0.16, -0.34, 0.52]);
      addArm(-0.50, -0.02, -0.10, -1, 'fist', [-0.72, -0.34, 0.52]);
    } else {
      return new THREE.Group();
    }
  } else if (id === 'axe') {
    if (withHands) {
      addArm(0.008, -0.075, 0.012, 1, 'handle');
    }
    return mountGLB('axe', [
      part(new THREE.CylinderGeometry(0.021, 0.025, 0.62, 6), wood, { y: 0.12 }),
      box(0.038, 0.16, 0.20, steel, { y: 0.36, z: -0.08 }),
    ]);
  } else if (id === 'hammer') {
    // Detailed Free-Build Construction Hammer (handle + forged steel head + claw + grip)
    P.push(part(new THREE.CylinderGeometry(0.02, 0.024, 0.56, 6), wood, { y: 0.1 }));
    P.push(box(0.068, 0.072, 0.22, steel, { y: 0.36, z: -0.02 }));
    P.push(box(0.074, 0.076, 0.055, 0xc2cbd2, { y: 0.36, z: -0.12 })); // striking face
    P.push(box(0.046, 0.032, 0.09, 0x6c737a, { y: 0.34, z: 0.11, rx: -0.35 })); // claw
    if (withHands) {
      addArm(0.008, -0.070, 0.010, 1, 'handle');
    }
  } else if (id === 'pickaxe') {
    P.push(part(new THREE.CylinderGeometry(0.022, 0.026, 0.65, 6), wood, { y: 0.12 }));
    P.push(box(0.05, 0.06, 0.42, steel, { y: 0.4, rx: 0.12 }));
    if (withHands) {
      addArm(0.008, -0.075, 0.012, 1, 'handle');
    }
  } else if (id === 'fishing_rod') {
    // Detailed 3D Fishing Rod (سنارة صيد): cork handle + spinning reel + graphite rod + guides + bobber!
    P.push(part(new THREE.CylinderGeometry(0.017, 0.020, 0.34, 8), 0x8b6238, { y: 0.01, z: 0.02, rx: -0.92 })); // cork grip
    P.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.055, 8), 0x262c34, { y: 0.07, z: -0.08 })); // reel housing
    P.push(part(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 8), 0xb8c4d0, { x: -0.028, y: 0.045, z: -0.09, rz: Math.PI / 2 })); // metallic spool
    P.push(part(new THREE.CylinderGeometry(0.004, 0.013, 1.18, 7), 0x254058, { y: 0.40, z: -0.50, rx: -0.92 })); // tapered rod blank
    // Metallic line guide rings along the rod
    for (let gi = 1; gi <= 4; gi++) {
      const t = gi / 4;
      P.push(part(new THREE.TorusGeometry(0.014 - t * 0.005, 0.0025, 5, 8), 0xd0d8e0, {
        y: 0.14 + t * 0.58, z: -0.15 - t * 0.78,
      }));
    }
    // Hanging fishing line + red/white bobber near rod tip
    P.push(part(new THREE.CylinderGeometry(0.0018, 0.0018, 0.32, 4), 0xe8f4ff, { y: 0.58, z: -0.96 }));
    P.push(part(new THREE.SphereGeometry(0.022, 7, 6), 0xe53935, { y: 0.43, z: -0.96 }));
    P.push(part(new THREE.SphereGeometry(0.020, 7, 5), 0xf8fafc, { y: 0.41, z: -0.96 }));
    if (withHands) {
      addArm(0.010, -0.045, 0.065,  1, 'handle');
      addArm(-0.042, 0.032, -0.085, -1, 'forend');
    }
  } else if (id === 'bat') {
    P.push(part(new THREE.CylinderGeometry(0.042, 0.02, 0.72, 8), 0x8a6036, { y: 0.22 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 8), dark, { y: -0.08 }));
    if (withHands) {
      addArm(0.008, -0.045, 0.010,  1, 'handle');
      addArm(-0.012, -0.125, 0.010, -1, 'handle');
    }
  } else if (id === 'spear') {
    P.push(part(new THREE.CylinderGeometry(0.018, 0.02, 1.1, 6), wood, { y: 0.1, rx: -1.1 }));
    P.push(part(new THREE.ConeGeometry(0.045, 0.24, 5), steel, { y: 0.37, z: -0.56, rx: -1.1 }));
    if (withHands) {
      addArm(0.010, -0.020, 0.080,  1, 'handle');
      addArm(-0.016, 0.115, -0.220, -1, 'forend');
    }
  } else if (id === 'machete') {
    if (withHands) {
      addArm(0.008, -0.030, 0.010, 1, 'handle');
    }
    return mountGLB('machete', [
      box(0.03, 0.16, 0.04, grip, { y: -0.02 }),
      box(0.018, 0.46, 0.075, steel, { y: 0.28, z: -0.015 }),
      box(0.012, 0.44, 0.02, 0xd8dfe6, { y: 0.28, z: -0.05 }),
    ]);
  } else if (id === 'bow') {
    P.push(box(0.035, 0.38, 0.04, wood, { y: 0.12 }));
    P.push(box(0.03, 0.32, 0.035, wood, { y: 0.42, z: 0.08, rx: 0.5 }));
    P.push(box(0.03, 0.32, 0.035, wood, { y: -0.18, z: 0.08, rx: -0.5 }));
    P.push(box(0.008, 0.84, 0.008, 0xd8d0b8, { y: 0.12, z: 0.16 }));
    P.push(part(new THREE.CylinderGeometry(0.01, 0.01, 0.65, 5), 0x8b6b42, { x: 0.03, y: 0.14, z: -0.1, rx: Math.PI / 2 }));
    if (withHands) {
      addArm(-0.014, 0.10, 0.010, -1, 'handle');  // Left hand grips bow riser
      addArm(0.042, 0.13, 0.165,  1, 'trigger');  // Right hand draws bowstring
    }
  } else if (id === 'pistol') {
    if (withHands) {
      // Pistol ONLY: BOTH hands wrapped tightly together on the firing grip (اثنان يدان على مقبض الرمي)!
      addArm(0.008, -0.008, 0.014,  1, 'trigger');
      addArm(-0.010, -0.014, 0.006, -1, 'pistol_support');
    }
    return mountGLB('pistol', [
      box(0.046, 0.062, 0.25, dark, { y: 0.08, z: -0.08 }),
      box(0.040, 0.13, 0.062, grip, { y: -0.01, z: 0.02, rx: 0.22 }),
    ]);
  } else if (id === 'flare_gun') {
    // High-detail Break-Action Marine Safety Flare Gun (مسدس النجاة - فلير غان)
    const fOrange = 0xf97316;
    const fBright = 0xea580c;
    const fSteel = 0x1e293b;
    const fDark = 0x0f172a;
    const fBrass = 0xeab308;
    const fRed = 0xdc2626;
    // Chunky polymer receiver & upper breech
    P.push(box(0.056, 0.074, 0.145, fOrange, { y: 0.064, z: -0.025 }));
    P.push(box(0.060, 0.032, 0.095, fBright, { y: 0.092, z: -0.045 }));
    // Thick flared steel/polymer break-action barrel
    P.push(part(new THREE.CylinderGeometry(0.030, 0.034, 0.21, 14), fOrange, { y: 0.082, z: -0.175, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 14), fSteel, { y: 0.082, z: -0.178, rx: Math.PI / 2 }));
    // Flared muzzle crown ring + hollow bore dark cap
    P.push(part(new THREE.CylinderGeometry(0.035, 0.031, 0.026, 14), fSteel, { y: 0.082, z: -0.278, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.021, 0.021, 0.008, 12), fDark, { y: 0.082, z: -0.292, rx: Math.PI / 2 }));
    // Top ventilated sight rib + bright front blade sight
    P.push(box(0.016, 0.014, 0.20, fBright, { y: 0.114, z: -0.165 }));
    P.push(box(0.010, 0.022, 0.018, 0xfef08a, { y: 0.128, z: -0.262 }));
    // Break-action hinge knuckle & brass pivot pin + top latch
    P.push(box(0.064, 0.042, 0.048, fSteel, { y: 0.044, z: -0.112 }));
    P.push(part(new THREE.CylinderGeometry(0.009, 0.009, 0.070, 8), fBrass, { y: 0.044, z: -0.112, rz: Math.PI / 2 }));
    P.push(box(0.026, 0.016, 0.036, fSteel, { y: 0.112, z: -0.028 }));
    // Visible red/brass flare cartridge rim at breech
    P.push(part(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 10), fRed, { y: 0.082, z: -0.082, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 10), fBrass, { y: 0.082, z: -0.058, rx: Math.PI / 2 }));
    // Exposed steel hammer
    P.push(box(0.016, 0.034, 0.022, fSteel, { y: 0.098, z: 0.048, rx: -0.42 }));
    // Ergonomic dark rubberized grip + finger ridge + orange heel
    P.push(box(0.046, 0.135, 0.068, fDark, { y: -0.018, z: 0.022, rx: 0.24 }));
    P.push(box(0.050, 0.022, 0.074, fOrange, { y: -0.082, z: 0.036, rx: 0.24 }));
    // Trigger guard & curved steel trigger
    P.push(box(0.014, 0.009, 0.074, fOrange, { y: 0.008, z: -0.048 }));
    P.push(box(0.014, 0.042, 0.010, fOrange, { y: 0.026, z: -0.082 }));
    P.push(box(0.010, 0.028, 0.012, fSteel, { y: 0.028, z: -0.036, rx: -0.35 }));
    if (withHands) {
      addArm(0.008, -0.010, 0.018,  1, 'trigger');
      addArm(-0.010, -0.016, 0.008, -1, 'pistol_support');
    }
  } else if (id === 'shotgun') {
    P.push(box(0.06, 0.09, 0.32, wood, { y: 0.01, z: 0.18, rx: -0.12 }));
    P.push(box(0.062, 0.085, 0.26, dark, { y: 0.05, z: -0.06 }));
    P.push(part(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), dark, { y: 0.075, z: -0.38, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), 0x3b3d40, { y: 0.038, z: -0.32, rx: Math.PI / 2 }));
    P.push(box(0.065, 0.06, 0.16, wood, { y: 0.03, z: -0.32 }));
    if (withHands) {
      // Right hand on trigger grip, Left hand on front pump wood forend!
      addArm(0.010, -0.008, 0.088,  1, 'trigger');
      addArm(-0.012, 0.012, -0.315, -1, 'forend');
    }
  } else if (id === 'rifle') {
    if (withHands) {
      // AKM: Right hand on trigger grip, Left hand on front wooden handguard!
      addArm(0.010, -0.052, 0.076,  1, 'trigger');
      addArm(-0.012, 0.022, -0.312, -1, 'forend');
    }
    return mountGLB('rifle', [
      box(0.055, 0.09, 0.28, wood, { y: 0.01, z: 0.22 }),
      box(0.058, 0.09, 0.30, dark, { y: 0.04, z: -0.04 }),
      box(0.058, 0.065, 0.20, wood, { y: 0.04, z: -0.27 }),
    ]);
  } else if (id === 'm4') {
    if (withHands) {
      // M4A1: Right hand on pistol/trigger grip, Left hand on front tactical handguard!
      addArm(0.010, -0.052, 0.082,  1, 'trigger');
      addArm(-0.012, 0.030, -0.292, -1, 'forend');
    }
    return mountGLB('m4', [
      box(0.052, 0.088, 0.25, 0x26292e, { y: 0.02, z: 0.24 }),
      box(0.06, 0.09, 0.28, 0x1d2024, { y: 0.045, z: -0.02 }),
      box(0.062, 0.068, 0.25, 0x2d3138, { y: 0.048, z: -0.28 }),
    ]);
  } else if (id === 'm60') {
    if (withHands) {
      // PKM (بيكيسي): Right hand on trigger grip, Left hand on front gas-tube forend!
      addArm(0.010, -0.036, 0.074,  1, 'trigger');
      addArm(-0.016, 0.016, -0.330, -1, 'forend');
    }
    return mountGLB('m60', [
      box(0.075, 0.11, 0.28, wood, { y: 0.02, z: 0.24 }),
      box(0.095, 0.115, 0.36, dark, { y: 0.05, z: -0.04 }),
      box(0.11, 0.12, 0.14, 0x45522c, { x: -0.09, y: -0.03, z: -0.08 }),
      part(new THREE.CylinderGeometry(0.02, 0.022, 0.42, 8), dark, { y: 0.06, z: -0.58, rx: Math.PI / 2 }),
    ]);
  } else if (id === 'sniper') {
    if (withHands) {
      // Sniper Rifle: Right hand on trigger grip, Left hand on front sniper handguard!
      addArm(0.010, -0.040, 0.074,  1, 'trigger');
      addArm(-0.012, 0.008, -0.245, -1, 'forend');
    }
    return mountGLB('sniper', [
      box(0.054, 0.095, 0.30, 0x3d4a35, { y: 0.015, z: 0.23 }),
      box(0.060, 0.085, 0.34, 0x3d4a35, { y: 0.042, z: -0.08 }),
      part(new THREE.CylinderGeometry(0.016, 0.019, 0.62, 8), dark, { y: 0.062, z: -0.48, rx: Math.PI / 2 }),
      part(new THREE.CylinderGeometry(0.024, 0.022, 0.30, 10), 0x1a1d20, { y: 0.135, z: -0.08, rx: Math.PI / 2 }),
    ]);
  } else {
    P.push(box(0.16, 0.14, 0.16, 0x7c5a38, { y: 0.02, z: -0.08 }));
    if (withHands) {
      addArm(0.085, -0.018, -0.060,  1, 'fist');
      addArm(-0.085, -0.018, -0.060, -1, 'fist');
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.22 });
  const mesh = new THREE.Mesh(mergeGeometries(P), mat);
  return mesh;
}

export class Weapons {
  constructor(G) {
    this.G = G;
    this.camera = G.camera;
    this.rig = new THREE.Group();
    this.rig.position.set(0.28, -0.26, -0.45);
    this.camera.add(this.rig);

    // Muzzle flash light
    this.muzzle = new THREE.PointLight(0xffbb55, 0, 12, 2);
    this.muzzle.position.set(0.24, -0.18, -0.95);
    this.camera.add(this.muzzle);

    // Tactical Chest Flashlight (scene-space SpotLight positioned directly in front of player's chest
    // so it shines cleanly in BOTH 1st-person & 3rd-person with ZERO player body/weapon obstruction!)
    this.flash = new THREE.SpotLight(0xfff8ea, 0, 64, Math.PI / 4.4, 0.42, 1.15);
    this.flashTarget = new THREE.Object3D();
    G.scene.add(this.flash, this.flashTarget);
    this.flash.target = this.flashTarget;
    this.flashOn = false;
    this._flOrigin = new THREE.Vector3();
    this._flDir = new THREE.Vector3();

    this.models = {};
    this.current = 'hands';
    this.mesh = null;
    this.cd = 0;
    this.reloadT = 0;
    this.reloadTotal = 0;
    this.swingT = 0;
    this.recoil = 0;
    this.muzzleT = 0;
    this.bobT = 0;
    this.triggerDown = false;
    this.scoped = false;
    // Firearm Overheat & Cooling state (applies to all firearms EXCEPT sniper!)
    this.heat = {};
    this.overheated = {};
    this._heatWarned = {};
    this._lastShotT = {};
    this._steamCd = 0;
    // Warzone-style 10-second idle tactical weapon inspection state (4 rotating styles!)
    this.idleT = 0;
    this.inspectT = 0;
    this.inspectDur = 3.2;
    this.inspectStyle = 0;
    this._inspectClick1 = false;
    this._inspectClick2 = false;
    // Interactive 3D Fishing Rod state (سنارة صيد)
    this.fishing = {
      active: false,
      state: 'idle', // 'idle' | 'waiting' | 'bite'
      bobberPos: new THREE.Vector3(),
      timer: 0,
      biteWindow: 0,
      bobberMesh: null,
      lineMesh: null,
      linePosAttr: null,
    };
    this.equip('hands');
  }

  cancelInspect() {
    this.idleT = 0;
    this.inspectT = 0;
  }

  cancelFishing(silent = true) {
    const f = this.fishing;
    if (!f || !f.active) return;
    f.active = false;
    f.state = 'idle';
    if (f.bobberMesh) f.bobberMesh.visible = false;
    if (f.lineMesh) f.lineMesh.visible = false;
    if (!silent && this.G.ui) this.G.ui.toast('🎣 تم سحب السنارة');
  }

  _ensureFishingVisuals() {
    const f = this.fishing;
    if (f.bobberMesh) return;
    const grp = new THREE.Group();
    const topHalf = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xe53935, roughness: 0.35 })
    );
    const botHalf = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6),
      new THREE.MeshBasicMaterial({ color: 0xffee58 })
    );
    pin.position.y = 0.08;
    grp.add(topHalf, botHalf, pin);
    grp.visible = false;
    this.G.scene.add(grp);
    f.bobberMesh = grp;

    const lineGeo = new THREE.BufferGeometry();
    const arr = new Float32Array(6);
    f.linePosAttr = new THREE.BufferAttribute(arr, 3);
    lineGeo.setAttribute('position', f.linePosAttr);
    f.lineMesh = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.85 }));
    f.lineMesh.frustumCulled = false;
    f.lineMesh.visible = false;
    this.G.scene.add(f.lineMesh);
  }

  _useFishingRod(d) {
    const G = this.G;
    const f = this.fishing;
    this.cd = d.rate || 0.55;
    this.swingT = 0.34;
    this._ensureFishingVisuals();

    // Case 1: Reel in if already cast!
    if (f.active) {
      if (f.state === 'bite') {
        G.audio.pickup();
        G.particles.burst(f.bobberPos.x, WATER + 0.15, f.bobberPos.z, 0x8be6ff, 14, 4.2, 10, 0.7, 0.45);
        G.inv.add('raw_fish', 1);
        G.ui.gainToast('raw_fish', 1);
        // 22% chance to also haul up sunken iron, coal, or rare gold treasure!
        const roll = Math.random();
        if (roll < 0.07) {
          G.inv.add('gold', 1);
          G.ui.gainToast('gold', 1);
          G.ui.toast('🎣🐟 اصطدت سمكة طازجة + 🪙 ذهب غارق!');
        } else if (roll < 0.16) {
          G.inv.add('iron', 1);
          G.ui.gainToast('iron', 1);
          G.ui.toast('🎣🐟 اصطدت سمكة طازجة + ⛓️ خام حديد!');
        } else if (roll < 0.23) {
          G.inv.add('coal', 1);
          G.ui.gainToast('coal', 1);
          G.ui.toast('🎣🐟 اصطدت سمكة طازجة + ⬛ فحم!');
        } else {
          G.ui.toast('🎣🐟 ممتاز! اصطدت سمكة طازجة!');
        }
        if (G.ach) G.ach.inc('fishCaught', 1);
        this._wearCurrentTool();
      } else {
        G.audio.swing();
        G.ui.toast('🎣 سحبت السنارة مبكراً — انتظر حتى تغطس العوّامة!');
      }
      this.cancelFishing(true);
      return;
    }

    // Case 2: Cast fishing line into nearby water!
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    let target = null;
    // Raycast forward onto water plane WATER = -3 (3..19m)
    if (dir.y < -0.02) {
      const tWater = (WATER - origin.y) / dir.y;
      if (tWater > 1.8 && tWater < 20) {
        const wx = origin.x + dir.x * tWater;
        const wz = origin.z + dir.z * tWater;
        if (G.terrain.getHeight(wx, wz) < WATER - 0.35) {
          target = new THREE.Vector3(wx, WATER, wz);
        }
      }
    }
    // Fallback: search along player forward look direction (2..18m) for water
    if (!target) {
      const fx = -Math.sin(G.player.yaw), fz = -Math.cos(G.player.yaw);
      for (let dist = 2; dist <= 18; dist += 1.5) {
        const wx = G.player.pos.x + fx * dist;
        const wz = G.player.pos.z + fz * dist;
        if (G.terrain.getHeight(wx, wz) < WATER - 0.35) {
          target = new THREE.Vector3(wx, WATER, wz);
          break;
        }
      }
    }
    if (!target) {
      G.audio.empty();
      G.ui.toast('🌊 اقترب من الماء ووجّه السنارة نحو البحيرة للصيد!');
      return;
    }
    f.active = true;
    f.state = 'waiting';
    f.bobberPos.copy(target);
    f.timer = 2.8 + Math.random() * 3.4;
    f.biteWindow = 0;
    f.bobberMesh.position.copy(target);
    f.bobberMesh.visible = true;
    f.lineMesh.visible = true;
    G.audio.swing();
    G.particles.burst(target.x, WATER + 0.08, target.z, 0x99e6ff, 10, 2.8, 9, 0.55, 0.35);
    G.ui.toast('🎣 تم رمي السنارة في الماء — انتظر حركة العوّامة...');
  }

  toggleFlashlight() {
    this.flashOn = !this.flashOn;
    this.flash.intensity = this.flashOn ? 26 : 0;
    if (this.G.player && this.G.player.setChestLampOn) this.G.player.setChestLampOn(this.flashOn);
    this.G.audio.empty();
  }

  toggleScope(force) {
    if (this.G.player && ((this.G.player.vehicle && !this.G.player.vehLeanOut) || this.G.player.downed) && force !== false) return;
    const d = this.def;
    const canZoom = d.type === 'gun' && (d.scope || d.zoomFov);
    const next = force !== undefined ? (force && canZoom) : (!this.scoped && canZoom);
    if (this.scoped === next) return;
    if (next) this.cancelInspect();
    this.scoped = next;
    const baseFov = this.G.settings.fov || 72;
    this.camera.fov = next ? (d.zoomFov || 48) : baseFov;
    this.camera.updateProjectionMatrix();
    if (this.G.ui && this.G.ui.setScopeUI) this.G.ui.setScopeUI(next && !!d.scope);
  }

  applyOutfit(outfit) {
    if (!outfit) return;
    const nextKey = `${outfit.id || ''}_${outfit.jacket}_${outfit.vest}_${outfit.skin}`;
    if (this._outfitKey === nextKey && this.outfitColors) return;
    this._outfitKey = nextKey;
    this.outfitColors = {
      id: outfit.id,
      skin: outfit.skin,
      jacket: outfit.jacket,
      vest: outfit.vest,
    };
    const curId = this.current || 'hands';
    if (this.mesh) {
      this.rig.remove(this.mesh);
      this.mesh = null;
    }
    this.models = {};
    this.models[curId] = buildWeaponMesh(curId, true, this.outfitColors);
    this.mesh = this.models[curId];
    this.rig.add(this.mesh);
    if (this.G.engine) this.G.engine.applyToObject(this.mesh);
  }

  equip(id) {
    if (!ITEMS[id]) return;
    this.cancelInspect();
    if (this.current === 'fishing_rod' && id !== 'fishing_rod') this.cancelFishing(true);
    if (this.current === 'hammer' && id !== 'hammer') {
      if (this.G.structures && this.G.structures.cancelMoveStructure) this.G.structures.cancelMoveStructure(true);
      if (this.G.ui && this.G.ui.closeBuildMenu) this.G.ui.closeBuildMenu();
    }
    if (this.scoped) this.toggleScope(false);
    if (this.mesh) this.rig.remove(this.mesh);
    if (!this.models[id]) this.models[id] = buildWeaponMesh(id, true, this.outfitColors);
    this.mesh = this.models[id];
    this.rig.add(this.mesh);
    if (this.G.engine) this.G.engine.applyToObject(this.mesh);
    this.current = id;
    this.reloadT = 0;
    this.cd = 0.15;
    if (this.G.player && this.G.player.syncWeaponMesh) this.G.player.syncWeaponMesh(id);
    if (this.G.weapons) {
      this.G.ui.updateHotbar();
      if (this.G.ui.syncBuildBar) this.G.ui.syncBuildBar();
    }
  }

  get def() { return ITEMS[this.current] || ITEMS.hands; }

  getHeat(id = this.current) { return this.heat[id] || 0; }
  isOverheated(id = this.current) { return !!this.overheated[id]; }

  _wearCurrentTool() {
    const d = this.def;
    if (!d || !d.maxDur) return;
    const res = this.G.inv.damageTool(this.current, 1);
    if (res.broken) {
      this.G.audio.toolBreak();
      this.G.ui.toast(`💥 انكسر ${d.name}! اصنع غيره من قائمة الصناعة`);
      if (!this.G.inv.has(this.current)) this.equip('hands');
    } else if (res.left === 5) {
      this.G.ui.toast(`⚠️ ${d.name} على وشك الانكسار (${res.left} استخدامات متبقية)`);
    }
    this.G.ui.updateAmmo();
  }

  startReload() {
    if (this.G.player && (this.G.player.downed || this.G.player.hp <= 0)) return;
    const d = this.def;
    if (d.type === 'hammer') {
      if (this.G.structures) this.G.structures.rotateBuild();
      return;
    }
    if (d.type !== 'gun' && d.type !== 'bow') return;
    if (this.reloadT > 0) return;
    const loaded = this.G.inv.mag[this.current] || 0;
    if (loaded >= d.mag) return;
    if (!this.G.inv.has(d.ammo, 1)) {
      this.G.audio.empty();
      this.G.ui.toast('لا توجد ذخيرة!');
      return;
    }
    if (this.scoped) this.toggleScope(false);
    this.cancelInspect();
    this.reloadT = d.reload;
    this.reloadTotal = d.reload;
    this.G.audio.reload();
  }

  _finishReload() {
    const d = this.def;
    const inv = this.G.inv;
    const loaded = inv.mag[this.current] || 0;
    const need = d.mag - loaded;
    const take = Math.min(need, inv.count(d.ammo));
    if (take > 0) {
      inv.remove(d.ammo, take);
      inv.mag[this.current] = loaded + take;
    }
    this.G.ui.updateAmmo();
  }

  fireOnce() {
    const G = this.G;
    if ((G.player.vehicle && !G.player.vehLeanOut) || G.player.hp <= 0 || G.player.downed) return;
    this.cancelInspect();
    const d = this.def;
    if (G.player.vehicle && (d.type === 'place' || d.type === 'hammer' || d.type === 'fishing')) return;
    if (d.type === 'place') {
      if (G.structures.tryPlaceCurrent() && !G.inv.has(this.current)) this.equip('hands');
      return;
    }
    if (d.type === 'hammer') {
      if (this.cd > 0) return;
      this.cd = 0.28;
      this.swingT = 0.28;
      G.structures.tryBuildPiece();
      return;
    }
    if (this.cd > 0 || this.reloadT > 0) return;

    if (d.type === 'fishing') {
      this._useFishingRod(d);
    } else if (d.type === 'melee') {
      this._melee(d);
    } else if (d.type === 'bow') {
      this._shootBow(d);
    } else if (d.type === 'gun') {
      this._shootGun(d);
    }
  }

  _melee(d) {
    const G = this.G;
    this.cd = d.rate;
    this.swingT = 0.34;
    G.audio.swing();
    if (G.mp && typeof G.mp.broadcastFire === 'function') {
      G.mp.broadcastFire(this.current, null, null, false);
    }

    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    const leanOrig = (G.player.vehLeanOut && G.player._tmpLeanEye) ? G.player._tmpLeanEye : null;
    if (G.player.viewMode === 'front') {
      const cp = Math.cos(G.player.pitch), sp = Math.sin(G.player.pitch);
      if (leanOrig) origin.copy(leanOrig);
      else origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.1, G.player.pos.z);
      dir.set(-Math.sin(G.player.yaw) * cp, sp, -Math.cos(G.player.yaw) * cp).normalize();
    } else if (G.player.viewMode === 'tp') {
      const aimPt = origin.clone().addScaledVector(dir, 12);
      if (leanOrig) origin.copy(leanOrig);
      else origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.1, G.player.pos.z);
      dir.subVectors(aimPt, origin).normalize();
    }

    // 1. Check zombies & Cave Dwellers in reach
    if (G.events && G.events.hitGlassSphere) G.events.hitGlassSphere(origin.x + dir.x * 1.4, origin.y + dir.y * 1.4, origin.z + dir.z * 1.4, 1.6, this.current === 'hands');
    const zhit = G.zombies.raycast(origin, dir, d.reach + 0.45, true);
    const chit = G.caves ? G.caves.raycast(origin, dir, d.reach + 0.45) : null;
    const ahit = G.animals ? G.animals.raycast(origin, dir, d.reach + 0.45) : null;
    if (ahit && (!zhit || ahit.dist < zhit.dist) && (!chit || ahit.dist < chit.dist)) {
      G.animals.damage(ahit.animal, d.dmg, ahit.head, dir.x * 4, dir.z * 4, ahit.point);
      G.audio.hit();
      G.ui.hitMarker(ahit.head);
      this._wearCurrentTool();
      return;
    }
    if (chit && (!zhit || chit.dist < zhit.dist)) {
      G.caves.damage(chit.dweller, d.dmg, chit.head, dir.x * 4, dir.z * 4, chit.point);
      G.audio.hit();
      G.ui.hitMarker(chit.head);
      this._wearCurrentTool();
      return;
    }
    if (zhit) {
      if (zhit.corpse && G.zombies.hitCorpse) {
        G.zombies.hitCorpse(zhit.zombie, d.dmg, dir, zhit.point);
      } else {
        G.zombies.damage(zhit.zombie, d.dmg, zhit.head, dir.x * 4, dir.z * 4, zhit.point, { zone: zhit.zone });
        G.ui.hitMarker(zhit.head);
      }
      G.audio.hit();
      this._wearCurrentTool();
      return;
    }
    // fallback wide cone check for zombies & cave dwellers right in front
    for (const z of G.zombies.list) {
      if (!z.alive) continue;
      const dx = z.pos.x - G.player.pos.x, dz = z.pos.z - G.player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < d.reach + 0.3) {
        const dot = (dx * dir.x + dz * dir.z) / (dist || 1);
        if (dot > 0.65) {
          G.zombies.damage(z, d.dmg, false, dir.x * 4, dir.z * 4);
          G.audio.hit();
          G.ui.hitMarker(false);
          this._wearCurrentTool();
          return;
        }
      }
    }
    if (G.caves) {
      for (const dw of G.caves.dwellers) {
        if (!dw.alive) continue;
        const dx = dw.pos.x - G.player.pos.x, dz = dw.pos.z - G.player.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < d.reach + 0.35) {
          const dot = (dx * dir.x + dz * dir.z) / (dist || 1);
          if (dot > 0.6) {
            G.caves.damage(dw, d.dmg, false, dir.x * 4, dir.z * 4);
            G.audio.hit();
            G.ui.hitMarker(false);
            this._wearCurrentTool();
            return;
          }
        }
      }
    }

    // 1b. Check live underwater fish within reach when diving!
    if (G.props && G.props.fish && (G.player.swimming || G.player.underwater || G.player.pos.y < WATER)) {
      for (const f of G.props.fish) {
        if (!f.alive) continue;
        const dist3 = Math.hypot(f.x - origin.x, f.y - origin.y, f.z - origin.z);
        if (dist3 < d.reach + 0.9) {
          const res = G.props.catchFish(f);
          if (res) {
            G.particles.burst(f.x, f.y, f.z, 0x8be6ff, 10, 3.2, 4, 0.5, 0.3);
            G.audio.pickup();
            for (const [id, n] of Object.entries(res)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
            G.ui.toast('🐟 اصطدت سمكة طازجة تحت الماء!');
            this._wearCurrentTool();
            return;
          }
        }
      }
    }

    // 2. Check trees, rocks & deep underwater ore veins (Iron, Gold, Coal) for chopping / mining!
    const list = G.grid.query(origin.x + dir.x * 1.6, origin.z + dir.z * 1.6, d.reach + 1.8);
    let best = null, bestT = d.reach + 0.95;
    const hLen = Math.hypot(dir.x, dir.z) || 0.001;
    const hdx = dir.x / hLen, hdz = dir.z / hLen;
    for (const c of list) {
      if (!c.ref || (c.ref.kind !== 'tree' && c.ref.kind !== 'rock' && c.ref.kind !== 'ore')) continue;
      const t2 = rayCollider2D(origin.x, origin.z, hdx, hdz, c);
      if (t2 < bestT) { bestT = t2; best = c.ref; }
    }
    if (best) {
      const hp = origin.clone().addScaledVector(dir, Math.min(bestT, d.reach));
      if (best.kind === 'tree') {
        const res = G.props.hitTree(best, d, G.player.pos.x, G.player.pos.z);
        if (res) {
          G.particles.wood(hp.x, hp.y, hp.z);
          G.audio.chop();
          if (res.destroyed) G.audio.treeFall();
          for (const [id, n] of Object.entries(res.gained)) {
            G.inv.add(id, n);
            G.ui.gainToast(id, n);
          }
          this._wearCurrentTool();
        }
      } else if (best.kind === 'rock') {
        const res = G.props.hitRock(best, d);
        if (res) {
          G.particles.stone(hp.x, hp.y, hp.z);
          G.audio.mine();
          for (const [id, n] of Object.entries(res.gained)) {
            G.inv.add(id, n);
            G.ui.gainToast(id, n);
          }
          this._wearCurrentTool();
        }
      } else if (best.kind === 'ore') {
        const res = G.props.hitOre(best, d);
        if (res) {
          const pCol = best.type === 2 ? 0xffd54f : best.type === 1 ? 0xd0dae5 : 0x333840;
          G.particles.burst(best.x, best.y + 0.5, best.z, pCol, 10, 3.2, 6, 0.55, 0.32);
          G.audio.mine();
          for (const [id, n] of Object.entries(res.gained)) {
            G.inv.add(id, n);
            G.ui.gainToast(id, n);
          }
          this._wearCurrentTool();
        }
      }
    }
  }

  _shootBow(d) {
    const G = this.G;
    if (!G.inv.has(d.ammo, 1)) {
      G.audio.empty();
      G.ui.toast('تحتاج إلى سهام!');
      return;
    }
    G.inv.remove(d.ammo, 1);
    this.cd = d.rate;
    this.recoil = 0.25;
    G.audio.shot('bow');
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    origin.addScaledVector(dir, 0.5);
    if (G.events && G.events.hitGlassRay) G.events.hitGlassRay(origin, dir, 65);
    G.particles.shootArrow(origin, dir, d.dmg);
    if (G.mp && typeof G.mp.broadcastFire === 'function') {
      G.mp.broadcastFire('bow', origin, origin.clone().addScaledVector(dir, 36), false);
    }
    if (G.ach) G.ach.inc('shots', 1);
    G.ui.updateAmmo();
  }

  _emitSteam(count = 6) {
    const G = this.G;
    if (!G.particles || !G.player) return;
    const dir = new THREE.Vector3();
    const origin = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const leanOrig = (G.player.vehLeanOut && G.player._tmpLeanEye) ? G.player._tmpLeanEye : null;
    if (G.player.viewMode === 'front') {
      const cp = Math.cos(G.player.pitch), sp = Math.sin(G.player.pitch);
      dir.set(-Math.sin(G.player.yaw) * cp, sp, -Math.cos(G.player.yaw) * cp).normalize();
      if (leanOrig) origin.copy(leanOrig).addScaledVector(dir, 0.75);
      else origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.15, G.player.pos.z).addScaledVector(dir, 0.75);
    } else if (G.player.viewMode === 'tp') {
      if (leanOrig) origin.copy(leanOrig).addScaledVector(dir, 0.75);
      else origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.15, G.player.pos.z).addScaledVector(dir, 0.75);
    } else {
      this.camera.getWorldPosition(origin);
      origin.addScaledVector(dir, 0.75);
      origin.y -= 0.12;
    }
    G.particles.burst(origin.x, origin.y, origin.z, 0xd8e2ea, count, 1.3, -1.8, 1.25, 0.55);
  }

  _shootGun(d) {
    const G = this.G;
    const id = this.current;
    // Block firing if firearm is overheated until it completely cools down!
    if (this.overheated[id]) {
      this.cd = 0.35;
      this.triggerDown = false;
      G.audio.overheatClick();
      this._emitSteam(4);
      G.ui.toast('🔥 السلاح محترق! انتظر حتى يبرد تماماً قبل الإطلاق');
      return;
    }
    const loaded = G.inv.mag[id] || 0;
    if (loaded <= 0) {
      this.startReload();
      return;
    }
    G.inv.mag[id] = loaded - 1;
    if (G.ach) G.ach.inc('shots', 1);
    this.cd = d.rate;
    this.recoil = id === 'sniper' ? 0.55 : id === 'shotgun' ? 0.5 : id === 'm60' ? 0.22 : id === 'm4' ? 0.16 : 0.26;
    this.muzzleT = 0.055;
    this.muzzle.intensity = 10;
    const kick = id === 'sniper' ? 0.055 : id === 'shotgun' ? 0.06 : id === 'm4' ? 0.012 : 0.018;
    if (G.player.vehicle && G.player.vehLeanOut) {
      G.player.driverLookPitch = clamp(G.player.driverLookPitch + kick, -0.78, 0.85);
    } else {
      G.player.pitch = Math.min(1.42, G.player.pitch + kick);
    }
    if (!d.isFlare) G.audio.shot(id);
    G.zombies.alertNoise(G.player.pos.x, G.player.pos.z, d.loud || 60);

    // Weapon Overheating (all firearms EXCEPT sniper!)
    const hGain = d.heatPerShot || 0;
    if (hGain > 0) {
      this._lastShotT[id] = 0.28; // brief delay before cooling begins
      const nh = Math.min(100, (this.heat[id] || 0) + hGain);
      this.heat[id] = nh;
      if (nh >= 100) {
        this.overheated[id] = true;
        this.triggerDown = false;
        G.audio.overheatHiss();
        this._emitSteam(12);
        G.ui.toast('🔥 السلاح ساخن جداً وتوقف تلقائياً! اصبر حتى يبرد');
      } else if (nh >= 70 && !this._heatWarned[id]) {
        this._heatWarned[id] = true;
        G.audio.heatWarn();
        this._emitSteam(4);
        G.ui.toast('⚠️ السلاح يسخن! توقف قليلاً ليبرد وإلا سيتوقف تلقائياً');
      }
    }

    const origin = new THREE.Vector3();
    const baseDir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(baseDir);
    // In 3rd-person / Front view (on-foot OR leaning out of vehicle), fire accurately from player's aim shoulder!
    const gunLeanOrig = (G.player.vehLeanOut && G.player._tmpLeanEye) ? G.player._tmpLeanEye : null;
    if (G.player.viewMode === 'front' && !(this.scoped && d.scope)) {
      const cp = Math.cos(G.player.pitch), sp = Math.sin(G.player.pitch);
      if (gunLeanOrig) origin.copy(gunLeanOrig);
      else origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.1, G.player.pos.z);
      baseDir.set(-Math.sin(G.player.yaw) * cp, sp, -Math.cos(G.player.yaw) * cp).normalize();
    } else if (G.player.viewMode === 'tp' && !(this.scoped && d.scope)) {
      const aimPt = origin.clone().addScaledVector(baseDir, 90);
      if (gunLeanOrig) origin.copy(gunLeanOrig);
      else origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.1, G.player.pos.z);
      baseDir.subVectors(aimPt, origin).normalize();
    }
    const muzzleStart = origin.clone().addScaledVector(baseDir, 0.65);
    muzzleStart.y -= 0.08;

    // v1.7.1: Flare Gun (مسدس النجاة) launches a bright sky flare & calls the Airdrop Cargo Plane!
    if (d.isFlare) {
      if (G.audio && G.audio.flareLaunch) G.audio.flareLaunch();
      if (G.particles) G.particles.burst(muzzleStart.x, muzzleStart.y, muzzleStart.z, 0xff5522, 16, 4.2, -1.2, 2.2, 0.65);
      if (G.events && G.events.launchFlare) {
        G.events.launchFlare(muzzleStart, baseDir, true);
      }
      G.ui.updateAmmo();
      return;
    }

    const stanceSpread = G.player.stance === 'prone' ? 0.5 : G.player.stance === 'crouch' ? 0.78 : 1.0;
    if (G.player.stance === 'prone') this.recoil *= 0.6;
    else if (G.player.stance === 'crouch') this.recoil *= 0.82;

    let anyHit = false, anyHead = false;
    let lastEndPt = null;
    const pellets = d.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const dir = baseDir.clone();
      const sp = (d.spread || 0.01) * stanceSpread * (this.scoped ? 0.2 : 1);
      dir.x += (Math.random() - 0.5) * sp;
      dir.y += (Math.random() - 0.5) * sp;
      dir.z += (Math.random() - 0.5) * sp;
      dir.normalize();

      const range = d.range || 120;
      const maxD = raycastSolid3D(
        G.grid,
        origin.x, origin.y, origin.z,
        dir.x, dir.y, dir.z,
        range,
        G.player.vehicle || null
      );

      if (G.events && G.events.hitGlassRay) G.events.hitGlassRay(origin, dir, Math.min(maxD + 1.0, d.range || 120));
      if (G.events && G.events.hitBossRay && G.events.hitBossRay(origin, dir, maxD, d.dmg || 32)) { continue; }
      const zhit = G.zombies.raycast(origin, dir, maxD, true);
      const chit = G.caves ? G.caves.raycast(origin, dir, maxD) : null;
      const ahit = G.animals ? G.animals.raycast(origin, dir, maxD) : null;
      let endPt;
      if (ahit && (!zhit || ahit.dist < zhit.dist) && (!chit || ahit.dist < chit.dist)) {
        endPt = ahit.point;
        G.animals.damage(ahit.animal, d.dmg, ahit.head, dir.x * 3, dir.z * 3, ahit.point);
        anyHit = true;
        if (ahit.head) anyHead = true;
      } else if (chit && (!zhit || chit.dist < zhit.dist)) {
        endPt = chit.point;
        G.caves.damage(chit.dweller, d.dmg, chit.head, dir.x * 3, dir.z * 3, chit.point);
        anyHit = true;
        if (chit.head) anyHead = true;
      } else if (zhit) {
        endPt = zhit.point;
        if (zhit.corpse && G.zombies.hitCorpse) {
          G.zombies.hitCorpse(zhit.zombie, d.dmg, dir, zhit.point);
        } else {
          G.zombies.damage(zhit.zombie, d.dmg, zhit.head, dir.x * 3.5, dir.z * 3.5, zhit.point, { zone: zhit.zone });
          anyHit = true;
          if (zhit.head) anyHead = true;
        }
      } else {
        endPt = origin.clone().addScaledVector(dir, Math.min(maxD, 85));
        if (maxD < (d.range || 120)) G.particles.stone(endPt.x, endPt.y, endPt.z);
      }
      lastEndPt = endPt;
      if (i % 2 === 0 || pellets === 1) G.particles.tracer(muzzleStart, endPt);
    }

    if (G.mp && typeof G.mp.broadcastFire === 'function') {
      G.mp.broadcastFire(id, muzzleStart, lastEndPt || muzzleStart.clone().addScaledVector(baseDir, 45), anyHit);
    }

    if (anyHit) {
      G.audio.hit();
      G.ui.hitMarker(anyHead);
    }
    G.ui.updateAmmo();
    if (G.inv.mag[id] === 0 && G.inv.has(d.ammo, 1)) this.startReload();
  }

  update(dt, moving, sprinting) {
    const G = this.G;
    const leaning = !!(G.player.vehicle && G.player.vehLeanOut);
    const isExtCam = (G.player.viewMode === 'tp' || G.player.viewMode === 'front') && !(this.scoped && this.def.scope);
    const downed = !!G.player.downed;
    this.rig.visible = (!G.player.vehicle || leaning) && G.player.hp > 0 && !downed && !isExtCam && !(this.scoped && this.def.scope);
    if (downed) {
      this.triggerDown = false;
      if (this.scoped) this.toggleScope(false);
    }
    if (this.cd > 0) this.cd -= dt;
    if (this.muzzleT > 0) {
      this.muzzleT -= dt;
      if (this.muzzleT <= 0) this.muzzle.intensity = 0;
    }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloadT = 0; this._finishReload(); }
    }

    // Smooth cooling of ALL heated firearms every frame
    for (const id of Object.keys(this.heat)) {
      const curH = this.heat[id] || 0;
      if (curH <= 0) continue;
      if (!this.overheated[id] && (this._lastShotT[id] || 0) > 0) {
        this._lastShotT[id] = Math.max(0, this._lastShotT[id] - dt);
        continue;
      }
      const coolRate = this.overheated[id] ? 24 : 21; // ~4.1s full cooldown when overheated
      const nh = Math.max(0, curH - coolRate * dt);
      this.heat[id] = nh;
      if (nh < 45 && !this.overheated[id]) this._heatWarned[id] = false;
      if (nh <= 0 && this.overheated[id]) {
        this.overheated[id] = false;
        this._heatWarned[id] = false;
        if (id === this.current) {
          G.audio.reload();
          G.ui.toast('❄️ برد السلاح — يمكنك الإطلاق بشكل طبيعي الآن!');
        }
      }
    }
    if (this.overheated[this.current] && (!G.player.vehicle || leaning)) {
      this._steamCd -= dt;
      if (this._steamCd <= 0) {
        this._steamCd = 0.25;
        this._emitSteam(2);
      }
    }

    if (!downed && this.triggerDown && this.def.auto && this.cd <= 0 && this.reloadT <= 0 && !this.overheated[this.current]) {
      this.fireOnce();
    }

    // Update Tactical Chest Flashlight: emanates directly from front of player's chest along aim direction
    // (shines cleanly ahead in BOTH 1st-person & 3rd-person with ZERO player body or weapon obstruction!)
    if (this.flash) {
      const p = G.player;
      const active = this.flashOn && p && p.hp > 0 && !p.vehicle;
      this.flash.intensity = active ? 26 : 0;
      if (p && p.setChestLampOn) p.setChestLampOn(active);
      if (active) {
        if (p.viewMode === 'front') {
          // In Front View, camera looks backward at player's face — aim flashlight FORWARD along player facing!
          const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
          this._flDir.set(-Math.sin(p.yaw) * cp, sp, -Math.cos(p.yaw) * cp).normalize();
        } else {
          this.camera.getWorldDirection(this._flDir).normalize();
        }
        if (p.getChestLampOrigin) {
          p.getChestLampOrigin(this._flOrigin);
        } else {
          const chestY = p.pos.y + Math.max(0.28, (p.eyeH || 1.65) - 0.34);
          this._flOrigin.set(p.pos.x, chestY, p.pos.z);
        }
        // Offset slightly forward along beam so the player's chest/arms/weapon NEVER obstruct or glare the cone!
        this.flash.position.copy(this._flOrigin).addScaledVector(this._flDir, 0.42);
        this.flashTarget.position.copy(this.flash.position).addScaledVector(this._flDir, 26);
        this.flashTarget.updateMatrixWorld(false);
      }
    }

    // placeable / construction hammer ghost update
    if (!G.player.vehicle && !downed && this.def.type === 'hammer') {
      G.structures.updateBuildGhost(G.player);
    } else if (!G.player.vehicle && !downed && this.def.type === 'place') {
      G.structures.updateGhost(this.current, G.player);
    } else {
      G.structures.updateGhost(null, G.player);
    }

    // animate 1st-person hands + weapon viewmodel with Stand / Crouch / Prone + Warzone 10s Idle Weapon Inspect!
    if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);
    this.recoil = Math.max(0, this.recoil - dt * 3.2);
    const st = G.player.stance || 'stand';
    const bobRate = st === 'prone' ? 4.8 : st === 'crouch' ? 6.2 : (sprinting ? 12 : 8);
    if (moving) this.bobT += dt * bobRate;

    // Warzone-style Idle Weapon Inspection: triggers automatically every 10s of standing still on the same screen!
    const busy = moving || downed || this.triggerDown || this.swingT > 0 || this.reloadT > 0 || this.scoped || !!G.player.vehicle || G.player.hp <= 0;
    if (busy) {
      const wasInsp = this.inspectT > 0;
      this.idleT = 0;
      this.inspectT = 0;
      if (wasInsp && G.mp && typeof G.mp._sendMyStateNow === 'function') G.mp._sendMyStateNow(true);
    } else if (this.inspectT > 0) {
      this.inspectT += dt;
      if (this.inspectT >= this.inspectDur) {
        this.inspectT = 0;
        this.idleT = 0;
        if (G.mp && typeof G.mp._sendMyStateNow === 'function') G.mp._sendMyStateNow(true);
      }
    } else {
      this.idleT += dt;
      if (this.idleT >= 10.0) {
        this.idleT = 0;
        this.inspectT = 0.001;
        this.inspectStyle = (this.inspectStyle + 1) % 4;
        this._inspectClick1 = false;
        this._inspectClick2 = false;
        if (G.mp && typeof G.mp._sendMyStateNow === 'function') G.mp._sendMyStateNow(true);
      }
    }

    // Compute smooth Warzone inspect pose offsets for ANY equipped weapon (guns, melee, bow, hammer, hands!)
    let ix = 0, iy = 0, iz = 0, irx = 0, iry = 0, irz = 0;
    if (this.inspectT > 0) {
      const u = Math.min(1, this.inspectT / this.inspectDur); // 0..1
      const env = Math.sin(u * Math.PI); // smooth ease-in & ease-out envelope
      const isGun = this.def.type === 'gun';
      const isMelee = this.def.type === 'melee' || this.def.type === 'hammer';
      if (u > 0.28 && !this._inspectClick1) {
        this._inspectClick1 = true;
        if (G.audio && G.audio.inspectClick) G.audio.inspectClick(isGun || this.current === 'machete' || this.current === 'hammer');
      }
      if (u > 0.68 && !this._inspectClick2) {
        this._inspectClick2 = true;
        if (G.audio && G.audio.inspectClick) G.audio.inspectClick(isGun);
      }

      if (this.inspectStyle === 0) {
        // Style 0: Warzone Classic Left/Right Tactical Receiver & Optic Check
        const flip = Math.sin(u * Math.PI * 2);
        ix = -0.14 * env;
        iy = 0.08 * env;
        iz = 0.07 * env;
        irx = 0.24 * env;
        iry = 0.78 * env + flip * 0.28;
        irz = -0.52 * flip * env;
      } else if (this.inspectStyle === 1) {
        // Style 1: Magazine Seating & Bolt / Chamber Rack Check
        const tap = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3)), 4);
        ix = -0.11 * env;
        iy = 0.11 * env - tap * 0.045;
        iz = 0.04 * env + tap * 0.035;
        irx = 0.56 * env - tap * 0.18;
        iry = 0.44 * env;
        irz = 0.34 * env + tap * 0.12;
      } else if (this.inspectStyle === 2) {
        // Style 2: Pro Flourish Spin (Melee/Pistol/Hands) or Sweeping Panoramic Barrel Inspect (Rifles!)
        ix = -0.13 * env;
        iy = 0.09 * env + Math.sin(u * Math.PI * 2) * 0.03;
        iz = 0.06 * env;
        if (isMelee || this.current === 'pistol') {
          irx = u * Math.PI * 2 * (u > 0.15 && u < 0.85 ? 1 : 0) + 0.35 * env;
          if (u >= 0.15 && u <= 0.85) irx = ((u - 0.15) / 0.7) * Math.PI * 2;
          else irx = 0.25 * env;
          iry = 0.55 * env;
          irz = -0.32 * env;
        } else {
          const sweep = Math.cos(u * Math.PI);
          irx = 0.32 * env + Math.sin(u * Math.PI * 2) * 0.22;
          iry = 0.92 * env * sweep;
          irz = 0.48 * env;
        }
      } else {
        // Style 3: Tactical Cant, Ready-Up Slap & Firm Grip Reseat
        const slap = Math.sin(Math.min(1, Math.max(0, (u - 0.42) / 0.18)) * Math.PI);
        ix = -0.09 * env;
        iy = 0.06 * env - slap * 0.04;
        iz = 0.05 * env - slap * 0.04;
        irx = 0.18 * env + slap * 0.26;
        iry = 0.36 * env - slap * 0.14;
        irz = 0.54 * env - slap * 0.24;
      }
    }

    const bx = moving ? Math.cos(this.bobT) * (st === 'prone' ? 0.032 : st === 'crouch' ? 0.011 : 0.015) : 0;
    const by = moving
      ? Math.abs(Math.sin(this.bobT)) * (st === 'prone' ? 0.012 : st === 'crouch' ? 0.012 : 0.018)
      : Math.sin(performance.now() * 0.002) * 0.004;

    const swingPhase = Math.sin((this.swingT / 0.34) * Math.PI);
    const reloadDip = this.reloadT > 0 ? Math.sin((this.reloadT / (this.reloadTotal || 1)) * Math.PI) * 0.25 : 0;

    // 1st-person swimming motion (rhythmic breaststroke/glide when swimming!)
    const isSwim = !!(G.player && G.player.swimming);
    const swimT = performance.now() * 0.0048;
    const swX = isSwim && moving ? Math.sin(swimT) * (this.current === 'hands' ? 0.055 : 0.022) : 0;
    const swY = isSwim ? Math.cos(swimT * (moving ? 2.0 : 0.8)) * (moving ? 0.032 : 0.012) - (this.current === 'hands' ? 0.04 : 0.06) : 0;
    const swZ = isSwim && moving ? Math.sin(swimT) * (this.current === 'hands' ? 0.065 : 0.025) : 0;
    const swRX = isSwim ? (moving ? Math.sin(swimT) * 0.24 - 0.14 : -0.10) : 0;
    const swRZ = isSwim && moving ? Math.cos(swimT) * 0.16 : 0;

    const poseX = st === 'prone' ? 0.21 : st === 'crouch' ? 0.25 : 0.28;
    const poseY = st === 'prone' ? -0.21 : st === 'crouch' ? -0.28 : -0.26;
    const poseZ = st === 'prone' ? -0.49 : -0.45;
    const poseRoll = st === 'prone' ? (moving ? Math.sin(this.bobT) * 0.14 : 0.06) : st === 'crouch' ? 0.12 : 0;

    this.rig.position.set(
      poseX + bx - swingPhase * 0.14 + ix + swX,
      poseY - by - reloadDip + iy + swY,
      poseZ + this.recoil * 0.14 - swingPhase * 0.12 + iz + swZ
    );
    this.rig.rotation.set(
      this.recoil * 0.45 - swingPhase * 1.15 - reloadDip * 1.2 + irx + swRX,
      swingPhase * 0.4 + iry,
      swingPhase * 0.35 + poseRoll + irz + swRZ
    );

    this._updateFishing(dt);
  }

  _updateFishing(dt) {
    const f = this.fishing;
    if (!f || !f.active) return;
    const G = this.G;
    if (this.current !== 'fishing_rod' || G.player.vehicle || G.player.hp <= 0) {
      this.cancelFishing(true);
      return;
    }
    const dist = Math.hypot(f.bobberPos.x - G.player.pos.x, f.bobberPos.z - G.player.pos.z);
    if (dist > 25) {
      this.cancelFishing(false);
      return;
    }
    const now = performance.now() * 0.001;
    if (f.state === 'waiting') {
      f.timer -= dt;
      const bobY = WATER + Math.sin(now * 3.6) * 0.035;
      if (f.bobberMesh) f.bobberMesh.position.set(f.bobberPos.x, bobY, f.bobberPos.z);
      if (f.timer <= 0) {
        f.state = 'bite';
        f.biteWindow = 4.5;
        G.audio.step(true);
        G.particles.burst(f.bobberPos.x, WATER + 0.08, f.bobberPos.z, 0x99e6ff, 12, 3.2, 8, 0.55, 0.35);
        G.ui.toast('🐟 سمكة علقت بالسنارة! اضغط زر الهجوم للسحب الآن!');
      }
    } else if (f.state === 'bite') {
      f.biteWindow -= dt;
      const plungeY = WATER - 0.16 + Math.sin(now * 24) * 0.07;
      if (f.bobberMesh) f.bobberMesh.position.set(f.bobberPos.x, plungeY, f.bobberPos.z);
      if (Math.random() < dt * 7) {
        G.particles.burst(f.bobberPos.x, WATER + 0.06, f.bobberPos.z, 0xbbeeff, 3, 2.2, 6, 0.35, 0.22);
      }
      if (f.biteWindow <= 0) {
        f.state = 'waiting';
        f.timer = 2.6 + Math.random() * 3.0;
        G.ui.toast('🐟 أفلتت السمكة! انتظر السمكة التالية...');
      }
    }

    // Keep 3D fishing line taut from rod tip to bobber!
    if (f.linePosAttr && f.bobberMesh) {
      const tip = new THREE.Vector3(0.0, 0.72, -0.96);
      if (this.rig) {
        this.rig.updateMatrixWorld(false);
        tip.applyMatrix4(this.rig.matrixWorld);
      } else {
        tip.set(G.player.pos.x, G.player.pos.y + 1.5, G.player.pos.z);
      }
      const bp = f.bobberMesh.position;
      f.linePosAttr.setXYZ(0, tip.x, tip.y, tip.z);
      f.linePosAttr.setXYZ(1, bp.x, bp.y + 0.04, bp.z);
      f.linePosAttr.needsUpdate = true;
    }
  }
}
