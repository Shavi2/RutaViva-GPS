// Utilidades comunes del arnés de pruebas de RutaViva GPS (solo tests/**; no toca el código de la app).
// - servidor estático mínimo
// - Playwright con WebGL por software
// - GPS falso controlable (posición, velocidad, rumbo) + modo "denegado"
// - espía de speechSynthesis
// - red simulada con respuestas reales grabadas (tests/fixtures) y datos sintéticos de Overpass
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');
const CACHE = path.join(__dirname, '.cache');
const SHOTS = process.env.RV_SHOTS || '/tmp/claude-0/-home-user/a2cda8a8-d4a3-51b9-9f52-6b75bb24424a/scratchpad/qa-rv';
const REAL_TILES = process.env.RV_REAL_TILES === '1';
fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.css': 'text/css' };
/** utilidad para los tests: espera hasta que fn() sea verdadera */
const until = async (fn, ms = 8000, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise(r => setTimeout(r, step)); } return false; };
function startServer() {
  return new Promise(res => {
    const hits = [], override = {}; // override['/app.js'] = () => 'texto': sirve ese contenido en vez del fichero (tests de service worker)
    const srv = http.createServer((req, rsp) => {
      const u = decodeURIComponent(req.url.split('?')[0]); hits.push(u);
      if (override[u]) { rsp.writeHead(200, { 'Content-Type': MIME[path.extname(u)] || 'text/plain', 'Cache-Control': 'no-cache' }); return rsp.end(override[u]()); }
      let f = path.join(ROOT, u === '/' ? 'index.html' : u);
      if (!f.startsWith(ROOT) || f.startsWith(path.join(ROOT, 'tests')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end('no'); }
      rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, '127.0.0.1', () => res({ url: 'http://127.0.0.1:' + srv.address().port, hits, override, close: () => new Promise(r => srv.close(r)) }));
  });
}

function ensureUnpkg() {
  const files = { 'maplibre-gl.js': 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'maplibre-gl.css': 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css' };
  for (const [n, u] of Object.entries(files)) {
    const f = path.join(CACHE, n);
    if (!fs.existsSync(f) || fs.statSync(f).size < 1000) execFileSync('curl', ['-s', '-m', '60', '-o', f, u]);
  }
}

/** GET con curl (respeta el proxy del entorno); uso: solo en pruebas EN VIVO */
const curlJson = u => JSON.parse(execFileSync('curl', ['-s', '-m', '30', '-A', 'RutaViva-QA/1.0', u], { encoding: 'utf8' }));
const fixture = n => JSON.parse(fs.readFileSync(path.join(FIX, n), 'utf8'));
const routeFx = {}; for (const m of ['car', 'bike', 'foot']) routeFx[m] = fixture(`osrm-${m}.json`);
const coordsOf = (mode = 'car', i = 0) => routeFx[mode].routes[i].geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));

// ---- geo ----
const rad = x => x * Math.PI / 180;
function hav(a, b) { const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(s)); }
function bearing(a, b) { const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat)); const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng)); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
/** puntos cada `step` metros a lo largo de la polilínea, con rumbo */
function resample(coords, step) {
  const out = [{ ...coords[0], heading: bearing(coords[0], coords[1]) }]; let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i], d = hav(a, b); let t = step - acc;
    while (t <= d) { const f = t / d; out.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, heading: bearing(a, b) }); t += step; }
    acc = d - (t - step);
  }
  return out;
}

// ---- scripts inyectados ----
const INIT = `(() => {
  // GPS falso
  const G = window.__geo = { mode: 'ok', last: null, w: new Map(), id: 0, watchCalls: 0 };
  const mk = c => ({ coords: { latitude: c.lat, longitude: c.lng, accuracy: c.acc ?? 5, speed: c.speed ?? null, heading: c.heading ?? null, altitude: null, altitudeAccuracy: null }, timestamp: c.t || Date.now() });
  G.push = c => { G.last = c; G.w.forEach(f => f.ok(mk(c))); };
  G.deny = () => { G.mode = 'denied'; G.w.forEach(f => f.err({ code: 1, message: 'denied' })); };
  const geo = {
    watchPosition(ok, err) { const i = ++G.id; G.watchCalls++; G.w.set(i, { ok, err: err || (() => {}) });
      setTimeout(() => { if (G.mode === 'denied') (err || (() => {}))({ code: 1, message: 'denied' }); else if (G.last) ok(mk(G.last)); }, 20); return i; },
    clearWatch(i) { G.w.delete(i); },
    getCurrentPosition(ok, err) { setTimeout(() => G.mode === 'denied' ? (err && err({ code: 1 })) : G.last ? ok(mk(G.last)) : (err && err({ code: 2 })), 20); }
  };
  if (!window.__realGeo) Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  // espía de voz
  window.__spoken = []; window.__cancels = 0;
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const voices = [{ name: 'Monica (es-ES)', lang: 'es-ES' }, { name: 'Paulina (es-MX)', lang: 'es-MX' }, { name: 'Daniel (en-GB)', lang: 'en-GB' }];
  const ss = window.speechSynthesis;
  ss.speak = u => { window.__spoken.push({ text: u.text, rate: u.rate, lang: u.lang, voice: u.voice && u.voice.name, t: Date.now() }); setTimeout(() => u.onend && u.onend(), 30); };
  ss.cancel = () => { window.__cancels++; };
  ss.getVoices = () => voices;
  // captura del mapa (la app lo guarda en una variable de bloque)
  let _L; Object.defineProperty(window, 'L', { configurable: true, get() { return _L; }, set(v) { _L = v; const f = v.map; v.map = (...a) => (window.__map = f(...a)); } });
  // descargas y portapapeles/compartir
  window.__downloads = []; window.__shares = []; window.__clip = [];
  const oc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__downloads.push({ name: this.download, href: this.href }); return; } return oc.call(this); };
  try { Object.defineProperty(navigator, 'share', { value: d => { window.__shares.push(d); return Promise.resolve(); }, configurable: true }); } catch {}
  try { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }); } catch {}
  try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__clip.push(t); return Promise.resolve(); } }, configurable: true }); } catch {}
})();`;

const STUB_STYLE = col => ({ version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': col } }] });

/**
 * Abre la app con red simulada.
 * opt: viewport, scheme('light'|'dark'), hash, real (no GPS falso, usa el de Playwright), geo {lat,lng,speed,heading},
 *      realGeo (sin GPS falso: usa la geolocalización real de Chromium, p.ej. permiso denegado),
 *      net: { routeFail, searchFail (Nominatim), suggestFail/suggestBody (Photon), overpassFail, offline, limit, noSigns, routeDelay }, sw (permitir service worker), realTiles
 */
async function openApp(browser, base, opt = {}) {
  ensureUnpkg();
  const ctxOpt = { viewport: opt.viewport || { width: 412, height: 860 }, deviceScaleFactor: 1, colorScheme: opt.scheme || 'light', serviceWorkers: opt.sw ? 'allow' : 'block', locale: 'es-ES', timezoneId: 'Europe/Madrid', hasTouch: !!opt.touch, isMobile: !!opt.mobile };
  if (opt.playwrightGeo) { ctxOpt.geolocation = opt.playwrightGeo; ctxOpt.permissions = ['geolocation']; }
  const ctx = await browser.newContext(ctxOpt);
  const net = Object.assign({ limit: 50 }, opt.net || {});
  const log = { errors: [], warnings: [], failed: [], pageErrors: [], osrm: [], nominatim: [], photon: [], overpass: [], other: [] };
  const counts = { routeCalls: 0 };
  const realTiles = opt.realTiles ?? REAL_TILES;
  if (!opt.playwrightGeo && !opt.realGeo) await ctx.addInitScript(INIT); else await ctx.addInitScript('window.__realGeo=1;' + INIT);
  // simulación acelerada: el intervalo de 1 s del botón Simular pasa a 50 ms (x20)
  if (opt.fastSim) await ctx.addInitScript('{const si=window.setInterval.bind(window);window.setInterval=(f,ms,...a)=>si(f,ms===1000?50:ms,...a);}');
  if (opt.init) await ctx.addInitScript(opt.init);

  if (!opt.noMock) {
    await ctx.route(/unpkg\.com\/maplibre-gl@4\.7\.1\/dist\/maplibre-gl\.(js|css)/, r => {
      const js = /\.js/.test(r.request().url());
      r.fulfill({ status: 200, contentType: js ? 'text/javascript' : 'text/css', body: fs.readFileSync(path.join(CACHE, js ? 'maplibre-gl.js' : 'maplibre-gl.css')) });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    if (!realTiles) {
      await ctx.route(/tiles\.openfreemap\.org\/styles\//, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_STYLE(/dark/.test(r.request().url()) ? '#1b2026' : '#e6ebf0')) }));
      await ctx.route(/arcgisonline\.com/, r => r.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(path.join(ROOT, 'icon-192.png')) }));
      await ctx.route(/tiles\.openfreemap\.org\/(planet|natural_earth|fonts|sprites)/, r => r.fulfill({ status: 204, body: '' }));
    }
    await ctx.route(/routing\.openstreetmap\.de/, async r => {
      const u = r.request().url(); counts.routeCalls++; log.osrm.push({ url: u, t: Date.now() });
      const dm = (u.match(/routed-(car|bike|foot)/) || [])[1];
      const dl = (net.delayBy && net.delayBy[dm]) || net.routeDelay; if (dl) await new Promise(x => setTimeout(x, dl));
      if (net.routeFail === 'abort') return r.abort('failed');
      if (net.routeFail === 'noroute') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'NoRoute', routes: [] }) });
      if (net.routeFail === '500') return r.fulfill({ status: 500, body: 'oops' });
      if (net.routeFail === 'html') return r.fulfill({ status: 200, contentType: 'text/html', body: '<html>bad gateway</html>' });
      const m = (u.match(/routed-(car|bike|foot)/) || [])[1] || 'car';
      let body = routeFx[m];
      if (net.routeBody) body = net.routeBody(m, body, u);
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    // Photon (sugerencias al escribir, P1-01). net.suggestBody: cuerpo GeoJSON propio; net.suggestFail: true|'abort' (red caída), '500' (HTTP 500), 'error' ({error}), 'html'.
    // net.offline también corta Photon (y el resto de servidores simulados).
    await ctx.route(/photon\.komoot\.io/, async r => {
      const u = r.request().url(); log.photon.push({ url: u, t: Date.now() });
      if (net.offline || net.suggestFail === true || net.suggestFail === 'abort') return r.abort('failed');
      if (net.suggestFail === '500') return r.fulfill({ status: 500, body: 'oops' });
      if (net.suggestFail === 'error') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'boom' }) });
      if (net.suggestFail === 'html') return r.fulfill({ status: 200, contentType: 'text/html', body: '<html>bad gateway</html>' });
      // el servidor real responde 400 si llega lang=es (decisión 3): el mock lo reproduce para que la app no pueda enviarlo
      if (/[?&]lang=/.test(u)) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Supported are: default, de, en, fr' }) });
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: net.suggestBody ? JSON.stringify(net.suggestBody) : fs.readFileSync(path.join(FIX, 'photon-search.json')) });
    });
    await ctx.route(/nominatim\.openstreetmap\.org/, async r => {
      const u = r.request().url(); log.nominatim.push({ url: u, t: Date.now() });
      if (net.searchFail || net.offline) return r.abort('failed');
      if (/\/reverse/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(FIX, 'nominatim-reverse.json')) });
      if (net.searchBody) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(net.searchBody) });
      r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(path.join(FIX, 'nominatim-search.json')) });
    });
    await ctx.route(/overpass-api\.de/, async r => {
      const body = decodeURIComponent((r.request().postData() || '').replace(/^data=/, '')); log.overpass.push({ q: body, t: Date.now() });
      if (net.overpassFail) return r.abort('failed');
      const J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (/maxspeed/.test(body) && /around:18/.test(body)) return J({ elements: net.limit ? [{ type: 'way', id: 1, tags: { highway: 'primary', maxspeed: String(net.limit) } }] : [] });
      if (/traffic_signals\|stop/.test(body)) {
        if (net.noSigns) return J({ elements: [] });
        const c = coordsOf('car'), at = f => c[Math.floor(c.length * f)];
        const mk = (id, f, tags) => ({ type: 'node', id, lat: at(f).lat, lon: at(f).lng, tags });
        return J({ elements: [mk(11, 0.15, { highway: 'traffic_signals' }), mk(12, 0.30, { highway: 'speed_camera', maxspeed: '50' }), mk(13, 0.45, { highway: 'stop' }), mk(14, 0.60, { highway: 'crossing' }), mk(15, 0.75, { railway: 'level_crossing' })] });
      }
      const m = body.match(/around:5000,([-\d.]+),([-\d.]+)/);
      if (m) { const la = +m[1], ln = +m[2]; return J({ elements: [0, 1, 2].map(i => ({ type: 'node', id: 100 + i, lat: la + 0.003 * (i + 1), lon: ln + 0.002 * (i + 1), tags: { name: 'Gasolinera Prueba ' + (i + 1), 'addr:street': 'Calle Falsa', 'addr:housenumber': String(i + 1) } })) }); }
      J({ elements: [] });
    });
  }
  const page = await ctx.newPage();
  page.on('console', m => { const t = m.text(); if (m.type() === 'error') log.errors.push(t); else if (m.type() === 'warning') log.warnings.push(t); else log.other.push(t); });
  page.on('pageerror', e => log.pageErrors.push(e.message));
  page.on('requestfailed', r => log.failed.push(r.url().slice(0, 140) + ' ' + (r.failure() || {}).errorText));
  const hash = opt.hash || '';
  await page.goto(base + '/index.html' + hash, { waitUntil: 'domcontentloaded' });
  if (!opt.noWait) await page.waitForFunction(() => window.__map && window.__map.ready && window.__map.m.isStyleLoaded(), null, { timeout: 30000 });
  const app = {
    ctx, page, log, counts, net,
    spoken: () => page.evaluate(() => window.__spoken.map(s => s.text)),
    spokenFull: () => page.evaluate(() => window.__spoken),
    clearSpoken: () => page.evaluate(() => { window.__spoken.length = 0; }),
    geo: c => page.evaluate(c => window.__geo.push(c), c),
    text: s => page.locator(s).first().innerText(),
    visible: s => page.locator(s).first().isVisible().catch(() => false),
    ls: k => page.evaluate(k => JSON.parse(localStorage.getItem('rv_' + k)), k),
    lsSet: (k, v) => page.evaluate(([k, v]) => localStorage.setItem('rv_' + k, JSON.stringify(v)), [k, v]),
    shot: async name => { const f = path.join(SHOTS, name + '.png'); await page.screenshot({ path: f }); return f; },
    /** errores "reales" (sin fallos de teselas ajenos al app) */
    realErrors: () => [...log.pageErrors.map(e => 'PAGEERROR ' + e), ...log.errors.filter(e => !/Failed to load resource|net::ERR|404|204|RVMAPERR/.test(e))],
    close: () => ctx.close()
  };
  /** primera posición + espera a que el marcador exista */
  app.fix = async (c = { lat: 40.4168, lng: -3.7038, speed: 0, heading: 0 }) => { await app.geo(c); await page.waitForTimeout(250); };
  /** conduce por una lista de puntos con velocidad m/s; intervalo real `ms` */
  app.drive = async (pts, { speed = 14, ms = 40, until } = {}) => {
    for (const p of pts) { await app.geo({ lat: p.lat, lng: p.lng, heading: p.heading, speed, acc: 5 }); await page.waitForTimeout(ms); if (until && await until()) return true; }
    return false;
  };
  return app;
}

async function launch() {
  return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
}

/** abre buscador → escribe → resultados → clic */
async function searchAndPick(app, text = 'Atocha') {
  await app.page.fill('#q', text);
  const row = app.page.locator('#results .row[data-i]', { hasText: text }).first();
  await row.waitFor({ timeout: 8000 }); await row.click();
  await app.page.waitForSelector('#pGo');
}

/**
 * Interruptor de la Fase 1. `RV_P1=1` activa TODOS los cambios de e2e de la Fase 1; `RV_P1=P1-01,P1-05` solo esos ítems.
 * Sin la variable (línea base de la Fase 0) `p1()` es false y los tests nuevos no se registran (ni como saltados).
 * Uso: `if (lib.p1('P1-01')) test(...)` o `(lib.p1('P1-01') ? nuevo : viejo)(...)`.
 */
const P1_ENV = (process.env.RV_P1 || '').trim();
const p1 = id => P1_ENV === '1' || P1_ENV.split(',').map(x => x.trim()).includes(id);
const p1any = ids => ids.some(p1);

/** test de un bug conocido: falla mientras el bug exista. Con RV_KNOWN=1 se marca como "todo" y no rompe el resultado global */
const bug = (name, opts, fn) => { const { test } = require('node:test'); if (typeof opts === 'function') { fn = opts; opts = {}; } return test('[BUG] ' + name, process.env.RV_KNOWN === '1' ? { ...opts, todo: 'bug conocido' } : opts, fn); };

module.exports = { p1, p1any, curlJson, bug, until, startServer, launch, openApp, searchAndPick, coordsOf, resample, hav, bearing, routeFx, fixture, SHOTS, ROOT, REAL_TILES };
