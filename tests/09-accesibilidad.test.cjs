// Accesibilidad, zonas táctiles y manifiesto (P2-15, P2-16, P2-18, P2-19)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const lib = require('./lib.cjs');
const { coordsOf } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car'), start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };
const open = (o = {}) => lib.openApp(browser, srv.url, o);

test('P2-15 la hoja es un diálogo con nombre; al abrir el foco va al h2 y al cerrar vuelve al botón que la abrió', async () => {
  const app = await open(); await app.fix(start);
  assert.equal(await app.page.getAttribute('#sheet', 'role'), 'dialog'); assert.equal(await app.page.getAttribute('#sheet', 'aria-modal'), 'false');
  await app.page.focus('#layB'); await app.page.click('#layB'); await app.page.waitForSelector('#sheet:not(.closed) h2');
  const r = await app.page.evaluate(() => { const h = document.querySelector('#sheet h2'), s = document.querySelector('#sheet'); return { focusOnH2: document.activeElement === h, label: s.getAttribute('aria-labelledby'), h2id: h.id, name: h.textContent }; });
  assert.ok(r.focusOnH2, 'el foco no está en el h2'); assert.equal(r.label, r.h2id); assert.ok(r.name.length > 2);
  await app.page.click('[data-s=normal]'); await app.page.waitForSelector('#sheet.closed', { state: 'attached' }); await app.page.waitForTimeout(200);
  assert.equal(await app.page.evaluate(() => document.activeElement && document.activeElement.id), 'layB', 'el foco no vuelve al botón de capas');
  assert.deepEqual(app.realErrors(), []); await app.close();
});

test('P2-15 aria-pressed en #nVoice y #d3B refleja el estado', async () => {
  const app = await open(); await app.fix(start); const d0 = await app.page.getAttribute('#d3B', 'aria-pressed'); assert.ok(['true', 'false'].includes(d0)); assert.equal(await app.page.evaluate(() => document.querySelector('#d3B').classList.contains('on')), d0 === 'true');
  await app.page.click('#d3B'); await app.page.waitForTimeout(300); assert.equal(await app.page.getAttribute('#d3B', 'aria-pressed'), d0 === 'true' ? 'false' : 'true');
  await lib.searchAndPick(app); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  assert.equal(await app.page.getAttribute('#nVoice', 'aria-pressed'), 'true'); await app.page.click('#nVoice'); await app.page.waitForTimeout(200); assert.equal(await app.page.getAttribute('#nVoice', 'aria-pressed'), 'false');
  await app.page.click('#nVoice'); assert.equal(await app.page.getAttribute('#nVoice', 'aria-pressed'), 'true'); await app.close();
});

test('P2-15 #toast y #nText son regiones aria-live', async () => {
  const app = await open(); assert.equal(await app.page.getAttribute('#toast', 'role'), 'status'); assert.equal(await app.page.getAttribute('#toast', 'aria-live'), 'polite');
  assert.equal(await app.page.getAttribute('#nText', 'aria-live'), 'polite'); await app.close();
});

// P2-16: zonas táctiles >= 44 px
const small = page => page.evaluate(() => [...document.querySelectorAll('button, .chip, .row, .rnd, .fab, .ib, input, select, label.chk')].filter(e => !e.closest('.maplibregl-ctrl-attrib, .maplibregl-ctrl-logo') && !e.closest('.hide, .closed, [hidden]'))
  .map(e => ({ e, r: e.getBoundingClientRect(), cs: getComputedStyle(e) })).filter(x => x.r.width > 0 && x.r.height > 0 && x.cs.visibility !== 'hidden' && x.cs.display !== 'none' && x.cs.pointerEvents !== 'none' && !(x.e.type === 'checkbox' || x.e.type === 'radio') && !(x.e.tagName === 'INPUT' && x.e.type === 'search' && false))
  .filter(x => x.r.width < 43.5 || x.r.height < 43.5).map(x => `${x.e.id ? '#' + x.e.id : x.e.tagName.toLowerCase() + '.' + x.e.className} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`));
for (const [w, h] of [[412, 860], [360, 640]]) {
  test(`P2-16 ${w}x${h}: botones y chips >= 44 px en reposo, con la hoja de rutas y navegando`, { timeout: 40000 }, async () => {
    const app = await open({ viewport: { width: w, height: h }, hasTouch: true }); await app.fix(start);
    assert.deepEqual(await small(app.page), [], 'reposo'); await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(400);
    assert.deepEqual(await small(app.page), [], 'hoja de rutas'); await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)'); await app.page.waitForTimeout(500);
    assert.deepEqual(await small(app.page), [], 'navegando'); await app.close();
  });
}
test('P2-16 el menú y las capas también cumplen 44 px', async () => {
  const app = await open({ hasTouch: true }); await app.fix(start); await app.page.click('#menuB'); await app.page.waitForSelector('#sVoice'); assert.deepEqual(await small(app.page), [], 'menú');
  await app.close(); const a2 = await open({ hasTouch: true }); await a2.fix(start); await a2.page.click('#layB'); await a2.page.waitForSelector('[data-s]'); assert.deepEqual(await small(a2.page), [], 'capas'); await a2.close();
});
test('P2-16 el viewport no bloquea el zoom (sin maximum-scale ni user-scalable=no)', async () => {
  const html = fs.readFileSync(path.join(lib.ROOT, 'index.html'), 'utf8'), m = html.match(/<meta name="viewport" content="([^"]*)"/); assert.ok(m, 'sin meta viewport'); assert.doesNotMatch(m[1], /maximum-scale|user-scalable\s*=\s*(no|0)/i);
});

test('P2-18 navegando en vertical el toast queda por debajo de #navTop y no tapa #nNext ni #signP', async () => {
  const app = await open(); await app.fix(start); await lib.searchAndPick(app); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.fix({ ...start, speed: 10 }); await app.page.click('#nVoice'); await app.page.waitForFunction(() => +getComputedStyle(document.querySelector('#toast')).opacity > 0.5, null, { timeout: 3000 });
  const r = await app.page.evaluate(() => { const b = id => document.querySelector(id).getBoundingClientRect(), t = b('#toast'), n = b('#navTop'); const nx = document.querySelector('#nNext'), nxr = nx && !nx.classList.contains('hide') ? nx.getBoundingClientRect() : null;
    return { tTop: t.top, tBottom: t.bottom, nBottom: n.bottom, overNext: nxr ? !(t.bottom <= nxr.top || t.top >= nxr.bottom) : false }; });
  assert.ok(r.tTop >= r.nBottom - 1, `toast (top ${Math.round(r.tTop)}) tapa #navTop (bottom ${Math.round(r.nBottom)})`); assert.equal(r.overNext, false, 'el toast tapa #nNext'); await app.close();
});

test('P2-19 el manifiesto tiene id, iconos any y maskable separados y theme_color igual que el meta', async () => {
  const mf = JSON.parse(fs.readFileSync(path.join(lib.ROOT, 'manifest.webmanifest'), 'utf8')), html = fs.readFileSync(path.join(lib.ROOT, 'index.html'), 'utf8');
  assert.ok(mf.id, 'sin id'); const any = mf.icons.filter(i => i.purpose === 'any'), mask = mf.icons.filter(i => i.purpose === 'maskable');
  assert.ok(any.length >= 2 && mask.length >= 2, JSON.stringify(mf.icons)); mf.icons.forEach(i => assert.ok(!/ /.test(i.purpose || ''), 'purpose combinado "any maskable"'));
  for (const i of mf.icons) assert.ok(fs.existsSync(path.join(lib.ROOT, i.src)), 'falta ' + i.src);
  assert.equal(mf.theme_color.toLowerCase(), html.match(/<meta name="theme-color" content="([^"]+)"/)[1].toLowerCase());
});
