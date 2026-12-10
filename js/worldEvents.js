import * as THREE from 'three';
import { ITEMS } from './items.js';
import { WATER, LIMIT } from './terrain.js';

// v1.7.0 World Events & Tactical Systems for «جيفة القحل»:
// 1. Breakable Glass Windows + Dynamic Volumetric Sunbeams entering buildings
// 2. Cargo Plane Airdrop + Parachute Supply Crate + Red Smoke Flare + Juggernaut World Boss
// 3. Safe Zone Trader Camp (buy rare ammo/meds/turrets/mines & sell resources for Gold)
// 4. Base Defense Runtime (Auto-Turrets & Landmines) + Blood Moon Wave Survival Rewards

export const TRADER_DEALS = [
  { id: 'buy_medkit',    label: '🩹 حقيبة إسعاف ×2',     give: { medkit: 2 },      cost: { gold: 2 } },
  { id: 'buy_sniper_am', label: '🎯 رصاص قناص ×10',      give: { ammo_sniper: 10 }, cost: { gold: 2 } },
  { id: 'buy_556',       label: '🔫 رصاص 5.56 ×30',      give: { ammo_556: 30 },    cost: { gold: 2 } },
  { id: 'buy_762',       label: '🔥 رصاص 7.62 ×30',      give: { ammo_762: 30 },    cost: { gold: 2 } },
  { id: 'buy_fuel',      label: '⛽ وقود ×2',             give: { fuel: 2 },        cost: { scrap: 6 } },
  { id: 'buy_repair',    label: '🔧 عدة إصلاح ×2',        give: { repair_kit: 2 },  cost: { scrap: 6 } },
  { id: 'buy_turret',    label: '🤖 برج رشاش آلي ×1',     give: { turret: 1 },      cost: { gold: 4, iron: 4 } },
  { id: 'buy_mine',      label: '💣 لغم أرضي ×2',         give: { landmine: 2 },    cost: { scrap: 5, coal: 2 } },
  { id: 'sell_iron',     label: '🪙 بيع 5 حديد ← 2 ذهب',  give: { gold: 2 },        cost: { iron: 5 } },
  { id: 'sell_scrap',    label: '🪙 بيع 8 خردة ← 2 ذهب',  give: { gold: 2 },        cost: { scrap: 8 } },
];

export class WorldEvents {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.windows = [];      // { id, x, y, z, w, h, ry, nx, nz, intact, glassMesh, beamMesh, beamMat }
    this.airdrop = null;    // active airdrop state (plane + chute + crate)
    this.boss = null;       // active Juggernaut World Boss
    this.trader = null;     // Safe Zone Trader Camp
    this._nextDropT = 42;   // first Airdrop arrives ~42s after entering world
    this._smokeAcc = 0;
    this._wasBloodMoon = false;

    // Shared materials for glass & sunbeams (high mobile FPS)
    this._glassMat = new THREE.MeshStandardMaterial({
      color: 0x9fd8f8,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.08,
    });
    this._beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this._spawnTraderCamp();
  }

  // ===== 1. BREAKABLE GLASS WINDOWS + REALISTIC VOLUMETRIC SUNBEAMS =====
  registerGlassWindow(x, y, z, w, h, ry, inX = 0, inZ = 0) {
    const id = this.windows.length;
    const glassGeo = new THREE.PlaneGeometry(w, h);
    const glassMesh = new THREE.Mesh(glassGeo, this._glassMat);
    glassMesh.position.set(x, y, z);
    glassMesh.rotation.y = ry;
    this.scene.add(glassMesh);

    // Subtle sunlit volumetric shaft streaming diagonally inward through the window during daytime
    const beamLen = 3.2;
    const beamGeo = new THREE.PlaneGeometry(w * 0.92, beamLen);
    const beamMesh = new THREE.Mesh(beamGeo, this._beamMat);
    const ilen = Math.hypot(inX, inZ) || 1;
    const dx = inX / ilen, dz = inZ / ilen;
    beamMesh.position.set(x + dx * 1.15, y - 0.55, z + dz * 1.15);
    beamMesh.rotation.y = ry;
    beamMesh.rotation.x = 0.68;
    beamMesh.renderOrder = 2;
    this.scene.add(beamMesh);

    const win = {
      id, x, y, z, w, h, ry,
      nx: Math.sin(ry), nz: Math.cos(ry),
      intact: true,
      glassMesh,
      beamMesh,
    };
    this.windows.push(win);
    return win;
  }

  // Called by Weapons.fire() raycast to check if a bullet hits any intact glass window
  hitGlassRay(origin, dir, maxDist = 90) {
    let hit = null, bestT = maxDist;
    for (let i = 0; i < this.windows.length; i++) {
      const w = this.windows[i];
      if (!w.intact) continue;
      // Quick bounding sphere reject
      const ocx = w.x - origin.x, ocy = w.y - origin.y, ocz = w.z - origin.z;
      const proj = ocx * dir.x + ocy * dir.y + ocz * dir.z;
      if (proj < 0.1 || proj > bestT) continue;
      const d2 = (ocx - dir.x * proj) ** 2 + (ocy - dir.y * proj) ** 2 + (ocz - dir.z * proj) ** 2;
      const rad = Math.max(w.w, w.h) * 0.62;
      if (d2 <= rad * rad) {
        bestT = proj;
        hit = w;
      }
    }
    if (hit) {
      this.shatterWindow(hit, true);
      return hit;
    }
    return null;
  }

  // Called by melee swing to shatter glass within reach
  hitGlassSphere(px, py, pz, radius = 2.6) {
    for (let i = 0; i < this.windows.length; i++) {
      const w = this.windows[i];
      if (!w.intact) continue;
      const d = Math.hypot(w.x - px, w.y - py, w.z - pz);
      if (d <= radius + Math.max(w.w, w.h) * 0.45) {
        this.shatterWindow(w, true);
        return w;
      }
    }
    return null;
  }

  shatterWindow(winOrId, broadcast = false) {
    const w = typeof winOrId === 'number' ? this.windows[winOrId] : winOrId;
    if (!w || !w.intact) return false;
    w.intact = false;
    if (w.glassMesh) {
      this.scene.remove(w.glassMesh);
      try { w.glassMesh.geometry.dispose(); } catch {}
      w.glassMesh = null;
    }
    if (this.G.particles) {
      this.G.particles.burst(w.x, w.y, w.z, 0xc8eeff, 20, 4.2, 3.6, 0.85, 0.14);
      this.G.particles.burst(w.x, w.y, w.z, 0xffffff, 10, 3.2, 2.8, 0.65, 0.10);
    }
    if (this.G.audio && this.G.audio.glassBreak) this.G.audio.glassBreak();
    if (broadcast && this.G.mp && this.G.mp.broadcastWindowBreak) {
      this.G.mp.broadcastWindowBreak(w.id);
    }
    return true;
  }

  _updateSunbeams() {
    const sky = this.G.sky;
    if (!sky) return;
    const sunY = sky.sunDir ? sky.sunDir.y : 0.4;
    const dayAmt = Math.max(0, Math.min(1, (sunY - 0.06) / 0.35));
    const show = dayAmt > 0.04 && !sky.bloodMoon;
    this._beamMat.opacity = show ? (0.07 + dayAmt * 0.12) : 0;
    if (sunY < 0.25) this._beamMat.color.setHex(0xffb86c); // warm sunrise/sunset shafts
    else this._beamMat.color.setHex(0xfff0b8);             // crisp midday sunlight
    for (let i = 0; i < this.windows.length; i++) {
      const bm = this.windows[i].beamMesh;
      if (bm) bm.visible = show;
    }
  }

  // ===== 2. CARGO PLANE AIRDROP + JUGGERNAUT WORLD BOSS =====
  spawnAirdrop() {
    const G = this.G;
    if (!G.player || !G.terrain) return;
    // Pick a dramatic landing point 45–80m from player on dry land
    let lx = G.player.pos.x + 55, lz = G.player.pos.z + 25;
    for (let tries = 0; tries < 24; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * 40;
      const tx = Math.max(-LIMIT + 40, Math.min(LIMIT - 40, G.player.pos.x + Math.cos(ang) * dist));
      const tz = Math.max(-LIMIT + 40, Math.min(LIMIT - 40, G.player.pos.z + Math.sin(ang) * dist));
      const h = G.terrain.getHeight(tx, tz);
      if (h > WATER + 1.4) { lx = tx; lz = tz; break; }
    }
    const groundY = G.terrain.getHeight(lx, lz);

    // Clean previous uncollected airdrop if any
    if (this.airdrop) this._clearAirdrop();

    // Build 3D Cargo Plane
    const plane = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.55, metalness: 0.45 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.55, metalness: 0.4 });
    const fuse = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 12.5), hullMat);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.0, 6), hullMat);
    nose.rotation.x = Math.PI / 2; nose.position.z = 7.7;
    const wings = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.35, 3.2), wingMat);
    wings.position.set(0, 0.4, 0.8);
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 2.4), wingMat);
    tailV.position.set(0, 2.0, -5.2);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.25, 1.6), wingMat);
    tailH.position.set(0, 0.9, -5.4);
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    navL.position.set(-8.6, 0.4, 0.8);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    navR.position.set(8.6, 0.4, 0.8);
    plane.add(fuse, nose, wings, tailV, tailH, navL, navR);

    const flyYaw = Math.random() * Math.PI * 2;
    const dirX = Math.sin(flyYaw), dirZ = Math.cos(flyYaw);
    const planeY = groundY + 48;
    plane.position.set(lx - dirX * 130, planeY, lz - dirZ * 130);
    plane.rotation.y = flyYaw;
    this.scene.add(plane);

    // Build Parachute + Red/Gold Military Supply Crate
    const crateGrp = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.35, emissive: 0x7f1d1d, emissiveIntensity: 0.22 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.6, emissive: 0xca8a04, emissiveIntensity: 0.25 });
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 1.35), boxMat);
    cBody.position.y = 0.525;
    cBody.castShadow = true;
    const cBand1 = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 1.42), trimMat);
    cBand1.position.y = 0.52;
    const cLid = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.14, 1.44), trimMat);
    cLid.position.y = 1.02;
    crateGrp.add(cBody, cBand1, cLid);

    const chute = new THREE.Group();
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7, side: THREE.DoubleSide })
    );
    canopy.position.y = 4.2;
    chute.add(canopy);
    for (const [cx, cz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.6, 4), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
      rope.position.set(cx * 1.4, 2.7, cz * 1.4);
      rope.rotation.z = cx * 0.35;
      rope.rotation.x = -cz * 0.35;
      chute.add(rope);
    }
    crateGrp.add(chute);
    crateGrp.visible = false;
    this.scene.add(crateGrp);

    this.airdrop = {
      kind: 'airdrop',
      x: lx, y: planeY - 2, z: lz,
      groundY,
      plane, dirX, dirZ, planeT: 0,
      crateGrp, chute,
      phase: 'flyin', // 'flyin' -> 'falling' -> 'landed' -> 'opened'
      opened: false,
      col: null,
    };

    if (G.audio && G.audio.planeFlyover) G.audio.planeFlyover();
    if (G.ui) G.ui.toast('✈️ طائرة إمداد في السماء! راقب الدخان الأحمر والخارطة المصغرة');
  }

  _clearAirdrop() {
    const a = this.airdrop;
    if (!a) return;
    if (a.plane) this.scene.remove(a.plane);
    if (a.crateGrp) this.scene.remove(a.crateGrp);
    if (a.col && this.G.grid) a.col.disabled = true;
    this.airdrop = null;
  }

  openAirdrop() {
    const a = this.airdrop;
    const G = this.G;
    if (!a || a.phase !== 'landed' || a.opened) return false;
    a.opened = true;
    a.phase = 'opened';
    if (G.audio) G.audio.pickup();
    if (G.particles) G.particles.burst(a.x, a.groundY + 1.0, a.z, 0xfacc15, 32, 5.2, 6.2, 1.0, 0.32);

    const guns = ['sniper', 'm4', 'm60', 'rifle'];
    const gun = guns[Math.floor(Math.random() * guns.length)];
    const rewards = [
      [gun, 1],
      ['medkit', 2],
      ['gold', 5],
      ['ammo_sniper', 10],
      ['ammo_556', 30],
      ['fuel', 2],
    ];
    const toAng = G.player ? Math.atan2(G.player.pos.x - a.x, G.player.pos.z - a.z) : 0;
    const spawned = [];
    for (let i = 0; i < rewards.length; i++) {
      const [id, n] = rewards[i];
      const ang = toAng + ((i / (rewards.length - 1)) - 0.5) * 1.6;
      const spd = 1.4 + Math.random() * 0.8;
      const d = G.props.spawnDrop(id, n, a.x + Math.sin(ang) * 0.5, a.groundY + 1.15, a.z + Math.cos(ang) * 0.5, {
        vx: Math.sin(ang) * spd,
        vy: 4.3 + Math.random() * 0.9,
        vz: Math.cos(ang) * spd,
        floorY: a.groundY,
      });
      if (d) spawned.push(d);
    }
    if (G.ui) G.ui.toast('📦 فتحت صندوق الإنزال الجوي الأسطوري! التقط الغنائم');
    if (G.mp && G.mp.broadcastChestOpen) G.mp.broadcastChestOpen('airdrop', spawned);
    return true;
  }

  _spawnBoss(x, z) {
    if (this.boss && this.boss.alive) return;
    const G = this.G;
    const y = G.terrain.getHeight(x, z);
    const grp = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x3f5e42, roughness: 0.72 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    // Towering 2.2x Juggernaut Boss body
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.6, 0.78), armorMat);
    torso.position.y = 2.0;
    torso.castShadow = true;
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.9, 0.86), new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.4, metalness: 0.5 }));
    chestPlate.position.y = 2.25;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.76), skinMat);
    head.position.y = 3.2;
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.42, 0.84), armorMat);
    helm.position.y = 3.45;
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.10), glowMat);
    eyeL.position.set(-0.18, 3.22, 0.37);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.10), glowMat);
    eyeR.position.set(0.18, 3.22, 0.37);
    const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.75), armorMat);
    pauldronL.position.set(-0.92, 2.6, 0);
    const pauldronR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.75), armorMat);
    pauldronR.position.set(0.92, 2.6, 0);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.45, 0.42), skinMat);
    armL.position.set(-0.92, 1.75, 0.3); armL.rotation.x = -0.8;
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.45, 0.42), skinMat);
    armR.position.set(0.92, 1.75, 0.3); armR.rotation.x = -0.8;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.25, 0.52), armorMat);
    legL.position.set(-0.34, 0.62, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.25, 0.52), armorMat);
    legR.position.set(0.34, 0.62, 0);

    grp.add(torso, chestPlate, head, helm, eyeL, eyeR, pauldronL, pauldronR, armL, armR, legL, legR);
    grp.position.set(x, y, z);
    this.scene.add(grp);

    this.boss = {
      name: 'الزعيم العملاق (Juggernaut)',
      x, y, z, yaw: 0,
      hp: 1200, maxHp: 1200,
      alive: true,
      atkCd: 0,
      animT: 0,
      mesh: grp, legL, legR, armL, armR,
    };
    if (G.ui) G.ui.toast('👹 ظهر الزعيم العملاق (Juggernaut) لحراسة الإنزال الجوي!');
  }

  hitBoss(dmg, hitPos = null) {
    const b = this.boss;
    const G = this.G;
    if (!b || !b.alive) return false;
    b.hp = Math.max(0, b.hp - dmg);
    if (G.particles) {
      const px = hitPos ? hitPos.x : b.x;
      const py = hitPos ? hitPos.y : b.y + 2.2;
      const pz = hitPos ? hitPos.z : b.z;
      G.particles.burst(px, py, pz, 0xef4444, 10, 3.2, 2.5, 0.5, 0.14);
    }
    if (b.hp <= 0) {
      b.alive = false;
      this.scene.remove(b.mesh);
      if (G.particles) G.particles.burst(b.x, b.y + 1.8, b.z, 0xf97316, 36, 5.5, 5.5, 1.1, 0.35);
      if (G.audio && G.audio.explosion) G.audio.explosion();
      if (G.player) {
        G.player.kills = (G.player.kills || 0) + 1;
        if (G.achievements && G.achievements.addXp) G.achievements.addXp(350);
      }
      if (G.props) {
        G.props.spawnDrop('gold', 8, b.x, b.y + 1.2, b.z, { vx: 1.2, vy: 4.5, vz: 0.6, floorY: b.y });
        G.props.spawnDrop('medkit', 2, b.x, b.y + 1.2, b.z, { vx: -1.1, vy: 4.2, vz: 0.9, floorY: b.y });
      }
      if (G.ui) G.ui.toast('🏆 قضيت على الزعيم العملاق! +350 XP و 8 ذهب');
    }
    return true;
  }

  // Raycast check against Juggernaut Boss for bullets
  hitBossRay(origin, dir, maxDist, dmg) {
    const b = this.boss;
    if (!b || !b.alive) return false;
    const cx = b.x - origin.x, cy = (b.y + 2.0) - origin.y, cz = b.z - origin.z;
    const proj = cx * dir.x + cy * dir.y + cz * dir.z;
    if (proj < 0.2 || proj > maxDist) return false;
    const px = origin.x + dir.x * proj;
    const py = origin.y + dir.y * proj;
    const pz = origin.z + dir.z * proj;
    const horiz = Math.hypot(px - b.x, pz - b.z);
    if (horiz <= 1.05 && py >= b.y && py <= b.y + 3.85) {
      const isHead = py >= b.y + 2.85;
      this.hitBoss(isHead ? dmg * 1.7 : dmg, { x: px, y: py, z: pz });
      return true;
    }
    return false;
  }

  // ===== 3. SAFE ZONE TRADER CAMP =====
  _spawnTraderCamp() {
    const G = this.G;
    if (!G.terrain) return;
    let tx = 34, tz = -22;
    for (let r = 28; r <= 75; r += 8) {
      let found = false;
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const cx = Math.cos(ang) * r, cz = Math.sin(ang) * r;
        const h = G.terrain.getHeight(cx, cz);
        if (h > WATER + 1.2 && h < 18) { tx = cx; tz = cz; found = true; break; }
      }
      if (found) break;
    }
    const ty = G.terrain.getHeight(tx, tz);
    const grp = new THREE.Group();

    // Tactical Safe Zone Tent
    const tentMat = new THREE.MeshStandardMaterial({ color: 0x3b593f, roughness: 0.78 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 3.2), tentMat);
    roof.position.set(0, 2.55, 0);
    roof.castShadow = true;
    grp.add(roof);
    for (const [px, pz] of [[-1.95, -1.45], [1.95, -1.45], [-1.95, 1.45], [1.95, 1.45]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), poleMat);
      pole.position.set(px, 1.3, pz);
      grp.add(pole);
    }
    // Counter desk
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.8), new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.8 }));
    desk.position.set(0, 0.5, 0.55);
    grp.add(desk);

    // Warm Glowing Safe Zone Lantern + Sign Beacon
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 8), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
    lantern.position.set(1.6, 2.35, 1.3);
    grp.add(lantern);

    // 3D Trader NPC behind the counter
    const npc = new THREE.Group();
    const cloakMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a074, roughness: 0.65 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.88, 0.36), cloakMat);
    body.position.y = 1.12;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), skinMat);
    head.position.y = 1.78;
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.16, 8), hatMat);
    hat.position.y = 2.02;
    npc.add(body, head, hat);
    npc.position.set(0, 0, -0.35);
    grp.add(npc);

    grp.position.set(tx, ty, tz);
    this.scene.add(grp);

    const traderObj = { kind: 'trader', x: tx, y: ty, z: tz, mesh: grp, npc, safeRadius: 14 };
    if (G.grid) {
      traderObj.col = G.grid.add({ kind: 'box', x: tx, z: tz + 0.55, hx: 1.4, hz: 0.5, top: ty + 1.1, ref: traderObj });
    }
    this.trader = traderObj;
  }

  executeTrade(dealId) {
    const G = this.G;
    const deal = TRADER_DEALS.find(d => d.id === dealId);
    if (!deal || !G.inv) return false;
    for (const [id, need] of Object.entries(deal.cost)) {
      if ((G.inv.items[id] || 0) < need) {
        if (G.ui) G.ui.toast('❌ مواردك غير كافية لهذه الصفقة!');
        return false;
      }
    }
    for (const [id, need] of Object.entries(deal.cost)) G.inv.remove(id, need);
    for (const [id, qty] of Object.entries(deal.give)) G.inv.add(id, qty);
    if (G.audio) G.audio.pickup();
    if (G.ui) {
      G.ui.toast(`✅ تمت الصفقة: ${deal.label}`);
      G.ui.updateHotbar();
      if (G.ui.renderTraderShop) G.ui.renderTraderShop();
    }
    return true;
  }

  // ===== 4. MAIN UPDATE LOOP =====
  update(dt) {
    const G = this.G;
    this._updateSunbeams();

    // Trader NPC subtle idle animation & Safe Zone zombie repel
    if (this.trader && this.trader.npc) {
      this.trader.npc.position.y = Math.sin(performance.now() * 0.0028) * 0.03;
      if (G.player) {
        this.trader.npc.rotation.y = Math.atan2(G.player.pos.x - this.trader.x, G.player.pos.z - this.trader.z);
      }
      // Keep zombies outside the Safe Zone perimeter
      if (G.zombies && Array.isArray(G.zombies.list)) {
        for (const z of G.zombies.list) {
          if (!z.alive) continue;
          const dx = z.pos.x - this.trader.x, dz = z.pos.z - this.trader.z;
          const d = Math.hypot(dx, dz);
          if (d < this.trader.safeRadius && d > 0.01) {
            z.pos.x = this.trader.x + (dx / d) * this.trader.safeRadius;
            z.pos.z = this.trader.z + (dz / d) * this.trader.safeRadius;
          }
        }
      }
    }

    // Airdrop timer & flight/drop physics
    if (!this.airdrop || this.airdrop.phase === 'opened') {
      this._nextDropT -= dt;
      if (this._nextDropT <= 0) {
        this._nextDropT = 360; // every 6 minutes
        this.spawnAirdrop();
      }
    }
    if (this.airdrop) {
      const a = this.airdrop;
      if (a.plane) {
        a.planeT += dt;
        a.plane.position.x += a.dirX * 36 * dt;
        a.plane.position.z += a.dirZ * 36 * dt;
        if (a.phase === 'flyin' && Math.hypot(a.plane.position.x - a.x, a.plane.position.z - a.z) < 8) {
          a.phase = 'falling';
          a.crateGrp.visible = true;
          a.crateGrp.position.set(a.x, a.y, a.z);
        }
        if (a.planeT > 14) {
          this.scene.remove(a.plane);
          a.plane = null;
        }
      }
      if (a.phase === 'falling') {
        a.y -= 5.8 * dt;
        a.crateGrp.position.set(a.x, a.y, a.z);
        a.crateGrp.rotation.y += dt * 0.4;
        if (a.y <= a.groundY) {
          a.y = a.groundY;
          a.crateGrp.position.set(a.x, a.groundY, a.z);
          if (a.chute) { a.crateGrp.remove(a.chute); a.chute = null; }
          a.phase = 'landed';
          if (G.grid) {
            a.col = G.grid.add({ kind: 'circle', x: a.x, z: a.z, r: 0.95, top: a.groundY + 1.15, ref: a });
          }
          this._spawnBoss(a.x + 3.2, a.z + 2.4);
        }
      } else if (a.phase === 'landed') {
        this._smokeAcc += dt;
        if (this._smokeAcc > 0.22 && G.particles) {
          this._smokeAcc = 0;
          G.particles.burst(a.x, a.groundY + 1.2, a.z, 0xef4444, 2, 0.4, 3.6, 1.4, 0.36);
        }
      }
    }

    // Juggernaut Boss AI + HUD Boss Bar
    if (this.boss && this.boss.alive && G.player) {
      const b = this.boss;
      const dx = G.player.pos.x - b.x, dz = G.player.pos.z - b.z;
      const dist = Math.hypot(dx, dz);
      b.animT += dt;
      if (dist < 46 && G.player.hp > 0) {
        b.yaw = Math.atan2(dx, dz);
        b.mesh.rotation.y = b.yaw;
        if (dist > 2.4) {
          const spd = 4.3;
          b.x += (dx / dist) * spd * dt;
          b.z += (dz / dist) * spd * dt;
          b.y = G.terrain.getHeight(b.x, b.z);
          b.mesh.position.set(b.x, b.y, b.z);
          b.legL.rotation.x = Math.sin(b.animT * 6.5) * 0.55;
          b.legR.rotation.x = -Math.sin(b.animT * 6.5) * 0.55;
        } else {
          b.atkCd -= dt;
          if (b.atkCd <= 0) {
            b.atkCd = 1.45;
            G.player.damage(26, 'الزعيم العملاق');
          }
        }
      }
    }

    // Blood Moon Wave Survival Tracking & Dawn Reward
    if (G.sky) {
      if (G.sky.bloodMoon && !this._wasBloodMoon) {
        this._wasBloodMoon = true;
        if (G.ui) G.ui.toast('🩸 بدأت موجة القمر الدموي! دافع عن قاعدتك حتى الفجر لمكافأة +250 XP و 6 ذهب');
      } else if (!G.sky.bloodMoon && this._wasBloodMoon) {
        this._wasBloodMoon = false;
        if (G.player && G.player.hp > 0) {
          if (G.inv) G.inv.add('gold', 6);
          if (G.achievements && G.achievements.addXp) G.achievements.addXp(250);
          if (G.ui) {
            G.ui.toast('🌅 نجوت من ليلة القمر الدموي! +250 XP و 6 ذهب');
            G.ui.updateHotbar();
          }
        }
      }
    }

    // Base Defense Auto-Turrets & Landmines
    this._updateBaseDefenses(dt);
  }

  _updateBaseDefenses(dt) {
    const G = this.G;
    if (!G.structures || !Array.isArray(G.structures.list)) return;
    const zList = (G.zombies && Array.isArray(G.zombies.list)) ? G.zombies.list : [];

    for (let i = G.structures.list.length - 1; i >= 0; i--) {
      const s = G.structures.list[i];
      if (!s || s.hp <= 0) continue;

      if (s.type === 'turret') {
        s._fireCd = (s._fireCd || 0) - dt;
        if (s._fireCd > 0) continue;
        // Find closest zombie or Boss within 22m
        let best = null, bestD = 22, isBoss = false;
        for (const z of zList) {
          if (!z.alive) continue;
          const d = Math.hypot(z.pos.x - s.x, z.pos.z - s.z);
          if (d < bestD) { bestD = d; best = z; isBoss = false; }
        }
        if (this.boss && this.boss.alive) {
          const bd = Math.hypot(this.boss.x - s.x, this.boss.z - s.z);
          if (bd < bestD) { bestD = bd; best = this.boss; isBoss = true; }
        }
        if (best) {
          s._fireCd = 0.42;
          const tx = isBoss ? best.x : best.pos.x;
          const ty = (isBoss ? best.y + 2.0 : best.pos.y + 1.2);
          const tz = isBoss ? best.z : best.pos.z;
          if (s.mesh) s.mesh.rotation.y = Math.atan2(tx - s.x, tz - s.z);
          if (G.particles) {
            G.particles.burst(s.x, s.y + 1.35, s.z, 0xfacc15, 4, 2.5, 1.5, 0.16, 0.08);
            if (G.particles.tracer) G.particles.tracer(s.x, s.y + 1.35, s.z, tx, ty, tz, 0xfef08a);
          }
          if (G.audio && G.audio.gunshot) G.audio.gunshot('m4');
          if (isBoss) this.hitBoss(28, { x: tx, y: ty, z: tz });
          else if (G.zombies && G.zombies.damage) G.zombies.damage(best, 28, false);
        }
      } else if (s.type === 'landmine') {
        let triggered = false;
        for (const z of zList) {
          if (!z.alive) continue;
          if (Math.hypot(z.pos.x - s.x, z.pos.z - s.z) < 1.95) { triggered = true; break; }
        }
        if (!triggered && this.boss && this.boss.alive && Math.hypot(this.boss.x - s.x, this.boss.z - s.z) < 2.3) {
          triggered = true;
        }
        if (triggered) {
          // Detonate landmine with 5.5m blast radius!
          if (G.particles) {
            G.particles.burst(s.x, s.y + 0.4, s.z, 0xf97316, 32, 6.5, 6.0, 0.9, 0.32);
            G.particles.burst(s.x, s.y + 0.6, s.z, 0xfef08a, 16, 5.0, 4.5, 0.55, 0.22);
          }
          if (G.audio && G.audio.explosion) G.audio.explosion();
          for (const z of zList) {
            if (!z.alive) continue;
            if (Math.hypot(z.pos.x - s.x, z.pos.z - s.z) < 5.5) {
              if (G.zombies && G.zombies.damage) G.zombies.damage(z, 260, false);
            }
          }
          if (this.boss && this.boss.alive && Math.hypot(this.boss.x - s.x, this.boss.z - s.z) < 5.8) {
            this.hitBoss(220, { x: this.boss.x, y: this.boss.y + 1.5, z: this.boss.z });
          }
          if (G.structures.remove) G.structures.remove(s);
          else {
            s.hp = 0;
            if (s.mesh) this.scene.remove(s.mesh);
            if (s.col) s.col.disabled = true;
            G.structures.list.splice(i, 1);
          }
        }
      }
    }
  }
}
