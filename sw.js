// Service worker: makes the app open with no internet, and serves downloaded map tiles from the phone.
const VERSION = 'v1.18.0';
const APP_CACHE = 'ls-app-' + VERSION;
const TILE_CACHE = 'ls-tiles-v1';
const APP_FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/geo.js', 'js/gps.js', 'js/store.js', 'js/offline.js', 'js/terrain.js', 'js/block3d.js', 'js/join.js', 'js/report.js', 'js/export.js', 'js/adjust.js',
  'js/symbols.js', 'js/features.js', 'js/objects-ui.js', 'js/fence.js', 'js/quote.js', 'js/statement.js', 'js/beside.js', 'js/fence-ui.js', 'js/pdf.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
const TILE_HOSTS = ['server.arcgisonline.com', 's3.amazonaws.com', 'elevation-tiles-prod.s3.amazonaws.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP_CACHE).then(c => c.addAll(APP_FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ls-app-') && k !== APP_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Map & elevation tiles: phone cache first, then network (and keep a copy of what was viewed).
  if (TILE_HOSTS.includes(url.hostname)) {
    e.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const hit = await cache.match(req.url, { ignoreVary: true });
      if (hit) return hit;
      try {
        const res = await fetch(req.url, { mode: 'cors' });
        if (res.ok) cache.put(req.url, res.clone());
        return res;
      } catch {
        return new Response('', { status: 504, statusText: 'Offline: tile not downloaded' });
      }
    })());
    return;
  }

  // App files: serve from cache instantly, refresh in the background when online.
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const key = req.mode === 'navigate' ? 'index.html' : req;
      const hit = await cache.match(key, { ignoreSearch: true });
      const net = fetch(req, { cache: 'no-cache' }).then(res => { if (res.ok && req.mode !== 'navigate') cache.put(req, res.clone()); if (res.ok && req.mode === 'navigate') cache.put('index.html', res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('Offline', { status: 503 });
    })());
  }
});
