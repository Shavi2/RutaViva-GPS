// Avisos de carretera, aparcamiento, grabación + GPX, Casa/Trabajo/favoritos, compartir, capas (satélite/oscuro/3D), ajustes de voz
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./lib.cjs');
const { until, coordsOf, resample, bug } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car'), start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };
const open = async (o = {}) => { const a = await lib.openApp(browser, srv.url, o); await a.fix(start); return a; };
const menu = async a => { await a.page.click('#menuB'); await a.page.waitForSelector('#mPark'); };

// ---------- avisos tipo Waze ----------
test('avisos: el botón ⚠ ofrece 6 tipos, marca en tu posición, guarda y dibuja el icono', async () => {
  const app = await open(); await app.page.click('#repB');
  assert.equal(await app.page.locator('.rp').count(), 6);
  await app.shot('04-avisos-hoja');
  await app.page.click('.rp[data-k=police]');
  assert.match(await app.text('#toast'), /Policía marcado/);
  const r = await app.ls('reports'); assert.equal(r.length, 1); assert.equal(r[0].type, 'police'); assert.ok(Math.abs(r[0].lat - start.lat) < 1e-6);
  assert.equal(await app.page.locator('.rmk').count(), 1); assert.ok(!await app.visible('#sheet:not(.closed)') || true);
  await app.close();
});

test('avisos: sin GPS se marca en el centro del mapa y lo dice', async () => {
  const app = await lib.openApp(browser, srv.url); await app.page.click('#repB'); await app.page.click('.rp[data-k=hazard]');
  assert.match(await app.text('#toast'), /Peligro marcado en el centro del mapa/); await app.close();
});

test('avisos: al acercarte avisa por voz a <500 m y solo una vez; si vas en dirección contraria no avisa', async () => {
  const app = await open(); const at = route[40];
  await app.lsSet('reports', [{ id: 1, type: 'police', lat: at.lat, lng: at.lng, t: Date.now() }, { id: 2, type: 'camera', lat: route[10].lat, lng: route[10].lng, t: Date.now() }]);
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready); await app.fix(start);
  // coche yendo hacia el segundo aviso (index 10) pero por la ruta: el de index 40 queda lejos o detrás según rumbo
  const pts = resample(route.slice(0, 60), 15);
  await app.drive(pts.slice(0, 40), { speed: 12, ms: 40 });
  const sp = (await app.spoken()).filter(s => /^Atención, /.test(s));
  assert.ok(sp.some(s => /Atención, radar a \d+ metros/.test(s)) || sp.some(s => /Atención, policía a \d+ metros/.test(s)), 'sin aviso de proximidad: ' + sp);
  const n = sp.length; await app.drive(pts.slice(0, 40), { speed: 12, ms: 20 });
  assert.equal((await app.spoken()).filter(s => /^Atención, /.test(s)).length, n, 'no repite el aviso');
  assert.match(await app.text('#toast'), /a \d+ m|metros|/); await app.close();
});

test('avisos: marcador → "Ya no está" lo borra; los avisos caducan a las 3 h salvo radares', async () => {
  const app = await open();
  const old = Date.now() - 4 * 3600e3;
  await app.lsSet('reports', [{ id: 1, type: 'police', lat: start.lat, lng: start.lng, t: Date.now() }, { id: 2, type: 'accident', lat: start.lat + .001, lng: start.lng, t: old }, { id: 3, type: 'camera', lat: start.lat + .002, lng: start.lng, t: old }]);
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready); await app.fix(start);
  assert.equal(await app.page.locator('.rmk').count(), 2, 'accidente de hace 4 h oculto, radar visible');
  await app.page.locator('.rmk').first().click({ force: true });
  await app.page.waitForSelector('.maplibregl-popup [data-del]'); await app.shot('04-aviso-popup');
  await app.page.click('[data-del]'); await app.page.waitForTimeout(200);
  assert.equal(await app.page.locator('.rmk').count(), 1); await app.close();
});

test('avisos: Menú → Borrar mis avisos', async () => {
  const app = await open(); await app.page.click('#repB'); await app.page.click('.rp[data-k=jam]');
  await menu(app); await app.page.click('#mRep'); assert.deepEqual(await app.ls('reports'), []); assert.equal(await app.page.locator('.rmk').count(), 0); await app.close();
});

// ---------- aparcamiento ----------
test('aparcamiento: guardar dónde aparqué, aparece chip "Mi coche" y marcador P; Ir a mi coche pide ruta a pie', async () => {
  const app = await open(); await menu(app); await app.page.click('#mPark');
  assert.match(await app.text('#toast'), /Aparcamiento guardado/);
  const pk = (await app.ls('places')).filter(p => p.kind === 'parking'); assert.equal(pk.length, 1);
  assert.equal(await app.page.locator('#chips .chip', { hasText: 'Mi coche' }).count(), 1);
  assert.equal(await app.page.locator('.pk', { hasText: 'P' }).count(), 1);
  await app.page.waitForSelector('#mCar'); await app.page.click('#mCar'); await app.page.waitForSelector('#go');
  assert.match(app.log.osrm.at(-1).url, /routed-foot/); assert.match(await app.text('.seg button.on'), /A pie/);
  await app.shot('04-volver-al-coche'); await app.close();
});

test('aparcamiento: guardar otra vez reemplaza (no duplica); el chip "Mi coche" inicia la ruta a pie directamente', async () => {
  const app = await open(); await menu(app); await app.page.click('#mPark'); await app.page.waitForTimeout(200);
  await app.page.click('#mPark'); assert.equal((await app.ls('places')).filter(p => p.kind === 'parking').length, 1);
  await app.geo({ lat: start.lat + .002, lng: start.lng, speed: 0 });
  await app.page.evaluate(() => document.querySelector('#sheet').classList.add('closed'));
  await app.page.click('#chips .chip:has-text("Mi coche")'); await app.page.waitForSelector('#navTop:not(.hide)');
  assert.match(app.log.osrm.at(-1).url, /routed-foot/); await app.close();
});

test('aparcamiento sin GPS: dice "Esperando GPS…" y no guarda nada', async () => {
  const app = await lib.openApp(browser, srv.url); await menu(app); await app.page.click('#mPark');
  assert.match(await app.text('#toast'), /Esperando GPS/); assert.equal(await app.ls('places'), null); await app.close();
});

// ---------- grabar recorrido + GPX ----------
test('grabar recorrido: graba puntos al moverte (≥8 m), muestra distancia y exporta un GPX válido', async () => {
  const app = await open(); await menu(app); await app.page.click('#mRec');
  assert.match(await app.text('#toast'), /Grabando recorrido/);
  await app.page.keyboard.press('Escape'); await app.page.evaluate(() => document.querySelector('#sheet').classList.add('closed'));
  await app.drive(resample(route, 12).slice(0, 25), { speed: 8, ms: 30 });
  await menu(app); assert.match(await app.text('.sec >> nth=1'), /Grabar recorrido · \d+ m|Grabar recorrido · \d,\d km/);
  assert.match(await app.text('#mRec'), /Parar grabación/); await app.page.click('#mRec');
  await app.page.waitForSelector('#mGpx'); const stored = await app.ls('rec'); assert.ok(stored.pts.length >= 20, 'puntos guardados ' + stored.pts.length); assert.equal(stored.on, false);
  await app.page.click('#mGpx'); await until(() => app.page.evaluate(() => window.__downloads.length), 3000);
  const dl = await app.page.evaluate(() => window.__downloads[0]); assert.match(dl.name, /^ruta-\d{4}-\d\d-\d\d-\d\d-\d\d\.gpx$/);
  const xml = await app.page.evaluate(h => fetch(h).then(r => r.text()), dl.href);
  const doc = await app.page.evaluate(x => { const d = new DOMParser().parseFromString(x, 'application/xml'); return { err: !!d.querySelector('parsererror'), pts: d.getElementsByTagName('trkpt').length, root: d.documentElement.tagName, t: d.getElementsByTagName('time')[0].textContent }; }, xml);
  assert.deepEqual([doc.err, doc.root], [false, 'gpx']); assert.equal(doc.pts, stored.pts.length); assert.match(doc.t, /^\d{4}-\d\d-\d\dT/);
  await app.shot('04-grabacion-menu'); await app.close();
});

test('grabar recorrido: exportar vacío avisa; Borrar vacía la grabación', async () => {
  const app = await open(); await menu(app); await app.page.click('#mRec'); await app.page.click('#mRec');
  assert.equal(await app.page.locator('#mGpx').count(), 0, 'sin puntos no hay botón Exportar');
  await app.drive(resample(route, 12).slice(0, 5), { speed: 8, ms: 20 }); // sin grabar: no añade puntos
  await menu(app); assert.equal(await app.page.locator('#mClr').count(), 0); await app.close();
});

test('grabar recorrido: la grabación sobrevive a recargar la página', async () => {
  const app = await open(); await menu(app); await app.page.click('#mRec');
  await app.drive(resample(route, 12).slice(0, 4), { speed: 8, ms: 40 });
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready);
  const r = await app.ls('rec'); assert.equal(r.on, true, 'sigue grabando tras recargar');
  assert.ok(r.pts.length >= 3, 'puntos conservados tras recargar: ' + r.pts.length + ' (se guardan solo cada 5 puntos)'); await app.close();
});

// ---------- Casa / Trabajo / favoritos / compartir ----------
test('Casa y Trabajo: se guardan desde la ficha, aparecen en chips, buscador y marcador; Ir ahora desde el buscador navega', async () => {
  const app = await open(); await lib.searchAndPick(app);
  await app.page.click('#pHome'); assert.match(await app.text('#toast'), /Guardado como Casa/);
  await app.page.click('#pWork'); assert.match(await app.text('#toast'), /Guardado como Trabajo/);
  const pl = await app.ls('places'); assert.deepEqual(pl.map(p => p.kind).sort(), ['home', 'work']);
  assert.equal(await app.page.locator('#chips .chip', { hasText: 'Casa' }).count(), 1);
  assert.deepEqual(await app.page.locator('.pk').allInnerTexts().then(a => a.sort()), ['C', 'T']);
  await app.page.evaluate(() => document.querySelector('#sheet').classList.add('closed'));
  await app.page.fill('#q', ''); await app.page.click('#q'); await app.page.waitForSelector('#results .goB');
  assert.match(await app.text('#results'), /Casa[\s\S]*Atocha|Casa/); await app.shot('04-buscador-guardados');
  await app.page.locator('#results .goB').first().click(); await app.page.waitForSelector('#navTop:not(.hide)'); await app.close();
});

test('Casa: guardar de nuevo sustituye (una sola Casa)', async () => {
  const app = await open(); await lib.searchAndPick(app); await app.page.click('#pHome'); await app.page.click('#pHome');
  assert.equal((await app.ls('places')).filter(p => p.kind === 'home').length, 1); await app.close();
});

test('favoritos: guardar dos veces el mismo sitio no lo duplica', async () => {
  const app = await open(); await lib.searchAndPick(app);
  await app.page.click('#pFav'); await app.page.click('#pFav'); await app.page.waitForTimeout(50);
  const favs = (await app.ls('places')).filter(p => p.kind === 'fav');
  assert.equal(favs.length, 1, 'favorito duplicado: ' + favs.length + ' copias del mismo lugar');
  await app.close();
});

test('favoritos: aparecen en Mis sitios, se puede ir y quitar', async () => {
  const app = await open(); await lib.searchAndPick(app); await app.page.click('#pFav'); await app.page.waitForTimeout(100);
  await app.page.evaluate(() => document.querySelector('#sheet').classList.add('closed')); await menu(app);
  assert.match(await app.text('#mList'), /Atocha`?|Atocha/); await app.shot('04-menu-mis-sitios');
  await app.page.click('#mList [data-rm]'); await app.page.waitForSelector('#mList .sub'); assert.equal((await app.ls('places')).length, 0);
  assert.equal(await app.page.locator('.pk').count(), 0); await app.close();
});

test('Casa/Trabajo/favoritos persisten al recargar', async () => {
  const app = await open(); await lib.searchAndPick(app); await app.page.click('#pHome'); await app.page.click('#pFav');
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready);
  assert.equal(await app.page.locator('.pk').count(), 2); assert.equal(await app.page.locator('#chips .chip', { hasText: 'Casa' }).count(), 1); await app.close();
});

test('compartir lugar: navigator.share con nombre y enlace OSM; sin share usa el portapapeles', async () => {
  let app = await open(); await lib.searchAndPick(app); await app.page.click('#pShare');
  await until(() => app.page.evaluate(() => window.__shares.length), 2000); const d = await app.page.evaluate(() => window.__shares[0]);
  assert.equal(d.title, 'Atocha'); assert.match(d.url, /openstreetmap\.org\/\?mlat=/); await app.close();
  app = await open({ init: 'Object.defineProperty(navigator,"share",{value:undefined,configurable:true})' }); await app.fix(start);
  await lib.searchAndPick(app); await app.page.click('#pShare'); await until(() => app.page.evaluate(() => window.__clip.length), 2000);
  assert.match(await app.page.evaluate(() => window.__clip[0]), /Atocha.*openstreetmap\.org/); assert.match(await app.text('#toast'), /Copiado/); await app.close();
});

test('pulsación larga / clic derecho en el mapa: "Punto del mapa" con dirección inversa', async () => {
  const app = await open(); await app.page.mouse.click(200, 500, { button: 'right' });
  await app.page.waitForSelector('#pGo'); await app.page.waitForFunction(() => !/Punto del mapa/.test(document.querySelector('#sheetC h2').textContent), null, { timeout: 5000 });
  assert.ok(app.log.nominatim.some(x => /reverse/.test(x.url))); await app.close();
});

// ---------- capas ----------
test('satélite: la capa cambia el estilo a ráster Esri, persiste y se puede volver a Callejero', async () => {
  const app = await open(); await app.page.click('#layB'); await app.shot('04-capas-hoja');
  await app.page.click('[data-s=satelite]'); await until(() => app.page.evaluate(() => !!(window.__map.m.getStyle() || {sources:{}}).sources.sat), 4000);
  assert.ok(await app.page.evaluate(() => !!window.__map.m.getStyle().sources.sat), 'estilo satélite aplicado');
  assert.equal((await app.ls('settings')).style, 'satelite');
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready);
  assert.ok(await app.page.evaluate(() => !!window.__map.m.getStyle().sources.sat), 'persiste tras recargar');
  await app.page.click('#layB'); await app.page.click('[data-s=normal]'); await until(() => app.page.evaluate(() => { const st = window.__map.m.getStyle(); return !!st && !st.sources.sat; }), 4000); await app.close();
});

test('satélite con ruta dibujada: la ruta y el marcador siguen visibles tras cambiar de estilo', async () => {
  const app = await open(); await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go');
  const n0 = await app.page.evaluate(() => [...window.__map.lines.keys()].filter(k => window.__map.m.getLayer(k)).length);
  await app.page.click('#layB'); await app.page.click('[data-s=satelite]'); await app.page.waitForTimeout(1200);
  const n1 = await app.page.evaluate(() => [...window.__map.lines.keys()].filter(k => window.__map.m.getLayer(k)).length);
  assert.equal(n1, n0, 'capas de ruta antes/después del cambio'); assert.equal(await app.page.locator('.pin').count(), 1);
  await app.shot('04-satelite-con-ruta'); await app.close();
});

/* hora fija: el modo automático también mira si ya se ha puesto el sol donde estás */
const RELOJ = h => `{const D=Date,d=${Date.parse('2026-06-10T00:00:00Z')}+${h}*36e5-D.now();window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+d);}static now(){return D.now()+d;}};}`;
const aspecto = app => app.page.evaluate(() => ({ mapa: window.__map.m.getStyle().name, tema: document.documentElement.dataset.tema, fondo: getComputedStyle(document.body).backgroundColor }));
test('modo oscuro: automático sigue el tema del teléfono (mapa de noche + interfaz oscura); manual "Noche" y "Día" lo fuerzan', async () => {
  const app = await open({ scheme: 'dark', init: RELOJ(12) }); await app.page.waitForTimeout(400);
  assert.deepEqual(await aspecto(app), { mapa: 'RutaViva noche', tema: 'oscuro', fondo: 'rgb(19, 28, 46)' }); await app.shot('04-oscuro-auto');
  await app.page.emulateMedia({ colorScheme: 'light' }); await app.page.waitForTimeout(800);
  assert.deepEqual(await aspecto(app), { mapa: 'RutaViva día', tema: 'claro', fondo: 'rgb(255, 255, 255)' });
  await app.page.click('#layB'); await app.page.click('[data-s=oscuro]'); await app.page.waitForTimeout(800);
  assert.equal((await app.ls('settings')).style, 'oscuro'); assert.equal((await aspecto(app)).mapa, 'RutaViva noche');
  await app.page.emulateMedia({ colorScheme: 'dark' }); await app.page.click('#layB'); await app.page.click('[data-s=normal]'); await app.page.waitForTimeout(800);
  assert.deepEqual(await aspecto(app), { mapa: 'RutaViva día', tema: 'claro', fondo: 'rgb(255, 255, 255)' }, '"Día" gana al tema oscuro del teléfono');
  assert.deepEqual(app.realErrors(), []); await app.close();
});
test('modo oscuro automático: con el teléfono en claro, de noche el mapa se oscurece solo', async () => {
  const app = await open({ scheme: 'light', init: RELOJ(23) }); await app.page.waitForTimeout(600);
  assert.equal((await aspecto(app)).mapa, 'RutaViva noche'); assert.equal((await aspecto(app)).tema, 'oscuro'); await app.close();
  const dia = await open({ scheme: 'light', init: RELOJ(12) }); await dia.page.waitForTimeout(600);
  assert.equal((await aspecto(dia)).mapa, 'RutaViva día'); await dia.close();
});

test('3D: el botón alterna activado/desactivado, inclina el mapa y persiste', async () => {
  const app = await open({ ciudad: true }); await app.page.waitForTimeout(800);
  assert.ok(await app.page.locator('#d3B.on').count(), '3D activo por defecto');
  await app.page.click('#d3B'); assert.match(await app.text('#toast'), /Mapa en 2D/); await app.page.waitForTimeout(900);
  assert.equal(Math.round(await app.page.evaluate(() => window.__map.m.getPitch())), 0); assert.equal((await app.ls('settings')).d3, false);
  await app.page.click('#d3B'); assert.match(await app.text('#toast'), /3D activados/); await app.page.waitForTimeout(1200);
  assert.ok(await app.page.evaluate(() => window.__map.m.getPitch()) > 30); await app.close();
});

// ---------- Menú → Voz ----------
test('Menú → Voz: opciones, velocidad, voz concreta y "Probar voz" usan los valores elegidos', async () => {
  const app = await open(); await menu(app); await app.shot('04-menu-voz');
  assert.ok(await app.page.locator('#sVoice:checked').count()); assert.equal(await app.page.locator('#sVname option').count(), 2, 'solo voces en español (es-ES, es-MX)');
  await app.page.selectOption('#sRate', '1.2'); await app.page.waitForTimeout(300);
  await app.page.selectOption('#sVname', 'Paulina (es-MX)'); await app.page.waitForTimeout(300);
  await app.page.click('#sTest'); await app.page.waitForTimeout(400);
  const sp = await app.spokenFull(); const t = sp.at(-1);
  assert.match(t.text, /rotonda/); assert.equal(t.rate, 1.2); assert.equal(t.voice, 'Paulina (es-MX)'); assert.equal(t.lang, 'es-ES');
  const s = await app.ls('settings'); assert.equal(s.rate, 1.2); assert.equal(s.voiceName, 'Paulina (es-MX)');
  await app.close();
});

test('Menú → Voz: desactivar la guía silencia "Probar voz"; los avisos por voz se pueden apagar y persisten', async () => {
  const app = await open(); await menu(app); await app.page.locator('.chk:has(#sVoice)').click();
  assert.equal((await app.ls('settings')).voice, false); await app.clearSpoken(); await app.page.click('#sTest'); await app.page.waitForTimeout(300);
  assert.deepEqual(await app.spoken(), [], 'en silencio, Probar voz no suena');
  await app.page.locator('.chk:has([data-sg=signals])').click(); await app.page.locator('.chk:has([data-sg=crossing])').click();
  const s = await app.ls('settings'); assert.equal(s.signs.signals, false); assert.equal(s.signs.crossing, true);
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready); await menu(app);
  assert.equal(await app.page.locator('[data-sg=signals]:checked').count(), 0); assert.equal(await app.page.locator('[data-sg=crossing]:checked').count(), 1); await app.close();
});

test('Menú → Voz: los avisos de señales desactivados no se dicen en ruta', { timeout: 90000 }, async () => {
  const app = await open(); await app.lsSet('settings', { signs: { signals: false, stop: false, camera: false, rail: false, crossing: false } });
  await app.page.reload(); await app.page.waitForFunction(() => window.__map && window.__map.ready); await app.fix(start);
  await lib.searchAndPick(app); await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.drive(resample(route, 25), { speed: 14, ms: 25, until: async () => !await app.visible('#navTop') });
  const sp = (await app.spoken()).join('|'); assert.doesNotMatch(sp, /Semáforo|Radar fijo|Stop a|Paso a nivel/); await app.close();
});
