import * as THREE from 'three';
import { ITEMS } from './items.js';
import { part, mergeGeometries, rayCollider2D } from './utils.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

function buildModel(id) {
  const skin = 0xc99c7b, wood = 0x6f4a2b, steel = 0x8f969c, dark = 0x222528, grip = 0x2d241e;
  const P = [];
  if (id === 'hands') {
    P.push(box(0.11, 0.11, 0.24, skin, { x: 0.05, y: -0.05, z: -0.08 }));
  } else if (id === 'axe') {
    P.push(part(new THREE.CylinderGeometry(0.022, 0.026, 0.62, 6), wood, { y: 0.12 }));
    P.push(box(0.04, 0.16, 0.2, steel, { y: 0.36, z: -0.08 }));
    P.push(box(0.02, 0.17, 0.06, 0xc8d0d6, { y: 0.36, z: -0.18 }));
  } else if (id === 'pickaxe') {
    P.push(part(new THREE.CylinderGeometry(0.022, 0.026, 0.65, 6), wood, { y: 0.12 }));
    P.push(box(0.05, 0.06, 0.42, steel, { y: 0.4, rx: 0.12 }));
  } else if (id === 'bat') {
    P.push(part(new THREE.CylinderGeometry(0.042, 0.02, 0.72, 8), 0x8a6036, { y: 0.22 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 8), dark, { y: -0.08 }));
  } else if (id === 'spear') {
    P.push(part(new THREE.CylinderGeometry(0.018, 0.02, 1.1, 6), wood, { y: 0.1, rx: -1.1 }));
    P.push(part(new THREE.ConeGeometry(0.045, 0.24, 5), steel, { y: 0.37, z: -0.56, rx: -1.1 }));
  } else if (id === 'machete') {
    P.push(box(0.03, 0.16, 0.04, grip, { y: -0.02 }));
    P.push(box(0.018, 0.46, 0.075, steel, { y: 0.28, z: -0.015 }));
    P.push(box(0.012, 0.44, 0.02, 0xd8dfe6, { y: 0.28, z: -0.05 }));
  } else if (id === 'bow') {
    P.push(box(0.035, 0.38, 0.04, wood, { y: 0.12 }));
    P.push(box(0.03, 0.32, 0.035, wood, { y: 0.42, z: 0.08, rx: 0.5 }));
    P.push(box(0.03, 0.32, 0.035, wood, { y: -0.18, z: 0.08, rx: -0.5 }));
    P.push(box(0.008, 0.84, 0.008, 0xd8d0b8, { y: 0.12, z: 0.16 }));
    P.push(part(new THREE.CylinderGeometry(0.01, 0.01, 0.65, 5), 0x8b6b42, { x: 0.03, y: 0.14, z: -0.1, rx: Math.PI / 2 }));
  } else if (id === 'pistol') {
    P.push(box(0.048, 0.065, 0.26, dark, { y: 0.08, z: -0.08 }));
    P.push(box(0.042, 0.13, 0.065, grip, { y: -0.01, z: 0.02, rx: 0.22 }));
    P.push(box(0.02, 0.025, 0.02, 0xeeeeee, { y: 0.12, z: -0.19 }));
  } else if (id === 'shotgun') {
    P.push(box(0.06, 0.09, 0.32, wood, { y: 0.01, z: 0.18, rx: -0.12 }));
    P.push(box(0.062, 0.085, 0.26, dark, { y: 0.05, z: -0.06 }));
    P.push(part(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), dark, { y: 0.075, z: -0.38, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), 0x3b3d40, { y: 0.038, z: -0.32, rx: Math.PI / 2 }));
    P.push(box(0.065, 0.06, 0.16, wood, { y: 0.03, z: -0.32 }));
  } else if (id === 'rifle') {
    P.push(box(0.055, 0.09, 0.28, wood, { y: 0.01, z: 0.22 }));
    P.push(box(0.058, 0.09, 0.3, dark, { y: 0.04, z: -0.04 }));
    P.push(box(0.045, 0.16, 0.065, dark, { y: -0.09, z: -0.12, rx: -0.25 }));
    P.push(box(0.04, 0.11, 0.05, grip, { y: -0.06, z: 0.06, rx: 0.25 }));
    P.push(box(0.058, 0.065, 0.2, wood, { y: 0.04, z: -0.27 }));
    P.push(part(new THREE.CylinderGeometry(0.015, 0.017, 0.36, 8), dark, { y: 0.055, z: -0.46, rx: Math.PI / 2 }));
  } else if (id === 'm4') {
    // Tactical M4A1 Carbine with quad-rail, collapsible stock, and holo sight
    P.push(box(0.052, 0.088, 0.25, 0x26292e, { y: 0.02, z: 0.24 }));
    P.push(box(0.06, 0.09, 0.28, 0x1d2024, { y: 0.045, z: -0.02 }));
    P.push(box(0.042, 0.16, 0.06, 0x2a2e33, { y: -0.085, z: -0.09, rx: -0.12 })); // STANAG mag
    P.push(box(0.038, 0.11, 0.048, dark, { y: -0.06, z: 0.07, rx: 0.28 }));
    P.push(box(0.062, 0.068, 0.25, 0x2d3138, { y: 0.048, z: -0.28 })); // quad rail
    P.push(part(new THREE.CylinderGeometry(0.014, 0.015, 0.28, 8), dark, { y: 0.052, z: -0.5, rx: Math.PI / 2 }));
    // Holo sight on top rail
    P.push(box(0.042, 0.042, 0.085, 0x353940, { y: 0.11, z: -0.03 }));
    P.push(box(0.026, 0.024, 0.09, 0x33ddff, { y: 0.112, z: -0.03 }));
  } else if (id === 'm60') {
    // Heavy M60 Machine Gun with olive ammo box & brass belt feed
    P.push(box(0.075, 0.11, 0.28, 0x242729, { y: 0.02, z: 0.24 }));
    P.push(box(0.095, 0.115, 0.36, 0x202326, { y: 0.05, z: -0.04 }));
    P.push(box(0.11, 0.12, 0.14, 0x45522c, { x: -0.09, y: -0.03, z: -0.08 })); // side ammo box
    P.push(box(0.055, 0.025, 0.09, 0xd4a437, { x: -0.05, y: 0.055, z: -0.08 })); // brass ammo belt
    P.push(box(0.044, 0.11, 0.05, grip, { y: -0.06, z: 0.06, rx: 0.22 }));
    P.push(box(0.082, 0.082, 0.32, 0x34383d, { y: 0.055, z: -0.34 })); // vented shroud
    P.push(part(new THREE.CylinderGeometry(0.02, 0.022, 0.38, 8), dark, { y: 0.06, z: -0.6, rx: Math.PI / 2 }));
    P.push(box(0.02, 0.06, 0.14, 0x4a4e52, { y: 0.13, z: -0.18 })); // carry handle
  } else if (id === 'sniper') {
    // Long-range Tactical Sniper Rifle with telescopic scope & bipod
    P.push(box(0.054, 0.095, 0.3, 0x3d4a35, { y: 0.015, z: 0.23 }));
    P.push(box(0.06, 0.085, 0.34, 0x3d4a35, { y: 0.042, z: -0.08 }));
    P.push(box(0.042, 0.11, 0.052, dark, { y: -0.06, z: 0.07, rx: 0.25 }));
    P.push(box(0.044, 0.1, 0.08, dark, { y: -0.04, z: -0.09 }));
    P.push(part(new THREE.CylinderGeometry(0.016, 0.019, 0.62, 8), dark, { y: 0.062, z: -0.48, rx: Math.PI / 2 }));
    // Telescopic scope
    P.push(box(0.02, 0.04, 0.02, dark, { y: 0.105, z: -0.02 }));
    P.push(box(0.02, 0.04, 0.02, dark, { y: 0.105, z: -0.14 }));
    P.push(part(new THREE.CylinderGeometry(0.024, 0.022, 0.3, 10), 0x1a1d20, { y: 0.135, z: -0.08, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.03, 0.024, 0.08, 10), 0x1a1d20, { y: 0.135, z: -0.24, rx: Math.PI / 2 }));
    P.push(part(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 10), 0x2288bb, { y: 0.135, z: -0.28, rx: Math.PI / 2 }));
  } else {
    // placeable blueprint box in hand
    P.push(box(0.16, 0.14, 0.16, 0x7c5a38, { y: 0.02, z: -0.08 }));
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

    // Tactical flashlight
    this.flash = new THREE.SpotLight(0xfff6e5, 0, 48, Math.PI / 4.8, 0.45, 1.3);
    this.flash.position.set(0.2, -0.15, -0.1);
    const ft = new THREE.Object3D();
    ft.position.set(0, -0.1, -10);
    this.camera.add(this.flash, ft);
    this.flash.target = ft;
    this.flashOn = false;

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
    this.equip('hands');
  }

  toggleFlashlight() {
    this.flashOn = !this.flashOn;
    this.flash.intensity = this.flashOn ? 14 : 0;
    this.G.audio.empty();
  }

  toggleScope(force) {
    const d = this.def;
    const canZoom = d.type === 'gun' && (d.scope || d.zoomFov);
    const next = force !== undefined ? (force && canZoom) : (!this.scoped && canZoom);
    if (this.scoped === next) return;
    this.scoped = next;
    const baseFov = this.G.settings.fov || 72;
    this.camera.fov = next ? (d.zoomFov || 48) : baseFov;
    this.camera.updateProjectionMatrix();
    if (this.G.ui && this.G.ui.setScopeUI) this.G.ui.setScopeUI(next && !!d.scope);
  }

  equip(id) {
    if (!ITEMS[id]) return;
    if (this.scoped) this.toggleScope(false);
    if (this.mesh) this.rig.remove(this.mesh);
    if (!this.models[id]) this.models[id] = buildModel(id);
    this.mesh = this.models[id];
    this.rig.add(this.mesh);
    this.current = id;
    this.reloadT = 0;
    this.cd = 0.15;
    if (this.G.weapons) this.G.ui.updateHotbar();
  }

  get def() { return ITEMS[this.current] || ITEMS.hands; }

  startReload() {
    const d = this.def;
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
    const d = this.def;
    if (d.type === 'place') {
      if (G.structures.tryPlaceCurrent() && !G.inv.has(this.current)) this.equip('hands');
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

    // 1. Check zombies in reach
    const zhit = G.zombies.raycast(origin, dir, d.reach + 0.45);
    if (zhit) {
      G.zombies.damage(zhit.zombie, d.dmg, zhit.head, dir.x * 4, dir.z * 4, zhit.point);
      G.audio.hit();
      G.ui.hitMarker(zhit.head);
      return;
    }
    // fallback wide cone check for zombies right in front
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
          return;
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
    G.ui.updateAmmo();
  }

  _shootGun(d) {
    const G = this.G;
    const loaded = G.inv.mag[this.current] || 0;
    if (loaded <= 0) {
      this.startReload();
      return;
    }
    G.inv.mag[this.current] = loaded - 1;
    this.cd = d.rate;
    this.recoil = this.current === 'sniper' ? 0.55 : this.current === 'shotgun' ? 0.5 : this.current === 'm60' ? 0.22 : this.current === 'm4' ? 0.16 : 0.26;
    this.muzzleT = 0.055;
    this.muzzle.intensity = 10;
    const kick = this.current === 'sniper' ? 0.055 : this.current === 'shotgun' ? 0.06 : this.current === 'm4' ? 0.012 : 0.018;
    G.player.pitch = Math.min(1.42, G.player.pitch + kick);
    G.audio.shot(this.current);
    G.zombies.alertNoise(G.player.pos.x, G.player.pos.z, d.loud || 60);

    const origin = new THREE.Vector3();
    const baseDir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(baseDir);
    const muzzleStart = origin.clone().addScaledVector(baseDir, 0.65);
    muzzleStart.y -= 0.08;

    let anyHit = false, anyHead = false;
    const pellets = d.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const dir = baseDir.clone();
      const sp = (d.spread || 0.01) * (this.scoped ? 0.2 : 1);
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
        if (t3 > 0.3 && t3 < maxD) maxD = t3;
      }

      const zhit = G.zombies.raycast(origin, dir, maxD);
      let endPt;
      if (zhit) {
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
    if (G.inv.mag[this.current] === 0 && G.inv.has(d.ammo, 1)) this.startReload();
  }

  update(dt, moving, sprinting) {
    const G = this.G;
    this.rig.visible = !G.player.vehicle && G.player.hp > 0 && !(this.scoped && this.def.scope);
    if (this.cd > 0) this.cd -= dt;
    if (this.muzzleT > 0) {
      this.muzzleT -= dt;
      if (this.muzzleT <= 0) this.muzzle.intensity = 0;
    }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloadT = 0; this._finishReload(); }
    }
    if (this.triggerDown && this.def.auto && this.cd <= 0 && this.reloadT <= 0) {
      this.fireOnce();
    }

    // placeable ghost update
    if (!G.player.vehicle && this.def.type === 'place') {
      G.structures.updateGhost(this.current, G.player);
    } else {
      G.structures.updateGhost(null, G.player);
    }

    // animate viewmodel
    if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);
    this.recoil = Math.max(0, this.recoil - dt * 3.2);
    if (moving) this.bobT += dt * (sprinting ? 12 : 8);
    const bx = moving ? Math.cos(this.bobT) * 0.015 : 0;
    const by = moving ? Math.abs(Math.sin(this.bobT)) * 0.018 : Math.sin(performance.now() * 0.002) * 0.004;

    const swingPhase = Math.sin((this.swingT / 0.34) * Math.PI);
    const reloadDip = this.reloadT > 0 ? Math.sin((this.reloadT / (this.reloadTotal || 1)) * Math.PI) * 0.25 : 0;

    this.rig.position.set(0.28 + bx - swingPhase * 0.14, -0.26 - by - reloadDip, -0.45 + this.recoil * 0.14 - swingPhase * 0.12);
    this.rig.rotation.set(this.recoil * 0.45 - swingPhase * 1.15 - reloadDip * 1.2, swingPhase * 0.4, swingPhase * 0.35);
  }
}
