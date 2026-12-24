/* RutaViva service worker (solo web; la APK no lo registra).
   - La app (HTML, JS y CSS propios): red primero con 3 s de límite y la caché como respaldo, así una versión nueva se usa en la primera recarga.
   - Teselas de OpenFreeMap: caché primero. Las teselas de satélite (Esri) no pasan por aquí: sus condiciones no permiten guardarlas.
   Subir V en cada versión publicada. */
const V = 'rv-app-14', T = 'rv-tiles-3', MAX = 4000;
const SHELL = ['./', './index.html', './estilos.css', './app.js', './mapa.js', './controlador.js', './geo.js', './texto.js', './navcore.js', './red.js', './voz.js', './estado.js', './ui.js', './extras.js', './mapshim.js',
  './mate.js', './luz.js', './estilo.js', './iconos.js', './escena.js', './ciudad.js', './ciudad-malla.js', './ciudad-obrero.js', './vehiculo.js', './vehiculo-malla.js', './vehiculo-op.js',
  './vendor/maplibre-gl.js', './vendor/maplibre-gl.css', './vendor/inter/inter-latin-wght-normal.woff2', './vendor/inter/inter-latin-ext-wght-normal.woff2',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-192.png', './icon-maskable-512.png'];
const TILE = /tiles\.openfreemap\.org\/(planet|natural_earth|fonts|sprites)/;
let off = false; // la APK pide apagarlo antes de darlo de baja
/* todo o nada: si falta un archivo, la instalación falla y sigue la versión anterior completa (nunca una mezcla de módulos) */
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^rv-/.test(k) && k !== V && k !== T).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => {
  if (e.data !== 'rv-off') return;
  off = true; e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^rv-/.test(k)).map(k => caches.delete(k)))));
});
let puts = 0;
async function trim() { const c = await caches.open(T), ks = await c.keys(); for (let i = 0; i < ks.length - MAX; i++) await c.delete(ks[i]); }
const safe = p => p.catch(() => {}); // cuota llena u otro fallo de la caché: no rompe la respuesta
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || off) return;
  const u = r.url, keep = p => { try { e.waitUntil(safe(p)); } catch { safe(p); } };
  if (TILE.test(u)) {
    e.respondWith(caches.open(T).then(async c => {
      const hit = await c.match(r); if (hit) return hit;
      try {
        const res = await fetch(r);
        if (res.ok) { keep(c.put(r, res.clone())); if (++puts % 100 === 0) keep(trim()); }
        return res;
      } catch { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (u.startsWith(self.location.origin)) {
    /* red primero (3 s) y caché de respaldo */
    e.respondWith(caches.open(V).then(async c => {
      const net = fetch(r).then(res => { if (res.ok) keep(c.put(r, res.clone())); return res; });
      const slow = new Promise(ok => setTimeout(ok, 3000, null));
      try { const res = await Promise.race([net, slow]); if (res) return res; } catch {}
      const hit = await c.match(r, { ignoreSearch: r.mode === 'navigate' });
      return hit || net;
    }));
    return;
  }
  if (u.includes('tiles.openfreemap.org/styles')) {
    /* estilos del mapa: lo guardado al momento y se actualiza por detrás */
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(r);
      const net = fetch(r).then(res => { if (res.ok) keep(c.put(r, res.clone())); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
