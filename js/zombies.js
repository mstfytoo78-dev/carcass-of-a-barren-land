import * as THREE from 'three';
import { clamp, angleLerp, resolveCollisions, raySphere, pointInCollider, hasLineOfSight } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { rollLoot } from './items.js';

const TYPES = {
  walker:   { name: 'سائر',          hp: 85,  speed: 2.8, chase: 4.5, dmg: 12, scale: 1.0,  skin: 0x5c6e52, shirt: 0x3b444b, pants: 0x2a2d34, eye: 0xddee55, xp: 1 },
  runner:   { name: 'عدّاء',         hp: 65,  speed: 4.2, chase: 6.9, dmg: 11, scale: 0.94, skin: 0x6f5a52, shirt: 0x5e2824, pants: 0x262426, eye: 0xff4422, xp: 2 },
  brute:    { name: 'عملاق مدرّع',   hp: 260, speed: 2.3, chase: 4.2, dmg: 26, scale: 1.4,  skin: 0x4b5c49, shirt: 0x2c3329, pants: 0x222620, eye: 0xffaa22, xp: 4 },
  spitter:  { name: 'بصّاق سام',     hp: 75,  speed: 2.6, chase: 4.0, dmg: 14, scale: 0.98, skin: 0x4b7c3a, shirt: 0x2a4726, pants: 0x202b20, eye: 0x55ff33, xp: 3, ranged: true },
  screamer: { name: 'القائد الصارخ', hp: 90,  speed: 3.1, chase: 5.2, dmg: 13, scale: 1.04, skin: 0x8e9688, shirt: 0x25252b, pants: 0x1e1e22, eye: 0xff22aa, xp: 3, leader: true },
};

const DAY_TEMPLATES = [
  { name: 'متجول منفرد', members: ['walker'] },
  { name: 'دورية نهارية', members: ['walker', 'walker'] },
];

const SQUAD_TEMPLATES = [
  { name: 'فرقة متجولة',   members: ['walker', 'walker', 'walker', 'runner'] },
  { name: 'فرقة الصيادين', members: ['screamer', 'runner', 'runner', 'walker'] },
  { name: 'فرقة سامة',     members: ['spitter', 'walker', 'walker', 'runner'] },
  { name: 'فرقة مدرّعة',   members: ['brute', 'screamer', 'walker', 'runner', 'spitter'] },
];

// Shared geometries & materials for high mobile FPS
let GEO = null;
let MATS = null;
let FLASH_MAT = null;
function ensureAssets() {
  if (GEO) return;
  GEO = {
    head: new THREE.BoxGeometry(0.36, 0.38, 0.36),
    eye: new THREE.BoxGeometry(0.07, 0.05, 0.05),
    torso: new THREE.BoxGeometry(0.48, 0.64, 0.28),
    armor: new THREE.BoxGeometry(0.56, 0.48, 0.34),
    limb: new THREE.BoxGeometry(0.16, 0.62, 0.16),
    leg: new THREE.BoxGeometry(0.18, 0.68, 0.18),
    boil: new THREE.IcosahedronGeometry(0.12, 0),
  };
  FLASH_MAT = new THREE.MeshStandardMaterial({ color: 0xcc3333, emissive: 0x661111, roughness: 0.7 });
  MATS = {};
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x3a3f3a, roughness: 0.55, metalness: 0.35 });
  const boilMat = new THREE.MeshBasicMaterial({ color: 0x66ff33 });
  for (const [k, t] of Object.entries(TYPES)) {
    MATS[k] = {
      skin: new THREE.MeshStandardMaterial({ color: t.skin, roughness: 0.85 }),
      shirt: new THREE.MeshStandardMaterial({ color: t.shirt, roughness: 0.9 }),
      pants: new THREE.MeshStandardMaterial({ color: t.pants, roughness: 0.9 }),
      eye: new THREE.MeshBasicMaterial({ color: t.eye }),
      vest: vestMat,
      boil: boilMat,
    };
  }
}

function buildZombieRig(type) {
  ensureAssets();
  const t = TYPES[type];
  const m = MATS[type];

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(GEO.torso, m.shirt);
  torso.position.y = 1.02;
  torso.castShadow = true;
  body.add(torso);

  if (type === 'brute') {
    const vest = new THREE.Mesh(GEO.armor, m.vest);
    vest.position.y = 1.06;
    vest.castShadow = true;
    body.add(vest);
  }
  if (type === 'spitter') {
    for (const [bx, by, bz] of [[0.18, 1.15, 0.14], [-0.15, 0.96, 0.14], [0, 1.2, -0.14]]) {
      const b = new THREE.Mesh(GEO.boil, m.boil);
      b.position.set(bx, by, bz);
      body.add(b);
    }
  }

  const head = new THREE.Mesh(GEO.head, m.skin);
  head.position.set(0, 1.54, 0.04);
  head.castShadow = true;
  body.add(head);

  const eyeL = new THREE.Mesh(GEO.eye, m.eye); eyeL.position.set(-0.09, 0.03, 0.17);
  const eyeR = new THREE.Mesh(GEO.eye, m.eye); eyeR.position.set(0.09, 0.03, 0.17);
  head.add(eyeL, eyeR);

  const mkLimb = (geo, mat, x, y, offY) => {
    const piv = new THREE.Group();
    piv.position.set(x, y, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = offY;
    mesh.castShadow = true;
    piv.add(mesh);
    body.add(piv);
    return piv;
  };
  const armL = mkLimb(GEO.limb, m.skin, -0.34, 1.28, -0.26);
  const armR = mkLimb(GEO.limb, m.skin, 0.34, 1.28, -0.26);
  const legL = mkLimb(GEO.leg, m.pants, -0.14, 0.68, -0.34);
  const legR = mkLimb(GEO.leg, m.pants, 0.14, 0.68, -0.34);

  root.scale.setScalar(t.scale);
  return { root, body, head, torso, armL, armR, legL, legR, baseSkin: m.skin, baseShirt: m.shirt };
}

const TYPE_LIST = ['walker', 'runner', 'brute', 'spitter', 'screamer'];

export class Zombies {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.terrain = G.terrain;
    this.grid = G.grid;
    this.list = [];
    this.byNetId = new Map();
    this.nextNetId = 1;
    this.maxCount = G.quality.maxZombies;
    this.spawnTimer = 2.0;
    this.nextSquadId = 1;
    this.kills = 0;
    this.headshots = 0;
  }

  spawnSquad(cx, cz, templateIdx, dayMode = false) {
    const pool = dayMode ? DAY_TEMPLATES : SQUAD_TEMPLATES;
    const tpl = pool[templateIdx !== undefined ? (templateIdx % pool.length) : Math.floor(Math.random() * pool.length)];
    const squadId = this.nextSquadId++;
    let spawned = 0;
    for (let i = 0; i < tpl.members.length; i++) {
      if (this.list.length >= (this._effMax || this.maxCount)) break;
      const a = (i / tpl.members.length) * Math.PI * 2 + Math.random() * 0.6;
      const d = 1.6 + Math.random() * 3.5;
      const x = clamp(cx + Math.cos(a) * d, -LIMIT, LIMIT);
      const z = clamp(cz + Math.sin(a) * d, -LIMIT, LIMIT);
      const y = this.terrain.getHeight(x, z);
      if (y < WATER + 0.5) continue;
      this.spawnOne(tpl.members[i], x, z, squadId, tpl.name);
      spawned++;
    }
    return spawned;
  }

  // Returns false if ANY solid wall/building/barricade/rock/wreck blocks line of sight
  hasLOS(zx, zz, px, pz, zy = null, py = null) {
    return hasLineOfSight(this.grid, zx, zz, px, pz, zy, py);
  }

  spawnOne(type, x, z, squadId = 0, squadName = '', opts = {}) {
    const t = TYPES[type] || TYPES.walker;
    const rig = buildZombieRig(type);
    const y = opts.y !== undefined ? opts.y : this.terrain.getHeight(x, z);
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);
    if (this.G.engine) this.G.engine.applyToObject(rig.root);

    const sleeping = !!opts.sleeping;
    if (sleeping) {
      rig.body.rotation.x = -Math.PI / 2;
      rig.body.position.y = 0.22;
    }

    const canSwim = type === 'brute'
      ? false
      : (opts.canSwim !== undefined ? !!opts.canSwim : Math.random() < (type === 'runner' ? 0.72 : 0.52));

    const netId = opts.netId ? Number(opts.netId) : (this.nextNetId++);
    if (netId >= this.nextNetId) this.nextNetId = netId + 1;
    const initYaw = opts.yaw !== undefined ? opts.yaw : Math.random() * Math.PI * 2;

    const zmb = {
      kind: 'zombie',
      netId,
      isRemoteSynced: !!opts.remoteSynced,
      type,
      spec: t,
      squadId,
      squadName,
      pos: new THREE.Vector3(x, y, z),
      netTargetPos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: initYaw,
      netTargetYaw: initYaw,
      hp: opts.hp !== undefined ? Number(opts.hp) : t.hp,
      maxHp: t.hp,
      alive: true,
      sleeping,
      wakeT: 0,
      persistent: sleeping,
      deathT: 0,
      canSwim,
      swimming: false,
      drowning: false,
      bubbleCd: 0,
      alert: false,
      alertPos: new THREE.Vector3(),
      canSee: false,
      losCd: Math.random() * 0.25,
      lostT: 0,
      wanderT: 2 + Math.random() * 5,
      wanderYaw: Math.random() * Math.PI * 2,
      atkCd: 0,
      spitCd: 2 + Math.random() * 2,
      screamCd: 0,
      groanCd: 4 + Math.random() * 10,
      flashT: 0,
      animT: Math.random() * 10,
      rig,
    };
    this.list.push(zmb);
    this.byNetId.set(netId, zmb);
    return zmb;
  }

  // Spawn rare sleeping zombies inside buildings, ruins, and huge towers!
  spawnBuildingSleepers() {
    const spots = this.G.props && this.G.props.sleepSpots;
    if (!spots || !spots.length) return;
    let count = 0;
    for (const sp of spots) {
      if (count >= 12) break;
      if (Math.random() > 0.28) continue; // Rare! ~28% of building spots have a sleeping zombie
      const type = Math.random() < 0.25 ? 'runner' : 'walker';
      this.spawnOne(type, sp.x, sp.z, 0, 'نائم', { sleeping: true, y: sp.y });
      count++;
    }
  }

  _voicePitch(z) {
    return z.type === 'brute' ? 0.68 : z.type === 'runner' ? 1.22 : z.type === 'spitter' ? 1.1 : 0.96;
  }

  wakeUp(zmb, x, z, announce = true) {
    if (!zmb.sleeping || !zmb.alive) return;
    zmb.sleeping = false;
    zmb.wakeT = 0.72;
    zmb.alert = true;
    zmb.lostT = 0;
    zmb.alertPos.set(x, zmb.pos.y, z);
    this.G.audio.groan(0.68, this._voicePitch(zmb), 'aggro');
    if (announce) this.G.ui.toast('😱 أيقظت زومبي نائم بالصوت!');
  }

  // Alert nearby zombies (and wake up sleeping ones!) to gunfire, screams, or engines
  alertNoise(x, z, radius) {
    if (this.G.caves && this.G.caves.alertNoise) this.G.caves.alertNoise(x, z, radius);
    let wokeAny = false;
    for (const zmb of this.list) {
      if (!zmb.alive) continue;
      const d = Math.hypot(zmb.pos.x - x, zmb.pos.z - z);
      if (zmb.sleeping) {
        if (d <= radius * 0.7) {
          this.wakeUp(zmb, x, z, !wokeAny);
          wokeAny = true;
        }
        continue;
      }
      if (d <= radius) {
        zmb.alert = true;
        zmb.lostT = 0;
        zmb.alertPos.set(x, 0, z);
      }
    }
  }

  alertSquad(squadId, x, z) {
    if (!squadId) return;
    for (const zmb of this.list) {
      if (zmb.alive && !zmb.sleeping && zmb.squadId === squadId) {
        zmb.alert = true;
        zmb.alertPos.set(x, 0, z);
      }
    }
  }

  // Raycast for firearms: returns {zombie, dist, head, point} or null
  raycast(origin, dir, maxDist) {
    let best = null, bestD = maxDist;
    const c = new THREE.Vector3();
    for (const z of this.list) {
      if (!z.alive) continue;
      const sc = z.spec.scale;
      if (z.sleeping) {
        c.set(z.pos.x, z.pos.y + 0.32, z.pos.z);
        const ts = raySphere(origin, dir, c, 0.65 * sc);
        if (ts < bestD) { bestD = ts; best = { zombie: z, dist: ts, head: false }; }
        continue;
      }
      c.set(z.pos.x, z.pos.y + 1.54 * sc, z.pos.z);
      const th = raySphere(origin, dir, c, 0.28 * sc);
      if (th < bestD) { bestD = th; best = { zombie: z, dist: th, head: true }; }
      c.set(z.pos.x, z.pos.y + 0.95 * sc, z.pos.z);
      const tb = raySphere(origin, dir, c, 0.44 * sc);
      if (tb < bestD) { bestD = tb; best = { zombie: z, dist: tb, head: false }; }
    }
    if (best) best.point = origin.clone().addScaledVector(dir, best.dist);
    return best;
  }

  // Segment check for arrows
  hitSegment(a, b, dmg) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) return null;
    dir.divideScalar(len);
    const hit = this.raycast(a, dir, len);
    if (!hit) return null;
    this.damage(hit.zombie, dmg, hit.head, dir.x * 2.5, dir.z * 2.5, hit.point);
    return hit;
  }

  damage(z, dmg, head = false, kx = 0, kz = 0, hitPoint = null, opts = {}) {
    if (!z || !z.alive) return;
    const mp = this.G.mp;
    const isGuest = !!(mp && typeof mp.isCoopGuest === 'function' && mp.isCoopGuest());
    const p = hitPoint || new THREE.Vector3(z.pos.x, z.pos.y + (head ? 1.5 : 1.0) * z.spec.scale, z.pos.z);
    const d = Math.hypot(z.pos.x - this.G.player.pos.x, z.pos.z - this.G.player.pos.z);
    const vVol = clamp((1 - d / 42) * 0.65, 0.08, 0.65);

    // Co-Op Guest: show instant blood/flash feedback and forward authoritative hit to Host!
    if (isGuest && !opts.fromHost) {
      z.flashT = 0.14;
      z.alert = true;
      if (z.sleeping) { z.sleeping = false; z.wakeT = 0.4; }
      const mult = head ? 2.2 : 1.0;
      z.hp = Math.max(1, z.hp - dmg * mult);
      this.G.particles.blood(p.x, p.y, p.z, head);
      this.G.audio.zombieHurt(vVol * 0.8, this._voicePitch(z));
      if (typeof mp.sendZombieHit === 'function') {
        mp.sendZombieHit(z.netId, dmg, !!head, kx, kz);
      }
      return;
    }

    const attackerPos = opts.attackerPos || this.G.player.pos;
    if (z.sleeping) this.wakeUp(z, attackerPos.x, attackerPos.z, !opts.fromGuest);
    const mult = head ? 2.2 : 1.0;
    z.hp -= dmg * mult;
    z.flashT = 0.14;
    z.alert = true;
    z.lostT = 0;
    z.alertPos.copy(attackerPos);
    this.alertSquad(z.squadId, attackerPos.x, attackerPos.z);
    z.vel.x += kx; z.vel.z += kz;
    this.G.particles.blood(p.x, p.y, p.z, head);

    if (z.hp <= 0) {
      z.alive = false;
      z.deathT = 0;
      const myId = mp ? mp.myId : '';
      const killerId = opts.killerId || myId;
      const killedByLocal = !opts.fromGuest || !killerId || killerId === myId;
      if (killedByLocal) {
        this.kills++;
        if (head) this.headshots++;
        if (this.G.ach) {
          this.G.ach.inc('kills', 1);
          if (head) this.G.ach.inc('headshots', 1);
        }
        if (this.G.rankings) this.G.rankings.recordKill(1);
        this.G.ui.onKill(z.spec.name, head);
      }
      this.G.audio.zombieDeath(vVol, this._voicePitch(z));
      // drop loot bag occasionally (guaranteed for brutes/screamers)
      if (z.type === 'brute' || z.type === 'screamer' || Math.random() < 0.35) {
        const loot = rollLoot('zombie', z.type === 'brute' ? 3 : 2);
        this.G.props.dropBag(z.pos.x, z.pos.z, loot);
      }
      if (mp && typeof mp.broadcastZombieDeath === 'function') {
        mp.broadcastZombieDeath(z.netId, killerId, !!head);
      }
    } else {
      this.G.audio.zombieHurt(vVol * 0.8, this._voicePitch(z));
    }
  }

  clearForGuestSync() {
    for (const z of this.list) {
      if (z.rig && z.rig.root) this.scene.remove(z.rig.root);
    }
    this.list = [];
    this.byNetId.clear();
  }

  getNetSnapshot() {
    const out = [];
    const maxN = Math.min(this.list.length, 48);
    for (let i = 0; i < this.list.length && out.length < maxN; i++) {
      const z = this.list[i];
      if (!z.alive) continue;
      const ti = Math.max(0, TYPE_LIST.indexOf(z.type));
      const flags = (z.sleeping ? 1 : 0) | (z.alert ? 2 : 0) | (z.swimming ? 4 : 0) | (z.drowning ? 8 : 0);
      out.push([
        z.netId,
        ti,
        Number(z.pos.x.toFixed(1)),
        Number(z.pos.y.toFixed(1)),
        Number(z.pos.z.toFixed(1)),
        Number(z.yaw.toFixed(2)),
        Math.max(1, Math.round(z.hp)),
        flags,
      ]);
    }
    return out;
  }

  applyNetSnapshot(arr) {
    if (!Array.isArray(arr)) return;
    const seen = new Set();
    for (let i = 0; i < arr.length; i++) {
      const row = arr[i];
      if (!Array.isArray(row) || row.length < 7) continue;
      const netId = Number(row[0]);
      if (!netId) continue;
      seen.add(netId);
      const type = TYPE_LIST[Number(row[1]) || 0] || 'walker';
      const x = Number(row[2]) || 0;
      const y = Number(row[3]) || 0;
      const zc = Number(row[4]) || 0;
      const yaw = Number(row[5]) || 0;
      const hp = Number(row[6]) || 50;
      const flags = Number(row[7]) || 0;
      const sleeping = !!(flags & 1);
      const alert = !!(flags & 2);
      const swimming = !!(flags & 4);
      const drowning = !!(flags & 8);

      let zmb = this.byNetId.get(netId);
      if (!zmb) {
        zmb = this.spawnOne(type, x, zc, 0, '', {
          netId,
          y,
          yaw,
          hp,
          sleeping,
          remoteSynced: true,
        });
      }
      if (!zmb.alive) continue;
      const wasSleeping = zmb.sleeping;
      zmb.sleeping = sleeping;
      if (wasSleeping && !sleeping) zmb.wakeT = 0.55;
      zmb.alert = alert;
      zmb.swimming = swimming;
      zmb.drowning = drowning;
      zmb.hp = Math.min(zmb.maxHp, Math.max(1, hp));
      zmb.netTargetPos.set(x, y, zc);
      zmb.netTargetYaw = yaw;
      if (zmb.pos.distanceTo(zmb.netTargetPos) > 18) {
        zmb.pos.copy(zmb.netTargetPos);
        zmb.yaw = yaw;
      }
    }
    // Cleanly remove any alive synced zombie no longer active on Host
    for (let i = this.list.length - 1; i >= 0; i--) {
      const z = this.list[i];
      if (z.alive && !seen.has(z.netId)) {
        this.scene.remove(z.rig.root);
        this.byNetId.delete(z.netId);
        this.list.splice(i, 1);
      }
    }
  }

  applyRemoteHit(zid, dmg, head, kx, kz, attackerId) {
    const z = this.byNetId.get(Number(zid));
    if (!z || !z.alive) return;
    let attackerPos = this.G.player.pos;
    if (this.G.mp && this.G.mp.remotePlayers && attackerId) {
      const rp = this.G.mp.remotePlayers.get(attackerId);
      if (rp && rp.pos) attackerPos = rp.pos;
    }
    this.damage(z, Number(dmg) || 15, !!head, Number(kx) || 0, Number(kz) || 0, null, {
      fromGuest: true,
      killerId: attackerId || '',
      attackerPos,
    });
  }

  applyRemoteDeath(zid, killerId, head) {
    const z = this.byNetId.get(Number(zid));
    if (!z || !z.alive) return;
    z.alive = false;
    z.hp = 0;
    z.deathT = 0;
    const d = Math.hypot(z.pos.x - this.G.player.pos.x, z.pos.z - this.G.player.pos.z);
    const vVol = clamp((1 - d / 42) * 0.65, 0.08, 0.65);
    this.G.particles.blood(z.pos.x, z.pos.y + (head ? 1.5 : 1.0) * z.spec.scale, z.pos.z, !!head);
    this.G.audio.zombieDeath(vVol, this._voicePitch(z));
    if (killerId && this.G.mp && killerId === this.G.mp.myId) {
      this.kills++;
      if (head) this.headshots++;
      if (this.G.ach) {
        this.G.ach.inc('kills', 1);
        if (head) this.G.ach.inc('headshots', 1);
      }
      if (this.G.rankings) this.G.rankings.recordKill(1);
      this.G.ui.onKill(z.spec.name, !!head);
    }
  }

  _collectTargets() {
    const p = this.G.player;
    const targets = [{
      pos: p.pos,
      hp: p.hp,
      stance: p.stance,
      sprinting: p.sprinting,
      vehicle: p.vehicle,
      eyeH: p.eyeH || 1.4,
      isLocal: true,
    }];
    const mp = this.G.mp;
    if (mp && mp.remotePlayers && mp.remotePlayers.size > 0) {
      const now = Date.now();
      for (const rp of mp.remotePlayers.values()) {
        if (!rp || rp.hp <= 0 || !rp.inWorld) continue;
        if (now - (rp.lastSeen || 0) > 12000) continue;
        targets.push({
          pos: rp.pos,
          hp: rp.hp,
          stance: rp.stance || 'stand',
          sprinting: false,
          vehicle: rp.vehIdx >= 0 && this.G.vehicles && this.G.vehicles.list[rp.vehIdx] ? this.G.vehicles.list[rp.vehIdx] : null,
          eyeH: rp.stance === 'prone' ? 0.45 : rp.stance === 'crouch' ? 1.05 : 1.45,
          isLocal: false,
        });
      }
    }
    return targets;
  }

  // Smart Navigation Helper: routes zombies through building doorways, inside houses to search,
  // and smoothly up/down multi-story staircases when the player is on an upper floor or rooftop!
  _getSmartNavTarget(z, tx, ty, tz) {
    const blds = this.G.props && this.G.props.navBuildings;
    if (!blds || blds.length === 0) return { x: tx, z: tz, navigating: false };

    let tgtBld = null;
    let zBld = null;
    for (let bi = 0; bi < blds.length; bi++) {
      const b = blds[bi];
      if (!tgtBld && Math.abs(tx - b.cx) <= b.hx + 0.5 && Math.abs(tz - b.cz) <= b.hz + 0.5) {
        tgtBld = b;
      }
      if (!zBld && Math.abs(z.pos.x - b.cx) <= b.hx + 0.35 && Math.abs(z.pos.z - b.cz) <= b.hz + 0.35) {
        zBld = b;
      }
      if (tgtBld && zBld) break;
    }

    // 1. Target is inside/atop a building and zombie is OUTSIDE -> route cleanly through the doorway!
    if (tgtBld && zBld !== tgtBld && tgtBld.doors.length > 0) {
      let bestDoor = tgtBld.doors[0];
      let bestD = Infinity;
      for (const dr of tgtBld.doors) {
        const dd = Math.hypot(dr.outX - z.pos.x, dr.outZ - z.pos.z);
        if (dd < bestD) { bestD = dd; bestDoor = dr; }
      }
      // First approach outside threshold, then step straight inside through the doorway!
      if (bestD > 1.75) {
        return { x: bestDoor.outX, z: bestDoor.outZ, navigating: true };
      }
      return { x: bestDoor.inX, z: bestDoor.inZ, navigating: true };
    }

    // 2. Zombie is INSIDE a building while target is OUTSIDE on ground -> exit via doorway if blocked!
    if (zBld && tgtBld !== zBld && zBld.doors.length > 0 && Math.abs(ty - z.pos.y) < 1.5) {
      // If zombie is on an upper floor, descend stairs first!
      if (zBld.stairs.length > 0 && z.pos.y > zBld.baseY + 1.8) {
        for (const st of zBld.stairs) {
          if (Math.abs(st.toY - z.pos.y) < 2.0 && st.fromY < z.pos.y - 0.8) {
            const dTop = Math.hypot(st.topX - z.pos.x, st.topZ - z.pos.z);
            if (z.pos.y > st.toY - 0.6 && dTop > 1.4) return { x: st.topX, z: st.topZ, navigating: true };
            if (z.pos.y > (st.fromY + st.toY) * 0.5) return { x: st.midX, z: st.midZ, navigating: true };
            return { x: st.botX, z: st.botZ, navigating: true };
          }
        }
      }
      if (!z.canSee) {
        const dr = zBld.doors[0];
        const dIn = Math.hypot(dr.inX - z.pos.x, dr.inZ - z.pos.z);
        if (dIn > 1.6) return { x: dr.inX, z: dr.inZ, navigating: true };
        return { x: dr.outX, z: dr.outZ, navigating: true };
      }
    }

    // 3. Multi-story Staircase CLIMBING (Player on upper floor or rooftop!)
    const activeBld = zBld || tgtBld;
    if (activeBld && activeBld.stairs.length > 0) {
      const dyUp = ty - z.pos.y;
      if (dyUp > 1.1) {
        for (const st of activeBld.stairs) {
          if (Math.abs(st.fromY - z.pos.y) < 2.0 && st.toY > z.pos.y + 0.8) {
            const dBot = Math.hypot(st.botX - z.pos.x, st.botZ - z.pos.z);
            if (z.pos.y < st.fromY + 0.65 && dBot > 1.45) {
              return { x: st.botX, z: st.botZ, navigating: true };
            }
            if (z.pos.y < (st.fromY + st.toY) * 0.52) {
              return { x: st.midX, z: st.midZ, navigating: true };
            }
            return { x: st.topX, z: st.topZ, navigating: true };
          }
        }
      } else if (dyUp < -1.5) {
        // Descend staircase to chase player downstairs!
        for (const st of activeBld.stairs) {
          if (Math.abs(st.toY - z.pos.y) < 2.0 && st.fromY < z.pos.y - 0.8) {
            const dTop = Math.hypot(st.topX - z.pos.x, st.topZ - z.pos.z);
            if (z.pos.y > st.toY - 0.65 && dTop > 1.45) {
              return { x: st.topX, z: st.topZ, navigating: true };
            }
            if (z.pos.y > (st.fromY + st.toY) * 0.48) {
              return { x: st.midX, z: st.midZ, navigating: true };
            }
            return { x: st.botX, z: st.botZ, navigating: true };
          }
        }
      }
    }

    return { x: tx, z: tz, navigating: false };
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    const night = G.sky.isNight;
    const blood = G.sky.bloodMoon;
    const mp = G.mp;
    const isGuest = !!(mp && typeof mp.isCoopGuest === 'function' && mp.isCoopGuest());
    const visDist = (G.viewDist || (G.quality && G.quality.viewDist) || 120) + 12;

    // ─── CO-OP GUEST MODE: smoothly interpolate Host-authoritative zombies! ───
    if (isGuest) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const z = this.list[i];
        if (!z.alive) {
          z.deathT += dt;
          const f = Math.min(1, z.deathT / 0.5);
          z.rig.body.rotation.x = -f * (Math.PI / 2);
          z.rig.body.position.y = f * 0.25;
          if (z.deathT > 8) z.rig.root.position.y -= dt * 0.4;
          if (z.deathT > 11) {
            this.scene.remove(z.rig.root);
            this.byNetId.delete(z.netId);
            this.list.splice(i, 1);
          }
          continue;
        }

        const prevX = z.pos.x, prevZ = z.pos.z;
        const rate = Math.min(1, dt * 11);
        z.pos.lerp(z.netTargetPos, rate);
        z.yaw = angleLerp(z.yaw, z.netTargetYaw, Math.min(1, dt * 12));
        const moved = Math.hypot(z.pos.x - prevX, z.pos.z - prevZ);
        const effSpd = clamp(moved / Math.max(dt, 0.008), 0, 8);

        const dx = p.pos.x - z.pos.x, dz = p.pos.z - z.pos.z, dy = Math.abs(p.pos.y - z.pos.y);
        const dist = Math.hypot(dx, dz);
        z.rig.root.visible = dist < visDist;

        if (z.flashT > 0) {
          z.flashT -= dt;
          const matH = z.flashT > 0 ? FLASH_MAT : z.rig.baseSkin;
          const matT = z.flashT > 0 ? FLASH_MAT : z.rig.baseShirt;
          if (z.rig.head.material !== matH) z.rig.head.material = matH;
          if (z.rig.torso.material !== matT) z.rig.torso.material = matT;
        }

        if (z.atkCd > 0) z.atkCd -= dt;
        z.groanCd -= dt;
        if (!z.sleeping && z.groanCd <= 0 && dist < 34) {
          z.groanCd = z.alert ? (4.0 + Math.random() * 5.0) : (6.5 + Math.random() * 9.0);
          G.audio.groan(clamp((1 - dist / 34) * 0.52, 0.04, 0.52), this._voicePitch(z), z.alert ? 'aggro' : 'idle');
        }

        if (z.sleeping) {
          z.rig.body.rotation.x = -Math.PI / 2;
          z.rig.body.position.y = 0.22;
        } else if (z.wakeT > 0) {
          z.wakeT = Math.max(0, z.wakeT - dt);
          const f = z.wakeT / 0.55;
          z.rig.body.rotation.x = -f * (Math.PI / 2);
          z.rig.body.position.y = f * 0.22;
        } else {
          z.rig.body.rotation.x = 0;
          z.rig.body.position.y = 0;

          // Local melee attack check against Guest player so synced zombies genuinely threaten Guest too!
          const reach = (p.vehicle ? 2.6 : 1.75) * (z.type === 'brute' ? 1.25 : 1);
          if (dist < reach && dy < 1.85 && z.atkCd <= 0 && p.hp > 0 && !z.drowning
              && this.hasLOS(z.pos.x, z.pos.z, p.pos.x, p.pos.z, z.pos.y + 1.0, p.pos.y + 1.0)) {
            z.atkCd = z.type === 'runner' ? 0.85 : 1.2;
            G.audio.zombieAttack(0.68, this._voicePitch(z));
            if (p.vehicle) {
              p.vehicle.hp = Math.max(0, p.vehicle.hp - z.spec.dmg * 0.55);
              G.audio.carHit();
              if (p.vehicle.hp <= 0) p.damage(z.spec.dmg * 0.5, z.spec.name);
            } else {
              p.damage(z.spec.dmg, z.spec.name);
            }
          }

          z.animT += dt * (z.swimming ? 6.8 : z.drowning ? 11.0 : (effSpd * 1.9 + 1.2));
          const sw = Math.sin(z.animT);
          if (z.swimming) {
            z.rig.body.rotation.x = 1.18;
            z.rig.body.position.y = 0.82;
            z.rig.body.rotation.z = sw * 0.14;
            z.rig.armL.rotation.x = -2.35 + sw * 0.95;
            z.rig.armR.rotation.x = -2.35 - sw * 0.95;
            z.rig.legL.rotation.x = sw * 0.55;
            z.rig.legR.rotation.x = -sw * 0.55;
          } else if (z.drowning) {
            z.rig.body.rotation.x = -0.18 + Math.sin(z.animT * 0.7) * 0.16;
            z.rig.body.position.y = 0;
            z.rig.body.rotation.z = sw * 0.22;
            z.rig.armL.rotation.x = -2.65 + sw * 0.65;
            z.rig.armR.rotation.x = -2.65 - sw * 0.65;
            z.rig.legL.rotation.x = sw * 0.4;
            z.rig.legR.rotation.x = -sw * 0.4;
          } else {
            const stride = effSpd > 0.25 ? 0.65 : 0.08;
            z.rig.legL.rotation.x = sw * stride;
            z.rig.legR.rotation.x = -sw * stride;
            const atkSwing = z.atkCd > 0.7 ? Math.sin((z.atkCd - 0.7) * 10) * 0.7 : 0;
            z.rig.armL.rotation.x = -1.35 + sw * 0.2 - atkSwing;
            z.rig.armR.rotation.x = -1.35 - sw * 0.2 - atkSwing;
            z.rig.body.rotation.z = Math.sin(z.animT * 0.5) * 0.05;
          }
        }
        z.rig.root.position.copy(z.pos);
        z.rig.root.rotation.y = z.yaw;
      }
      return;
    }

    // ─── SOLO / CO-OP HOST AUTHORITATIVE SIMULATION ───
    const targets = this._collectTargets();

    // Daytime has far fewer zombies (4-7); Night unleashes full squads; Blood Moon unleashes a
    // HUGE surge well past the normal cap, fast, before the horde attacks.
    this.spawnTimer -= dt;
    const dayCap = Math.min(7, Math.max(4, Math.floor(this.maxCount * 0.22)));
    const bloodCap = Math.ceil(this.maxCount * 2.4);
    this._effMax = blood ? bloodCap : this.maxCount; // squad spawns below respect this, not maxCount
    const targetCount = blood ? bloodCap : night ? Math.floor(this.maxCount * 0.85) : dayCap;
    if (this.spawnTimer <= 0 && this.list.length < targetCount) {
      this.spawnTimer = blood ? 2.2 : night ? 7.5 : 26.0;
      const anchor = targets[Math.floor(Math.random() * targets.length)] || targets[0];
      const ang = Math.random() * Math.PI * 2;
      const dist = night || blood ? (44 + Math.random() * 44) : (62 + Math.random() * 42);
      const sx = clamp(anchor.pos.x + Math.cos(ang) * dist, -LIMIT + 10, LIMIT - 10);
      const sz = clamp(anchor.pos.z + Math.sin(ang) * dist, -LIMIT + 10, LIMIT - 10);
      if (this.terrain.getHeight(sx, sz) > WATER + 0.6) {
        if (!night && !blood) {
          this.spawnSquad(sx, sz, Math.floor(Math.random() * DAY_TEMPLATES.length), true);
        } else {
          const day = G.sky.day;
          const maxTpl = day >= 3 || blood ? 4 : day >= 2 ? 3 : 2;
          this.spawnSquad(sx, sz, Math.floor(Math.random() * maxTpl), false);
        }
      }
    }

    const detectRange = blood ? 55 : night ? 34 : 20;
    const despawnDist = 135;

    for (let i = this.list.length - 1; i >= 0; i--) {
      const z = this.list[i];
      if (!z.alive) {
        z.deathT += dt;
        const f = Math.min(1, z.deathT / 0.5);
        z.rig.body.rotation.x = -f * (Math.PI / 2);
        z.rig.body.position.y = f * 0.25;
        if (z.deathT > 8) {
          z.rig.root.position.y -= dt * 0.4;
        }
        if (z.deathT > 11) {
          this.scene.remove(z.rig.root);
          this.byNetId.delete(z.netId);
          this.list.splice(i, 1);
        }
        continue;
      }

      // Pick nearest alive target among Host AND Co-Op teammates!
      let tgt = targets[0];
      let dx = tgt.pos.x - z.pos.x, dz = tgt.pos.z - z.pos.z;
      let dist = Math.hypot(dx, dz);
      const localDist = dist;
      for (let ti = 1; ti < targets.length; ti++) {
        const cand = targets[ti];
        const cdx = cand.pos.x - z.pos.x, cdz = cand.pos.z - z.pos.z;
        const cd = Math.hypot(cdx, cdz);
        if (cd < dist) {
          dist = cd; dx = cdx; dz = cdz; tgt = cand;
        }
      }
      const dy = Math.abs(tgt.pos.y - z.pos.y);

      // Despawn far roaming zombies only when far from ALL players (never despawn persistent building sleepers)
      if (!z.persistent && (dist > despawnDist || (!night && !blood && this.list.length > dayCap && dist > 52 && !z.alert))) {
        this.scene.remove(z.rig.root);
        this.byNetId.delete(z.netId);
        this.list.splice(i, 1);
        continue;
      }

      z.rig.root.visible = localDist < visDist;

      // Hit flash using shared material
      if (z.flashT > 0) {
        z.flashT -= dt;
        const matH = z.flashT > 0 ? FLASH_MAT : z.rig.baseSkin;
        const matT = z.flashT > 0 ? FLASH_MAT : z.rig.baseShirt;
        if (z.rig.head.material !== matH) z.rig.head.material = matH;
        if (z.rig.torso.material !== matT) z.rig.torso.material = matT;
      }

      // Sleeping zombie: lies flat until woken by sound (sprint / gunfire / vehicle) or close bump!
      if (z.sleeping) {
        if (dist > 45) continue;
        z.rig.body.rotation.x = -Math.PI / 2;
        z.rig.body.position.y = 0.22;
        const noisySprint = tgt.sprinting && dist < 11 && dy < 3.2;
        const closeBump = dist < 2.4 && dy < 2.2;
        if (noisySprint || closeBump) {
          this.wakeUp(z, tgt.pos.x, tgt.pos.z, tgt.isLocal);
        }
        continue;
      }

      // Stand-up transition right after waking up
      if (z.wakeT > 0) {
        z.wakeT = Math.max(0, z.wakeT - dt);
        const f = z.wakeT / 0.72;
        z.rig.body.rotation.x = -f * (Math.PI / 2);
        z.rig.body.position.y = f * 0.22;
        continue;
      }
      z.rig.body.rotation.x = 0;
      z.rig.body.position.y = 0;

      // Periodic real Line-of-Sight raycast through walls/buildings/rocks
      z.losCd -= dt;
      if (z.losCd <= 0) {
        z.losCd = dist < 12 ? 0.14 : 0.28;
        if (dist <= detectRange + 14) {
          z.canSee = this.hasLOS(z.pos.x, z.pos.z, tgt.pos.x, tgt.pos.z, z.pos.y + 1.35, tgt.pos.y + tgt.eyeH);
        } else {
          z.canSee = false;
        }
      }

      // Vision cone check (crouching & prone dramatically reduce zombie sight detection!)
      const stealthMult = tgt.vehicle ? 1.2 : tgt.stance === 'prone' ? 0.42 : tgt.stance === 'crouch' ? 0.65 : 1.0;
      const effRange = detectRange * stealthMult;
      const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
      const facingDot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
      const inView = z.canSee && dist < effRange && (facingDot > -0.15 || dist < 4.5 * stealthMult || z.alert);
      const bloodSense = blood && dist < 38;

      if (inView || bloodSense) {
        const wasAlert = z.alert;
        z.alert = true;
        z.lostT = 0;
        z.alertPos.copy(tgt.pos);
        if (!wasAlert && inView) {
          this.alertSquad(z.squadId, tgt.pos.x, tgt.pos.z);
          if (z.spec.leader && z.screamCd <= 0) {
            z.screamCd = 18;
            this.alertNoise(z.pos.x, z.pos.z, 65);
            G.audio.scream(clamp(1 - localDist / 60, 0.15, 0.95));
            G.ui.toast('⚠️ قائد الزومبي صرخ واستدعى الفرقة!');
          } else if (localDist < 30) {
            G.audio.groan(clamp((1 - localDist / 30) * 0.65, 0.12, 0.65), this._voicePitch(z), 'aggro');
          }
        }
      } else if (z.alert) {
        // Target broke line of sight (e.g., hid behind a wall!) -> lose target after searching last known spot
        z.lostT += dt;
      }

      if (z.screamCd > 0) z.screamCd -= dt;
      if (z.atkCd > 0) z.atkCd -= dt;
      if (z.spitCd > 0) z.spitCd -= dt;

      // groan ambience (eerie low groan when wandering, ragged growl when chasing)
      z.groanCd -= dt;
      if (z.groanCd <= 0 && localDist < 36) {
        z.groanCd = z.alert ? (3.5 + Math.random() * 5.5) : (5.5 + Math.random() * 9.5);
        G.audio.groan(clamp((1 - localDist / 36) * 0.58, 0.04, 0.58), this._voicePitch(z), z.alert ? 'aggro' : 'idle');
      }

      // target movement with Smart Doorway Entry, Interior Search & Multi-Story Staircase Climbing!
      if (z.steerT > 0) z.steerT -= dt;
      let moveSpd = 0;
      let targetYaw = z.yaw;
      let navGoalX = z.pos.x, navGoalZ = z.pos.z;
      if (z.alert) {
        const rawTx = z.canSee ? tgt.pos.x : z.alertPos.x;
        const rawTy = z.canSee ? tgt.pos.y : z.alertPos.y;
        const rawTz = z.canSee ? tgt.pos.z : z.alertPos.z;
        const nav = this._getSmartNavTarget(z, rawTx, rawTy, rawTz);
        navGoalX = nav.x;
        navGoalZ = nav.z;
        const tdx = navGoalX - z.pos.x, tdz = navGoalZ - z.pos.z;
        const td = Math.hypot(tdx, tdz);
        const goalDist = Math.hypot(rawTx - z.pos.x, rawTz - z.pos.z);
        const goalDy = Math.abs(rawTy - z.pos.y);
        targetYaw = Math.atan2(tdx, tdz) + ((z.steerT > 0 && !nav.navigating) ? (z.steerAng || 0) : (z.steerT > 0 ? (z.steerAng || 0) * 0.55 : 0));

        const nightBoost = blood ? 1.25 : night ? 1.12 : 1.0;
        const maxLost = nav.navigating ? 14.0 : 10.5;
        if (z.spec.ranged && z.canSee && dist < 17 && dist > 6) {
          // spitter only spits with live unobstructed line of sight
          moveSpd = z.spec.speed * 0.35;
          if (z.spitCd <= 0 && tgt.hp > 0 && this.hasLOS(z.pos.x, z.pos.z, tgt.pos.x, tgt.pos.z, z.pos.y + 1.45, tgt.pos.y + 1.15)) {
            z.spitCd = 3.2 + Math.random() * 1.4;
            const origin = new THREE.Vector3(z.pos.x, z.pos.y + 1.45, z.pos.z);
            const aim = new THREE.Vector3(tgt.pos.x, tgt.pos.y + 1.15, tgt.pos.z).sub(origin);
            const flight = aim.length() / 22;
            aim.y += 0.5 * 7.5 * flight * flight;
            aim.normalize();
            G.particles.spitAcid(origin, aim, z.spec.dmg);
            if (localDist < 36) G.audio.spit();
          }
        } else if ((nav.navigating || goalDist > 1.45 || goalDy > 1.2) && z.lostT < maxLost) {
          moveSpd = z.spec.chase * nightBoost;
        } else if (!z.canSee && z.lostT < maxLost) {
          // Reached last known spot inside/near building -> actively search around before giving up!
          z.searchT = (z.searchT || 0) - dt;
          if (z.searchT <= 0) {
            z.searchT = 1.1 + Math.random() * 1.2;
            z.searchYaw = z.yaw + (Math.random() < 0.5 ? 1 : -1) * (0.9 + Math.random() * 1.2);
          }
          targetYaw = z.searchYaw || z.yaw;
          moveSpd = z.spec.speed * 0.65;
        } else if (!z.canSee) {
          z.alert = false;
          z.lostT = 0;
        }
      } else {
        z.wanderT -= dt;
        if (z.wanderT <= 0) {
          z.wanderT = 2.5 + Math.random() * 5;
          z.wanderYaw = Math.random() * Math.PI * 2;
        }
        targetYaw = z.wanderYaw;
        moveSpd = z.spec.speed * 0.45;
      }

      z.yaw = angleLerp(z.yaw, targetYaw, Math.min(1, dt * 8.5));
      const curGround = this.terrain.getHeight(z.pos.x, z.pos.z);
      const curWaterDepth = WATER - curGround;
      const inDeepWater = curWaterDepth > 1.15;
      const inWater = curWaterDepth > 0.15;
      let effSpd = moveSpd;
      if (inDeepWater) {
        effSpd = z.canSwim ? moveSpd * 0.56 : moveSpd * 0.20;
      } else if (inWater) {
        effSpd = moveSpd * 0.62;
      }

      // knockback decay + movement
      z.vel.x *= Math.max(0, 1 - dt * 6);
      z.vel.z *= Math.max(0, 1 - dt * 6);
      const prevZX = z.pos.x, prevZZ = z.pos.z;
      z.pos.x += (Math.sin(z.yaw) * effSpd + z.vel.x) * dt;
      z.pos.z += (Math.cos(z.yaw) * effSpd + z.vel.z) * dt;

      // soft separation between zombies
      for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
        const o = this.list[j];
        if (!o.alive) continue;
        const sx = z.pos.x - o.pos.x, sz = z.pos.z - o.pos.z;
        const d2 = sx * sx + sz * sz;
        if (d2 > 0.001 && d2 < 0.75 * 0.75) {
          const d = Math.sqrt(d2), push = (0.75 - d) * 0.45;
          z.pos.x += (sx / d) * push; z.pos.z += (sz / d) * push;
          o.pos.x -= (sx / d) * push; o.pos.z -= (sz / d) * push;
        }
      }

      // collisions with walls/props
      const hitCol = resolveCollisions(this.grid, z.pos, 0.42 * z.spec.scale, null, null, z.pos.y);

      // Multi-angle obstacle-avoidance steering when blocked by walls, corners, furniture, or doorways!
      if (z.alert && effSpd > 0.8 && (hitCol || Math.hypot(z.pos.x - prevZX, z.pos.z - prevZZ) < effSpd * dt * 0.3)) {
        if ((z.steerT || 0) <= 0.05) {
          const baseYaw = Math.atan2(navGoalX - z.pos.x, navGoalZ - z.pos.z);
          const probes = [0.65, -0.65, 1.25, -1.25, 1.85, -1.85];
          let chosen = (i % 2 === 0 ? 0.95 : -0.95);
          for (let pi = 0; pi < probes.length; pi++) {
            const ang = baseYaw + probes[pi];
            const px = z.pos.x + Math.sin(ang) * 1.4;
            const pz = z.pos.z + Math.cos(ang) * 1.4;
            if (this.hasLOS(z.pos.x, z.pos.z, px, pz, z.pos.y + 0.9, z.pos.y + 0.9)) {
              chosen = probes[pi];
              break;
            }
          }
          z.steerAng = chosen;
          z.steerT = 0.5;
        }
      }
      if (hitCol && hitCol.ref && hitCol.ref.kind === 'door' && !hitCol.ref.open && !hitCol.ref.broken && z.atkCd <= 0) {
        z.atkCd = 1.15;
        if (G.props && G.props.hitDoor) G.props.hitDoor(hitCol.ref, z.spec.dmg);
      } else if (hitCol && hitCol.ref && hitCol.ref.kind === 'structure' && hitCol.ref.type === 'wall' && z.atkCd <= 0) {
        z.atkCd = 1.1;
        G.structures.damage(hitCol.ref, z.spec.dmg);
        if (localDist < 32) G.audio.hit();
      } else if (z.alert && z.atkCd <= 0 && G.props && G.props.doors && G.props.doors.length) {
        // Also pound on any closed door directly blocking the zombie within 1.45m
        for (let di = 0; di < G.props.doors.length; di++) {
          const dr = G.props.doors[di];
          if (dr.broken || dr.open) continue;
          if (Math.abs(dr.y - z.pos.y) < 1.8 && Math.hypot(dr.x - z.pos.x, dr.z - z.pos.z) < 1.45) {
            z.atkCd = 1.15;
            G.props.hitDoor(dr, z.spec.dmg);
            break;
          }
        }
      }
      // spike trap damage
      for (const s of G.structures.list) {
        if (s.type === 'spikes' && Math.hypot(z.pos.x - s.x, z.pos.z - s.z) < 1.1) {
          z.hp -= 24 * dt;
          if (Math.random() < dt * 3) G.particles.blood(z.pos.x, z.pos.y + 0.5, z.pos.z, false);
          G.structures.damage(s, 4 * dt);
          if (z.hp <= 0) { this.damage(z, 1, false); break; }
        }
      }
      if (!z.alive) continue;

      z.pos.x = clamp(z.pos.x, -LIMIT, LIMIT);
      z.pos.z = clamp(z.pos.z, -LIMIT, LIMIT);
      // Support building floors (so upper-floor zombies stay on their floor!)
      let zh = this.terrain.getHeight(z.pos.x, z.pos.z);
      const fCols = this.grid.query(z.pos.x, z.pos.z, 1.2);
      for (let fi = 0; fi < fCols.length; fi++) {
        const fc = fCols[fi];
        if (!fc.disabled && fc.top !== undefined && fc.top <= z.pos.y + 0.7 && pointInCollider(z.pos.x, z.pos.z, fc, 0)) {
          if (fc.top > zh) zh = fc.top;
        }
      }

      // Swimming vs Drowning Zombies in deep water!
      const waterDepth = WATER - zh;
      if (waterDepth > 1.15) {
        if (z.canSwim) {
          z.swimming = true;
          z.drowning = false;
          // Buoyant zombie floats & swims near water surface (chasing swimmers!)
          const swimY = WATER - 1.24 * z.spec.scale;
          z.pos.y = Math.max(zh, swimY);
          z.bubbleCd -= dt;
          if (z.bubbleCd <= 0 && localDist < 48) {
            z.bubbleCd = 0.45 + Math.random() * 0.35;
            if (G.particles) G.particles.burst(z.pos.x, WATER + 0.04, z.pos.z, 0xbbeeff, 3, 1.6, 5, 0.35, 0.25);
          }
        } else {
          // Non-swimming zombie sinks to seabed, flails with bubbles, and DROWNS!
          z.swimming = false;
          z.drowning = true;
          z.pos.y = zh;
          z.hp -= 22 * dt;
          z.bubbleCd -= dt;
          if (z.bubbleCd <= 0 && localDist < 48) {
            z.bubbleCd = 0.28 + Math.random() * 0.22;
            if (G.particles) G.particles.burst(z.pos.x, Math.min(WATER - 0.1, z.pos.y + 1.3 * z.spec.scale), z.pos.z, 0x99e6ff, 5, 1.8, -2.5, 0.45, 0.3);
          }
          if (z.hp <= 0) {
            z.alive = false;
            z.deathT = 0;
            if (G.particles) G.particles.burst(z.pos.x, Math.min(WATER, z.pos.y + 1.1), z.pos.z, 0x99e6ff, 12, 2.5, -2.0, 0.6, 0.4);
            if (localDist < 28 && G.audio) G.audio.step(true);
            if (mp && typeof mp.broadcastZombieDeath === 'function') mp.broadcastZombieDeath(z.netId, '', false);
            continue;
          }
        }
      } else {
        z.swimming = false;
        z.drowning = false;
        z.pos.y = zh;
      }

      // melee attack local Host player (IMMEDIATE wall-tight LOS check so zombies can NEVER hit through walls!)
      const ldx = p.pos.x - z.pos.x, ldz = p.pos.z - z.pos.z, ldy = Math.abs(p.pos.y - z.pos.y);
      const reach = (p.vehicle ? 2.6 : 1.75) * (z.type === 'brute' ? 1.25 : 1);
      if (localDist < reach && ldy < 1.85 && z.atkCd <= 0 && p.hp > 0 && !z.drowning
          && this.hasLOS(z.pos.x, z.pos.z, p.pos.x, p.pos.z, z.pos.y + 1.0, p.pos.y + 1.0)) {
        z.atkCd = z.type === 'runner' ? 0.8 : 1.15;
        G.audio.zombieAttack(0.68, this._voicePitch(z));
        if (p.vehicle) {
          p.vehicle.hp = Math.max(0, p.vehicle.hp - z.spec.dmg * 0.7);
          G.audio.carHit();
          if (p.vehicle.hp <= 0) p.damage(z.spec.dmg * 0.5, z.spec.name);
        } else {
          p.damage(z.spec.dmg, z.spec.name);
        }
      }

      // limb animation (Walking / Swimming / Drowning flail!)
      z.animT += dt * (z.swimming ? 6.8 : z.drowning ? 11.0 : (effSpd * 1.9 + 1.5));
      const sw = Math.sin(z.animT);
      if (z.swimming) {
        // Horizontal swimming zombie stroke!
        z.rig.body.rotation.x = 1.18;
        z.rig.body.position.y = 0.82;
        z.rig.body.rotation.z = sw * 0.14;
        z.rig.armL.rotation.x = -2.35 + sw * 0.95;
        z.rig.armR.rotation.x = -2.35 - sw * 0.95;
        z.rig.legL.rotation.x = sw * 0.55;
        z.rig.legR.rotation.x = -sw * 0.55;
      } else if (z.drowning) {
        // Panicked sinking / drowning flail!
        z.rig.body.rotation.x = -0.18 + Math.sin(z.animT * 0.7) * 0.16;
        z.rig.body.position.y = 0;
        z.rig.body.rotation.z = sw * 0.22;
        z.rig.armL.rotation.x = -2.65 + sw * 0.65;
        z.rig.armR.rotation.x = -2.65 - sw * 0.65;
        z.rig.legL.rotation.x = sw * 0.4;
        z.rig.legR.rotation.x = -sw * 0.4;
      } else {
        z.rig.legL.rotation.x = sw * 0.65;
        z.rig.legR.rotation.x = -sw * 0.65;
        const atkSwing = z.atkCd > 0.7 ? Math.sin((z.atkCd - 0.7) * 10) * 0.7 : 0;
        z.rig.armL.rotation.x = -1.35 + sw * 0.2 - atkSwing;
        z.rig.armR.rotation.x = -1.35 - sw * 0.2 - atkSwing;
        z.rig.body.rotation.z = Math.sin(z.animT * 0.5) * 0.06;
      }
      z.rig.root.position.copy(z.pos);
      z.rig.root.rotation.y = z.yaw;
    }
  }
}
