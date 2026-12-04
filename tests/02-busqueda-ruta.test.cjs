// Búsqueda (Nominatim simulado con respuesta real), rutas coche/bici/pie, alternativas, iniciar y Simular
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./lib.cjs');
const { until } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const open = (o = {}) => lib.openApp(browser, srv.url, o);

const SUG_EMPTY = { type: 'FeatureCollection', features: [] };
if (!lib.p1('P1-01')) {
test('buscar: escribir rápido envía UNA sola petición a Nominatim (debounce) y respeta 1 petición/s', async () => {
  const app = await open(); await app.fix();
  await app.page.click('#q'); await app.page.keyboard.type('Atocha', { delay: 120 });
  await app.page.waitForTimeout(1500);
  assert.equal(app.log.nominatim.length, 1, 'peticiones: ' + app.log.nominatim.map(x => x.url).join(' | '));
  assert.match(app.log.nominatim[0].url, /accept-language=es/); assert.match(app.log.nominatim[0].url, /q=Atocha/);
  await app.close();
});

test('buscar: menos de 3 letras no consulta la red; Enter consulta de inmediato', async () => {
  const app = await open(); await app.fix();
  await app.page.fill('#q', 'At'); await app.page.waitForTimeout(900);
  assert.equal(app.log.nominatim.length, 0);
  await app.page.fill('#q', 'Atocha'); await app.page.press('#q', 'Enter');
  assert.ok(await until(() => app.log.nominatim.length >= 1, 1500));
  await app.close();
});
} else {
// P1-01: al escribir sale Photon (sin lang), Nominatim solo con Enter / fila "Buscar"
test('buscar (P1-01): escribir rápido envía UNA sola petición a Photon (debounce), sin lang y 0 a Nominatim', async () => {
  const app = await open(); await app.fix();
  await app.page.click('#q'); await app.page.keyboard.type('Atocha', { delay: 120 });
  await app.page.waitForTimeout(1500);
  assert.equal(app.log.photon.length, 1, 'peticiones a Photon: ' + app.log.photon.map(x => x.url).join(' | '));
  assert.match(app.log.photon[0].url, /^https:\/\/photon\.komoot\.io\/api\/\?/); assert.match(app.log.photon[0].url, /[?&]q=Atocha/); assert.match(app.log.photon[0].url, /limit=8/);
  assert.match(app.log.photon[0].url, /lat=40\.4\d*&lon=-3\.7\d*/, 'sesgo de proximidad con la posición');
  assert.doesNotMatch(app.log.photon[0].url, /lang=/, 'Photon responde 400 con lang=es');
  assert.equal(app.log.nominatim.length, 0, 'Nominatim solo con Enter o "Buscar": ' + app.log.nominatim.map(x => x.url).join(' | '));
  await app.close();
});

test('buscar (P1-01): con "At" no hay red; Enter genera 1 petición a Nominatim y ninguna a Photon', async () => {
  const app = await open(); await app.fix();
  await app.page.fill('#q', 'At'); await app.page.waitForTimeout(900);
  assert.equal(app.log.nominatim.length + app.log.photon.length, 0);
  await app.page.fill('#q', 'Atocha'); await app.page.press('#q', 'Enter');
  assert.ok(await until(() => app.log.nominatim.length >= 1, 2000));
  await app.page.waitForTimeout(700);
  assert.equal(app.log.nominatim.length, 1); assert.match(app.log.nominatim[0].url, /accept-language=es/); assert.match(app.log.nominatim[0].url, /q=Atocha/);
  await app.close();
});

test('buscar (P1-01): dos Enter seguidos dejan >= 1100 ms entre peticiones a Nominatim', { timeout: 20000 }, async () => {
  const app = await open(); await app.fix();
  await app.page.fill('#q', 'Atocha'); await app.page.press('#q', 'Enter'); await app.page.fill('#q', 'Atocha 43'); await app.page.press('#q', 'Enter');
  assert.ok(await until(() => app.log.nominatim.length >= 2, 6000), 'segunda petición: ' + app.log.nominatim.length);
  assert.ok(app.log.nominatim[1].t - app.log.nominatim[0].t >= 1050, 'separación ' + (app.log.nominatim[1].t - app.log.nominatim[0].t) + ' ms');
  await app.close();
});
}

test('buscar: resultados ordenados por distancia con distancia visible; el botón X limpia', async () => {
  const app = await open(); await app.fix();
  await app.page.fill('#q', 'Atocha'); await app.page.locator('#results .row[data-i]', { hasText: 'Atocha' }).first().waitFor();
  const ds = await app.page.$$eval('#results .row .d', es => es.map(e => e.textContent));
  assert.ok(ds.length >= 5, 'hay resultados'); assert.match(ds[0], /km|m$/);
  assert.ok(await app.visible('#qx'));
  await app.shot('02-busqueda-resultados');
  await app.page.click('#qx'); assert.equal(await app.page.inputValue('#q'), '');
  await app.close();
});

test('buscar: elegir un resultado abre la ficha del lugar con Ir ahora / Rutas / Guardar / Casa / Trabajo / Compartir', async () => {
  const app = await open(); await app.fix(); await lib.searchAndPick(app);
  const t = await app.text('#sheetC');
  for (const w of ['Atocha', 'Ir ahora', 'Rutas', 'Guardar', 'Casa', 'Trabajo', 'Compartir']) assert.match(t, new RegExp(w));
  assert.equal(await app.page.locator('.pin').count(), 1);
  assert.deepEqual((await app.ls('recent')).map(r => r.name), ['Atocha']);
  await app.shot('02-ficha-lugar'); await app.close();
});

test('buscar: sin resultados muestra "Sin resultados"; categoría cercana (Gasolineras) lista y ordena', async () => {
  let app = await open({ net: { searchBody: [], suggestBody: SUG_EMPTY } }); await app.fix();
  await app.page.fill('#q', 'zzzzzz'); await app.page.waitForSelector('#results:has-text("Sin resultados")'); await app.close();
  app = await open(); await app.fix();
  await app.page.click('#chips .chip >> text=Gasolineras');
  await app.page.waitForSelector('#results .row[data-i]');
  assert.match(await app.text('#results'), /Gasolinera Prueba 1/);
  assert.match(app.log.overpass[0].q, /amenity"="fuel/);
  await app.shot('02-categoria-gasolineras'); await app.close();
});

for (const [mode, label] of [['car', 'Coche'], ['bike', 'Bici'], ['foot', 'A pie']]) {
  test(`ruta ${label}: pide routed-${mode}, muestra tiempos/distancia/hora de llegada y dibuja la línea`, async () => {
    const app = await open(); await app.fix(); await lib.searchAndPick(app);
    await app.page.click('#pGo'); await app.page.waitForSelector('#go');
    if (mode !== 'car') { await app.page.click(`.seg [data-m=${mode}]`); await app.page.waitForFunction(m => document.querySelector(`.seg [data-m=${m}]`).classList.contains('on') && document.querySelector('#go'), mode); }
    assert.ok(app.log.osrm.some(x => x.url.includes('routed-' + mode)), 'URL ' + mode);
    assert.match(app.log.osrm.at(-1).url, /overview=full.*steps=true.*alternatives=true/);
    const t = await app.text('#sheetC');
    assert.match(t, /Ruta recomendada/); assert.match(t, /\d+ (min|h)/); assert.match(t, /llegada \d\d:\d\d/); assert.match(t, /km|\d m/);
    const nLines = await app.page.evaluate(() => [...window.__map.lines.keys()].filter(k => window.__map.m.getLayer(k)).length);
    assert.ok(nLines >= 3, 'líneas de ruta dibujadas: ' + nLines); // trazo grabado (vacío) + borde + principal (+ alternativa)
    if (!lib.p1('P1-02')) assert.equal(await app.page.locator('#tolls').count(), mode === 'car' ? 1 : 0, 'peajes solo en coche');
    await app.shot('02-ruta-' + mode); assert.deepEqual(app.realErrors(), []); await app.close();
  });
}

test('alternativas: el coche muestra 2 rutas, se puede cambiar de ruta y la seleccionada cambia', async () => {
  const app = await open(); await app.fix(); await lib.searchAndPick(app);
  await app.page.click('#pGo'); await app.page.waitForSelector('#go');
  assert.equal(await app.page.locator('.rt').count(), 2);
  await app.page.click('.rt[data-r="1"]');
  assert.ok(await app.page.locator('.rt[data-r="1"].on').count());
  assert.ok(await app.page.locator('.rt[data-r="0"].on').count() === 0);
  await app.close();
});

if (!lib.p1('P1-02')) test('evitar peajes: añade exclude=toll y, si el servidor lo rechaza, reintenta sin él', async () => {
  const app = await open({ net: { routeBody: (m, b, u) => /exclude=toll/.test(u) ? { code: 'InvalidValue', message: 'x' } : b } }); await app.fix();
  await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#tolls');
  await app.page.locator('.chk:has(#tolls)').click();
  await until(() => app.log.osrm.length >= 3, 4000);
  const urls = app.log.osrm.map(x => x.url);
  assert.ok(urls.some(u => /exclude=toll/.test(u)), 'pidió exclude=toll');
  assert.ok(urls.at(-1) && !/exclude=toll/.test(urls.at(-1)), 'reintento sin peajes');
  await app.page.waitForSelector('#go'); await app.close();
});
else test('sin "Evitar peajes" (P1-02): no hay #tolls/#sToll y ninguna URL de OSRM lleva exclude', async () => {
  const app = await open(); await app.fix(); await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go');
  assert.equal(await app.page.locator('#tolls').count(), 0);
  await app.page.click('#menuB'); await app.page.waitForSelector('#sVoice'); assert.equal(await app.page.locator('#sToll').count(), 0);
  assert.ok(app.log.osrm.length >= 1 && app.log.osrm.every(x => !/exclude/.test(x.url)), app.log.osrm.map(x => x.url).join(' | ')); await app.close();
});

test('carrera de modos: una respuesta tardía de Bici no pisa la hoja de A pie', async () => {
  const app = await open({ net: { delayBy: { bike: 1200, foot: 100 } } }); await app.fix(); await lib.searchAndPick(app);
  await app.page.click('#pGo'); await app.page.waitForSelector('#go');
  await app.page.click('.seg [data-m=bike]'); await app.page.waitForTimeout(100);
  await app.page.click('.seg [data-m=foot]'); await app.page.waitForTimeout(2200);
  const t = await app.text('#sheetC'); const on = await app.page.locator('.seg button.on').innerText();
  assert.match(on, /A pie/);
  const foot = lib.routeFx.foot.routes[0], bike = lib.routeFx.bike.routes[0];
  const m = t.match(/(\d+) (min|h)/); // duración mostrada
  const mins = Math.round(foot.duration / 60);
  assert.equal(+m[1], mins, `mostrando ${m[0]} en A pie; la ruta a pie dura ${mins} min y la de bici ${Math.round(bike.duration / 60)} min`);
  // tras la respuesta tardía de Bici, volver a pulsar la ruta no debe mezclar rutas de bici en el modo A pie
  await app.page.click('.rt[data-r="0"]'); await app.page.waitForTimeout(300);
  const m2 = (await app.text('#sheetC')).match(/(\d+) (min|h)/);
  assert.equal(+m2[1], mins, `tras pulsar la ruta se muestra ${m2[0]} (datos de Bici contaminando A pie)`);
  await app.close();
});

test('Iniciar: abre la navegación (panel superior/inferior, velocímetro) y dice la ruta por voz', async () => {
  const app = await open(); await app.fix(); await lib.searchAndPick(app);
  await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.click('#go');
  await app.page.waitForSelector('#navTop:not(.hide)');
  assert.ok(await app.visible('#navBot')); assert.ok(!await app.visible('#top'), 'la barra de búsqueda se oculta');
  await app.fix(); assert.ok(await app.visible('#speed'), 'velocímetro visible con el siguiente fix GPS');
  const sp = await app.spoken();
  assert.match(sp[0], /^Ruta de 3,1 kilómetros, unos \d+ minutos\. Comienza la ruta por/);
  assert.match(sp[1], /^Después, gira a la izquierda/);
  assert.match(await app.text('#nText'), /^Gira a la izquierda por /, 'muestra la primera maniobra real (no "Comienza la ruta")');
  assert.match(await app.text('#nDist'), /^\d+ m$/);
  await app.shot('02-nav-iniciar'); assert.deepEqual(app.realErrors(), []); await app.close();
});

test('Ir ahora: desde la ficha arranca la navegación directamente con la ruta recomendada', async () => {
  const app = await open(); await app.fix(); await lib.searchAndPick(app);
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  assert.equal(app.log.osrm.length, 1); await app.close();
});

test('Simular: recorre la ruta sola, cambia de instrucción, habla y llega al destino (simulación x20)', { timeout: 60000 }, async () => {
  const app = await open({ fastSim: true }); await app.fix(); await lib.searchAndPick(app);
  await app.page.click('#pGo'); await app.page.waitForSelector('#simB'); await app.page.click('#simB');
  await app.page.waitForSelector('#navTop:not(.hide)');
  assert.match(await app.text('#toast'), /Simulación/);
  const texts = new Set(); let pct = 0, sawSpeed = 0;
  const ok = await until(async () => {
    texts.add(await app.text('#nText')); pct = parseFloat(await app.page.$eval('#nProg', e => e.style.width) || '0');
    sawSpeed = Math.max(sawSpeed, +(await app.text('#kmhV')));
    return !await app.visible('#navTop');
  }, 50000, 150);
  assert.ok(ok, 'la simulación no terminó (progreso ' + pct + '%)');
  const sp = await app.spoken();
  assert.ok(texts.size >= 8, 'instrucciones distintas vistas: ' + texts.size);
  assert.ok(sp.some(s => /^En (\d+|\d,\d) (metros|kilómetros?), /.test(s)), 'avisos "En X metros"');
  assert.ok(sp.some(s => /^Ahora, /.test(s)), 'aviso "Ahora"');
  assert.ok(sp.some(s => /^Has llegado a tu destino/.test(s)), 'aviso de llegada');
  assert.ok(sawSpeed >= 45 && sawSpeed <= 55, 'velocidad simulada 14 m/s = 50 km/h; vista: ' + sawSpeed);
  assert.match(await app.text('#toast'), /Has llegado a Atocha/);
  assert.ok(await app.visible('#top'), 'vuelve la barra de búsqueda');
  assert.deepEqual(app.realErrors(), []); await app.close();
});
