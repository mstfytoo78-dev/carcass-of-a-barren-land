// Zombie Dayjur — Web / iPhone / PC Service Worker (Auto-Update on Reload/Reopen + Fast Asset Caching)
// NEVER modifies localStorage/IndexedDB — player worlds, account, settings & friends are always 100% preserved!
const CACHE_VERSION = 'zombie-dayjur-v1.7.9.8';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './version.json',
  './css/style.css',
  './lib/three.module.js',
  './assets/icons/apple-touch-icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('zombie-dayjur-') && k !== CACHE_VERSION)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept cross-origin APIs (Cloudflare Relay/Vault, GitHub API, WebSockets, etc.)
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  // Always fetch version.json straight from network (zero stale update checks!)
  if (path.endsWith('/version.json') || path.endsWith('version.json')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(() => caches.match(req))
    );
    return;
  }

  // Heavy binary assets (3D GLB models, Three.js, M4A audio, icons): Cache-First + silent refresh
  const isHeavy = /\.(glb|m4a|mp3|ogg|png|jpg|jpeg|webp|gif|woff2?)$/i.test(path) || path.endsWith('/lib/three.module.js');
  if (isHeavy) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp && resp.ok && resp.status === 200) {
            const clone = resp.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, clone)).catch(() => {});
          }
          return resp;
        });
      })
    );
    return;
  }

  // App code (index.html, js/*.js, css/*.css, manifest): Network-First so closing/reloading ALWAYS gets the newest update!
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((resp) => {
        if (resp && resp.ok && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, clone)).catch(() => {});
        }
        return resp;
      })
      .catch(() => caches.match(req))
  );
});
