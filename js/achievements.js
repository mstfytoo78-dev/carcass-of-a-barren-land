// 1,000-Achievement Progression System & Account XP / Level Engine for جيفة القحل
// Extensible architecture: add more packs in the future via registerExtraAchievements().

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'all',      icon: '🏆', name: 'الكل' },
  { id: 'done',     icon: '✅', name: 'المكتملة' },
  { id: 'zombies',  icon: '⚔️', name: 'الزومبي' },
  { id: 'headshot', icon: '🎯', name: 'إصابات الرأس' },
  { id: 'caves',    icon: '👺', name: 'الكهوف' },
  { id: 'gather',   icon: '🌲', name: 'الموارد' },
  { id: 'build',    icon: '🔨', name: 'البناء' },
  { id: 'craft',    icon: '🧰', name: 'الصناعة' },
  { id: 'loot',     icon: '📦', name: 'الكنوز' },
  { id: 'vehicles', icon: '🚗', name: 'المركبات' },
  { id: 'survival', icon: '🧭', name: 'البقاء' },
  { id: 'elite',    icon: '🌟', name: 'النخبة' },
];

// Generate strictly increasing realistic milestone sequence of length `count` from `start` to `maxVal`
function makeTiers(count, firstFew, maxVal) {
  const out = [];
  const used = new Set();
  for (const v of firstFew) {
    if (out.length < count && !used.has(v)) { out.push(v); used.add(v); }
  }
  const rem = count - out.length;
  if (rem > 0) {
    const base = out.length ? out[out.length - 1] : 1;
    const ratio = Math.pow(maxVal / Math.max(1, base), 1 / rem);
    let cur = base;
    for (let i = 0; i < rem; i++) {
      cur *= ratio;
      let val = Math.round(cur);
      // Clean human-friendly rounding for bigger numbers
      if (val >= 10000) val = Math.round(val / 500) * 500;
      else if (val >= 2000) val = Math.round(val / 100) * 100;
      else if (val >= 500) val = Math.round(val / 25) * 25;
      else if (val >= 100) val = Math.round(val / 10) * 10;
      else if (val >= 30) val = Math.round(val / 5) * 5;
      const prev = out.length ? out[out.length - 1] : 0;
      if (val <= prev) val = prev + (prev >= 1000 ? 50 : prev >= 100 ? 10 : prev >= 20 ? 5 : 1);
      out.push(val);
    }
  }
  return out;
}

// Varied rewarding XP values (20 XP, 35 XP, 50 XP, 75 XP, 100 XP, 150 XP, 250 XP, 500 XP, 1000 XP, ...)
function xpForTier(i, total, baseXp = 20, maxXp = 1000) {
  const f = total <= 1 ? 0 : i / (total - 1);
  const raw = baseXp + (maxXp - baseXp) * Math.pow(f, 1.85);
  const steps = [20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 650, 800, 1000, 1500, 2000];
  let best = steps[0];
  let bestDiff = Math.abs(steps[0] - raw);
  for (const s of steps) {
    const d = Math.abs(s - raw);
    if (d < bestDiff) { bestDiff = d; best = s; }
  }
  return best;
}

function buildAllAchievements() {
  const list = [];
  const pushSeries = (prefix, cat, stat, icon, titleFn, descFn, tiers, baseXp = 20, maxXp = 1000) => {
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      list.push({
        id: `${prefix}_${i + 1}`,
        cat,
        stat,
        target: t,
        xp: xpForTier(i, tiers.length, baseXp, maxXp),
        icon,
        title: titleFn(i + 1, t),
        desc: descFn(t),
      });
    }
  };

  // 1. ZOMBIE SLAYER — 120 achievements
  pushSeries(
    'z_kill', 'zombies', 'kills', '⚔️',
    (r, t) => r === 1 ? 'أول ضحية زومبي' : `قاتل الزومبي — الرتبة ${r}`,
    (t) => `اقضِ على ${t.toLocaleString('en-US')} من الزومبي في العالم المفتوح.`,
    makeTiers(120, [1, 2, 3, 5, 8, 10, 15, 20, 25, 35, 50, 75, 100], 50000),
    20, 1500
  );

  // 2. HEADSHOT MASTER — 100 achievements
  pushSeries(
    'z_head', 'headshot', 'headshots', '🎯',
    (r, t) => r === 1 ? 'طلقة في الرأس!' : `القناص الدقيق — الرتبة ${r}`,
    (t) => `سجّل ${t.toLocaleString('en-US')} إصابة رأس قاتلة ضد الأعداء.`,
    makeTiers(100, [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 50], 20000),
    25, 1500
  );

  // 3. CAVE DWELLERS & DEEP EXPLORATION — 80 achievements (60 cave kills + 20 cave descents)
  pushSeries(
    'c_kill', 'caves', 'caveKills', '👺',
    (r, t) => r === 1 ? 'صائد الظلام' : `قاهر عفاريت الكهوف — الرتبة ${r}`,
    (t) => `اقضِ على ${t.toLocaleString('en-US')} من عفاريت الكهوف المظلمة.`,
    makeTiers(60, [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 50], 5000),
    30, 1500
  );
  pushSeries(
    'c_enter', 'caves', 'cavesEntered', '🕳️',
    (r, t) => r === 1 ? 'مقتحم الأعماق' : `مستكشف الكهوف — الرتبة ${r}`,
    (t) => `ادخل أعماق الكهوف المظلمة ${t.toLocaleString('en-US')} مرة.`,
    makeTiers(20, [1, 2, 3, 5, 8, 10, 15, 20, 30, 45], 500),
    25, 650
  );

  // 4. RESOURCE GATHERING — 120 achievements (50 trees + 35 cacti + 35 bushes)
  pushSeries(
    'g_tree', 'gather', 'trees', '🪓',
    (r, t) => r === 1 ? 'الحطّاب المبتدئ' : `قاهر الغابات — الرتبة ${r}`,
    (t) => `اقطع أو أسقط ${t.toLocaleString('en-US')} شجرة لجمع الحطب.`,
    makeTiers(50, [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 50], 5000),
    20, 800
  );
  pushSeries(
    'g_cactus', 'gather', 'cacti', '🌵',
    (r, t) => r === 1 ? 'حاصد الصحراء' : `جامع الصبار — الرتبة ${r}`,
    (t) => `حطّم واجمع موارد ${t.toLocaleString('en-US')} نبتة صبار في الصحراء.`,
    makeTiers(35, [1, 2, 3, 5, 8, 10, 15, 25, 40], 2500),
    20, 650
  );
  pushSeries(
    'g_bush', 'gather', 'bushes', '🫐',
    (r, t) => r === 1 ? 'قاطف التوت البري' : `خبير النباتات — الرتبة ${r}`,
    (t) => `اقطف التوت والألياف من ${t.toLocaleString('en-US')} شجيرة.`,
    makeTiers(35, [1, 2, 3, 5, 8, 10, 15, 25, 40], 2500),
    20, 650
  );

  // 5. FREE-BUILD & BASE CONSTRUCTION — 100 achievements (75 free-build pieces + 15 campfires + 10 workbenches)
  pushSeries(
    'b_piece', 'build', 'built', '🔨',
    (r, t) => r === 1 ? 'حجر الأساس' : `مهندس القواعد — الرتبة ${r}`,
    (t) => `شيّد ${t.toLocaleString('en-US')} قطعة بناء حر باستخدام المطرقة.`,
    makeTiers(75, [1, 2, 4, 6, 10, 15, 20, 30, 45, 60, 80, 100], 10000),
    20, 1200
  );
  pushSeries(
    'b_fire', 'build', 'campfirePlaced', '🔥',
    (r, t) => r === 1 ? 'شعلة الدفء' : `حارس النيران — الرتبة ${r}`,
    (t) => `أشعل وضع ${t.toLocaleString('en-US')} نار مخيم أو مشعل إنارة.`,
    makeTiers(15, [1, 2, 3, 5, 8, 12, 18, 25], 250),
    20, 500
  );
  pushSeries(
    'b_bench', 'build', 'workbenchPlaced', '🧰',
    (r, t) => r === 1 ? 'ورشة البقاء' : `بنّاء الورش — الرتبة ${r}`,
    (t) => `اصنع وضع ${t.toLocaleString('en-US')} طاولة تصنيع في العالم.`,
    makeTiers(10, [1, 2, 3, 5, 8, 12, 20, 35, 60, 100], 100),
    30, 500
  );

  // 6. CRAFTING & SURVIVAL CONSUMABLES — 100 achievements (60 crafted + 40 consumed)
  pushSeries(
    'cr_item', 'craft', 'crafted', '⚙️',
    (r, t) => r === 1 ? 'أول صناعة يدوية' : `الحرفي المحترف — الرتبة ${r}`,
    (t) => `اصنع ${t.toLocaleString('en-US')} أداة أو سلاح أو ذخيرة.`,
    makeTiers(60, [1, 2, 3, 5, 8, 12, 18, 25, 35, 50], 5000),
    20, 1000
  );
  pushSeries(
    'cr_eat', 'craft', 'consumed', '🍖',
    (r, t) => r === 1 ? 'وجبة البقاء' : `البقاء بالتغذية — الرتبة ${r}`,
    (t) => `تناول ${t.toLocaleString('en-US')} من الطعام أو الماء أو الإسعافات.`,
    makeTiers(40, [1, 2, 3, 5, 8, 12, 18, 25, 40], 3000),
    20, 650
  );

  // 7. LOOTING & TREASURES — 100 achievements (60 all crates + 30 red high-tier crates + 10 corpse recoveries)
  pushSeries(
    'l_crate', 'loot', 'crates', '📦',
    (r, t) => r === 1 ? 'فاتح الصناديق' : `صائد الإمدادات — الرتبة ${r}`,
    (t) => `افتح وانهب ${t.toLocaleString('en-US')} صندوق إمدادات.`,
    makeTiers(60, [1, 2, 3, 5, 8, 12, 18, 25, 35, 50], 5000),
    20, 1000
  );
  pushSeries(
    'l_red', 'loot', 'redCrates', '🟥',
    (r, t) => r === 1 ? 'الكنز الأحمر النادر' : `ملك الصناديق الحمراء — الرتبة ${r}`,
    (t) => `افتح ${t.toLocaleString('en-US')} صندوقاً أحمر نادراً في المباني والكهوف.`,
    makeTiers(30, [1, 2, 3, 5, 8, 12, 18, 25], 1000),
    40, 1200
  );
  pushSeries(
    'l_corpse', 'loot', 'corpsesRecovered', '💀',
    (r, t) => r === 1 ? 'استعادة المجد' : `الناجي العائد — الرتبة ${r}`,
    (t) => `استعد أغراضك من جثتك ${t.toLocaleString('en-US')} مرة.`,
    makeTiers(10, [1, 2, 3, 5, 8, 12, 20, 35, 60, 100], 100),
    30, 500
  );

  // 8. VEHICLES & ROAD WARRIOR — 100 achievements (50 driveMeters + 30 vehicleKills + 20 vehService)
  pushSeries(
    'v_dist', 'vehicles', 'driveMeters', '🚗',
    (r, t) => r === 1 ? 'أول رحلة بالسيارة' : `سائق الطرق الوعرة — الرتبة ${r}`,
    (t) => `قد المركبات لمسافة إجمالية ${t >= 1000 ? (t / 1000).toFixed(1) + ' كم' : t + ' متر'}.`,
    makeTiers(50, [100, 250, 500, 1000, 2000, 3500, 5000, 8000, 12000], 1000000),
    20, 1000
  );
  pushSeries(
    'v_kill', 'vehicles', 'vehicleKills', '💥',
    (r, t) => r === 1 ? 'دهس تكتيكي' : `عاصفة الأسفلت — الرتبة ${r}`,
    (t) => `اقضِ على ${t.toLocaleString('en-US')} عدو باستخدام المركبات.`,
    makeTiers(30, [1, 2, 3, 5, 8, 12, 20, 30], 2000),
    25, 1000
  );
  pushSeries(
    'v_srv', 'vehicles', 'vehService', '⛽',
    (r, t) => r === 1 ? 'الميكانيكي البارع' : `خبير الصيانة والوقود — الرتبة ${r}`,
    (t) => `زوّد بالوقود أو أصلح المركبات ${t.toLocaleString('en-US')} مرة.`,
    makeTiers(20, [1, 2, 3, 5, 8, 12, 18, 25], 500),
    20, 650
  );

  // 9. SURVIVAL & EXPLORATION — 100 achievements (40 walkMeters + 30 days + 15 bloodMoons + 15 jumps)
  pushSeries(
    's_walk', 'survival', 'walkMeters', '🧭',
    (r, t) => r === 1 ? 'خطوات النجاة الأولى' : `الرحّالة الأسطوري — الرتبة ${r}`,
    (t) => `اقطع مسافة ${t >= 1000 ? (t / 1000).toFixed(1) + ' كم' : t + ' متر'} سيراً على الأقدام.`,
    makeTiers(40, [50, 150, 300, 500, 1000, 2000, 3500, 5000], 500000),
    20, 1000
  );
  pushSeries(
    's_day', 'survival', 'days', '☀️',
    (r, t) => r === 1 ? 'فجر اليوم الثاني' : `صامد في البرية — الرتبة ${r}`,
    (t) => `ابقَ على قيد الحياة حتى اليوم ${t.toLocaleString('en-US')} في أي عالم.`,
    makeTiers(30, [2, 3, 5, 7, 10, 14, 20, 30, 45, 60], 1000),
    30, 1500
  );
  pushSeries(
    's_blood', 'survival', 'bloodMoons', '🩸',
    (r, t) => r === 1 ? 'ناجي القمر الدموي' : `متحدّي الليالي الحمراء — الرتبة ${r}`,
    (t) => `اشهد واصمد أمام ${t.toLocaleString('en-US')} ليلة قمر دموي.`,
    makeTiers(15, [1, 2, 3, 5, 8, 12, 18, 25], 200),
    50, 1500
  );
  pushSeries(
    's_jump', 'survival', 'jumps', '⬆️',
    (r, t) => r === 1 ? 'القفزة الأولى' : `خفيف الحركة — الرتبة ${r}`,
    (t) => `اقفز وتخطَّ العقبات ${t.toLocaleString('en-US')} مرة.`,
    makeTiers(15, [5, 15, 30, 60, 100, 200, 350, 500], 10000),
    20, 500
  );

  // 10. ELITE MASTERY & COMBAT — 80 achievements (45 shots fired + 15 worlds created + 10 outfit changes + 10 unlocked milestones)
  pushSeries(
    'e_shots', 'elite', 'shots', '🔫',
    (r, t) => r === 1 ? 'أول طلقة نارية' : `عاصفة الرصاص — الرتبة ${r}`,
    (t) => `أطلق ${t.toLocaleString('en-US')} طلقة أو سهم في المعارك.`,
    makeTiers(45, [1, 10, 25, 50, 100, 200, 350, 500, 750, 1000], 250000),
    20, 1200
  );
  pushSeries(
    'e_world', 'elite', 'worldsCreated', '🌍',
    (r, t) => r === 1 ? 'خالق العوالم' : `مستعمر البرية — الرتبة ${r}`,
    (t) => `أنشئ وابدأ مغامرتك في ${t.toLocaleString('en-US')} عالماً.`,
    makeTiers(15, [1, 2, 3, 5, 8, 12, 18, 25, 35, 50], 200),
    25, 650
  );
  pushSeries(
    'e_outfit', 'elite', 'outfitsChanged', '🧥',
    (r, t) => r === 1 ? 'أناقة تكتيكية' : `جامع الأزياء — الرتبة ${r}`,
    (t) => `بدّل زيّ شخصيتك في اللوبي ${t.toLocaleString('en-US')} مرة.`,
    makeTiers(10, [1, 2, 3, 5, 8, 12, 20, 35, 60, 100], 100),
    20, 400
  );
  pushSeries(
    'e_meta', 'elite', 'unlockedCount', '🌟',
    (r, t) => `أسطورة الإنجازات — الرتبة ${r}`,
    (t) => `أكمل ${t.toLocaleString('en-US')} إنجازاً مختلفاً في حسابك!`,
    [5, 15, 30, 60, 100, 200, 350, 500, 750, 990],
    100, 2000
  );

  return list;
}

export const ACHIEVEMENTS = buildAllAchievements(); // Exact 1,000 achievements!

const RANK_TITLES = [
  { min: 1,   title: 'ناجٍ مبتدئ' },
  { min: 5,   title: 'كشّاف القحل' },
  { min: 12,  title: 'صائد الزومبي' },
  { min: 22,  title: 'مقاتل النخبة' },
  { min: 35,  title: 'قائد المقاومة' },
  { min: 50,  title: 'بطل البرية' },
  { min: 70,  title: 'شبح الأعماق' },
  { min: 90,  title: 'أسطورة القحل' },
  { min: 120, title: 'الخالد 👑' },
];

export function xpRequiredForLevel(level) {
  const l = Math.max(1, Math.floor(level));
  return Math.round(100 + (l - 1) * 65 + Math.pow(l - 1, 1.35) * 18);
}

export function computeLevelFromXp(totalXp = 0) {
  let rem = Math.max(0, Math.floor(totalXp || 0));
  let level = 1;
  let need = xpRequiredForLevel(level);
  while (rem >= need && level < 999) {
    rem -= need;
    level++;
    need = xpRequiredForLevel(level);
  }
  let rankTitle = RANK_TITLES[0].title;
  for (const r of RANK_TITLES) {
    if (level >= r.min) rankTitle = r.title;
  }
  return {
    level,
    totalXp: Math.max(0, Math.floor(totalXp || 0)),
    curXp: rem,
    nextXp: need,
    pct: need > 0 ? Math.min(100, Math.round((rem / need) * 100)) : 100,
    rankTitle,
  };
}

const LOCAL_ACH_KEY = 'zs_ach_state_v1';

export class AchievementManager {
  constructor(G) {
    this.G = G;
    this.list = ACHIEVEMENTS.slice();
    this.byId = new Map();
    this.byStat = new Map();
    this._rebuildIndexes();

    this.stats = {};
    this.unlocked = new Set();
    this.xp = 0;
    this.level = 1;
    this._dirty = false;
    this._saveCd = 0;
    this.loadLocal();
  }

  _rebuildIndexes() {
    this.byId.clear();
    this.byStat.clear();
    for (const a of this.list) {
      this.byId.set(a.id, a);
      let arr = this.byStat.get(a.stat);
      if (!arr) { arr = []; this.byStat.set(a.stat, arr); }
      arr.push(a);
    }
    for (const arr of this.byStat.values()) {
      arr.sort((a, b) => a.target - b.target);
    }
  }

  // Allows seamlessly adding more achievement packs in future updates without resetting progress!
  registerExtraAchievements(extraList = []) {
    let added = 0;
    for (const a of extraList) {
      if (!a || !a.id || this.byId.has(a.id)) continue;
      this.list.push(a);
      added++;
    }
    if (added > 0) this._rebuildIndexes();
    return added;
  }

  getLevelInfo() {
    return computeLevelFromXp(this.xp);
  }

  getTotalCount() {
    return this.list.length;
  }

  getAll() {
    return this.list;
  }

  getProgress(a) {
    if (!a) return { cur: 0, target: 1, pct: 0 };
    const target = Math.max(1, Number(a.target) || 1);
    const cur = this.unlocked.has(a.id) ? target : Math.min(target, this.getStat(a.stat));
    return { cur, target, pct: Math.min(1, cur / target) };
  }

  getStat(key) {
    return Number(this.stats[key]) || 0;
  }

  inc(stat, delta = 1) {
    if (!stat || !(delta > 0)) return [];
    const next = (Number(this.stats[stat]) || 0) + delta;
    this.stats[stat] = next;
    this._dirty = true;
    return this._checkStat(stat, next);
  }

  setMax(stat, val) {
    if (!stat) return [];
    const cur = Number(this.stats[stat]) || 0;
    if (val <= cur) return [];
    this.stats[stat] = val;
    this._dirty = true;
    return this._checkStat(stat, val);
  }

  _checkStat(stat, val) {
    const arr = this.byStat.get(stat);
    if (!arr || !arr.length) return [];
    const newly = [];
    const prevLevel = this.level;

    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (val < a.target) break; // sorted ascending -> O(1) early break!
      if (!this.unlocked.has(a.id)) {
        this.unlocked.add(a.id);
        this.xp += a.xp;
        newly.push(a);
      }
    }

    if (newly.length > 0) {
      // Check meta unlocked-count achievements too!
      if (stat !== 'unlockedCount') {
        this.stats.unlockedCount = this.unlocked.size;
        const metaNew = this._checkStat('unlockedCount', this.unlocked.size);
        for (const m of metaNew) newly.push(m);
      }

      const info = this.getLevelInfo();
      this.level = info.level;
      const leveledUp = info.level > prevLevel;

      this.saveLocal();
      if (this.G.account && this.G.account.scheduleSync) this.G.account.scheduleSync();
      if (this.G.ui) {
        if (this.G.ui.syncProfileUI) this.G.ui.syncProfileUI();
        if (this.G.ui.showAchievementUnlock) {
          this.G.ui.showAchievementUnlock(newly, leveledUp ? { from: prevLevel, to: info.level, rankTitle: info.rankTitle } : null);
        } else if (this.G.audio) {
          if (leveledUp && this.G.audio.levelUp) this.G.audio.levelUp();
          else if (this.G.audio.achievement) this.G.audio.achievement();
        }
      }
    }
    return newly;
  }

  // Periodic flush for continuous stats (walkMeters / driveMeters)
  tick(dt) {
    if (!this._dirty) return;
    this._saveCd += dt;
    if (this._saveCd >= 8) {
      this._saveCd = 0;
      this._dirty = false;
      this.saveLocal();
      if (this.G.account && this.G.account.scheduleSync) this.G.account.scheduleSync();
    }
  }

  toJSON() {
    const cleanStats = {};
    for (const [k, v] of Object.entries(this.stats)) {
      cleanStats[k] = Math.floor(Number(v) || 0);
    }
    return {
      xp: Math.floor(this.xp || 0),
      level: this.level || 1,
      stats: cleanStats,
      unlocked: [...this.unlocked],
    };
  }

  loadData(data) {
    this.stats = {};
    this.unlocked = new Set();
    this.xp = 0;
    this.level = 1;
    if (data && typeof data === 'object') {
      if (data.stats && typeof data.stats === 'object') {
        for (const [k, v] of Object.entries(data.stats)) {
          this.stats[k] = Number(v) || 0;
        }
      }
      if (Array.isArray(data.unlocked)) {
        for (const id of data.unlocked) {
          if (this.byId.has(id)) this.unlocked.add(id);
        }
      }
      // Recalculate XP deterministically from unlocked achievements (or preserve higher explicit XP)
      let calcXp = 0;
      for (const id of this.unlocked) {
        const a = this.byId.get(id);
        if (a) calcXp += a.xp;
      }
      this.xp = Math.max(calcXp, Math.floor(Number(data.xp) || 0));
      this.stats.unlockedCount = this.unlocked.size;
      this.level = this.getLevelInfo().level;
    }
    this.saveLocal();
  }

  reset() {
    this.loadData(null);
  }

  saveLocal() {
    try {
      localStorage.setItem(LOCAL_ACH_KEY, JSON.stringify(this.toJSON()));
    } catch {}
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_ACH_KEY);
      if (raw) this.loadData(JSON.parse(raw));
    } catch {}
  }
}
