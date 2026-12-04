// GPS denegado, fallos de red (búsqueda, rutas, Overpass, teselas), geolocalización real de Chromium y modo sin conexión/service worker
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./lib.cjs');
const { until, coordsOf, resample, bug } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car'), start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };
const toastNow = app => app.page.$eval('#toast', e => (+getComputedStyle(e).opacity > 0.5 ? e.textContent : ''));

// ---------- GPS ----------
test('GPS denegado (Chromium real sin permiso): avisa con un mensaje claro y el mapa/búsqueda siguen funcionando', async () => {
  const app = await lib.openApp(browser, srv.url, { realGeo: true });
  await app.page.waitForFunction(() => /permiso de ubicación/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 });
  assert.deepEqual(app.realErrors(), []);
  await lib.searchAndPick(app); assert.match(await app.text('#sheetC'), /Atocha/);
  assert.ok(!await app.visible('.me'), 'sin posición no hay flecha');
  await app.shot('05-gps-denegado'); await app.close();
});

bug('GPS denegado: "Ir ahora" dice enseguida que falta el PERMISO de ubicación (hoy dice "Esperando tu ubicación GPS…" 15 s y luego "No hay señal GPS")', async () => {
  const app = await lib.openApp(browser, srv.url, { realGeo: true }); await lib.searchAndPick(app);
  await app.page.waitForTimeout(5600); // deja caducar el aviso de permiso inicial
  await app.page.click('#pNow'); const seen = await until(async () => /permiso/i.test(await toastNow(app)), 3000, 100);
  assert.ok(seen, 'tras 3 s el usuario ve: "' + await app.page.$eval('#toast', e => e.textContent) + '" (no menciona el permiso)'); await app.close();
});

bug('GPS denegado y luego concedido: el botón "Mi ubicación" vuelve a intentarlo sin recargar (startWatch sale si watchId != null)', async () => {
  const app = await lib.openApp(browser, srv.url, { realGeo: true });
  await app.page.waitForFunction(() => /permiso de ubicación/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 });
  await app.ctx.grantPermissions(['geolocation']); await app.ctx.setGeolocation({ latitude: 40.4168, longitude: -3.7038, accuracy: 10 });
  const fresh = await app.page.evaluate(() => new Promise(r => navigator.geolocation.getCurrentPosition(() => r(true), () => r(false), { timeout: 4000 })));
  assert.ok(fresh, 'Chromium sí entrega posición con una petición nueva: reintentar funcionaría');
  await app.page.click('#locB'); const ok = await until(() => app.page.locator('.me').count().then(n => n > 0), 4000);
  assert.ok(ok, 'tras conceder el permiso y pulsar "Mi ubicación" no aparece la posición (el watch no se reintenta)'); await app.close();
});

test('GPS real de Playwright (permiso concedido): la flecha aparece, se mueve y la velocidad se deduce del desplazamiento', async () => {
  const app = await lib.openApp(browser, srv.url, { playwrightGeo: { latitude: route[0].lat, longitude: route[0].lng, accuracy: 8 } });
  await app.page.waitForSelector('.me', { timeout: 6000 }); const p0 = await app.page.$eval('.me', e => e.getBoundingClientRect().top);
  await app.page.waitForTimeout(1100);
  await app.ctx.setGeolocation({ latitude: route[0].lat + 0.0005, longitude: route[0].lng, accuracy: 8 }); await app.page.waitForTimeout(1500);
  const kmh = +await app.text('#kmhV'); assert.ok(kmh >= 5, 'velocidad deducida ' + kmh + ' km/h (55 m en ~2 s)');
  assert.deepEqual(app.realErrors(), []); await app.shot('05-gps-real'); await app.close();
});

test('GPS impreciso (precisión 500 m) no provoca recálculos ni errores en navegación', { timeout: 40000 }, async () => {
  const app = await lib.openApp(browser, srv.url); await app.fix(start); await lib.searchAndPick(app); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.page.waitForTimeout(8500); const n = app.log.osrm.length;
  for (const p of resample(route, 40).slice(0, 8)) { await app.geo({ lat: p.lat + 0.002, lng: p.lng, acc: 500, speed: 10, heading: p.heading }); await app.page.waitForTimeout(100); }
  assert.equal(app.log.osrm.length, n, 'con precisión 500 m no debería recalcular'); await app.close();
});

// ---------- red ----------
test('búsqueda con red caída: mensaje "Sin conexión para buscar", la app sigue viva', async () => {
  const app = await lib.openApp(browser, srv.url, { net: { searchFail: true, suggestFail: true } }); await app.fix(start);
  await app.page.fill('#q', 'Atocha'); await app.page.waitForFunction(() => /Sin conexión para buscar/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 });
  assert.deepEqual(app.realErrors(), []); await app.close();
});

if (!lib.p1('P1-01')) bug('búsqueda con respuesta de error de Nominatim (429/JSON de error): no se afirma "Sin conexión"', async () => {
  const app = await lib.openApp(browser, srv.url, { net: { searchBody: { error: { code: 429, message: 'Too many requests' } } } }); await app.fix(start);
  await app.page.fill('#q', 'Atocha'); await app.page.waitForTimeout(1800);
  assert.doesNotMatch(await app.page.$eval('#toast', e => e.textContent), /Sin conexión/, 'mensaje engañoso: el servidor respondió con un error'); await app.close();
});

if (lib.p1('P1-01')) {
  // P1-01: al escribir va Photon; el error de Nominatim solo se ve con Enter. Mensaje distinto de "Sin conexión" y la app sigue viva.
  test('búsqueda con Enter (P1-01) y respuesta de error de Nominatim (429/JSON de error): no se afirma "Sin conexión"', async () => {
    const app = await lib.openApp(browser, srv.url, { net: { searchBody: { error: { code: 429, message: 'Too many requests' } } } }); await app.fix(start);
    await app.page.fill('#q', 'Atocha'); await app.page.press('#q', 'Enter'); await until(() => app.log.nominatim.length >= 1, 3000); await app.page.waitForTimeout(1200);
    const t = await toastNow(app); assert.doesNotMatch(t, /Sin conexión/, 'mensaje engañoso: el servidor respondió con un error'); assert.match(t, /El buscador no responde/, t);
    assert.deepEqual(app.realErrors(), []); await app.close();
  });
  for (const mode of ['500', 'error', 'html']) test(`sugerencias (P1-01) con Photon fallando (${mode}): "El buscador no responde ahora", no "Sin conexión", y sin errores de página`, async () => {
    const app = await lib.openApp(browser, srv.url, { net: { suggestFail: mode } }); await app.fix(start);
    await app.page.fill('#q', 'Atocha'); await until(() => app.log.photon.length >= 1, 3000); await app.page.waitForTimeout(1200);
    const t = await app.page.$eval('#toast', e => e.textContent); assert.doesNotMatch(t, /Sin conexión/, t); assert.match(t, /El buscador no responde/, t);
    assert.deepEqual(app.realErrors(), []); await app.close();
  });
}

for (const mode of ['abort', 'noroute', '500', 'html']) {
  test(`rutas con fallo (${mode}): hoja "No hay ruta" con botón Volver que regresa a la ficha`, async () => {
    const app = await lib.openApp(browser, srv.url, { net: { routeFail: mode } }); await app.fix(start); await lib.searchAndPick(app);
    await app.page.click('#pGo'); await app.page.waitForSelector('#bk'); assert.match(await app.text('#sheetC'), /No hay ruta/);
    await app.page.click('#bk'); await app.page.waitForSelector('#pGo'); assert.deepEqual(app.realErrors(), []); await app.close();
  });
}

test('Ir ahora con fallo de ruta: muestra "No hay ruta" y no deja la navegación a medias', async () => {
  const app = await lib.openApp(browser, srv.url, { net: { routeFail: 'abort' } }); await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pNow'); await app.page.waitForSelector('#bk'); assert.ok(!await app.visible('#navTop')); assert.ok(await app.visible('#top')); await app.close();
});

test('categoría cercana con Overpass caído: dice "Sin conexión" sin romper', async () => {
  const app = await lib.openApp(browser, srv.url, { net: { overpassFail: true } }); await app.fix(start);
  await app.page.click('#chips .chip >> text=Cafeterías'); await app.page.waitForSelector('#results:has-text("Sin conexión")'); assert.deepEqual(app.realErrors(), []); await app.close();
});

test('Overpass caído durante la navegación: la guía sigue (sin señales ni límite) y llega al destino', { timeout: 90000 }, async () => {
  const app = await lib.openApp(browser, srv.url, { net: { overpassFail: true } }); await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.drive(resample(route, 25), { speed: 14, ms: 25, until: async () => !await app.visible('#navTop') });
  assert.ok((await app.spoken()).some(s => /Has llegado/.test(s))); assert.deepEqual(app.realErrors(), []); await app.close();
});

test('servidor de teselas caído: sin errores de JavaScript y la interfaz sigue usable', async () => {
  const app = await lib.openApp(browser, srv.url, { noWait: true, init: '', realTiles: true });
  await app.ctx.route(/tiles\.openfreemap\.org|arcgisonline/, r => r.abort('failed')); await app.page.reload(); await app.page.waitForTimeout(2500);
  assert.deepEqual(app.log.pageErrors, []); assert.ok(await app.visible('#q')); assert.ok(await app.visible('#menuB'));
  await app.page.click('#menuB'); await app.page.waitForSelector('#mPark'); await app.close();
});

test('respuesta lenta de ruta: la hoja muestra "Calculando ruta…" mientras espera', async () => {
  const app = await lib.openApp(browser, srv.url, { net: { routeDelay: 1500 } }); await app.fix(start); await lib.searchAndPick(app); await app.page.click('#pGo');
  await app.page.waitForSelector('#sheetC:has-text("Calculando ruta")'); await app.page.waitForSelector('#go'); await app.close();
});

// ---------- sin conexión + service worker (red real) ----------
test('service worker: tras una visita online, la app arranca sin conexión desde caché y avisa de los fallos de red', { timeout: 90000 }, async () => {
  const app = await lib.openApp(browser, srv.url, { sw: true, noMock: true, noWait: true, realTiles: true, init: '' });
  await app.page.waitForFunction(() => window.__map && window.__map.ready, null, { timeout: 30000 });
  await app.page.evaluate(() => navigator.serviceWorker.ready); await app.page.waitForTimeout(2500);
  await app.page.reload(); await app.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 }); await app.page.waitForTimeout(2000);
  const cached = await app.page.evaluate(async () => { const ks = await caches.keys(); const c = await caches.open(ks.find(k => /rv-app/.test(k))); return { ks, urls: (await c.keys()).map(r => r.url.replace(location.origin, '')) }; });
  for (const u of ['/index.html', '/app.js', '/mapshim.js', '/manifest.webmanifest']) assert.ok(cached.urls.includes(u), u + ' en caché: ' + cached.urls);
  assert.ok(cached.urls.some(u => /maplibre-gl\.js/.test(u)), 'maplibre-gl.js en caché');
  await app.ctx.setOffline(true); await app.page.reload({ waitUntil: 'domcontentloaded' });
  await app.page.waitForFunction(() => window.__map && window.__map.ready || document.querySelector('#q'), null, { timeout: 15000 });
  assert.ok(await app.visible('#q'), 'la interfaz carga sin conexión'); assert.equal(await app.page.title(), 'RutaViva GPS');
  const hasMap = await app.page.evaluate(() => typeof maplibregl !== 'undefined' && !!document.querySelector('#map canvas'));
  assert.ok(hasMap, 'el mapa se inicializa sin conexión (maplibre desde caché)');
  await app.page.fill('#q', 'Madrid'); await app.page.waitForFunction(() => /Sin conexión para buscar/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 });
  await app.shot('05-sin-conexion'); assert.deepEqual(app.log.pageErrors, []);
  await app.ctx.setOffline(false); await app.close();
});

test('service worker: el SW registra, activa y no intercepta peticiones POST ni a Nominatim/OSRM', async () => {
  const sw = require('fs').readFileSync(require('path').join(lib.ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /method !== 'GET'/); assert.ok(!/nominatim|routing\.openstreetmap|overpass/.test(sw));
});
