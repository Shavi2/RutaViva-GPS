// Capturas de los estados clave con mapa REAL (OpenFreeMap/Esri) para revisión visual. Se guardan en RV_SHOTS.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const lib = require('./lib.cjs');
const { until, coordsOf, resample } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car'), start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };
const idle = app => app.page.evaluate(() => new Promise(r => { const m = window.__map.m; const t = setTimeout(r, 12000); m.once('idle', () => { clearTimeout(t); r(); }); m.triggerRepaint(); }));
const open = async (o = {}) => { const a = await lib.openApp(browser, srv.url, { realTiles: true, ...o }); await a.fix(start); return a; };
const exists = n => fs.existsSync(path.join(lib.SHOTS, n + '.png'));

test('capturas: ruta planificada (vertical y horizontal) y navegación 3D con mapa real', { timeout: 120000 }, async () => {
  for (const [tag, w, h] of [['vertical', 412, 860], ['horizontal', 860, 412]]) {
    const app = await open({ viewport: { width: w, height: h } }); await lib.searchAndPick(app);
    await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(1500); await idle(app); await app.shot(`07-plan-${tag}`);
    await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)');
    await app.drive(resample(route, 15).slice(0, 14), { speed: 12, ms: 300 }); await app.page.waitForTimeout(1500); await idle(app); await app.shot(`07-nav-${tag}`);
    assert.deepEqual(app.realErrors(), []); await app.close(); assert.ok(exists(`07-nav-${tag}`));
  }
});

test('capturas: satélite, oscuro, menú y avisos con mapa real', { timeout: 120000 }, async () => {
  let app = await open(); await app.page.click('#layB'); await app.page.click('[data-s=satelite]'); await app.page.waitForTimeout(1500); await idle(app); await app.shot('07-satelite');
  await app.close();
  app = await open({ scheme: 'dark' }); await app.page.waitForTimeout(1500); await idle(app); await app.shot('07-oscuro');
  await app.page.click('#menuB'); await app.page.waitForSelector('#mPark'); await app.shot('07-oscuro-menu'); await app.close();
  app = await open(); await app.page.click('#repB'); await app.page.click('.rp[data-k=police]'); await app.page.waitForTimeout(800); await idle(app); await app.shot('07-aviso-marcado');
  assert.deepEqual(app.realErrors(), []); await app.close();
});
