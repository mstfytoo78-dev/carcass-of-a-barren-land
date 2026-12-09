import * as THREE from 'three';
import { ITEMS } from './items.js';
import { part, mergeGeometries, rayCollider2D } from './utils.js';
import { preloadHatchet, cloneAlignedHatchet } from './glb.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

export function buildWeaponMesh(id, withHands = false) {
  const skin = 0xd2a37e, sleeve = 0x3b4f3a, glove = 0x202328, knuckle = 0x525a64;
  const wood = 0x6f4a2b, steel = 0x8f969c, dark = 0x222528, grip = 0x2d241e;
  const P = [];
  // Sculpted 1st-person fingerless tactical glove with 4 curled fingers + visible skin fingertips + thumb!
  const addHand = (x, y, z, rx = 0, ry = 0, rz = 0, side = 1) => {
    const cY = Math.cos(ry), sY = Math.sin(ry);
    const addLocal = (w, h, d, col, lx, ly, lz, lrx = 0, lry = 0, lrz = 0) => {
      const wx = x + lx * cY + lz * sY;
      const wz = z - lx * sY + lz * cY;
      P.push(box(w, h, d, col, { x: wx, y: y + ly, z: wz, rx: rx + lrx, ry: ry + lry, rz: rz + lrz }));
    };
    // Armored glove back & wrist cuff
    addLocal(0.068, 0.056, 0.066, glove, 0, -0.004, 0.012);
    addLocal(0.072, 0.020, 0.022, knuckle, 0, 0.020, -0.008);
    // 4 curled fingers with visible skin fingertips gripping the weapon tightly!
    for (let i = 0; i < 4; i++) {
      const fy = 0.022 - i * 0.017;
      addLocal(0.022, 0.014, 0.032, glove, -side * 0.026, fy, -0.022, 0, side * 0.25, 0);
      addLocal(0.028, 0.013, 0.018, skin,  -side * 0.010, fy, -0.036, 0, -side * 0.35, 0);
    }
    // Opposing thumb with skin thumbtip locking the top/side of the grip!
    addLocal(0.022, 0.020, 0.032, glove, side * 0.028, 0.022, -0.008, -0.2, -side * 0.3, 0);
    addLocal(0.020, 0.018, 0.028, skin,  side * 0.014, 0.030, -0.028, -0.35, -side * 0.6, 0);
  };
  const addForearm = (x, y, z, rx = 0, ry = 0, rz = 0, len = 0.28) => {
    P.push(box(0.084, 0.084, len, sleeve, { x, y, z, rx, ry, rz }));
  };

  if (id === 'hands') {
    if (withHands) {
      // Raised dual fists + forearms in combat stance
      addHand(0.04, -0.02, -0.1, 0.15, -0.15, 0, 1);
      addForearm(0.09, -0.09, 0.12, 0.22, -0.18, 0, 0.34);
      addHand(-0.48, -0.05, -0.14, 0.18, 0.22, 0, -1);
      addForearm(-0.56, -0.12, 0.08, 0.24, 0.24, 0, 0.34);
    } else {
      return new THREE.Group();
    }
  } else if (id === 'axe') {
    // Real high-detail 3D Camping Hatchet (assets/camping-hatchet.glb) with full PBR diffuse/ORM/normal maps!
    const grp = new THREE.Group();
    grp.name = 'weapon_axe_group';
    if (withHands) {
      addHand(0, -0.08, 0.02, 0.1, 0, 0, 1);
      addForearm(0.06, -0.16, 0.22, 0.25, -0.22, 0, 0.34);
      const handMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.2 });
      const handMesh = new THREE.Mesh(mergeGeometries(P), handMat);
      grp.add(handMesh);
    }
    const readyHatchet = cloneAlignedHatchet();
    if (readyHatchet) {
      grp.add(readyHatchet);
    } else {
      // Minimal placeholder only for the few ms while camping-hatchet.glb loads, then hot-swaps seamlessly!
      const fbParts = [
        part(new THREE.CylinderGeometry(0.021, 0.025, 0.62, 6), wood, { y: 0.12 }),
        box(0.038, 0.16, 0.20, steel, { y: 0.36, z: -0.08 }),
      ];
      const fbMesh = new THREE.Mesh(
        mergeGeometries(fbParts),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 })
      );
      fbMesh.name = 'axe_fallback';
      fbMesh.castShadow = true;
      grp.add(fbMesh);
      preloadHatchet().then((tpl) => {
        if (!tpl) return;
        const real = cloneAlignedHatchet(tpl);
        if (!real) return;
        grp.remove(fbMesh);
        try { fbMesh.geometry.dispose(); fbMesh.material.dispose(); } catch {}
        grp.add(real);
      });
    }
    return grp;
  } else if (id === 'hammer') {
    // Detailed Free-Build Construction Hammer (handle + forged steel head + claw + grip)
    P.push(part(new THREE.CylinderGeometry(0.02, 0.024, 0.56, 6), wood, { y: 0.1 }));
    P.push(box(0.068, 0.072, 0.22, steel, { y: 0.36, z: -0.02 }));
    P.push(box(0.074, 0.076, 0.055, 0xc2cbd2, { y: 0.36, z: -0.12 })); // striking face
    P.push(box(0.046, 0.032, 0.09, 0x6c737a, { y: 0.34, z: 0.11, rx: -0.35 })); // claw
    if (withHands) {
      addHand(0, -0.07, 0.02, 0.1, 0, 0, 1);
      addForearm(0.06, -0.15, 0.22, 0.25, -0.22, 0, 0.34);
    }
  } else if (id === 'pickaxe') {
    P.push(part(new THREE.CylinderGeometry(0.022, 0.026, 0.65, 6), wood, { y: 0.12 }));
    P.push(box(0.05, 0.06, 0.42, steel, { y: 0.4, rx: 0.12 }));
    if (withHands) {
      addHand(0, -0.08, 0.02, 0.1, 0, 0, 1);
      addForearm(0.06, -0.16, 0.22, 0.25, -0.22, 0, 0.34);
    }
  } else if (id === 'bat') {
    P.push(part(new THREE.CylinderGeometry(0.042, 0.02, 0.72, 8), 0x8a6036, { y: 0.22 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 8), dark, { y: -0.08 }));
    if (withHands) {
      addHand(0, -0.06, 0.02, 0, 0, 0, 1);
      addHand(-0.02, -0.14, 0.02, 0, 0, 0, -1);
      addForearm(0.06, -0.15, 0.22, 0.24, -0.2, 0, 0.34);
    }
  } else if (id === 'spear') {
    P.push(part(new THREE.CylinderGeometry(0.018, 0.02, 1.1, 6), wood, { y: 0.1, rx: -1.1 }));
    P.push(part(new THREE.ConeGeometry(0.045, 0.24, 5), steel, { y: 0.37, z: -0.56, rx: -1.1 }));
    if (withHands) {
      addHand(0.01, -0.02, 0.08, -0.3, 0, 0, 1);
      addForearm(0.08, -0.11, 0.26, 0.22, -0.25, 0, 0.32);
      addHand(-0.04, 0.12, -0.22, -0.2, 0.25, 0, -1);
      addForearm(-0.26, 0.02, -0.05, 0.15, 0.65, 0, 0.32);
    }
  } else if (id === 'machete') {
    P.push(box(0.03, 0.16, 0.04, grip, { y: -0.02 }));
    P.push(box(0.018, 0.46, 0.075, steel, { y: 0.28, z: -0.015 }));
    P.push(box(0.012, 0.44, 0.02, 0xd8dfe6, { y: 0.28, z: -0.05 }));
    if (withHands) {
      addHand(0, -0.03, 0.02, 0, 0, 0, 1);
      addForearm(0.06, -0.12, 0.22, 0.22, -0.2, 0, 0.34);
    }
  } else if (id === 'bow') {
    P.push(box(0.035, 0.38, 0.04, wood, { y: 0.12 }));
    P.push(box(0.03, 0.32, 0.035, wood, { y: 0.42, z: 0.08, rx: 0.5 }));
    P.push(box(0.03, 0.32, 0.035, wood, { y: -0.18, z: 0.08, rx: -0.5 }));
    P.push(box(0.008, 0.84, 0.008, 0xd8d0b8, { y: 0.12, z: 0.16 }));
    P.push(part(new THREE.CylinderGeometry(0.01, 0.01, 0.65, 5), 0x8b6b42, { x: 0.03, y: 0.14, z: -0.1, rx: Math.PI / 2 }));
    if (withHands) {
      addHand(-0.02, 0.1, 0.02, 0, 0, 0, -1); // grip hand on bow riser
      addForearm(-0.18, 0.0, 0.22, 0.18, 0.45, 0, 0.32);
      addHand(0.05, 0.14, 0.18, 0, 0, 0, 1); // draw hand on bowstring
      addForearm(0.16, 0.04, 0.36, 0.18, -0.35, 0, 0.3);
    }
  } else if (id === 'pistol') {
    P.push(box(0.048, 0.065, 0.26, dark, { y: 0.08, z: -0.08 }));
    P.push(box(0.042, 0.13, 0.065, grip, { y: -0.01, z: 0.02, rx: 0.22 }));
    P.push(box(0.02, 0.025, 0.02, 0xeeeeee, { y: 0.12, z: -0.19 }));
    if (withHands) {
      // Tactical two-handed pistol grip
      addHand(0.015, -0.01, 0.04, 0.15, -0.08, 0, 1);
      addForearm(0.09, -0.09, 0.24, 0.2, -0.26, 0, 0.34);
      addHand(-0.035, -0.02, 0.03, 0.15, 0.28, 0, -1);
      addForearm(-0.22, -0.11, 0.2, 0.2, 0.58, 0, 0.34);
    }
  } else if (id === 'shotgun') {
    P.push(box(0.06, 0.09, 0.32, wood, { y: 0.01, z: 0.18, rx: -0.12 }));
    P.push(box(0.062, 0.085, 0.26, dark, { y: 0.05, z: -0.06 }));
    P.push(part(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), dark, { y: 0.075, z: -0.38, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), 0x3b3d40, { y: 0.038, z: -0.32, rx: Math.PI / 2 }));
    P.push(box(0.065, 0.06, 0.16, wood, { y: 0.03, z: -0.32 }));
    if (withHands) {
      addHand(0.01, -0.02, 0.09, 0.1, 0, 0, 1);
      addForearm(0.09, -0.11, 0.27, 0.2, -0.22, 0, 0.32);
      addHand(-0.02, -0.01, -0.31, 0, 0.2, 0, -1); // pump-action forend hand
      addForearm(-0.24, -0.1, -0.12, 0.18, 0.65, 0, 0.34);
    }
  } else if (id === 'rifle') {
    P.push(box(0.055, 0.09, 0.28, wood, { y: 0.01, z: 0.22 }));
    P.push(box(0.058, 0.09, 0.3, dark, { y: 0.04, z: -0.04 }));
    P.push(box(0.045, 0.16, 0.065, dark, { y: -0.09, z: -0.12, rx: -0.25 }));
    P.push(box(0.04, 0.11, 0.05, grip, { y: -0.06, z: 0.06, rx: 0.25 }));
    P.push(box(0.058, 0.065, 0.2, wood, { y: 0.04, z: -0.27 }));
    P.push(part(new THREE.CylinderGeometry(0.015, 0.017, 0.36, 8), dark, { y: 0.055, z: -0.46, rx: Math.PI / 2 }));
    if (withHands) {
      addHand(0.01, -0.06, 0.07, 0, 0, 0, 1);
      addForearm(0.09, -0.14, 0.25, 0.2, -0.22, 0, 0.32);
      addHand(-0.02, 0.0, -0.27, 0, 0.25, 0, -1);
      addForearm(-0.24, -0.1, -0.08, 0.2, 0.68, 0, 0.34);
    }
  } else if (id === 'm4') {
    P.push(box(0.052, 0.088, 0.25, 0x26292e, { y: 0.02, z: 0.24 }));
    P.push(box(0.06, 0.09, 0.28, 0x1d2024, { y: 0.045, z: -0.02 }));
    P.push(box(0.042, 0.16, 0.06, 0x2a2e33, { y: -0.085, z: -0.09, rx: -0.12 }));
    P.push(box(0.038, 0.11, 0.048, dark, { y: -0.06, z: 0.07, rx: 0.28 }));
    P.push(box(0.062, 0.068, 0.25, 0x2d3138, { y: 0.048, z: -0.28 }));
    P.push(part(new THREE.CylinderGeometry(0.014, 0.015, 0.28, 8), dark, { y: 0.052, z: -0.5, rx: Math.PI / 2 }));
    P.push(box(0.042, 0.042, 0.085, 0x353940, { y: 0.11, z: -0.03 }));
    P.push(box(0.026, 0.024, 0.09, 0x33ddff, { y: 0.112, z: -0.03 }));
    if (withHands) {
      addHand(0.01, -0.06, 0.08, 0, 0, 0, 1);
      addForearm(0.09, -0.14, 0.26, 0.2, -0.22, 0, 0.32);
      addHand(-0.02, 0.01, -0.28, 0, 0.25, 0, -1);
      addForearm(-0.24, -0.09, -0.09, 0.18, 0.68, 0, 0.34);
    }
  } else if (id === 'm60') {
    P.push(box(0.075, 0.11, 0.28, 0x242729, { y: 0.02, z: 0.24 }));
    P.push(box(0.095, 0.115, 0.36, 0x202326, { y: 0.05, z: -0.04 }));
    P.push(box(0.11, 0.12, 0.14, 0x45522c, { x: -0.09, y: -0.03, z: -0.08 }));
    P.push(box(0.055, 0.025, 0.09, 0xd4a437, { x: -0.05, y: 0.055, z: -0.08 }));
    P.push(box(0.044, 0.11, 0.05, grip, { y: -0.06, z: 0.06, rx: 0.22 }));
    P.push(box(0.082, 0.082, 0.32, 0x34383d, { y: 0.055, z: -0.34 }));
    P.push(part(new THREE.CylinderGeometry(0.02, 0.022, 0.38, 8), dark, { y: 0.06, z: -0.6, rx: Math.PI / 2 }));
    P.push(box(0.02, 0.06, 0.14, 0x4a4e52, { y: 0.13, z: -0.18 }));
    if (withHands) {
      addHand(0.01, -0.06, 0.08, 0, 0, 0, 1);
      addForearm(0.1, -0.14, 0.27, 0.2, -0.22, 0, 0.32);
      addHand(-0.03, -0.01, -0.33, 0, 0.22, 0, -1);
      addForearm(-0.26, -0.11, -0.14, 0.2, 0.66, 0, 0.34);
    }
  } else if (id === 'sniper') {
    P.push(box(0.054, 0.095, 0.3, 0x3d4a35, { y: 0.015, z: 0.23 }));
    P.push(box(0.06, 0.085, 0.34, 0x3d4a35, { y: 0.042, z: -0.08 }));
    P.push(box(0.042, 0.11, 0.052, dark, { y: -0.06, z: 0.07, rx: 0.25 }));
    P.push(box(0.044, 0.1, 0.08, dark, { y: -0.04, z: -0.09 }));
    P.push(part(new THREE.CylinderGeometry(0.016, 0.019, 0.62, 8), dark, { y: 0.062, z: -0.48, rx: Math.PI / 2 }));
    P.push(box(0.02, 0.04, 0.02, dark, { y: 0.105, z: -0.02 }));
    P.push(box(0.02, 0.04, 0.02, dark, { y: 0.105, z: -0.14 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.022, 0.3, 10), 0x1a1d20, { y: 0.135, z: -0.08, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.03, 0.024, 0.08, 10), 0x1a1d20, { y: 0.135, z: -0.24, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 10), 0x2288bb, { y: 0.135, z: -0.28, rx: Math.PI / 2 }));
    if (withHands) {
      addHand(0.01, -0.06, 0.08, 0, 0, 0, 1);
      addForearm(0.09, -0.14, 0.26, 0.2, -0.22, 0, 0.32);
      addHand(-0.02, 0.0, -0.25, 0, 0.24, 0, -1);
      addForearm(-0.24, -0.1, -0.06, 0.18, 0.66, 0, 0.34);
    }
  } else {
    P.push(box(0.16, 0.14, 0.16, 0x7c5a38, { y: 0.02, z: -0.08 }));
    if (withHands) {
      addHand(0.09, -0.02, -0.06, 0, 0, 0, 1);
      addHand(-0.09, -0.02, -0.06, 0, 0, 0, -1);
      addForearm(0.14, -0.11, 0.14, 0.2, -0.15, 0, 0.3);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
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
    this.equip('hands');
  }

  cancelInspect() {
    this.idleT = 0;
    this.inspectT = 0;
  }

  toggleFlashlight() {
    this.flashOn = !this.flashOn;
    this.flash.intensity = this.flashOn ? 26 : 0;
    if (this.G.player && this.G.player.setChestLampOn) this.G.player.setChestLampOn(this.flashOn);
    this.G.audio.empty();
  }

  toggleScope(force) {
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

  equip(id) {
    if (!ITEMS[id]) return;
    this.cancelInspect();
    if (this.scoped) this.toggleScope(false);
    if (this.mesh) this.rig.remove(this.mesh);
    if (!this.models[id]) this.models[id] = buildWeaponMesh(id, true);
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
    if (G.player.vehicle || G.player.hp <= 0) return;
    this.cancelInspect();
    const d = this.def;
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

    if (d.type === 'melee') {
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

    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    if (G.player.viewMode === 'tp') {
      const aimPt = origin.clone().addScaledVector(dir, 12);
      origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.1, G.player.pos.z);
      dir.subVectors(aimPt, origin).normalize();
    }

    // 1. Check zombies & Cave Dwellers in reach
    const zhit = G.zombies.raycast(origin, dir, d.reach + 0.45);
    const chit = G.caves ? G.caves.raycast(origin, dir, d.reach + 0.45) : null;
    if (chit && (!zhit || chit.dist < zhit.dist)) {
      G.caves.damage(chit.dweller, d.dmg, chit.head, dir.x * 4, dir.z * 4, chit.point);
      G.audio.hit();
      G.ui.hitMarker(chit.head);
      this._wearCurrentTool();
      return;
    }
    if (zhit) {
      G.zombies.damage(zhit.zombie, d.dmg, zhit.head, dir.x * 4, dir.z * 4, zhit.point);
      G.audio.hit();
      G.ui.hitMarker(zhit.head);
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

    // 2. Check trees & rocks for chopping / mining!
    const list = G.grid.query(origin.x + dir.x * 1.6, origin.z + dir.z * 1.6, d.reach + 1.5);
    let best = null, bestT = d.reach + 0.8;
    const hLen = Math.hypot(dir.x, dir.z) || 0.001;
    const hdx = dir.x / hLen, hdz = dir.z / hLen;
    for (const c of list) {
      if (!c.ref || (c.ref.kind !== 'tree' && c.ref.kind !== 'rock')) continue;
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
    G.particles.shootArrow(origin, dir, d.dmg);
    if (G.ach) G.ach.inc('shots', 1);
    G.ui.updateAmmo();
  }

  _emitSteam(count = 6) {
    const G = this.G;
    if (!G.particles || !G.player) return;
    const dir = new THREE.Vector3();
    const origin = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    if (G.player.viewMode === 'tp') {
      origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.15, G.player.pos.z).addScaledVector(dir, 0.75);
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
    G.player.pitch = Math.min(1.42, G.player.pitch + kick);
    G.audio.shot(id);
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
    // In 3rd-person mode, advance ray origin to player's shoulder plane so walls behind the player aren't hit
    if (G.player.viewMode === 'tp' && !(this.scoped && d.scope)) {
      const aimPt = origin.clone().addScaledVector(baseDir, 90);
      origin.set(G.player.pos.x, G.player.pos.y + G.player.eyeH - 0.1, G.player.pos.z);
      baseDir.subVectors(aimPt, origin).normalize();
    }
    const muzzleStart = origin.clone().addScaledVector(baseDir, 0.65);
    muzzleStart.y -= 0.08;

    const stanceSpread = G.player.stance === 'prone' ? 0.5 : G.player.stance === 'crouch' ? 0.78 : 1.0;
    if (G.player.stance === 'prone') this.recoil *= 0.6;
    else if (G.player.stance === 'crouch') this.recoil *= 0.82;

    let anyHit = false, anyHead = false;
    const pellets = d.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const dir = baseDir.clone();
      const sp = (d.spread || 0.01) * stanceSpread * (this.scoped ? 0.2 : 1);
      dir.x += (Math.random() - 0.5) * sp;
      dir.y += (Math.random() - 0.5) * sp;
      dir.z += (Math.random() - 0.5) * sp;
      dir.normalize();

      let maxD = d.range || 120;
      const hLen = Math.hypot(dir.x, dir.z) || 0.001;
      const hdx = dir.x / hLen, hdz = dir.z / hLen;
      const cols = G.grid.query(origin.x + dir.x * 20, origin.z + dir.z * 20, 28);
      for (const c of cols) {
        if (!c.solid || c.disabled) continue;
        const t2 = rayCollider2D(origin.x, origin.z, hdx, hdz, c);
        const t3 = t2 / hLen;
        if (t3 > 0.3 && t3 < maxD) {
          const hitY = origin.y + dir.y * t3;
          if (c.top !== undefined && hitY > c.top + 0.15) continue;
          if (c.minY !== undefined && hitY < c.minY - 0.15) continue;
          maxD = t3;
        }
      }

      const zhit = G.zombies.raycast(origin, dir, maxD);
      const chit = G.caves ? G.caves.raycast(origin, dir, maxD) : null;
      let endPt;
      if (chit && (!zhit || chit.dist < zhit.dist)) {
        endPt = chit.point;
        G.caves.damage(chit.dweller, d.dmg, chit.head, dir.x * 3, dir.z * 3, chit.point);
        anyHit = true;
        if (chit.head) anyHead = true;
      } else if (zhit) {
        endPt = zhit.point;
        G.zombies.damage(zhit.zombie, d.dmg, zhit.head, dir.x * 3, dir.z * 3, zhit.point);
        anyHit = true;
        if (zhit.head) anyHead = true;
      } else {
        endPt = origin.clone().addScaledVector(dir, Math.min(maxD, 85));
        if (maxD < (d.range || 120)) G.particles.stone(endPt.x, endPt.y, endPt.z);
      }
      if (i % 2 === 0 || pellets === 1) G.particles.tracer(muzzleStart, endPt);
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
    const isTP = G.player.viewMode === 'tp' && !(this.scoped && this.def.scope);
    this.rig.visible = !G.player.vehicle && G.player.hp > 0 && !isTP && !(this.scoped && this.def.scope);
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
    if (this.overheated[this.current] && !G.player.vehicle) {
      this._steamCd -= dt;
      if (this._steamCd <= 0) {
        this._steamCd = 0.25;
        this._emitSteam(2);
      }
    }

    if (this.triggerDown && this.def.auto && this.cd <= 0 && this.reloadT <= 0 && !this.overheated[this.current]) {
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
        this.camera.getWorldDirection(this._flDir).normalize();
        if (p.getChestLampOrigin) {
          p.getChestLampOrigin(this._flOrigin);
        } else {
          const chestY = p.pos.y + Math.max(0.28, (p.eyeH || 1.65) - 0.34);
          this._flOrigin.set(p.pos.x, chestY, p.pos.z);
        }
        // Offset slightly forward along beam so the player's chest/arms/weapon NEVER obstruct or glare the cone!
        this.flash.position.copy(this._flOrigin).addScaledVector(this._flDir, 0.38);
        this.flashTarget.position.copy(this.flash.position).addScaledVector(this._flDir, 26);
        this.flashTarget.updateMatrixWorld(false);
      }
    }

    // placeable / construction hammer ghost update
    if (!G.player.vehicle && this.def.type === 'hammer') {
      G.structures.updateBuildGhost(G.player);
    } else if (!G.player.vehicle && this.def.type === 'place') {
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
    const busy = moving || this.triggerDown || this.swingT > 0 || this.reloadT > 0 || this.scoped || !!G.player.vehicle || G.player.hp <= 0;
    if (busy) {
      this.idleT = 0;
      this.inspectT = 0;
    } else if (this.inspectT > 0) {
      this.inspectT += dt;
      if (this.inspectT >= this.inspectDur) {
        this.inspectT = 0;
        this.idleT = 0;
      }
    } else {
      this.idleT += dt;
      if (this.idleT >= 10.0) {
        this.idleT = 0;
        this.inspectT = 0.001;
        this.inspectStyle = (this.inspectStyle + 1) % 4;
        this._inspectClick1 = false;
        this._inspectClick2 = false;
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

    const poseX = st === 'prone' ? 0.21 : st === 'crouch' ? 0.25 : 0.28;
    const poseY = st === 'prone' ? -0.21 : st === 'crouch' ? -0.28 : -0.26;
    const poseZ = st === 'prone' ? -0.49 : -0.45;
    const poseRoll = st === 'prone' ? (moving ? Math.sin(this.bobT) * 0.14 : 0.06) : st === 'crouch' ? 0.12 : 0;

    this.rig.position.set(
      poseX + bx - swingPhase * 0.14 + ix,
      poseY - by - reloadDip + iy,
      poseZ + this.recoil * 0.14 - swingPhase * 0.12 + iz
    );
    this.rig.rotation.set(
      this.recoil * 0.45 - swingPhase * 1.15 - reloadDip * 1.2 + irx,
      swingPhase * 0.4 + iry,
      swingPhase * 0.35 + poseRoll + irz
    );
  }
}
