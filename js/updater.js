// In-Game GitHub Releases Auto-Updater for Zombie Dayjur
// Checks https://api.github.com/repos/mstfytoo78-dev/carcass-of-a-barren-land/releases/latest
// Shows corner update badge ONLY when a newer version is published, downloads & installs APK in-app.

export const APP_VERSION = '1.7.9.8';
export const GITHUB_OWNER = 'mstfytoo78-dev';
export const GITHUB_REPO = 'carcass-of-a-barren-land';
export const RELEASES_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

export function normalizeVersion(v) {
  return String(v || '').trim().replace(/^[vV]+/, '').split('-')[0].trim();
}

// Returns >0 if a > b, 0 if equal, <0 if a < b
export function compareVersions(a, b) {
  const pa = normalizeVersion(a).split('.').map(n => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return da > db ? 1 : -1;
  }
  return 0;
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export class Updater {
  constructor(G) {
    this.G = G;
    this.currentVersion = this._detectInstalledVersion();
    this.available = null; // { version, tag, title, notes, publishedAt, apkUrl, apkSize, htmlUrl }
    this.checking = false;
    this.downloading = false;
    this._silentCheck = true;

    // Native AndroidBridge callbacks
    window.__onUpdateCheckResult = (status, payload) => this._handleCheckResponse(status, payload);
    window.__onUpdateProgress = (pct, downloaded, total, state, msg) => this._handleDownloadProgress(pct, downloaded, total, state, msg);
  }

  requestNotificationPermission() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.requestNotificationPermission === 'function') {
        window.AndroidBridge.requestNotificationPermission();
        return;
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission?.();
      }
    } catch {}
  }

  _notifyUpdate(u, force = false) {
    if (!u || !this.G.settings || this.G.settings.updateNotify === false) return;
    try {
      const prev = localStorage.getItem('zs_notified_ver');
      if (!force && prev === u.version) return;
      localStorage.setItem('zs_notified_ver', u.version);
    } catch {}
    const title = `🆕 تحديث جديد: Zombie Dayjur v${u.version}`;
    const body = (u.notes || 'يتوفر إصدار جديد جاهز للتنزيل داخل اللعبة!').replace(/[#*_`]/g, '').slice(0, 140);
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.showUpdateNotification === 'function') {
        window.AndroidBridge.showUpdateNotification(u.version, title, body);
        return;
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(title, { body });
      }
    } catch {}
  }

  _detectInstalledVersion() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersion === 'function') {
        const v = normalizeVersion(window.AndroidBridge.getAppVersion());
        if (v) return v;
      }
    } catch {}
    return APP_VERSION;
  }

  check(silent = true) {
    if (this.checking) return;
    this.checking = true;
    this._silentCheck = silent;
    if (!silent && this.G.ui) this.G.ui.toast('🔍 جاري التحقق من وجود تحديثات...');

    if (window.AndroidBridge && typeof window.AndroidBridge.checkGithubUpdate === 'function') {
      try {
        window.AndroidBridge.checkGithubUpdate(RELEASES_API);
        return;
      } catch {}
    }

    // Browser / fallback fetch
    if (typeof fetch === 'function') {
      fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
        .then(async (res) => {
          const txt = await res.text();
          this._handleCheckResponse(res.status, txt);
        })
        .catch(() => this._handleCheckResponse(-1, 'network_error'));
    } else {
      this._handleCheckResponse(-1, 'no_fetch');
    }
  }

  _handleCheckResponse(status, payload) {
    this.checking = false;
    const silent = this._silentCheck;
    const modalOpen = !!(typeof document !== 'undefined' && document.getElementById && document.getElementById('update-modal') && !document.getElementById('update-modal').classList.contains('hidden'));

    if (status === 404) {
      // Repository has no published GitHub Release yet
      this.available = null;
      this.G.ui?.setUpdateAvailable(null);
      if (!silent) this.G.ui?.toast(`✅ أنت على أحدث إصدار (v${this.currentVersion})`);
      return;
    }

    if (status < 200 || status >= 300 || !payload) {
      if (!silent) this.G.ui?.toast('⚠️ تعذّر الاتصال بـ GitHub للتحقق من التحديثات');
      return;
    }

    let data;
    try { data = JSON.parse(payload); } catch {
      if (!silent) this.G.ui?.toast('⚠️ تعذّر قراءة بيانات التحديث');
      return;
    }

    const tag = data.tag_name || data.name || '';
    const remoteVer = normalizeVersion(tag);
    if (!remoteVer || compareVersions(remoteVer, this.currentVersion) <= 0) {
      this.available = null;
      this.G.ui?.setUpdateAvailable(null);
      if (!silent) this.G.ui?.toast(`✅ أنت على أحدث إصدار (v${this.currentVersion})`);
      return;
    }

    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apkAsset = assets.find(a => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')) || null;

    this.available = {
      version: remoteVer,
      tag: tag || `v${remoteVer}`,
      title: (data.name || `تحديث جديد v${remoteVer}`).trim(),
      notes: (data.body || 'تحسينات وإضافات جديدة في لعبة Zombie Dayjur.').trim(),
      publishedAt: data.published_at || '',
      apkUrl: apkAsset ? apkAsset.browser_download_url : null,
      apkApiUrl: apkAsset ? (apkAsset.url || '') : '',
      apkSize: apkAsset ? (apkAsset.size || 0) : 0,
      apkName: apkAsset ? apkAsset.name : '',
      htmlUrl: data.html_url || RELEASES_PAGE,
    };

    this.G.ui?.setUpdateAvailable(this.available);
    this._notifyUpdate(this.available, !silent);
    if (!silent || modalOpen) this.G.ui?.openUpdateModal();
  }

  startDownload() {
    if (!this.available || this.downloading) return;
    const u = this.available;

    // Native Android multi-route in-app download + installer (API CDN bypass + direct fallback + retries!)
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if ((u.apkUrl || u.apkApiUrl) && br && (typeof br.downloadAndInstallUpdateWithApi === 'function' || typeof br.downloadAndInstallUpdate === 'function')) {
      this.downloading = true;
      this.G.ui?.setUpdateProgress(0, 0, u.apkSize, 'downloading', 'جاري الاتصال عبر المسار السريع...');
      try {
        if (typeof br.downloadAndInstallUpdateWithApi === 'function') {
          br.downloadAndInstallUpdateWithApi(u.apkUrl || '', u.version, u.apkApiUrl || '');
        } else {
          br.downloadAndInstallUpdate(u.apkUrl, u.version);
        }
      } catch {
        this.downloading = false;
        this.G.ui?.setUpdateProgress(0, 0, 0, 'error', 'تعذّر بدء التنزيل');
      }
      return;
    }

    this.openBrowserDownload();
  }

  openBrowserDownload() {
    const u = this.available;
    const targetUrl = (u && (u.apkUrl || u.htmlUrl)) || RELEASES_PAGE;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.openExternalUrl === 'function') {
      br.openExternalUrl(targetUrl);
    } else if (typeof window !== 'undefined' && window.open) {
      window.open(targetUrl, '_blank');
    }
    this.G.ui?.toast('🌐 جاري فتح رابط التنزيل المباشر في المتصفح...');
  }

  cancelDownload() {
    if (!this.downloading) return;
    if (window.AndroidBridge && typeof window.AndroidBridge.cancelUpdateDownload === 'function') {
      try { window.AndroidBridge.cancelUpdateDownload(); } catch {}
    }
    this.downloading = false;
  }

  _handleDownloadProgress(pct, downloaded, total, state, msg) {
    if (state === 'error' || state === 'cancelled') {
      this.downloading = false;
    } else if (state === 'installing') {
      this.downloading = false;
    }
    this.G.ui?.setUpdateProgress(pct, downloaded, total, state, msg);
  }
}
