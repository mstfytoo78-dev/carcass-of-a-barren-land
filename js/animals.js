// Animals V1.7.8 — cows & sheep: fixed herds per world seed, hunting, shearing, night sleep, co-op sync.
import * as THREE from 'three';
import { WATER, LIMIT } from './terrain.js';
import { clamp, lerp, mulberry32 } from './utils.js';

const HERD_COUNT = 16;
const ACTIVE_DIST = 150;
const RESPAWN_S = 240;
const WOOL_REGROW_S = 150;
const WANDER_R = 14;

const KINDS = {
  cow: { hp: 30, speed: 0.9, flee: 3.4, r: 0.78, bodyY: 0.95, drops: { raw_meat: 3, leather: 2 } },
  sheep: { hp: 20, speed: 0.8, flee: 3.0, r: 0.58, bodyY: 0.72, drops: { raw_meat: 2, wool: 1 } },
};

const M = {};
function mat(c, r = 0.9) {
  const k = c + '_' + r;
  return M[k] || (M[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r }));
}
function bx(w, h, d, c, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
  m.position.set(x, y, z);
  m.castShadow = false;
  parent.add(m);
  return m;
}

function buildCow() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  bx(0.9, 0.85, 1.5, 0x6f4a2b, 0, 1.0, 0, body);
  bx(0.92, 0.5, 0.6, 0xf1ede2, 0, 1.05, -0.35, body);
  bx(0.6, 0.55, 0.55, 0x7a5232, 0, 1.25, 0.95, body);
  bx(0.34, 0.24, 0.2, 0xe2c9b8, 0, 1.12, 1.3, body);
  bx(0.08, 0.2, 0.08, 0xefe7d2, -0.26, 1.58, 0.92, body);
  bx(0.08, 0.2, 0.08, 0xefe7d2, 0.26, 1.58, 0.92, body);
  // Reusable blood splatter blotches revealed on injury/vehicle smash
  const bloodStains = [
    bx(0.95, 0.34, 0.42, 0x7a0808, 0, 1.02, 0.15, body),
    bx(0.95, 0.28, 0.48, 0x5c0505, 0, 0.94, -0.35, body),
  ];
  bloodStains.forEach(s => { s.visible = false; });
  const legs = [];
  for (const [lx, lz] of [[-0.3, 0.55], [0.3, 0.55], [-0.3, -0.55], [0.3, -0.55]]) {
    const pv = new THREE.Group();
    pv.position.set(lx, 0.65, lz);
    bx(0.2, 0.65, 0.2, 0x4f3420, 0, -0.32, 0, pv);
    g.add(pv);
    legs.push(pv);
  }
  return { root: g, body, legs, wool: null, bloodStains };
}

function buildSheep() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  bx(0.7, 0.6, 1.0, 0xd8d0c0, 0, 0.72, 0, body);
  const wool = new THREE.Group();
  bx(0.88, 0.78, 1.18, 0xf4f1e8, 0, 0.78, 0, wool);
  bx(0.7, 0.28, 0.5, 0xf4f1e8, 0, 1.2, -0.05, wool);
  body.add(wool);
  bx(0.34, 0.36, 0.4, 0x3a3532, 0, 0.98, 0.7, body);
  bx(0.1, 0.1, 0.16, 0x3a3532, -0.2, 1.06, 0.62, body);
  bx(0.1, 0.1, 0.16, 0x3a3532, 0.2, 1.06, 0.62, body);
  const bloodStains = [
    bx(0.92, 0.30, 0.36, 0x7a0808, 0, 0.80, 0.10, body),
    bx(0.92, 0.24, 0.38, 0x5c0505, 0, 0.74, -0.28, body),
  ];
  bloodStains.forEach(s => { s.visible = false; });
  const legs = [];
  for (const [lx, lz] of [[-0.22, 0.34], [0.22, 0.34], [-0.22, -0.34], [0.22, -0.34]]) {
    const pv = new THREE.Group();
    pv.position.set(lx, 0.46, lz);
    bx(0.14, 0.46, 0.14, 0x3a3532, 0, -0.23, 0, pv);
    g.add(pv);
    legs.push(pv);
  }
  return { root: g, body, legs, wool, bloodStains };
}

export class Animals {
  constructor(G) {
    this.G = G;
    this.list = [];
    this._netAcc = 0;
  }

  build(seed) {
    const G = this.G;
    const T = G.terrain;
    const rng = mulberry32((seed | 0) ^ 0x51ed27);
    let id = 0;
    let made = 0;
    for (let attempt = 0; attempt < 400 && made < HERD_COUNT; attempt++) {
      const hx = (rng() * 2 - 1) * (LIMIT - 40);
      const hz = (rng() * 2 - 1) * (LIMIT - 40);
      const h = T.getHeight(hx, hz);
      if (h < WATER + 1.6) continue;
      if (Math.hypot(hx, hz) < 30) continue;
      const s1 = Math.abs(T.getHeight(hx + 3, hz) - h) + Math.abs(T.getHeight(hx, hz + 3) - h);
      if (s1 > 2.2) continue;
      let blocked = false;
      for (const s of T.sites || []) {
        if (Math.hypot(hx - s.x, hz - s.z) < s.r + 12) { blocked = true; break; }
      }
      if (blocked) continue;
      const kind = rng() < 0.5 ? 'cow' : 'sheep';
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const ax = hx + (rng() - 0.5) * 7, az = hz + (rng() - 0.5) * 7;
        if (T.getHeight(ax, az) < WATER + 1.0) continue;
        this._spawn(id++, kind, ax, az, rng() * Math.PI * 2);
      }
      made++;
    }
  }

  _spawn(id, kind, x, z, yaw) {
    const K = KINDS[kind];
    const rig = kind === 'cow' ? buildCow() : buildSheep();
    const y = this.G.terrain.getHeight(x, z);
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = yaw;
    this.G.scene.add(rig.root);
    const a = {
      id, kind, homeX: x, homeZ: z,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw, tx: x, tz: z, tyaw: yaw,
      hp: K.hp, maxHp: K.hp, alive: true, deadT: 0,
      state: 'idle', t: 1 + Math.random() * 4, wx: x, wz: z, fleeT: 0, fx: 0, fz: 0,
      shorn: 0, flashT: 0, anim: Math.random() * 10, sleepK: 0,
      carHitCd: 0, ragSpinX: 0, ragSpinZ: 0, ragBounced: false, ragActive: false, bloodHits: 0,
      rig,
    };
    rig.root.visible = false;
    this.list.push(a);
    return a;
  }

  _isGuest() {
    const mp = this.G.mp;
    return !!(mp && mp.roomCode && !mp.isHost);
  }

  raycast(origin, dir, maxDist) {
    let best = null, bestD = maxDist;
    const c = new THREE.Vector3();
    for (const a of this.list) {
      if (!a.alive || !a.rig.root.visible) continue;
      const K = KINDS[a.kind];
      const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
      c.set(a.pos.x, a.pos.y + K.bodyY, a.pos.z);
      const tb = this._raySphere(origin, dir, c, K.r);
      if (tb < bestD) { bestD = tb; best = { animal: a, dist: tb, head: false }; }
      c.set(a.pos.x + fx * K.r * 1.15, a.pos.y + K.bodyY + 0.35, a.pos.z + fz * K.r * 1.15);
      const th = this._raySphere(origin, dir, c, 0.3);
      if (th < bestD) { bestD = th; best = { animal: a, dist: th, head: true }; }
    }
    if (best) best.point = origin.clone().addScaledVector(dir, best.dist);
    return best;
  }

  _raySphere(o, d, c, r) {
    const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
    const b = ox * d.x + oy * d.y + oz * d.z;
    const cc = ox * ox + oy * oy + oz * oz - r * r;
    const disc = b * b - cc;
    if (disc < 0) return Infinity;
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : Infinity;
  }

  hitSegment(a, b, dmg) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) return null;
    dir.divideScalar(len);
    const hit = this.raycast(a, dir, len);
    if (!hit) return null;
    this.damage(hit.animal, dmg, hit.head, dir.x, dir.z, hit.point);
    return hit;
  }

  _markBlood(a, count = 1) {
    a.bloodHits = (a.bloodHits || 0) + count;
    if (a.rig && a.rig.bloodStains) {
      if (a.bloodHits >= 1 && a.rig.bloodStains[0]) a.rig.bloodStains[0].visible = true;
      if (a.bloodHits >= 2 && a.rig.bloodStains[1]) a.rig.bloodStains[1].visible = true;
    }
  }

  // Real physical vehicle collision against cows & sheep (ramming launch + blood explosion + death!)
  vehicleImpact(a, v, hSpd, fx, fz, fromNet = false) {
    if (!a || !a.alive) return false;
    const G = this.G;
    const d = Math.hypot(a.pos.x - (v ? v.pos.x : a.pos.x), a.pos.z - (v ? v.pos.z : a.pos.z)) || 1;
    const sideX = v ? (a.pos.x - v.pos.x) / d : fx;
    const sideZ = v ? (a.pos.z - v.pos.z) / d : fz;
    const launchX = (fx * 0.85 + sideX * 0.45) * Math.max(6.5, hSpd * 1.05);
    const launchZ = (fz * 0.85 + sideZ * 0.45) * Math.max(6.5, hSpd * 1.05);
    const launchY = clamp(3.4 + hSpd * 0.34, 3.8, 10.5);

    a.vel.set(launchX, launchY, launchZ);
    a.ragSpinX = (Math.random() < 0.5 ? 1 : -1) * (4.5 + hSpd * 0.28);
    a.ragSpinZ = (Math.random() < 0.5 ? 1 : -1) * (5.2 + hSpd * 0.32);
    a.ragBounced = false;
    a.ragActive = true;
    a.carHitCd = 0.45;
    this._markBlood(a, 2);

    const ptY = a.pos.y + (a.kind === 'cow' ? 0.95 : 0.72);
    if (G.particles) {
      if (G.particles.bloodSpray) {
        G.particles.bloodSpray(a.pos.x, ptY, a.pos.z, launchX, 1.8, launchZ, 22, 6.8, true);
      } else {
        G.particles.burst(a.pos.x, ptY, a.pos.z, 0xa01010, 18, 5.2, 12, 1.1, 0.65);
      }
      if (G.particles.bloodPool) G.particles.bloodPool(a.pos.x, a.pos.y, a.pos.z, a.kind === 'cow' ? 1.15 : 0.85, true);
    }
    if (G.audio) {
      if (G.audio.carHit) G.audio.carHit();
      if (G.audio.boneCrunch) G.audio.boneCrunch(0.88, a.pos.x, a.pos.y + 0.8, a.pos.z, 1.1);
      if (G.audio.cowHit) G.audio.cowHit(0.85, a.pos.x, a.pos.y + 0.8, a.pos.z);
    }

    const dmg = hSpd >= 6.8 ? (a.maxHp + 25) : Math.max(14, hSpd * 4.8);
    if (!fromNet && G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('a_impact', {
        aid: a.id, dmg: Math.round(dmg),
        vx: Math.round(launchX * 10) / 10, vy: Math.round(launchY * 10) / 10, vz: Math.round(launchZ * 10) / 10,
      });
    }

    if (this._isGuest() && !fromNet) {
      if (G.mp && G.mp.sendAnimalHit) G.mp.sendAnimalHit(a.id, dmg, true);
      if (a.hp - dmg <= 0) {
        a.hp = 0;
        this._die(a, false);
      }
      return true;
    }

    a.hp -= dmg;
    a.flashT = 0.18;
    a.fx = fx; a.fz = fz;
    a.state = 'flee';
    a.fleeT = 5.0;
    if (a.hp <= 0) {
      this._die(a, !fromNet);
    }
    return true;
  }

  applyRemoteImpact(aid, dmg, vx, vy, vz) {
    const a = this.list[Number(aid)];
    if (!a || !a.alive) return;
    a.vel.set(Number(vx) || 0, Number(vy) || 4.5, Number(vz) || 0);
    a.ragSpinX = 5.5;
    a.ragSpinZ = 6.2;
    a.ragBounced = false;
    a.ragActive = true;
    this._markBlood(a, 2);
    const G = this.G;
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(a.pos.x, a.pos.y + 0.9, a.pos.z, a.vel.x, 1.6, a.vel.z, 18, 6.2, true);
      if (G.particles.bloodPool) G.particles.bloodPool(a.pos.x, a.pos.y, a.pos.z, 1.05, true);
    }
    if (G.audio && G.audio.cowHit) G.audio.cowHit(0.75, a.pos.x, a.pos.y + 0.8, a.pos.z);
    if (!this._isGuest()) {
      a.hp -= Number(dmg) || 35;
      if (a.hp <= 0) this._die(a, true);
    }
  }

  damage(a, dmg, head = false, kx = 0, kz = 0, point = null, fromNet = false) {
    if (!a || !a.alive) return;
    const G = this.G;
    const pt = point || new THREE.Vector3(a.pos.x, a.pos.y + 0.9, a.pos.z);
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(pt.x, pt.y, pt.z, kx || 0, 0.45, kz || 0, head ? 15 : 10, 4.6, true);
      else G.particles.burst(pt.x, pt.y, pt.z, 0xa01818, head ? 12 : 7, 3.4, 12, 0.9, 0.5);
    }
    this._markBlood(a, 1);
    a.vel.x += (kx || 0) * 1.15;
    a.vel.z += (kz || 0) * 1.15;
    a.flashT = 0.15;
    if (this._isGuest() && !fromNet) {
      if (G.mp && G.mp.sendAnimalHit) G.mp.sendAnimalHit(a.id, dmg, head);
      return;
    }
    a.hp -= dmg * (head ? 2 : 1);
    const p = G.player ? G.player.pos : a.pos;
    const dx = a.pos.x - p.x, dz = a.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
    a.fx = dx / d; a.fz = dz / d;
    a.state = 'flee';
    a.fleeT = 4.5;
    if (G.audio && G.audio.splat) G.audio.splat();
    if (a.hp <= 0) {
      if (!a.ragActive) {
        a.vel.y = Math.max(a.vel.y, 1.4);
        a.ragSpinZ = (Math.random() < 0.5 ? 1 : -1) * 3.8;
        a.ragActive = true;
      }
      this._die(a, true);
    }
  }

  _die(a, announce) {
    if (!a.alive) return;
    a.alive = false;
    a.deadT = 0;
    a.kills = (a.kills || 0) + 1;
    a.state = 'dead';
    this._markBlood(a, 2);
    const G = this.G;
    const K = KINDS[a.kind];
    if (G.particles && G.particles.bloodPool) {
      G.particles.bloodPool(a.pos.x, a.pos.y, a.pos.z, a.kind === 'cow' ? 1.1 : 0.82, true);
    }
    if (G.ach && G.ach.inc) G.ach.inc('animalsHunted', 1);
    if (G.props) {
      let i = 0;
      for (const [itemId, base] of Object.entries(K.drops)) {
        let n = base;
        if (itemId === 'wool') n = a.shorn > 0 ? 0 : 2;
        if (n <= 0) continue;
        const ang = (i++ / 3) * Math.PI * 2;
        try {
          G.props.spawnDrop(itemId, n, a.pos.x + Math.cos(ang) * 0.7, a.pos.y + 0.6, a.pos.z + Math.sin(ang) * 0.7, { id: `an${a.id}_${itemId}_${a.kills}` });
        } catch (e) { /* drop model failure must never break hunting */ }
      }
    }
    if (announce && G.mp && G.mp.broadcastAnimalDeath) G.mp.broadcastAnimalDeath(a.id);
  }

  shear(a, fromNet = false) {
    if (!a || !a.alive || a.kind !== 'sheep' || a.shorn > 0) return false;
    a.shorn = WOOL_REGROW_S;
    if (!fromNet) {
      const G = this.G;
      const n = 2 + Math.floor(Math.random() * 2);
      G.inv.add('wool', n);
      if (G.ui) { G.ui.toast(`🧶 جززت الصوف ×${n}`); if (G.ui.updateHotbar) G.ui.updateHotbar(); }
      if (G.audio && G.audio.pickup) G.audio.pickup();
      if (G.mp && G.mp.sendAnimalShear) G.mp.sendAnimalShear(a.id);
    }
    return true;
  }

  findShearable(px, pz, fx, fz) {
    let best = null, bestS = Infinity;
    for (const a of this.list) {
      if (!a.alive || a.kind !== 'sheep' || a.shorn > 0 || !a.rig.root.visible) continue;
      const dx = a.pos.x - px, dz = a.pos.z - pz;
      const d = Math.hypot(dx, dz);
      if (d > 2.7) continue;
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot < 0.1 && d > 1.3) continue;
      const s = d - dot * 0.6;
      if (s < bestS) { bestS = s; best = a; }
    }
    return best;
  }

  _canWalk(x, z) {
    const G = this.G;
    const gy = G.terrain.getHeight(x, z);
    if (gy < WATER + 0.7) return false;
    if (Math.abs(x) > LIMIT - 8 || Math.abs(z) > LIMIT - 8) return false;
    if (G.grid) {
      const cols = G.grid.query(x, z, 1.1);
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c.solid || c.disabled) continue;
        if (c.minY !== undefined && c.minY > gy + 1.55) continue;
        if (c.top !== undefined && c.top < gy - 0.35) continue;
        return false;
      }
    }
    return true;
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    if (!p) return;
    const guest = this._isGuest();
    const night = !!(G.sky && G.sky.isNight);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      if (a.carHitCd > 0) a.carHitCd = Math.max(0, a.carHitCd - dt);
      const dx = p.pos.x - a.pos.x, dz = p.pos.z - a.pos.z;
      const dist2 = dx * dx + dz * dz;
      const near = dist2 < ACTIVE_DIST * ACTIVE_DIST;
      if (!a.alive) {
        a.deadT += dt;
        // Real 3D ballistic ragdoll flight & bounce after car ram / lethal shot!
        if (a.ragActive) {
          const sdt = Math.min(dt, 0.05);
          a.vel.y -= 18.0 * sdt;
          a.pos.x = clamp(a.pos.x + a.vel.x * sdt, -LIMIT + 4, LIMIT - 4);
          a.pos.z = clamp(a.pos.z + a.vel.z * sdt, -LIMIT + 4, LIMIT - 4);
          a.pos.y += a.vel.y * sdt;
          a.rig.root.rotation.x += a.ragSpinX * sdt;
          a.rig.root.rotation.z += a.ragSpinZ * sdt;
          const gy = G.terrain.getHeight(a.pos.x, a.pos.z);
          if (a.pos.y <= gy + 0.32) {
            a.pos.y = gy + 0.32;
            if (!a.ragBounced && Math.abs(a.vel.y) > 2.6) {
              a.ragBounced = true;
              a.vel.y = Math.abs(a.vel.y) * 0.34;
              a.vel.x *= 0.48;
              a.vel.z *= 0.48;
              a.ragSpinX *= 0.45;
              a.ragSpinZ *= 0.45;
              if (G.particles) {
                G.particles.burst(a.pos.x, gy + 0.25, a.pos.z, 0x990e0e, 10, 3.5, 13, 0.9, 0.5);
                if (G.particles.bloodPool) G.particles.bloodPool(a.pos.x, gy, a.pos.z, a.kind === 'cow' ? 1.2 : 0.85, true);
              }
            } else {
              a.vel.x *= Math.max(0, 1 - sdt * 7.5);
              a.vel.z *= Math.max(0, 1 - sdt * 7.5);
              a.vel.y = 0;
              a.rig.root.rotation.x = lerp(a.rig.root.rotation.x, 0, Math.min(1, sdt * 8));
              a.rig.root.rotation.z = lerp(a.rig.root.rotation.z, Math.PI / 2, Math.min(1, sdt * 8));
              if (Math.hypot(a.vel.x, a.vel.z) < 0.25) a.ragActive = false;
            }
          }
          a.rig.root.position.copy(a.pos);
        } else {
          const f = Math.min(1, a.deadT / 0.5);
          const gy = G.terrain.getHeight(a.pos.x, a.pos.z);
          a.rig.root.rotation.x = lerp(a.rig.root.rotation.x, 0, Math.min(1, dt * 8));
          a.rig.root.rotation.z = lerp(a.rig.root.rotation.z, f * (Math.PI / 2), Math.min(1, dt * 8));
          a.rig.root.position.set(a.pos.x, gy + f * 0.35, a.pos.z);
        }
        if (!guest && a.deadT > RESPAWN_S && dist2 > 70 * 70) this._respawn(a);
        a.rig.root.visible = near;
        continue;
      }
      if (!near) { a.rig.root.visible = false; continue; }
      a.rig.root.visible = true;
      if (a.shorn > 0) {
        a.shorn -= dt;
        if (a.rig.wool) a.rig.wool.visible = a.shorn <= 0;
      } else if (a.rig.wool && !a.rig.wool.visible) a.rig.wool.visible = true;
      if (a.shorn > 0 && a.rig.wool) a.rig.wool.visible = false;

      if (guest) {
        a.pos.x = lerp(a.pos.x, a.tx, Math.min(1, dt * 6));
        a.pos.z = lerp(a.pos.z, a.tz, Math.min(1, dt * 6));
        let dy = a.tyaw - a.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        a.yaw += dy * Math.min(1, dt * 8);
      } else this._think(a, dt, night);

      // Apply live knockback & airborne physics even on non-lethal impacts!
      const gy = G.terrain.getHeight(a.pos.x, a.pos.z);
      if (a.ragActive || Math.hypot(a.vel.x, a.vel.z) > 0.15 || a.pos.y > gy + 0.05) {
        const sdt = Math.min(dt, 0.05);
        a.vel.y -= 18.0 * sdt;
        a.pos.x = clamp(a.pos.x + a.vel.x * sdt, -LIMIT + 4, LIMIT - 4);
        a.pos.z = clamp(a.pos.z + a.vel.z * sdt, -LIMIT + 4, LIMIT - 4);
        a.pos.y += a.vel.y * sdt;
        const ngy = G.terrain.getHeight(a.pos.x, a.pos.z);
        if (a.pos.y <= ngy) {
          a.pos.y = ngy;
          a.vel.y = 0;
          a.vel.x *= Math.max(0, 1 - sdt * 7.5);
          a.vel.z *= Math.max(0, 1 - sdt * 7.5);
          if (Math.hypot(a.vel.x, a.vel.z) < 0.25) { a.vel.set(0, 0, 0); a.ragActive = false; }
        }
      } else {
        a.pos.y = gy;
      }

      const moving = a.state === 'wander' || a.state === 'flee';
      a.anim += dt * (a.state === 'flee' ? 11 : 5.5);
      const sw = moving ? Math.sin(a.anim) * 0.55 : 0;
      a.rig.legs.forEach((leg, k) => { leg.rotation.x = (k % 2 === 0 ? sw : -sw); });
      const target = a.state === 'sleep' ? 1 : 0;
      a.sleepK = lerp(a.sleepK, target, Math.min(1, dt * 2.5));
      a.rig.root.position.set(a.pos.x, a.pos.y - a.sleepK * 0.28, a.pos.z);
      const tiltZ = a.ragActive ? clamp(a.vel.x * 0.06, -0.45, 0.45) : 0;
      a.rig.root.rotation.set(0, a.yaw, tiltZ);
      a.rig.legs.forEach(l => { l.visible = a.sleepK < 0.6; });
      if (a.flashT > 0) a.flashT -= dt;
    }
  }

  _think(a, dt, night) {
    const G = this.G;
    const K = KINDS[a.kind];
    a.t -= dt;
    if (a.state === 'flee') {
      a.fleeT -= dt;
      this._step(a, a.fx, a.fz, K.flee, dt);
      if (a.fleeT <= 0) { a.state = 'idle'; a.t = 2; }
      return;
    }
    if (night && a.state !== 'wander') {
      if (a.state !== 'sleep') { a.state = 'sleep'; a.t = 6 + Math.random() * 6; }
      const p = G.player.pos;
      const pv = G.player.vel;
      if (pv && Math.hypot(p.x - a.pos.x, p.z - a.pos.z) < 3 && Math.hypot(pv.x, pv.z) > 4) { a.state = 'idle'; a.t = 2; }
      return;
    }
    if (a.state === 'sleep' && !night) { a.state = 'idle'; a.t = 1 + Math.random() * 3; }
    if (a.state === 'wander') {
      const dx = a.wx - a.pos.x, dz = a.wz - a.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.6 || a.t <= 0) { a.state = 'idle'; a.t = 3 + Math.random() * 6; return; }
      if (!this._step(a, dx / d, dz / d, K.speed, dt)) { a.state = 'idle'; a.t = 1.5; }
      return;
    }
    if (a.t <= 0) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * WANDER_R;
      a.wx = a.homeX + Math.cos(ang) * r;
      a.wz = a.homeZ + Math.sin(ang) * r;
      a.state = this._canWalk(a.wx, a.wz) ? 'wander' : 'idle';
      a.t = a.state === 'wander' ? 12 : 2;
    }
  }

  _step(a, dirX, dirZ, speed, dt) {
    const nx = a.pos.x + dirX * speed * dt, nz = a.pos.z + dirZ * speed * dt;
    if (!this._canWalk(nx, nz)) return false;
    a.pos.x = nx; a.pos.z = nz;
    const ty = Math.atan2(dirX, dirZ);
    let dy = ty - a.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    a.yaw += dy * Math.min(1, dt * 6);
    return true;
  }

  _respawn(a) {
    a.alive = true;
    a.hp = a.maxHp;
    a.pos.set(a.homeX, this.G.terrain.getHeight(a.homeX, a.homeZ), a.homeZ);
    a.vel.set(0, 0, 0);
    a.ragActive = false;
    a.ragBounced = false;
    a.bloodHits = 0;
    a.tx = a.homeX; a.tz = a.homeZ;
    a.state = 'idle'; a.t = 2;
    a.shorn = 0;
    a.rig.root.rotation.set(0, a.yaw, 0);
    if (a.rig.wool) a.rig.wool.visible = true;
    if (a.rig.bloodStains) a.rig.bloodStains.forEach(s => { s.visible = false; });
  }

  getNetSnapshot() {
    return this.list.map(a => [
      a.id,
      Math.round(a.pos.x * 10),
      Math.round(a.pos.z * 10),
      Math.round(a.yaw * 100),
      (a.alive ? 1 : 0) | (a.shorn > 0 ? 2 : 0) | (a.state === 'sleep' ? 4 : 0) | (a.state === 'flee' ? 8 : 0),
    ]);
  }

  applyNetSnapshot(rows) {
    for (const r of rows) {
      const a = this.list[r[0]];
      if (!a || a.id !== r[0]) continue;
      a.tx = r[1] / 10; a.tz = r[2] / 10; a.tyaw = r[3] / 100;
      const f = r[4];
      if (Math.hypot(a.pos.x - a.tx, a.pos.z - a.tz) > 8) { a.pos.x = a.tx; a.pos.z = a.tz; }
      const alive = !!(f & 1);
      if (!alive && a.alive) this._die(a, false);
      else if (alive && !a.alive) this._respawn(a);
      a.shorn = (f & 2) ? Math.max(a.shorn, 1) : 0;
      if (a.alive) a.state = (f & 4) ? 'sleep' : (f & 8) ? 'flee' : 'idle';
    }
  }

  applyRemoteHit(id, dmg, head) {
    const a = this.list[id];
    if (a) this.damage(a, Number(dmg) || 10, !!head, 0, 0, null, true);
  }

  applyRemoteDeath(id) {
    const a = this.list[id];
    if (a) this._die(a, false);
  }

  applyRemoteShear(id) {
    const a = this.list[id];
    if (a) this.shear(a, true);
  }
}
