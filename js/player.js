import * as THREE from 'three';
import { clamp, lerp, resolveCollisions } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { ITEMS } from './items.js';

export class Player {
  constructor(G) {
    this.G = G;
    this.pos = new THREE.Vector3(G.spawnPoint.x, 0, G.spawnPoint.z);
    this.pos.y = G.terrain.getHeight(this.pos.x, this.pos.z);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.food = 100;
    this.water = 100;
    this.stamina = 100;
    this.onGround = true;
    this.vehicle = null;
    this.stepDist = 0;
    this.hurtFlash = 0;
    this.interactTarget = null;

    // Unified inputs (updated by keyboard/mouse AND Android touch controls)
    this.keys = {};
    this.joy = { x: 0, y: 0 }; // x: right(+), y: forward(+)
    this.touchSprint = false;
    this.touchDrive = { throttle: 0, steer: 0, brake: false };
    this.driveInput = { throttle: 0, steer: 0, brake: false };
    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
  }

  load(d) {
    if (!d) return;
    if (d.pos) this.pos.set(d.pos[0], d.pos[1], d.pos[2]);
    this.yaw = d.yaw || 0;
    this.pitch = d.pitch || 0;
    this.hp = d.hp !== undefined ? d.hp : 100;
    this.food = d.food !== undefined ? d.food : 100;
    this.water = d.water !== undefined ? d.water : 100;
    this.stamina = d.stamina !== undefined ? d.stamina : 100;
  }

  toJSON() {
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z],
      yaw: this.yaw,
      pitch: this.pitch,
      hp: Math.round(this.hp),
      food: Math.round(this.food),
      water: Math.round(this.water),
      stamina: Math.round(this.stamina),
    };
  }

  look(dx, dy) {
    const zoomScale = (this.G.weapons && this.G.weapons.scoped) ? (this.G.weapons.def.scope ? 0.32 : 0.65) : 1;
    const sens = (this.G.settings.sens || 0.0024) * zoomScale;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.38, 1.38);
  }

  jump() {
    if (this.vehicle || this.hp <= 0) return;
    if (this.onGround && this.stamina > 8) {
      this.vel.y = 7.2;
      this.onGround = false;
      this.stamina = Math.max(0, this.stamina - 8);
    }
  }

  damage(amt, source = '') {
    if (this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - amt);
    this.hurtFlash = 0.55;
    this.G.audio.hurt();
    if (this.hp <= 0) {
      if (this.vehicle) this.exitVehicle();
      this.G.onDeath(source);
    }
  }

  consume(id) {
    const def = ITEMS[id];
    if (!def || !this.G.inv.has(id)) return false;
    if (def.type !== 'food' && def.type !== 'med') return false;
    this.G.inv.remove(id, 1);
    if (def.heal) this.hp = Math.min(100, this.hp + def.heal);
    if (def.food) this.food = Math.min(100, this.food + def.food);
    if (def.water) this.water = Math.min(100, this.water + def.water);
    if (def.stamina) this.stamina = Math.min(100, this.stamina + def.stamina);
    if (def.water && !def.food) this.G.audio.drink();
    else this.G.audio.eat();
    this.G.ui.toast(`استخدمت ${def.name}`);
    return true;
  }

  enterVehicle(v) {
    if (this.vehicle) return;
    this.vehicle = v;
    this.sprinting = false;
    v.driver = true;
    // Fix: immediately hide first-person hand/weapon & scope & placement ghost while driving!
    if (this.G.weapons) {
      this.G.weapons.triggerDown = false;
      this.G.weapons.toggleScope(false);
      this.G.weapons.rig.visible = false;
    }
    if (this.G.structures) this.G.structures.updateGhost(null, this);
    if (this.G.sky.isNight && !v.lights) this.G.vehicles.toggleLights(v);
    this.G.audio.setEngine(true, 0);
    this.G.ui.setDriveUI(true);
    this.G.ui.toast(`ركبت ${v.name}`);
  }

  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    v.driver = false;
    this.vehicle = null;
    const lx = Math.cos(v.yaw) * 2.5, lz = -Math.sin(v.yaw) * 2.5;
    this.pos.set(v.pos.x + lx, this.G.terrain.getHeight(v.pos.x + lx, v.pos.z + lz), v.pos.z + lz);
    this.yaw = v.yaw + Math.PI;
    this.pitch = 0;
    if (this.G.weapons) this.G.weapons.rig.visible = this.hp > 0;
    this.G.audio.setEngine(false, 0);
    this.G.ui.setDriveUI(false);
  }

  interact() {
    if (this.hp <= 0) return;
    if (this.vehicle) { this.exitVehicle(); return; }
    const t = this.interactTarget;
    if (!t) return;
    const G = this.G;
    if (t.kind === 'crate') {
      const loot = G.props.lootCrate(t);
      if (loot) {
        G.audio.pickup();
        if (t.table === 'red') G.ui.toast('🔥 فتحت صندوقاً أحمر نادراً!');
        for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
      } else {
        G.ui.toast(`⏳ الصندوق فارغ — يتجدد بعد ${G.ui.fmtTime(t.respawnT)}`);
      }
    } else if (t.kind === 'bush') {
      const loot = G.props.harvestBush(t);
      if (loot) {
        G.audio.pickup();
        for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
      }
    } else if (t.kind === 'bag') {
      const loot = G.props.takeBag(t);
      G.audio.pickup();
      for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
    } else if (t.kind === 'vehicle') {
      this.enterVehicle(t);
    }
  }

  _floorHeight(x, z) {
    let h = this.G.terrain.getHeight(x, z);
    const cols = this.G.grid.query(x, z, 1.5);
    // Support multi-story buildings & staircases: only step onto floors within +1.15m of current feet!
    const maxStep = this.pos.y + 1.15;
    for (const c of cols) {
      if (c.top !== undefined && c.top <= maxStep && x >= c.x - c.hx && x <= c.x + c.hx && z >= c.z - c.hz && z <= c.z + c.hz) {
        if (c.top > h) h = c.top;
      }
    }
    return h;
  }

  _findInteractable() {
    if (this.vehicle) return null;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const cols = this.G.grid.query(this.pos.x + fx * 1.4, this.pos.z + fz * 1.4, 3.6);
    let best = null, bestScore = Infinity;
    for (const c of cols) {
      if (c.disabled || !c.ref) continue;
      const r = c.ref;
      // Looted crates remain targetable so the HUD can show their 12-minute refill countdown
      if (r.kind === 'bush' && r.harvested >= 0) continue;
      if (!['crate', 'bush', 'bag', 'vehicle'].includes(r.kind)) continue;
      if (r.y !== undefined && Math.abs(r.y - this.pos.y) > 2.2) continue;
      const d = Math.hypot(c.x - this.pos.x, c.z - this.pos.z);
      const maxD = r.kind === 'vehicle' ? 3.8 : 2.9;
      if (d > maxD) continue;
      const dot = ((c.x - this.pos.x) * fx + (c.z - this.pos.z) * fz) / (d || 1);
      if (dot < 0.1 && d > 1.6) continue;
      const score = d - dot * 0.8;
      if (score < bestScore) { bestScore = score; best = r; }
    }
    return best;
  }

  update(dt) {
    const G = this.G;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.4);

    if (this.hp <= 0) return;

    // Survival vitals drain
    this.food = Math.max(0, this.food - dt * 0.09);
    this.water = Math.max(0, this.water - dt * 0.13);
    if (this.food <= 0) this.damage(dt * 2.2, 'الجوع');
    if (this.water <= 0) this.damage(dt * 3.0, 'العطش');
    if (this.food > 70 && this.water > 70 && this.hp < 100) {
      // v1.2.1: +30% faster healing when well fed & hydrated (0.55 -> 0.715 HP/s)
      this.hp = Math.min(100, this.hp + dt * 0.715);
    }

    if (this.vehicle) {
      // Combine keyboard + touch driving inputs
      const k = this.keys;
      let thr = (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0);
      let str = (k['KeyA'] || k['ArrowLeft'] ? 1 : 0) - (k['KeyD'] || k['ArrowRight'] ? 1 : 0);
      if (Math.abs(this.touchDrive.throttle) > 0.05) thr = this.touchDrive.throttle;
      if (Math.abs(this.touchDrive.steer) > 0.05) str = this.touchDrive.steer;
      if (Math.abs(this.joy.y) > 0.15 && Math.abs(thr) < 0.05) thr = this.joy.y;
      if (Math.abs(this.joy.x) > 0.15 && Math.abs(str) < 0.05) str = -this.joy.x;
      this.driveInput.throttle = clamp(thr, -1, 1);
      this.driveInput.steer = clamp(str, -1, 1);
      this.driveInput.brake = !!k['Space'] || this.touchDrive.brake;

      const v = this.vehicle;
      this.pos.copy(v.pos);
      G.audio.setEngine(v.fuel > 0 && v.hp > 0, v.speed);

      // Third-person chase camera smoothly behind vehicle (tracks mountain pitch & avoids terrain clip)
      const camD = G.settings.vehCam || 7.8;
      const camH = 2.2 + camD * 0.16;
      const backX = v.pos.x - Math.sin(v.yaw) * camD;
      const backZ = v.pos.z - Math.cos(v.yaw) * camD;
      const gh = G.terrain.getHeight(backX, backZ);
      const midGh = G.terrain.getHeight((v.pos.x + backX) * 0.5, (v.pos.z + backZ) * 0.5);
      if (!this._camTarget) this._camTarget = new THREE.Vector3();
      this._camTarget.set(backX, Math.max(v.pos.y + camH + Math.sin(v.pitch) * 1.4, gh + 1.5, midGh + 1.1), backZ);
      this._camPos.lerp(this._camTarget, Math.min(1, dt * 7.5));
      this._camLook.set(
        v.pos.x + Math.sin(v.yaw) * 3.2,
        v.pos.y + 1.35 - Math.sin(v.pitch) * 2.2,
        v.pos.z + Math.cos(v.yaw) * 3.2
      );
      G.camera.position.copy(this._camPos);
      G.camera.lookAt(this._camLook);
      this.interactTarget = null;
      return;
    }

    // On-foot movement
    const k = this.keys;
    let mx = (k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0);
    let mz = (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0);
    if (Math.hypot(this.joy.x, this.joy.y) > 0.05) { mx = this.joy.x; mz = this.joy.y; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const moving = len > 0.08;
    const wantSprint = (!!k['ShiftLeft'] || !!k['ShiftRight'] || this.touchSprint || this.joy.y > 0.85) && mz > 0.2;
    const sprinting = moving && wantSprint && this.stamina > 2 && this.pos.y > WATER;
    this.sprinting = sprinting;

    // v1.2.1: Stamina improved by 40% — sprint drains 40% slower and recovers 40% faster
    if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 9.6);
    else this.stamina = Math.min(100, this.stamina + dt * (moving ? 12.6 : 23.8));

    const inWater = this.pos.y < WATER - 0.1;
    const speed = (sprinting ? 8.0 : 4.7) * (inWater ? 0.55 : 1);

    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const vx = (fx * mz + rx * mx) * speed;
    const vz = (fz * mz + rz * mx) * speed;

    this.pos.x = clamp(this.pos.x + vx * dt, -LIMIT, LIMIT);
    this.pos.z = clamp(this.pos.z + vz * dt, -LIMIT, LIMIT);
    resolveCollisions(G.grid, this.pos, 0.42);

    // Gravity & ground/water snap
    const floor = this._floorHeight(this.pos.x, this.pos.z);
    const minY = Math.max(floor, WATER - 0.9);
    if (!this.onGround || this.pos.y > minY + 0.05) {
      this.vel.y -= 20 * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y <= minY) {
        this.pos.y = minY;
        this.vel.y = 0;
        this.onGround = true;
      }
    } else {
      this.pos.y = minY;
      this.vel.y = 0;
      this.onGround = true;
    }

    // Footsteps
    if (moving && this.onGround) {
      this.stepDist += Math.hypot(vx, vz) * dt;
      const stepEvery = sprinting ? 2.5 : 2.0;
      if (this.stepDist >= stepEvery) {
        this.stepDist = 0;
        G.audio.step(inWater);
      }
    }

    // Camera sync
    const eyeY = this.pos.y + 1.66 + (moving && this.onGround ? Math.sin(G.weapons.bobT * 2) * 0.035 : 0);
    G.camera.position.set(this.pos.x, eyeY, this.pos.z);
    G.camera.rotation.order = 'YXZ';
    G.camera.rotation.y = this.yaw;
    G.camera.rotation.x = this.pitch;
    G.camera.rotation.z = 0;
    this._camPos.copy(G.camera.position);

    this.interactTarget = this._findInteractable();
    G.weapons.update(dt, moving && this.onGround, sprinting);
  }
}
