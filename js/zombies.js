import * as THREE from 'three';
import { clamp, angleLerp, resolveCollisions, raySphere } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { rollLoot } from './items.js';

const TYPES = {
  walker:   { name: 'سائر',          hp: 85,  speed: 2.8, chase: 4.5, dmg: 12, scale: 1.0,  skin: 0x5c6e52, shirt: 0x3b444b, pants: 0x2a2d34, eye: 0xddee55, xp: 1 },
  runner:   { name: 'عدّاء',         hp: 65,  speed: 4.2, chase: 6.9, dmg: 11, scale: 0.94, skin: 0x6f5a52, shirt: 0x5e2824, pants: 0x262426, eye: 0xff4422, xp: 2 },
  brute:    { name: 'عملاق مدرّع',   hp: 260, speed: 2.3, chase: 4.2, dmg: 26, scale: 1.4,  skin: 0x4b5c49, shirt: 0x2c3329, pants: 0x222620, eye: 0xffaa22, xp: 4 },
  spitter:  { name: 'بصّاق سام',     hp: 75,  speed: 2.6, chase: 4.0, dmg: 14, scale: 0.98, skin: 0x4b7c3a, shirt: 0x2a4726, pants: 0x202b20, eye: 0x55ff33, xp: 3, ranged: true },
  screamer: { name: 'القائد الصارخ', hp: 90,  speed: 3.1, chase: 5.2, dmg: 13, scale: 1.04, skin: 0x8e9688, shirt: 0x25252b, pants: 0x1e1e22, eye: 0xff22aa, xp: 3, leader: true },
};

const SQUAD_TEMPLATES = [
  { name: 'فرقة متجولة',   members: ['walker', 'walker', 'walker', 'runner'] },
  { name: 'فرقة الصيادين', members: ['screamer', 'runner', 'runner', 'walker'] },
  { name: 'فرقة سامة',     members: ['spitter', 'walker', 'walker', 'runner'] },
  { name: 'فرقة مدرّعة',   members: ['brute', 'screamer', 'walker', 'runner', 'spitter'] },
];

// Shared geometries for fast instancing-like memory usage
let GEO = null;
function ensureGeos() {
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
}

function buildZombieRig(type) {
  ensureGeos();
  const t = TYPES[type];
  const skinMat = new THREE.MeshStandardMaterial({ color: t.skin, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: t.shirt, roughness: 0.9 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: t.pants, roughness: 0.9 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: t.eye });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(GEO.torso, shirtMat);
  torso.position.y = 1.02;
  torso.castShadow = true;
  body.add(torso);

  if (type === 'brute') {
    const vest = new THREE.Mesh(GEO.armor, new THREE.MeshStandardMaterial({ color: 0x3a3f3a, roughness: 0.55, metalness: 0.35 }));
    vest.position.y = 1.06;
    vest.castShadow = true;
    body.add(vest);
  }
  if (type === 'spitter') {
    const boilMat = new THREE.MeshBasicMaterial({ color: 0x66ff33 });
    for (const [bx, by, bz] of [[0.18, 1.15, 0.14], [-0.15, 0.96, 0.14], [0, 1.2, -0.14]]) {
      const b = new THREE.Mesh(GEO.boil, boilMat);
      b.position.set(bx, by, bz);
      body.add(b);
    }
  }

  const head = new THREE.Mesh(GEO.head, skinMat);
  head.position.set(0, 1.54, 0.04);
  head.castShadow = true;
  body.add(head);

  const eyeL = new THREE.Mesh(GEO.eye, eyeMat); eyeL.position.set(-0.09, 0.03, 0.17);
  const eyeR = new THREE.Mesh(GEO.eye, eyeMat); eyeR.position.set(0.09, 0.03, 0.17);
  head.add(eyeL, eyeR);

  const mkLimb = (geo, mat, x, y, offY) => {
    const piv = new THREE.Group();
    piv.position.set(x, y, 0);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = offY;
    m.castShadow = true;
    piv.add(m);
    body.add(piv);
    return piv;
  };
  const armL = mkLimb(GEO.limb, skinMat, -0.34, 1.28, -0.26);
  const armR = mkLimb(GEO.limb, skinMat, 0.34, 1.28, -0.26);
  const legL = mkLimb(GEO.leg, pantsMat, -0.14, 0.68, -0.34);
  const legR = mkLimb(GEO.leg, pantsMat, 0.14, 0.68, -0.34);

  root.scale.setScalar(t.scale);
  return { root, body, head, armL, armR, legL, legR, skinMat };
}

export class Zombies {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.terrain = G.terrain;
    this.grid = G.grid;
    this.list = [];
    this.maxCount = G.quality.maxZombies;
    this.spawnTimer = 2.0;
    this.nextSquadId = 1;
    this.kills = 0;
    this.headshots = 0;
  }

  spawnSquad(cx, cz, templateIdx) {
    const tpl = SQUAD_TEMPLATES[templateIdx !== undefined ? templateIdx : Math.floor(Math.random() * SQUAD_TEMPLATES.length)];
    const squadId = this.nextSquadId++;
    let spawned = 0;
    for (let i = 0; i < tpl.members.length; i++) {
      if (this.list.length >= this.maxCount) break;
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

  spawnOne(type, x, z, squadId = 0, squadName = '') {
    const t = TYPES[type] || TYPES.walker;
    const rig = buildZombieRig(type);
    const y = this.terrain.getHeight(x, z);
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    const zmb = {
      kind: 'zombie',
      type,
      spec: t,
      squadId,
      squadName,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: t.hp,
      maxHp: t.hp,
      alive: true,
      deathT: 0,
      alert: false,
      alertPos: new THREE.Vector3(),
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
    return zmb;
  }

  // Alert nearby zombies to gunfire, screams, or engines
  alertNoise(x, z, radius) {
    for (const zmb of this.list) {
      if (!zmb.alive) continue;
      const d = Math.hypot(zmb.pos.x - x, zmb.pos.z - z);
      if (d <= radius) {
        zmb.alert = true;
        zmb.alertPos.set(x, 0, z);
      }
    }
  }

  alertSquad(squadId, x, z) {
    if (!squadId) return;
    for (const zmb of this.list) {
      if (zmb.alive && zmb.squadId === squadId) {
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
      // head sphere
      c.set(z.pos.x, z.pos.y + 1.54 * sc, z.pos.z);
      const th = raySphere(origin, dir, c, 0.28 * sc);
      if (th < bestD) { bestD = th; best = { zombie: z, dist: th, head: true }; }
      // torso sphere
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

  damage(z, dmg, head = false, kx = 0, kz = 0, hitPoint = null) {
    if (!z.alive) return;
    const mult = head ? 2.2 : 1.0;
    z.hp -= dmg * mult;
    z.flashT = 0.14;
    z.alert = true;
    z.alertPos.copy(this.G.player.pos);
    this.alertSquad(z.squadId, this.G.player.pos.x, this.G.player.pos.z);
    z.vel.x += kx; z.vel.z += kz;
    const p = hitPoint || new THREE.Vector3(z.pos.x, z.pos.y + (head ? 1.5 : 1.0) * z.spec.scale, z.pos.z);
    this.G.particles.blood(p.x, p.y, p.z, head);

    if (z.hp <= 0) {
      z.alive = false;
      z.deathT = 0;
      this.kills++;
      if (head) this.headshots++;
      this.G.ui.onKill(z.spec.name, head);
      // drop loot bag occasionally (guaranteed for brutes/screamers)
      if (z.type === 'brute' || z.type === 'screamer' || Math.random() < 0.35) {
        const loot = rollLoot('zombie', z.type === 'brute' ? 3 : 2);
        this.G.props.dropBag(z.pos.x, z.pos.z, loot);
      }
    }
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    const night = G.sky.isNight;
    const blood = G.sky.bloodMoon;

    // periodic squad spawning around player (outside sight bubble 38..95m)
    this.spawnTimer -= dt;
    const targetCount = Math.min(this.maxCount, blood ? this.maxCount : night ? Math.floor(this.maxCount * 0.85) : Math.floor(this.maxCount * 0.65));
    if (this.spawnTimer <= 0 && this.list.length < targetCount) {
      this.spawnTimer = blood ? 3.5 : night ? 6.5 : 9.5;
      const ang = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * 48;
      const sx = clamp(p.pos.x + Math.cos(ang) * dist, -LIMIT + 10, LIMIT - 10);
      const sz = clamp(p.pos.z + Math.sin(ang) * dist, -LIMIT + 10, LIMIT - 10);
      if (this.terrain.getHeight(sx, sz) > WATER + 0.6) {
        const day = G.sky.day;
        const maxTpl = day >= 3 || blood ? 4 : day >= 2 ? 3 : 2;
        const tplIdx = Math.floor(Math.random() * maxTpl);
        this.spawnSquad(sx, sz, tplIdx);
      }
    }

    const detectRange = blood ? 110 : night ? 42 : 28;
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
          this.list.splice(i, 1);
        }
        continue;
      }

      const dx = p.pos.x - z.pos.x, dz = p.pos.z - z.pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist > despawnDist) {
        this.scene.remove(z.rig.root);
        this.list.splice(i, 1);
        continue;
      }

      // hit flash
      if (z.flashT > 0) {
        z.flashT -= dt;
        z.rig.skinMat.emissive.setHex(z.flashT > 0 ? 0x661111 : 0x000000);
      }

      // detection
      if (dist < detectRange || blood) {
        const wasAlert = z.alert;
        z.alert = true;
        z.alertPos.copy(p.pos);
        if (!wasAlert) {
          this.alertSquad(z.squadId, p.pos.x, p.pos.z);
          if (z.spec.leader && z.screamCd <= 0) {
            z.screamCd = 18;
            this.alertNoise(z.pos.x, z.pos.z, 70);
            G.audio.scream(clamp(1 - dist / 60, 0.1, 0.9));
            G.ui.toast('⚠️ قائد الزومبي صرخ واستدعى الفرقة!');
          }
        }
      }
      if (z.screamCd > 0) z.screamCd -= dt;
      if (z.atkCd > 0) z.atkCd -= dt;
      if (z.spitCd > 0) z.spitCd -= dt;

      // groan ambience
      z.groanCd -= dt;
      if (z.groanCd <= 0 && dist < 35) {
        z.groanCd = 5 + Math.random() * 10;
        G.audio.groan(clamp((1 - dist / 35) * 0.45, 0, 0.45), z.type === 'brute' ? 0.65 : z.type === 'runner' ? 1.25 : 1);
      }

      // target movement
      let moveSpd = 0;
      let targetYaw = z.yaw;
      if (z.alert) {
        const tx = (dist < detectRange + 15 || blood) ? p.pos.x : z.alertPos.x;
        const tz = (dist < detectRange + 15 || blood) ? p.pos.z : z.alertPos.z;
        const tdx = tx - z.pos.x, tdz = tz - z.pos.z;
        const td = Math.hypot(tdx, tdz);
        targetYaw = Math.atan2(tdx, tdz);

        const nightBoost = blood ? 1.25 : night ? 1.12 : 1.0;
        if (z.spec.ranged && dist < 17 && dist > 6) {
          // spitter pauses to spit acid
          moveSpd = z.spec.speed * 0.35;
          if (z.spitCd <= 0 && p.hp > 0) {
            z.spitCd = 3.2 + Math.random() * 1.4;
            const origin = new THREE.Vector3(z.pos.x, z.pos.y + 1.45, z.pos.z);
            const aim = new THREE.Vector3(p.pos.x, p.pos.y + 1.15, p.pos.z).sub(origin);
            const flight = aim.length() / 22;
            aim.y += 0.5 * 7.5 * flight * flight;
            aim.normalize();
            G.particles.spitAcid(origin, aim, z.spec.dmg);
            G.audio.spit();
          }
        } else if (td > 1.35) {
          moveSpd = z.spec.chase * nightBoost;
        } else if (dist > 6) {
          z.alert = false;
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

      z.yaw = angleLerp(z.yaw, targetYaw, Math.min(1, dt * 6));
      const inWater = z.pos.y < WATER + 0.1;
      const effSpd = moveSpd * (inWater ? 0.45 : 1);

      // knockback decay + movement
      z.vel.x *= Math.max(0, 1 - dt * 6);
      z.vel.z *= Math.max(0, 1 - dt * 6);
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
      const hitCol = resolveCollisions(this.grid, z.pos, 0.42 * z.spec.scale);
      if (hitCol && hitCol.ref && hitCol.ref.kind === 'structure' && hitCol.ref.type === 'wall' && z.atkCd <= 0) {
        z.atkCd = 1.1;
        G.structures.damage(hitCol.ref, z.spec.dmg);
        G.audio.hit();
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
      z.pos.y = this.terrain.getHeight(z.pos.x, z.pos.z);

      // melee attack player (or player's vehicle!)
      const reach = (p.vehicle ? 2.6 : 1.75) * (z.type === 'brute' ? 1.25 : 1);
      if (dist < reach && z.atkCd <= 0 && p.hp > 0) {
        z.atkCd = z.type === 'runner' ? 0.8 : 1.15;
        if (p.vehicle) {
          p.vehicle.hp = Math.max(0, p.vehicle.hp - z.spec.dmg * 0.7);
          G.audio.carHit();
          if (p.vehicle.hp <= 0) p.damage(z.spec.dmg * 0.5, z.spec.name);
        } else {
          p.damage(z.spec.dmg, z.spec.name);
        }
      }

      // limb animation
      z.animT += dt * (effSpd * 1.9 + 1.5);
      const sw = Math.sin(z.animT);
      z.rig.legL.rotation.x = sw * 0.65;
      z.rig.legR.rotation.x = -sw * 0.65;
      const atkSwing = z.atkCd > 0.7 ? Math.sin((z.atkCd - 0.7) * 10) * 0.7 : 0;
      z.rig.armL.rotation.x = -1.35 + sw * 0.2 - atkSwing;
      z.rig.armR.rotation.x = -1.35 - sw * 0.2 - atkSwing;
      z.rig.body.rotation.z = Math.sin(z.animT * 0.5) * 0.06;
      z.rig.root.position.copy(z.pos);
      z.rig.root.rotation.y = z.yaw;
    }
  }
}
