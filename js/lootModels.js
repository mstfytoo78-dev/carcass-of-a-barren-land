// Full 3D Ground Loot Models for ALL 44 Items in «جيفة القحل» (v1.6.8)
// Every dropped weapon, tool, med, ammo, food, and material renders as a recognizable 3D model — ZERO plain squares!
import * as THREE from 'three';
import { buildWeaponMesh } from './weapons.js';
import { preloadWeaponGLB, isWeaponGLBLoaded } from './glb.js';

const GAME_WEAPON_IDS = new Set([
  'axe', 'hammer', 'pickaxe', 'fishing_rod', 'bat', 'spear', 'machete', 'bow',
  'pistol', 'flare_gun', 'shotgun', 'rifle', 'm4', 'm60', 'sniper',
]);

function buildDroppedGameWeapon(itemId) {
  const wrap = new THREE.Group();
  const wMesh = buildWeaponMesh(itemId, false);
  // Scale & center the exact player-held 3D/GLB weapon model so it looks identical to the weapon in your hands!
  const scaleMap = {
    pistol: 1.38,
    axe: 1.15,
    hammer: 1.12,
    pickaxe: 1.05,
    machete: 1.10,
    bat: 0.95,
    bow: 0.90,
    spear: 0.78,
    fishing_rod: 0.72,
    shotgun: 1.05,
    rifle: 1.08,
    m4: 1.08,
    m60: 1.04,
    sniper: 1.02,
  };
  const sc = scaleMap[itemId] || 1.05;
  wMesh.scale.setScalar(sc);
  const prepareMeshes = () => {
    wMesh.traverse((n) => {
      if (!n.isMesh) return;
      n.frustumCulled = false;
      n.visible = true;
      // Clone material so we never mutate 1P/3P weapon materials AND can brighten drops inside dark rooms!
      if (n.material && !n.userData._dropMatPrepared) {
        try {
          const m = n.material.clone();
          if (m.color) {
            m.emissive = m.color.clone();
            m.emissiveIntensity = 0.28;
          }
          if (m.metalness !== undefined && m.metalness > 0.42) m.metalness = 0.42;
          n.material = m;
          n.userData._dropMatPrepared = true;
          n.userData.clonedDropMat = true;
        } catch {}
      }
    });
  };
  const recenter = () => {
    try {
      prepareMeshes();
      // Detach temporarily so Box3().setFromObject() ALWAYS measures in pure LOCAL space (never world coords!)
      const prevParent = wMesh.parent;
      if (prevParent) prevParent.remove(wMesh);
      wMesh.position.set(0, 0, 0);
      wMesh.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wMesh);
      if (!box.isEmpty()) {
        const ctr = new THREE.Vector3();
        box.getCenter(ctr);
        wMesh.position.set(-ctr.x, -box.min.y + 0.05, -ctr.z);
      }
      if (prevParent) prevParent.add(wMesh);
    } catch {}
  };
  // Subtle showcase tilt so rifles, axe, hammer & tools read clearly from every angle
  if (itemId === 'axe' || itemId === 'hammer' || itemId === 'pickaxe' || itemId === 'bat' || itemId === 'machete') {
    wMesh.rotation.set(0.32, 0, 0.42);
  } else {
    wMesh.rotation.set(0, 0, 0.12);
  }
  recenter();
  if (!isWeaponGLBLoaded(itemId)) {
    preloadWeaponGLB(itemId).then((r) => { if (r) setTimeout(recenter, 20); }).catch(() => {});
  }
  wrap.add(wMesh);
  return wrap;
}

function mk(geo, color, opts = {}) {
  // Always include subtle self-illumination & capped metalness so resources/meds/ammo are 100% visible even inside dark rooms & caves!
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.45,
    metalness: opts.metalness !== undefined ? Math.min(opts.metalness, 0.38) : 0.18,
    emissive: opts.emissive !== undefined ? opts.emissive : color,
    emissiveIntensity: opts.emissiveIntensity !== undefined ? Math.max(opts.emissiveIntensity, 0.30) : 0.30,
    transparent: !!opts.transparent,
    opacity: opts.opacity !== undefined ? opts.opacity : 1,
  });
  const m = new THREE.Mesh(geo, mat);
  if (opts.x) m.position.x = opts.x;
  if (opts.y) m.position.y = opts.y;
  if (opts.z) m.position.z = opts.z;
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = true;
  m.frustumCulled = false;
  return m;
}

export function buildLootModel(itemId) {
  if (GAME_WEAPON_IDS.has(itemId)) {
    return buildDroppedGameWeapon(itemId);
  }
  const g = new THREE.Group();

  switch (itemId) {
    // ===== FIREARMS =====
    case 'pistol': {
      g.add(
        mk(new THREE.BoxGeometry(0.06, 0.08, 0.28), 0x262c34, { y: 0.12, metalness: 0.72, roughness: 0.3 }), // slide
        mk(new THREE.BoxGeometry(0.055, 0.14, 0.08), 0x1a1e24, { y: 0.03, z: -0.08, rx: 0.28 }), // grip
        mk(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 8), 0x11151a, { y: 0.12, z: 0.16, rx: Math.PI / 2, metalness: 0.85 }) // barrel tip
      );
      g.scale.setScalar(1.35);
      break;
    }
    case 'shotgun': {
      g.add(
        mk(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), 0x242a32, { y: 0.12, z: 0.14, rx: Math.PI / 2, metalness: 0.8 }), // barrel
        mk(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), 0x333a44, { y: 0.08, z: 0.09, rx: Math.PI / 2, metalness: 0.7 }), // tube
        mk(new THREE.BoxGeometry(0.07, 0.07, 0.18), 0x7c4a26, { y: 0.08, z: 0.12, roughness: 0.75 }), // pump grip
        mk(new THREE.BoxGeometry(0.075, 0.10, 0.22), 0x22262c, { y: 0.10, z: -0.06, metalness: 0.6 }), // receiver
        mk(new THREE.BoxGeometry(0.065, 0.11, 0.26), 0x6e3f1f, { y: 0.06, z: -0.26, rx: 0.14, roughness: 0.78 }) // wood stock
      );
      g.scale.setScalar(1.15);
      break;
    }
    case 'rifle': { // AKM
      g.add(
        mk(new THREE.BoxGeometry(0.07, 0.10, 0.28), 0x22272e, { y: 0.12, z: -0.02, metalness: 0.7 }), // receiver
        mk(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 8), 0x1c2128, { y: 0.13, z: 0.28, rx: Math.PI / 2, metalness: 0.85 }), // barrel
        mk(new THREE.BoxGeometry(0.065, 0.07, 0.22), 0x8b4c24, { y: 0.11, z: 0.20, roughness: 0.72 }), // wood handguard
        mk(new THREE.BoxGeometry(0.06, 0.11, 0.26), 0x7a421e, { y: 0.09, z: -0.26, rx: 0.1, roughness: 0.75 }), // wood stock
        mk(new THREE.BoxGeometry(0.048, 0.18, 0.075), 0x9b5523, { y: -0.01, z: 0.06, rx: -0.32 }), // curved AK mag
        mk(new THREE.BoxGeometry(0.045, 0.11, 0.06), 0x4b2a14, { y: 0.03, z: -0.10, rx: 0.26 }) // grip
      );
      g.scale.setScalar(1.12);
      break;
    }
    case 'm4': {
      g.add(
        mk(new THREE.BoxGeometry(0.072, 0.10, 0.28), 0x1e242c, { y: 0.12, z: 0.0, metalness: 0.75 }), // receiver
        mk(new THREE.CylinderGeometry(0.017, 0.017, 0.48, 8), 0x151a20, { y: 0.13, z: 0.30, rx: Math.PI / 2, metalness: 0.88 }), // barrel
        mk(new THREE.BoxGeometry(0.068, 0.072, 0.24), 0x2c3440, { y: 0.12, z: 0.22, metalness: 0.65 }), // tactical rail
        mk(new THREE.BoxGeometry(0.06, 0.12, 0.22), 0x222831, { y: 0.10, z: -0.24 }), // stock
        mk(new THREE.BoxGeometry(0.046, 0.17, 0.07), 0x2f3742, { y: -0.01, z: 0.05, rx: -0.18, metalness: 0.6 }), // mag
        mk(new THREE.BoxGeometry(0.048, 0.06, 0.09), 0x11161d, { y: 0.20, z: 0.02, emissive: 0x22d3ee, emissiveIntensity: 0.35 }) // holo sight
      );
      g.scale.setScalar(1.12);
      break;
    }
    case 'm60': { // PKM
      g.add(
        mk(new THREE.BoxGeometry(0.095, 0.12, 0.36), 0x262d35, { y: 0.13, z: 0.0, metalness: 0.78 }), // heavy body
        mk(new THREE.CylinderGeometry(0.022, 0.024, 0.54, 8), 0x191e24, { y: 0.14, z: 0.36, rx: Math.PI / 2, metalness: 0.9 }), // heavy barrel
        mk(new THREE.BoxGeometry(0.14, 0.14, 0.16), 0x3b5932, { x: 0.02, y: 0.01, z: 0.04, roughness: 0.65 }), // green ammo box
        mk(new THREE.BoxGeometry(0.075, 0.12, 0.24), 0x6b3e1e, { y: 0.10, z: -0.28 }), // stock
        mk(new THREE.CylinderGeometry(0.01, 0.01, 0.20, 6), 0x1a1e24, { x: -0.06, y: 0.03, z: 0.34, rz: 0.35 }), // bipod L
        mk(new THREE.CylinderGeometry(0.01, 0.01, 0.20, 6), 0x1a1e24, { x: 0.06, y: 0.03, z: 0.34, rz: -0.35 }) // bipod R
      );
      g.scale.setScalar(1.08);
      break;
    }
    case 'sniper': {
      g.add(
        mk(new THREE.BoxGeometry(0.07, 0.095, 0.32), 0x263228, { y: 0.11, z: -0.02, metalness: 0.55 }), // olive body
        mk(new THREE.CylinderGeometry(0.016, 0.02, 0.62, 8), 0x171c22, { y: 0.12, z: 0.36, rx: Math.PI / 2, metalness: 0.9 }), // long barrel
        mk(new THREE.BoxGeometry(0.062, 0.11, 0.28), 0x2c3b2e, { y: 0.09, z: -0.28 }), // precision stock
        mk(new THREE.CylinderGeometry(0.028, 0.024, 0.26, 10), 0x11151b, { y: 0.20, z: 0.03, rx: Math.PI / 2, metalness: 0.85 }), // scope tube
        mk(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10), 0x38bdf8, { y: 0.20, z: 0.16, rx: Math.PI / 2, emissive: 0x38bdf8, emissiveIntensity: 0.5 }), // scope lens
        mk(new THREE.BoxGeometry(0.045, 0.12, 0.08), 0x1b2026, { y: 0.01, z: 0.04 }) // sniper mag
      );
      g.scale.setScalar(1.1);
      break;
    }
    case 'bow': {
      g.add(
        mk(new THREE.TorusGeometry(0.28, 0.022, 8, 18, Math.PI), 0x8b5a2b, { y: 0.16, rz: Math.PI / 2, roughness: 0.72 }), // curved bow
        mk(new THREE.CylinderGeometry(0.005, 0.005, 0.54, 6), 0xe2e8f0, { x: -0.02, y: 0.16 }), // string
        mk(new THREE.CylinderGeometry(0.01, 0.01, 0.44, 6), 0x9c6a38, { x: 0.12, y: 0.16, rz: Math.PI / 2 }) // arrow
      );
      break;
    }

    // ===== MELEE & TOOLS =====
    case 'axe': {
      g.add(
        mk(new THREE.CylinderGeometry(0.022, 0.026, 0.56, 8), 0x8b5a2b, { y: 0.14, rz: 0.55, roughness: 0.75 }), // wooden handle
        mk(new THREE.BoxGeometry(0.18, 0.14, 0.04), 0x94a3b8, { x: -0.14, y: 0.30, rz: 0.55, metalness: 0.85, roughness: 0.25 }), // steel head
        mk(new THREE.BoxGeometry(0.03, 0.15, 0.025), 0xe2e8f0, { x: -0.22, y: 0.34, rz: 0.55, metalness: 0.95, roughness: 0.15 }) // sharp edge
      );
      break;
    }
    case 'pickaxe': {
      g.add(
        mk(new THREE.CylinderGeometry(0.022, 0.025, 0.58, 8), 0x8b5a2b, { y: 0.14, rz: 0.45, roughness: 0.78 }), // handle
        mk(new THREE.BoxGeometry(0.38, 0.06, 0.05), 0x64748b, { x: -0.10, y: 0.34, rz: 0.45, metalness: 0.82, roughness: 0.3 }), // cross pick head
        mk(new THREE.ConeGeometry(0.032, 0.12, 6), 0xcbd5e1, { x: -0.29, y: 0.26, rz: 1.9, metalness: 0.9 }), // tip L
        mk(new THREE.ConeGeometry(0.032, 0.12, 6), 0xcbd5e1, { x: 0.09, y: 0.42, rz: -1.1, metalness: 0.9 }) // tip R
      );
      break;
    }
    case 'hammer': {
      g.add(
        mk(new THREE.CylinderGeometry(0.022, 0.026, 0.48, 8), 0x9a6230, { y: 0.12, rz: 0.42, roughness: 0.72 }), // handle
        mk(new THREE.BoxGeometry(0.22, 0.09, 0.085), 0x475569, { x: -0.09, y: 0.30, rz: 0.42, metalness: 0.88, roughness: 0.25 }), // hammer head
        mk(new THREE.BoxGeometry(0.06, 0.095, 0.09), 0x94a3b8, { x: -0.19, y: 0.26, rz: 0.42, metalness: 0.92 }) // striking face
      );
      break;
    }
    case 'machete': {
      g.add(
        mk(new THREE.CylinderGeometry(0.022, 0.024, 0.18, 8), 0x2c221b, { x: 0.16, y: 0.08, rz: 1.05 }), // grip
        mk(new THREE.BoxGeometry(0.03, 0.10, 0.045), 0x475569, { x: 0.08, y: 0.12, rz: 1.05, metalness: 0.8 }), // guard
        mk(new THREE.BoxGeometry(0.42, 0.075, 0.016), 0xcbd5e1, { x: -0.12, y: 0.23, rz: 0.48, metalness: 0.92, roughness: 0.18 }) // curved steel blade
      );
      break;
    }
    case 'spear': {
      g.add(
        mk(new THREE.CylinderGeometry(0.018, 0.02, 0.76, 8), 0x8b5a2b, { y: 0.16, rz: 1.15 }), // shaft
        mk(new THREE.ConeGeometry(0.045, 0.18, 6), 0xcbd5e1, { x: -0.36, y: 0.32, rz: 1.15, metalness: 0.9 }) // spearhead
      );
      break;
    }
    case 'bat': {
      g.add(
        mk(new THREE.CylinderGeometry(0.042, 0.020, 0.62, 10), 0xb88044, { y: 0.16, rz: 0.85, roughness: 0.6 }), // bat body
        mk(new THREE.CylinderGeometry(0.023, 0.022, 0.16, 10), 0x1f2937, { x: 0.18, y: 0.04, rz: 0.85 }) // tape grip
      );
      break;
    }
    case 'fishing_rod': {
      g.add(
        mk(new THREE.CylinderGeometry(0.008, 0.022, 0.74, 8), 0x7c4a26, { y: 0.20, rz: 0.95 }), // rod
        mk(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), 0x94a3b8, { x: 0.18, y: 0.08, rx: Math.PI / 2, metalness: 0.85 }) // reel
      );
      break;
    }

    // ===== MEDS =====
    case 'medkit': {
      g.add(
        mk(new THREE.BoxGeometry(0.32, 0.22, 0.14), 0xf8fafc, { y: 0.13, roughness: 0.35 }), // white case
        mk(new THREE.BoxGeometry(0.14, 0.045, 0.155), 0xef4444, { y: 0.13, emissive: 0xef4444, emissiveIntensity: 0.25 }), // red cross H
        mk(new THREE.BoxGeometry(0.045, 0.14, 0.155), 0xef4444, { y: 0.13, emissive: 0xef4444, emissiveIntensity: 0.25 }), // red cross V
        mk(new THREE.TorusGeometry(0.055, 0.014, 6, 12, Math.PI), 0x334155, { y: 0.24 }) // handle
      );
      break;
    }
    case 'bandage': {
      g.add(
        mk(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 14), 0xf1f5f9, { y: 0.10, rx: Math.PI / 2, roughness: 0.75 }), // gauze roll
        mk(new THREE.CylinderGeometry(0.088, 0.088, 0.045, 14), 0xef4444, { y: 0.10, rx: Math.PI / 2 }), // red band
        mk(new THREE.CylinderGeometry(0.032, 0.032, 0.165, 10), 0x94a3b8, { y: 0.10, rx: Math.PI / 2 }) // core
      );
      break;
    }

    // ===== AMMO (3D Brass Cartridges / Shotgun Shells / Arrows) =====
    case 'ammo_shell': {
      const offs = [[-0.06, -0.04], [0.06, -0.04], [0, 0.06]];
      for (const [ox, oz] of offs) {
        g.add(
          mk(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 10), 0xdc2626, { x: ox, y: 0.11, z: oz, roughness: 0.4 }), // red hull
          mk(new THREE.CylinderGeometry(0.034, 0.034, 0.045, 10), 0xf59e0b, { x: ox, y: 0.03, z: oz, metalness: 0.88 }) // brass base
        );
      }
      break;
    }
    case 'ammo_9mm':
    case 'ammo_556':
    case 'ammo_762':
    case 'ammo_sniper': {
      const isBig = itemId === 'ammo_sniper' || itemId === 'ammo_762';
      const h = isBig ? 0.18 : 0.12;
      const r = isBig ? 0.026 : 0.022;
      const offs = [[-0.06, -0.04], [0.06, -0.04], [0, 0.055], [-0.06, 0.06], [0.06, 0.06]];
      for (const [ox, oz] of offs) {
        g.add(
          mk(new THREE.CylinderGeometry(r, r, h, 8), 0xd97706, { x: ox, y: h * 0.5 + 0.02, z: oz, metalness: 0.88, roughness: 0.25 }), // brass casing
          mk(new THREE.ConeGeometry(r * 0.92, h * 0.52, 8), 0xb45309, { x: ox, y: h + h * 0.26 + 0.02, z: oz, metalness: 0.85, roughness: 0.2 }) // copper bullet tip
        );
      }
      break;
    }
    case 'arrow': {
      for (let i = -1; i <= 1; i++) {
        g.add(
          mk(new THREE.CylinderGeometry(0.01, 0.01, 0.48, 6), 0x9c6a38, { x: i * 0.04, y: 0.14, rz: 1.25 }),
          mk(new THREE.ConeGeometry(0.024, 0.08, 6), 0xcbd5e1, { x: i * 0.04 - 0.22, y: 0.22, rz: 1.25, metalness: 0.9 }),
          mk(new THREE.BoxGeometry(0.07, 0.04, 0.01), 0xef4444, { x: i * 0.04 + 0.20, y: 0.07, rz: 1.25 })
        );
      }
      break;
    }

    // ===== FOOD & WATER =====
    case 'water_bottle': {
      g.add(
        mk(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 12), 0x38bdf8, { y: 0.14, transparent: true, opacity: 0.82, roughness: 0.15 }),
        mk(new THREE.CylinderGeometry(0.028, 0.055, 0.06, 12), 0x7dd3fc, { y: 0.28, transparent: true, opacity: 0.85 }),
        mk(new THREE.CylinderGeometry(0.032, 0.032, 0.035, 10), 0xf8fafc, { y: 0.32 }) // cap
      );
      break;
    }
    case 'soda': {
      g.add(
        mk(new THREE.CylinderGeometry(0.058, 0.058, 0.20, 12), 0xef4444, { y: 0.12, metalness: 0.55, roughness: 0.25 }),
        mk(new THREE.CylinderGeometry(0.056, 0.056, 0.02, 12), 0xe2e8f0, { y: 0.22, metalness: 0.88 })
      );
      break;
    }
    case 'canned': {
      g.add(
        mk(new THREE.CylinderGeometry(0.078, 0.078, 0.15, 12), 0x94a3b8, { y: 0.10, metalness: 0.72, roughness: 0.3 }),
        mk(new THREE.CylinderGeometry(0.080, 0.080, 0.09, 12), 0xf97316, { y: 0.10 }) // label
      );
      break;
    }
    case 'raw_fish':
    case 'cooked_fish': {
      const col = itemId === 'cooked_fish' ? 0xc26d2d : 0x60a5fa;
      g.add(
        mk(new THREE.SphereGeometry(0.11, 10, 8), col, { y: 0.12, rx: 0, ry: 0, rz: 0 }),
        mk(new THREE.ConeGeometry(0.085, 0.14, 5), col, { x: -0.15, y: 0.12, rz: -Math.PI / 2 }) // tail
      );
      g.children[0].scale.set(1.5, 0.72, 0.55);
      break;
    }
    case 'berries': {
      const bPos = [[-0.05, 0.09, -0.04], [0.05, 0.09, -0.03], [0, 0.10, 0.05], [-0.02, 0.14, 0], [0.04, 0.13, 0.03]];
      for (const [bx, by, bz] of bPos) {
        g.add(mk(new THREE.SphereGeometry(0.048, 8, 8), 0xa855f7, { x: bx, y: by, z: bz, roughness: 0.3 }));
      }
      g.add(mk(new THREE.CylinderGeometry(0.12, 0.12, 0.015, 7), 0x22c55e, { y: 0.04 })); // green leaf base
      break;
    }

    // ===== MATERIALS & RESOURCES =====
    case 'wood': {
      const logGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.36, 8);
      g.add(
        mk(logGeo, 0x7c4a26, { x: -0.06, y: 0.07, rz: Math.PI / 2, roughness: 0.85 }),
        mk(logGeo, 0x6b3e1e, { x: 0.06, y: 0.07, rz: Math.PI / 2, roughness: 0.85 }),
        mk(logGeo, 0x8b5a2b, { x: 0, y: 0.15, rz: Math.PI / 2, roughness: 0.82 })
      );
      break;
    }
    case 'stone': {
      g.add(
        mk(new THREE.DodecahedronGeometry(0.11, 0), 0x7b8794, { x: -0.05, y: 0.10, roughness: 0.9 }),
        mk(new THREE.DodecahedronGeometry(0.085, 0), 0x9aa5b1, { x: 0.08, y: 0.08, z: 0.05, roughness: 0.88 }),
        mk(new THREE.DodecahedronGeometry(0.07, 0), 0x616e7c, { x: 0.02, y: 0.15, z: -0.04, roughness: 0.92 })
      );
      break;
    }
    case 'iron':
    case 'scrap': {
      const barGeo = new THREE.BoxGeometry(0.24, 0.065, 0.095);
      g.add(
        mk(barGeo, 0x94a3b8, { y: 0.06, z: -0.055, metalness: 0.88, roughness: 0.26 }),
        mk(barGeo, 0x64748b, { y: 0.06, z: 0.055, metalness: 0.85, roughness: 0.3 }),
        mk(barGeo, 0xcbd5e1, { y: 0.13, ry: 0.18, metalness: 0.92, roughness: 0.2 })
      );
      break;
    }
    case 'gold': {
      const barGeo = new THREE.BoxGeometry(0.24, 0.068, 0.095);
      g.add(
        mk(barGeo, 0xf59e0b, { y: 0.06, z: -0.055, metalness: 0.92, roughness: 0.18, emissive: 0xb45309, emissiveIntensity: 0.25 }),
        mk(barGeo, 0xfbbf24, { y: 0.06, z: 0.055, metalness: 0.92, roughness: 0.18, emissive: 0xb45309, emissiveIntensity: 0.25 }),
        mk(barGeo, 0xfde047, { y: 0.13, ry: 0.15, metalness: 0.95, roughness: 0.14, emissive: 0xd97706, emissiveIntensity: 0.3 })
      );
      break;
    }
    case 'coal': {
      g.add(
        mk(new THREE.DodecahedronGeometry(0.10, 0), 0x1e293b, { x: -0.04, y: 0.10, roughness: 0.45, metalness: 0.35 }),
        mk(new THREE.DodecahedronGeometry(0.08, 0), 0x0f172a, { x: 0.07, y: 0.08, z: 0.04, roughness: 0.4, metalness: 0.4 })
      );
      break;
    }
    case 'fiber': {
      g.add(
        mk(new THREE.TorusGeometry(0.11, 0.036, 8, 16), 0xc29b61, { y: 0.06, rx: Math.PI / 2, roughness: 0.88 }),
        mk(new THREE.TorusGeometry(0.095, 0.032, 8, 16), 0xb08950, { y: 0.12, rx: Math.PI / 2, roughness: 0.88 })
      );
      break;
    }
    case 'cloth': {
      g.add(
        mk(new THREE.BoxGeometry(0.26, 0.045, 0.20), 0xe2e8f0, { y: 0.05, roughness: 0.85 }),
        mk(new THREE.BoxGeometry(0.24, 0.045, 0.18), 0xcbd5e1, { y: 0.10, ry: 0.15, roughness: 0.85 })
      );
      break;
    }
    case 'fuel': { // Classic Red Jerrycan
      g.add(
        mk(new THREE.BoxGeometry(0.22, 0.28, 0.13), 0xdc2626, { y: 0.15, roughness: 0.4, metalness: 0.3 }), // tank
        mk(new THREE.BoxGeometry(0.12, 0.04, 0.04), 0x991b1b, { x: -0.03, y: 0.31 }), // handle
        mk(new THREE.CylinderGeometry(0.022, 0.028, 0.08, 8), 0xfacc15, { x: 0.07, y: 0.31, rz: -0.35 }) // spout
      );
      break;
    }
    case 'repair_kit': { // Red Toolbox + Wrench
      g.add(
        mk(new THREE.BoxGeometry(0.32, 0.18, 0.16), 0xdc2626, { y: 0.10, metalness: 0.45, roughness: 0.35 }),
        mk(new THREE.BoxGeometry(0.14, 0.03, 0.03), 0xe2e8f0, { y: 0.21, metalness: 0.85 }), // handle
        mk(new THREE.BoxGeometry(0.24, 0.025, 0.04), 0xcbd5e1, { y: 0.20, z: 0.05, ry: 0.25, metalness: 0.9 }) // wrench
      );
      break;
    }

    // ===== PLACEABLES =====
    case 'workbench': {
      g.add(
        mk(new THREE.BoxGeometry(0.34, 0.05, 0.24), 0x8b5a2b, { y: 0.22 }),
        mk(new THREE.BoxGeometry(0.04, 0.20, 0.04), 0x6b3e1e, { x: -0.14, y: 0.10, z: -0.09 }),
        mk(new THREE.BoxGeometry(0.04, 0.20, 0.04), 0x6b3e1e, { x: 0.14, y: 0.10, z: -0.09 }),
        mk(new THREE.BoxGeometry(0.04, 0.20, 0.04), 0x6b3e1e, { x: -0.14, y: 0.10, z: 0.09 }),
        mk(new THREE.BoxGeometry(0.04, 0.20, 0.04), 0x6b3e1e, { x: 0.14, y: 0.10, z: 0.09 })
      );
      break;
    }
    case 'campfire': {
      g.add(
        mk(new THREE.CylinderGeometry(0.035, 0.035, 0.30, 6), 0x6b3e1e, { y: 0.06, rx: Math.PI / 2, ry: 0.6 }),
        mk(new THREE.CylinderGeometry(0.035, 0.035, 0.30, 6), 0x7c4a26, { y: 0.06, rx: Math.PI / 2, ry: -0.6 }),
        mk(new THREE.ConeGeometry(0.075, 0.16, 6), 0xf97316, { y: 0.13, emissive: 0xf97316, emissiveIntensity: 0.8 })
      );
      break;
    }
    case 'wall':
    case 'spikes':
    case 'torch_post': {
      g.add(
        mk(new THREE.CylinderGeometry(0.035, 0.04, 0.34, 7), 0x7c4a26, { y: 0.17 }),
        mk(new THREE.ConeGeometry(0.055, 0.11, 6), itemId === 'torch_post' ? 0xfacc15 : 0x9a6230, { y: 0.36, emissive: itemId === 'torch_post' ? 0xf97316 : 0x000000, emissiveIntensity: 0.7 })
      );
      break;
    }

    case 'wool': {
      for (const [x, y, z] of [[0, 0.1, 0], [-0.09, 0.09, 0.05], [0.09, 0.09, -0.04], [0.02, 0.2, 0.02]]) {
        g.add(mk(new THREE.SphereGeometry(0.1, 8, 6), 0xf1ede2, { x, y, z, roughness: 0.95 }));
      }
      break;
    }
    case 'leather': {
      g.add(mk(new THREE.BoxGeometry(0.26, 0.025, 0.2), 0x8b5a2b, { y: 0.05, roughness: 0.9 }));
      g.add(mk(new THREE.BoxGeometry(0.2, 0.025, 0.14), 0xa06a34, { y: 0.075, ry: 0.4, roughness: 0.9 }));
      break;
    }
    case 'raw_meat':
    case 'cooked_meat': {
      const meat = itemId === 'cooked_meat' ? 0x8a4b22 : 0xc2414b;
      g.add(
        mk(new THREE.SphereGeometry(0.13, 10, 8), meat, { y: 0.13, roughness: 0.6 }),
        mk(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6), 0xf3ead6, { x: 0.12, y: 0.16, rz: Math.PI / 3 })
      );
      g.children[0].scale.set(1.25, 0.85, 0.95);
      break;
    }
    case 'bed': {
      g.add(
        mk(new THREE.BoxGeometry(0.34, 0.08, 0.2), 0x6b4423, { y: 0.06 }),
        mk(new THREE.BoxGeometry(0.32, 0.06, 0.18), 0xe9e4d8, { y: 0.12 }),
        mk(new THREE.BoxGeometry(0.1, 0.05, 0.16), 0xf5f1e6, { x: -0.1, y: 0.17 })
      );
      break;
    }
    case 'flare_ammo': {
      g.add(mk(new THREE.BoxGeometry(0.20, 0.12, 0.14), 0xd97706, { y: 0.06, roughness: 0.5, metalness: 0.2 }));
      for (const sx of [-0.05, 0.05]) {
        g.add(
          mk(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 10), 0xef4444, { x: sx, y: 0.14, rx: Math.PI / 2, roughness: 0.35, metalness: 0.15 }),
          mk(new THREE.CylinderGeometry(0.026, 0.026, 0.032, 10), 0xeab308, { x: sx, y: 0.14, z: 0.065, rx: Math.PI / 2, roughness: 0.28, metalness: 0.78 })
        );
      }
      break;
    }
    case 'turret': {
      g.add(
        mk(new THREE.CylinderGeometry(0.11, 0.15, 0.14, 8), 0x334155, { y: 0.08 }),
        mk(new THREE.BoxGeometry(0.16, 0.12, 0.18), 0x475569, { y: 0.20 }),
        mk(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8), 0x1e293b, { y: 0.21, z: 0.16, rx: Math.PI / 2 }),
        mk(new THREE.SphereGeometry(0.032, 8, 8), 0xef4444, { y: 0.28, emissive: 0xef4444, emissiveIntensity: 0.9 })
      );
      break;
    }
    case 'landmine': {
      g.add(
        mk(new THREE.CylinderGeometry(0.15, 0.17, 0.07, 12), 0x3f4f3a, { y: 0.04 }),
        mk(new THREE.CylinderGeometry(0.055, 0.065, 0.03, 10), 0xef4444, { y: 0.09, emissive: 0xef4444, emissiveIntensity: 0.9 })
      );
      break;
    }
    default: {
      // Fallback sculpted supply satchel (never a plain cube)
      g.add(
        mk(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10), 0x64748b, { y: 0.10 }),
        mk(new THREE.SphereGeometry(0.11, 10, 8), 0x94a3b8, { y: 0.19 })
      );
      break;
    }
  }

  g.scale.multiplyScalar(1.45);
  const outer = new THREE.Group();
  outer.add(g);
  return outer;
}
