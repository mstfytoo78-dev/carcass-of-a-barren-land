// Lobby Leaderboard & Player Rankings System (🏅 التصنيف)
// Tracks Daily Active Playtime, Total Zombie Kills, and Total Connected Duration
// with persistent storage + AccountManager backup integration!

const RANKINGS_KEY = 'zs_rankings_v1';

export const RANKING_TABS = [
  { id: 'daily',  icon: '🔥', label: 'الأكثر لعباً يومياً',   metricLabel: 'لعب اليوم' },
  { id: 'kills',  icon: '☠️', label: 'أكثر قاتلي الزومبي',    metricLabel: 'قتل الزومبي' },
  { id: 'online', icon: '⏱️', label: 'أطول مدة اتصال',        metricLabel: 'مدة الاتصال' },
];

// Realistic competitive survivor roster (deterministically refreshed each day; ready for live online sync!)
const RIVAL_ROSTER = [
  { id: 'JQ-801102', name: 'صقر الرافدين',    avatar: '🦅', level: 34, baseDaily: 12600, baseKills: 4820, baseOnline: 312000, streak: 29, online: true  },
  { id: 'JQ-802419', name: 'ذئب الصحراء',     avatar: '🐺', level: 31, baseDaily: 11100, baseKills: 4190, baseOnline: 274000, streak: 24, online: true  },
  { id: 'JQ-803884', name: 'أسد البقاء',      avatar: '🦁', level: 29, baseDaily:  9840, baseKills: 3740, baseOnline: 248500, streak: 21, online: true  },
  { id: 'JQ-804215', name: 'القناص العراقي',  avatar: '🎯', level: 27, baseDaily:  8920, baseKills: 3320, baseOnline: 219000, streak: 18, online: false },
  { id: 'JQ-805901', name: 'شبح الليل',       avatar: '👻', level: 25, baseDaily:  8100, baseKills: 2890, baseOnline: 192400, streak: 16, online: true  },
  { id: 'JQ-806332', name: 'الناجي الملكي',   avatar: '👑', level: 24, baseDaily:  7440, baseKills: 2540, baseOnline: 176200, streak: 15, online: true  },
  { id: 'JQ-807118', name: 'فارس القحل',      avatar: '⚔️', level: 22, baseDaily:  6720, baseKills: 2180, baseOnline: 154800, streak: 13, online: false },
  { id: 'JQ-808774', name: 'عاصفة الشمال',    avatar: '⚡', level: 21, baseDaily:  6050, baseKills: 1870, baseOnline: 138000, streak: 12, online: true  },
  { id: 'JQ-809540', name: 'ShadowHunter',    avatar: '🪖', level: 19, baseDaily:  5400, baseKills: 1560, baseOnline: 121500, streak: 10, online: true  },
  { id: 'JQ-810221', name: 'نمر بغداد',       avatar: '🐯', level: 18, baseDaily:  4860, baseKills: 1310, baseOnline: 108400, streak:  9, online: false },
  { id: 'JQ-811608', name: 'صياد العفاريت',   avatar: '🔥', level: 16, baseDaily:  4200, baseKills: 1080, baseOnline:  94200, streak:  8, online: true  },
  { id: 'JQ-812490', name: 'أبو رعد',         avatar: '💀', level: 15, baseDaily:  3660, baseKills:  890, baseOnline:  81600, streak:  7, online: false },
  { id: 'JQ-813019', name: 'DesertFox',       avatar: '🦊', level: 14, baseDaily:  3180, baseKills:  720, baseOnline:  69800, streak:  6, online: true  },
  { id: 'JQ-814755', name: 'الجنرال',         avatar: '🎖️', level: 12, baseDaily:  2700, baseKills:  560, baseOnline:  58400, streak:  6, online: false },
  { id: 'JQ-815382', name: 'الكاسر',          avatar: '🛡️', level: 11, baseDaily:  2280, baseKills:  420, baseOnline:  47900, streak:  5, online: true  },
  { id: 'JQ-816811', name: 'سيف النار',       avatar: '🗡️', level: 10, baseDaily:  1860, baseKills:  310, baseOnline:  38200, streak:  4, online: false },
  { id: 'JQ-817264', name: 'ViperX',          avatar: '🐍', level:  9, baseDaily:  1500, baseKills:  225, baseOnline:  30400, streak:  4, online: true  },
  { id: 'JQ-818933', name: 'الذئب الأبيض',    avatar: '❄️', level:  8, baseDaily:  1140, baseKills:  155, baseOnline:  23100, streak:  3, online: false },
  { id: 'JQ-819402', name: 'براق الصحراء',    avatar: '🌟', level:  7, baseDaily:   840, baseKills:  105, baseOnline:  16800, streak:  3, online: true  },
  { id: 'JQ-820117', name: 'StormRider',      avatar: '🌪️', level:  6, baseDaily:   600, baseKills:   68, baseOnline:  11400, streak:  2, online: false },
  { id: 'JQ-821588', name: 'المنتقم',         avatar: '🎯', level:  5, baseDaily:   420, baseKills:   40, baseOnline:   7200, streak:  2, online: true  },
  { id: 'JQ-822905', name: 'FrostWolf',       avatar: '🧊', level:  4, baseDaily:   240, baseKills:   20, baseOnline:   3900, streak:  1, online: false },
  { id: 'JQ-823341', name: 'البطل الصامت',    avatar: '🪖', level:  3, baseDaily:   120, baseKills:    9, baseOnline:   1800, streak:  1, online: true  },
  { id: 'JQ-824790', name: 'ناجٍ جديد',       avatar: '🏕️', level:  2, baseDaily:    45, baseKills:    3, baseOnline:    600, streak:  1, online: false },
];

export function todayDateKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDurationAr(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs >= 1) return `${hrs}س ${mins}د`;
  if (mins >= 1) return `${mins}د ${secs}ث`;
  return `${secs}ث`;
}

function daySeedHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 1000) / 1000;
}

export class RankingsManager {
  constructor(G) {
    this.G = G;
    this._saveAcc = 0;
    this.sessionSec = 0;
    this.data = this._defaultData();
    this._load();
    this._rollDayIfNeeded();
  }

  _defaultData() {
    return {
      date: todayDateKey(),
      dailySec: 0,
      dailyKills: 0,
      totalOnlineSec: 0,
      totalKills: 0,
      streakDays: 1,
    };
  }

  _load() {
    try {
      const raw = localStorage.getItem(RANKINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.data = { ...this._defaultData(), ...parsed };
        }
      }
    } catch {}
  }

  save() {
    try { localStorage.setItem(RANKINGS_KEY, JSON.stringify(this.data)); } catch {}
  }

  toJSON() {
    return { ...this.data };
  }

  loadData(saved) {
    if (!saved || typeof saved !== 'object') {
      this.data = this._defaultData();
    } else {
      this.data = { ...this._defaultData(), ...saved };
      this._rollDayIfNeeded();
    }
    this.save();
  }

  reset() {
    this.data = this._defaultData();
    this.sessionSec = 0;
    this.save();
  }

  _rollDayIfNeeded() {
    const today = todayDateKey();
    if (this.data.date !== today) {
      // Check if previous saved day was yesterday to maintain streak
      const prev = new Date(`${this.data.date}T00:00:00`);
      const cur = new Date(`${today}T00:00:00`);
      const diffDays = Math.round((cur - prev) / 86400000);
      this.data.streakDays = diffDays === 1 ? (Number(this.data.streakDays) || 1) + 1 : 1;
      this.data.date = today;
      this.data.dailySec = 0;
      this.data.dailyKills = 0;
      this.save();
    }
  }

  // Called in both Lobby loop and Gameplay loop to count real connected & daily playtime!
  tick(dt) {
    if (!dt || dt <= 0) return;
    const step = Math.min(dt, 1.0);
    this.sessionSec += step;
    this.data.dailySec += step;
    this.data.totalOnlineSec += step;
    this._saveAcc += step;
    if (this._saveAcc >= 8.0) {
      this._saveAcc = 0;
      this._rollDayIfNeeded();
      this.save();
    }
  }

  recordKill(n = 1) {
    this._rollDayIfNeeded();
    const delta = Math.max(1, Number(n) || 1);
    this.data.dailyKills = (Number(this.data.dailyKills) || 0) + delta;
    this.data.totalKills = Math.max(
      (Number(this.data.totalKills) || 0) + delta,
      this._achKills()
    );
    this.save();
  }

  _achKills() {
    return (this.G && this.G.ach && this.G.ach.stats && Number(this.G.ach.stats.kills)) || 0;
  }

  getPlayerEntry() {
    this._rollDayIfNeeded();
    const prof = (this.G && this.G.profile) || {};
    const lvlInfo = (this.G && this.G.ach && this.G.ach.getLevelInfo)
      ? this.G.ach.getLevelInfo()
      : { level: 1 };
    const kills = Math.max(Number(this.data.totalKills) || 0, this._achKills());
    if (kills > (this.data.totalKills || 0)) this.data.totalKills = kills;
    return {
      id: prof.id || 'JQ-100001',
      name: prof.name || 'أسم لاعب',
      avatar: prof.avatar || '🪖',
      photo: prof.photo || '',
      level: lvlInfo.level || 1,
      dailySec: Math.floor(this.data.dailySec || 0),
      dailyKills: Math.floor(this.data.dailyKills || 0),
      kills: Math.floor(kills),
      onlineSec: Math.floor(this.data.totalOnlineSec || 0),
      streak: Math.max(1, Math.floor(this.data.streakDays || 1)),
      online: true,
      isMe: true,
    };
  }

  // Returns sorted Top-25 leaderboard for 'daily' | 'kills' | 'online' including the player's live rank!
  getBoard(category = 'daily') {
    const cat = RANKING_TABS.some(t => t.id === category) ? category : 'daily';
    const dayKey = todayDateKey();
    const me = this.getPlayerEntry();

    const entries = RIVAL_ROSTER.map((r) => {
      const jitter = daySeedHash(`${dayKey}:${r.id}`);
      const dailySec = Math.round(r.baseDaily * (0.88 + jitter * 0.28));
      const kills = Math.round(r.baseKills + Math.floor(jitter * 45));
      const onlineSec = Math.round(r.baseOnline + dailySec);
      return {
        id: r.id,
        name: r.name,
        avatar: r.avatar,
        photo: '',
        level: r.level,
        dailySec,
        dailyKills: Math.max(1, Math.round(dailySec / 140)),
        kills,
        onlineSec,
        streak: r.streak,
        online: r.online,
        isMe: false,
      };
    });

    entries.push(me);

    const scoreOf = (e) => (cat === 'kills' ? e.kills : cat === 'online' ? e.onlineSec : e.dailySec);
    entries.sort((a, b) => {
      const diff = scoreOf(b) - scoreOf(a);
      if (diff !== 0) return diff;
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      return b.kills - a.kills;
    });

    entries.forEach((e, idx) => { e.rank = idx + 1; });
    const myEntry = entries.find(e => e.isMe) || me;

    return {
      category: cat,
      list: entries,
      myEntry,
      myRank: myEntry.rank || entries.length,
      totalPlayers: entries.length,
    };
  }
}
