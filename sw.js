/* RutaViva service worker: guarda la app y los trozos de mapa ya vistos */
const V = 'rv-app-8', T = 'rv-tiles-3', MAX = 4000;
const SHELL = ['./', './index.html', './estilos.css', './app.js', './geo.js', './texto.js', './navcore.js', './red.js', './voz.js', './estado.js', './ui.js', './mapshim.js',
  './vendor/maplibre-gl.js', './vendor/maplibre-gl.css', './vendor/inter/inter-latin-wght-normal.woff2', './vendor/inter/inter-latin-ext-wght-normal.woff2',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const TILE = /tiles\.openfreemap\.org\/(planet|natural_earth|fonts|sprites)|arcgisonline\.com/;
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {}))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== T).map(k => caches.delete(k)))).then(() => self.clients.claim())));
let puts = 0;
async function trim() { const c = await caches.open(T), ks = await c.keys(); for (let i = 0; i < ks.length - MAX; i++) await c.delete(ks[i]); }
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = r.url;
  if (TILE.test(u)) {
    e.respondWith(caches.open(T).then(async c => {
      const hit = await c.match(r); if (hit) return hit;
      try { const res = await fetch(r); if (res.ok) { c.put(r, res.clone()); if (++puts % 100 === 0) trim(); } return res; }
      catch { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (u.startsWith(self.location.origin) || u.includes('tiles.openfreemap.org/styles')) {
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(r);
      const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
