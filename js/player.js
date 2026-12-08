import * as THREE from 'three';
import { clamp, lerp, resolveCollisions, rayCollider2D, pointInCollider, hasLineOfSight } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { ITEMS } from './items.js';
import { buildWeaponMesh } from './weapons.js';
import { getOutfit } from './lobby.js';

const EYE_H = { stand: 1.65, crouch: 1.05, prone: 0.42 };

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
    this.sprinting = false;

    // Stance ('stand' | 'crouch' | 'prone') & Perspective ('fp' | 'tp')
    this.stance = 'stand';
    this.eyeH = EYE_H.stand;
    this.viewMode = 'fp';
    this.animT = 0;
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    this._fpVehPitch = 0;
    this._fpVehRoll = 0;
    this._fpVehY = 0;
    this._fpVehInit = false;

    // Unified inputs (updated by keyboard/mouse AND Android touch controls)
    this.keys = {};
    this.joy = { x: 0, y: 0 }; // x: right(+), y: forward(+)
    this.touchSprint = false;
    this.touchDrive = { throttle: 0, steer: 0, brake: false };
    this.driveInput = { throttle: 0, steer: 0, brake: false };
    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
    this._vehFwd = new THREE.Vector3();
    this._vehUp = new THREE.Vector3();

    this._tpWeapons = {};
    this._tpWeaponMesh = null;
    this._buildBody();
    this.applyOutfit(G.profile ? G.profile.outfit : 'ranger');
  }

  // Full articulated 3D survivor character for Third-Person perspective (Stand, Crouch, Prone + Weapon Grips!)
  _buildBody() {
    const skin = new THREE.MeshStandardMaterial({ color: 0xd2a37e, roughness: 0.72 });
    const jacket = new THREE.MeshStandardMaterial({ color: 0x3b4f3a, roughness: 0.85 });
    const vest = new THREE.MeshStandardMaterial({ color: 0x262c28, roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.88 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.9 });
    const pack = new THREE.MeshStandardMaterial({ color: 0x6b4e30, roughness: 0.85 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.9 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x16191d });
    this.bodyMats = { skin, jacket, vest, pants, boots, pack, hair };

    const root = new THREE.Group();
    root.visible = false;

    const pelvis = new THREE.Group();
    pelvis.position.y = 0.88;
    root.add(pelvis);

    const torso = new THREE.Group();
    pelvis.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.24), jacket);
    chest.position.y = 0.28; chest.castShadow = true;
    const armor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.27), vest);
    armor.position.y = 0.32;
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.16), pack);
    backpack.position.set(0, 0.3, 0.19); backpack.castShadow = true;
    torso.add(chest, armor, backpack);

    // Head
    const head = new THREE.Group();
    head.position.set(0, 0.6, 0);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.27, 0.26), skin);
    skull.position.y = 0.13; skull.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.29), hair);
    cap.position.set(0, 0.25, 0.01);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.1), hair);
    visor.position.set(0, 0.21, -0.17);
    const eL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.02), eyeMat); eL.position.set(-0.06, 0.15, -0.13);
    const eR = eL.clone(); eR.position.x = 0.06;
    head.add(skull, cap, visor, eL, eR);
    torso.add(head);

    // Articulated Arms (Shoulder -> Upper Arm -> Elbow/Forearm -> Hand)
    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.29, 0.49, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.13), jacket);
      upper.position.y = -0.14; upper.castShadow = true;
      shoulder.add(upper);

      const forearm = new THREE.Group();
      forearm.position.y = -0.26;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.24, 0.115), jacket);
      lower.position.y = -0.12; lower.castShadow = true;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.095), skin);
      hand.position.y = -0.26;
      forearm.add(lower, hand);
      shoulder.add(forearm);
      torso.add(shoulder);
      return { shoulder, forearm };
    };
    const rightArm = makeArm(1);
    const leftArm = makeArm(-1);

    // Weapon socket on right hand (-Z weapon forward aligns with forearm -Y!)
    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.28, -0.02);
    weaponMount.rotation.x = -Math.PI / 2;
    rightArm.forearm.add(weaponMount);

    // Articulated Legs (Hip -> Thigh -> Knee/Shin -> Boot)
    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.125, 0, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.17), pants);
      thigh.position.y = -0.22; thigh.castShadow = true;
      hip.add(thigh);

      const shin = new THREE.Group();
      shin.position.y = -0.43;
      const calf = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.38, 0.155), pants);
      calf.position.y = -0.19; calf.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.24), boots);
      boot.position.set(0, -0.39, -0.04); boot.castShadow = true;
      shin.add(calf, boot);
      hip.add(shin);
      pelvis.add(hip);
      return { hip, shin };
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);

    this.G.scene.add(root);
    this.bodyRoot = root;
    this.rig = {
      pelvis, torso, head, weaponMount,
      armR: rightArm.shoulder, forearmR: rightArm.forearm,
      armL: leftArm.shoulder, forearmL: leftArm.forearm,
      legL: leftLeg.hip, shinL: leftLeg.shin,
      legR: rightLeg.hip, shinR: rightLeg.shin,
    };
  }

  applyOutfit(outfitId) {
    if (!this.bodyMats) return;
    const o = getOutfit(outfitId);
    this.bodyMats.skin.color.setHex(o.skin);
    this.bodyMats.jacket.color.setHex(o.jacket);
    this.bodyMats.vest.color.setHex(o.vest);
    this.bodyMats.pants.color.setHex(o.pants);
    this.bodyMats.boots.color.setHex(o.boots);
    this.bodyMats.pack.color.setHex(o.pack);
    this.bodyMats.hair.color.setHex(o.hair);
  }

  syncWeaponMesh(id) {
    if (!this.rig || !this.rig.weaponMount) return;
    if (this._tpWeaponMesh) this.rig.weaponMount.remove(this._tpWeaponMesh);
    if (!this._tpWeapons[id]) this._tpWeapons[id] = buildWeaponMesh(id, false);
    this._tpWeaponMesh = this._tpWeapons[id];
    this.rig.weaponMount.add(this._tpWeaponMesh);
  }

  toggleViewMode() {
    this.viewMode = this.viewMode === 'fp' ? 'tp' : 'fp';
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    if (this.G.ui) {
      if (this.G.ui.syncViewBtn) this.G.ui.syncViewBtn();
      this.G.ui.toast(this.viewMode === 'tp' ? '🎥 منظور الشخص الثالث' : '👁️ منظور الشخص الأول');
    }
  }

  setStance(next) {
    if (this.vehicle || this.hp <= 0) return;
    if (!EYE_H[next]) return;
    this.stance = next;
    if (this.G.ui && this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
  }

  toggleCrouch() {
    this.setStance(this.stance === 'crouch' ? 'stand' : 'crouch');
  }

  toggleProne() {
    this.setStance(this.stance === 'prone' ? 'stand' : 'prone');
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
    if (this.vehicle) {
      if (this.viewMode === 'fp') {
        // Free-look inside hollow cabin (±140° left/right, up/down) — stays where you aim!
        this.driverLookYaw = clamp(this.driverLookYaw - dx * sens, -2.45, 2.45);
        this.driverLookPitch = clamp(this.driverLookPitch - dy * sens, -0.65, 0.72);
      } else {
        // Full 360° orbit camera around vehicle in 3rd-person driving!
        this.driverLookYaw -= dx * sens;
        this.driverLookPitch = clamp(this.driverLookPitch - dy * sens, -0.45, 0.75);
      }
      return;
    }
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.35, 1.35);
  }

  jump() {
    if (this.vehicle || this.hp <= 0) return;
    if (this.stance === 'prone') { this.setStance('crouch'); return; }
    if (this.stance === 'crouch') { this.setStance('stand'); return; }
    if (this.onGround && this.stamina > 8) {
      // Peaks at ~1.60m -> easily vaults over fences (1.18-1.38m), rocks, and onto car hoods/beds/roofs!
      this.vel.y = 8.0;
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
    this.stance = 'stand';
    this.sprinting = false;
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    this._fpVehInit = false;
    v.driver = true;
    this.bodyRoot.visible = false;
    // Immediately hide first-person hand/weapon & scope & placement ghost while driving!
    if (this.G.weapons) {
      this.G.weapons.triggerDown = false;
      this.G.weapons.toggleScope(false);
      this.G.weapons.rig.visible = false;
    }
    if (this.G.structures) this.G.structures.updateGhost(null, this);
    if (this.G.sky.isNight && !v.lights) this.G.vehicles.toggleLights(v);
    this.G.audio.setEngine(true, 0);
    this.G.ui.setDriveUI(true);
    if (this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
    this.G.ui.toast(`ركبت ${v.name} — اسحب الشاشة لتحريك الكاميرا و👁️ لتبديل المنظور`);
  }

  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    v.driver = false;
    this.vehicle = null;
    this._fpVehInit = false;
    const lx = Math.cos(v.yaw) * 2.5, lz = -Math.sin(v.yaw) * 2.5;
    this.pos.set(v.pos.x + lx, this.G.terrain.getHeight(v.pos.x + lx, v.pos.z + lz), v.pos.z + lz);
    this.yaw = v.yaw + Math.PI;
    this.pitch = 0;
    if (this.G.weapons) this.G.weapons.rig.visible = this.hp > 0 && this.viewMode === 'fp';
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
    } else if (t.kind === 'corpse') {
      const data = G.props.lootCorpse(t);
      if (data) {
        G.audio.pickup();
        for (const [id, n] of Object.entries(data.items || {})) {
          if (id === 'hands' || n <= 0) continue;
          G.inv.add(id, n);
        }
        for (const [gid, m] of Object.entries(data.mag || {})) {
          G.inv.mag[gid] = Math.max(G.inv.mag[gid] || 0, m);
        }
        for (const [tid, dv] of Object.entries(data.dur || {})) {
          if (dv > 0) G.inv.dur[tid] = dv;
        }
        G.ui.updateHotbar();
        G.save();
        G.ui.toast('💀 استعدت جميع أغراضك من جثتك!');
      }
    } else if (t.kind === 'vehicle') {
      this.enterVehicle(t);
    } else if (t.kind === 'structure' && t.type === 'workbench') {
      G.ui.toggleCraft(true);
    }
  }

  _floorHeight(x, z) {
    let h = this.G.terrain.getHeight(x, z);
    const cols = this.G.grid.query(x, z, 2.2);
    const maxStep = this.pos.y + 0.62;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || c.top === undefined || c.top > maxStep) continue;
      const pad = c.solid ? 0.24 : 0.0;
      if (pointInCollider(x, z, c, pad) && c.top > h) h = c.top;
    }
    return h;
  }

  _findInteractable() {
    if (this.vehicle) return null;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const eyeY = this.pos.y + this.eyeH;
    const cols = this.G.grid.query(this.pos.x + fx * 1.4, this.pos.z + fz * 1.4, 4.2);
    let best = null, bestScore = Infinity;
    const seen = new Set();
    for (const c of cols) {
      if (c.disabled || !c.ref) continue;
      const r = c.ref;
      if (seen.has(r)) continue;
      seen.add(r);
      if (r.kind === 'bush' && r.harvested >= 0) continue;
      const isWorkbench = r.kind === 'structure' && r.type === 'workbench';
      if (!isWorkbench && !['crate', 'bush', 'bag', 'corpse', 'vehicle'].includes(r.kind)) continue;
      const tx = r.kind === 'vehicle' ? r.pos.x : (r.x !== undefined ? r.x : c.x);
      const tz = r.kind === 'vehicle' ? r.pos.z : (r.z !== undefined ? r.z : c.z);
      const ty = r.kind === 'vehicle' ? r.pos.y : (r.y !== undefined ? r.y : this.pos.y);
      if (Math.abs(ty - this.pos.y) > 2.2) continue;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      const maxD = r.kind === 'vehicle' ? 4.2 : r.kind === 'corpse' ? 3.4 : isWorkbench ? 3.4 : 2.9;
      if (d > maxD) continue;
      const dot = ((tx - this.pos.x) * fx + (tz - this.pos.z) * fz) / (d || 1);
      if (dot < 0.05 && d > 1.7) continue;
      // Strict Line-of-Sight check: NEVER allow opening crates/bags/vehicles through solid house walls!
      if (!hasLineOfSight(this.G.grid, this.pos.x, this.pos.z, tx, tz, eyeY, ty + 0.55, r)) continue;
      const score = d - dot * 0.8 - (r.kind === 'corpse' ? 0.5 : 0);
      if (score < bestScore) { bestScore = score; best = r; }
    }
    return best;
  }

  // Animate full articulated 3rd-person survivor for Stand, Crouch, Prone + EVERY weapon grip!
  _animateBody(dt, moving, sprinting, speed) {
    const G = this.G;
    const showBody = !this.vehicle && this.hp > 0 && this.viewMode === 'tp' && !(G.weapons && G.weapons.scoped && G.weapons.def.scope);
    this.bodyRoot.visible = showBody;
    if (!showBody) return;

    const R = this.rig;
    const st = this.stance;
    const w = G.weapons;
    const wid = w ? w.current : 'hands';
    const wDef = w ? w.def : ITEMS.hands;
    const swing = w && w.swingT > 0 ? Math.sin((w.swingT / 0.34) * Math.PI) : 0;
    const rec = w ? w.recoil : 0;
    const rate = Math.min(1, dt * 14);

    if (moving) {
      const animRate = st === 'prone' ? 5.2 : st === 'crouch' ? 7.0 : (sprinting ? 12.5 : 8.5);
      this.animT += dt * animRate;
    }
    const sw = moving ? Math.sin(this.animT) : 0;
    const cw = moving ? Math.cos(this.animT) : 0;

    // Default target joint angles
    let pelY = 0.88, pelRX = 0, pelRZ = 0;
    let torsoRX = 0, torsoRY = 0;
    let headRX = clamp(this.pitch * 0.55, -0.5, 0.5);
    let legLRX = 0, legRRX = 0, legLRZ = 0, legRRZ = 0, shinLRX = 0, shinRRX = 0;
    let armRRX = 0, armRRY = 0, armRRZ = 0, foreRRX = 0.15;
    let armLRX = 0, armLRY = 0, armLRZ = 0, foreLRX = 0.15;

    // 1. Stance & Locomotion (Focus on realistic Crouch Walk & Prone Belly Crawl!)
    if (st === 'stand') {
      pelY = 0.88 + (moving ? Math.abs(cw) * 0.04 : Math.sin(performance.now() * 0.0025) * 0.01);
      torsoRX = sprinting ? -0.18 : (moving ? -0.05 : 0);
      if (!this.onGround) {
        legLRX = 0.45; shinLRX = -0.6;
        legRRX = -0.25; shinRRX = -0.45;
      } else if (moving) {
        const amp = sprinting ? 0.85 : 0.58;
        legLRX = sw * amp;
        legRRX = -sw * amp;
        shinLRX = Math.min(0, -Math.max(0, -sw) * amp * 1.15 - 0.08);
        shinRRX = Math.min(0, -Math.max(0, sw) * amp * 1.15 - 0.08);
        torsoRY = sw * 0.08;
      }
    } else if (st === 'crouch') {
      // Deep stealth crouch + smooth crouched stride
      pelY = 0.54 + (moving ? Math.abs(cw) * 0.03 : 0);
      torsoRX = -0.36;
      headRX = 0.34 + clamp(this.pitch * 0.55, -0.45, 0.45);
      if (moving) {
        legLRX = 0.92 + sw * 0.48;
        legRRX = 0.92 - sw * 0.48;
        shinLRX = -1.32 - Math.max(0, -sw) * 0.35;
        shinRRX = -1.32 - Math.max(0, sw) * 0.35;
        pelRZ = sw * 0.05;
        torsoRY = sw * 0.1;
      } else {
        legLRX = 0.88; legRRX = 0.72;
        shinLRX = -1.35; shinRRX = -1.25;
      }
    } else {
      // PRONE (انبطاح): body flat on belly facing forward (-Z), elbows braced, realistic army low-crawl!
      pelY = 0.17;
      pelRX = -1.46; // head forward (-Z), legs trailing backward (+Z)
      torsoRX = 0.16; // slight upper-chest lift off the ground
      headRX = 1.24 + clamp(this.pitch * 0.4, -0.35, 0.35);
      if (moving) {
        // Authentic alternating army crawl: hips rock, opposite leg bends out & pushes, elbows pull!
        pelRZ = sw * 0.15;
        torsoRY = -sw * 0.18;
        legLRZ = -0.18 - Math.max(0, sw) * 0.38;
        legRRZ = 0.18 + Math.max(0, -sw) * 0.38;
        legLRX = Math.max(0, sw) * 0.52;
        legRRX = Math.max(0, -sw) * 0.52;
        shinLRX = -Math.max(0, sw) * 0.78 - 0.1;
        shinRRX = -Math.max(0, -sw) * 0.78 - 0.1;
      } else {
        legLRZ = -0.1; legRRZ = 0.1;
        shinLRX = -0.12; shinRRX = -0.12;
      }
    }

    // 2. Weapon-Holding Poses for EVERY weapon across Standing, Crouching, AND Prone!
    const aimP = clamp(this.pitch, -0.85, 0.85);
    const isProne = st === 'prone';
    const isTwoHandGun = ['shotgun', 'rifle', 'm4', 'm60', 'sniper'].includes(wid);

    if (isProne) {
      // Prone Weapon Holding & Crawl Arm Poses
      const crawlL = moving ? sw * 0.42 : 0;
      const crawlR = moving ? -sw * 0.32 : 0;
      if (wid === 'hands') {
        armLRX = 2.45 + crawlL; armLRZ = -0.38; foreLRX = 0.75 - crawlL * 0.5;
        armRRX = 2.45 + crawlR; armRRZ = 0.38; foreRRX = 0.75 - crawlR * 0.5;
        if (swing > 0) { armRRX += swing * 0.45; foreRRX -= swing * 0.4; }
      } else if (isTwoHandGun || wid === 'pistol' || wid === 'bow') {
        // Propped on elbows aiming rifle/sniper/M4/M60/pistol straight ahead along ground!
        armRRX = 2.45 + aimP * 0.45 - rec * 0.25 + crawlR * 0.35;
        armRRY = 0.2; armRRZ = 0.22; foreRRX = 0.52 + rec * 0.2;
        armLRX = 2.52 + aimP * 0.45 - rec * 0.2 + crawlL * 0.85;
        armLRY = -0.45; armLRZ = -0.18; foreLRX = 0.48;
      } else {
        // Prone melee tool/weapon hold (axe, pickaxe, bat, spear, machete)
        armRRX = 2.38 + crawlR * 0.4 - swing * 0.9;
        armRRZ = 0.32; foreRRX = 0.55 + swing * 0.5;
        armLRX = 2.48 + crawlL; armLRZ = -0.38; foreLRX = 0.72;
      }
    } else {
      // Standing & Crouching Weapon Holding Poses
      const crouchComp = st === 'crouch' ? 0.32 : 0;
      if (wid === 'hands') {
        const amp = sprinting ? 0.85 : (moving ? 0.48 : 0.04);
        armLRX = -sw * amp + crouchComp * 0.5; foreLRX = 0.22 + (sprinting ? 0.65 : 0.12);
        armRRX = sw * amp + crouchComp * 0.5; foreRRX = 0.22 + (sprinting ? 0.65 : 0.12);
        if (swing > 0) { armRRX = 1.45 + swing * 0.55; foreRRX = 0.5 - swing * 0.4; }
      } else if (wid === 'pistol') {
        // Two-handed Weaver pistol stance
        armRRX = 1.48 + aimP + crouchComp + rec * 0.4;
        armRRY = 0.22; foreRRX = 0.12;
        armLRX = 1.46 + aimP + crouchComp + rec * 0.35;
        armLRY = -0.34; foreLRX = 0.18;
      } else if (isTwoHandGun) {
        // Two-handed military rifle/shotgun/M4/M60/sniper stance
        const heavyDrop = wid === 'm60' ? -0.22 : 0;
        armRRX = 1.28 + aimP + crouchComp + heavyDrop + rec * 0.32;
        armRRY = 0.18; armRRZ = 0.08; foreRRX = 0.36;
        armLRX = 1.38 + aimP + crouchComp + heavyDrop + rec * 0.28;
        armLRY = -0.52; armLRZ = -0.06; foreLRX = 0.34;
      } else if (wid === 'bow') {
        armLRX = 1.52 + aimP + crouchComp; armLRY = -0.12; foreLRX = 0.08;
        armRRX = 1.4 + aimP + crouchComp; armRRY = 0.38; foreRRX = 1.15 - swing * 0.6;
      } else if (wid === 'spear') {
        armRRX = 1.05 + crouchComp + swing * 0.95; armRRY = 0.12; foreRRX = 0.45 - swing * 0.4;
        armLRX = 1.25 + crouchComp + swing * 0.5; armLRY = -0.42; foreLRX = 0.38;
      } else {
        // Melee tools (axe, pickaxe, bat, machete) — ready grip + overhead chop swing!
        armRRX = 0.88 + crouchComp + swing * 1.25;
        armRRY = 0.08 - swing * 0.25; armRRZ = 0.1;
        foreRRX = 0.58 - swing * 0.45;
        armLRX = (-sw * (moving ? 0.38 : 0)) + 0.35 + crouchComp * 0.5;
        foreLRX = 0.32;
      }
    }

    // Smooth interpolation of every joint
    R.pelvis.position.y = lerp(R.pelvis.position.y, pelY, rate);
    R.pelvis.rotation.x = lerp(R.pelvis.rotation.x, pelRX, rate);
    R.pelvis.rotation.z = lerp(R.pelvis.rotation.z, pelRZ, rate);
    R.torso.rotation.x = lerp(R.torso.rotation.x, torsoRX, rate);
    R.torso.rotation.y = lerp(R.torso.rotation.y, torsoRY, rate);
    R.head.rotation.x = lerp(R.head.rotation.x, headRX, rate);

    R.legL.rotation.x = lerp(R.legL.rotation.x, legLRX, rate);
    R.legR.rotation.x = lerp(R.legR.rotation.x, legRRX, rate);
    R.legL.rotation.z = lerp(R.legL.rotation.z, legLRZ, rate);
    R.legR.rotation.z = lerp(R.legR.rotation.z, legRRZ, rate);
    R.shinL.rotation.x = lerp(R.shinL.rotation.x, shinLRX, rate);
    R.shinR.rotation.x = lerp(R.shinR.rotation.x, shinRRX, rate);

    R.armR.rotation.x = lerp(R.armR.rotation.x, armRRX, rate);
    R.armR.rotation.y = lerp(R.armR.rotation.y, armRRY, rate);
    R.armR.rotation.z = lerp(R.armR.rotation.z, armRRZ, rate);
    R.forearmR.rotation.x = lerp(R.forearmR.rotation.x, foreRRX, rate);

    R.armL.rotation.x = lerp(R.armL.rotation.x, armLRX, rate);
    R.armL.rotation.y = lerp(R.armL.rotation.y, armLRY, rate);
    R.armL.rotation.z = lerp(R.armL.rotation.z, armLRZ, rate);
    R.forearmL.rotation.x = lerp(R.forearmL.rotation.x, foreLRX, rate);

    // Adjust weapon mount orientation cleanly for prone vs upright
    if (R.weaponMount) {
      const targetMountRX = isProne ? -Math.PI / 2 - 0.15 : -Math.PI / 2;
      R.weaponMount.rotation.x = lerp(R.weaponMount.rotation.x, targetMountRX, rate);
    }

    this.bodyRoot.position.copy(this.pos);
    this.bodyRoot.rotation.y = this.yaw;
  }

  update(dt) {
    const G = this.G;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.4);
    if (this.hp <= 0) {
      this.bodyRoot.visible = false;
      return;
    }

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
      this.bodyRoot.visible = false;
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

      if (this.viewMode === 'fp') {
        // STABILIZED FIRST-PERSON INTERIOR DRIVER VIEW:
        // Dampens rapid suspension jitter/roll so the camera stays rock-steady while allowing full free-look!
        if (!this._fpVehInit) {
          this._fpVehY = v.pos.y;
          this._fpVehPitch = v.pitch * 0.45;
          this._fpVehRoll = v.roll * 0.14;
          this._fpVehInit = true;
        } else {
          this._fpVehY = lerp(this._fpVehY, v.pos.y, Math.min(1, dt * 11));
          this._fpVehPitch = lerp(this._fpVehPitch, v.pitch * 0.45, Math.min(1, dt * 6));
          this._fpVehRoll = lerp(this._fpVehRoll, v.roll * 0.14, Math.min(1, dt * 6));
        }
        const cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
        const ex = v.pos.x + v.eyeLocal.x * cosY + v.eyeLocal.z * sinY;
        const ez = v.pos.z - v.eyeLocal.x * sinY + v.eyeLocal.z * cosY;
        const ey = this._fpVehY + v.eyeLocal.y - v.eyeLocal.z * Math.sin(this._fpVehPitch) + v.eyeLocal.x * Math.sin(this._fpVehRoll);
        G.camera.position.set(ex, ey, ez);
        G.camera.rotation.order = 'YXZ';
        G.camera.rotation.y = v.yaw + Math.PI + this.driverLookYaw;
        G.camera.rotation.x = clamp(-this._fpVehPitch - 0.08 + this.driverLookPitch, -0.85, 0.85);
        G.camera.rotation.z = -this._fpVehRoll;
      } else {
        // THIRD-PERSON CHASE CAMERA WITH FULL 360° FREE-LOOK ORBIT!
        const camD = G.settings.vehCam || 7.8;
        const orbitYaw = v.yaw + this.driverLookYaw;
        const camH = clamp(2.2 + camD * 0.16 - this.driverLookPitch * 3.8, 1.3, 6.8);
        const backX = v.pos.x - Math.sin(orbitYaw) * camD;
        const backZ = v.pos.z - Math.cos(orbitYaw) * camD;
        const gh = G.terrain.getHeight(backX, backZ);
        const midGh = G.terrain.getHeight((v.pos.x + backX) * 0.5, (v.pos.z + backZ) * 0.5);
        this._camTarget.set(backX, Math.max(v.pos.y + camH + Math.sin(v.pitch) * 1.1, gh + 1.4, midGh + 1.0), backZ);
        this._camPos.lerp(this._camTarget, Math.min(1, dt * 9));
        const lead = Math.abs(this.driverLookYaw) < 0.25 ? 2.4 : 0.4;
        this._camLook.set(
          v.pos.x + Math.sin(orbitYaw) * lead,
          v.pos.y + 1.38 - Math.sin(v.pitch) * 1.4,
          v.pos.z + Math.cos(orbitYaw) * lead
        );
        G.camera.position.copy(this._camPos);
        G.camera.lookAt(this._camLook);
      }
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
    const inWater = this.pos.y < WATER - 0.1;
    // Auto-stand if wading into water while prone
    if (inWater && this.stance === 'prone') this.setStance('stand');

    const wantSprint = (!!k['ShiftLeft'] || !!k['ShiftRight'] || this.touchSprint || (this.stance === 'stand' && this.joy.y > 0.85)) && mz > 0.2;
    if (wantSprint && (!!k['ShiftLeft'] || !!k['ShiftRight'] || this.touchSprint) && this.stance !== 'stand') {
      this.setStance('stand');
    }
    const sprinting = this.stance === 'stand' && moving && wantSprint && this.stamina > 2 && !inWater;
    this.sprinting = sprinting;

    // v1.2.1: Stamina improved by 40% — sprint drains 40% slower and recovers 40% faster
    if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 9.6);
    else this.stamina = Math.min(100, this.stamina + dt * (moving ? 12.6 : 23.8));

    const baseSpd = this.stance === 'prone' ? 1.45 : this.stance === 'crouch' ? 2.75 : (sprinting ? 8.0 : 4.7);
    const speed = baseSpd * (inWater ? 0.55 : 1);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);

    const stepX = (fx * mz + rx * mx) * speed * dt;
    const stepZ = (fz * mz + rz * mx) * speed * dt;
    this.pos.x = clamp(this.pos.x + stepX, -LIMIT, LIMIT);
    this.pos.z = clamp(this.pos.z + stepZ, -LIMIT, LIMIT);
    // 3D height-aware collision (lets player jump over fences & onto rocks/cars with ZERO invisible ceiling barrier!)
    resolveCollisions(G.grid, this.pos, 0.44, null, null, this.pos.y);

    // Gravity & floor
    const floor = this._floorHeight(this.pos.x, this.pos.z);
    if (!this.onGround || this.pos.y > floor + 0.05) {
      this.vel.y -= 20 * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y <= floor) {
        this.pos.y = floor;
        this.vel.y = 0;
        this.onGround = true;
      }
    } else {
      this.pos.y = floor;
      this.vel.y = 0;
      this.onGround = true;
    }

    // Footstep sound (silent when crouching/prone — stealth!)
    if (moving && this.onGround) {
      this.stepDist += Math.hypot(stepX, stepZ);
      const stride = this.stance === 'prone' ? 1.3 : this.stance === 'crouch' ? 1.85 : (sprinting ? 2.6 : 2.1);
      if (this.stepDist > stride) {
        this.stepDist = 0;
        if (this.stance === 'stand') G.audio.step(inWater);
      }
    }

    // Smooth eye height interpolation (1.65 stand / 1.05 crouch / 0.42 prone)
    this.eyeH = lerp(this.eyeH, EYE_H[this.stance] || EYE_H.stand, Math.min(1, dt * 11));

    // Animate 3rd-person survivor character
    this._animateBody(dt, moving, sprinting, speed);

    // Camera positioning (1st-person OR 3rd-person over-the-shoulder with wall & terrain collision!)
    const bob = moving && this.onGround
      ? Math.sin(performance.now() * (this.stance === 'prone' ? 0.0055 : sprinting ? 0.013 : 0.0095))
        * (this.stance === 'prone' ? 0.018 : sprinting ? 0.075 : 0.045)
      : 0;

    const isScopeActive = !!(G.weapons && G.weapons.scoped && G.weapons.def.scope);
    if (this.viewMode === 'tp' && !isScopeActive) {
      const pivotY = this.pos.y + Math.max(0.42, this.eyeH - 0.1);
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const desiredDist = this.stance === 'prone' ? 2.65 : this.stance === 'crouch' ? 3.1 : 3.55;
      // Camera ray backward from player shoulder along (-forward, -pitch)
      const bdx = -fx * cp, bdy = -sp, bdz = -fz * cp;
      let camDist = desiredDist;
      const hLen = Math.hypot(bdx, bdz) || 0.001;
      const cols = G.grid.query(this.pos.x + bdx * 1.5, this.pos.z + bdz * 1.5, desiredDist + 1.5);
      for (const c of cols) {
        if (!c.solid || c.disabled) continue;
        const t2 = rayCollider2D(this.pos.x, this.pos.z, bdx / hLen, bdz / hLen, c);
        const t3 = t2 / hLen;
        if (t3 > 0.25 && t3 - 0.35 < camDist) {
          if (c.top !== undefined && pivotY + 0.22 + bdy * t3 > c.top + 0.25) continue;
          camDist = Math.max(0.65, t3 - 0.35);
        }
      }
      const shOff = 0.36;
      const cx = this.pos.x + rx * shOff + bdx * camDist;
      const cz = this.pos.z + rz * shOff + bdz * camDist;
      const gh = G.terrain.getHeight(cx, cz);
      const cy = Math.max(pivotY + 0.22 + bdy * camDist, gh + 0.35);
      G.camera.position.set(cx, cy, cz);
      G.camera.rotation.order = 'YXZ';
      G.camera.rotation.y = this.yaw;
      G.camera.rotation.x = this.pitch;
      G.camera.rotation.z = 0;
    } else {
      G.camera.position.set(this.pos.x, this.pos.y + this.eyeH + bob, this.pos.z);
      G.camera.rotation.order = 'YXZ';
      G.camera.rotation.y = this.yaw;
      G.camera.rotation.x = this.pitch;
      G.camera.rotation.z = 0;
    }

    this.interactTarget = this._findInteractable();
    G.weapons.update(dt, moving, sprinting);
  }
}
