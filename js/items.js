// Item definitions, crafting recipes, Green/Red crate loot tables, and inventory.

export const ITEMS = {
  // resources
  wood: { name: 'خشب', icon: '🪵', type: 'res' },
  stone: { name: 'حجر', icon: '🪨', type: 'res' },
  fiber: { name: 'ألياف', icon: '🌿', type: 'res' },
  scrap: { name: 'خردة معدنية', icon: '🔩', type: 'res' },
  iron: { name: 'خام الحديد', icon: '⛓️', type: 'res' },
  gold: { name: 'ذهب خالص', icon: '🪙', type: 'res' },
  coal: { name: 'فحم حجري', icon: '⬛', type: 'res' },
  cloth: { name: 'قماش', icon: '🧵', type: 'res' },
  fuel: { name: 'جالون وقود', icon: '⛽', type: 'res' },
  repair_kit: { name: 'عدة إصلاح', icon: '🧰', type: 'res' },
  // consumables (+20% food & drink restoration in v1.7.9.3!)
  berries: { name: 'توت بري', icon: '🫐', type: 'food', food: 14, water: 5 },
  raw_fish: { name: 'سمك طازج', icon: '🐟', type: 'food', food: 22, water: 7 },
  raw_meat: { name: 'لحم نيء', icon: '🥩', type: 'food', food: 24, water: 0 },
  cooked_meat: { name: 'لحم مشوي', icon: '🍖', type: 'food', food: 82, water: 0, heal: 20, stamina: 22 },
  wool: { name: 'صوف', icon: '🧶', type: 'res' },
  leather: { name: 'جلد', icon: '🟫', type: 'res' },
  cooked_fish: { name: 'سمك مشوي', icon: '🍣', type: 'food', food: 66, water: 14, heal: 18, stamina: 25 },
  canned: { name: 'طعام معلّب', icon: '🥫', type: 'food', food: 42, water: 6 },
  water_bottle: { name: 'زجاجة ماء', icon: '🧴', type: 'food', water: 48 },
  soda: { name: 'مشروب غازي', icon: '🥤', type: 'food', water: 30, food: 6, stamina: 50 },
  bandage: { name: 'ضمادة', icon: '🩹', type: 'med', heal: 25 },
  medkit: { name: 'حقيبة إسعاف', icon: '💊', type: 'med', heal: 75 },
  // ammo
  ammo_9mm: { name: 'رصاص 9 ملم', icon: '🔸', type: 'ammo' },
  ammo_shell: { name: 'خرطوش', icon: '🔴', type: 'ammo' },
  ammo_556: { name: 'رصاص 5.56 (M4)', icon: '🟢', type: 'ammo' },
  ammo_762: { name: 'رصاص 7.62', icon: '🟡', type: 'ammo' },
  ammo_sniper: { name: 'رصاص قناص .308', icon: '🟣', type: 'ammo' },
  arrow: { name: 'سهام', icon: '➶', type: 'ammo' },
  flare_ammo: { name: 'طلقة فلير', icon: '🧨', type: 'ammo' },
  // weapons & tools (melee tools have durability & break; firearms except sniper build heat!)
  hands: { name: 'اليدين', icon: '✊', type: 'melee', dmg: 9, rate: 0.5, reach: 2.0, wood: 1, stone: 0.6 },
  axe: { name: 'فأس', icon: '🪓', type: 'melee', dmg: 24, rate: 0.65, reach: 2.4, wood: 3, stone: 1, maxDur: 45 },
  pickaxe: { name: 'معول', icon: '⛏️', type: 'melee', dmg: 20, rate: 0.75, reach: 2.4, wood: 1, stone: 3, maxDur: 55 },
  fishing_rod: { name: 'سنارة صيد', icon: '🎣', type: 'fishing', rate: 0.55, maxDur: 45 },
  spear: { name: 'رمح', icon: '🔱', type: 'melee', dmg: 32, rate: 0.7, reach: 3.2, wood: 1, stone: 0.5, maxDur: 40 },
  bat: { name: 'مضرب بيسبول', icon: '🏏', type: 'melee', dmg: 34, rate: 0.6, reach: 2.5, wood: 1, stone: 0.5, maxDur: 45 },
  machete: { name: 'ساطور', icon: '🔪', type: 'melee', dmg: 48, rate: 0.5, reach: 2.4, wood: 2, stone: 0.5, maxDur: 60 },
  bow: { name: 'قوس', icon: '🏹', type: 'bow', dmg: 55, rate: 0.9, ammo: 'arrow', mag: 1, reload: 0.6 },
  pistol: { name: 'مسدس', icon: '🔫', type: 'gun', dmg: 38, rate: 0.21, mag: 12, reload: 1.35, spread: 0.011, pellets: 1, ammo: 'ammo_9mm', auto: false, range: 130, loud: 60, heatPerShot: 10 },
  flare_gun: { name: 'مسدس النجاة (فلير)', icon: '🚨', type: 'gun', isFlare: true, dmg: 12, rate: 1.5, mag: 1, reload: 1.85, spread: 0.004, pellets: 1, ammo: 'flare_ammo', auto: false, range: 260, loud: 120, heatPerShot: 0 },
  shotgun: { name: 'بندقية خرطوش', icon: '💥', type: 'gun', dmg: 18, rate: 0.85, mag: 6, reload: 2.4, spread: 0.07, pellets: 9, ammo: 'ammo_shell', auto: false, range: 45, loud: 90, heatPerShot: 22 },
  rifle: { name: 'رشاش AKM', icon: '🔫', type: 'gun', dmg: 45, rate: 0.098, mag: 30, reload: 2.15, spread: 0.019, pellets: 1, ammo: 'ammo_762', auto: true, range: 210, loud: 95, heatPerShot: 9.5 },
  m4: { name: 'بندقية M4', icon: '🪖', type: 'gun', dmg: 42, rate: 0.082, mag: 30, reload: 1.85, spread: 0.010, pellets: 1, ammo: 'ammo_556', auto: true, range: 230, loud: 90, zoomFov: 50, heatPerShot: 8.0 },
  m60: { name: 'بيكيسي PKM', icon: '🔥', type: 'gun', dmg: 52, rate: 0.092, mag: 100, reload: 3.4, spread: 0.022, pellets: 1, ammo: 'ammo_762', auto: true, range: 240, loud: 115, zoomFov: 54, heatPerShot: 6.2 },
  sniper: { name: 'قناص', icon: '🎯', type: 'gun', dmg: 135, rate: 1.25, mag: 5, reload: 2.5, spread: 0.0012, pellets: 1, ammo: 'ammo_sniper', auto: false, range: 340, loud: 115, scope: true, zoomFov: 20, heatPerShot: 0 },
  // free-build tool (crafted in hand — no workbench needed!)
  hammer: { name: 'مطرقة البناء', icon: '🔨', type: 'hammer' },
  // placeables
  workbench: { name: 'طاولة التصنيع', icon: '🧰', type: 'place' },
  campfire: { name: 'نار مخيم', icon: '🔥', type: 'place' },
  wall: { name: 'حاجز خشبي', icon: '🧱', type: 'place' },
  spikes: { name: 'فخ أشواك', icon: '📌', type: 'place' },
  torch_post: { name: 'عمود إنارة', icon: '🕯️', type: 'place' },
  turret:     { name: 'برج رشاش آلي', icon: '🤖', type: 'place' },
  landmine:   { name: 'لغم أرضي', icon: '💣', type: 'place' },
  bed:        { name: 'سرير', icon: '🛏️', type: 'place' },
};

// Free-Build Construction Materials & House Pieces (used by 🔨 مطرقة البناء)
export const BUILD_MATS = [
  { id: 'wood',  name: 'خشب',  icon: '🪵', res: 'wood',  hpMult: 1.0, col: 0x8b623b, trim: 0x614124, rough: 0.90, metal: 0.04 },
  { id: 'stone', name: 'حجر',  icon: '🪨', res: 'stone', hpMult: 2.0, col: 0x7a7d80, trim: 0x575a5e, rough: 0.94, metal: 0.08 },
  { id: 'iron',  name: 'حديد', icon: '🔩', res: 'scrap', hpMult: 3.4, col: 0x5a6875, trim: 0x39434d, rough: 0.45, metal: 0.58 },
];

export const BUILD_PIECES = [
  { id: 'foundation', name: 'أرضية',  icon: '⬜', cost: 2, hp: 180, desc: 'أرضية متينة (3×3م) كأساس للمنزل' },
  { id: 'wall_full',  name: 'جدار',   icon: '🧱', cost: 2, hp: 170, desc: 'جدار كامل صلب يحميك من الوحوش' },
  { id: 'wall_door',  name: 'إطار باب', icon: '⛩️', cost: 2, hp: 150, desc: 'جدار بفتحة باب حقيقية يمكنك تركيب باب داخلها' },
  { id: 'door',       name: 'باب',    icon: '🚪', cost: 2, hp: 160, desc: 'باب يُفتح ويُغلق (خشب قابل للكسر بصحة % / حديد لا يُكسر أبداً!)' },
  { id: 'wall_win',   name: 'نافذة',  icon: '🪟', cost: 2, hp: 150, desc: 'جدار بنافذة للرؤية وإطلاق النار' },
  { id: 'corner',     name: 'زاوية',  icon: '📐', cost: 3, hp: 200, desc: 'زاوية L (90°) لربط الجدران المتعامدة بإحكام' },
  { id: 'roof',       name: 'سقف',    icon: '🏠', cost: 2, hp: 160, desc: 'سقف علوي (3×3م) يغطي منزلك ويمكن المشي عليه' },
  { id: 'stairs',     name: 'درج',    icon: '🪜', cost: 3, hp: 160, desc: 'درج للصعود إلى السقف أو الطابق الثاني' },
];

export const RECIPES = [
  // Hand-craftable without a workbench (STRICTLY 3 tools ONLY: فأس، مطرقة، صندوق المعدات!)
  { id: 'axe', out: 1, need: { wood: 3, stone: 2 }, cat: 'أدوات (باليد)', reqBench: false },
  { id: 'hammer', out: 1, need: { wood: 3, stone: 2 }, cat: 'بناء (باليد)', reqBench: false },
  { id: 'workbench', out: 1, need: { wood: 4, stone: 2 }, cat: 'أساسي (باليد)', reqBench: false },
  // Requires standing near a placed 🧰 Workbench / صندوق المعدات (reqBench: true)
  { id: 'pickaxe', out: 1, need: { wood: 3, stone: 3 }, cat: 'أدوات', reqBench: true },
  { id: 'fishing_rod', out: 1, need: { wood: 3, fiber: 3, stone: 1 }, cat: 'صيد', reqBench: true },
  { id: 'cooked_fish', out: 1, need: { raw_fish: 1, coal: 1 }, cat: 'طعام', reqBench: true },
  { id: 'cooked_fish', out: 1, need: { raw_fish: 1, wood: 1 }, cat: 'طعام', alt: true, reqBench: true },
  { id: 'campfire', out: 1, need: { wood: 5, stone: 3 }, cat: 'بقاء', reqBench: true },
  { id: 'cooked_meat', out: 1, need: { raw_meat: 1, wood: 1 }, cat: 'طعام', reqBench: true },
  { id: 'bed', out: 1, need: { wool: 6, wood: 4 }, cat: 'بقاء', reqBench: true },
  { id: 'bandage', out: 1, need: { fiber: 3 }, cat: 'علاج', reqBench: true },
  { id: 'scrap', out: 4, need: { iron: 2, coal: 1 }, cat: 'صهر معادن', reqBench: true },
  { id: 'spear', out: 1, need: { wood: 4, stone: 1, fiber: 2 }, cat: 'أسلحة', reqBench: true },
  { id: 'bow', out: 1, need: { wood: 5, fiber: 6 }, cat: 'أسلحة', reqBench: true },
  { id: 'arrow', out: 6, need: { wood: 2, stone: 1, fiber: 1 }, cat: 'ذخيرة', reqBench: true },
  { id: 'machete', out: 1, need: { scrap: 6, wood: 2, cloth: 1 }, cat: 'أسلحة', reqBench: true },
  { id: 'm4', out: 1, need: { scrap: 14, wood: 4, cloth: 2 }, cat: 'أسلحة', reqBench: true },
  { id: 'sniper', out: 1, need: { scrap: 18, wood: 5, stone: 3 }, cat: 'أسلحة', reqBench: true },
  { id: 'm60', out: 1, need: { scrap: 24, cloth: 4, wood: 4 }, cat: 'أسلحة', reqBench: true },
  { id: 'ammo_9mm', out: 12, need: { scrap: 3 }, cat: 'ذخيرة', reqBench: true },
  { id: 'ammo_shell', out: 6, need: { scrap: 4, fiber: 1 }, cat: 'ذخيرة', reqBench: true },
  { id: 'ammo_556', out: 20, need: { scrap: 5 }, cat: 'ذخيرة', reqBench: true },
  { id: 'ammo_762', out: 20, need: { scrap: 6 }, cat: 'ذخيرة', reqBench: true },
  { id: 'ammo_762', out: 40, need: { iron: 2, coal: 2 }, cat: 'ذخيرة', alt: true, reqBench: true },
  { id: 'ammo_sniper', out: 8, need: { scrap: 5, stone: 1 }, cat: 'ذخيرة', reqBench: true },
  { id: 'ammo_sniper', out: 16, need: { iron: 2, gold: 1 }, cat: 'ذخيرة', alt: true, reqBench: true },
  { id: 'bandage', out: 2, need: { cloth: 2 }, cat: 'طب', alt: true, reqBench: true },
  { id: 'medkit', out: 1, need: { bandage: 2, cloth: 2, scrap: 1 }, cat: 'طب', reqBench: true },
  { id: 'medkit', out: 2, need: { gold: 1, bandage: 1 }, cat: 'طب', alt: true, reqBench: true },
  { id: 'wall', out: 1, need: { wood: 6 }, cat: 'دفاع', reqBench: true },
  { id: 'spikes', out: 1, need: { wood: 4, stone: 2 }, cat: 'دفاع', reqBench: true },
  { id: 'torch_post', out: 1, need: { wood: 3, fiber: 2, cloth: 1 }, cat: 'إضاءة', reqBench: true },
  { id: 'turret',     out: 1, need: { iron: 5, scrap: 6, gold: 2 }, cat: 'دفاع', reqBench: true },
  { id: 'landmine',   out: 2, need: { scrap: 4, coal: 2, iron: 1 }, cat: 'دفاع', reqBench: true },
  { id: 'repair_kit', out: 1, need: { scrap: 5, cloth: 2, wood: 2 }, cat: 'مركبات', reqBench: true },
];

export const HOTBAR_ORDER = [
  'hands', 'axe', 'hammer', 'pickaxe', 'fishing_rod', 'machete', 'bat', 'spear', 'bow',
  'pistol', 'flare_gun', 'shotgun', 'rifle', 'm4', 'm60', 'sniper',
  'workbench', 'campfire', 'wall', 'spikes', 'torch_post', 'turret', 'landmine', 'bed',
];

// Green crates = medium building gear; Red crates = top-floor high-tier rare loot!
export const LOOT = {
  green: [
    ['canned', 1, 2, 3], ['water_bottle', 1, 2, 3], ['soda', 1, 2, 2], ['bandage', 1, 2, 2.5], ['cloth', 1, 3, 2.5],
    ['scrap', 2, 5, 2.5], ['ammo_9mm', 8, 16, 2.4], ['ammo_shell', 4, 8, 1.8], ['ammo_556', 10, 20, 1.5],
    ['fuel', 1, 1, 1.2], ['repair_kit', 1, 1, 0.8], ['pistol', 1, 1, 0.8], ['shotgun', 1, 1, 0.7], ['bat', 1, 1, 0.6], ['medkit', 1, 1, 0.7], ['fishing_rod', 1, 1, 0.6],
  ],
  red: [
    ['sniper', 1, 1, 2.4], ['m4', 1, 1, 2.5], ['m60', 1, 1, 2.2], ['rifle', 1, 1, 1.5],
    ['ammo_sniper', 8, 16, 3.2], ['ammo_556', 30, 60, 3.5], ['ammo_762', 45, 90, 3.5],
    ['medkit', 1, 3, 3.0], ['repair_kit', 1, 2, 1.8], ['fuel', 1, 2, 1.5], ['scrap', 6, 12, 1.5], ['gold', 1, 3, 1.2], ['flare_gun', 1, 1, 0.22], ['flare_ammo', 1, 2, 0.35],
  ],
  car: [
    ['scrap', 2, 5, 5], ['fuel', 1, 1, 1.5], ['cloth', 1, 2, 2], ['water_bottle', 1, 1, 1.5], ['soda', 1, 1, 1.5],
    ['ammo_9mm', 6, 12, 1.4], ['ammo_556', 8, 16, 1.0], ['ammo_shell', 3, 6, 0.9], ['repair_kit', 1, 1, 0.7], ['canned', 1, 1, 1], ['machete', 1, 1, 0.4],
  ],
  station: [
    ['fuel', 1, 2, 5], ['soda', 1, 3, 3], ['canned', 1, 2, 2], ['scrap', 2, 4, 2], ['repair_kit', 1, 1, 1.5], ['shotgun', 1, 1, 0.7], ['m4', 1, 1, 0.5],
  ],
  zombie: [
    ['cloth', 1, 2, 4], ['scrap', 1, 2, 3], ['ammo_9mm', 4, 10, 2], ['ammo_556', 6, 12, 1.5],
    ['bandage', 1, 1, 1.5], ['canned', 1, 1, 1], ['ammo_shell', 2, 4, 1], ['ammo_762', 6, 14, 0.8], ['ammo_sniper', 2, 4, 0.5],
  ],
};

export function rollLoot(table, rolls, rng = Math.random) {
  const list = LOOT[table] || LOOT.green;
  const total = list.reduce((s, e) => s + e[3], 0);
  const out = {};
  for (let r = 0; r < rolls; r++) {
    let x = rng() * total;
    for (const [id, a, b, w] of list) {
      x -= w;
      if (x <= 0) { out[id] = (out[id] || 0) + a + Math.floor(rng() * (b - a + 1)); break; }
    }
  }
  // Guarantee at least one top-tier weapon + matching ammo in Red Crates!
  if (table === 'red') {
    const topGuns = ['sniper', 'm4', 'm60'];
    if (!topGuns.some(g => out[g])) {
      const pick = topGuns[Math.floor(rng() * topGuns.length)];
      out[pick] = 1;
      const am = ITEMS[pick].ammo;
      out[am] = (out[am] || 0) + (pick === 'sniper' ? 10 : pick === 'm60' ? 80 : 30);
    }
  }
  return out;
}

export class Inventory {
  constructor() {
    this.items = { hands: 1 };
    this.mag = {};
    this.dur = {};
    this.listeners = [];
  }
  count(id) { return this.items[id] || 0; }
  has(id, n = 1) { return this.count(id) >= n; }
  durability(id) {
    const def = ITEMS[id];
    if (!def || !def.maxDur) return null;
    if (!this.has(id)) return 0;
    if (this.dur[id] === undefined) this.dur[id] = def.maxDur;
    return this.dur[id];
  }
  damageTool(id, amt = 1) {
    const def = ITEMS[id];
    if (!def || !def.maxDur || !this.has(id)) return { broken: false, left: null, max: null };
    const cur = this.dur[id] !== undefined ? this.dur[id] : def.maxDur;
    const next = cur - amt;
    if (next <= 0) {
      this.items[id] = Math.max(0, (this.items[id] || 1) - 1);
      if (this.items[id] <= 0) {
        delete this.items[id];
        delete this.dur[id];
      } else {
        this.dur[id] = def.maxDur;
      }
      this._emit();
      return { broken: true, left: this.dur[id] || 0, max: def.maxDur };
    }
    this.dur[id] = next;
    this._emit();
    return { broken: false, left: next, max: def.maxDur };
  }
  add(id, n = 1) {
    this.items[id] = this.count(id) + n;
    const def = ITEMS[id];
    if (def && (def.type === 'gun' || def.type === 'bow') && this.mag[id] === undefined) {
      this.mag[id] = def.type === 'gun' ? Math.max(1, Math.floor(def.mag / 2)) : 0;
    }
    if (def && def.maxDur && (this.dur[id] === undefined || this.dur[id] <= 0)) {
      this.dur[id] = def.maxDur;
    }
    this._emit();
  }
  remove(id, n = 1) {
    if (!this.has(id, n)) return false;
    this.items[id] -= n;
    if (this.items[id] <= 0) {
      delete this.items[id];
      delete this.dur[id];
    }
    this._emit();
    return true;
  }
  canCraft(r, hasBench = true) {
    if (r.reqBench && !hasBench) return false;
    return Object.entries(r.need).every(([id, n]) => this.has(id, n));
  }
  craft(r, hasBench = true) {
    if (!this.canCraft(r, hasBench)) return false;
    for (const [id, n] of Object.entries(r.need)) this.remove(id, n);
    this.add(r.id, r.out);
    return true;
  }
  hotbar() { return HOTBAR_ORDER.filter(id => this.has(id)); }
  onChange(fn) { this.listeners.push(fn); }
  _emit() { for (const f of this.listeners) f(); }
  toJSON() { return { items: this.items, mag: this.mag, dur: this.dur }; }
  load(d) {
    this.items = (d && d.items) || { hands: 1 };
    this.mag = (d && d.mag) || {};
    this.dur = (d && d.dur) ? { ...d.dur } : {};
    this.items.hands = 1;
    for (const id of Object.keys(this.items)) {
      if (ITEMS[id] && ITEMS[id].maxDur && this.dur[id] === undefined) {
        this.dur[id] = ITEMS[id].maxDur;
      }
    }
    this._emit();
  }
}
