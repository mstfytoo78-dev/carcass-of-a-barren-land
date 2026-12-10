// Live Global Real-Players Rankings System (🏅 التصنيف — Real Players ONLY, ZERO Bots!)
// Connects every installed copy of «جيفة القحل» directly to the live HTTPS Rankings Server
// to track & rank ONLY real players who installed the game:
//   1. 🔥 الأكثر لعباً يومياً (Daily Playtime)
//   2. ☠️ أكثر قاتلي الزومبي (Total Zombie & Cave Dweller Kills)
//   3. ⏱️ أطول مدة اتصال (Total Connected Duration + Live Online Presence)

const RANKINGS_KEY = 'zs_rankings_v1';
const RANKINGS_PEERS_KEY = 'zs_rankings_peers_v2';

export const RANKINGS_LIVE_URL = 'https://ntfy.sh/jeefat_al_qahl_global_ranks_v2';
export const RANKINGS_ARCHIVE_URL = 'https://raw.githubusercontent.com/mstfytoo78-dev/carcass-of-a-barren-land/rankings-data/leaderboard.json';
export const ONLINE_WINDOW_SEC = 180; // Active on server within last 3 minutes -> 🟢 متصل الآن

export const RANKING_TABS = [
  { id: 'daily',  icon: '🔥', label: 'الأكثر لعباً يومياً',  metricLabel: 'لعب اليوم' },
  { id: 'kills',  icon: '☠️', label: 'أكثر قاتلي الزومبي',   metricLabel: 'قتل الزومبي' },
  { id: 'online', icon: '⏱️', label: 'أطول مدة اتصال',       metricLabel: 'مدة الاتصال' },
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

export function formatLastSeenAr(lastSeenSec, nowSec = Math.floor(Date.now() / 1000)) {
  const diff = Math.max(0, nowSec - (Number(lastSeenSec) || 0));
  if (diff <= ONLINE_WINDOW_SEC) return 'متصل الآن';
  if (diff < 3600) return `منذ ${Math.max(1, Math.floor(diff / 60))} د`;
  if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} س`;
  return `منذ ${Math.floor(diff / 86400)} يوم`;
}

// Async native AndroidBridge / Fetch transport with non-blocking callback map
let _reqSeq = 1;
const _pendingReqs = new Map();

function ensureNativeCallback() {
  if (typeof window !== 'undefined' && !window.__onRankServerResp) {
    window.__onRankServerResp = (reqId, status, body) => {
      const fn = _pendingReqs.get(reqId);
      if (fn) {
        _pendingReqs.delete(reqId);
        fn({ ok: status >= 200 && status < 300, status, text: body || '' });
      }
    };
  }
}

let _rkBackoffUntil = 0;

async function serverRequest(url, method = 'GET', body = '') {
  if (url.startsWith('https://ntfy.sh/') && Date.now() < _rkBackoffUntil) {
    return { ok: false, status: 429, text: '' };
  }
  ensureNativeCallback();
  let bridgeRes = null;
  try {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.rankingsServerRequest === 'function') {
      const id = `rk_${_reqSeq++}`;
      bridgeRes = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          _pendingReqs.delete(id);
          resolve({ ok: false, status: 0, text: '' });
        }, 9000);
        _pendingReqs.set(id, (res) => {
          clearTimeout(timer);
          resolve(res);
        });
        br.rankingsServerRequest(id, url, method, body || '');
      });
      if (bridgeRes && bridgeRes.status === 429) {
        _rkBackoffUntil = Date.now() + 30000;
        return bridgeRes;
      }
      if (bridgeRes && (bridgeRes.ok || (bridgeRes.status >= 400 && bridgeRes.status < 500))) {
        return bridgeRes;
      }
    }
  } catch {}

  if (typeof fetch === 'function') {
    try {
      const headers = {};
      if (method === 'POST' && url.startsWith('https://ntfy.sh/')) {
        headers.Cache = 'yes';
        headers['Content-Type'] = 'text/plain; charset=utf-8';
      }
      const resp = await fetch(url, {
        method,
        headers,
        body: method !== 'GET' && body ? body : undefined,
      });
      if (resp.status === 429) _rkBackoffUntil = Date.now() + 30000;
      const text = resp.ok ? await resp.text() : '';
      return { ok: resp.ok, status: resp.status, text };
    } catch {
      return bridgeRes || { ok: false, status: 0, text: '' };
    }
  }
  return bridgeRes || { ok: false, status: 0, text: '' };
}

export class RankingsManager {
  constructor(G) {
    this.G = G;
    this._saveAcc = 0;
    this._heartbeatAcc = 0;
    this._lastPushMs = 0;
    this._syncing = false;
    this.sessionSec = 0;
    this.serverState = 'idle'; // 'idle' | 'syncing' | 'online' | 'offline'
    this.lastSyncAt = 0;
    this.serverClockSec = Math.floor(Date.now() / 1000);
    this.data = this._defaultData();
    this.peers = new Map(); // Real players fetched from live server + permanent archive (NO bots!)
    this._load();
    this._loadPeersCache();
    this._rollDayIfNeeded();
    ensureNativeCallback();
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

  _loadPeersCache() {
    try {
      const raw = localStorage.getItem(RANKINGS_PEERS_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      for (const rec of arr) this._ingestPeerRecord(rec, rec.lastSeenSec || rec.ts || 0);
    } catch {}
  }

  _savePeersCache() {
    try {
      const arr = [...this.peers.values()].slice(0, 200);
      localStorage.setItem(RANKINGS_PEERS_KEY, JSON.stringify(arr));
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

  // Called in both Lobby loop and Gameplay loop to track real active playtime + send automatic live server heartbeats!
  tick(dt) {
    if (!dt || dt <= 0) return;
    const step = Math.min(dt, 1.0);
    this.sessionSec += step;
    this.data.dailySec += step;
    this.data.totalOnlineSec += step;
    this._saveAcc += step;
    this._heartbeatAcc += step;
    if (this._saveAcc >= 8.0) {
      this._saveAcc = 0;
      this._rollDayIfNeeded();
      this.save();
    }
    // Live server heartbeat every 60s so other real players see your 🟢 متصل الآن status live!
    if (this._heartbeatAcc >= 60.0) {
      this._heartbeatAcc = 0;
      this.syncWithServer(false);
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
    // Push live kill update (throttled inside pushToServer to avoid spam)
    if (this.data.totalKills % 5 === 0) {
      this.pushToServer(false);
    }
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
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: String(prof.id || 'JQ-100001').slice(0, 24),
      name: String(prof.name || 'أسم لاعب').slice(0, 22),
      avatar: String(prof.avatar || '🪖').slice(0, 4),
      photo: prof.photo || '',
      level: Math.max(1, Math.floor(lvlInfo.level || 1)),
      date: this.data.date || todayDateKey(),
      dailySec: Math.floor(this.data.dailySec || 0),
      dailyKills: Math.floor(this.data.dailyKills || 0),
      kills: Math.floor(kills),
      onlineSec: Math.floor(this.data.totalOnlineSec || 0),
      streak: Math.max(1, Math.floor(this.data.streakDays || 1)),
      lastSeenSec: nowSec,
      online: true,
      isMe: true,
    };
  }

  isEligibleForRanking() {
    const linked = !!(this.G && this.G.account && this.G.account.isLinked());
    if (!linked) return false;
    const online = (typeof navigator === 'undefined') ? true : (navigator.onLine !== false);
    return online;
  }

  _buildWirePayload() {
    const me = this.getPlayerEntry();
    const prov = (this.G && this.G.account && this.G.account.current && this.G.account.current.provider) || '';
    return JSON.stringify({
      v: 2,
      auth: prov,
      id: me.id,
      name: me.name,
      av: me.avatar,
      lv: me.level,
      d: me.date,
      ds: me.dailySec,
      k: me.kills,
      os: me.onlineSec,
      st: me.streak,
      ts: me.lastSeenSec,
    });
  }

  // Validates & merges a real player record received from the live server or permanent archive!
  _ingestPeerRecord(raw, serverTimeSec = 0) {
    if (!raw || typeof raw !== 'object') return false;
    const id = String(raw.id || '').trim().slice(0, 24);
    if (!id || id.length < 3) return false;
    const name = String(raw.name || 'أسم لاعب').trim().slice(0, 22) || 'أسم لاعب';
    const avatar = String(raw.av || raw.avatar || '🪖').slice(0, 4);
    const level = Math.max(1, Math.min(9999, Math.floor(Number(raw.lv ?? raw.level) || 1)));
    const date = String(raw.d || raw.date || '');
    const dailySecRaw = Math.max(0, Math.min(86400, Math.floor(Number(raw.ds ?? raw.dailySec) || 0)));
    const kills = Math.max(0, Math.min(10000000, Math.floor(Number(raw.k ?? raw.kills) || 0)));
    const onlineSec = Math.max(0, Math.min(500000000, Math.floor(Number(raw.os ?? raw.onlineSec) || 0)));
    const streak = Math.max(1, Math.min(3650, Math.floor(Number(raw.st ?? raw.streak) || 1)));
    const lastSeenSec = Math.floor(Number(serverTimeSec || raw.lastSeenSec || raw.ts) || 0);

    const prev = this.peers.get(id);
    if (!prev) {
      this.peers.set(id, {
        id, name, avatar, level, date,
        dailySec: dailySecRaw,
        kills, onlineSec, streak, lastSeenSec,
        isMe: false,
      });
      return true;
    }

    // Merge newer timestamp info + keep highest lifetime kills/onlineSec/level
    const isNewer = lastSeenSec >= (prev.lastSeenSec || 0);
    if (isNewer) {
      prev.name = name;
      prev.avatar = avatar;
      prev.lastSeenSec = lastSeenSec;
    }
    prev.level = Math.max(prev.level, level);
    prev.kills = Math.max(prev.kills, kills);
    prev.onlineSec = Math.max(prev.onlineSec, onlineSec);
    prev.streak = Math.max(prev.streak, streak);
    if (date && date > (prev.date || '')) {
      prev.date = date;
      prev.dailySec = dailySecRaw;
    } else if (date === prev.date) {
      prev.dailySec = Math.max(prev.dailySec, dailySecRaw);
    }
    return true;
  }

  // Parse NDJSON messages from live ntfy.sh Rankings Server channel
  ingestLiveFeedText(ndjsonText) {
    if (!ndjsonText || typeof ndjsonText !== 'string') return 0;
    let count = 0;
    let latestServerTime = this.serverClockSec;
    const lines = ndjsonText.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (!ln || !ln.startsWith('{')) continue;
      try {
        const env = JSON.parse(ln);
        if (env.time && Number(env.time) > latestServerTime) {
          latestServerTime = Number(env.time);
        }
        if (env.event !== 'message' || !env.message) continue;
        const payload = JSON.parse(env.message);
        const validAuth = payload && ['google', 'discord', 'github'].includes(payload.auth);
        if (payload && payload.v === 2 && validAuth && this._ingestPeerRecord(payload, env.time || payload.ts || 0)) {
          count++;
        }
      } catch {}
    }
    if (latestServerTime > 0) this.serverClockSec = latestServerTime;
    return count;
  }

  // Parse permanent GitHub real-players archive JSON
  ingestArchiveJSON(jsonText) {
    if (!jsonText || typeof jsonText !== 'string') return 0;
    try {
      const parsed = JSON.parse(jsonText);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.players) ? parsed.players : []);
      let count = 0;
      for (const rec of list) {
        if (this._ingestPeerRecord(rec, rec.lastSeenSec || rec.ts || 0)) count++;
      }
      return count;
    } catch {
      return 0;
    }
  }

  async pushToServer(force = false) {
    if (!this.isEligibleForRanking()) return false;
    const now = Date.now();
    if (!force && now - this._lastPushMs < 35000) return false;
    this._lastPushMs = now;
    const res = await serverRequest(RANKINGS_LIVE_URL, 'POST', this._buildWirePayload());
    if (res.ok && res.text) {
      try {
        const ack = JSON.parse(res.text);
        if (ack && ack.time) this.serverClockSec = Number(ack.time);
      } catch {}
    }
    return !!res.ok;
  }

  async syncWithServer(forcePush = false) {
    if (this._syncing) return false;
    this._syncing = true;
    this.serverState = 'syncing';
    this._notifyUI();

    try {
      const pushPromise = this.pushToServer(forcePush);
      const livePromise = serverRequest(`${RANKINGS_LIVE_URL}/json?poll=1&since=all`, 'GET');
      const archPromise = serverRequest(`${RANKINGS_ARCHIVE_URL}?t=${Date.now()}`, 'GET');

      const [pushed, liveRes, archRes] = await Promise.all([pushPromise, livePromise, archPromise]);

      if (archRes && archRes.ok && archRes.text) {
        this.ingestArchiveJSON(archRes.text);
      }
      if (liveRes && liveRes.ok && liveRes.text) {
        this.ingestLiveFeedText(liveRes.text);
      }

      if (pushed || (liveRes && liveRes.ok) || (archRes && archRes.ok)) {
        this.serverState = 'online';
        this.lastSyncAt = Date.now();
        this._savePeersCache();
      } else {
        this.serverState = 'offline';
      }
      this._notifyUI();
      return this.serverState === 'online';
    } catch {
      this.serverState = 'offline';
      this._notifyUI();
      return false;
    } finally {
      this._syncing = false;
    }
  }

  _notifyUI() {
    if (this.G && this.G.ui && typeof this.G.ui.onRankingsUpdated === 'function') {
      this.G.ui.onRankingsUpdated();
    }
  }

  // Returns ONLY REAL PLAYERS who installed the game (zero fake bots!), sorted by daily / kills / online!
  getBoard(category = 'daily') {
    const cat = RANKING_TABS.some(t => t.id === category) ? category : 'daily';
    const today = todayDateKey();
    const me = this.getPlayerEntry();
    const nowSec = Math.max(Math.floor(Date.now() / 1000), this.serverClockSec || 0);

    const entries = [];
    for (const p of this.peers.values()) {
      if (p.id === me.id) continue; // Always use our live local record for self
      const isOnline = p.lastSeenSec > 0 && (nowSec - p.lastSeenSec) <= ONLINE_WINDOW_SEC;
      entries.push({
        id: p.id,
        name: p.name,
        avatar: p.avatar || '🪖',
        photo: '',
        level: p.level || 1,
        dailySec: p.date === today ? (p.dailySec || 0) : 0,
        kills: p.kills || 0,
        onlineSec: p.onlineSec || 0,
        streak: p.streak || 1,
        lastSeenSec: p.lastSeenSec || 0,
        lastSeenText: formatLastSeenAr(p.lastSeenSec, nowSec),
        online: isOnline,
        isMe: false,
      });
    }

    const eligible = this.isEligibleForRanking();
    if (eligible) {
      me.lastSeenText = 'متصل الآن';
      entries.push(me);
    }

    const scoreOf = (e) => (cat === 'kills' ? e.kills : cat === 'online' ? e.onlineSec : e.dailySec);
    entries.sort((a, b) => {
      const diff = scoreOf(b) - scoreOf(a);
      if (diff !== 0) return diff;
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.onlineSec !== a.onlineSec) return b.onlineSec - a.onlineSec;
      return a.isMe ? -1 : b.isMe ? 1 : 0;
    });

    entries.forEach((e, idx) => { e.rank = idx + 1; });
    const myEntry = eligible ? (entries.find(e => e.isMe) || me) : me;
    const onlineCount = entries.filter(e => e.online).length;

    return {
      category: cat,
      list: entries,
      myEntry,
      myRanked: eligible,
      myRank: eligible ? (myEntry.rank || 1) : 0,
      totalPlayers: entries.length,
      onlineCount,
      serverState: this.serverState,
      lastSyncAt: this.lastSyncAt,
    };
  }
}
