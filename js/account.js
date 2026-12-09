// Account Linking & Cross-Reinstall Progress Restore (Google, Discord, GitHub)
// Strictly isolates each account's Level, XP, 1,000 Achievements, Stats & Profile so returning
// to an old linked account restores everything (even after uninstalling & reinstalling the app!).

export const ACCOUNT_PROVIDERS = {
  google:  { id: 'google',  name: 'Google',  short: 'G',  badge: '🔴', placeholder: 'example@gmail.com', hint: 'أدخل بريدك الإلكتروني في Google (Gmail)' },
  discord: { id: 'discord', name: 'Discord', short: 'D',  badge: '🟣', placeholder: 'username',          hint: 'أدخل اسم المستخدم في Discord' },
  github:  { id: 'github',  name: 'GitHub',  short: 'GH', badge: '⚫', placeholder: 'github-username',   hint: 'أدخل اسم حساب GitHub (ورمز الوصول اختيارياً للمزامنة السحابية)' },
};

const ONBOARD_KEY = 'zs_onboard_done_v1';
const ACTIVE_ACCT_KEY = 'zs_active_account_v1';
const VAULT_PREFIX = 'zs_acct_vault_';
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

export class AccountManager {
  constructor(G) {
    this.G = G;
    this.current = null; // null (guest) | { key, provider, identifier, displayName, linkedAt, ghToken?, gistId? }
    this._syncTimer = null;
    this._loadActiveSession();
    if (typeof window !== 'undefined') {
      window.__onNativeAuthResult = (provider, identifier, displayName, token, ok, errMsg) => {
        this.handleNativeAuthResult(provider, identifier, displayName, token, ok, errMsg);
      };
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

  _buildSnapshot() {
    const G = this.G;
    const ach = G.ach ? G.ach.toJSON() : { xp: 0, level: 1, stats: {}, unlocked: [] };
    const prof = G.profile || {};
    return {
      schema: 1,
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
    };
  }

  _applySnapshot(snap) {
    const G = this.G;
    if (!snap || typeof snap !== 'object') return;
    if (snap.profile && G.profile) {
      if (snap.profile.name) G.profile.name = snap.profile.name;
      if (snap.profile.avatar) G.profile.avatar = snap.profile.avatar;
      if (snap.profile.outfit) G.profile.outfit = snap.profile.outfit;
      if (snap.profile.id) G.profile.id = snap.profile.id;
      if (G.saveProfile) G.saveProfile();
    }
    if (G.ach) {
      G.ach.loadData(snap.achievements || null);
    }
    if (G.rankings && snap.rankings) {
      G.rankings.loadData(snap.rankings);
    }
    if (G.ui && G.ui.syncProfileUI) G.ui.syncProfileUI();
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
        description: 'جيفة القحل — Cloud Account Save',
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
    valid.sort((a, b) => {
      const xpDiff = (Number(b.achievements.xp) || 0) - (Number(a.achievements.xp) || 0);
      if (xpDiff !== 0) return xpDiff;
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });
    return valid[0];
  }

  // Link or Sign-In with Google / Discord / GitHub!
  // Automatically restores old progress (Level, XP, Achievements, Profile) ONLY if returning to an existing account!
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

    // Save currently linked account cleanly before switching away!
    const wasLinked = this.isLinked();
    if (wasLinked) {
      await this.syncNow();
    }

    const key = computeAccountKey(provider, norm);
    const ghToken = provider === 'github' ? String(opts.ghToken || '').trim() : '';

    // Check ALL persistent vaults for an existing saved account (GitHub Cloud + Android Native Vault + Local Vault)
    const [cloudSnap] = await Promise.all([
      ghToken ? this._readGithubCloud(key, ghToken) : Promise.resolve(null),
    ]);
    const nativeSnap = this._readNativeVault(key);
    const localSnap = this._readLocalVault(key);
    const best = this._pickBestSnapshot([cloudSnap, nativeSnap, localSnap]);

    this.current = {
      key,
      provider,
      identifier: norm,
      displayName: String(opts.displayName || '').trim() || (best && best.profile && best.profile.name) || '',
      linkedAt: Date.now(),
      ghToken: ghToken || '',
      gistId: (cloudSnap && cloudSnap._gistId) || '',
    };
    this._saveActiveSession();
    this.markOnboardDone();

    let restored = false;
    if (best) {
      // Returning to an OLD account -> restore its EXACT Level, XP, Achievements, Stats & Profile!
      restored = true;
      this._applySnapshot(best);
    } else if (wasLinked) {
      // Switching from one linked account to a BRAND NEW account -> start fresh at Level 1 (0 XP)!
      if (this.G.ach) this.G.ach.reset();
      if (this.G.profile && opts.displayName) {
        this.G.profile.name = String(opts.displayName).trim();
        if (this.G.saveProfile) this.G.saveProfile();
      }
    } else if (opts.displayName && this.G.profile) {
      // Linking current Guest session for the first time -> bind & preserve guest progress!
      this.G.profile.name = String(opts.displayName).trim();
      if (this.G.saveProfile) this.G.saveProfile();
    }

    // Persist immediately across Local + Android Native Vault (+ GitHub Cloud Gist if token present)
    await this.syncNow();

    const lvl = this.G.ach ? this.G.ach.getLevelInfo() : { level: 1, totalXp: 0 };
    const unlockedCount = this.G.ach ? this.G.ach.unlocked.size : 0;
    if (this.G.ui && this.G.ui.syncProfileUI) this.G.ui.syncProfileUI();
    return { ok: true, restored, provider, identifier: norm, key, level: lvl.level, xp: lvl.totalXp, unlockedCount };
  }

  async signOutToGuest() {
    if (this.isLinked()) {
      await this.syncNow();
    }
    this.current = null;
    this._saveActiveSession();
    // Isolate guest session cleanly so signing out resets to a fresh Level 1 guest (old account stays safely saved in its vault!)
    if (this.G.ach) this.G.ach.reset();
    if (this.G.ui && this.G.ui.syncProfileUI) this.G.ui.syncProfileUI();
  }

  scheduleSync() {
    if (!this.isLinked()) return;
    if (this._syncTimer) return;
    this._syncTimer = setTimeout(() => {
      this._syncTimer = null;
      this.syncNow();
    }, 1200);
  }

  async syncNow() {
    if (!this.isLinked()) return false;
    const snap = this._buildSnapshot();
    this._writeLocalVault(this.current.key, snap);
    this._writeNativeVault(this.current.key, snap);
    if (this.current.provider === 'github' && this.current.ghToken) {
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
      this._applySnapshot(snap);
      this.syncNow();
      const lvl = this.G.ach ? this.G.ach.getLevelInfo() : { level: 1 };
      return { ok: true, level: lvl.level };
    } catch {
      return { ok: false, error: 'تعذّر قراءة ملف النسخة الاحتياطية' };
    }
  }
}
