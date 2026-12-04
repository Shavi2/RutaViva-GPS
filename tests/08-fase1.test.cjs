// Tests e2e de la Fase 1 (MEJORAS.md §4) y de accesibilidad/táctil/manifiesto (P2-15/16/18/19).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const lib = require('./lib.cjs');
const { until, coordsOf, resample, hav } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car'), start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };
const open = (o = {}) => lib.openApp(browser, srv.url, o);
const startNav = async (opt = {}) => { const app = await open(opt); await app.fix(start); await lib.searchAndPick(app); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)'); return app; };
const OFF = { lat: start.lat + 0.003, lng: start.lng }; // ~330 m al norte de la ruta

// ---------------- P1-01: fila "Buscar «texto»" ----------------
test('P1-01 búsqueda: la primera fila "Buscar «texto»" lanza UNA petición a Nominatim', async () => {
  const app = await open(); await app.fix(); await app.page.fill('#q', 'Atocha'); await app.page.locator('#results .row').first().waitFor({ timeout: 5000 });
  assert.match(await app.page.locator('#results .row').first().innerText(), /Buscar/); const n0 = app.log.nominatim.length;
  await app.page.locator('#results .row', { hasText: 'Buscar' }).first().click();
  assert.ok(await until(() => app.log.nominatim.length > n0, 3000), 'no se pidió Nominatim'); await app.page.waitForTimeout(600); assert.equal(app.log.nominatim.length, n0 + 1);
  assert.equal(app.log.nominatim.filter(x => /lang=/.test(x.url) && !/accept-language/.test(x.url)).length, 0); await app.close();
});

// ---------------- P1-05: GPS ----------------
{
  test('P1-05 fijos con precisión 500 m saltando 400 m: no hay velocidad absurda ni aviso de exceso', { timeout: 40000 }, async () => {
    const app = await startNav(); await app.drive(resample(route, 20).slice(0, 5), { speed: 14, ms: 120 }); await app.clearSpoken();
    for (let i = 0; i < 5; i++) { await app.geo({ lat: start.lat + 0.0036 * (i % 2), lng: start.lng, acc: 500, speed: null, heading: null }); await app.page.waitForTimeout(1000); }
    const k = +await app.text('#kmhV'); assert.ok(k < 120, 'velocidad mostrada ' + k + ' km/h');
    assert.ok(!(await app.spoken()).some(s => /^Atención, vas a/.test(s)), 'aviso de exceso por un fijo impreciso'); assert.ok(!await app.page.$eval('#kmh', e => e.classList.contains('over'))); assert.deepEqual(app.realErrors(), []); await app.close();
  });
  test('P1-05 tras parar la simulación, el primer fijo real no calcula una velocidad absurda', { timeout: 40000 }, async () => {
    const app = await open({ fastSim: true }); await app.fix(start); await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#simB'); await app.page.click('#simB');
    await app.page.waitForSelector('#navTop:not(.hide)'); await app.page.waitForTimeout(2500); await app.page.click('#nEnd'); await app.page.waitForSelector('#navTop.hide', { state: 'attached' }); await app.clearSpoken();
    await app.geo({ lat: start.lat, lng: start.lng, acc: 5, speed: null, heading: null }); await app.page.waitForTimeout(600);
    const k = +await app.text('#kmhV'); assert.ok(k < 150, 'velocidad mostrada ' + k + ' km/h'); assert.ok(!(await app.spoken()).some(s => /^Atención, vas a/.test(s))); await app.close();
  });
}

// ---------------- P1-07: recálculo robusto ----------------
{
  test('P1-07 sin red y fuera de ruta durante 60 s: <= 4 peticiones de OSRM y una sola voz "Recalculando"', { timeout: 100000 }, async () => {
    const app = await startNav(); await app.page.waitForTimeout(500); await app.clearSpoken(); app.net.routeFail = 'abort'; const n0 = app.log.osrm.length, t0 = Date.now();
    while (Date.now() - t0 < 62000) { await app.geo({ lat: OFF.lat, lng: OFF.lng, speed: 5, heading: 0, acc: 5 }); await app.page.waitForTimeout(1000); }
    const n = app.log.osrm.length - n0; assert.ok(n >= 1 && n <= 4, 'peticiones de OSRM en 60 s: ' + n);
    const rec = (await app.spoken()).filter(s => /Recalculando/.test(s)).length; assert.equal(rec, 1, 'voces "Recalculando": ' + rec); assert.deepEqual(app.realErrors(), []); await app.close();
  });
  test('P1-07 una respuesta de recálculo que llega después de terminar la navegación se descarta', { timeout: 40000 }, async () => {
    const app = await startNav(); await app.page.waitForTimeout(8500); app.net.routeDelay = 2500; const n0 = app.log.osrm.length;
    for (let i = 0; i < 5 && app.log.osrm.length === n0; i++) { await app.geo({ lat: OFF.lat, lng: OFF.lng, speed: 10, heading: 0, acc: 5 }); await app.page.waitForTimeout(300); }
    assert.ok(app.log.osrm.length > n0, 'no se disparó el recálculo'); await app.page.click('#nEnd'); await app.page.waitForTimeout(3500);
    assert.ok(!await app.visible('#navTop'), 'la respuesta tardía resucitó la navegación'); assert.ok(await app.visible('#top')); assert.doesNotMatch(await app.page.$eval('#toast', e => e.textContent), /No se pudo recalcular/); assert.deepEqual(app.realErrors(), []); await app.close();
  });
}

// ---------------- P1-08: señales ----------------
test('P1-08 tras un recálculo las señales siguen sobre la ruta nueva, en una sola fuente y sin marcadores DOM', { timeout: 60000 }, async () => {
  const app = await startNav(); await until(() => app.log.overpass.some(o => /traffic_signals\|stop/.test(o.q)), 5000); const o0 = app.log.overpass.filter(o => /traffic_signals\|stop/.test(o.q)).length, n0 = app.log.osrm.length;
  await app.page.waitForTimeout(8500);
  for (let i = 0; i < 6 && app.log.osrm.length === n0; i++) { await app.geo({ lat: OFF.lat, lng: OFF.lng, speed: 10, heading: 0, acc: 5 }); await app.page.waitForTimeout(300); }
  assert.ok(app.log.osrm.length > n0, 'no se disparó el recálculo'); await app.geo({ ...route[0], speed: 10, heading: 0 });
  assert.ok(await until(() => app.log.overpass.filter(o => /traffic_signals\|stop/.test(o.q)).length > o0, 6000), 'no se volvieron a pedir señales tras recalcular'); await app.page.waitForTimeout(1200);
  const r = await app.page.evaluate(() => { const m = window.__map.m, st = m.getStyle(), ids = Object.keys(st.sources).filter(k => /sign/i.test(k)), src = m.getSource('rv-signs'), f = (src && src._data && src._data.features) || [];
    return { ids, n: f.length, pts: f.map(x => ({ lat: x.geometry.coordinates[1], lng: x.geometry.coordinates[0] })), dom: document.querySelectorAll('.rmk[style*="26px"]').length }; });
  assert.deepEqual(r.ids, ['rv-signs']); assert.ok(r.n >= 1, 'sin señales dibujadas tras el recálculo'); assert.equal(r.dom, 0, 'marcadores DOM de señal');
  r.pts.forEach(p => assert.ok(Math.min(...route.map(q => hav(p, q))) < 60, 'señal lejos de la ruta: ' + JSON.stringify(p))); assert.deepEqual(app.realErrors(), []); await app.close();
});

// ---------------- P1-09: umbrales de voz ----------------
test('P1-09 a 30 m/s el aviso "Ahora" se dice a >= 70 m de la maniobra que se anuncia (umbral 120 m; el antiguo era 45 m)', { timeout: 90000 }, async () => {
  const app = await startNav(); await app.clearSpoken();
  // maniobras con su posición a lo largo de la ruta (distancia acumulada del punto de la polilínea más cercano)
  const cum = [0]; for (let i = 1; i < route.length; i++) cum[i] = cum[i - 1] + hav(route[i - 1], route[i]);
  const at = p => { let best = { d: 1e12, pos: 0 }; for (let i = 0; i < route.length - 1; i++) { const a = route[i], b = route[i + 1], k = Math.cos(p.lat * Math.PI / 180), ax = (a.lng - p.lng) * k, ay = a.lat - p.lat, bx = (b.lng - p.lng) * k, by = b.lat - p.lat, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy) * 111320; if (d < best.d) best = { d, pos: cum[i] + (cum[i + 1] - cum[i]) * t }; } return best.pos; }; // proyección sobre la línea, no el vértice más cercano
  const man = lib.routeFx.car.routes[0].legs[0].steps.filter(s => s.maneuver.type !== 'arrive' && s.maneuver.type !== 'depart').map(s => at({ lat: s.maneuver.location[1], lng: s.maneuver.location[0] }));
  const dists = []; let seen = 0;
  for (const p of resample(route, 10)) { await app.geo({ lat: p.lat, lng: p.lng, heading: p.heading, speed: 30, acc: 5 }); await app.page.waitForTimeout(25);
    const sp = await app.spoken(), pos = at(p); for (; seen < sp.length; seen++) if (/^Ahora, /.test(sp[seen])) { const ahead = man.filter(m => m > pos + 30); dists.push(Math.min(...ahead) - pos); } }
  assert.ok(dists.length >= 4, '"Ahora" dichos: ' + dists.length); dists.forEach(d => assert.ok(d >= 70, // 120 m de umbral menos el retraso de la prueba acelerada (un fijo cada ~30 ms reales = 10 m)
     'Ahora a ' + Math.round(d) + ' m: ' + dists.map(Math.round))); await app.close();
});

// ---------------- P1-11: carrera de modos coche -> bici -> coche ----------------
test('P1-11 coche -> bici -> coche con la respuesta de bici retrasada: sin pageerror y la hoja muestra el coche', async () => {
  const app = await open({ net: { delayBy: { bike: 1200, car: 150 } } }); await app.fix(); await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go');
  await app.page.click('.seg [data-m=bike]'); await app.page.waitForTimeout(100); await app.page.click('.seg [data-m=car]'); await app.page.waitForTimeout(2200);
  assert.match(await app.page.locator('.seg button.on').innerText(), /Coche/); const mins = Math.round(lib.routeFx.car.routes[0].duration / 60), m = (await app.text('#sheetC')).match(/(\d+) (min|h)/);
  assert.equal(+m[1], mins, `muestra ${m[0]} y el coche tarda ${mins} min`);
  await app.page.click('.rt[data-r="0"]'); await app.page.waitForTimeout(300); const m2 = (await app.text('#sheetC')).match(/(\d+) (min|h)/); assert.equal(+m2[1], mins, `tras pulsar la ruta muestra ${m2[0]}: la respuesta tardía de Bici contaminó la ruta del Coche`);
  assert.deepEqual(app.log.pageErrors, []); await app.close();
});

// ---------------- P1-12: cola de voz ----------------
test('P1-12 cola de voz: el resumen inicial largo no se corta y una frase urgente no duplica la siguiente', { timeout: 60000 }, async () => {
  const SLOW = `{const ss = window.speechSynthesis; ss.speak = u => { window.__spoken.push({ text: u.text, rate: u.rate, t: Date.now() }); setTimeout(() => u.onend && u.onend(), Math.min(3500, u.text.length * 45)); };}`;
  const app = await startNav({ init: SLOW }); await app.page.waitForTimeout(4000); let sp = await app.spoken();
  assert.match(sp[0], /^Ruta de/); assert.equal(sp.filter(s => /^Después, /.test(s)).length, 1, 'frases: ' + sp.join(' | ')); assert.equal(await app.page.evaluate(() => window.__cancels), 0, 'se cortó el resumen inicial');
  await app.drive(resample(route, 20).slice(0, 90), { speed: 14, ms: 60 }); sp = await app.spoken();
  sp.forEach((s, i) => { if (i) assert.notEqual(s, sp[i - 1], 'frase duplicada seguida: ' + s); }); assert.deepEqual(app.realErrors(), []); await app.close();
});

// ---------------- P1-15: service worker ----------------
const sw = (extra = {}) => open({ sw: true, noMock: true, noWait: true, realTiles: true, init: '', ...extra });
const ready = async app => { await app.page.waitForFunction(() => window.__map && window.__map.ready, null, { timeout: 30000 }); await app.page.evaluate(() => navigator.serviceWorker.ready); await app.page.waitForTimeout(2000); };
{
  test('P1-15 web: tras desplegar un app.js nuevo, la PRIMERA recarga ya lo ejecuta', { timeout: 90000 }, async () => {
    const orig = () => fs.readFileSync(path.join(lib.ROOT, 'app.js'), 'utf8'); srv.override['/app.js'] = () => orig() + '\nwindow.__APPVER = "A";\n';
    const app = await sw(); await ready(app); await app.page.reload(); await app.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 }); await app.page.waitForTimeout(1500);
    assert.equal(await app.page.evaluate(() => window.__APPVER), 'A'); srv.override['/app.js'] = () => orig() + '\nwindow.__APPVER = "B";\n';
    await app.page.reload({ waitUntil: 'domcontentloaded' }); await app.page.waitForFunction(() => window.__map && window.__map.ready, null, { timeout: 30000 });
    const v = await app.page.evaluate(() => window.__APPVER); delete srv.override['/app.js']; assert.equal(v, 'B', 'la primera recarga sigue ejecutando la versión vieja del caché'); await app.close();
  });
  test('P1-15 en una APK nativa (window.Capacitor simulado) no se registra el SW y se borran los existentes y sus cachés rv-*', { timeout: 90000 }, async () => {
    const NATIVE = `if (localStorage.getItem('__native')) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {}, isPluginAvailable: () => false };`;
    const app = await sw({ init: NATIVE }); await ready(app); assert.ok(await app.page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length) >= 1, 'en web sí se registra');
    await app.page.evaluate(() => localStorage.setItem('__native', '1')); await app.page.reload(); await app.page.waitForTimeout(3000);
    const r = await app.page.evaluate(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).length, keys: (await caches.keys()).filter(k => /^rv-/.test(k)) }));
    assert.equal(r.regs, 0, 'registros restantes'); assert.deepEqual(r.keys, [], 'cachés rv-* restantes'); await app.close();
  });
}
test('P1-04 el SW no menciona arcgisonline y la caché rv-tiles-* no guarda teselas de Esri', { timeout: 90000 }, async () => {
  assert.ok(!/arcgisonline/.test(fs.readFileSync(path.join(lib.ROOT, 'sw.js'), 'utf8')), 'sw.js aún trata arcgisonline');
  const app = await sw(); await ready(app); await app.page.click('#layB'); await app.page.click('[data-s=satelite]'); await app.page.waitForTimeout(4000);
  const urls = await app.page.evaluate(async () => { const out = []; for (const k of (await caches.keys()).filter(k => /^rv-tiles/.test(k))) for (const r of await (await caches.open(k)).keys()) out.push(r.url); return out; });
  assert.deepEqual(urls.filter(u => /arcgisonline/.test(u)), []); await app.close();
});

// ---------------- P1-04: atribución de Esri siempre visible ----------------
const attrib = page => page.evaluate(() => {
  const a = document.querySelector('.maplibregl-ctrl-attrib'); if (!a) return { ok: false, why: 'no existe' }; const r = a.getBoundingClientRect(), cs = getComputedStyle(a);
  if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1 || r.width < 8 || r.height < 8) return { ok: false, why: 'oculta ' + JSON.stringify({ d: cs.display, v: cs.visibility, o: cs.opacity, w: r.width, h: r.height }) };
  const over = [];
  for (const s of ['#sheet:not(.closed)', '#navBot:not(.hide)', '#fabs', '#navTop:not(.hide)', '#speed:not(.hide)']) { const e = document.querySelector(s); if (!e) continue; const b = e.getBoundingClientRect(); if (b.width && b.height && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) over.push(s); }
  return { ok: !over.length, why: 'solapa con ' + over, text: a.textContent };
});
const sat = async app => { await app.page.click('#layB'); await app.page.click('[data-s=satelite]'); await until(() => app.page.evaluate(() => !!(window.__map.m.getStyle() || { sources: {} }).sources.sat), 4000); await app.page.evaluate(() => document.querySelector('#sheet').classList.add('closed')); await app.page.waitForTimeout(400); };
test('P1-04 satélite: la atribución nunca se pliega ("Powered by Esri"), sin solapes, en reposo, con la hoja, navegando y tras arrastrar el mapa', { timeout: 60000 }, async () => {
  const app = await open(); await app.fix(start); await sat(app);
  const full = async (when) => { const a = await attrib(app.page); assert.ok(a.ok, when + ': ' + a.why); assert.match(a.text, /Powered by Esri/, when); assert.match(a.text, /Maxar|Earthstar|GIS/, when + ': atribución completa');
    assert.ok(await app.page.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib').classList.contains('maplibregl-compact-show')), when + ': plegada (falta maplibregl-compact-show)'); };
  await full('reposo'); await lib.searchAndPick(app); await full('hoja abierta');
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)'); await app.page.waitForTimeout(500); await full('navegando');
  await app.page.mouse.move(200, 400); await app.page.mouse.down(); await app.page.mouse.move(120, 300, { steps: 6 }); await app.page.mouse.up(); await app.page.waitForTimeout(600); await full('tras arrastrar el mapa');
  await app.close();
});
test('P1-04 estilo vectorial: la atribución no se fuerza abierta (sigue plegada en ⓘ)', async () => {
  const app = await open(); await app.fix(start); await app.page.waitForTimeout(500); // el estilo simulado no trae texto de atribución, así que el control puede estar oculto: solo se comprueba que no está forzado
  assert.equal(await app.page.evaluate(() => !!document.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')), false); await app.close();
});

// ---------------- P1-17: botón Atrás ----------------
test('P1-17 botón Atrás (Capacitor simulado): cierra resultados, luego la hoja, luego pide confirmar en navegación y por último minimiza', { timeout: 60000 }, async () => {
  const CAP = `window.__bk = null; window.__min = 0; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', isPluginAvailable: n => n === 'App', Plugins: { App: { addListener: (ev, cb) => { if (ev === 'backButton') window.__bk = cb; return Promise.resolve({ remove() {} }); }, minimizeApp: () => { window.__min++; return Promise.resolve(); } } } };`;
  const app = await open({ init: CAP }); await app.fix(start); await until(() => app.page.evaluate(() => !!window.__bk), 4000); assert.ok(await app.page.evaluate(() => !!window.__bk), 'la app no registró backButton');
  const back = () => app.page.evaluate(() => window.__bk({ canGoBack: false })); const hidden = s => app.page.$eval(s, e => e.classList.contains('hide') || e.classList.contains('closed') || getComputedStyle(e).display === 'none').catch(() => true);
  await app.page.fill('#q', 'Atocha'); await app.page.locator('#results .row[data-i]').first().waitFor(); await lib.searchAndPick(app); await app.page.fill('#q', 'Atocha'); await app.page.locator('#results .row[data-i]').first().waitFor();
  assert.ok(await app.visible('#results')); await back(); await app.page.waitForTimeout(200); assert.ok(!await app.visible('#results'), 'Atrás no cerró los resultados'); assert.ok(!await hidden('#sheet'), 'Atrás cerró la hoja antes que los resultados');
  await back(); await app.page.waitForTimeout(300); assert.ok(await hidden('#sheet'), 'Atrás no cerró la hoja'); assert.equal(await app.page.evaluate(() => window.__min), 0);
  await lib.searchAndPick(app, 'Atocha'); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  await back(); await app.page.waitForTimeout(300); assert.match(await app.page.$eval('#toast', e => e.textContent), /Pulsa atrás otra vez/); assert.ok(await app.visible('#navTop'), 'salió de la navegación al primer Atrás');
  await back(); await app.page.waitForTimeout(400); assert.ok(!await app.visible('#navTop'), 'el segundo Atrás no terminó la navegación');
  await back(); await app.page.waitForTimeout(200); assert.equal(await app.page.evaluate(() => window.__min), 1, 'sin nada abierto debe minimizar'); await app.close();
});

// ---------------- P1-D1: compatibilidad con WebView antiguo ----------------
{
  test('P1-D1 sin soporte de light-dark() los fondos de #sheet y .search siguen siendo opacos', async () => {
    const app = await open(); await app.fix(start);
    const r = await app.page.evaluate(() => { let removed = 0; const drop = rules => { for (let i = rules.length - 1; i >= 0; i--) { const r = rules[i]; if (r.cssRules && !/^@(font-face|keyframes)/.test(r.cssText)) drop(r.cssRules); if (/light-dark\(/.test(r.cssText) && r.style) { for (const p of [...r.style]) if (/light-dark\(/.test(r.style.getPropertyValue(p))) { r.style.removeProperty(p); removed++; } } } };
      for (const s of document.styleSheets) { try { drop(s.cssRules); } catch {} } const col = s => { const c = getComputedStyle(document.querySelector(s)).backgroundColor, m = c.match(/rgba?\(([^)]+)\)/); const v = m ? m[1].split(',').map(x => +x) : [0, 0, 0, 0]; return { c, a: v.length > 3 ? v[3] : 1 }; };
      document.querySelector('#sheet').classList.remove('closed'); return { removed, sheet: col('#sheet'), search: col('.search') }; });
    assert.ok(r.removed >= 0); assert.equal(r.sheet.a, 1, '#sheet translúcido o transparente: ' + r.sheet.c); assert.equal(r.search.a, 1, '.search translúcido o transparente: ' + r.search.c); await app.close();
  });
  test('P1-D1 si maplibregl.Map lanza (sin WebGL 2), aparece un mensaje a pantalla completa y no hay pageerror', async () => {
    const BROKEN = `{ let _m; Object.defineProperty(window, 'maplibregl', { configurable: true, get() { return _m; }, set(v) { _m = v; v.Map = function () { throw new Error('WebGL2 no disponible'); }; } }); }`;
    const app = await open({ init: BROKEN, noWait: true }); await app.page.waitForTimeout(2500);
    const t = await app.page.evaluate(() => document.body.innerText); assert.match(t, /WebGL/); assert.match(t, /Android System WebView/); assert.deepEqual(app.log.pageErrors, [], 'excepción sin capturar'); await app.close();
  });
}
