// 서비스워커: 앱 파일은 네트워크 우선(새 버전 반영) + 캐시 대비, 배경 타일은 캐시 우선
const VERSION = '202612160410';
const APP_CACHE = 'app-' + VERSION;
const TILE_CACHE = 'tiles-v1';
const APP_FILES = ['./', './index.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];
const TILE_HOSTS = ['cyberjapandata.gsi.go.jp', 'tile.openstreetmap.org'];
const TILE_LIMIT = 9000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

let puts = 0;
async function trimTiles() {
  const c = await caches.open(TILE_CACHE); const ks = await c.keys();
  for (let i = 0; i < ks.length - TILE_LIMIT; i++) await c.delete(ks[i]);
}
async function tile(req) {
  const c = await caches.open(TILE_CACHE);
  const hit = await c.match(req.url);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok && r.type !== 'opaque') { c.put(req.url, r.clone()); if (++puts % 100 === 0) trimTiles(); }
  return r;
}
async function app(req) {
  const c = await caches.open(APP_CACHE);
  try {
    const r = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
    if (r.ok) c.put(req.mode === 'navigate' ? './index.html' : req, r.clone());
    return r;
  } catch (e) {
    return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? c.match('./index.html') : Response.error());
  }
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (TILE_HOSTS.includes(u.hostname)) e.respondWith(tile(e.request));
  else if (u.origin === self.location.origin) e.respondWith(app(e.request));
});
