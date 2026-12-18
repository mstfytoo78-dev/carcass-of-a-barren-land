// Account Linking & Cross-Reinstall Cloud Progress Restore (Google, Discord, GitHub)
// Strictly isolates each account's Level, XP, 1,000 Achievements, Stats & Profile so returning
// to an old linked account restores EVERYTHING (even after deleting the account or uninstalling the app!).

export const ACCOUNT_PROVIDERS = {
  google:  { id: 'google',  name: 'Google',  short: 'G',  badge: '🔴', placeholder: 'example@gmail.com', hint: 'أدخل بريدك الإلكتروني في Google (Gmail)' },
  discord: { id: 'discord', name: 'Discord', short: 'D',  badge: '🟣', placeholder: 'username',          hint: 'أدخل اسم المستخدم في Discord' },
  github:  { id: 'github',  name: 'GitHub',  short: 'GH', badge: '⚫', placeholder: 'github-username',   hint: 'أدخل اسم حساب GitHub (ورمز الوصول اختيارياً للمزامنة السحابية)' },
};

const ONBOARD_KEY = 'zs_onboard_done_v1';
const ACTIVE_ACCT_KEY = 'zs_active_account_v1';
const VAULT_PREFIX = 'zs_acct_vault_';
const WORLDS_KEY = 'zs_worlds_v2';
const FRIENDS_KEY = 'zs_friends_v1';
const SETTINGS_KEY = 'zs_settings';
const CF_VAULT_BASE = 'https://carcass-of-a-barren-land.mstfytoo78.workers.dev/vault/';
const CLOUD_VAULT_BASE = 'https://ntfy.sh/jeefat_acct_v2_';
const GIST_FILENAME = 'jeefat_al_qahl_save.json';

export function normalizeIdentifier(provider, raw) {
  let s = String(raw || '').trim().toLowerCase();
  if (provider === 'discord' || provider === 'github') {
    s = s.replace(/^@+/, '');
  }
  return s.replace(/\s+/g, '');
}

// Deterministic 64-bit FNV-1a hex hash -> identical across reinstalls & devices!
export function computeAccountKey(provider, identifier) {
  const norm = normalizeIdentifier(provider, identifier);
  const input = `${provider}:${norm}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  return `${provider}_${hex}`;
}

// Deterministic permanent Player ID tied to a linked account key (e.g. JQ-482913)
export function computeAccountPlayerId(accountKey) {
  let h = 2166136261;
  const s = String(accountKey || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const num = 100000 + (h % 900000);
  return `JQ-${num}`;
}

export class AccountManager {
  constructor(G) {
    this.G = G;
    this.current = null; // null (guest) | { key, provider, identifier, displayName, linkedAt, ghToken?, gistId? }
    this._syncTimer = null;
    this._lastCloudPushMs = 0;
    this._loadActiveSession();
    if (typeof window !== 'undefined') {
      window.__onNativeAuthResult = (provider, identifier, displayName, token, ok, errMsg) => {
        this.handleNativeAuthResult(provider, identifier, displayName, token, ok, errMsg);
      };
      // Auto-flush full account + worlds snapshot to permanent cloud when closing/backgrounding iPhone Safari or PC tab!
      const flushOnLeave = () => {
        if (!this.isLinked()) return;
        try {
          if (this.G && this.G.started && typeof this.G.save === 'function') this.G.save(true);
          this.syncNow(true, { keepalive: true });
        } catch {}
      };
      window.addEventListener('pagehide', flushOnLeave);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') flushOnLeave();
        });
      }
    }
  }

  hasNativeAuth() {
    return !!(typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.startNativeAuth === 'function');
  }

  // Launches Native Android Google Account Picker (1 tap!) OR Auto-Return Browser for Discord / GitHub!
  startNativeAuth(provider) {
    if (!ACCOUNT_PROVIDERS[provider]) return { launched: false, mode: 'invalid' };
    if (this.hasNativeAuth()) {
      try {
        window.AndroidBridge.startNativeAuth(provider);
        return { launched: true, mode: 'native' };
      } catch {}
    }
    return { launched: false, mode: 'manual' };
  }

  async handleNativeAuthResult(provider, identifier, displayName, token, ok, errMsg) {
    let res;
    if (!ok || !identifier) {
      res = { ok: false, provider, error: errMsg || 'تم إلغاء تسجيل الدخول' };
    } else {
      res = await this.linkAccount(provider, identifier, {
        displayName: displayName || '',
        ghToken: token || '',
      });
    }
    if (this.G && this.G.ui && typeof this.G.ui.onNativeAuthComplete === 'function') {
      this.G.ui.onNativeAuthComplete(res);
    }
    return res;
  }

  isFirstRun() {
    try {
      return !localStorage.getItem(ONBOARD_KEY);
    } catch {
      return false;
    }
  }

  markOnboardDone() {
    try { localStorage.setItem(ONBOARD_KEY, '1'); } catch {}
  }

  isLinked() {
    return !!(this.current && this.current.key && this.current.provider);
  }

  getProviderInfo() {
    if (!this.current) return null;
    return ACCOUNT_PROVIDERS[this.current.provider] || null;
  }

  _loadActiveSession() {
    try {
      const raw = localStorage.getItem(ACTIVE_ACCT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.key && parsed.provider) {
          this.current = parsed;
        }
      }
    } catch {}
  }

  _saveActiveSession() {
    try {
      if (this.current) localStorage.setItem(ACTIVE_ACCT_KEY, JSON.stringify(this.current));
      else localStorage.removeItem(ACTIVE_ACCT_KEY);
    } catch {}
  }

  _collectWorldsBundle() {
    let worlds = [];
    const worldSaves = {};
    try {
      const raw = localStorage.getItem(WORLDS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        worlds = parsed.slice(0, 12);
        for (const w of worlds) {
          if (!w || !w.id) continue;
          try {
            const wRaw = localStorage.getItem(`zs_world_${w.id}`);
            if (wRaw) worldSaves[w.id] = JSON.parse(wRaw);
          } catch {}
        }
      }
    } catch {}
    return { worlds, worldSaves };
  }

  _restoreWorldsBundle(worlds, worldSaves) {
    if (!Array.isArray(worlds)) return 0;
    let restoredCount = 0;
    try {
      // Remove any stale world save keys not in the restored account's worlds list
      const prevRaw = localStorage.getItem(WORLDS_KEY);
      const prev = prevRaw ? JSON.parse(prevRaw) : [];
      const nextIds = new Set(worlds.map(w => w && w.id).filter(Boolean));
      if (Array.isArray(prev)) {
        for (const pw of prev) {
          if (pw && pw.id && !nextIds.has(pw.id)) {
            try { localStorage.removeItem(`zs_world_${pw.id}`); } catch {}
          }
        }
      }
      localStorage.setItem(WORLDS_KEY, JSON.stringify(worlds));
      const savesObj = (worldSaves && typeof worldSaves === 'object') ? worldSaves : {};
      for (const w of worlds) {
        if (!w || !w.id) continue;
        if (savesObj[w.id]) {
          try { localStorage.setItem(`zs_world_${w.id}`, JSON.stringify(savesObj[w.id])); } catch {}
        }
        restoredCount++;
      }
    } catch {}
    return restoredCount;
  }

  _clearLocalWorlds() {
    try {
      const prevRaw = localStorage.getItem(WORLDS_KEY);
      const prev = prevRaw ? JSON.parse(prevRaw) : [];
      if (Array.isArray(prev)) {
        for (const pw of prev) {
          if (pw && pw.id) {
            try { localStorage.removeItem(`zs_world_${pw.id}`); } catch {}
          }
        }
      }
      localStorage.setItem(WORLDS_KEY, '[]');
    } catch {}
  }

  _collectFriends() {
    try {
      const raw = localStorage.getItem(FRIENDS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.slice(0, 100) : [];
    } catch { return []; }
  }

  _collectSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  _buildSnapshot() {
    const G = this.G;
    const ach = G.ach ? G.ach.toJSON() : { xp: 0, level: 1, stats: {}, unlocked: [] };
    const prof = G.profile || {};
    const { worlds, worldSaves } = this._collectWorldsBundle();
    return {
      schema: 3,
      key: this.current ? this.current.key : 'guest',
      provider: this.current ? this.current.provider : 'guest',
      identifier: this.current ? this.current.identifier : '',
      updatedAt: Date.now(),
      profile: {
        name: prof.name || 'أسم لاعب',
        avatar: prof.avatar || '🪖',
        outfit: prof.outfit || 'ranger',
        id: prof.id || 'JQ-100001',
      },
      achievements: ach,
      rankings: G.rankings ? G.rankings.toJSON() : null,
      worlds,
      worldSaves,
      friends: this._collectFriends(),
      settings: this._collectSettings(),
    };
  }

  _applySnapshot(snap) {
    const G = this.G;
    if (!snap || typeof snap !== 'object') return { worldsRestored: 0 };
    if (snap.profile && G.profile) {
      if (snap.profile.name) G.profile.name = snap.profile.name;
      if (snap.profile.avatar) G.profile.avatar = snap.profile.avatar;
      if (snap.profile.outfit) G.profile.outfit = snap.profile.outfit;
      if (snap.profile.id) G.profile.id = snap.profile.id;
      if (G.saveProfile) G.saveProfile(true);
    }
    if (G.ach) {
      G.ach.loadData(snap.achievements || null);
    }
    if (G.rankings && snap.rankings) {
      G.rankings.loadData(snap.rankings);
    }
    let worldsRestored = 0;
    if (Array.isArray(snap.worlds)) {
      worldsRestored = this._restoreWorldsBundle(snap.worlds, snap.worldSaves);
    }
    if (Array.isArray(snap.friends)) {
      try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(snap.friends.slice(0, 100))); } catch {}
      if (G.mp && typeof G.mp._loadFriends === 'function') {
        G.mp._loadFriends();
      }
    }
    if (snap.settings && typeof snap.settings === 'object') {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(snap.settings)); } catch {}
      if (typeof G._loadSettings === 'function') {
        G.settings = G._loadSettings();
        if (typeof G.applySettings === 'function') G.applySettings();
      }
    }
    if (G.ui) {
      if (G.ui.syncProfileUI) G.ui.syncProfileUI();
      if (G.ui.renderWorlds) G.ui.renderWorlds();
    }
    return { worldsRestored };
  }

  _readLocalVault(key) {
    try {
      const raw = localStorage.getItem(VAULT_PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  _writeLocalVault(key, snap) {
    try {
      localStorage.setItem(VAULT_PREFIX + key, JSON.stringify(snap));
    } catch {}
  }

  _readNativeVault(key) {
    try {
      const br = typeof window !== 'undefined' && window.AndroidBridge;
      if (br && typeof br.loadAccountBackup === 'function') {
        const raw = br.loadAccountBackup(key);
        if (raw && raw.trim().startsWith('{')) return JSON.parse(raw);
      }
    } catch {}
    return null;
  }

  _writeNativeVault(key, snap) {
    try {
      const br = typeof window !== 'undefined' && window.AndroidBridge;
      if (br && typeof br.saveAccountBackup === 'function') {
        br.saveAccountBackup(key, JSON.stringify(snap));
      }
    } catch {}
  }

  // Primary Permanent Cloud Vault on our Cloudflare Durable Object SQLite backend (ALL devices: iPhone, PC, Android!)
  async _readCfCloudVault(key) {
    if (!key || typeof fetch !== 'function') return null;
    try {
      const url = `${CF_VAULT_BASE}${encodeURIComponent(key)}`;
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
      const resp = await fetch(url, { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (t) clearTimeout(t);
      if (!resp.ok) return null;
      const snap = await resp.json();
      if (snap && snap.key === key && snap.achievements) return snap;
      return null;
    } catch {
      return null;
    }
  }

  async _writeCfCloudVault(key, snap, opts = {}) {
    if (!key || !snap || typeof fetch !== 'function') return false;
    try {
      const url = `${CF_VAULT_BASE}${encodeURIComponent(key)}`;
      const body = JSON.stringify(snap);
      const ctrl = (!opts.keepalive && typeof AbortController === 'function') ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 9000) : null;
      const resp = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body,
        keepalive: !!opts.keepalive,
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (t) clearTimeout(t);
      return !!resp.ok;
    } catch {
      return false;
    }
  }

  // Legacy ntfy fallback reader (ensures older v1.7.x accounts migrate seamlessly to Permanent Cloudflare Vault!)
  async _readLegacyCloudVault(key) {
    if (!key || typeof fetch !== 'function') return null;
    try {
      const url = `${CLOUD_VAULT_BASE}${encodeURIComponent(key)}/json?poll=1&since=all`;
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
      const resp = await fetch(url, { method: 'GET', signal: ctrl ? ctrl.signal : undefined });
      if (t) clearTimeout(t);
      if (!resp.ok) return null;
      const text = await resp.text();
      if (!text) return null;
      const candidates = [];
      for (const ln of text.split('\n')) {
        const s = ln.trim();
        if (!s.startsWith('{')) continue;
        try {
          const env = JSON.parse(s);
          if (env.event !== 'message' || !env.message) continue;
          const snap = JSON.parse(env.message);
          if (snap && snap.key === key && snap.achievements) {
            candidates.push(snap);
          }
        } catch {}
      }
      return this._pickBestSnapshot(candidates);
    } catch {
      return null;
    }
  }

  async _readCloudVault(key) {
    const cfSnap = await this._readCfCloudVault(key);
    if (cfSnap) return cfSnap;
    return this._readLegacyCloudVault(key);
  }

  async _writeCloudVault(key, snap, force = false, opts = {}) {
    if (!key || !snap || typeof fetch !== 'function') return false;
    const now = Date.now();
    if (!force && now - this._lastCloudPushMs < 10000) return false;
    this._lastCloudPushMs = now;
    const cfOk = await this._writeCfCloudVault(key, snap, opts);
    if (cfOk) return true;
    // Fallback lightweight account-only push to legacy ntfy only if Cloudflare unreachable
    try {
      const lite = {
        schema: 2, key: snap.key, provider: snap.provider, identifier: snap.identifier,
        updatedAt: snap.updatedAt, profile: snap.profile, achievements: snap.achievements, rankings: snap.rankings,
      };
      const url = `${CLOUD_VAULT_BASE}${encodeURIComponent(key)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8', Cache: 'yes' },
        body: JSON.stringify(lite),
        keepalive: !!opts.keepalive,
      });
      return !!resp.ok;
    } catch {
      return false;
    }
  }

  async _httpCloud(url, method, token, bodyObj = null) {
    const payload = bodyObj ? JSON.stringify(bodyObj) : '';
    try {
      const br = typeof window !== 'undefined' && window.AndroidBridge;
      if (br && typeof br.cloudSyncRequest === 'function') {
        const resStr = br.cloudSyncRequest(url, method, token || '', payload);
        if (!resStr) return null;
        return JSON.parse(resStr);
      }
    } catch {}

    if (typeof fetch === 'function') {
      const headers = {
        Accept: 'application/vnd.github+json',
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (payload) headers['Content-Type'] = 'application/json';
      const resp = await fetch(url, { method, headers, body: payload || undefined });
      if (!resp.ok) return null;
      return await resp.json();
    }
    return null;
  }

  async _readGithubCloud(key, token) {
    if (!token) return null;
    try {
      const gists = await this._httpCloud('https://api.github.com/gists?per_page=30', 'GET', token);
      if (!Array.isArray(gists)) return null;
      const found = gists.find(g => g && g.files && g.files[GIST_FILENAME]);
      if (!found) return null;
      const detail = await this._httpCloud(`https://api.github.com/gists/${found.id}`, 'GET', token);
      const content = detail && detail.files && detail.files[GIST_FILENAME] && detail.files[GIST_FILENAME].content;
      if (!content) return null;
      const bundle = JSON.parse(content);
      const snap = bundle && bundle.accounts ? bundle.accounts[key] : (bundle && bundle.key === key ? bundle : null);
      if (snap) snap._gistId = found.id;
      return snap || null;
    } catch {
      return null;
    }
  }

  async _writeGithubCloud(key, token, snap) {
    if (!token) return false;
    try {
      let gistId = this.current && this.current.gistId;
      let bundle = { accounts: {} };
      if (!gistId) {
        const gists = await this._httpCloud('https://api.github.com/gists?per_page=30', 'GET', token);
        if (Array.isArray(gists)) {
          const found = gists.find(g => g && g.files && g.files[GIST_FILENAME]);
          if (found) gistId = found.id;
        }
      }
      if (gistId) {
        const detail = await this._httpCloud(`https://api.github.com/gists/${gistId}`, 'GET', token);
        const content = detail && detail.files && detail.files[GIST_FILENAME] && detail.files[GIST_FILENAME].content;
        if (content) {
          try {
            const parsed = JSON.parse(content);
            if (parsed && parsed.accounts) bundle = parsed;
          } catch {}
        }
      }
      bundle.accounts[key] = snap;
      const body = {
        description: 'Zombie Dayjur — Cloud Account Save',
        public: false,
        files: { [GIST_FILENAME]: { content: JSON.stringify(bundle) } },
      };
      const res = gistId
        ? await this._httpCloud(`https://api.github.com/gists/${gistId}`, 'PATCH', token, body)
        : await this._httpCloud('https://api.github.com/gists', 'POST', token, body);
      if (res && res.id && this.current) {
        this.current.gistId = res.id;
        this._saveActiveSession();
      }
      return !!(res && res.id);
    } catch {
      return false;
    }
  }

  _pickBestSnapshot(candidates) {
    const valid = candidates.filter(c => c && typeof c === 'object' && c.achievements);
    if (!valid.length) return null;
    const hasData = (s) => (Number(s.achievements.xp) || 0) > 0 || (Array.isArray(s.worlds) && s.worlds.length > 0);
    valid.sort((a, b) => {
      const aHas = hasData(a) ? 1 : 0;
      const bHas = hasData(b) ? 1 : 0;
      if (bHas !== aHas) return bHas - aHas;
      const aW = Array.isArray(a.worlds) ? a.worlds.length : 0;
      const bW = Array.isArray(b.worlds) ? b.worlds.length : 0;
      const aXp = Number(a.achievements.xp) || 0;
      const bXp = Number(b.achievements.xp) || 0;
      const aTs = Number(a.updatedAt) || 0;
      const bTs = Number(b.updatedAt) || 0;
      // Prefer newer timestamp whenever progress wasn't wiped (e.g. player built bases/worlds on PC then opened iPhone!)
      if (Math.abs(bTs - aTs) > 1500) {
        const newer = bTs > aTs ? b : a;
        const older = bTs > aTs ? a : b;
        const nXp = Number(newer.achievements.xp) || 0;
        const oXp = Number(older.achievements.xp) || 0;
        const nW = Array.isArray(newer.worlds) ? newer.worlds.length : 0;
        const oW = Array.isArray(older.worlds) ? older.worlds.length : 0;
        if (nXp >= oXp * 0.95 && (nW >= oW || (newer.schema || 0) >= 3)) {
          return bTs > aTs ? 1 : -1;
        }
      }
      if (bW !== aW && (b.schema || 0) >= 3 && (a.schema || 0) < 3) return 1;
      if (aW !== bW && (a.schema || 0) >= 3 && (b.schema || 0) < 3) return -1;
      if (bXp !== aXp) return bXp - aXp;
      const kDiff = (Number(b.rankings && b.rankings.totalKills) || 0) - (Number(a.rankings && a.rankings.totalKills) || 0);
      if (kDiff !== 0) return kDiff;
      return bTs - aTs;
    });
    return valid[0];
  }

  // Silently check permanent cloud vault on startup if already signed in (e.g. played on PC, then opened iPhone Home Screen app!)
  async pullLatestIfLinked() {
    if (!this.isLinked()) return false;
    try {
      const key = this.current.key;
      const cloudSnap = await this._readCloudVault(key);
      if (!cloudSnap) return false;
      const localSnap = this._buildSnapshot();
      const best = this._pickBestSnapshot([cloudSnap, localSnap]);
      if (best === cloudSnap && (Number(cloudSnap.updatedAt) || 0) > (Number(localSnap.updatedAt) || 0) + 1500) {
        this._applySnapshot(cloudSnap);
        this._writeLocalVault(key, cloudSnap);
        return true;
      }
    } catch {}
    return false;
  }

  // Link or Sign-In with Google / Discord / GitHub!
  // Automatically restores ALL old progress (Account, Profile, Outfits, Level, XP, Achievements, Rankings, Friends, Settings & ALL Worlds!)
  // seamlessly across iPhone, PC, Android, and after reinstalling!
  async linkAccount(provider, rawIdentifier, opts = {}) {
    if (!ACCOUNT_PROVIDERS[provider]) {
      return { ok: false, error: 'مزود الحساب غير مدعوم' };
    }
    const norm = normalizeIdentifier(provider, rawIdentifier);
    if (!norm || norm.length < 3) {
      return { ok: false, error: 'يرجى إدخال اسم حساب أو بريد إلكتروني صحيح' };
    }
    if (provider === 'google' && !norm.includes('@')) {
      return { ok: false, error: 'يرجى إدخال بريد Google صحيح (مثل name@gmail.com)' };
    }

    // Save currently linked account cleanly to ALL vaults before switching away!
    const wasLinked = this.isLinked();
    if (wasLinked) {
      if (this.G && this.G.started && typeof this.G.save === 'function') this.G.save(true);
      await this.syncNow(true);
    }

    const key = computeAccountKey(provider, norm);
    const ghToken = provider === 'github' ? String(opts.ghToken || '').trim() : '';

    // Check ALL persistent vaults (Permanent Cloudflare Cloud Vault + GitHub Gist + Android Native Vault + Local Vault)
    const [cloudVaultSnap, ghCloudSnap] = await Promise.all([
      this._readCloudVault(key),
      ghToken ? this._readGithubCloud(key, ghToken) : Promise.resolve(null),
    ]);
    const nativeSnap = this._readNativeVault(key);
    const localSnap = this._readLocalVault(key);
    const best = this._pickBestSnapshot([cloudVaultSnap, ghCloudSnap, nativeSnap, localSnap]);

    this.current = {
      key,
      provider,
      identifier: norm,
      displayName: String(opts.displayName || '').trim() || (best && best.profile && best.profile.name) || '',
      linkedAt: Date.now(),
      ghToken: ghToken || '',
      gistId: (ghCloudSnap && ghCloudSnap._gistId) || '',
    };
    this._saveActiveSession();
    this.markOnboardDone();

    let restored = false;
    let worldsRestored = 0;
    if (best) {
      // Returning to an OLD account -> restore its EXACT Account, Level, XP, Achievements, Rankings, Profile, Friends, Settings & ALL Worlds!
      restored = true;
      const appRes = this._applySnapshot(best);
      worldsRestored = (appRes && appRes.worldsRestored) || 0;
    } else {
      // Brand new linked account -> assign deterministic permanent Player ID tied to this email/account!
      const permId = computeAccountPlayerId(key);
      if (wasLinked) {
        if (this.G.ach) this.G.ach.reset();
        if (this.G.rankings) this.G.rankings.reset();
        this._clearLocalWorlds();
      }
      if (this.G.profile) {
        this.G.profile.id = permId;
        if (opts.displayName) this.G.profile.name = String(opts.displayName).trim();
        if (this.G.saveProfile) this.G.saveProfile(true);
      }
    }

    // Persist immediately across Local + Android Native Vault + Permanent Cloudflare Cloud Vault (+ GitHub Gist if token)
    await this.syncNow(true);

    // Refresh Online Multiplayer identity + Global Rankings + Lobby Worlds list!
    if (this.G.mp && typeof this.G.mp.refreshIdentity === 'function') {
      this.G.mp.refreshIdentity();
    }
    if (this.G.rankings && typeof this.G.rankings.syncWithServer === 'function') {
      this.G.rankings.syncWithServer(true);
    }

    const lvl = this.G.ach ? this.G.ach.getLevelInfo() : { level: 1, totalXp: 0 };
    const unlockedCount = this.G.ach ? this.G.ach.unlocked.size : 0;
    if (this.G.ui) {
      if (this.G.ui.syncProfileUI) this.G.ui.syncProfileUI();
      if (this.G.ui.renderWorlds) this.G.ui.renderWorlds();
    }
    return { ok: true, restored, worldsRestored, provider, identifier: norm, key, level: lvl.level, xp: lvl.totalXp, unlockedCount };
  }

  async signOutToGuest() {
    if (this.isLinked()) {
      // Always force-save FULL snapshot (Account + ALL Worlds) to Local + Native + Permanent Cloudflare Vault BEFORE signing out!
      if (this.G && this.G.started && typeof this.G.save === 'function') this.G.save(true);
      await this.syncNow(true);
    }
    this.current = null;
    this._saveActiveSession();
    // Isolate guest session cleanly so signing out starts fresh (old account & ALL its worlds stay 100% safely saved in Cloud Vault!)
    if (this.G.ach) this.G.ach.reset();
    if (this.G.rankings) this.G.rankings.reset();
    this._clearLocalWorlds();
    if (this.G.mp && typeof this.G.mp.refreshIdentity === 'function') {
      this.G.mp.refreshIdentity();
    }
    if (this.G.ui) {
      if (this.G.ui.syncProfileUI) this.G.ui.syncProfileUI();
      if (this.G.ui.renderWorlds) this.G.ui.renderWorlds();
    }
  }

  scheduleSync() {
    if (!this.isLinked()) return;
    if (this._syncTimer) return;
    this._syncTimer = setTimeout(() => {
      this._syncTimer = null;
      this.syncNow(false);
    }, 1500);
  }

  async syncNow(forceCloud = false, opts = {}) {
    if (!this.isLinked()) return false;
    const snap = this._buildSnapshot();
    this._writeLocalVault(this.current.key, snap);
    this._writeNativeVault(this.current.key, snap);
    await this._writeCloudVault(this.current.key, snap, forceCloud, opts);
    if (!opts.keepalive && this.current.provider === 'github' && this.current.ghToken) {
      await this._writeGithubCloud(this.current.key, this.current.ghToken, snap);
    }
    return true;
  }

  exportBackupJSON() {
    const snap = this._buildSnapshot();
    return JSON.stringify(snap, null, 2);
  }

  importBackupJSON(jsonText) {
    try {
      const snap = JSON.parse(String(jsonText || ''));
      if (!snap || !snap.achievements) return { ok: false, error: 'ملف النسخة الاحتياطية غير صالح' };
      if (snap.provider && snap.provider !== 'guest' && snap.identifier) {
        const key = computeAccountKey(snap.provider, snap.identifier);
        this.current = {
          key,
          provider: snap.provider,
          identifier: snap.identifier,
          displayName: (snap.profile && snap.profile.name) || '',
          linkedAt: Date.now(),
          ghToken: '',
          gistId: '',
        };
        this._saveActiveSession();
      }
      const appRes = this._applySnapshot(snap);
      this.syncNow(true);
      const lvl = this.G.ach ? this.G.ach.getLevelInfo() : { level: 1 };
      return { ok: true, level: lvl.level, worldsRestored: (appRes && appRes.worldsRestored) || 0 };
    } catch {
      return { ok: false, error: 'تعذّر قراءة ملف النسخة الاحتياطية' };
    }
  }
}
