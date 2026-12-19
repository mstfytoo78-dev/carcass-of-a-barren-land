import * as THREE from 'three';
import { clamp, lerp, angleLerp, resolveCollisions, raySphere, pointInCollider, hasLineOfSight } from './utils.js';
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
let BLOOD_STAIN_MAT = null;
let STUMP_MAT = null;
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
    stump: new THREE.BoxGeometry(0.17, 0.14, 0.17),
    stain: new THREE.BoxGeometry(0.32, 0.28, 0.31),
  };
  FLASH_MAT = new THREE.MeshStandardMaterial({ color: 0xcc3333, emissive: 0x661111, roughness: 0.7 });
  BLOOD_STAIN_MAT = new THREE.MeshStandardMaterial({ color: 0x6d0707, roughness: 0.28, metalness: 0.05 });
  STUMP_MAT = new THREE.MeshStandardMaterial({ color: 0x990b0b, roughness: 0.32 });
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

  // Reusable progressive blood soak blotches (revealed as zombie/corpse is shot!)
  const bloodStains = [];
  for (const [sx, sy, sz, scx, scy] of [
    [0.06, 1.08, 0, 1.05, 0.95],
    [-0.08, 0.88, 0, 1.25, 1.10],
    [0.0, 1.50, 0.05, 0.95, 0.80],
    [0.0, 1.02, 0, 1.56, 1.85],
  ]) {
    const st = new THREE.Mesh(GEO.stain, BLOOD_STAIN_MAT);
    st.position.set(sx, sy, sz);
    st.scale.set(scx, scy, 1.02);
    st.visible = false;
    body.add(st);
    bloodStains.push(st);
  }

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

  const mkStump = (x, y) => {
    const sm = new THREE.Mesh(GEO.stump, STUMP_MAT);
    sm.position.set(x, y, 0);
    sm.visible = false;
    body.add(sm);
    return sm;
  };
  const stumpArmL = mkStump(-0.30, 1.24);
  const stumpArmR = mkStump(0.30, 1.24);
  const stumpLegL = mkStump(-0.14, 0.64);
  const stumpLegR = mkStump(0.14, 0.64);

  root.scale.setScalar(t.scale);
  return {
    root, body, head, torso, armL, armR, legL, legR,
    stumpArmL, stumpArmR, stumpLegL, stumpLegR, bloodStains,
    baseSkin: m.skin, baseShirt: m.shirt,
  };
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
      // v1.7.9.4 realistic physics, dismemberment, crawling & ragdoll state
      crawling: false,
      crawlDropT: 0,
      legDmg: 0,
      armDmg: 0,
      lostLegL: false,
      lostLegR: false,
      lostArmL: false,
      lostArmR: false,
      bloodLevel: 0,
      ragActive: false,
      ragVel: new THREE.Vector3(),
      ragSpin: new THREE.Vector3(),
      ragBounced: false,
      recoilT: 0,
      recoilX: 0,
      recoilZ: 0,
      twitchT: 0,
      knockdownT: 0,
      vy: 0,
      airborne: false,
      airPeakY: y,
      slopeNormal: new THREE.Vector3(0, 1, 0),
      _carHitCd: 0,
      _crawlBloodCd: 0,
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
    this.G.audio.groan(0.92, this._voicePitch(zmb), 'aggro', zmb.pos.x, zmb.pos.y + 1.4, zmb.pos.z, zmb.type);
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

  _addBloodSoak(z, steps = 1) {
    if (!z || !z.rig || !z.rig.bloodStains) return;
    z.bloodLevel = Math.min(8, (z.bloodLevel || 0) + steps);
    const st = z.rig.bloodStains;
    if (z.bloodLevel >= 1 && st[0]) st[0].visible = true;
    if (z.bloodLevel >= 2 && st[1]) st[1].visible = true;
    if (z.bloodLevel >= 3 && st[2]) st[2].visible = true;
    if (z.bloodLevel >= 5 && st[3]) st[3].visible = true;
  }

  // Anatomically accurate hit-zone raycast: head | torso | armL | armR | legL | legR + crawlers + shootable dead corpses!
  raycast(origin, dir, maxDist, includeDead = false) {
    let best = null, bestD = maxDist;
    const c = new THREE.Vector3();
    for (const z of this.list) {
      if (!z.alive) {
        if (!includeDead || z.deathT > 16.5) continue;
        const sc = z.spec.scale;
        c.set(z.pos.x, z.pos.y + 0.28 * sc, z.pos.z);
        const td = raySphere(origin, dir, c, 0.72 * sc);
        if (td < bestD) { bestD = td; best = { zombie: z, dist: td, head: false, zone: 'corpse', corpse: true }; }
        continue;
      }
      const sc = z.spec.scale;
      const sinY = Math.sin(z.yaw), cosY = Math.cos(z.yaw);
      const rx = cosY, rz = -sinY;
      if (z.sleeping) {
        c.set(z.pos.x, z.pos.y + 0.32, z.pos.z);
        const ts = raySphere(origin, dir, c, 0.65 * sc);
        if (ts < bestD) { bestD = ts; best = { zombie: z, dist: ts, head: false, zone: 'torso' }; }
        continue;
      }
      if (z.crawling) {
        // Low crawling hitbox: head reaching forward + prone torso
        c.set(z.pos.x + sinY * 0.52 * sc, z.pos.y + 0.32 * sc, z.pos.z + cosY * 0.52 * sc);
        const th = raySphere(origin, dir, c, 0.30 * sc);
        if (th < bestD) { bestD = th; best = { zombie: z, dist: th, head: true, zone: 'head' }; }
        c.set(z.pos.x, z.pos.y + 0.26 * sc, z.pos.z);
        const tb = raySphere(origin, dir, c, 0.48 * sc);
        if (tb < bestD) { bestD = tb; best = { zombie: z, dist: tb, head: false, zone: 'torso' }; }
        continue;
      }
      // Head
      c.set(z.pos.x, z.pos.y + 1.54 * sc, z.pos.z);
      const th = raySphere(origin, dir, c, 0.28 * sc);
      if (th < bestD) { bestD = th; best = { zombie: z, dist: th, head: true, zone: 'head' }; }
      // Torso (upper chest)
      c.set(z.pos.x, z.pos.y + 1.06 * sc, z.pos.z);
      const tb = raySphere(origin, dir, c, 0.36 * sc);
      if (tb < bestD) { bestD = tb; best = { zombie: z, dist: tb, head: false, zone: 'torso' }; }
      // Left & Right Arms
      if (!z.lostArmL) {
        c.set(z.pos.x - rx * 0.34 * sc, z.pos.y + 1.04 * sc, z.pos.z - rz * 0.34 * sc);
        const tal = raySphere(origin, dir, c, 0.22 * sc);
        if (tal < bestD) { bestD = tal; best = { zombie: z, dist: tal, head: false, zone: 'armL' }; }
      }
      if (!z.lostArmR) {
        c.set(z.pos.x + rx * 0.34 * sc, z.pos.y + 1.04 * sc, z.pos.z + rz * 0.34 * sc);
        const tar = raySphere(origin, dir, c, 0.22 * sc);
        if (tar < bestD) { bestD = tar; best = { zombie: z, dist: tar, head: false, zone: 'armR' }; }
      }
      // Left & Right Legs (shooting legs cripples the zombie into a hand-crawler!)
      c.set(z.pos.x - rx * 0.14 * sc, z.pos.y + 0.38 * sc, z.pos.z - rz * 0.14 * sc);
      const tll = raySphere(origin, dir, c, 0.27 * sc);
      if (tll < bestD) { bestD = tll; best = { zombie: z, dist: tll, head: false, zone: 'legL' }; }
      c.set(z.pos.x + rx * 0.14 * sc, z.pos.y + 0.38 * sc, z.pos.z + rz * 0.14 * sc);
      const tlr = raySphere(origin, dir, c, 0.27 * sc);
      if (tlr < bestD) { bestD = tlr; best = { zombie: z, dist: tlr, head: false, zone: 'legR' }; }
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
    const hit = this.raycast(a, dir, len, true);
    if (!hit) return null;
    if (hit.corpse) {
      this.hitCorpse(hit.zombie, dmg, dir, hit.point);
      return hit;
    }
    this.damage(hit.zombie, dmg, hit.head, dir.x * 2.5, dir.z * 2.5, hit.point, { zone: hit.zone });
    return hit;
  }

  // Cripple zombie leg: detaches lower leg with blood explosion & converts zombie into a hand-crawling attacker!
  crippleZombie(z, side = 'legL', hitPoint = null, fromNet = false) {
    if (!z || z.crawling) return false;
    z.crawling = true;
    z.crawlDropT = 0.42;
    const isLeft = side !== 'legR';
    if (isLeft) {
      z.lostLegL = true;
      if (z.rig.legL) z.rig.legL.visible = false;
      if (z.rig.stumpLegL) z.rig.stumpLegL.visible = true;
    } else {
      z.lostLegR = true;
      if (z.rig.legR) z.rig.legR.visible = false;
      if (z.rig.stumpLegR) z.rig.stumpLegR.visible = true;
    }
    this._addBloodSoak(z, 2);
    const G = this.G;
    const pt = hitPoint || new THREE.Vector3(z.pos.x, z.pos.y + 0.45, z.pos.z);
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(pt.x, pt.y, pt.z, (Math.random() - 0.5) * 2, 1.2, (Math.random() - 0.5) * 2, 18, 5.2, true);
      if (G.particles.spawnLimb) {
        G.particles.spawnLimb(
          pt.x, pt.y + 0.1, pt.z,
          (Math.random() - 0.5) * 5.2, 3.6 + Math.random() * 2.0, (Math.random() - 0.5) * 5.2,
          z.spec.pants || 0x2a2d34, [0.18 * z.spec.scale, 0.56 * z.spec.scale, 0.18 * z.spec.scale]
        );
      }
      if (G.particles.bloodPool) G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, 0.92, true);
    }
    if (G.audio) {
      if (G.audio.boneCrunch) G.audio.boneCrunch(0.92, pt.x, pt.y, pt.z, 1.30);
      if (G.audio.fleshTear) G.audio.fleshTear(0.85, pt.x, pt.y, pt.z, 0.95);
    }
    if (!fromNet && G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('z_crawl', { zid: z.netId, side: isLeft ? 'legL' : 'legR' });
    }
    return true;
  }

  // Blow off zombie arm with flying severed limb & arterial blood spray!
  severArm(z, side = 'armL', hitPoint = null, fromNet = false) {
    if (!z) return false;
    const isLeft = side !== 'armR';
    if (isLeft && z.lostArmL) return false;
    if (!isLeft && z.lostArmR) return false;
    if (isLeft) {
      z.lostArmL = true;
      if (z.rig.armL) z.rig.armL.visible = false;
      if (z.rig.stumpArmL) z.rig.stumpArmL.visible = true;
    } else {
      z.lostArmR = true;
      if (z.rig.armR) z.rig.armR.visible = false;
      if (z.rig.stumpArmR) z.rig.stumpArmR.visible = true;
    }
    this._addBloodSoak(z, 2);
    const G = this.G;
    const pt = hitPoint || new THREE.Vector3(z.pos.x, z.pos.y + 1.15 * z.spec.scale, z.pos.z);
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(pt.x, pt.y, pt.z, isLeft ? -1.5 : 1.5, 1.4, (Math.random() - 0.5) * 1.5, 16, 5.4, true);
      if (G.particles.spawnLimb) {
        G.particles.spawnLimb(
          pt.x, pt.y, pt.z,
          (isLeft ? -2.8 : 2.8) + (Math.random() - 0.5) * 2.2, 4.2 + Math.random() * 1.8, (Math.random() - 0.5) * 3.5,
          z.spec.skin || 0x5c6e52, [0.16 * z.spec.scale, 0.54 * z.spec.scale, 0.16 * z.spec.scale]
        );
      }
    }
    if (G.audio && G.audio.fleshTear) G.audio.fleshTear(0.88, pt.x, pt.y, pt.z, 0.95);
    if (!fromNet && G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('z_arm', { zid: z.netId, side: isLeft ? 'armL' : 'armR' });
    }
    return true;
  }

  // Shoot / strike a dead zombie corpse on the ground -> physical twitch, slide & heavy blood soaking!
  hitCorpse(z, dmg = 20, dir = null, hitPoint = null, fromNet = false) {
    if (!z || z.alive) return false;
    const G = this.G;
    const dx = dir ? dir.x : (Math.random() - 0.5);
    const dz = dir ? dir.z : (Math.random() - 0.5);
    const pt = hitPoint || new THREE.Vector3(z.pos.x, z.pos.y + 0.25, z.pos.z);
    z.twitchT = 0.28;
    z.ragVel.x += dx * clamp(dmg * 0.08, 1.2, 4.2);
    z.ragVel.z += dz * clamp(dmg * 0.08, 1.2, 4.2);
    z.ragVel.y = Math.max(z.ragVel.y, 1.1);
    z.ragActive = true;
    z.deathT = Math.min(z.deathT, 12.0); // keep freshly shot corpse visible longer!
    this._addBloodSoak(z, 2);
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(pt.x, pt.y + 0.12, pt.z, dx, 0.9, dz, 18, 4.8, true);
      if (G.particles.bloodPool) G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, 1.05 + Math.min(0.8, (z.bloodLevel || 1) * 0.14), true);
    }
    if (G.audio) {
      if (G.audio.fleshBlood) G.audio.fleshBlood(0.82, pt.x, pt.y, pt.z, 0.85);
      else if (G.audio.splat) G.audio.splat();
    }
    if (!fromNet && G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('z_corpse_hit', {
        zid: z.netId, dmg: Math.round(dmg),
        dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100,
      });
    }
    return true;
  }

  // High-speed car impact: launches zombie violently into the air with tumbling ragdoll physics & blood burst!
  vehicleImpact(z, v, hSpd, fx, fz, fromNet = false) {
    if (!z || !z.alive) return false;
    const G = this.G;
    const d = Math.hypot(z.pos.x - (v ? v.pos.x : z.pos.x), z.pos.z - (v ? v.pos.z : z.pos.z)) || 1;
    const sideX = v ? (z.pos.x - v.pos.x) / d : fx;
    const sideZ = v ? (z.pos.z - v.pos.z) / d : fz;
    const launchSpd = Math.max(7.5, hSpd * 1.15);
    const vx = (fx * 0.85 + sideX * 0.45) * launchSpd;
    const vz = (fz * 0.85 + sideZ * 0.45) * launchSpd;
    const vy = clamp(3.8 + hSpd * 0.44, 4.2, 12.5);
    const dmg = hSpd >= 10.5 ? Math.max(z.maxHp + 30, hSpd * 9.5) : hSpd * 7.6;

    const pt = new THREE.Vector3(z.pos.x, z.pos.y + 1.05 * z.spec.scale, z.pos.z);
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(pt.x, pt.y, pt.z, vx, 2.2, vz, 24, 7.2, true);
      if (G.particles.bloodPool) G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, 1.15, true);
    }
    if (G.audio && G.audio.boneCrunch) G.audio.boneCrunch(0.95, pt.x, pt.y, pt.z, 1.35);
    this._addBloodSoak(z, 3);

    const ragVel = new THREE.Vector3(vx, vy, vz);
    if (!fromNet && G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('z_ragdoll', {
        zid: z.netId, dmg: Math.round(dmg),
        vx: Math.round(vx * 10) / 10, vy: Math.round(vy * 10) / 10, vz: Math.round(vz * 10) / 10,
      });
    }
    this.damage(z, dmg, false, vx * 0.45, vz * 0.45, pt, {
      zone: 'torso',
      ragdollVel: ragVel,
      fromCar: true,
      fromHost: fromNet,
    });
    if (z.alive) {
      // Non-lethal moderate bump knocks zombie flying back & stumbling!
      z.knockdownT = 1.15;
      z.vel.x += vx * 0.55;
      z.vel.z += vz * 0.55;
      if (hSpd > 6.5 && !z.crawling && Math.random() < 0.45) {
        this.crippleZombie(z, Math.random() < 0.5 ? 'legL' : 'legR', pt, fromNet);
      }
    }
    return true;
  }

  _startRagdoll(z, velVec) {
    z.ragActive = true;
    z.ragBounced = false;
    z.ragVel.copy(velVec);
    const spd = Math.hypot(velVec.x, velVec.z);
    z.ragSpin.set(
      (Math.random() < 0.5 ? 1 : -1) * clamp(3.5 + spd * 0.45, 3.5, 11.5),
      (Math.random() - 0.5) * clamp(spd * 0.4, 2.0, 7.5),
      (Math.random() < 0.5 ? 1 : -1) * clamp(2.8 + spd * 0.35, 2.5, 9.5)
    );
  }

  _alignCorpseToSlope(z, gh, dt, airborne = false) {
    if (!this._sN) {
      this._sN = new THREE.Vector3(0, 1, 0);
      this._sX = new THREE.Vector3(1, 0, 0);
      this._sZ = new THREE.Vector3(0, 0, 1);
      this._sMat = new THREE.Matrix4();
    }
    const terrH = this.terrain ? this.terrain.getHeight(z.pos.x, z.pos.z) : gh;
    const onFlatStruct = gh > terrH + 0.18;
    if (!onFlatStruct && this.terrain && this.terrain.normalAt) {
      this.terrain.normalAt(z.pos.x, z.pos.z, this._sN, 0.7);
    } else {
      this._sN.set(0, 1, 0);
    }
    if (!z.slopeNormal) z.slopeNormal = new THREE.Vector3(0, 1, 0);
    z.slopeNormal.lerp(this._sN, Math.min(1, dt * (airborne ? 4 : 11))).normalize();

    this._sZ.set(Math.sin(z.yaw), 0, Math.cos(z.yaw));
    this._sX.crossVectors(z.slopeNormal, this._sZ);
    if (this._sX.lengthSq() < 1e-4) this._sX.set(1, 0, 0);
    else this._sX.normalize();
    this._sZ.crossVectors(this._sX, z.slopeNormal).normalize();
    this._sMat.makeBasis(this._sX, z.slopeNormal, this._sZ);
    z.rig.root.quaternion.setFromRotationMatrix(this._sMat);
    z.rig.root.position.set(
      z.pos.x + z.slopeNormal.x * 0.05,
      z.pos.y + z.slopeNormal.y * 0.05,
      z.pos.z + z.slopeNormal.z * 0.05
    );
  }

  _stepRagdoll(z, dt) {
    const G = this.G;
    const sdt = Math.min(dt, 0.05);
    z.ragVel.y -= 19.0 * sdt;
    z.pos.x = clamp(z.pos.x + z.ragVel.x * sdt, -LIMIT + 4, LIMIT - 4);
    z.pos.z = clamp(z.pos.z + z.ragVel.z * sdt, -LIMIT + 4, LIMIT - 4);
    if (this.grid) {
      resolveCollisions(this.grid, z.pos, 0.40 * z.spec.scale, null, null, z.pos.y, 0.65, 0.30);
    }
    z.pos.y += z.ragVel.y * sdt;

    const terrH = this.terrain.getHeight(z.pos.x, z.pos.z);
    let gh = terrH;
    const fCols = this.grid.query(z.pos.x, z.pos.z, 1.0);
    for (let fi = 0; fi < fCols.length; fi++) {
      const fc = fCols[fi];
      if (!fc.disabled && fc.top !== undefined && fc.top <= z.pos.y + 0.55 && pointInCollider(z.pos.x, z.pos.z, fc, 0)) {
        if (fc.top > gh) gh = fc.top;
      }
    }
    const onFlatStruct = gh > terrH + 0.18;
    const sg = (!onFlatStruct && this.terrain.slopeGrad)
      ? this.terrain.slopeGrad(z.pos.x, z.pos.z, 0.7)
      : { gx: 0, gz: 0, mag: 0, nx: 0, ny: 1, nz: 0 };

    let airborne = true;
    if (z.pos.y <= gh) {
      z.pos.y = gh;
      if (!z.ragBounced && Math.abs(z.ragVel.y) > 2.6) {
        z.ragBounced = true;
        z.ragVel.y = Math.min(3.8, Math.abs(z.ragVel.y) * 0.32);
        z.ragVel.x = z.ragVel.x * 0.52 - sg.gx * 1.4;
        z.ragVel.z = z.ragVel.z * 0.52 - sg.gz * 1.4;
        z.ragSpin.multiplyScalar(0.48);
        if (G.particles) {
          G.particles.burst(z.pos.x, gh + 0.18, z.pos.z, 0x990c0c, 10, 3.5, 13, 0.85, 0.48);
          if (G.particles.bloodPool) G.particles.bloodPool(z.pos.x, gh, z.pos.z, 1.05, true);
        }
      } else {
        airborne = false;
        z.ragVel.y = 0;
        // Realistic downhill gravity sliding when a zombie dies on a steep mountain or cliff!
        if (sg.mag > 0.34) {
          const inv = 1 / (1 + sg.mag * sg.mag);
          const slideAcc = 15.5 * (sg.mag - 0.24) * inv;
          z.ragVel.x += (-sg.gx / sg.mag) * slideAcc * sdt;
          z.ragVel.z += (-sg.gz / sg.mag) * slideAcc * sdt;
        }
        const drag = sg.mag > 0.46 ? 1.95 : 7.4;
        const damp = Math.max(0, 1 - drag * sdt);
        z.ragVel.x *= damp;
        z.ragVel.z *= damp;
        z.ragSpin.multiplyScalar(Math.max(0, 1 - sdt * (sg.mag > 0.46 ? 4.5 : 8.5)));

        const hSpd = Math.hypot(z.ragVel.x, z.ragVel.z);
        if (hSpd > 11.5) {
          const sc = 11.5 / hSpd;
          z.ragVel.x *= sc;
          z.ragVel.z *= sc;
        }
        const targetBodyX = z.crawling ? Math.PI / 2 : -Math.PI / 2;
        if (hSpd > 1.5) {
          z.rig.body.rotation.x = lerp(z.rig.body.rotation.x, targetBodyX + Math.sin(z.deathT * 10) * 0.35, Math.min(1, sdt * 7));
          z.rig.body.rotation.z = lerp(z.rig.body.rotation.z, Math.cos(z.deathT * 8) * 0.45, Math.min(1, sdt * 7));
          if (Math.random() < sdt * 7 && G.particles && G.particles.bloodPool) {
            G.particles.bloodPool(z.pos.x, gh, z.pos.z, 0.42, false);
          }
        } else {
          z.rig.body.rotation.x = lerp(z.rig.body.rotation.x, targetBodyX, Math.min(1, sdt * 9));
          z.rig.body.rotation.z = lerp(z.rig.body.rotation.z, 0, Math.min(1, sdt * 9));
        }
        z.rig.body.position.y = lerp(z.rig.body.position.y, 0.24, Math.min(1, sdt * 9));
        if (hSpd < 0.20 && sg.mag <= 0.42 && z.twitchT <= 0) {
          z.ragActive = false;
        }
      }
    } else {
      z.rig.body.rotation.x += z.ragSpin.x * sdt;
      z.rig.body.rotation.z += z.ragSpin.z * sdt;
      z.yaw += z.ragSpin.y * sdt;
      if (Math.random() < sdt * 18 && G.particles) {
        G.particles.burst(z.pos.x, z.pos.y + 0.5, z.pos.z, 0x8f0d0d, 1, 1.5, 12, 0.6, 0.35);
      }
    }
    if (z.twitchT > 0) {
      z.twitchT = Math.max(0, z.twitchT - dt);
      const tw = Math.sin(z.twitchT * 65) * 0.22 * (z.twitchT / 0.28);
      z.rig.body.rotation.z += tw;
      z.rig.armL.rotation.x = -0.8 + tw * 2.5;
      z.rig.armR.rotation.x = -0.8 - tw * 2.5;
    }
    this._alignCorpseToSlope(z, gh, sdt, airborne);
  }

  applyPhysEvent(kind, data) {
    if (!data) return;
    const z = this.byNetId.get(Number(data.zid));
    if (!z) return;
    if (kind === 'z_crawl') {
      this.crippleZombie(z, data.side || 'legL', null, true);
    } else if (kind === 'z_arm') {
      this.severArm(z, data.side || 'armL', null, true);
    } else if (kind === 'z_corpse_hit') {
      this.hitCorpse(z, Number(data.dmg) || 20, { x: Number(data.dx) || 0, z: Number(data.dz) || 0 }, null, true);
    } else if (kind === 'z_ragdoll') {
      const rv = new THREE.Vector3(Number(data.vx) || 0, Number(data.vy) || 5.0, Number(data.vz) || 0);
      this._addBloodSoak(z, 3);
      if (this.G.particles) {
        if (this.G.particles.bloodSpray) this.G.particles.bloodSpray(z.pos.x, z.pos.y + 1.0, z.pos.z, rv.x, 2.0, rv.z, 20, 6.5, true);
        if (this.G.particles.bloodPool) this.G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, 1.1, true);
      }
      if (this.G.audio && this.G.audio.boneCrunch) this.G.audio.boneCrunch(0.90, z.pos.x, z.pos.y + 1.0, z.pos.z, 1.30);
      if (!z.alive || (Number(data.dmg) || 0) >= z.hp) {
        this._startRagdoll(z, rv);
      } else {
        z.knockdownT = 1.1;
        z.vel.x += rv.x * 0.5;
        z.vel.z += rv.z * 0.5;
      }
      if (this.G.mp && this.G.mp.isHost && z.alive) {
        this.damage(z, Number(data.dmg) || 40, false, rv.x * 0.4, rv.z * 0.4, null, { ragdollVel: rv, fromGuest: true });
      }
    }
  }

  damage(z, dmg, head = false, kx = 0, kz = 0, hitPoint = null, opts = {}) {
    if (!z || !z.alive) return;
    const mp = this.G.mp;
    const isGuest = !!(mp && typeof mp.isCoopGuest === 'function' && mp.isCoopGuest());
    const zone = opts.zone || (head ? 'head' : 'torso');
    const p = hitPoint || new THREE.Vector3(z.pos.x, z.pos.y + (head ? 1.5 : 1.0) * z.spec.scale, z.pos.z);

    // Physical bullet recoil flinch + directional blood spray + body blood soaking!
    z.recoilT = 0.28;
    const kLen = Math.hypot(kx, kz) || 1;
    z.recoilX = (kx / kLen) * 0.36;
    z.recoilZ = (kz / kLen) * 0.36;
    this._addBloodSoak(z, head ? 2 : 1);
    if (this.G.particles && this.G.particles.bloodSpray) {
      this.G.particles.bloodSpray(p.x, p.y, p.z, kx || 0, head ? 1.1 : 0.45, kz || 0, head ? 18 : 11, head ? 6.2 : 4.5, true);
    } else {
      this.G.particles.blood(p.x, p.y, p.z, head);
    }

    // Co-Op Guest: show instant blood/limb/flash feedback and forward authoritative hit to Host!
    if (isGuest && !opts.fromHost) {
      z.flashT = 0.14;
      z.alert = true;
      if (z.sleeping) { z.sleeping = false; z.wakeT = 0.4; }
      const mult = head ? 2.2 : (zone === 'legL' || zone === 'legR') ? 0.78 : 1.0;
      z.hp = Math.max(1, z.hp - dmg * mult);
      if ((zone === 'legL' || zone === 'legR') && !z.crawling) {
        z.legDmg += dmg;
        if (z.legDmg >= (z.type === 'brute' ? 55 : 18)) this.crippleZombie(z, zone, p, true);
      } else if ((zone === 'armL' || zone === 'armR') && dmg >= 22) {
        this.severArm(z, zone, p, true);
      }
      this.G.audio.zombieHurt(0.88, this._voicePitch(z), z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
      if (typeof mp.sendZombieHit === 'function') {
        mp.sendZombieHit(z.netId, dmg, !!head, kx, kz, zone);
      }
      return;
    }

    const attackerPos = opts.attackerPos || this.G.player.pos;
    if (z.sleeping) this.wakeUp(z, attackerPos.x, attackerPos.z, !opts.fromGuest);
    const mult = head ? 2.2 : (zone === 'legL' || zone === 'legR') ? 0.78 : 1.0;
    z.hp -= dmg * mult;
    z.flashT = 0.14;
    z.alert = true;
    z.lostT = 0;
    z.alertPos.copy(attackerPos);
    this.alertSquad(z.squadId, attackerPos.x, attackerPos.z);
    z.vel.x += kx; z.vel.z += kz;

    // Localized limb physics: leg shots cripple into hand-crawlers; arm shots can dismember arms!
    if ((zone === 'legL' || zone === 'legR') && !z.crawling && z.hp > 0) {
      z.legDmg += dmg;
      if (z.legDmg >= (z.type === 'brute' ? 55 : 18)) {
        this.crippleZombie(z, zone, p, false);
      }
    } else if ((zone === 'armL' || zone === 'armR') && z.hp > 0) {
      z.armDmg += dmg;
      if (dmg >= 24 || z.armDmg >= 34) {
        this.severArm(z, zone, p, false);
      }
    }

    if (z.hp <= 0) {
      z.alive = false;
      z.deathT = 0;
      // Realistic ragdoll launch on car smash OR directional ballistic drop on gunshot kill!
      const rv = opts.ragdollVel || new THREE.Vector3(
        clamp(kx * 1.15, -7.5, 7.5),
        head ? 2.4 : 1.4,
        clamp(kz * 1.15, -7.5, 7.5)
      );
      this._startRagdoll(z, rv);
      if (this.G.particles && this.G.particles.bloodPool) {
        this.G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, head ? 1.15 : 0.92, true);
      }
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
      this.G.audio.zombieDeath(0.96, this._voicePitch(z), z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
      // drop loot bag occasionally (guaranteed for brutes/screamers)
      if (z.type === 'brute' || z.type === 'screamer' || Math.random() < 0.35) {
        const loot = rollLoot('zombie', z.type === 'brute' ? 3 : 2);
        this.G.props.dropBag(z.pos.x, z.pos.z, loot);
      }
      if (mp && typeof mp.broadcastZombieDeath === 'function') {
        mp.broadcastZombieDeath(z.netId, killerId, !!head, rv.x, rv.y, rv.z);
      }
    } else {
      this.G.audio.zombieHurt(0.88, this._voicePitch(z), z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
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
      const flags = (z.sleeping ? 1 : 0) | (z.alert ? 2 : 0) | (z.swimming ? 4 : 0) | (z.drowning ? 8 : 0)
        | (z.crawling ? 16 : 0) | (z.lostArmL ? 32 : 0) | (z.lostArmR ? 64 : 0);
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
      const crawling = !!(flags & 16);
      const lostArmL = !!(flags & 32);
      const lostArmR = !!(flags & 64);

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
      if (crawling && !zmb.crawling) this.crippleZombie(zmb, 'legL', null, true);
      if (lostArmL && !zmb.lostArmL) this.severArm(zmb, 'armL', null, true);
      if (lostArmR && !zmb.lostArmR) this.severArm(zmb, 'armR', null, true);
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

  applyRemoteHit(zid, dmg, head, kx, kz, attackerId, zone = null) {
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
      zone: zone || (head ? 'head' : 'torso'),
    });
  }

  applyRemoteDeath(zid, killerId, head, vx = 0, vy = 1.6, vz = 0) {
    const z = this.byNetId.get(Number(zid));
    if (!z || !z.alive) return;
    z.alive = false;
    z.hp = 0;
    z.deathT = 0;
    this._addBloodSoak(z, 2);
    this._startRagdoll(z, new THREE.Vector3(Number(vx) || 0, Number(vy) || 1.6, Number(vz) || 0));
    this.G.particles.blood(z.pos.x, z.pos.y + (head ? 1.5 : 1.0) * z.spec.scale, z.pos.z, !!head);
    if (this.G.particles && this.G.particles.bloodPool) this.G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, 0.95, true);
    this.G.audio.zombieDeath(0.96, this._voicePitch(z), z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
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

  // ==================== v1.7.9.6 MULTI-ZOMBIE CHOREOGRAPHED DEATH FINISHER ====================
  // Strictly triggers ONLY when zombies kill a player (never on fall/drown/hunger/thirst/bleed!).
  // Roles:
  //   #1 arm_ripper   -> rips off right arm & shakes/gnaws the severed 3D arm
  //   #2 leg_taker    -> tears & drags away feet/lower legs
  //   #3 head_drinker -> decapitates head, lifts it overhead with both hands & drinks pouring blood
  //   #4 & #5 brawler_a / brawler_b -> brawl/shove each other fighting over the body, then drop to devour torso!
  _buildSeveredProp(kind, cols = {}) {
    ensureAssets();
    const g = new THREE.Group();
    const jacketMat = new THREE.MeshStandardMaterial({ color: cols.jacket || 0x3b4d3b, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: cols.skin || 0xd8a67f, roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: cols.pants || 0x2c332d, roughness: 0.84 });
    const vestMat = new THREE.MeshStandardMaterial({ color: cols.vest || 0x2b342b, roughness: 0.75 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.72 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x163144, roughness: 0.16, metalness: 0.80 });

    if (kind === 'arm') {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.13), jacketMat);
      upper.position.y = 0.08;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.24, 0.115), jacketMat);
      lower.position.y = -0.16;
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.10), darkMat);
      glove.position.y = -0.32;
      const bloodCap = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.09, 0.145), STUMP_MAT);
      bloodCap.position.y = 0.23;
      g.add(upper, lower, glove, bloodCap);
      g.rotation.z = 0.45;
    } else if (kind === 'legs') {
      // Torn lower leg + combat boot + second torn foot/ankle gripped together!
      const calf = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.155), pantsMat);
      calf.position.set(0, -0.02, 0);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.25), darkMat);
      boot.position.set(0, -0.24, 0.04);
      const bloodCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.165), STUMP_MAT);
      bloodCap.position.set(0, 0.18, 0);
      const foot2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.22), darkMat);
      foot2.position.set(0.14, -0.18, 0.02);
      foot2.rotation.z = -0.35;
      const cap2 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.13), STUMP_MAT);
      cap2.position.set(0.15, -0.10, 0.0);
      g.add(calf, boot, bloodCap, foot2, cap2);
      g.rotation.x = 0.35;
    } else if (kind === 'head') {
      // Severed player Spec-Ops helmeted head held upside-down so dripping neck blood pours into zombie's upturned mouth!
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 0.25), skinMat);
      const gaiter = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.11, 0.265), darkMat);
      gaiter.position.set(0, -0.06, 0);
      const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.155, 0.305), vestMat);
      helmet.position.set(0, 0.10, 0);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.055, 0.04), visorMat);
      visor.position.set(0, 0.02, 0.135);
      const neckBlood = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.11, 8), STUMP_MAT);
      neckBlood.position.set(0, -0.16, 0);
      g.add(skull, gaiter, helmet, visor, neckBlood);
    }
    return g;
  }

  _attachFinisherProp(z, kind, cols) {
    if (!z || !z.rig || !kind) return;
    if (z._finPropKind === kind && z._finProp) return;
    this._detachFinisherProp(z);
    const prop = this._buildSeveredProp(kind, cols);
    if (kind === 'arm') {
      prop.position.set(0, -0.52, 0.08);
      z.rig.armR.add(prop);
    } else if (kind === 'legs') {
      prop.position.set(0, -0.52, 0.12);
      z.rig.armL.add(prop);
    } else if (kind === 'head') {
      // Held right above Zombie #3's upturned open face so blood pours directly from severed neck into its mouth!
      prop.position.set(0, 2.02, 0.24);
      prop.rotation.set(0.22, Math.PI, 0);
      z.rig.body.add(prop);
    }
    z._finProp = prop;
    z._finPropKind = kind;
  }

  _detachFinisherProp(z) {
    if (z && z._finProp) {
      if (z._finProp.parent) z._finProp.parent.remove(z._finProp);
      z._finProp = null;
      z._finPropKind = '';
    }
  }

  clearFinisherProps() {
    for (let i = 0; i < this.list.length; i++) {
      const z = this.list[i];
      this._detachFinisherProp(z);
      z._finRole = null;
      z._finVictimKey = '';
      z._finBrawlCd = 0;
      z._finDrinkCd = 0;
      z._finDrinkSfxCd = 0;
      z._finTugCd = 0;
      if (z.rig && z.rig.armL && z.rig.armR) {
        z.rig.armL.rotation.z = 0;
        z.rig.armR.rotation.z = 0;
      }
      if (z.rig && z.rig.head) {
        z.rig.head.rotation.x = 0;
        z.rig.head.rotation.y = 0;
      }
    }
  }

  _getFinisherVictim() {
    const G = this.G;
    const p = G.player;
    const mp = G.mp;
    if (p && p.deathSceneActive && p._deathZombieFinisher) {
      return {
        key: 'local',
        isLocal: true,
        pos: p.pos,
        yaw: p.yaw,
        t: p.deathSceneT || 0,
        cols: typeof p.getOutfitColorsHex === 'function' ? p.getOutfitColorsHex() : { jacket: 0x3b4d3b, skin: 0xd8a67f, pants: 0x2c332d, vest: 0x2b342b },
        flags: p._finisherFlags || 0,
        applyBit: (bit) => p.applyFinisherBit && p.applyFinisherBit(bit),
        tug: (dx, dz, str, trail) => p.applyFinisherTug && p.applyFinisherTug(dx, dz, str, trail),
        brawlerA: null,
        brawlerB: null,
      };
    }
    if (mp && mp.remotePlayers && mp.remotePlayers.size > 0) {
      for (const rp of mp.remotePlayers.values()) {
        if (!rp || !(rp.deathStage > 0) || !rp.deathZombieFinisher) continue;
        return {
          key: rp.id,
          isLocal: false,
          pos: rp.pos,
          yaw: rp.yaw || 0,
          t: rp.deathAnimT || 0,
          cols: rp.finisherCols || { jacket: 0x3b4d3b, skin: 0xd8a67f, pants: 0x2c332d, vest: 0x2b342b },
          flags: rp.finisherFlags || 0,
          applyBit: null,
          tug: null,
          brawlerA: null,
          brawlerB: null,
        };
      }
    }
    return null;
  }

  _supportFloorAt(x, z, refY) {
    const cInfo = (this.G && this.G.caves) ? this.G.caves.floorInfoAt(x, z, refY) : null;
    let h = cInfo ? cInfo.floorY : (this.terrain ? this.terrain.getHeight(x, z) : refY);
    if (!this.grid) return h;
    const fCols = this.grid.query(x, z, 1.8);
    const maxSurf = refY + 0.85;
    for (let fi = 0; fi < fCols.length; fi++) {
      const fc = fCols[fi];
      if (!fc || fc.disabled || fc.top === undefined || fc.top > maxSurf) continue;
      if (cInfo && fc.top > cInfo.ceilY + 0.5) continue;
      if (fc.minY !== undefined && refY < fc.minY - 0.65) continue;
      const pad = fc.solid ? 0.22 : 0.05;
      if (pointInCollider(x, z, fc, pad) && fc.top > h) h = fc.top;
    }
    return h;
  }

  _assignFinisherRoles(victim) {
    const ROLE_ORDER = ['arm_ripper', 'leg_taker', 'head_drinker', 'brawler_a', 'brawler_b'];
    const taken = new Set();
    const candidates = [];

    for (let i = 0; i < this.list.length; i++) {
      const z = this.list[i];
      if (!z.alive || z.sleeping || z.wakeT > 0) continue;
      const d = Math.hypot(z.pos.x - victim.pos.x, z.pos.z - victim.pos.z);
      // Strict same-floor elevation check (1.85m) so 1st-floor zombies NEVER steal finisher roles on a 2nd-floor player!
      if (d > 16.0 || Math.abs(z.pos.y - victim.pos.y) > 1.85) continue;
      if (z._finVictimKey === victim.key && z._finRole && ROLE_ORDER.includes(z._finRole) && !taken.has(z._finRole)) {
        taken.add(z._finRole);
        if (z._finRole === 'brawler_a') victim.brawlerA = z;
        if (z._finRole === 'brawler_b') victim.brawlerB = z;
      } else {
        candidates.push({ z, d });
      }
    }

    candidates.sort((a, b) => a.d - b.d);
    let extraIdx = 0;
    for (let i = 0; i < candidates.length; i++) {
      const z = candidates[i].z;
      let chosen = null;
      for (let r = 0; r < ROLE_ORDER.length; r++) {
        if (!taken.has(ROLE_ORDER[r])) {
          chosen = ROLE_ORDER[r];
          taken.add(chosen);
          break;
        }
      }
      if (!chosen) {
        chosen = 'eater';
        z._finExtraIdx = extraIdx++;
      }
      z._finVictimKey = victim.key;
      z._finRole = chosen;
      if (chosen === 'brawler_a') victim.brawlerA = z;
      if (chosen === 'brawler_b') victim.brawlerB = z;
    }
  }

  _stepFinisherZombie(z, victim, dt, isGuest = false) {
    const G = this.G;
    const role = z._finRole || 'eater';
    const vt = victim.t;
    // Player lies on back rotated by victim.yaw: +back = head direction, -back = feet direction, +right = right arm!
    const backX = Math.sin(victim.yaw), backZ = Math.cos(victim.yaw);
    const rightX = Math.cos(victim.yaw), rightZ = -Math.sin(victim.yaw);

    let spotX = victim.pos.x, spotZ = victim.pos.z;
    let lookX = victim.pos.x, lookZ = victim.pos.z;
    const isBrawling = (role === 'brawler_a' || role === 'brawler_b') && vt < 3.05;

    if (role === 'arm_ripper') {
      const severed = (vt >= 0.72) || !!(victim.flags & 1);
      const pull = severed ? 1.12 : 0.78;
      spotX = victim.pos.x + rightX * pull + backX * 0.14;
      spotZ = victim.pos.z + rightZ * pull + backZ * 0.14;
      lookX = victim.pos.x + rightX * 0.25 + backX * 0.14;
      lookZ = victim.pos.z + rightZ * 0.25 + backZ * 0.14;
    } else if (role === 'leg_taker') {
      const severed = (vt >= 1.25) || !!(victim.flags & 2);
      const pull = severed ? 1.48 : 1.05;
      spotX = victim.pos.x - backX * pull + rightX * 0.16;
      spotZ = victim.pos.z - backZ * pull + rightZ * 0.16;
      lookX = victim.pos.x - backX * 0.45;
      lookZ = victim.pos.z - backZ * 0.45;
    } else if (role === 'head_drinker') {
      const severed = (vt >= 1.80) || !!(victim.flags & 4);
      const pull = severed ? 1.32 : 1.04;
      spotX = victim.pos.x + backX * pull;
      spotZ = victim.pos.z + backZ * pull;
      lookX = victim.pos.x + backX * 0.45;
      lookZ = victim.pos.z + backZ * 0.45;
    } else if (role === 'brawler_a' || role === 'brawler_b') {
      const side = role === 'brawler_a' ? 1 : -1;
      const shoveOsc = isBrawling ? Math.sin(vt * 8.5 + (side > 0 ? 0 : Math.PI)) * 0.14 : 0;
      const distSide = isBrawling ? (0.86 + shoveOsc) : 0.72;
      spotX = victim.pos.x + rightX * side * distSide - backX * 0.12;
      spotZ = victim.pos.z + rightZ * side * distSide - backZ * 0.12;
      const rival = role === 'brawler_a' ? victim.brawlerB : victim.brawlerA;
      if (isBrawling && rival) {
        lookX = rival.pos.x;
        lookZ = rival.pos.z;
      } else if (isBrawling) {
        lookX = victim.pos.x - rightX * side * 0.9;
        lookZ = victim.pos.z - rightZ * side * 0.9;
      } else {
        lookX = victim.pos.x - backX * 0.10;
        lookZ = victim.pos.z - backZ * 0.10;
      }
    } else {
      const ang = ((z._finExtraIdx || 0) * 1.18) + 0.65;
      spotX = victim.pos.x + Math.cos(ang) * 1.55;
      spotZ = victim.pos.z + Math.sin(ang) * 1.55;
    }

    z.alert = true;
    z.lostT = 0;

    const sdx = spotX - z.pos.x, sdz = spotZ - z.pos.z;
    const sDist = Math.hypot(sdx, sdz);
    const inSpot = sDist < 0.65;
    const prevX = z.pos.x, prevZ = z.pos.z;
    const refY = Math.max(z.pos.y, victim.pos.y);
    if (sDist > 0.22) {
      const moveSpd = (z.crawling ? z.spec.chase * 0.6 : z.spec.chase * 1.38) * (isGuest ? 0.85 : 1.0);
      const step = Math.min(sDist, moveSpd * dt);
      z.pos.x += (sdx / (sDist || 1)) * step;
      z.pos.z += (sdz / (sDist || 1)) * step;
      if (this.grid) {
        resolveCollisions(this.grid, z.pos, 0.36 * (z.spec.scale || 1), null, null, refY);
      }
    }
    // Keep finisher zombies UP on ANY building floor/roof with the victim (NEVER dropping to ground terrain underneath!)
    let surfY = this._supportFloorAt(z.pos.x, z.pos.z, refY);
    if (victim.pos.y > surfY + 1.15) {
      const vSurf = this._supportFloorAt(victim.pos.x, victim.pos.z, victim.pos.y);
      if (vSurf > surfY + 0.8) {
        z.pos.x = prevX;
        z.pos.z = prevZ;
        surfY = this._supportFloorAt(z.pos.x, z.pos.z, refY);
      }
      if (victim.pos.y > surfY + 1.15) surfY = victim.pos.y;
    }
    z.pos.y = surfY;

    const desiredYaw = inSpot
      ? Math.atan2(lookX - z.pos.x, lookZ - z.pos.z)
      : Math.atan2(sdx, sdz);
    z.yaw = angleLerp(z.yaw, desiredYaw, Math.min(1, dt * 12));

    z.animT += dt * (isBrawling ? 12.5 : inSpot ? 9.8 : 7.5);
    const sw = Math.sin(z.animT);
    z.rig.armL.rotation.z = 0;
    z.rig.armR.rotation.z = 0;
    if (z.rig.head) { z.rig.head.rotation.x = 0; z.rig.head.rotation.y = 0; }
    if (z._finTugCd > 0) z._finTugCd -= dt;

    if (!inSpot) {
      // Sprinting urgently into finisher position!
      z.rig.body.rotation.x = 0.12;
      z.rig.body.position.y = 0;
      z.rig.body.rotation.z = Math.sin(z.animT * 0.6) * 0.08;
      z.rig.legL.rotation.x = sw * 0.68;
      z.rig.legR.rotation.x = -sw * 0.68;
      z.rig.armL.rotation.x = -1.45 + sw * 0.35;
      z.rig.armR.rotation.x = -1.45 - sw * 0.35;
    } else if (role === 'arm_ripper') {
      const cutReady = vt >= 0.72 || !!(victim.flags & 1);
      if (cutReady) {
        if (victim.applyBit && !(victim.flags & 1)) {
          victim.applyBit(1);
          victim.flags |= 1;
        }
        this._attachFinisherProp(z, 'arm', victim.cols);
        // Rears up shaking & biting the severed right arm!
        z.rig.body.rotation.x = 0.20 + Math.sin(z.animT * 1.4) * 0.12;
        z.rig.body.position.y = -0.04;
        z.rig.body.rotation.z = Math.sin(z.animT * 1.1) * 0.12;
        if (z.rig.head) z.rig.head.rotation.x = 0.22 + Math.sin(z.animT * 2.2) * 0.18;
        z.rig.armR.rotation.x = -2.05 + Math.sin(z.animT * 1.8) * 0.35;
        z.rig.armL.rotation.x = -1.75 - Math.sin(z.animT * 1.8) * 0.28;
        z.rig.legL.rotation.x = -0.25;
        z.rig.legR.rotation.x = 0.18;
      } else {
        // Physically yanking & wrenching the player's right arm before snapping it off!
        if (victim.tug && !(z._finTugCd > 0)) {
          z._finTugCd = 0.24;
          victim.tug(rightX, rightZ, 0.55, false);
        }
        z.rig.body.rotation.x = 0.76 + sw * 0.14;
        z.rig.body.position.y = -0.24;
        z.rig.body.rotation.z = sw * 0.12;
        z.rig.armR.rotation.x = -1.75 + sw * 0.55;
        z.rig.armL.rotation.x = -1.65 - sw * 0.55;
        z.rig.legL.rotation.x = -0.78;
        z.rig.legR.rotation.x = -0.78;
      }
      z.atkCd -= dt;
      if (z.atkCd <= 0) {
        z.atkCd = 0.56;
        if (G.particles && G.particles.bloodSpray) {
          G.particles.bloodSpray(z.pos.x, z.pos.y + (cutReady ? 1.15 : 0.40), z.pos.z, (Math.random() - 0.5) * 1.5, 1.4, (Math.random() - 0.5) * 1.5, 9, 4.0, true);
        }
        if (G.audio) {
          if (cutReady && G.audio.fleshBlood) G.audio.fleshBlood(0.76, z.pos.x, z.pos.y + 1.1, z.pos.z, 1.10);
          else if (G.audio.fleshTear) G.audio.fleshTear(0.72, z.pos.x, z.pos.y + 0.5, z.pos.z, 0.85);
        }
      }
    } else if (role === 'leg_taker') {
      const cutReady = vt >= 1.25 || !!(victim.flags & 2);
      if (cutReady) {
        if (victim.applyBit && !(victim.flags & 2)) {
          victim.applyBit(2);
          victim.flags |= 2;
        }
        this._attachFinisherProp(z, 'legs', victim.cols);
        // Pulling & claiming the severed feet/lower legs!
        z.rig.body.rotation.x = 0.34 + Math.sin(z.animT * 1.3) * 0.12;
        z.rig.body.position.y = -0.10;
        z.rig.body.rotation.z = Math.sin(z.animT * 0.9) * 0.14;
        z.rig.armL.rotation.x = -1.95 + Math.sin(z.animT * 1.5) * 0.30;
        z.rig.armR.rotation.x = -1.60 - Math.sin(z.animT * 1.5) * 0.25;
        z.rig.legL.rotation.x = -0.35;
        z.rig.legR.rotation.x = 0.25;
      } else {
        // Gripping ankles & physically dragging the corpse backward along the ground with blood streak!
        if (victim.tug && !(z._finTugCd > 0)) {
          z._finTugCd = 0.22;
          victim.tug(-backX, -backZ, 0.95, true);
        }
        z.rig.body.rotation.x = 0.84 + sw * 0.12;
        z.rig.body.position.y = -0.28;
        z.rig.body.rotation.z = sw * 0.10;
        z.rig.armL.rotation.x = -1.80 + sw * 0.50;
        z.rig.armR.rotation.x = -1.80 - sw * 0.50;
        z.rig.legL.rotation.x = -0.82;
        z.rig.legR.rotation.x = -0.82;
      }
      z.atkCd -= dt;
      if (z.atkCd <= 0) {
        z.atkCd = 0.62;
        if (G.particles && G.particles.bloodSpray) {
          G.particles.bloodSpray(z.pos.x, z.pos.y + (cutReady ? 0.95 : 0.35), z.pos.z, (Math.random() - 0.5) * 1.4, 1.3, (Math.random() - 0.5) * 1.4, 8, 3.8, true);
        }
        if (G.audio) {
          if (cutReady && G.audio.fleshBlood) G.audio.fleshBlood(0.74, z.pos.x, z.pos.y + 0.9, z.pos.z, 1.05);
          else if (G.audio.fleshTear && Math.random() < 0.6) G.audio.fleshTear(0.68, z.pos.x, z.pos.y + 0.4, z.pos.z, 0.80);
        }
      }
    } else if (role === 'head_drinker') {
      const cutReady = vt >= 1.80 || !!(victim.flags & 4);
      if (cutReady) {
        if (victim.applyBit && !(victim.flags & 4)) {
          victim.applyBit(4);
          victim.flags |= 4;
        }
        this._attachFinisherProp(z, 'head', victim.cols);
        // Lifts severed head high above upturned mouth with BOTH arms and drinks dripping blood!
        z.rig.body.rotation.x = -0.18 + Math.sin(z.animT * 0.9) * 0.06;
        z.rig.body.position.y = 0;
        z.rig.body.rotation.z = Math.sin(z.animT * 0.6) * 0.05;
        if (z.rig.head) {
          z.rig.head.rotation.x = -0.82 + Math.sin(z.animT * 2.2) * 0.10;
        }
        z.rig.armL.rotation.x = -2.68 + Math.sin(z.animT * 1.6) * 0.08;
        z.rig.armR.rotation.x = -2.68 - Math.sin(z.animT * 1.6) * 0.08;
        z.rig.armL.rotation.z = 0.24;
        z.rig.armR.rotation.z = -0.24;
        z.rig.legL.rotation.x = -0.12;
        z.rig.legR.rotation.x = 0.12;

        // Continuous falling crimson blood stream dripping from severed neck straight onto Zombie #3's mouth!
        z._finDrinkCd = (z._finDrinkCd || 0) - dt;
        z._finDrinkSfxCd = (z._finDrinkSfxCd || 0) - dt;
        if (z._finDrinkCd <= 0) {
          z._finDrinkCd = 0.19;
          const sc = z.spec.scale || 1;
          const fx = Math.sin(z.yaw) * 0.22 * sc;
          const fz = Math.cos(z.yaw) * 0.22 * sc;
          if (G.particles && G.particles.bloodSpray) {
            G.particles.bloodSpray(z.pos.x + fx, z.pos.y + 1.92 * sc, z.pos.z + fz, 0, -2.2, 0, 7, 2.2, true);
          }
        }
        // Synchronized wet blood-drinking audio (لحم و دم.m4a) positioned right at Zombie #3's mouth!
        if (z._finDrinkSfxCd <= 0) {
          z._finDrinkSfxCd = 0.92;
          if (G.audio) {
            if (G.audio.fleshBlood) G.audio.fleshBlood(0.92, z.pos.x, z.pos.y + 1.85, z.pos.z, 1.45);
            else if (G.audio.fleshTear) G.audio.fleshTear(0.65, z.pos.x, z.pos.y + 1.85, z.pos.z, 0.90);
          }
        }
      } else {
        // Wrenching & twisting player's neck before decapitation!
        if (victim.tug && !(z._finTugCd > 0)) {
          z._finTugCd = 0.26;
          victim.tug(backX, backZ, 0.65, false);
        }
        z.rig.body.rotation.x = 0.78 + sw * 0.14;
        z.rig.body.position.y = -0.24;
        z.rig.body.rotation.z = sw * 0.16;
        if (z.rig.head) z.rig.head.rotation.x = 0.30;
        z.rig.armL.rotation.x = -1.78 + sw * 0.48;
        z.rig.armR.rotation.x = -1.78 - sw * 0.48;
        z.rig.legL.rotation.x = -0.80;
        z.rig.legR.rotation.x = -0.80;
      }
    } else if (role === 'brawler_a' || role === 'brawler_b') {
      if (isBrawling) {
        // Zombies #4 & #5 aggressively fight/shove/punch EACH OTHER over the corpse before eating it!
        const phase = role === 'brawler_a' ? 0 : Math.PI;
        const punch = Math.sin(z.animT * 1.45 + phase);
        z.rig.body.rotation.x = 0.18 + Math.abs(punch) * 0.18;
        z.rig.body.position.y = -0.04;
        z.rig.body.rotation.z = punch * 0.24;
        if (z.rig.head) {
          z.rig.head.rotation.x = -0.10;
          z.rig.head.rotation.y = -punch * 0.22;
        }
        z.rig.armL.rotation.x = -1.75 + punch * 1.05;
        z.rig.armR.rotation.x = -1.75 - punch * 1.05;
        z.rig.armL.rotation.z = -0.18;
        z.rig.armR.rotation.z = 0.18;
        z.rig.legL.rotation.x = punch * 0.38;
        z.rig.legR.rotation.x = -punch * 0.38;

        z._finBrawlCd = (z._finBrawlCd || 0) - dt;
        if (z._finBrawlCd <= 0) {
          z._finBrawlCd = 0.65 + Math.random() * 0.35;
          if (G.audio) {
            if (G.audio.groan) G.audio.groan(0.88, this._voicePitch(z), 'aggro', z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
            if (G.audio.hit && Math.random() < 0.7) G.audio.hit(z.pos.x, z.pos.y + 1.2, z.pos.z);
          }
        }
      } else {
        // Brawl settled -> BOTH drop down over the torso tearing armL & devouring furiously!
        if (victim.applyBit && !(victim.flags & 8)) {
          victim.applyBit(8);
          victim.flags |= 8;
        }
        if (victim.tug && !(z._finTugCd > 0)) {
          z._finTugCd = 0.32;
          const side = role === 'brawler_a' ? 1 : -1;
          victim.tug(rightX * side, rightZ * side, 0.45, false);
        }
        z.rig.body.rotation.x = 0.96 + Math.sin(z.animT * 1.7) * 0.15;
        z.rig.body.position.y = -0.28;
        z.rig.body.rotation.z = Math.sin(z.animT * 0.9) * 0.09;
        if (z.rig.head) z.rig.head.rotation.x = 0.30 + Math.sin(z.animT * 2.2) * 0.22;
        z.rig.armL.rotation.x = -1.70 + sw * 0.58;
        z.rig.armR.rotation.x = -1.70 - sw * 0.58;
        z.rig.legL.rotation.x = -0.86;
        z.rig.legR.rotation.x = -0.86;
        z.atkCd -= dt;
        if (z.atkCd <= 0) {
          z.atkCd = 0.55 + Math.random() * 0.25;
          if (G.particles && G.particles.bloodSpray) {
            G.particles.bloodSpray(victim.pos.x + (Math.random() - 0.5) * 0.35, victim.pos.y + 0.26, victim.pos.z + (Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 1.6, 1.5, (Math.random() - 0.5) * 1.6, 11, 4.2, true);
          }
          if (G.audio) {
            if (G.audio.fleshBlood && Math.random() < 0.65) G.audio.fleshBlood(0.88, victim.pos.x, victim.pos.y + 0.3, victim.pos.z, 1.35);
            else if (G.audio.fleshTear) G.audio.fleshTear(0.82, victim.pos.x, victim.pos.y + 0.3, victim.pos.z, 0.90);
          }
        }
      }
    } else {
      // Extra zombies (#6+) surround & feed!
      z.rig.body.rotation.x = 0.98 + Math.sin(z.animT * 1.6) * 0.14;
      z.rig.body.position.y = -0.26;
      z.rig.body.rotation.z = Math.sin(z.animT * 0.8) * 0.08;
      if (z.rig.head) z.rig.head.rotation.x = 0.28 + Math.sin(z.animT * 2.0) * 0.20;
      z.rig.armL.rotation.x = -1.65 + sw * 0.52;
      z.rig.armR.rotation.x = -1.65 - sw * 0.52;
      z.rig.legL.rotation.x = -0.84;
      z.rig.legR.rotation.x = -0.84;
    }

    z.rig.root.position.copy(z.pos);
    z.rig.root.rotation.y = z.yaw;
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    const night = G.sky.isNight;
    const blood = G.sky.bloodMoon;
    const mp = G.mp;
    const isGuest = !!(mp && typeof mp.isCoopGuest === 'function' && mp.isCoopGuest());
    const visDist = (G.viewDist || (G.quality && G.quality.viewDist) || 120) + 12;

    // Detect active Zombie-Only Multi-Zombie Finisher victim (Local OR Co-Op Teammate!)
    const finisherVictim = this._getFinisherVictim();
    if (finisherVictim) {
      this._hadFinisherActive = true;
      this._assignFinisherRoles(finisherVictim);
    } else if (this._hadFinisherActive) {
      this._hadFinisherActive = false;
      this.clearFinisherProps();
    }

    // Helper to animate crawling, feeding, swimming, drowning, or standing zombie limbs!
    const animateLiveZombie = (z, effSpd, feeding, dtStep) => {
      z.animT += dtStep * (feeding ? 9.2 : z.crawling ? (effSpd * 3.2 + 2.4) : z.swimming ? 6.8 : z.drowning ? 11.0 : (effSpd * 1.9 + 1.5));
      const sw = Math.sin(z.animT);
      let recPitch = 0, recRoll = 0;
      if (z.recoilT > 0) {
        z.recoilT = Math.max(0, z.recoilT - dtStep);
        const rf = Math.sin((z.recoilT / 0.28) * Math.PI);
        recPitch = -rf * 0.38;
        recRoll = rf * (z.recoilX || 0.2) * 0.45;
      }
      if (z.rig.head) z.rig.head.rotation.x = 0;
      if (z.knockdownT > 0) {
        z.knockdownT = Math.max(0, z.knockdownT - dtStep);
        const kf = Math.min(1, z.knockdownT / 0.55);
        z.rig.body.rotation.x = -kf * 1.38;
        z.rig.body.position.y = kf * 0.24;
        z.rig.body.rotation.z = Math.sin(z.knockdownT * 10) * 0.14;
        z.rig.armL.rotation.x = -0.8 + Math.sin(z.knockdownT * 8) * 0.4;
        z.rig.armR.rotation.x = -0.8 - Math.sin(z.knockdownT * 8) * 0.4;
        return;
      }
      if (feeding) {
        // Visceral feeding/devouring crouch over fallen dead player!
        z.rig.body.rotation.x = 1.02 + Math.sin(z.animT * 1.6) * 0.14;
        z.rig.body.position.y = -0.26;
        z.rig.body.rotation.z = Math.sin(z.animT * 0.8) * 0.08;
        if (z.rig.head) z.rig.head.rotation.x = 0.28 + Math.sin(z.animT * 2.1) * 0.22;
        z.rig.armL.rotation.x = -1.65 + sw * 0.55;
        z.rig.armR.rotation.x = -1.65 - sw * 0.55;
        z.rig.legL.rotation.x = -0.85;
        z.rig.legR.rotation.x = -0.85;
        return;
      }
      if (z.crawling) {
        // Leg-crippled zombie drags itself forward with hands (يزحف بيديه) and lunges to grab player's ankles!
        const dropF = z.crawlDropT > 0 ? Math.max(0, 1 - z.crawlDropT / 0.42) : 1;
        if (z.crawlDropT > 0) z.crawlDropT = Math.max(0, z.crawlDropT - dtStep);
        z.rig.body.rotation.x = dropF * 1.44 + recPitch * 0.35;
        z.rig.body.position.y = 0.26 * dropF;
        z.rig.body.rotation.z = sw * 0.16 + recRoll;
        if (z.rig.head) z.rig.head.rotation.x = -0.92 * dropF;
        const lunge = z.atkCd > 0.72 ? Math.sin((z.atkCd - 0.72) * 12) * 0.65 : 0;
        z.rig.armL.rotation.x = -2.35 + sw * 0.82 - lunge;
        z.rig.armR.rotation.x = -2.35 - sw * 0.82 - lunge;
        z.rig.legL.rotation.x = 0.22 + sw * 0.08;
        z.rig.legR.rotation.x = 0.22 - sw * 0.08;
        if (effSpd > 0.25) {
          z._crawlBloodCd = (z._crawlBloodCd || 0) - dtStep;
          if (z._crawlBloodCd <= 0 && G.particles && G.particles.bloodPool) {
            z._crawlBloodCd = 0.85;
            G.particles.bloodPool(z.pos.x, z.pos.y, z.pos.z, 0.36, false);
          }
        }
        return;
      }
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
        z.rig.body.rotation.x = recPitch;
        z.rig.body.position.y = 0;
        z.rig.legL.rotation.x = sw * stride;
        z.rig.legR.rotation.x = -sw * stride;
        const atkSwing = z.atkCd > 0.7 ? Math.sin((z.atkCd - 0.7) * 10) * 0.7 : 0;
        z.rig.armL.rotation.x = -1.35 + sw * 0.2 - atkSwing;
        z.rig.armR.rotation.x = -1.35 - sw * 0.2 - atkSwing;
        z.rig.body.rotation.z = Math.sin(z.animT * 0.5) * 0.06 + recRoll;
      }
    };

    // Cap active dead corpses to 16 (10 in Ultra-Smooth) so shootable corpses stay crisp without FPS drop!
    const maxCorpses = (G.engine && (G.engine.isUltraSmooth || G.engine.ramSaver)) ? 10 : 16;
    let corpseCount = 0;

    // ─── CO-OP GUEST MODE: smoothly interpolate Host-authoritative zombies! ───
    if (isGuest) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const z = this.list[i];
        if (z._carHitCd > 0) z._carHitCd = Math.max(0, z._carHitCd - dt);
        if (!z.alive) {
          if (z._finProp) this._detachFinisherProp(z);
          corpseCount++;
          z.deathT += dt;
          if (z.ragActive || z.twitchT > 0) {
            this._stepRagdoll(z, dt);
          } else {
            const f = Math.min(1, z.deathT / 0.5);
            z.rig.body.rotation.x = z.crawling ? (f * Math.PI / 2) : (-f * (Math.PI / 2));
            z.rig.body.position.y = f * 0.25;
            if (z.deathT <= 15.5 && corpseCount <= maxCorpses) {
              this._alignCorpseToSlope(z, z.pos.y, dt, false);
            }
          }
          if (z.deathT > 15.5 || corpseCount > maxCorpses) z.rig.root.position.y -= dt * 0.45;
          if (z.deathT > 18.0 || (corpseCount > maxCorpses && z.deathT > 3.5)) {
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
        if (!z.sleeping && z.groanCd <= 0 && dist < 48) {
          const spoken = G.audio.groan(0.88, this._voicePitch(z), z.alert ? 'aggro' : 'idle', z.pos.x, z.pos.y + 1.4, z.pos.z, z.type) || 2.1;
          z.groanCd = (z.alert || dist < 22)
            ? (spoken + 0.85 + Math.random() * 0.45)
            : (spoken + 1.00 + Math.random() * 1.15);
        }

        if (z.sleeping) {
          z.rig.body.rotation.x = -Math.PI / 2;
          z.rig.body.position.y = 0.22;
        } else if (z.wakeT > 0) {
          z.wakeT = Math.max(0, z.wakeT - dt);
          const f = z.wakeT / 0.55;
          z.rig.body.rotation.x = -f * (Math.PI / 2);
          z.rig.body.position.y = f * 0.22;
        } else if (finisherVictim && z._finVictimKey === finisherVictim.key && z._finRole) {
          this._stepFinisherZombie(z, finisherVictim, dt, true);
          continue;
        } else {
          // Local melee attack check against Guest player so synced zombies genuinely threaten Guest too!
          const reach = (p.vehicle ? 2.6 : z.crawling ? 1.65 : 1.75) * (z.type === 'brute' ? 1.25 : 1);
          if (dist < reach && dy < 1.85 && z.atkCd <= 0 && p.hp > 0 && !z.drowning
              && this.hasLOS(z.pos.x, z.pos.z, p.pos.x, p.pos.z, z.pos.y + 1.0, p.pos.y + 1.0)) {
            z.atkCd = z.type === 'runner' ? 0.85 : 1.2;
            G.audio.zombieAttack(0.95, this._voicePitch(z), z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
            if (p.vehicle) {
              p.vehicle.hp = Math.max(0, p.vehicle.hp - z.spec.dmg * 0.55);
              G.audio.carHit();
              if (p.vehicle.hp <= 0) p.damage(z.spec.dmg * 0.5, z.spec.name);
            } else {
              p.damage(z.spec.dmg, z.spec.name);
              if (z.crawling && p.triggerStumble) p.triggerStumble(0.45, 0.35);
            }
          }
          animateLiveZombie(z, effSpd, false, dt);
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
      if (z._carHitCd > 0) z._carHitCd = Math.max(0, z._carHitCd - dt);
      if (!z.alive) {
        if (z._finProp) this._detachFinisherProp(z);
        corpseCount++;
        z.deathT += dt;
        if (z.ragActive || z.twitchT > 0) {
          this._stepRagdoll(z, dt);
        } else {
          const f = Math.min(1, z.deathT / 0.5);
          z.rig.body.rotation.x = z.crawling ? (f * Math.PI / 2) : (-f * (Math.PI / 2));
          z.rig.body.position.y = f * 0.25;
          if (z.deathT <= 15.5 && corpseCount <= maxCorpses) {
            this._alignCorpseToSlope(z, z.pos.y, dt, false);
          }
        }
        if (z.deathT > 15.5 || corpseCount > maxCorpses) {
          z.rig.root.position.y -= dt * 0.45;
        }
        if (z.deathT > 18.0 || (corpseCount > maxCorpses && z.deathT > 3.5)) {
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

      // Multi-Zombie Choreographed Death Finisher (STRICTLY when zombies killed the local player or a Co-Op teammate!)
      if (finisherVictim && z._finVictimKey === finisherVictim.key && z._finRole) {
        this._stepFinisherZombie(z, finisherVictim, dt, false);
        continue;
      }

      // Periodic real Line-of-Sight raycast through walls/buildings/rocks
      z.losCd -= dt;
      if (z.losCd <= 0) {
        z.losCd = dist < 12 ? 0.14 : 0.28;
        if (dist <= detectRange + 14) {
          z.canSee = this.hasLOS(z.pos.x, z.pos.z, tgt.pos.x, tgt.pos.z, z.pos.y + (z.crawling ? 0.55 : 1.35), tgt.pos.y + tgt.eyeH);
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
            const sDur = G.audio.scream(1.0, z.pos.x, z.pos.y + 1.5, z.pos.z, z.type) || 2.4;
            z.groanCd = Math.max(z.groanCd, sDur + 0.95);
            G.ui.toast('⚠️ قائد الزومبي صرخ واستدعى الفرقة!');
          } else if (localDist < 48) {
            const aDur = G.audio.groan(0.95, this._voicePitch(z), 'aggro', z.pos.x, z.pos.y + 1.4, z.pos.z, z.type) || 2.1;
            z.groanCd = Math.max(z.groanCd, aDur + 0.90);
          }
        }
      } else if (z.alert) {
        // Target broke line of sight (e.g., hid behind a wall!) -> lose target after searching last known spot
        z.lostT += dt;
      }

      if (z.screamCd > 0) z.screamCd -= dt;
      if (z.atkCd > 0) z.atkCd -= dt;
      if (z.spitCd > 0) z.spitCd -= dt;

      // 3D physical distance-attenuated zombie voice (Close=loud, Medium=moderate, Far 22..48m=soft, >48m=silent!)
      // Speaks naturally (~1.7–3.4s), pauses ~1 second, then speaks again with a different varied voice!
      z.groanCd -= dt;
      if (z.groanCd <= 0 && localDist < 48) {
        const spoken = G.audio.groan(0.88, this._voicePitch(z), z.alert ? 'aggro' : 'idle', z.pos.x, z.pos.y + 1.4, z.pos.z, z.type) || 2.1;
        z.groanCd = (z.alert || localDist < 22)
          ? (spoken + 0.85 + Math.random() * 0.45)
          : (spoken + 1.00 + Math.random() * 1.15);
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
        const goalDist = Math.hypot(rawTx - z.pos.x, rawTz - z.pos.z);
        const goalDy = Math.abs(rawTy - z.pos.y);
        targetYaw = Math.atan2(tdx, tdz) + ((z.steerT > 0 && !nav.navigating) ? (z.steerAng || 0) : (z.steerT > 0 ? (z.steerAng || 0) * 0.55 : 0));

        const nightBoost = blood ? 1.25 : night ? 1.12 : 1.0;
        const maxLost = nav.navigating ? 14.0 : 10.5;
        if (z.spec.ranged && !z.crawling && z.canSee && dist < 17 && dist > 6) {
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
            if (localDist < 42) G.audio.spit(z.pos.x, z.pos.y + 1.45, z.pos.z);
          }
        } else if ((nav.navigating || goalDist > (z.crawling ? 1.15 : 1.45) || goalDy > 1.2) && z.lostT < maxLost) {
          moveSpd = z.spec.chase * nightBoost;
        } else if (!z.canSee && z.lostT < maxLost) {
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

      // Leg-crippled crawler drags itself with hands (~42% speed), and knocked-down zombies pause momentarily!
      if (z.knockdownT > 0) moveSpd = 0;
      else if (z.crawling) moveSpd *= 0.42;

      z.yaw = angleLerp(z.yaw, targetYaw, Math.min(1, dt * (z.crawling ? 6.0 : 8.5)));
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
      if (z.airborne) effSpd *= 0.22;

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
        if (localDist < 34) G.audio.hit(z.pos.x, z.pos.y + 1.1, z.pos.z);
      } else if (z.alert && z.atkCd <= 0 && G.props && G.props.doors && G.props.doors.length) {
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
      // spike trap damage (same-floor vertical check so 2nd-floor spikes never hit 1st-floor zombies!)
      for (const s of G.structures.list) {
        if (s.type === 'spikes' && Math.abs(z.pos.y - s.y) < 1.65 && Math.hypot(z.pos.x - s.x, z.pos.z - s.z) < 1.1) {
          z.hp -= 24 * dt;
          if (Math.random() < dt * 3) G.particles.blood(z.pos.x, z.pos.y + 0.5, z.pos.z, false);
          G.structures.damage(s, 4 * dt);
          if (z.hp <= 0) { this.damage(z, 1, false); break; }
        }
      }
      if (!z.alive) continue;

      z.pos.x = clamp(z.pos.x, -LIMIT, LIMIT);
      z.pos.z = clamp(z.pos.z, -LIMIT, LIMIT);
      // Support building floors & player-built roofs/stairs (so upper-floor zombies stay on their floor!)
      const zh = this._supportFloorAt(z.pos.x, z.pos.z, z.pos.y);

      // Swimming vs Drowning Zombies in deep water!
      const waterDepth = WATER - zh;
      if (waterDepth > 1.15) {
        if (z.canSwim && !z.crawling) {
          z.swimming = true;
          z.drowning = false;
          const swimY = WATER - 1.24 * z.spec.scale;
          z.pos.y = Math.max(zh, swimY);
          z.bubbleCd -= dt;
          if (z.bubbleCd <= 0 && localDist < 48) {
            z.bubbleCd = 0.45 + Math.random() * 0.35;
            if (G.particles) G.particles.burst(z.pos.x, WATER + 0.04, z.pos.z, 0xbbeeff, 3, 1.6, 5, 0.35, 0.25);
          }
        } else {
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
        if (z.airborne || z.pos.y > zh + 0.55) {
          if (!z.airborne) {
            z.airborne = true;
            z.airPeakY = z.pos.y;
            z.vy = Math.min(z.vy || 0, 0);
          } else if (z.pos.y > (z.airPeakY || z.pos.y)) {
            z.airPeakY = z.pos.y;
          }
          z.vy -= 19.5 * dt;
          z.pos.y += z.vy * dt;
          if (z.pos.y <= zh) {
            const fallDist = (z.airPeakY || zh) - zh;
            const impactVy = z.vy || 0;
            z.pos.y = zh;
            z.vy = 0;
            z.airborne = false;
            z.airPeakY = zh;
            if (fallDist > 3.6 && waterDepth < 1.0) {
              const fDmg = Math.round(clamp((fallDist - 3.2) * 18, 15, 220));
              const sg = this.terrain.slopeGrad ? this.terrain.slopeGrad(z.pos.x, z.pos.z, 0.7) : { gx: 0, gz: 0, mag: 0 };
              const downX = sg.mag > 0.05 ? (-sg.gx / sg.mag) : 0;
              const downZ = sg.mag > 0.05 ? (-sg.gz / sg.mag) : 0;
              const slideBoost = clamp(Math.abs(impactVy) * 0.34 + sg.mag * 3.5, 1.5, 7.5);
              const rvx = Math.sin(z.yaw) * 1.8 + downX * slideBoost;
              const rvz = Math.cos(z.yaw) * 1.8 + downZ * slideBoost;
              const rvy = clamp(Math.abs(impactVy) * 0.24, 1.2, 3.6);
              if (G.particles && G.particles.dust) G.particles.dust(z.pos.x, zh + 0.14, z.pos.z);
              if (G.audio && G.audio.boneCrunch && localDist < 38) G.audio.boneCrunch(0.92, z.pos.x, zh + 0.4, z.pos.z, 1.25);
              this.damage(z, fDmg, false, rvx * 0.45, rvz * 0.45, null, {
                ragdollVel: new THREE.Vector3(rvx, rvy, rvz),
                fromFall: true,
              });
              if (!z.alive) continue;
              if (fallDist > 4.6 && !z.crawling) {
                this.crippleZombie(z, Math.random() < 0.5 ? 'legL' : 'legR', null, false);
              } else {
                z.knockdownT = Math.max(z.knockdownT || 0, 0.95);
              }
            }
          }
        } else {
          z.pos.y = zh;
          z.vy = 0;
          z.airborne = false;
          z.airPeakY = zh;
        }
      }

      // melee attack local Host player (crawlers grab & lunge at player's legs causing brief stumble!)
      const ldy = Math.abs(p.pos.y - z.pos.y);
      const reach = (p.vehicle ? 2.6 : z.crawling ? 1.65 : 1.75) * (z.type === 'brute' ? 1.25 : 1);
      if (localDist < reach && ldy < 1.85 && z.atkCd <= 0 && z.knockdownT <= 0 && p.hp > 0 && !z.drowning
          && this.hasLOS(z.pos.x, z.pos.z, p.pos.x, p.pos.z, z.pos.y + (z.crawling ? 0.5 : 1.0), p.pos.y + 1.0)) {
        z.atkCd = z.type === 'runner' ? 0.8 : z.crawling ? 1.05 : 1.15;
        G.audio.zombieAttack(0.96, this._voicePitch(z), z.pos.x, z.pos.y + 1.4, z.pos.z, z.type);
        if (p.vehicle) {
          p.vehicle.hp = Math.max(0, p.vehicle.hp - z.spec.dmg * 0.7);
          G.audio.carHit();
          if (p.vehicle.hp <= 0) p.damage(z.spec.dmg * 0.5, z.spec.name);
        } else {
          p.damage(z.crawling ? z.spec.dmg * 0.85 : z.spec.dmg, z.spec.name);
          if (z.crawling && p.triggerStumble) p.triggerStumble(0.45, 0.35);
          else if (z.type === 'brute' && p.triggerStumble) p.triggerStumble(0.65, 0.65);
        }
      }

      animateLiveZombie(z, effSpd, false, dt);
      z.rig.root.position.copy(z.pos);
      z.rig.root.rotation.y = z.yaw;
    }
  }
}
