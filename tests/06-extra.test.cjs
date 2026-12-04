// Casos extra: pantalla activa, XSS, gramática de la voz, maniobras raras, horizontal pequeño, avisos durante la ruta, buscador y comprobaciones en vivo opcionales
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./lib.cjs');
const { until, coordsOf, resample, bug, hav } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car'), start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };
const startNav = async (opt = {}) => { const app = await lib.openApp(browser, srv.url, opt); await app.fix(start); await lib.searchAndPick(app); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)'); return app; };
const WL = `window.__wl = { req: 0, rel: 0 }; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { __wl.req++; return { release() { __wl.rel++; } }; } } });
  let vs = 'visible'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vs }); window.__vis = v => { vs = v; document.dispatchEvent(new Event('visibilitychange')); };`;

test('pantalla activa: se pide al empezar a navegar y se libera al terminar', async () => {
  const app = await startNav({ init: WL }); assert.equal(await app.page.evaluate(() => __wl.req), 1);
  await app.page.click('#nEnd'); await app.page.waitForTimeout(200); assert.equal(await app.page.evaluate(() => __wl.rel), 1); await app.close();
});

bug('pantalla activa: al volver a la app tras ocultarla, se vuelve a pedir el bloqueo (el navegador lo suelta al ocultar la pestaña)', async () => {
  const app = await startNav({ init: WL });
  await app.page.evaluate(() => { __vis('hidden'); __vis('visible'); }); await app.page.waitForTimeout(300);
  assert.equal(await app.page.evaluate(() => __wl.req), 2, 'tras volver a primer plano no se re-solicita la pantalla activa (la pantalla se apagará en plena ruta)'); await app.close();
});

test('seguridad: nombres de lugar y de calles con HTML no se ejecutan (XSS)', async () => {
  const evil = '<img src=x onerror="window.__xss=1">';
  const body = [{ lat: '40.4069', lon: '-3.6886', name: evil, display_name: evil + ', <b>x</b>, Madrid', category: 'x', type: 'y' }];
  const feat = { type: 'Feature', geometry: { type: 'Point', coordinates: [-3.6886, 40.4069] }, properties: { osm_type: 'N', osm_id: 1, name: evil, street: '<b>x</b>', city: 'Madrid', state: '<svg onload="window.__xss=2">' } };
  const app = await lib.openApp(browser, srv.url, { net: { searchBody: body, suggestBody: { type: 'FeatureCollection', features: [feat] }, routeBody: (m, b) => { const r = JSON.parse(JSON.stringify(b)); r.routes[0].legs[0].steps.forEach(s => { s.name = evil; }); return r; } } });
  await app.fix(start); await app.page.fill('#q', 'xss'); const row = app.page.locator('#results .row[data-i]', { hasText: 'Madrid' }).first(); await row.waitFor(); await row.click();
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)'); await app.page.waitForTimeout(500);
  assert.equal(await app.page.evaluate(() => window.__xss), undefined); assert.equal(await app.page.locator('#sheetC img, #nNext img, #results img').count(), 0); await app.close();
});

function shortRoute(dist, dur) {
  return (m, b) => { const r = JSON.parse(JSON.stringify(b.routes[0])), c = r.geometry.coordinates, out = [c[0]]; let acc = 0;
    for (let i = 1; i < c.length && acc < dist; i++) { acc += hav({ lat: c[i - 1][1], lng: c[i - 1][0] }, { lat: c[i][1], lng: c[i][0] }); out.push(c[i]); }
    r.geometry.coordinates = out; r.distance = acc; r.duration = dur;
    const mk = (type, p, mod) => ({ distance: 0, duration: 0, name: 'Calle Mayor', mode: 'driving', maneuver: { type, modifier: mod, location: p }, geometry: { type: 'LineString', coordinates: [p] } });
    r.legs = [{ steps: [mk('depart', out[0], 'left'), mk('arrive', out.at(-1), 'left')], distance: acc, duration: dur }]; return { code: 'Ok', routes: [r] }; };
}
bug('gramática de la voz: "1 kilómetro" y "1 minuto" en singular (hoy dice "1 kilómetros" y "1 minutos")', async () => {
  const app = await lib.openApp(browser, srv.url, { net: { routeBody: shortRoute(1000, 60) } }); await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)'); const first = (await app.spoken())[0];
  assert.doesNotMatch(first, /\b1 kilómetros|\b1 minutos/, first); assert.match(first, /^Ruta de (un|1) kilómetro,/, first); await app.close();
});

bug('maniobras raras de OSRM (notification sin modificador): la instrucción no debe ser "Gira por X" sin dirección', async () => {
  const body = (m, b) => { const r = JSON.parse(JSON.stringify(b)); const st = r.routes[0].legs[0].steps; st[1].maneuver = { type: 'notification', location: st[1].maneuver.location }; return r; };
  const app = await lib.openApp(browser, srv.url, { net: { routeBody: body } }); await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)'); const t = await app.page.$eval('#nText', e => e.textContent);
  assert.doesNotMatch(t, /^Gira\s+por /, 'texto mostrado y hablado: "' + t + '"'); await app.close();
});

for (const [w, h] of [[860, 412], [740, 360]]) {
  (h < 400 ? bug : test)(`horizontal ${w}x${h}: la hoja de rutas deja ver el botón Iniciar sin desplazar y no tapa la mitad del mapa`, async () => {
    const app = await lib.openApp(browser, srv.url, { viewport: { width: w, height: h } }); await app.fix(start); await lib.searchAndPick(app);
    await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(500);
    const r = await app.page.evaluate(() => { const g = document.querySelector('#go').getBoundingClientRect(), s = document.querySelector('#sheet').getBoundingClientRect(); return { gTop: g.top, gBot: g.bottom, ih: innerHeight, sW: s.width, iw: innerWidth }; });
    await app.shot(`06-horizontal-rutas-${w}x${h}`);
    assert.ok(r.gTop >= 0 && r.gBot <= r.ih, `"Iniciar" fuera de pantalla: ${JSON.stringify(r)}`); assert.ok(r.sW <= r.iw * 0.6, 'la hoja ocupa demasiado ancho');
    await app.close();
  });
}

test('avisar de algo durante la navegación: la hoja abre, marca y la navegación continúa', async () => {
  const app = await startNav(); await app.page.click('#repB'); await app.page.waitForSelector('.rp'); await app.shot('06-aviso-en-ruta');
  await app.page.click('.rp[data-k=accident]'); assert.match(await app.text('#toast'), /Accidente marcado/);
  assert.ok(await app.visible('#navTop')); assert.equal((await app.ls('reports')).length, 1); await app.close();
});

test('en ruta se puede cambiar el estilo del mapa (satélite) sin perder la ruta', async () => {
  const app = await startNav(); await app.page.click('#layB'); await app.page.click('[data-s=satelite]'); await app.page.waitForTimeout(1200);
  const n = await app.page.evaluate(() => [...window.__map.lines.keys()].filter(k => window.__map.m.getLayer(k)).length);
  assert.ok(n >= 3, 'líneas de la ruta tras cambiar de estilo: ' + n); await app.shot('06-satelite-en-ruta'); await app.close();
});

bug('buscador: tras elegir un lugar, tocar de nuevo el cuadro de búsqueda vuelve a mostrar opciones (hoy no pasa nada: queda el texto y la lista oculta)', async () => {
  const app = await lib.openApp(browser, srv.url); await app.fix(start); await lib.searchAndPick(app);
  await app.page.evaluate(() => document.querySelector('#sheet').classList.add('closed')); await app.page.click('#q'); await app.page.waitForTimeout(500);
  assert.ok(await app.visible('#results'), 'la lista de resultados/guardados no se muestra'); await app.close();
});

bug('móvil 360x640 con la hoja de rutas abierta: los botones flotantes no tapan la barra de búsqueda', async () => {
  const app = await lib.openApp(browser, srv.url, { viewport: { width: 360, height: 640 } }); await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(600);
  const r = await app.page.evaluate(() => { const f = document.querySelector('#fabs').getBoundingClientRect(), t = document.querySelector('#top .search').getBoundingClientRect(); return { fTop: f.top, tBottom: t.bottom, fLeft: f.left, tRight: t.right }; });
  assert.ok(r.fTop >= r.tBottom || r.fLeft >= r.tRight, 'los FAB (top=' + Math.round(r.fTop) + ') se solapan con la barra de búsqueda (bottom=' + Math.round(r.tBottom) + ')'); await app.close();
});

// ---- comprobaciones contra los servidores reales (1 petición cada una; solo con RV_LIVE=1) ----
const LIVE = process.env.RV_LIVE === '1' ? {} : { skip: 'solo con RV_LIVE=1 (servidores públicos)' };
if (!lib.p1('P1-02')) test('EN VIVO: OSRM de routing.openstreetmap.de acepta exclude=toll (si no, "Evitar peajes" nunca funciona)', LIVE, async () => {
  const j = await lib.curlJson('https://routing.openstreetmap.de/routed-car/route/v1/driving/-3.7038,40.4168;-3.6892,40.4065?overview=false&exclude=toll');
  assert.equal(j.code, 'Ok', JSON.stringify(j));
});
if (lib.p1('P1-01')) test('EN VIVO: Photon responde 200 sin lang y 400 con lang=es (por eso la app no lo envía)', LIVE, async () => {
  const u = 'https://photon.komoot.io/api/?q=Atocha&limit=3&lat=40.4168&lon=-3.7038', j = await lib.curlJson(u);
  assert.ok(Array.isArray(j.features) && j.features.length >= 1, JSON.stringify(j).slice(0, 200)); assert.equal(j.features[0].geometry.type, 'Point');
  const bad = await lib.curlJson(u + '&lang=es'); assert.ok(!bad.features, 'con lang=es Photon debería rechazar: ' + JSON.stringify(bad).slice(0, 200));
});
test('EN VIVO: OSRM bici y a pie responden con la forma que espera la app', LIVE, async () => {
  for (const m of ['bike', 'foot']) { const j = await lib.curlJson(`https://routing.openstreetmap.de/routed-${m}/route/v1/driving/-3.7038,40.4168;-3.6892,40.4065?overview=full&geometries=geojson&steps=true&alternatives=true`); assert.equal(j.code, 'Ok'); assert.ok(j.routes[0].legs[0].steps.length > 2); }
});

// ---------- bici / a pie ----------
for (const [mode, label, ths] of [['bike', 'Bici', /^En (2[0-9]0|1[0-9]0|[0-9]{2}) metros/], ['foot', 'A pie', /^En (1[0-2]0|[0-9]{2}) metros/]]) {
  test(`navegación en ${label}: umbrales de voz más cortos y sin consulta de límite de velocidad (y a pie, sin señales)`, { timeout: 60000 }, async () => {
    const app = await lib.openApp(browser, srv.url); const rt = coordsOf(mode); await app.fix({ lat: rt[0].lat, lng: rt[0].lng, speed: 0, heading: 0 });
    await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go');
    await app.page.click(`.seg [data-m=${mode}]`); await app.page.waitForFunction(m => document.querySelector(`.seg [data-m=${m}]`).classList.contains('on'), mode); await app.page.waitForSelector('#go');
    await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)');
    await app.drive(resample(rt, 8).slice(0, 110), { speed: 3, ms: 15 });
    const sp = await app.spoken(); assert.ok(sp.some(s => ths.test(s)), 'avisos de giro adaptados al modo: ' + sp.slice(0, 6).join(' | '));
    const lim = app.log.overpass.filter(o => /around:18/.test(o.q)).length; assert.equal(lim, 0, 'consultas de límite de velocidad en ' + label);
    if (mode === 'foot') assert.equal(app.log.overpass.length, 0, 'a pie no consulta señales'); await app.close();
  });
}

// ---------- gestos táctiles ----------
async function touch(app, type, x, y) { const c = app.cdp || (app.cdp = await app.ctx.newCDPSession(app.page)); await c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); }
test('táctil: mantener pulsado (650 ms) en el mapa abre "Punto del mapa" con Ir ahora', async () => {
  const app = await lib.openApp(browser, srv.url, { touch: true, mobile: true }); await app.fix(start);
  await touch(app, 'touchStart', 200, 500); await app.page.waitForTimeout(900); await touch(app, 'touchEnd');
  await app.page.waitForSelector('#pNow', { timeout: 4000 }); assert.ok((await app.text('#sheetC h2')).length > 2); await app.close();
});
test('táctil: deslizar la hoja hacia abajo la cierra y quita la vista previa de la ruta', async () => {
  const app = await lib.openApp(browser, srv.url, { touch: true, mobile: true }); await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(400);
  const y0 = await app.page.$eval('#sheet', e => e.getBoundingClientRect().top + 14);
  await touch(app, 'touchStart', 200, y0); await touch(app, 'touchMove', 200, y0 + 60); await touch(app, 'touchMove', 200, y0 + 140); await touch(app, 'touchEnd', 200, y0 + 140);
  await app.page.waitForTimeout(500); assert.ok(await app.page.locator('#sheet.closed').count(), 'la hoja no se cerró con el gesto'); await app.close();
});

// ---------- datos locales corruptos ----------
bug('robustez: datos guardados con forma inesperada (p. ej. rv_places={}) no deben romper el arranque', async () => {
  const app = await lib.openApp(browser, srv.url, { noWait: true, init: 'try{localStorage.setItem("rv_places","{}");localStorage.setItem("rv_reports","{}")}catch{}' });
  await app.page.waitForTimeout(2500); assert.deepEqual(app.log.pageErrors, []); assert.ok(await app.visible('#q')); await app.close();
});
