// Zombie Dayjur — Web / iPhone (iOS Safari PWA) / PC Loader, Auto-Updater & Add-to-Home-Screen Helper
// Runs ONLY in standard web browsers (automatically skips inside the native Android APK WebView!).
import { APP_VERSION } from './updater.js';

const WEB_VER_KEY = 'zs_web_loaded_ver_v1';

function isNativeAndroidApk() {
  if (typeof window === 'undefined') return true;
  if (window.AndroidBridge) return true;
  const h = (window.location && window.location.hostname) || '';
  const p = (window.location && window.location.port) || '';
  return (h === '127.0.0.1' || h === 'localhost') && (p === '45157' || p === '45158');
}

function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalonePWA() {
  if (typeof window === 'undefined') return false;
  return !!(
    (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches))
    || window.navigator.standalone === true
  );
}

export function initWebPWA() {
  const loader = typeof document !== 'undefined' ? document.getElementById('web-loader') : null;
  const installBtn = typeof document !== 'undefined' ? document.getElementById('btn-web-install') : null;
  const iosModal = typeof document !== 'undefined' ? document.getElementById('ios-install-modal') : null;
  const iosClose = typeof document !== 'undefined' ? document.getElementById('btn-ios-install-close') : null;

  if (isNativeAndroidApk()) {
    if (loader) loader.classList.add('hidden');
    if (installBtn) installBtn.classList.add('hidden');
    return;
  }

  const barFill = document.getElementById('web-loader-fill');
  const pctTxt = document.getElementById('web-loader-pct');
  const statusTxt = document.getElementById('web-loader-status');
  const verTxt = document.getElementById('web-loader-ver');

  const setProgress = (pct, msg) => {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    if (barFill) barFill.style.width = `${p}%`;
    if (pctTxt) pctTxt.textContent = `${p}%`;
    if (msg && statusTxt) statusTxt.textContent = msg;
  };

  if (verTxt) verTxt.textContent = `الإصدار v${APP_VERSION} • نسخة الويب والآيفون والكمبيوتر`;

  let prevWebVer = '';
  try { prevWebVer = localStorage.getItem(WEB_VER_KEY) || ''; } catch {}
  const isUpdatingNow = !!(prevWebVer && prevWebVer !== APP_VERSION);

  if (loader) {
    loader.classList.remove('hidden');
    setProgress(12, isUpdatingNow
      ? `🔄 جاري تحديث اللعبة إلى الإصدار v${APP_VERSION} داخل المتصفح...`
      : '⏳ جاري تحضير المحرك والرسومات ثلاثية الأبعاد...');
  }

  // 1. Register Service Worker for instant updates on reload/reopen + fast cached startup
  let swReadyPromise = Promise.resolve();
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });

    swReadyPromise = navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        // Trigger immediate update check against GitHub Pages on every open/reopen!
        reg.update().catch(() => {});
        const activateWaiting = (w) => {
          if (!w) return;
          if (statusTxt) statusTxt.textContent = '⬇️ تم العثور على تحديث جديد! جاري التطبيق داخل المتصفح...';
          w.postMessage({ type: 'SKIP_WAITING' });
        };
        if (reg.waiting) activateWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              activateWaiting(nw);
            }
          });
        });
      })
      .catch(() => {});
  }

  // 2. Live version.json freshness check (catches newly deployed updates immediately on iPhone Safari!)
  const checkLiveVersion = async () => {
    try {
      const resp = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return false;
      const j = await resp.json();
      if (j && j.version && j.version !== APP_VERSION) {
        // Server already has a newer version than the cached HTML/JS -> clear SW caches & hard reload cleanly!
        setProgress(55, `🔄 جاري تنزيل التحديث الجديد v${j.version} داخل المتصفح...`);
        if (typeof caches !== 'undefined') {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        try {
          if (!sessionStorage.getItem('zs_reloaded_' + j.version)) {
            sessionStorage.setItem('zs_reloaded_' + j.version, '1');
            window.location.reload();
            return true;
          }
        } catch {}
      }
    } catch {}
    return false;
  };

  // 3. Pre-warm real audio pack & show crisp in-browser download/loading bar (0% -> 100%)
  (async () => {
    const reloading = await checkLiveVersion();
    if (reloading) return;
    await swReadyPromise;

    const preloadUrls = [
      { url: './assets/sfx/zombie_voice.m4a', label: '🔊 تحميل أصوات الزومبي الحقيقية...' },
      { url: './assets/sfx/flesh_bone_tear.m4a', label: '🩸 تحميل أصوات الفيزياء والقتال...' },
      { url: './assets/sfx/flesh_tear.m4a', label: '🩸 تحميل المؤثرات الصوتية المحيطية 3D...' },
      { url: './assets/sfx/flesh_blood.m4a', label: '✨ تجهيز عالم Zombie Dayjur...' },
    ];
    let done = 0;
    setProgress(28, preloadUrls[0].label);
    await Promise.all(preloadUrls.map((item) =>
      fetch(item.url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
        .finally(() => {
          done++;
          const pct = 28 + Math.round((done / preloadUrls.length) * 64);
          setProgress(pct, preloadUrls[Math.min(done, preloadUrls.length - 1)].label);
        })
    ));

    try { localStorage.setItem(WEB_VER_KEY, APP_VERSION); } catch {}
    setProgress(100, isUpdatingNow ? `✅ تم التحديث بنجاح إلى v${APP_VERSION}!` : '✅ جاهز للعب!');
    setTimeout(() => {
      if (loader) {
        loader.classList.add('fade-out');
        setTimeout(() => loader.classList.add('hidden'), 380);
      }
    }, isUpdatingNow ? 520 : 220);
  })();

  // 4. Add to Home Screen / Install Button (iPhone Safari + PC Chrome/Edge)
  let deferredPrompt = null;
  const standalone = isStandalonePWA();
  const ios = isIOS();

  if (installBtn && !standalone) {
    if (ios) {
      installBtn.classList.remove('hidden');
      const lbl = installBtn.querySelector('span');
      if (lbl) lbl.textContent = '📲 إضافة للشاشة الرئيسية';
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      installBtn.classList.remove('hidden');
      const lbl = installBtn.querySelector('span');
      if (lbl) lbl.textContent = '📲 تثبيت اللعبة';
    });
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      installBtn.classList.add('hidden');
    });

    installBtn.onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        try { await deferredPrompt.userChoice; } catch {}
        deferredPrompt = null;
        return;
      }
      if (iosModal) iosModal.classList.remove('hidden');
    };
  }
  if (iosClose && iosModal) {
    iosClose.onclick = () => iosModal.classList.add('hidden');
  }
}
