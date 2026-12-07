// Item definitions, crafting recipes and the inventory container.

export const ITEMS = {
  // resources
  wood: { name: 'خشب', icon: '🪵', type: 'res' },
  stone: { name: 'حجر', icon: '🪨', type: 'res' },
  fiber: { name: 'ألياف', icon: '🌿', type: 'res' },
  scrap: { name: 'خردة معدنية', icon: '🔩', type: 'res' },
  cloth: { name: 'قماش', icon: '🧵', type: 'res' },
  fuel: { name: 'جالون وقود', icon: '⛽', type: 'res' },
  repair_kit: { name: 'عدة إصلاح', icon: '🧰', type: 'res' },
  // consumables
  berries: { name: 'توت بري', icon: '🫐', type: 'food', food: 12, water: 4 },
  canned: { name: 'طعام معلّب', icon: '🥫', type: 'food', food: 35, water: 5 },
  water_bottle: { name: 'زجاجة ماء', icon: '🧴', type: 'food', water: 40 },
  soda: { name: 'مشروب غازي', icon: '🥤', type: 'food', water: 25, food: 5, stamina: 50 },
  bandage: { name: 'ضمادة', icon: '🩹', type: 'med', heal: 25 },
  medkit: { name: 'حقيبة إسعاف', icon: '💊', type: 'med', heal: 70 },
  // ammo
  ammo_9mm: { name: 'رصاص 9 ملم', icon: '🔸', type: 'ammo' },
  ammo_shell: { name: 'خرطوش', icon: '🔴', type: 'ammo' },
  ammo_762: { name: 'رصاص 7.62', icon: '🟡', type: 'ammo' },
  arrow: { name: 'سهام', icon: '➶', type: 'ammo' },
  // weapons & tools
  hands: { name: 'اليدين', icon: '✊', type: 'melee', dmg: 9, rate: 0.5, reach: 2.0, wood: 1, stone: 0.5 },
  axe: { name: 'فأس', icon: '🪓', type: 'melee', dmg: 24, rate: 0.65, reach: 2.4, wood: 3, stone: 1 },
  pickaxe: { name: 'معول', icon: '⛏️', type: 'melee', dmg: 20, rate: 0.75, reach: 2.4, wood: 1, stone: 3 },
  spear: { name: 'رمح', icon: '🔱', type: 'melee', dmg: 32, rate: 0.7, reach: 3.2, wood: 1, stone: 0.5 },
  bat: { name: 'مضرب بيسبول', icon: '🏏', type: 'melee', dmg: 34, rate: 0.6, reach: 2.5, wood: 1, stone: 0.5 },
  machete: { name: 'ساطور', icon: '🔪', type: 'melee', dmg: 48, rate: 0.5, reach: 2.4, wood: 2, stone: 0.5 },
  bow: { name: 'قوس', icon: '🏹', type: 'bow', dmg: 55, rate: 0.9, ammo: 'arrow', mag: 1, reload: 0.6 },
  pistol: { name: 'مسدس', icon: '🔫', type: 'gun', dmg: 34, rate: 0.22, mag: 12, reload: 1.4, spread: 0.012, pellets: 1, ammo: 'ammo_9mm', auto: false, range: 120, loud: 60 },
  shotgun: { name: 'بندقية خرطوش', icon: '💥', type: 'gun', dmg: 18, rate: 0.85, mag: 6, reload: 2.4, spread: 0.07, pellets: 9, ammo: 'ammo_shell', auto: false, range: 45, loud: 90 },
  rifle: { name: 'رشاش AK', icon: '🎯', type: 'gun', dmg: 40, rate: 0.1, mag: 30, reload: 2.2, spread: 0.02, pellets: 1, ammo: 'ammo_762', auto: true, range: 200, loud: 100 },
  // placeables
  campfire: { name: 'نار مخيم', icon: '🔥', type: 'place' },
  wall: { name: 'حاجز خشبي', icon: '🧱', type: 'place' },
  spikes: { name: 'فخ أشواك', icon: '📌', type: 'place' },
  torch_post: { name: 'عمود إنارة', icon: '🕯️', type: 'place' },
};

export const RECIPES = [
  { id: 'axe', out: 1, need: { wood: 3, stone: 2 }, cat: 'أدوات' },
  { id: 'pickaxe', out: 1, need: { wood: 3, stone: 3 }, cat: 'أدوات' },
  { id: 'spear', out: 1, need: { wood: 4, stone: 1, fiber: 2 }, cat: 'أسلحة' },
  { id: 'bow', out: 1, need: { wood: 5, fiber: 6 }, cat: 'أسلحة' },
  { id: 'arrow', out: 6, need: { wood: 2, stone: 1, fiber: 1 }, cat: 'ذخيرة' },
  { id: 'machete', out: 1, need: { scrap: 6, wood: 2, cloth: 1 }, cat: 'أسلحة' },
  { id: 'ammo_9mm', out: 12, need: { scrap: 3 }, cat: 'ذخيرة' },
  { id: 'ammo_shell', out: 6, need: { scrap: 4, fiber: 1 }, cat: 'ذخيرة' },
  { id: 'ammo_762', out: 15, need: { scrap: 6 }, cat: 'ذخيرة' },
  { id: 'bandage', out: 1, need: { fiber: 3 }, cat: 'طب' },
  { id: 'bandage', out: 2, need: { cloth: 2 }, cat: 'طب', alt: true },
  { id: 'medkit', out: 1, need: { bandage: 2, cloth: 2, scrap: 1 }, cat: 'طب' },
  { id: 'campfire', out: 1, need: { wood: 5, stone: 3 }, cat: 'بناء' },
  { id: 'wall', out: 1, need: { wood: 6 }, cat: 'بناء' },
  { id: 'spikes', out: 1, need: { wood: 4, stone: 2 }, cat: 'بناء' },
  { id: 'torch_post', out: 1, need: { wood: 3, fiber: 2, cloth: 1 }, cat: 'بناء' },
  { id: 'repair_kit', out: 1, need: { scrap: 5, cloth: 2, wood: 2 }, cat: 'مركبات' },
];

export const HOTBAR_ORDER = ['hands', 'axe', 'pickaxe', 'machete', 'bat', 'spear', 'bow', 'pistol', 'shotgun', 'rifle', 'campfire', 'wall', 'spikes', 'torch_post'];

export const LOOT = {
  house: [['canned', 1, 2, 3], ['water_bottle', 1, 2, 3], ['soda', 1, 1, 2], ['bandage', 1, 2, 2], ['cloth', 1, 3, 3],
    ['ammo_9mm', 6, 14, 2], ['scrap', 1, 3, 2], ['bat', 1, 1, 0.6], ['pistol', 1, 1, 0.5], ['medkit', 1, 1, 0.5], ['fuel', 1, 1, 0.7], ['berries', 2, 4, 1]],
  car: [['scrap', 2, 5, 5], ['fuel', 1, 1, 1.2], ['cloth', 1, 2, 2], ['water_bottle', 1, 1, 1.5], ['soda', 1, 1, 1.5], ['ammo_9mm', 4, 10, 1.2],
    ['ammo_shell', 2, 5, 0.8], ['repair_kit', 1, 1, 0.5], ['canned', 1, 1, 1], ['machete', 1, 1, 0.3]],
  military: [['ammo_762', 15, 30, 4], ['ammo_shell', 6, 12, 3], ['ammo_9mm', 12, 24, 3], ['medkit', 1, 2, 2], ['rifle', 1, 1, 1.2],
    ['shotgun', 1, 1, 1.2], ['canned', 1, 3, 2], ['repair_kit', 1, 1, 1], ['fuel', 1, 1, 1]],
  station: [['fuel', 1, 2, 5], ['soda', 1, 3, 3], ['canned', 1, 2, 2], ['scrap', 2, 4, 2], ['repair_kit', 1, 1, 1], ['shotgun', 1, 1, 0.4]],
  zombie: [['cloth', 1, 2, 4], ['scrap', 1, 2, 3], ['ammo_9mm', 3, 8, 2], ['bandage', 1, 1, 1.5], ['canned', 1, 1, 1], ['ammo_shell', 2, 4, 1], ['ammo_762', 5, 10, 0.5]],
};

export function rollLoot(table, rolls, rng = Math.random) {
  const list = LOOT[table];
  const total = list.reduce((s, e) => s + e[3], 0);
  const out = {};
  for (let r = 0; r < rolls; r++) {
    let x = rng() * total;
    for (const [id, a, b, w] of list) {
      x -= w;
      if (x <= 0) { out[id] = (out[id] || 0) + a + Math.floor(rng() * (b - a + 1)); break; }
    }
  }
  return out;
}

export class Inventory {
  constructor() {
    this.items = { hands: 1 };
    this.mag = {}; // loaded ammo per gun id
    this.listeners = [];
  }
  count(id) { return this.items[id] || 0; }
  has(id, n = 1) { return this.count(id) >= n; }
  add(id, n = 1) {
    this.items[id] = this.count(id) + n;
    const def = ITEMS[id];
    if (def && (def.type === 'gun' || def.type === 'bow') && this.mag[id] === undefined) this.mag[id] = def.type === 'gun' ? Math.floor(def.mag / 2) : 0;
    this._emit();
  }
  remove(id, n = 1) {
    if (!this.has(id, n)) return false;
    this.items[id] -= n;
    if (this.items[id] <= 0) delete this.items[id];
    this._emit();
    return true;
  }
  canCraft(r) { return Object.entries(r.need).every(([id, n]) => this.has(id, n)); }
  craft(r) {
    if (!this.canCraft(r)) return false;
    for (const [id, n] of Object.entries(r.need)) this.remove(id, n);
    this.add(r.id, r.out);
    return true;
  }
  hotbar() { return HOTBAR_ORDER.filter(id => this.has(id)); }
  onChange(fn) { this.listeners.push(fn); }
  _emit() { for (const f of this.listeners) f(); }
  toJSON() { return { items: this.items, mag: this.mag }; }
  load(d) { this.items = d.items || { hands: 1 }; this.mag = d.mag || {}; this.items.hands = 1; this._emit(); }
}
