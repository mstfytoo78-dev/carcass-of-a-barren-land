// v1.7.1 World Events:
// 1. Breakable Glass Windows with Realistic 3D Physics Shatter Shards + Dynamic Sun/Moon/Blood-Moon Floor Light Spill
// 2. Flare Gun (مسدس النجاة) -> On-Demand Cargo Plane Airdrop with Rich Survival Loot (Synced up to 6 Players, NO Boss)
// 3. Dedicated Flat-Ground Trader Shop House with Civilian Humanoid Trader, Interior Wall Displays, Daily Restock & Random Discounts (Synced up to 6 Players)
// 4. Base Defense Auto-Turret & Landmines + Blood Moon Dawn Survival Reward

import * as THREE from 'three';
import { clamp, lerp, canvasTexture, hasClearSight3D } from './utils.js';
const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
import { ITEMS } from './items.js';
import { buildWeaponMesh } from './weapons.js';

export const TRADER_DEALS = [
  // ── 🔫 الأسلحة (نفس مجسمات أسلحة اللاعب 3D/GLB) ──
  { id: 'buy_pistol',    cat: 'weapons',  previewItem: 'pistol',      label: 'مسدس 9 ملم + 24 طلقة',           cost: { gold: 2 }, give: { pistol: 1, ammo_9mm: 24 },     maxStock: 2 },
  { id: 'buy_shotgun',   cat: 'weapons',  previewItem: 'shotgun',     label: 'بندقية خرطوش + 12 طلقة',         cost: { gold: 3 }, give: { shotgun: 1, ammo_shell: 12 },  maxStock: 2 },
  { id: 'buy_rifle',     cat: 'weapons',  previewItem: 'rifle',       label: 'رشاش AKM + 30 طلقة',             cost: { gold: 4 }, give: { rifle: 1, ammo_762: 30 },      maxStock: 2 },
  { id: 'buy_m4',        cat: 'weapons',  previewItem: 'm4',          label: 'بندقية M4 + 30 طلقة',            cost: { gold: 4 }, give: { m4: 1, ammo_556: 30 },         maxStock: 2 },
  { id: 'buy_m60',       cat: 'weapons',  previewItem: 'm60',         label: 'بيكيسي PKM + 60 طلقة',           cost: { gold: 6 }, give: { m60: 1, ammo_762: 60 },        maxStock: 1 },
  { id: 'buy_sniper',    cat: 'weapons',  previewItem: 'sniper',      label: 'قناص + 10 طلقات .308',           cost: { gold: 6 }, give: { sniper: 1, ammo_sniper: 10 },  maxStock: 1 },
  { id: 'buy_flare_gun', cat: 'weapons',  previewItem: 'flare_gun',   label: 'مسدس النجاة (فلير) + طلقة',      cost: { gold: 5 }, give: { flare_gun: 1, flare_ammo: 1 }, maxStock: 1 },
  { id: 'buy_machete',   cat: 'weapons',  previewItem: 'machete',     label: 'ساطور قتالي',                    cost: { gold: 2 }, give: { machete: 1 },                  maxStock: 3 },
  { id: 'buy_bow',       cat: 'weapons',  previewItem: 'bow',         label: 'قوس صيد + 12 سهم',               cost: { gold: 2 }, give: { bow: 1, arrow: 12 },           maxStock: 2 },
  // ── 🧨 الذخيرة ──
  { id: 'buy_flare_ammo', cat: 'ammo',    previewItem: 'flare_ammo',  label: 'طلقات فلير ×2',                  cost: { gold: 3 }, give: { flare_ammo: 2 },               maxStock: 3 },
  { id: 'buy_9mm_am',     cat: 'ammo',    previewItem: 'ammo_9mm',    label: 'رصاص 9 ملم ×36',                 cost: { gold: 1 }, give: { ammo_9mm: 36 },                maxStock: 6 },
  { id: 'buy_shell_am',   cat: 'ammo',    previewItem: 'ammo_shell',  label: 'خرطوش ×18',                      cost: { gold: 2 }, give: { ammo_shell: 18 },              maxStock: 5 },
  { id: 'buy_556_am',     cat: 'ammo',    previewItem: 'ammo_556',    label: 'رصاص M4 (5.56) ×40',             cost: { gold: 2 }, give: { ammo_556: 40 },                maxStock: 5 },
  { id: 'buy_762_am',     cat: 'ammo',    previewItem: 'ammo_762',    label: 'رصاص AKM/PKM (7.62) ×40',        cost: { gold: 2 }, give: { ammo_762: 40 },                maxStock: 5 },
  { id: 'buy_sniper_am',  cat: 'ammo',    previewItem: 'ammo_sniper', label: 'رصاص قناص .308 ×12',             cost: { gold: 2 }, give: { ammo_sniper: 12 },             maxStock: 4 },
  // ── 🧰 المؤن والأدوات ──
  { id: 'buy_medkit',     cat: 'supplies', previewItem: 'medkit',       label: 'حقيبة إسعاف ×2',               cost: { gold: 2 }, give: { medkit: 2 },                   maxStock: 4 },
  { id: 'buy_foodpack',   cat: 'supplies', previewItem: 'canned',       label: 'طعام معلّب ×3 + ماء ×3',       cost: { gold: 1 }, give: { canned: 3, water_bottle: 3 },  maxStock: 6 },
  { id: 'buy_waterpack',  cat: 'supplies', previewItem: 'water_bottle', label: 'زجاجات ماء ×4 + مشروب ×2',     cost: { gold: 1 }, give: { water_bottle: 4, soda: 2 },    maxStock: 6 },
  { id: 'buy_rod',        cat: 'supplies', previewItem: 'fishing_rod',  label: 'سنارة صيد + فأس',              cost: { gold: 2 }, give: { fishing_rod: 1, axe: 1 },      maxStock: 2 },
  { id: 'buy_fuel',       cat: 'supplies', previewItem: 'fuel',         label: 'جالون وقود ×2 + عدة إصلاح',    cost: { gold: 2 }, give: { fuel: 2, repair_kit: 1 },      maxStock: 4 },
  // ── 🛡️ الدفاع ──
  { id: 'buy_turret',     cat: 'defense',  previewItem: 'turret',       label: 'برج رشاش آلي (دفاع)',          cost: { gold: 4 }, give: { turret: 1 },                   maxStock: 2 },
  { id: 'buy_mine',       cat: 'defense',  previewItem: 'landmine',     label: 'ألغام أرضية ×3',               cost: { gold: 2 }, give: { landmine: 3 },                 maxStock: 4 },
  // ── 🪙 البيع ──
  { id: 'sell_scrap',     cat: 'sell',     previewItem: 'scrap',        label: 'بيع 15 خردة ← 2 ذهب',          cost: { scrap: 15 }, give: { gold: 2 },                 maxStock: 8, isSell: true },
  { id: 'sell_iron',      cat: 'sell',     previewItem: 'iron',         label: 'بيع 6 حديد ← 2 ذهب',           cost: { iron: 6 },   give: { gold: 2 },                 maxStock: 8, isSell: true },
];

// Deterministic day hash so all 6 co-op players roll the exact same daily discount on the same day
function dayHash(day, seed = 171) {
  let x = ((day * 2654435761) ^ (seed * 374761393)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function makeLightSpillTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.48);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.42)');
    g.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Subtle window mullion cross shadow
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(w * 0.48, 0, w * 0.04, h);
    ctx.fillRect(0, h * 0.48, w, h * 0.04);
  });
}

function makeGlassShardGeo() {
  // Irregular triangular/faceted glass shard geometry
  const geo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    -0.07, -0.05, 0.008,
     0.08, -0.02, 0.008,
     0.01,  0.09, 0.008,
    -0.07, -0.05, -0.008,
     0.01,  0.09, -0.008,
     0.08, -0.02, -0.008,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

export class WorldEvents {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;

    // 1. Breakable Glass Windows + Dynamic Sun/Moon/Blood-Moon Floor Light Spill + Physics Shards
    this.windows = [];
    this.brokenIds = new Set();
    this.shards = [];
    this._glassMat = new THREE.MeshStandardMaterial({
      color: 0xaadfff, roughness: 0.08, metalness: 0.25,
      transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
    });
    this._shardGeo = makeGlassShardGeo();
    this._spillTex = makeLightSpillTexture();

    // 2. Flare Gun Projectiles & On-Demand Airdrop Plane (NO Boss!)
    this.flares = [];
    this.plane = null;
    this.airdrop = null;
    this.boss = null; // Removed per user request (deferred for better custom bosses)

    // 3. Dedicated Flat-Ground Trader Shop House + Civilian Humanoid Trader + Daily Stock & Discounts
    this.trader = null;
    this.traderDay = 1;
    this.traderDiscount = 0; // 0, 20, 25, or 30 (%)
    this.traderStock = {};
    this._initTraderDay(1, false);

    // 4. Blood Moon dawn reward tracking
    this._wasBloodMoon = false;
    this._bmRewardedDay = -1;

    // 5. Base Defense Auto-Turret & Landmines
    this._turretTimers = new WeakMap();

    // Ensure boss bar stays hidden
    const bar = document.getElementById('boss-bar');
    if (bar) bar.classList.add('hidden');
  }

  // ==================== 1. BREAKABLE GLASS WINDOWS + REALISTIC LIGHT SPILL ====================
  registerGlassWindow(x, y, z, w, h, rotY = 0, inX = 0, inZ = 1) {
    let floorY;
    if (x && typeof x === 'object') {
      ({ x, y, z, w, h, rotY = 0, floorY } = x);
      inX = Math.sin(rotY); inZ = Math.cos(rotY);
    }
    const id = this.windows.length;

    const frameGrp = new THREE.Group();
    frameGrp.position.set(x, y, z);
    frameGrp.rotation.y = rotY;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.82 });
    const t = 0.07;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, t, 0.14), frameMat); top.position.y = h / 2;
    const bot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, t, 0.14), frameMat); bot.position.y = -h / 2;
    const lft = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.14), frameMat); lft.position.x = -w / 2;
    const rgt = new THREE.Mesh(new THREE.BoxGeometry(t, h, 0.14), frameMat); rgt.position.x = w / 2;
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.035, h, 0.08), frameMat);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, 0.08), frameMat);
    frameGrp.add(top, bot, lft, rgt, mullionV, mullionH);

    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), this._glassMat);
    frameGrp.add(pane);
    this.scene.add(frameGrp);

    // Realistic floor light spill beneath the window (responds to Sun, Moon & Blood Moon!)
    const fY = floorY !== undefined ? floorY : (this.G.terrain ? this.G.terrain.getHeight(x, z) : y - h * 0.5 - 0.8);
    const spillMat = new THREE.MeshBasicMaterial({
      map: this._spillTex,
      color: 0xffdf9e,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.45, Math.max(1.5, h * 1.35)), spillMat);
    spill.rotation.x = -Math.PI / 2;
    spill.rotation.z = -rotY;
    // Offset slightly inward/under the window into the room!
    const inLen = Math.hypot(inX, inZ);
    const nx = inLen > 0.01 ? inX / inLen : Math.sin(rotY);
    const nz = inLen > 0.01 ? inZ / inLen : Math.cos(rotY);
    spill.position.set(x + nx * 0.95, fY + 0.03, z + nz * 0.95);
    this.scene.add(spill);

    const rec = {
      id, x, y, z, w, h, rotY, floorY: fY,
      nx, nz,
      broken: false,
      pane, frameGrp, spill, spillMat,
    };
    this.windows.push(rec);
    return rec;
  }

  hitGlassRay(origin, dir, maxDist = 120) {
    let hitWin = null, bestD = maxDist;
    for (const win of this.windows) {
      if (win.broken) continue;
      const dx = win.x - origin.x, dy = win.y - origin.y, dz = win.z - origin.z;
      const proj = dx * dir.x + dy * dir.y + dz * dir.z;
      if (proj < 0.2 || proj > bestD) continue;
      const px = origin.x + dir.x * proj;
      const py = origin.y + dir.y * proj;
      const pz = origin.z + dir.z * proj;
      const r = Math.max(win.w, win.h) * 0.58;
      if ((px - win.x) ** 2 + (py - win.y) ** 2 + (pz - win.z) ** 2 <= r * r) {
        bestD = proj;
        hitWin = win;
      }
    }
    if (hitWin) {
      this.shatterWindow(hitWin.id, true, dir);
      return hitWin;
    }
    return null;
  }

  hitGlassSphere(cx, cy, cz, radius = 1.5, isHands = false) {
    for (const win of this.windows) {
      if (win.broken) continue;
      const r = radius + Math.max(win.w, win.h) * 0.45;
      if ((cx - win.x) ** 2 + (cy - win.y) ** 2 + (cz - win.z) ** 2 <= r * r) {
        const dir = new THREE.Vector3(win.x - cx, 0.2, win.z - cz).normalize();
        if (isHands) {
          win.handHits = (win.handHits || 0) + 1;
          if (win.handHits < 2) {
            if (this.G.audio && this.G.audio.glassCrack) this.G.audio.glassCrack(win.x, win.y, win.z);
            if (this.G.particles) this.G.particles.burst(win.x, win.y, win.z, 0xd8f3ff, 6, 1.8, -3, 0.7, 0.45);
            if (win.pane) {
              win.pane.material = win.pane.material.clone();
              win.pane.material.opacity = 0.62;
              win.pane.material.color.setHex(0xe0f7ff);
            }
            return;
          }
        }
        this.shatterWindow(win.id, true, dir);
      }
    }
  }

  shatterWindow(winId, broadcast = true, hitDir = null) {
    const win = this.windows[winId];
    if (!win || win.broken) return;
    win.broken = true;
    this.brokenIds.add(winId);
    if (win.pane) win.pane.visible = false;
    if (this.G.audio && this.G.audio.glassBreak) this.G.audio.glassBreak(win.x, win.y, win.z);

    // Spawn 28 realistic physics glass shards that burst, tumble, bounce & settle on the floor for 4.5-6s, then fade out!
    const bx = hitDir ? hitDir.x : win.nx;
    const by = hitDir ? hitDir.y : 0.15;
    const bz = hitDir ? hitDir.z : win.nz;
    const count = 28;
    const cosR = Math.cos(win.rotY), sinR = Math.sin(win.rotY);

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0xe0f7ff : 0x99dcff,
        roughness: 0.06,
        metalness: 0.35,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this._shardGeo, mat);
      const sc = 0.55 + Math.random() * 1.15;
      mesh.scale.set(sc, sc * (0.7 + Math.random() * 0.7), 1);

      const lx = (Math.random() - 0.5) * win.w * 0.92;
      const ly = (Math.random() - 0.5) * win.h * 0.92;
      mesh.position.set(
        win.x + lx * cosR,
        win.y + ly,
        win.z - lx * sinR
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);

      const spd = 2.4 + Math.random() * 4.4;
      const vx = bx * spd + (Math.random() - 0.5) * 2.8;
      const vy = Math.max(-0.5, by * spd * 0.5) + 0.6 + Math.random() * 2.4;
      const vz = bz * spd + (Math.random() - 0.5) * 2.8;

      this.shards.push({
        mesh, mat,
        vx, vy, vz,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        floorY: win.floorY + 0.015,
        settled: false,
        life: 4.5 + Math.random() * 1.8, // stays on ground 4.5-6.3s then fades
        maxFade: 1.0,
      });
    }

    if (broadcast && this.G.mp && this.G.mp.broadcastWindowBreak) {
      this.G.mp.broadcastWindowBreak(winId, bx, by, bz);
    }
  }

  applyBrokenWindowsSync(ids) {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      const win = this.windows[Number(id)];
      if (win && !win.broken) {
        win.broken = true;
        this.brokenIds.add(Number(id));
        if (win.pane) win.pane.visible = false;
      }
    }
  }

  // ==================== 2. DEDICATED FLAT-GROUND TRADER SHOP HOUSE + CIVILIAN TRADER ====================
  _initTraderDay(day, notify = false) {
    this.traderDay = Math.max(1, Number(day) || 1);
    const seed = (this.G && this.G.worldSeed) ? Number(this.G.worldSeed) : 171;
    const r = dayHash(this.traderDay, seed);
    // ~50% chance of a daily discount (20%, 25%, or 30%), otherwise regular prices (0%)
    if (r < 0.20) this.traderDiscount = 30;
    else if (r < 0.36) this.traderDiscount = 25;
    else if (r < 0.52) this.traderDiscount = 20;
    else this.traderDiscount = 0;

    this.traderStock = {};
    for (const d of TRADER_DEALS) {
      this.traderStock[d.id] = d.maxStock;
    }

    if (notify && this.G && this.G.ui) {
      const msg = this.traderDiscount > 0
        ? `🏪 تجدّد مخزون التاجر لليوم ${this.traderDay} مع تخفيض ${this.traderDiscount}%!`
        : `🏪 تجدّد مخزون التاجر بالكامل لليوم ${this.traderDay}!`;
      this.G.ui.toast(msg, 4.5);
      const modal = document.getElementById('trader-modal');
      if (modal && !modal.classList.contains('hidden')) this.G.ui.renderTraderShop();
    }
  }

  getDealCost(deal) {
    const out = {};
    for (const [k, n] of Object.entries(deal.cost)) {
      if (deal.isSell || this.traderDiscount <= 0) {
        out[k] = n;
      } else {
        out[k] = Math.max(1, Math.round(n * (1 - this.traderDiscount / 100)));
      }
    }
    return out;
  }

  getDealStock(dealId) {
    if (this.traderStock[dealId] === undefined) {
      const d = TRADER_DEALS.find(x => x.id === dealId);
      return d ? d.maxStock : 0;
    }
    return this.traderStock[dealId];
  }

  _findFlatTraderSpot() {
    const T = this.G.terrain;
    const plot = T.sites && T.sites.find(q => q.type === 'trader');
    if (plot) return { x: plot.x, z: plot.z, y: plot.h };
    let bestX = 36, bestZ = 24, bestScore = 1e9;
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
      for (const rad of [28, 38, 48, 58]) {
        const cx = Math.cos(angle) * rad;
        const cz = Math.sin(angle) * rad;
        const h0 = T.getHeight(cx, cz);
        if (h0 < 2.2 || h0 > 24) continue;
        // Measure 5-point flatness across 7m x 7m footprint
        const hs = [
          h0,
          T.getHeight(cx + 3.4, cz + 3.0),
          T.getHeight(cx - 3.4, cz + 3.0),
          T.getHeight(cx + 3.4, cz - 3.0),
          T.getHeight(cx - 3.4, cz - 3.0),
        ];
        const minH = Math.min(...hs), maxH = Math.max(...hs);
        const slope = maxH - minH;
        const score = slope * 10 + Math.abs(rad - 36) * 0.04;
        if (score < bestScore) {
          bestScore = score;
          bestX = cx;
          bestZ = cz;
        }
      }
    }
    return { x: bestX, z: bestZ, y: T.getHeight(bestX, bestZ) };
  }

  _buildCivilianTraderNPC() {
    // Full articulated humanoid matching player proportions — NO military gear, clear face with eyes & hair!
    const npc = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0xd9a882, roughness: 0.72 });
    const hairM = new THREE.MeshStandardMaterial({ color: 0x241a13, roughness: 0.88 });
    const shirtM = new THREE.MeshStandardMaterial({ color: 0xe7d9c4, roughness: 0.85 });
    const jacketM = new THREE.MeshStandardMaterial({ color: 0x7c3f2c, roughness: 0.82 }); // warm civilian merchant jacket
    const apronM = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.86 });
    const pantsM = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.86 });
    const bootsM = new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.9 });
    const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const eyePupil = new THREE.MeshBasicMaterial({ color: 0x111827 });

    // Legs & Boots
    for (const sx of [-0.11, 0.11]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.17), pantsM);
      leg.position.set(sx, 0.44, 0);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.24), bootsM);
      boot.position.set(sx, 0.08, 0.03);
      npc.add(leg, boot);
    }

    // Torso (civilian shirt + open warm jacket + merchant apron)
    const torso = new THREE.Group();
    torso.position.y = 0.84;
    npc.add(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.23), shirtM);
    chest.position.y = 0.28;
    const jacketL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.55, 0.25), jacketM);
    jacketL.position.set(-0.145, 0.28, 0);
    const jacketR = jacketL.clone(); jacketR.position.x = 0.145;
    const jacketBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.55, 0.08), jacketM);
    jacketBack.position.set(0, 0.28, -0.10);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.04), apronM);
    apron.position.set(0, 0.16, 0.125);
    torso.add(chest, jacketL, jacketR, jacketBack, apron);

    // Arms & Hands resting forward near counter
    const armL = new THREE.Group();
    armL.position.set(-0.29, 0.49, 0);
    const sleeveL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.44, 0.14), jacketM);
    sleeveL.position.y = -0.18;
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.10), skin);
    handL.position.y = -0.44;
    armL.add(sleeveL, handL);
    armL.rotation.x = -0.58;
    torso.add(armL);

    const armR = new THREE.Group();
    armR.position.set(0.29, 0.49, 0);
    const sleeveR = sleeveL.clone();
    const handR = handL.clone();
    armR.add(sleeveR, handR);
    armR.rotation.x = -0.58;
    torso.add(armR);

    // Head with clear face, two eyes, eyebrows, nose, mouth, and full civilian hair!
    const head = new THREE.Group();
    head.position.set(0, 0.62, 0);
    torso.add(head);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.10, 8), skin);
    neck.position.y = -0.02;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.27, 0.25), skin);
    skull.position.y = 0.13;
    // Hair top, back, and sides
    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.09, 0.27), hairM);
    hairTop.position.set(0, 0.26, -0.01);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.19, 0.07), hairM);
    hairBack.position.set(0, 0.16, -0.115);
    const hairSideL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.18), hairM);
    hairSideL.position.set(-0.125, 0.20, -0.03);
    const hairSideR = hairSideL.clone(); hairSideR.position.x = 0.125;

    // Two clear eyes (+Z is front of trader facing out the shop window!)
    for (const ex of [-0.058, 0.058]) {
      const ew = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.016), eyeWhite);
      ew.position.set(ex, 0.155, 0.124);
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.020), eyePupil);
      ep.position.set(ex, 0.154, 0.128);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.014, 0.022), hairM);
      brow.position.set(ex, 0.192, 0.126);
      head.add(ew, ep, brow);
    }
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.032), skin);
    nose.position.set(0, 0.115, 0.132);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.012), new THREE.MeshBasicMaterial({ color: 0x7a4236 }));
    mouth.position.set(0, 0.068, 0.126);

    head.add(neck, skull, hairTop, hairBack, hairSideL, hairSideR, nose, mouth);

    npc.userData = { head, torso, armR };
    return npc;
  }

  spawnTraderCamp() {
    if (this.trader) return;
    const spot = this._findFlatTraderSpot();
    const tx = spot.x, tz = spot.z, ty = spot.y;

    const grp = new THREE.Group();
    grp.position.set(tx, ty, tz);

    const woodM = new THREE.MeshStandardMaterial({ color: 0x7c5434, roughness: 0.88 });
    const darkWoodM = new THREE.MeshStandardMaterial({ color: 0x47301d, roughness: 0.9 });
    const stoneM = new THREE.MeshStandardMaterial({ color: 0x575d66, roughness: 0.92 });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x3b4d3e, roughness: 0.85 });
    const awningRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.78 });
    const awningCream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });

    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
      return m;
    };

    // 1. Solid leveled stone & timber foundation deck (extends 1.6m down into terrain so zero floating edges!)
    addBox(7.4, 1.8, 6.2, stoneM, 0, -0.78, 0);
    addBox(7.0, 0.16, 5.8, darkWoodM, 0, 0.16, 0);
    const floorY = 0.24;

    // 2. Trader Shop House Walls (6.2m wide x 4.6m deep x 3.1m tall)
    // Back wall (-Z = -2.3), Left wall (-X = -3.1), Right wall (+X = +3.1)
    addBox(6.2, 3.1, 0.24, woodM, 0, floorY + 1.55, -2.3);
    addBox(0.24, 3.1, 4.6, woodM, -3.1, floorY + 1.55, 0);
    addBox(0.24, 3.1, 4.6, woodM, 3.1, floorY + 1.55, 0);

    // Front wall (+Z = +2.3) with WIDE OPEN SERVING WINDOW (x = -1.25..+1.25, y = 1.05..2.45)
    addBox(1.85, 3.1, 0.24, woodM, -2.175, floorY + 1.55, 2.3); // front left
    addBox(1.85, 3.1, 0.24, woodM, 2.175, floorY + 1.55, 2.3);  // front right
    addBox(2.5, 1.05, 0.24, woodM, 0, floorY + 0.525, 2.3);     // below counter
    addBox(2.5, 0.65, 0.24, woodM, 0, floorY + 2.775, 2.3);     // header above window
    // Wide serving counter ledge at the window
    addBox(2.8, 0.12, 0.62, darkWoodM, 0, floorY + 1.08, 2.32);

    // Roof + Striped Front Awning
    addBox(6.9, 0.24, 5.3, roofM, 0, floorY + 3.22, 0);
    addBox(6.4, 0.42, 4.7, roofM, 0, floorY + 3.52, 0);
    for (let i = 0; i < 6; i++) {
      const sx = -1.25 + i * 0.5;
      addBox(0.49, 0.08, 1.05, i % 2 === 0 ? awningRed : awningCream, sx, floorY + 2.52, 2.82, 0.24);
    }

    // Shop Signboard ("متجر التاجر")
    const signTex = canvasTexture(256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#3b2414';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🏪 متجر التاجر', w / 2, h / 2);
    });
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.58),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signMesh.position.set(0, floorY + 3.05, 2.48);
    grp.add(signMesh);

    // Warm Hanging Lanterns (front window + interior warm light)
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffe484 });
    addBox(0.18, 0.26, 0.18, lanternMat, -1.35, floorY + 2.30, 2.58);
    addBox(0.18, 0.26, 0.18, lanternMat, 1.35, floorY + 2.30, 2.58);
    const shopLight = new THREE.PointLight(0xffcf77, 1.8, 16, 1.6);
    shopLight.position.set(0, floorY + 2.35, 1.1);
    grp.add(shopLight);

    // 3. INTERIOR WALL DISPLAYS (visible right behind the Trader through the open window!)
    // Back-left Weapon Rack mounting Mustafa's ACTUAL 3D/GLB weapons (AKM, M4, Sniper, Pistol, Flare Gun)!
    addBox(2.4, 1.65, 0.08, darkWoodM, -1.45, floorY + 1.85, -2.14);
    const mountRealWeapon = (wid, wx, wy, wz, sc = 1.15) => {
      try {
        const wm = buildWeaponMesh(wid, false);
        const holder = new THREE.Group();
        holder.position.set(wx, wy, wz);
        wm.rotation.y = Math.PI / 2;
        wm.scale.setScalar(sc);
        holder.add(wm);
        grp.add(holder);
        // Wooden rack pegs underneath
        addBox(0.05, 0.05, 0.14, darkWoodM, wx - 0.28, wy - 0.07, wz - 0.04);
        addBox(0.05, 0.05, 0.14, darkWoodM, wx + 0.28, wy - 0.07, wz - 0.04);
      } catch {}
    };
    mountRealWeapon('rifle',     -1.45, floorY + 2.38, -1.98, 1.12); // AKM (GLB)
    mountRealWeapon('m4',        -1.45, floorY + 1.94, -1.98, 1.12); // M4A1 (GLB)
    mountRealWeapon('pistol',    -1.92, floorY + 1.46, -1.98, 1.25); // Pistol (GLB)
    mountRealWeapon('flare_gun', -1.02, floorY + 1.46, -1.98, 1.35); // Flare Gun (3D)

    // Front Porch Wooden Step + Solid Support Pillars
    addBox(3.4, 0.14, 0.95, darkWoodM, 0, 0.06, 3.25);
    addBox(0.16, 2.5, 0.16, darkWoodM, -2.9, floorY + 1.25, 2.95);
    addBox(0.16, 2.5, 0.16, darkWoodM,  2.9, floorY + 1.25, 2.95);

    // Night-Time Closing Wooden Shutter + "مغلق ليلاً" Sign over the serving window!
    const shutterGrp = new THREE.Group();
    const shutterBoard = new THREE.Mesh(new THREE.BoxGeometry(2.56, 1.42, 0.10), darkWoodM);
    shutterGrp.add(shutterBoard);
    const closedTex = canvasTexture(256, 96, (ctx, w, h) => {
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🌙 مغلق ليلاً', w / 2, h * 0.36);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('يفتح صباحاً للشراء', w / 2, h * 0.72);
    });
    const closedSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.68),
      new THREE.MeshBasicMaterial({ map: closedTex })
    );
    closedSign.position.z = 0.065;
    shutterGrp.add(closedSign);
    shutterGrp.position.set(0, floorY + 1.78, 2.34);
    shutterGrp.visible = false;
    grp.add(shutterGrp);

    // Back-right Supply Shelves with Ammo Boxes, Medkits, Canned Food & Water/Soda Bottles!
    for (const sy of [1.25, 1.75, 2.25]) {
      addBox(2.2, 0.07, 0.44, darkWoodM, 1.45, floorY + sy, -1.96);
    }
    const medWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const medRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const ammoGreen = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.65 });
    const ammoGold = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.45, metalness: 0.5 });
    const canMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4, metalness: 0.4 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, transparent: true, opacity: 0.85 });
    const sodaMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });

    // Top shelf: Red/White Medkits & Bandages
    for (const mx of [0.75, 1.30, 1.85]) {
      addBox(0.36, 0.24, 0.24, medWhite, mx, floorY + 2.40, -1.95);
      addBox(0.16, 0.05, 0.26, medRed, mx, floorY + 2.40, -1.95);
      addBox(0.05, 0.16, 0.26, medRed, mx, floorY + 2.40, -1.95);
    }
    // Middle shelf: Ammo Boxes
    for (let i = 0; i < 4; i++) {
      const ax = 0.65 + i * 0.52;
      addBox(0.38, 0.22, 0.24, i % 2 === 0 ? ammoGreen : ammoGold, ax, floorY + 1.90, -1.95);
    }
    // Bottom shelf: Food Cans + Water & Soda Bottles
    for (let i = 0; i < 3; i++) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10), canMat);
      can.position.set(0.62 + i * 0.26, floorY + 1.40, -1.95);
      grp.add(can);
    }
    for (let i = 0; i < 4; i++) {
      const btl = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.28, 10), i % 2 === 0 ? waterMat : sodaMat);
      btl.position.set(1.52 + i * 0.22, floorY + 1.43, -1.95);
      grp.add(btl);
    }

    // 4. Civilian Humanoid Trader standing right inside behind the serving window (+Z = +1.55)
    const npc = this._buildCivilianTraderNPC();
    npc.position.set(0, floorY, 1.55);
    grp.add(npc);

    this.scene.add(grp);
    if (this.G.engine && typeof this.G.engine.applyToObject === 'function') {
      this.G.engine.applyToObject(grp);
    }

    // Interaction point is right in front of the open serving window (z + 2.95)
    this.trader = {
      kind: 'trader',
      x: tx,
      y: ty + floorY,
      z: tz + 2.95,
      houseX: tx,
      houseZ: tz,
      safeRadius: 14,
      grp,
      npc,
      shutterGrp,
      shopLight,
      closed: false,
    };

    // Register 100% SOLID walkable floor deck, front step, house walls, roof, awning & pillars in G.grid (ZERO walk-through meshes!)
    if (this.G.grid && typeof this.G.grid.add === 'function') {
      // Solid walkable wooden foundation deck & front porch
      this.G.grid.add({
        kind: 'box', x: tx, z: tz, hx: 3.7, hz: 3.1,
        solid: true, minY: ty - 1.6, top: ty + floorY, ref: { kind: 'floor' },
      });
      // Solid front step
      this.G.grid.add({
        kind: 'box', x: tx, z: tz + 3.25, hx: 1.75, hz: 0.5,
        solid: true, minY: ty - 0.2, top: ty + 0.13, ref: { kind: 'floor' },
      });
      // Solid shop cabin walls + counter
      this.G.grid.add({
        kind: 'box', x: tx, z: tz, hx: 3.30, hz: 2.50,
        solid: true, minY: ty + floorY, top: ty + floorY + 3.15, ref: { kind: 'wall' },
      });
      // Solid stepped Trader house roof (lower eaves + upper crown) & front striped awning!
      this.G.grid.add({
        kind: 'box', x: tx, z: tz, hx: 3.48, hz: 2.68,
        solid: true, isCeiling: true, minY: ty + floorY + 3.08, top: ty + floorY + 3.38, ref: { kind: 'ceiling' },
      });
      this.G.grid.add({
        kind: 'box', x: tx, z: tz, hx: 3.22, hz: 2.38,
        solid: true, isCeiling: true, minY: ty + floorY + 3.32, top: ty + floorY + 3.74, ref: { kind: 'ceiling' },
      });
      this.G.grid.add({
        kind: 'box', x: tx, z: tz + 2.82, hx: 1.55, hz: 0.56,
        solid: true, isCeiling: true, minY: ty + floorY + 2.38, top: ty + floorY + 2.68, ref: { kind: 'ceiling' },
      });
      // Solid front porch pillars
      this.G.grid.add({ kind: 'box', x: tx - 2.9, z: tz + 2.95, hx: 0.14, hz: 0.14, solid: true, top: ty + floorY + 2.6, ref: { kind: 'wall' } });
      this.G.grid.add({ kind: 'box', x: tx + 2.9, z: tz + 2.95, hx: 0.14, hz: 0.14, solid: true, top: ty + floorY + 2.6, ref: { kind: 'wall' } });
      // Generous interactable Trader window node covering the entire front porch!
      this.G.grid.add({
        kind: 'circle', x: tx, z: tz + 3.05, r: 2.15,
        solid: false, ref: this.trader,
      });
    }
  }

  isTraderClosed() {
    return !!(this.G && this.G.sky && this.G.sky.isNight);
  }

  executeTrade(dealId, fromRemote = false) {
    const deal = TRADER_DEALS.find(d => d.id === dealId);
    if (!deal) return false;
    const rem = this.getDealStock(dealId);
    if (rem <= 0) {
      if (!fromRemote && this.G.ui && this.G.ui.toast) this.G.ui.toast('📦 نفد هذا الغرض من المخزون — يتجدد غداً!');
      return false;
    }

    const effCost = this.getDealCost(deal);
    if (!fromRemote) {
      const inv = this.G.inv;
      for (const [k, n] of Object.entries(effCost)) {
        if (!inv.has(k, n)) {
          if (this.G.ui && this.G.ui.toast) this.G.ui.toast('❌ مواردك لا تكفي لإتمام الصفقة!');
          return false;
        }
      }
      for (const [k, n] of Object.entries(effCost)) inv.remove(k, n);
      for (const [k, n] of Object.entries(deal.give)) inv.add(k, n);
      if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
      if (this.G.ui) {
        if (this.G.ui.updateHotbar) this.G.ui.updateHotbar();
        if (this.G.ui.toast) this.G.ui.toast(`✅ ${deal.isSell ? 'تم البيع' : 'تم الشراء'}: ${deal.label}`);
      }
    }

    this.traderStock[dealId] = Math.max(0, rem - 1);

    if (!fromRemote && this.G.mp && this.G.mp.broadcastTraderBuy) {
      this.G.mp.broadcastTraderBuy(dealId, this.traderDay, this.traderStock[dealId]);
    }

    if (this.G.ui && this.G.ui.renderTraderShop) this.G.ui.renderTraderShop();
    return true;
  }

  applyTraderSync(day, stockObj, discount) {
    if (day && Number(day) !== this.traderDay) {
      this._initTraderDay(Number(day), false);
    }
    if (typeof discount === 'number' && Number.isFinite(discount)) {
      this.traderDiscount = discount;
    }
    if (stockObj && typeof stockObj === 'object') {
      for (const [k, v] of Object.entries(stockObj)) {
        this.traderStock[k] = Math.max(0, Number(v) || 0);
      }
    }
    const modal = document.getElementById('trader-modal');
    if (modal && !modal.classList.contains('hidden') && this.G.ui && this.G.ui.renderTraderShop) {
      this.G.ui.renderTraderShop();
    }
  }

  // ==================== 3. FLARE GUN -> ON-DEMAND CARGO PLANE & AIRDROP ====================
  launchFlare(origin, dir, broadcast = true, forcedDropX = null, forcedDropZ = null) {
    const G = this.G;
    // Aim upward into the sky even if player fired slightly low
    const d = dir.clone();
    d.y = Math.max(0.55, d.y);
    d.normalize();

    const dropX = forcedDropX !== null ? forcedDropX : clamp(origin.x + d.x * 26, -240, 240);
    const dropZ = forcedDropZ !== null ? forcedDropZ : clamp(origin.z + d.z * 26, -240, 240);

    // Bright glowing flare orb
    const grp = new THREE.Group();
    grp.position.copy(origin);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff3b1f })
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff8833, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    grp.add(core, halo);
    this.scene.add(grp);

    this.flares.push({
      grp,
      vx: d.x * 34,
      vy: d.y * 34 + 6,
      vz: d.z * 34,
      life: 3.4,
      smokeT: 0,
      planeCalled: false,
      dropX,
      dropZ,
    });

    if (G.ui) G.ui.toast('🚨 تم إطلاق إشارة النجاة! طائرة الإمداد في طريقها إلى موقعك...', 4.5);

    if (broadcast && G.mp && G.mp.broadcastFlareAirdrop) {
      G.mp.broadcastFlareAirdrop(origin.x, origin.y, origin.z, d.x, d.y, d.z, dropX, dropZ);
    }
  }

  _spawnPlaneTo(dropX, dropZ) {
    // Replace any previous unlooted crate cleanly if a new flare is fired
    const startX = dropX - 180;
    const planeY = this.G.terrain.getHeight(dropX, dropZ) + 46;

    const grp = new THREE.Group();
    const hullM = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65, metalness: 0.35 });
    const wingM = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, 2.4), hullM);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 1.8), hullM); nose.position.set(6.0, -0.2, 0);
    const wings = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.35, 16.5), wingM); wings.position.set(0.5, 0.4, 0);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.0, 0.3), wingM); tail.position.set(-4.8, 1.8, 0);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.25, 5.4), wingM); tailH.position.set(-4.8, 0.8, 0);
    grp.add(body, nose, wings, tail, tailH);
    grp.position.set(startX, planeY, dropZ);
    this.scene.add(grp);

    this.plane = { grp, x: startX, y: planeY, z: dropZ, dropX, dropZ, dropped: false, speed: 46 };
    if (this.G.audio && this.G.audio.planeFlyover) this.G.audio.planeFlyover();
  }

  _dropAirdropCrate(x, y, z) {
    if (this.airdrop && this.airdrop.grp) this.scene.remove(this.airdrop.grp);

    const grp = new THREE.Group();
    const crateM = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.55, metalness: 0.25 });
    const trimM = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.05, 1.25), crateM);
    box.position.y = 0.52;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.16, 1.30), trimM);
    band.position.y = 0.52;
    const chute = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, roughness: 0.85 })
    );
    chute.position.y = 3.2;
    grp.add(box, band, chute);
    grp.position.set(x, y, z);
    this.scene.add(grp);

    const landY = this.G.terrain.getHeight(x, z);
    this.airdrop = {
      kind: 'airdrop',
      x, y, z, landY,
      landed: false,
      opened: false,
      grp, chute,
      smokeT: 0,
    };
    if (this.G.ui) this.G.ui.toast('📦 تم إسقاط صندوق الإمداد بالمظلة! اتبع الدخان الأحمر', 4.5);
  }

  openAirdrop(broadcast = true) {
    if (!this.airdrop || this.airdrop.opened) return;
    this.airdrop.opened = true;
    const { x, landY, z } = this.airdrop;
    if (this.G.audio) this.G.audio.pickup();

    // Rich survival loot requested by Mustafa: lots of food, drinks, ammo, fishing rod, axe & meds!
    if (broadcast && this.G.props && this.G.props.spawnDrop) {
      const loot = [
        ['canned', 5],
        ['cooked_fish', 3],
        ['berries', 6],
        ['water_bottle', 4],
        ['soda', 3],
        ['ammo_9mm', 30],
        ['ammo_556', 45],
        ['ammo_762', 45],
        ['ammo_shell', 12],
        ['ammo_sniper', 10],
        ['fishing_rod', 1],
        ['axe', 1],
        ['medkit', 2],
        ['bandage', 3],
      ];
      loot.forEach(([id, qty], i) => {
        const ang = (i / loot.length) * Math.PI * 2;
        const r = 1.0 + (i % 3) * 0.55;
        this.G.props.spawnDrop(id, qty, x + Math.cos(ang) * r, landY + 0.6, z + Math.sin(ang) * r);
      });
    }

    if (this.G.ui) this.G.ui.toast('🎁 تم فتح صندوق الإمداد! طعام وذخيرة ومشروبات وأدوات بانتظارك!', 4.5);
    if (this.airdrop._gridItem && this.G.grid && typeof this.G.grid.remove === 'function') {
      this.G.grid.remove(this.airdrop._gridItem);
    }
    if (this.airdrop.grp) this.scene.remove(this.airdrop.grp);
    this.airdrop = null;

    if (broadcast && this.G.mp && this.G.mp.broadcastAirdropOpen) {
      this.G.mp.broadcastAirdropOpen();
    }
  }

  // ==================== 4. MAIN UPDATE LOOP ====================
  update(dt) {
    const G = this.G;
    if (!G || !G.player) return;

    // 4a. Daily Trader Restock & Random Daily Discount when a new day starts
    if (G.sky && G.sky.day && G.sky.day > this.traderDay) {
      this._initTraderDay(G.sky.day, true);
    }

    // 4b. Dynamic Window Floor Light Spill (Day Sun / Night Moon / Blood Moon!)
    if (G.sky && this.windows.length > 0) {
      const isNight = !!G.sky.isNight;
      const isBlood = !!G.sky.bloodMoon;
      const sunY = G.sky.sunDir ? Math.max(0, G.sky.sunDir.y) : 0.4;
      const px = G.player.pos.x, pz = G.player.pos.z;

      let targetCol = 0xffdf9e;
      let baseOp = 0;
      if (!isNight) {
        targetCol = 0xffdf9e;
        baseOp = clamp(sunY * 0.42, 0.05, 0.34);
      } else if (isBlood) {
        targetCol = 0xff2e2e;
        baseOp = 0.34;
      } else {
        targetCol = 0x9ec5ff;
        baseOp = 0.22;
      }

      for (const win of this.windows) {
        if (!win.spill || !win.spillMat) continue;
        const d2 = (win.x - px) ** 2 + (win.z - pz) ** 2;
        if (d2 > 52 * 52) {
          win.spill.visible = false;
          continue;
        }
        win.spill.visible = baseOp > 0.02;
        win.spillMat.color.setHex(targetCol);
        win.spillMat.opacity = win.broken ? Math.min(0.48, baseOp * 1.32) : baseOp;
      }
    }

    // 4c. Realistic 3D Physics Glass Shards (fall, tumble, bounce, settle on floor, fade after 4.5-6s)
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mat.dispose();
        this.shards.splice(i, 1);
        continue;
      }
      if (!s.settled) {
        s.vy -= 14.5 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.mesh.rotation.x += s.rx * dt;
        s.mesh.rotation.y += s.ry * dt;
        s.mesh.rotation.z += s.rz * dt;

        const terrY = G.terrain ? G.terrain.getHeight(s.mesh.position.x, s.mesh.position.z) : s.floorY;
        const groundY = Math.max(s.floorY, terrY + 0.015);
        if (s.mesh.position.y <= groundY) {
          s.mesh.position.y = groundY;
          if (Math.abs(s.vy) > 1.8) {
            s.vy = -s.vy * 0.28;
            s.vx *= 0.45;
            s.vz *= 0.45;
            s.rx *= 0.4; s.ry *= 0.4; s.rz *= 0.4;
          } else {
            s.settled = true;
            // Lay shard flat on the ground
            s.mesh.rotation.x = Math.PI / 2;
          }
        }
      }
      // Smooth fade out during the last 1.0 second
      if (s.life < s.maxFade) {
        const u = clamp(s.life / s.maxFade, 0, 1);
        s.mat.opacity = 0.82 * u;
        s.mesh.scale.multiplyScalar(0.985);
      }
    }

    // 4d. Active Flare Gun Projectiles -> Call Cargo Plane
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.vy -= 5.2 * dt;
      f.grp.position.x += f.vx * dt;
      f.grp.position.y += f.vy * dt;
      f.grp.position.z += f.vz * dt;
      f.smokeT += dt;
      if (f.smokeT >= 0.05 && G.particles) {
        f.smokeT = 0;
        G.particles.burst(f.grp.position.x, f.grp.position.y, f.grp.position.z, 0xff5522, 2, 0.9, -0.4, 0.9, 0.7);
      }
      if (!f.planeCalled && f.life < 1.5) {
        f.planeCalled = true;
        this._spawnPlaneTo(f.dropX, f.dropZ);
      }
      if (f.life <= 0) {
        this.scene.remove(f.grp);
        this.flares.splice(i, 1);
      }
    }

    // 4e. Cargo Plane Flyover
    if (this.plane) {
      const pl = this.plane;
      pl.x += pl.speed * dt;
      pl.grp.position.set(pl.x, pl.y, pl.z);
      if (!pl.dropped && pl.x >= pl.dropX) {
        pl.dropped = true;
        this._dropAirdropCrate(pl.dropX, pl.y - 2, pl.dropZ);
      }
      if (pl.x > pl.dropX + 210) {
        this.scene.remove(pl.grp);
        this.plane = null;
      }
    }

    // 4f. Airdrop Parachute & Red Smoke Flare
    if (this.airdrop) {
      const ad = this.airdrop;
      if (!ad.landed) {
        ad.y -= 7.2 * dt;
        if (ad.y <= ad.landY) {
          ad.y = ad.landY;
          ad.landed = true;
          if (ad.chute) ad.chute.visible = false;
          if (G.grid && typeof G.grid.add === 'function' && !ad._gridItem) {
            ad._gridItem = { kind: 'circle', x: ad.x, z: ad.z, r: 0.95, solid: true, top: ad.landY + 1.2, ref: ad };
            G.grid.add(ad._gridItem);
          }
        }
        ad.grp.position.set(ad.x, ad.y, ad.z);
      } else {
        ad.smokeT += dt;
        if (ad.smokeT > 0.25 && G.particles) {
          ad.smokeT = 0;
          G.particles.burst(ad.x, ad.landY + 1.2, ad.z, 0xef4444, 2, 0.8, 2.2, 1.4, 1.2);
        }
      }
    }

    // 4g. Trader Day/Night Open-Close Schedule + Safe Zone Repulsion + Subtle Trader Animation
    if (this.trader) {
      const isNightNow = !!(G.sky && G.sky.isNight);
      if (this.trader.closed !== isNightNow) {
        this.trader.closed = isNightNow;
        if (this.trader.shutterGrp) this.trader.shutterGrp.visible = isNightNow;
        if (this.trader.npc) this.trader.npc.visible = !isNightNow;
        if (this.trader.shopLight) this.trader.shopLight.intensity = isNightNow ? 0.35 : 1.8;
        if (isNightNow) {
          const modal = document.getElementById('trader-modal');
          if ((modal && !modal.classList.contains('hidden')) || (G.ui && G.ui.traderOpen)) {
            if (G.ui && typeof G.ui.closeTraderShop === 'function') G.ui.closeTraderShop();
            else if (modal) modal.classList.add('hidden');
            if (G.ui && G.ui.toast) G.ui.toast('🌙 أغلق التاجر محله مع حلول الليل! يفتح صباحاً.', 4);
          }
        }
      }
      if (!isNightNow && this.trader.npc && this.trader.npc.userData) {
        const tNow = performance.now() * 0.0025;
        const { head, torso } = this.trader.npc.userData;
        if (torso) torso.position.y = 0.84 + Math.sin(tNow) * 0.012;
        if (head) {
          const dx = G.player.pos.x - this.trader.houseX;
          const dz = G.player.pos.z - (this.trader.houseZ + 1.55);
          if (dx * dx + dz * dz < 14 * 14) {
            const lookY = clamp(Math.atan2(dx, dz), -0.75, 0.75);
            head.rotation.y = lerp(head.rotation.y, lookY, Math.min(1, dt * 5));
          }
        }
      }
      if (G.zombies && G.zombies.list) {
        for (const z of G.zombies.list) {
          if (!z.alive) continue;
          const d = dist2D(z.pos.x, z.pos.z, this.trader.houseX, this.trader.houseZ);
          if (d < this.trader.safeRadius && d > 0.1) {
            const push = (this.trader.safeRadius - d) * 0.6;
            z.pos.x += ((z.pos.x - this.trader.houseX) / d) * push;
            z.pos.z += ((z.pos.z - this.trader.houseZ) / d) * push;
          }
        }
      }
    }

    // 4h. Blood Moon Dawn Survival Reward
    if (G.sky) {
      if (G.sky.bloodMoon) {
        this._wasBloodMoon = true;
      } else if (this._wasBloodMoon && !G.sky.isNight && this._bmRewardedDay !== G.sky.day) {
        this._wasBloodMoon = false;
        this._bmRewardedDay = G.sky.day;
        if (G.player.hp > 0) {
          G.inv.add('gold', 6);
          if (G.ach) G.ach.addXp(250, 'النجاة من ليلة القمر الدموي');
          G.ui.toast('🌅 نجوت من ليلة القمر الدموي! +250 XP و +6 ذهب', 5);
        }
      }
    }

    // 4i. Base Defense Auto-Turret & Landmines (v1.8.1: strict 3D Line-of-Sight — NEVER shoots through walls, floors, roofs, closed doors, or hills!)
    if (G.structures && G.structures.list && G.zombies && G.zombies.list) {
      for (let i = G.structures.list.length - 1; i >= 0; i--) {
        const s = G.structures.list[i];
        if (!s || s.hp <= 0) continue;
        if (s.type === 'landmine') {
          let triggered = false;
          for (const z of G.zombies.list) {
            if (!z.alive || z.sleeping) continue;
            if (Math.abs(z.pos.y - s.y) > 1.8) continue;
            if (dist2D(z.pos.x, z.pos.z, s.x, s.z) < 1.85
                && hasClearSight3D(G.grid, G.terrain, s.x, s.y + 0.28, s.z, z.pos.x, z.pos.y + 0.65, z.pos.z, s, false)) {
              triggered = true;
              break;
            }
          }
          if (triggered) {
            if (G.audio && G.audio.explosion) G.audio.explosion(s.x, s.y + 0.5, s.z);
            if (G.particles) G.particles.burst(s.x, s.y + 0.5, s.z, 0xff6b00, 28, 8.5, -10, 2.2, 0.85);
            for (const z of G.zombies.list.slice()) {
              if (z.alive && Math.abs(z.pos.y - s.y) < 2.6 && dist2D(z.pos.x, z.pos.z, s.x, s.z) < 5.5
                  && hasClearSight3D(G.grid, G.terrain, s.x, s.y + 0.35, s.z, z.pos.x, z.pos.y + 0.9, z.pos.z, s, false)) {
                G.zombies.damage(z, 260, false, (z.pos.x - s.x) * 4, (z.pos.z - s.z) * 4, new THREE.Vector3(z.pos.x, z.pos.y + 1, z.pos.z));
              }
            }
            if (G.caves && G.caves.dwellers) {
              for (const dw of G.caves.dwellers.slice()) {
                if (dw.alive && dist2D(dw.pos.x, dw.pos.z, s.x, s.z) < 5.5 && Math.abs(dw.pos.y - s.y) < 2.6
                    && hasClearSight3D(G.grid, G.terrain, s.x, s.y + 0.35, s.z, dw.pos.x, dw.pos.y + 0.9, dw.pos.z, s, false)) {
                  G.caves.damage(dw, 260, false, (dw.pos.x - s.x) * 4, (dw.pos.z - s.z) * 4);
                }
              }
            }
            G.structures.damage(s, 9999);
          }
        } else if (s.type === 'turret') {
          const cd = (this._turretTimers.get(s) || 0) - dt;
          if (cd <= 0) {
            const mx = s.x, my = s.y + 1.05, mz = s.z;
            let bestZ = null, bestD = 22, bestAimY = 1.1;
            let bestDw = null;
            for (const z of G.zombies.list) {
              if (!z.alive || z.sleeping) continue;
              const d = dist2D(z.pos.x, z.pos.z, mx, mz);
              if (d >= bestD) continue;
              const sc = (z.spec && z.spec.scale) || 1;
              const torsoY = z.pos.y + (z.crawling ? 0.44 : 1.08 * sc);
              const headY = z.pos.y + (z.crawling ? 0.52 : 1.48 * sc);
              const canSeeTorso = hasClearSight3D(G.grid, G.terrain, mx, my, mz, z.pos.x, torsoY, z.pos.z, s, true);
              const canSeeHead = !canSeeTorso && !z.crawling && hasClearSight3D(G.grid, G.terrain, mx, my, mz, z.pos.x, headY, z.pos.z, s, true);
              if (!canSeeTorso && !canSeeHead) continue;
              bestD = d;
              bestZ = z;
              bestAimY = canSeeTorso ? torsoY : headY;
            }
            if (G.caves && G.caves.dwellers) {
              for (const dw of G.caves.dwellers) {
                if (!dw.alive || Math.abs(dw.pos.y - s.y) > 4.5) continue;
                const d = dist2D(dw.pos.x, dw.pos.z, mx, mz);
                if (d >= bestD) continue;
                const dwY = dw.pos.y + 1.05;
                if (!hasClearSight3D(G.grid, G.terrain, mx, my, mz, dw.pos.x, dwY, dw.pos.z, s, true)) continue;
                bestD = d;
                bestZ = null;
                bestDw = dw;
                bestAimY = dwY;
              }
            }
            if (bestZ || bestDw) {
              const tgt = bestZ || bestDw;
              this._turretTimers.set(s, 0.38);
              const aimYaw = Math.atan2(tgt.pos.x - mx, tgt.pos.z - mz);
              if (s.mesh) s.mesh.rotation.y = aimYaw;
              const barrelX = mx + Math.sin(aimYaw) * 0.78;
              const barrelZ = mz + Math.cos(aimYaw) * 0.78;
              if (G.audio) {
                const pDist = G.player ? dist2D(G.player.pos.x, G.player.pos.z, mx, mz) : 0;
                if (typeof G.audio.shot3D === 'function') G.audio.shot3D('m4', pDist, mx, my, mz);
                else G.audio.shot('m4');
              }
              if (G.particles) {
                G.particles.burst(barrelX, my, barrelZ, 0xffd166, 5, 3.0, -2, 0.9, 0.22);
                if (typeof G.particles.tracer === 'function') {
                  G.particles.tracer(new THREE.Vector3(barrelX, my, barrelZ), new THREE.Vector3(tgt.pos.x, bestAimY, tgt.pos.z), 0xffe066);
                }
              }
              const kx = (tgt.pos.x - mx) * 0.4, kz = (tgt.pos.z - mz) * 0.4;
              if (bestZ) G.zombies.damage(bestZ, 34, false, kx, kz, new THREE.Vector3(bestZ.pos.x, bestAimY, bestZ.pos.z));
              else G.caves.damage(bestDw, 34, false, kx, kz);
            }
          } else {
            this._turretTimers.set(s, cd);
          }
        }
      }
    }
  }
}
