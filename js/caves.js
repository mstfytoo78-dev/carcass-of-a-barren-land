// Dark Explorable Stone Caves + Green Long-Eared Cave Dwellers (NOT Zombies!)
// Dwellers carry Wooden Spears & Blazing Fire Torches to see inside pitch-dark caves,
// and speak an eerie, rapid, incomprehensible cave dialect!
import * as THREE from 'three';
import { clamp, angleLerp, mulberry32, part, mergeGeometries, resolveCollisions, raySphere, hasLineOfSight } from './utils.js';
import { WATER, LIMIT } from './terrain.js';

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

// Shared geometries & materials for Green Long-Eared Cave Dwellers
const CGEO = {
  torso: new THREE.BoxGeometry(0.40, 0.52, 0.22),
  loin:  new THREE.BoxGeometry(0.42, 0.20, 0.24),
  head:  new THREE.BoxGeometry(0.28, 0.26, 0.26),
  ear:   new THREE.ConeGeometry(0.065, 0.34, 5), // LONG POINTED EARS!
  eye:   new THREE.BoxGeometry(0.055, 0.036, 0.03),
  arm:   new THREE.BoxGeometry(0.13, 0.48, 0.13),
  leg:   new THREE.BoxGeometry(0.14, 0.52, 0.14),
  spearShaft: new THREE.CylinderGeometry(0.02, 0.024, 1.55, 6),
  spearTip:   new THREE.ConeGeometry(0.055, 0.24, 5),
  torchStick: new THREE.CylinderGeometry(0.024, 0.03, 0.52, 6),
  torchFlame: new THREE.ConeGeometry(0.09, 0.22, 6),
};

const CMAT = {
  skin:  new THREE.MeshStandardMaterial({ color: 0x3f8f38, roughness: 0.78 }), // distinct emerald-green skin
  ear:   new THREE.MeshStandardMaterial({ color: 0x4ca843, roughness: 0.78 }),
  cloth: new THREE.MeshStandardMaterial({ color: 0x4a3522, roughness: 0.92 }),
  eye:   new THREE.MeshBasicMaterial({ color: 0xffd026 }),
  wood:  new THREE.MeshStandardMaterial({ color: 0x6b472a, roughness: 0.9 }),
  flint: new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.45, metalness: 0.4 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xff8c1a }),
  flash: new THREE.MeshBasicMaterial({ color: 0xff5555 }),
};

function buildDwellerRig() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Hunched agile cave creature posture
  const torso = new THREE.Mesh(CGEO.torso, CMAT.skin);
  torso.position.y = 0.82;
  torso.rotation.x = 0.22;
  torso.castShadow = true;
  const loin = new THREE.Mesh(CGEO.loin, CMAT.cloth);
  loin.position.y = 0.58;
  body.add(torso, loin);

  // Head + TWO LONG POINTED EARS + glowing yellow eyes
  const head = new THREE.Group();
  head.position.set(0, 1.18, 0.08);
  const skull = new THREE.Mesh(CGEO.head, CMAT.skin);
  skull.castShadow = true;
  const eyeL = new THREE.Mesh(CGEO.eye, CMAT.eye); eyeL.position.set(-0.075, 0.02, 0.135);
  const eyeR = new THREE.Mesh(CGEO.eye, CMAT.eye); eyeR.position.set(0.075, 0.02, 0.135);
  // Long pointed goblin ears angled sideways & slightly upward!
  const earL = new THREE.Mesh(CGEO.ear, CMAT.ear);
  earL.position.set(-0.24, 0.05, -0.02);
  earL.rotation.z = 1.25;
  earL.rotation.y = -0.25;
  const earR = new THREE.Mesh(CGEO.ear, CMAT.ear);
  earR.position.set(0.24, 0.05, -0.02);
  earR.rotation.z = -1.25;
  earR.rotation.y = 0.25;
  head.add(skull, eyeL, eyeR, earL, earR);
  body.add(head);

  // Right Arm holding LONG SPEAR
  const armR = new THREE.Group();
  armR.position.set(0.28, 1.02, 0.05);
  const aRMesh = new THREE.Mesh(CGEO.arm, CMAT.skin);
  aRMesh.position.y = -0.22;
  const spear = new THREE.Group();
  spear.position.set(0, -0.44, 0.16);
  spear.rotation.x = Math.PI / 2 - 0.18;
  const shaft = new THREE.Mesh(CGEO.spearShaft, CMAT.wood);
  const tip = new THREE.Mesh(CGEO.spearTip, CMAT.flint);
  tip.position.y = 0.88;
  spear.add(shaft, tip);
  armR.add(aRMesh, spear);
  body.add(armR);

  // Left Arm holding BLAZING FIRE TORCH (real PointLight illuminating the dark cave!)
  const armL = new THREE.Group();
  armL.position.set(-0.28, 1.02, 0.05);
  const aLMesh = new THREE.Mesh(CGEO.arm, CMAT.skin);
  aLMesh.position.y = -0.22;
  const torch = new THREE.Group();
  torch.position.set(0, -0.42, 0.14);
  torch.rotation.x = 0.65;
  const stick = new THREE.Mesh(CGEO.torchStick, CMAT.wood);
  stick.position.y = 0.22;
  const flame = new THREE.Mesh(CGEO.torchFlame, CMAT.flame);
  flame.position.y = 0.56;
  const torchLight = new THREE.PointLight(0xff7d24, 7.5, 16, 1.6);
  torchLight.position.set(0, 0.68, 0);
  torch.add(stick, flame, torchLight);
  armL.add(aLMesh, torch);
  body.add(armL);

  // Agile legs
  const mkLeg = (x) => {
    const p = new THREE.Group();
    p.position.set(x, 0.52, 0);
    const m = new THREE.Mesh(CGEO.leg, CMAT.skin);
    m.position.y = -0.26;
    p.add(m);
    body.add(p);
    return p;
  };
  const legL = mkLeg(-0.11);
  const legR = mkLeg(0.11);

  return { root, body, head, skull, torso, armR, armL, legL, legR, flame, torchLight, spear };
}

// Build a massive solid dark rocky cave mesh (open front entrance at z=+len/2, deep chamber to z=-len/2)
function buildCaveMesh(rng) {
  const W = 7.4, H = 4.6, L = 24;
  const rockDark = 0x2c2e32, rockMid = 0x3b3e42, rockCap = 0x4b4a46, crystal = 0x3ad6ff;
  const P = [];
  // Deep foundation + flat walkable stone cavern floor
  P.push(box(W + 3.2, 4.0, L + 3.0, 0x252629, { y: -2.0, vary: 0.08 }));
  P.push(box(W + 0.6, 0.22, L + 0.6, 0x313338, { y: 0.11, vary: 0.14 }));
  // Thick rocky side walls + back wall + arched ceiling (completely blocks sunlight!)
  P.push(box(1.6, H + 0.6, L + 1.2, rockDark, { x: -W / 2 - 0.6, y: H / 2, vary: 0.18, jit: 0.22, seed: 11 }));
  P.push(box(1.6, H + 0.6, L + 1.2, rockDark, { x:  W / 2 + 0.6, y: H / 2, vary: 0.18, jit: 0.22, seed: 17 }));
  P.push(box(W + 2.6, H + 0.6, 1.8, rockDark, { z: -L / 2 - 0.7, y: H / 2, vary: 0.16, jit: 0.22, seed: 23 }));
  P.push(box(W + 3.0, 1.5, L + 2.0, rockCap, { y: H + 0.55, vary: 0.18, jit: 0.35, seed: 29 }));
  // Exterior rocky mound boulders over the cave so it looks like a natural rocky hillside cave!
  for (let i = 0; i < 10; i++) {
    const bz = -L / 2 + (i / 9) * L;
    P.push(part(new THREE.DodecahedronGeometry(2.6 + (i % 3) * 0.5, 1), rockMid, {
      x: (i % 2 === 0 ? -1 : 1) * (W / 2 + 1.1), y: 2.2, z: bz, sy: 0.9, jit: 0.35, seed: 40 + i, vary: 0.16,
    }));
  }
  // Dramatic jagged rock entrance arch frames (opening at z = +L/2)
  P.push(part(new THREE.DodecahedronGeometry(1.7, 1), rockMid, { x: -W / 2 + 0.4, y: 1.5, z: L / 2 + 0.4, jit: 0.25, seed: 71 }));
  P.push(part(new THREE.DodecahedronGeometry(1.7, 1), rockMid, { x:  W / 2 - 0.4, y: 1.5, z: L / 2 + 0.4, jit: 0.25, seed: 72 }));
  P.push(part(new THREE.DodecahedronGeometry(2.3, 1), rockCap, { x: 0, y: H + 0.2, z: L / 2 + 0.2, sx: 2.1, sy: 0.65, jit: 0.25, seed: 73 }));

  // Interior stalactites & glowing mineral crystal clusters
  for (let i = 0; i < 12; i++) {
    const sx = (rng() - 0.5) * (W - 2.2);
    const sz = -L / 2 + 2.2 + rng() * (L - 4.4);
    P.push(part(new THREE.ConeGeometry(0.24, 1.15, 5), 0x3b3d42, { x: sx, y: H - 0.55, z: sz, rx: Math.PI }));
  }
  for (const [cx, cz] of [[-W / 2 + 0.6, -4], [W / 2 - 0.6, -8], [-W / 2 + 0.6, -10.5]]) {
    P.push(part(new THREE.ConeGeometry(0.16, 0.72, 5), crystal, { x: cx, y: 0.55, z: cz, rz: cx < 0 ? -0.35 : 0.35 }));
    P.push(part(new THREE.ConeGeometry(0.12, 0.5, 5), 0x62e6ff, { x: cx + (cx < 0 ? 0.18 : -0.18), y: 0.42, z: cz + 0.15, rz: cx < 0 ? -0.55 : 0.55 }));
  }

  return {
    geo: mergeGeometries(P),
    W, H, L,
    walls: [
      { x: -W / 2 - 0.6, z: 0, hx: 0.85, hz: L / 2 + 0.6 },
      { x:  W / 2 + 0.6, z: 0, hx: 0.85, hz: L / 2 + 0.6 },
      { x: 0, z: -L / 2 - 0.7, hx: W / 2 + 1.3, hz: 0.95 },
    ],
  };
}

export class Caves {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.terrain = G.terrain;
    this.grid = G.grid;
    this.caves = [];
    this.dwellers = [];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.04 });
    this._t = 0;
  }

  build(seed) {
    const rng = mulberry32(seed + 7777);
    const t = this.terrain;
    const sp = this.G.spawnPoint;
    const targets = [
      // 1st cave discoverable relatively close to spawn (~95m away) so players can explore right away!
      { x: sp.x + 88, z: sp.z - 52, rot: Math.PI * 0.25 },
      { x: -165, z: -260, rot: 0 },        // Snow cave
      { x:  235, z:  215, rot: Math.PI },  // Desert cave
      { x: -240, z:  140, rot: Math.PI / 2 },
      { x:  195, z: -155, rot: -Math.PI / 2 },
    ];

    for (let ci = 0; ci < targets.length; ci++) {
      let cx = targets[ci].x, cz = targets[ci].z;
      let h = t.getHeight(cx, cz);
      // Adjust if underwater or directly on a road
      for (let tries = 0; tries < 24 && (h < WATER + 1.8 || t.roadDist(cx, cz) < 16 || !t.isClear(cx, cz, 14)); tries++) {
        cx = clamp(cx + (rng() - 0.5) * 45, -LIMIT + 40, LIMIT - 40);
        cz = clamp(cz + (rng() - 0.5) * 45, -LIMIT + 40, LIMIT - 40);
        h = t.getHeight(cx, cz);
      }
      if (h < WATER + 1.2) continue;

      const rot = Math.round((targets[ci].rot || 0) / (Math.PI / 2)) * (Math.PI / 2);
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const toW = (lx, lz) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];
      const odd = Math.round(rot / (Math.PI / 2)) % 2 !== 0;

      const built = buildCaveMesh(rng);
      const mesh = new THREE.Mesh(built.geo, this.mat);
      mesh.position.set(cx, h, cz);
      mesh.rotation.y = rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Register solid stone cave walls & walkable floor
      for (const w of built.walls) {
        const [wx, wz] = toW(w.x, w.z);
        this.grid.add({
          kind: 'box', x: wx, z: wz,
          hx: odd ? w.hz : w.hx, hz: odd ? w.hx : w.hz,
          ref: { kind: 'building' },
        });
      }
      this.grid.add({
        kind: 'box', x: cx, z: cz,
        hx: odd ? built.L / 2 : built.W / 2,
        hz: odd ? built.W / 2 : built.L / 2,
        solid: false, top: h + 0.22, ref: { kind: 'floor' },
      });

      // Place a high-tier RED Cave Treasure Crate deep at the back of the dark cave!
      const [crX, crZ] = toW(0, -built.L / 2 + 2.4);
      if (this.G.props && this.G.props._addCrate) {
        this.G.props._addCrate(crX, crZ, rot, 'red', h + 0.22);
      }

      const cave = { id: ci, x: cx, y: h, z: cz, rot, cos, sin, W: built.W, L: built.L, mesh };
      this.caves.push(cave);

      // Spawn 3 Green Long-Eared Cave Dwellers inside each dark cave!
      const spots = [[-1.6, -2.5], [1.6, -6.5], [0, -9.2]];
      for (const [dlx, dlz] of spots) {
        const [dx, dz] = toW(dlx, dlz);
        this.spawnDweller(dx, h + 0.22, dz, cave);
      }
    }
  }

  spawnDweller(x, y, z, cave) {
    const rig = buildDwellerRig();
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);
    const d = {
      kind: 'dweller',
      name: 'عفريت الكهف',
      cave,
      homeX: x, homeZ: z,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: 105,
      maxHp: 105,
      dmg: 16,
      alive: true,
      deathT: 0,
      alert: false,
      atkCd: 0,
      chatCd: 1.5 + Math.random() * 4.5,
      wanderT: 2 + Math.random() * 3,
      wanderYaw: Math.random() * Math.PI * 2,
      flashT: 0,
      animT: Math.random() * 10,
      rig,
    };
    this.dwellers.push(d);
    return d;
  }

  // Returns 0 (outside) to 1 (deep inside a dark cave) for atmospheric pitch-black lighting!
  darknessAt(x, z) {
    let best = 0;
    for (let i = 0; i < this.caves.length; i++) {
      const c = this.caves[i];
      const rx = x - c.x, rz = z - c.z;
      const lx = rx * c.cos - rz * c.sin;
      const lz = rx * c.sin + rz * c.cos;
      if (Math.abs(lx) <= c.W * 0.55 && lz >= -c.L * 0.55 && lz <= c.L * 0.52) {
        // Depth from entrance (+L/2 -> 0) into deep interior (-L/2 -> 1)
        const depth = clamp((c.L * 0.5 - lz) / 6.5, 0, 1);
        if (depth > best) best = depth;
      }
    }
    return best;
  }

  raycast(origin, dir, maxDist) {
    let best = null, bestD = maxDist;
    const c = new THREE.Vector3();
    for (const d of this.dwellers) {
      if (!d.alive) continue;
      c.set(d.pos.x, d.pos.y + 1.18, d.pos.z);
      const th = raySphere(origin, dir, c, 0.28);
      if (th < bestD) { bestD = th; best = { dweller: d, dist: th, head: true }; }
      c.set(d.pos.x, d.pos.y + 0.72, d.pos.z);
      const tb = raySphere(origin, dir, c, 0.44);
      if (tb < bestD) { bestD = tb; best = { dweller: d, dist: tb, head: false }; }
    }
    if (best) best.point = origin.clone().addScaledVector(dir, best.dist);
    return best;
  }

  hitSegment(a, b, dmg) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) return null;
    dir.divideScalar(len);
    const hit = this.raycast(a, dir, len);
    if (!hit) return null;
    this.damage(hit.dweller, dmg, hit.head, dir.x * 3, dir.z * 3, hit.point);
    return hit;
  }

  damage(d, dmg, head = false, kx = 0, kz = 0, hitPoint = null) {
    if (!d.alive) return;
    d.hp -= dmg * (head ? 2.1 : 1.0);
    d.flashT = 0.14;
    d.alert = true;
    d.vel.x += kx; d.vel.z += kz;
    const pt = hitPoint || new THREE.Vector3(d.pos.x, d.pos.y + 0.9, d.pos.z);
    if (this.G.particles) this.G.particles.burst(pt.x, pt.y, pt.z, 0x35b832, head ? 14 : 8, 4.5, 11, 1.0, 0.55);
    const dist = Math.hypot(d.pos.x - this.G.player.pos.x, d.pos.z - this.G.player.pos.z);
    const vol = clamp((1 - dist / 38) * 0.7, 0.1, 0.7);
    if (d.hp <= 0) {
      d.alive = false;
      d.deathT = 0;
      d.rig.torchLight.intensity = 0;
      if (this.G.zombies) this.G.zombies.kills++;
      if (this.G.audio) this.G.audio.goblinDeath(vol);
      if (this.G.ui) this.G.ui.onKill('عفريت الكهف 👺', head);
      if (this.G.props) {
        this.G.props.dropBag(d.pos.x, d.pos.z, { scrap: 4 + Math.floor(Math.random() * 4), stone: 3, medkit: Math.random() < 0.35 ? 1 : 0, ammo_556: 12 }, '👺 غنائم عفريت الكهف', 'bag');
      }
    } else if (this.G.audio) {
      this.G.audio.goblinHurt(vol);
    }
  }

  update(dt) {
    this._t += dt;
    const G = this.G;
    const p = G.player;
    if (!p) return;

    for (let i = this.dwellers.length - 1; i >= 0; i--) {
      const d = this.dwellers[i];
      if (!d.alive) {
        d.deathT += dt;
        const f = Math.min(1, d.deathT / 0.45);
        d.rig.body.rotation.x = -f * (Math.PI / 2);
        d.rig.body.position.y = f * 0.2;
        if (d.deathT > 10) {
          this.scene.remove(d.rig.root);
          this.dwellers.splice(i, 1);
        }
        continue;
      }

      const dx = p.pos.x - d.pos.x, dz = p.pos.z - d.pos.z, dy = Math.abs(p.pos.y - d.pos.y);
      const dist = Math.hypot(dx, dz);

      // Only run torch PointLight when player is reasonably close (saves GPU FPS!)
      const activeLight = dist < 44;
      d.rig.torchLight.intensity = activeLight ? (6.8 + Math.sin(this._t * 16 + i * 2) * 1.4) : 0;
      d.rig.flame.scale.setScalar(0.9 + Math.sin(this._t * 19 + i) * 0.16);

      if (d.flashT > 0) {
        d.flashT -= dt;
        const m = d.flashT > 0 ? CMAT.flash : CMAT.skin;
        if (d.rig.skull.material !== m) { d.rig.skull.material = m; d.rig.torso.material = m; }
      }
      if (d.atkCd > 0) d.atkCd -= dt;

      // Strange alien/goblin cave dialect chatter when player approaches or enters cave!
      d.chatCd -= dt;
      if (d.chatCd <= 0 && dist < 34) {
        d.chatCd = d.alert ? (2.4 + Math.random() * 3.0) : (4.5 + Math.random() * 6.0);
        if (G.audio) G.audio.goblinChatter(clamp((1 - dist / 34) * 0.65, 0.08, 0.65), d.alert);
      }

      // Detect player inside cave (with strict wall-tight LOS!)
      const canSee = dist < 24 && dy < 3.0 && hasLineOfSight(this.grid, d.pos.x, d.pos.z, p.pos.x, p.pos.z, d.pos.y + 1.1, p.pos.y + (p.eyeH || 1.4));
      if (canSee) d.alert = true;
      else if (dist > 30) d.alert = false;

      let spd = 0, targetYaw = d.yaw;
      if (d.alert && dist > 1.85) {
        targetYaw = Math.atan2(dx, dz);
        spd = 4.9;
      } else if (!d.alert) {
        d.wanderT -= dt;
        if (d.wanderT <= 0) {
          d.wanderT = 2 + Math.random() * 3;
          const hdx = d.homeX - d.pos.x, hdz = d.homeZ - d.pos.z;
          d.wanderYaw = Math.hypot(hdx, hdz) > 4.5 ? Math.atan2(hdx, hdz) : Math.random() * Math.PI * 2;
        }
        targetYaw = d.wanderYaw;
        spd = 1.6;
      }

      d.yaw = angleLerp(d.yaw, targetYaw, Math.min(1, dt * 8));
      d.vel.x *= Math.max(0, 1 - dt * 6);
      d.vel.z *= Math.max(0, 1 - dt * 6);
      d.pos.x = clamp(d.pos.x + (Math.sin(d.yaw) * spd + d.vel.x) * dt, -LIMIT, LIMIT);
      d.pos.z = clamp(d.pos.z + (Math.cos(d.yaw) * spd + d.vel.z) * dt, -LIMIT, LIMIT);
      resolveCollisions(this.grid, d.pos, 0.4, null, null, d.pos.y);

      const floorY = d.cave ? Math.max(this.terrain.getHeight(d.pos.x, d.pos.z), d.cave.y + 0.22) : this.terrain.getHeight(d.pos.x, d.pos.z);
      d.pos.y = floorY;

      // Spear thrust attack (strict wall-tight LOS!)
      if (dist < 2.25 && dy < 1.8 && d.atkCd <= 0 && p.hp > 0 && hasLineOfSight(this.grid, d.pos.x, d.pos.z, p.pos.x, p.pos.z, d.pos.y + 1.0, p.pos.y + 1.0)) {
        d.atkCd = 1.05;
        if (G.audio) G.audio.goblinAttack(0.7);
        if (p.vehicle) {
          p.vehicle.hp = Math.max(0, p.vehicle.hp - d.dmg * 0.6);
          G.audio.carHit();
        } else {
          p.damage(d.dmg, 'رمح عفريت الكهف');
        }
      }

      // Animate legs, torch-holding left arm, and spear-thrusting right arm!
      d.animT += dt * (spd * 2.2 + 1.8);
      const sw = Math.sin(d.animT);
      d.rig.legL.rotation.x = sw * 0.65;
      d.rig.legR.rotation.x = -sw * 0.65;
      // Hold torch raised high in front to light up the dark cave
      d.rig.armL.rotation.x = -1.25 + Math.sin(this._t * 3 + i) * 0.08;
      // Thrust spear forward during attack
      const thrust = d.atkCd > 0.65 ? Math.sin(((d.atkCd - 0.65) / 0.4) * Math.PI) * 0.85 : 0;
      d.rig.armR.rotation.x = -0.85 - thrust + sw * 0.15;
      d.rig.spear.position.z = 0.16 + thrust * 0.45;
      d.rig.root.position.copy(d.pos);
      d.rig.root.rotation.y = d.yaw;
    }
  }
}
