// Gráficos: ciudad en 3D, vehículo y garaje, niveles de calidad, orden de las capas y ayudas en ruta. Teselas simuladas (ciudad inventada).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./lib.cjs');
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });

const ajustes = o => `if(!localStorage.getItem('rv_settings'))localStorage.setItem('rv_settings',${JSON.stringify(JSON.stringify(o))})`;
const open = (o = {}) => lib.openApp(browser, srv.url, { ciudad: true, init: ajustes({ style: 'normal', calidad: 'media', ...o.settings }), ...o });
const listo = app => app.page.evaluate(() => window.__map.escena.listo(25000));
const orden = app => app.page.evaluate(() => window.__map.m.style._order.slice());
/* cuánto varía el color en una zona de la pantalla (0 = liso) */
const variedad = async (app, clip) => app.page.evaluate(async s => {
  const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, i.width, i.height).data, n = d.length / 4; let m = 0, v = 0; for (let k = 0; k < d.length; k += 4) m += d[k + 1] / n; for (let k = 0; k < d.length; k += 4) v += (d[k + 1] - m) ** 2 / n; return Math.sqrt(v);
}, (await app.page.screenshot({ clip })).toString('base64'));

test('ciudad en 3D: se construye, queda bajo los textos y el vehículo sustituye a la flecha', async () => {
  const app = await open(); await app.fix(); assert.equal(await listo(app), true);
  const r = await app.page.evaluate(() => { const e = window.__map.escena; return { n: [...e.ciudad.T.values()].reduce((a, t) => a + (t.nEdif || 0), 0), fallo: e.ciudad.fallo && e.ciudad.fallo.message, v3d: document.body.classList.contains('v3d'), flecha: getComputedStyle(document.querySelector('.me svg')).opacity }; });
  assert.ok(r.n > 500, JSON.stringify(r)); assert.equal(r.fallo, null); assert.equal(r.v3d, true); assert.equal(r.flecha, '0', 'la flecha antigua sigue a la vista');
  const o = await orden(app), i = id => o.indexOf(id); assert.ok(i('rv-ciudad') > i('calle') && i('rv-ciudad') < i('t-rio'), 'ciudad entre calles y textos'); assert.ok(i('rv-faros') > i('rv-ciudad') && i('rv-faros') < i('t-rio'), 'faros bajo los textos'); assert.equal(o.at(-1), 'rv-vehiculo');
  assert.deepEqual(app.realErrors(), []); await app.shot('10-ciudad'); await app.close();
});

test('si la capa propia falla, salen los bloques lisos y la app sigue', async () => {
  const app = await open(); await app.fix(); await listo(app);
  await app.page.evaluate(() => { window.__map.escena.ciudad.fallo = new Error('prueba'); window.__map.m.triggerRepaint(); });
  assert.ok(await lib.until(() => app.page.evaluate(() => !!window.__map.m.getLayer('rv-3d') && !window.__map.m.getLayer('rv-ciudad')), 6000), 'no aparecen los bloques'); assert.deepEqual(app.log.pageErrors, []); await app.close();
});

test('garaje: elegir modelo, color y matrícula se ve, se guarda y sobrevive a recargar', async () => {
  const app = await open(); await app.fix(); const p = app.page; await p.click('#menuB'); await p.click('#mVeh'); await p.waitForSelector('#gL');
  assert.equal(await p.locator('.gMod button').count(), 8); assert.ok(await p.evaluate(() => [...document.querySelectorAll('.gMod img')].every(i => i.src.length > 2000)), 'miniaturas dibujadas');
  const src = () => p.locator('.gMod img').first().getAttribute('src'), antes = await src(); assert.ok(await variedad(app, await p.locator('#gL').boundingBox()) > 12, 'el escaparate está vacío');
  await p.locator('.gMod button', { hasText: 'Moto' }).click(); await p.locator('.gCol button[aria-label="Rojo"]').click(); await p.fill('.gPl', '1234 bbb'); await p.locator('.gPl').blur(); await p.waitForTimeout(300);
  const v = (await app.ls('settings')).vehiculo; assert.deepEqual([v.modelo, v.color, v.matricula], ['moto', '#d5161f', '1234 BBB']); assert.notEqual(await src(), antes, 'las miniaturas cambian de color');
  assert.equal(await p.evaluate(() => window.__map.escena.coche.op.modelo), 'moto', 'el mapa usa el modelo nuevo'); await app.shot('10-garaje');
  await p.reload(); await p.waitForFunction(() => window.__map && window.__map.escena && window.__map.ready); assert.equal(await p.evaluate(() => window.__map.escena.coche.op.modelo), 'moto');
  assert.deepEqual(app.realErrors(), []); await app.close();
});

/* En Android los contextos WebGL van juntos: soltar uno deja en blanco los demás, mapa incluido (visto en Android 14 con WebView 113) */
const ESPIA = `{ const g = HTMLCanvasElement.prototype.getContext, x = WebGL2RenderingContext.prototype.getExtension; window.__ctx = new Set(); window.__suelta = 0;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) { const c = g.call(this, t, ...a); if (/webgl/.test(t) && c) window.__ctx.add(c); return c; };
  WebGL2RenderingContext.prototype.getExtension = function (n) { if (/lose_context/i.test(n) && !window.__permiso) window.__suelta++; return x.call(this, n); }; }`;
/* quita la tarjeta gráfica a todos los contextos, como hace Android, y la devuelve */
const apagon = (app, ms = 400) => app.page.evaluate(ms => new Promise(r => { window.__permiso = true; const l = [...window.__ctx].map(c => c.getExtension('WEBGL_lose_context')); window.__permiso = false; l.forEach(x => x.loseContext()); setTimeout(() => { l.forEach(x => x.restoreContext()); r(); }, ms); }), ms);

test('garaje: por mucho que se abra y se cambie el color, un solo contexto WebGL además del mapa y ninguno se suelta', async () => {
  const init = ESPIA + ajustes({ style: 'normal', calidad: 'auto' }), app = await open({ init }); await app.fix(); const p = app.page, escaparate = async () => variedad(app, await p.locator('#gL').boundingBox());
  for (let i = 0; i < 3; i++) {
    await p.click('#menuB'); await p.click('#mVeh'); await p.waitForSelector('#gL'); for (const c of ['Rojo', 'Amarillo', 'Blanco']) await p.locator(`.gCol button[aria-label="${c}"]`).click();
    await p.locator('.gMod button').nth(i + 1).click(); await p.waitForTimeout(150); assert.ok(await escaparate() > 12, `vez ${i + 1}: el escaparate se queda vacío al cambiar`); await p.click('#shX'); await p.waitForTimeout(150);
  }
  assert.deepEqual(await p.evaluate(() => [window.__ctx.size, window.__suelta, [...window.__ctx].some(c => c.isContextLost())]), [2, 0, false]); assert.deepEqual(app.realErrors(), []); await app.close();
});

test('si Android retira la tarjeta gráfica, al volver se ve todo como antes: calles, edificios, ruta, vehículo y garaje', async () => {
  const app = await open({ init: ESPIA + ajustes({ style: 'normal', calidad: 'media' }) }), p = app.page, pts = lib.resample(lib.coordsOf('car'), 15); await app.fix({ lat: pts[0].lat, lng: pts[0].lng, speed: 0, heading: 0 }); await lib.searchAndPick(app); await p.click('#pGo'); await p.waitForSelector('#go'); await p.waitForTimeout(900); await listo(app);
  const foto = async () => (await p.screenshot()).toString('base64'), dif = (a, b) => p.evaluate(async ([a, b]) => { const px = async s => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; }, x = await px(a), y = await px(b); let n = 0; for (let k = 0; k < x.length; k += 4) if (Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2]) > 60) n++; return n / (x.length / 4); }, [a, b]);
  const antes = await foto(); await apagon(app); assert.ok(await lib.until(() => p.evaluate(() => window.__map.m.isStyleLoaded() && !!window.__map.m.getLayer('rv-ciudad')), 8000), 'el mapa no vuelve'); await listo(app); await p.waitForTimeout(900);
  const d = await dif(antes, await foto()); await app.shot('10-apagon'); assert.ok(d < .02, `cambia el ${(d * 100).toFixed(1)} % de la pantalla`);
  assert.equal(await p.evaluate(() => window.__map.escena.ciudad.fallo || window.__map.escena.coche.fallo || null), null);
  await p.click('#cx'); await p.click('#menuB'); await p.click('#mVeh'); await p.waitForSelector('#gL'); const c = await p.locator('#gL').boundingBox(); await apagon(app, 600); assert.ok(await variedad(app, c) > 12, 'el escaparate se borra'); await p.waitForTimeout(400);
  await p.locator('.gMod button', { hasText: 'Moto' }).click(); await p.locator('.gCol button[aria-label="Rojo"]').click(); await p.waitForTimeout(300); assert.ok(await variedad(app, c) > 12, 'el escaparate no se recupera'); assert.ok(await p.evaluate(() => [...document.querySelectorAll('.gMod img')].every(i => i.src.length > 2000)));
  assert.deepEqual(app.log.pageErrors, []); await app.close();
});

/* movil/RvTelefono.java: window.RvSeguro solo existe en la app de Android */
const seguro = mal => `window.RvSeguro = { _mal: ${mal}, notas: [], mal() { return this._mal; }, probando(b) { this.notas.push(b); }, olvidar() { this._mal = false; this.notas.push('olvidar'); } };`;
const notas = app => app.page.evaluate(() => window.RvSeguro.notas.join());

test('seguro contra cierres: se deja la marca antes de estrenar los gráficos 3D y se quita cuando llevan unos segundos bien', async () => {
  const app = await open({ init: seguro(false) + ajustes({ style: 'normal', calidad: 'baja' }) }); await app.fix(); await listo(app); assert.equal(await notas(app), 'true');
  assert.ok(await lib.until(async () => await notas(app) === 'true,false', 14000), await notas(app)); await app.page.click('#layB'); await app.page.click('[data-cal=media]'); await listo(app); assert.equal(await notas(app), 'true,false', 'solo la primera vez'); assert.deepEqual(app.realErrors(), []); await app.close();
});

test('si los gráficos 3D cerraron la app, abre con los sencillos y lo dice; desde Capas se vuelven a probar', async () => {
  const app = await open({ init: seguro(true) + ajustes({ style: 'normal', calidad: 'auto' }) }), p = app.page, capas = () => p.evaluate(() => ['rv-3d', 'rv-ciudad', 'rv-vehiculo'].map(id => !!window.__map.m.getLayer(id)).join()); await app.fix();
  assert.ok(await lib.until(async () => await capas() === 'true,false,false', 8000), await capas()); assert.equal(await p.evaluate(() => document.body.classList.contains('v3d')), false, 'se ve la flecha'); assert.equal(await notas(app), ''); assert.match(await p.locator('#toast').innerText(), /más sencillos/);
  await p.click('#layB'); assert.match(await p.locator('#calP').innerText(), /volver a probarlos/); await p.click('[data-cal=media]'); assert.ok(await lib.until(async () => await capas() === 'false,true,true', 8000), await capas()); assert.equal(await listo(app), true);
  assert.equal(await notas(app), 'olvidar,true'); assert.equal(await p.evaluate(() => document.body.classList.contains('v3d')), true); assert.doesNotMatch(await p.locator('#calP').innerText(), /sencillos/); assert.deepEqual(app.realErrors(), []); await app.close();
});

test('tocar tu vehículo en el mapa abre el garaje; tocar en otro sitio, no', async () => {
  const app = await open(); await app.fix(); await listo(app); const c = await app.page.evaluate(() => { const a = window.__map.escena.coche.a, q = window.__map.m.project([a.lng, a.lat]); return { x: q.x, y: q.y }; });
  await app.page.mouse.click(c.x + 110, c.y + 90); await app.page.waitForTimeout(400); assert.equal(await app.page.locator('#gL').count(), 0);
  await app.page.mouse.click(c.x, c.y); await app.page.waitForSelector('#gL', { timeout: 4000 }); await app.close();
});

test('calidad gráfica: se elige en Capas, se guarda y cambia lo que se dibuja', async () => {
  const app = await open(); await app.fix(); await listo(app); const p = app.page, w = () => p.evaluate(() => window.__map.m.getCanvas().width);
  await p.click('#layB'); await p.click('[data-cal=baja]'); await p.waitForTimeout(300); assert.equal((await app.ls('settings')).calidad, 'baja'); assert.equal(await listo(app), true);
  const b = await p.evaluate(() => { const c = window.__map.escena.ciudad; return { nivel: c.nivel, sombras: c.sombras, arb: [...c.T.values()].reduce((a, t) => a + (t.nArb ? t.nArb[0] + t.nArb[1] : 0), 0) }; }); assert.deepEqual(b, { nivel: 'baja', sombras: false, arb: 0 });
  await p.click('[data-cal=alta]'); await p.waitForTimeout(300); assert.equal(await listo(app), true); assert.ok(await p.evaluate(() => { const c = window.__map.escena.ciudad; return c.sombras && [...c.T.values()].some(t => t.nArb && t.nArb[0] > 0); }), 'en alta hay sombras y árboles'); assert.ok(await w() >= 412);
  assert.deepEqual(app.realErrors(), []); await app.close();
});

test('en ruta: calle despejada por delante, flecha en el giro, intermitente y todo limpio al salir', async () => {
  const app = await open(); const pts = lib.resample(lib.coordsOf('car'), 15); await app.fix({ lat: pts[44].lat, lng: pts[44].lng, speed: 0, heading: pts[44].heading });
  await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.drive(pts.slice(44, 59), { speed: 9, ms: 120 }); await app.page.waitForTimeout(600); await listo(app);
  const v = await app.page.evaluate(() => { const e = window.__map.escena, s = window.__map.m.getSource('rv-giro'); return { camino: e.ciudad.camino && e.ciudad.camino.length, seg: e.ciudad.seg && e.ciudad.seg.k, inter: e.coche.inter, giro: s && s._data.features.length }; });
  assert.ok(v.camino >= 2 && v.camino <= 7, 'tramo por delante: ' + JSON.stringify(v)); assert.ok(v.seg >= 1); assert.equal(v.inter, 'izq', 'a 30 m del giro a la izquierda'); assert.equal(v.giro, 2, 'flecha: línea y punta');
  const o = await orden(app), ruta = o.filter(x => /^rvl\d+$/.test(x)); assert.ok(ruta.length && ruta.every(x => o.indexOf(x) < o.indexOf('rv-ciudad')), 'la ruta va por el suelo'); assert.ok(o.indexOf('rv-signs') > o.indexOf('t-rio') && o.indexOf('rv-signs') < o.indexOf('rv-vehiculo'));
  assert.ok(await variedad(app, { x: 40, y: 260, width: 300, height: 200 }) > 15); await app.shot('10-ruta');
  await app.page.click('#nEnd'); await app.page.waitForTimeout(500); const f = await app.page.evaluate(() => { const e = window.__map.escena, s = window.__map.m.getSource('rv-giro'); return [e.ciudad.camino, e.coche.inter, s ? s._data.features.length : 0]; }); assert.deepEqual(f, [null, null, 0]);
  assert.deepEqual(app.realErrors(), []); await app.close();
});

test('satélite en ruta: el vehículo, la flecha y las señales quedan por encima de la ruta', async () => {
  const app = await open({ settings: { style: 'satelite' } }); const pts = lib.resample(lib.coordsOf('car'), 15); await app.fix({ lat: pts[44].lat, lng: pts[44].lng, speed: 0, heading: pts[44].heading });
  await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)'); await app.drive(pts.slice(44, 48), { speed: 9, ms: 120 }); await app.page.waitForTimeout(500);
  const o = await orden(app), ruta = Math.max(...o.map((x, i) => /^rvl\d+[agf]?$/.test(x) ? i : -1)); for (const id of ['rv-giro-l', 'rv-signs', 'rv-vehiculo']) assert.ok(o.indexOf(id) > ruta, id + ' tapado por la ruta: ' + o.join(' ')); assert.ok(!o.includes('rv-ciudad')); await app.close();
});

test('en bici y a pie el vehículo cambia solo y al terminar vuelve el tuyo', async () => {
  const app = await open({ settings: { vehiculo: { modelo: 'suv' } } }); await app.fix(); const m = () => app.page.evaluate(() => window.__map.escena.coche.op.modelo); assert.equal(await m(), 'suv');
  for (const [modo, modelo] of [['bike', 'bici'], ['foot', 'peaton']]) { await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.click(`[data-m=${modo}]`); await app.page.waitForTimeout(500); await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)'); assert.equal(await m(), modelo); await app.page.click('#nEnd'); await app.page.waitForTimeout(400); assert.equal(await m(), 'suv'); }
  assert.deepEqual(app.realErrors(), []); await app.close();
});

test('el mapa se sigue viendo detrás del menú y del garaje (en vertical y en horizontal)', async () => {
  for (const [w, h, zona] of [[412, 860, { x: 20, y: 150, width: 260, height: 40 }], [860, 412, { x: 470, y: 60, width: 250, height: 250 }]]) {
    const app = await open({ viewport: { width: w, height: h } }); await app.fix(); await listo(app); await app.page.click('#menuB'); await app.page.waitForTimeout(600); assert.ok(await variedad(app, zona) > 12, `${w}×${h}: mapa en blanco con el menú`);
    await app.page.click('#mVeh'); await app.page.waitForSelector('#gL'); await app.page.waitForTimeout(500); assert.ok(await variedad(app, zona) > 12, `${w}×${h}: mapa en blanco con el garaje`); await app.close();
  }
});
