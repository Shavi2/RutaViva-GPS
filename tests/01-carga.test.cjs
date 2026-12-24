// Carga inicial, tamaños de pantalla, manifest, demos (#demo3d/#demoland/#demo2d)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const lib = require('./lib.cjs');
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });

const sizes = [['vertical-412x860', 412, 860], ['horizontal-860x412', 860, 412], ['movil-pequeno-360x640', 360, 640]];
for (const [name, w, h] of sizes) {
  test(`carga ${name} sin errores y con la interfaz básica visible`, async () => {
    const app = await lib.openApp(browser, srv.url, { viewport: { width: w, height: h } });
    await app.fix(); await app.page.waitForTimeout(500);
    assert.deepEqual(app.realErrors(), []);
    for (const s of ['#q', '#menuB', '#locB', '#repB', '#layB', '#d3B']) assert.ok(await app.visible(s), s + ' visible');
    // nada se sale de la pantalla horizontalmente
    const over = await app.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, out: [...document.querySelectorAll('#top,#fabs button,#chips')].map(e => { const r = e.getBoundingClientRect(); return [e.id || e.className, Math.round(r.left), Math.round(r.right)]; }).filter(x => x[1] < 0 || x[2] > innerWidth + 1) }));
    assert.ok(over.sw <= over.iw, `scroll horizontal ${over.sw} > ${over.iw}`);
    assert.deepEqual(over.out, []);
    assert.equal(await app.page.locator('#chips .chip').count(), 6, '6 accesos rápidos de categoría');
    await app.shot('01-carga-' + name); await app.close();
  });
}

test('360px: la hoja de rutas y el menú caben y se pueden pulsar', async () => {
  const app = await lib.openApp(browser, srv.url, { viewport: { width: 360, height: 640 } });
  await app.fix(); await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go');
  const bad = await app.page.evaluate(() => [...document.querySelectorAll('#sheet button, #sheet input')].map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) }; }).filter(x => x.l < -1 || x.r > 361));
  assert.deepEqual(bad, [], 'botones de la hoja fuera de pantalla');
  const hs = await app.page.evaluate(() => { const s = document.querySelector('#sheet'); return { h: s.offsetHeight, ih: innerHeight, scroll: s.scrollHeight }; });
  assert.ok(hs.h <= hs.ih * 0.75, 'la hoja no debe tapar más del 75% de una pantalla de 640px: ' + JSON.stringify(hs));
  await app.shot('01-360-rutas');
  await app.page.click('#cx'); await app.page.click('#menuB'); await app.page.waitForSelector('#mPark');
  await app.shot('01-360-menu');
  assert.deepEqual(app.realErrors(), []); await app.close();
});

test('manifest, iconos y metaetiquetas válidos', async () => {
  const app = await lib.openApp(browser, srv.url);
  const info = await app.page.evaluate(async () => {
    const m = await fetch(document.querySelector('link[rel=manifest]').href).then(r => r.json());
    const icons = await Promise.all(m.icons.map(i => fetch(new URL(i.src, location.href)).then(r => [i.src, r.status, r.headers.get('content-type')])));
    return { m, icons, vp: document.querySelector('meta[name=viewport]').content, lang: document.documentElement.lang };
  });
  assert.equal(info.m.start_url, './'); assert.equal(info.m.display, 'standalone');
  for (const [src, st] of info.icons) assert.equal(st, 200, src);
  assert.equal(info.lang, 'es');
  await app.close();
});

test('accesibilidad básica: todos los botones tienen nombre accesible', async () => {
  const app = await lib.openApp(browser, srv.url); await app.fix();
  const noName = await app.page.evaluate(() => [...document.querySelectorAll('button')].filter(b => !(b.getAttribute('aria-label') || b.textContent.trim())).map(b => b.id || b.className));
  assert.deepEqual(noName, [], 'botones sin nombre'); await app.close();
});

// ---- demos: comprueban la ciudad en 3D (teselas simuladas) y el aviso RVIDLE que espera tools/captura.mjs ----
for (const [name, w, h, hash] of [['vertical', 412, 860, '#demo3d'], ['horizontal', 860, 412, '#demoland'], ['plano', 412, 860, '#demo2d']]) {
  test(`demo ${hash} (${name}): emite RVIDLE, sin errores de JS, ${hash === '#demo2d' ? 'sin' : 'con'} 3D`, { timeout: 90000 }, async () => {
    const app = await lib.openApp(browser, srv.url, { viewport: { width: w, height: h }, hash, ciudad: true, noWait: true });
    const idle = await lib.until(() => app.log.other.some(t => /RVIDLE/.test(t)), 60000, 300);
    assert.ok(idle, 'no apareció RVIDLE en 60 s');
    await app.page.waitForTimeout(2500);
    const st = await app.page.evaluate(async () => { const m = window.__map.m, e = window.__map.escena, listo = await e.listo(20000); return { listo, pitch: Math.round(m.getPitch()), ciudad: !!m.getLayer('rv-ciudad'), liso: !!m.getLayer('rv-3d'), edificios: [...e.ciudad.T.values()].reduce((a, t) => a + (t.nEdif || 0), 0), fallo: e.ciudad.fallo && e.ciudad.fallo.message, zoom: +m.getZoom().toFixed(1) }; });
    if (hash === '#demo2d') { assert.equal(st.pitch, 0); assert.ok(!st.ciudad && !st.liso && !st.edificios, JSON.stringify(st)); }
    else { assert.ok(st.pitch >= 50, 'inclinación ' + st.pitch); assert.ok(st.listo && st.ciudad && st.edificios > 100, 'sin edificios 3D ' + JSON.stringify(st)); }
    assert.deepEqual(app.realErrors(), []);
    await app.shot('01-demo-' + name); await app.close();
  });
}
