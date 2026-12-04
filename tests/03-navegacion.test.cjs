// Navegación conduciendo con GPS falso: instrucciones, voz, señales, velocidad/límite, desvío, orientación, compartir llegada
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./lib.cjs');
const { until, coordsOf, resample } = lib;
let srv, browser;
before(async () => { srv = await lib.startServer(); browser = await lib.launch(); });
after(async () => { await browser.close(); await srv.close(); });
const route = coordsOf('car');
const start = { lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 };

async function startNavCar(opt = {}) {
  const app = await lib.openApp(browser, srv.url, opt);
  await app.fix(start); await lib.searchAndPick(app);
  await app.page.click('#pNow'); await app.page.waitForSelector('#navTop:not(.hide)');
  return app;
}

test('conducir toda la ruta: instrucciones, avisos de voz en orden, progreso, llegada', { timeout: 90000 }, async () => {
  const app = await startNavCar();
  const pts = resample(route, 20); const seen = new Set(); let maxPct = 0;
  const arrived = await app.drive(pts, { speed: 14, ms: 35, until: async () => {
    seen.add(await app.text('#nText')); maxPct = Math.max(maxPct, parseFloat(await app.page.$eval('#nProg', e => e.style.width || '0')));
    return !await app.visible('#navTop'); } });
  await app.geo({ ...route.at(-1), speed: 3, heading: 0 }); await app.page.waitForTimeout(300);
  const sp = await app.spoken();
  assert.ok(!await app.visible('#navTop'), 'navegación terminada al llegar');
  assert.ok(sp.some(s => /^Has llegado a tu destino/.test(s)), 'dice "Has llegado": ' + sp.slice(-3));
  assert.ok(seen.size >= 9, 'instrucciones mostradas: ' + seen.size);
  assert.ok(maxPct > 85, 'barra de progreso llegó a ' + maxPct);
  const ahora = sp.filter(s => /^Ahora, /.test(s)).length; assert.ok(ahora >= 7, 'avisos "Ahora": ' + ahora);
  assert.ok(sp.some(s => /^En [23]\d0 metros, /.test(s)), 'aviso a 300 m: ' + sp.filter(s => /^En /.test(s)).join(' | '));
  sp.forEach((s, i) => { if (i) assert.notEqual(s, sp[i - 1], 'frase repetida seguida: ' + s); });
  assert.deepEqual(app.realErrors(), []);
  await app.close();
});

test('señales en la ruta: semáforo, radar con límite, stop y paso a nivel por voz; pasos de peatones desactivados por defecto', { timeout: 90000 }, async () => {
  const app = await startNavCar();
  const pts = resample(route, 20); let pill = new Set();
  await app.drive(pts, { speed: 14, ms: 30, until: async () => { if (await app.visible('#signP')) pill.add((await app.text('#signP')).replace(/\d+( m| km)$/, '').trim()); return !await app.visible('#navTop'); } });
  const sp = (await app.spoken()).join(' | ');
  assert.match(sp, /Semáforo a \d+ metros/); assert.match(sp, /Radar fijo a \d+ metros, límite 50/);
  assert.match(sp, /Stop a \d+ metros/); assert.match(sp, /Paso a nivel a \d+ metros/);
  assert.doesNotMatch(sp, /Paso de peatones/);
  assert.ok(pill.size >= 3, 'la píldora de señal mostró: ' + [...pill].join(' / '));
  assert.ok(app.log.overpass.some(o => /traffic_signals\|stop/.test(o.q)), 'consultó señales a Overpass');
  await app.close();
});

test('velocidad y límite: muestra km/h, límite 50, pone rojo y avisa por voz una sola vez por minuto', { timeout: 60000 }, async () => {
  const app = await startNavCar({ net: { limit: 50, noSigns: true } });
  await app.drive(resample(route, 20).slice(0, 12), { speed: 20, ms: 120 });
  await until(async () => (await app.text('#lim')) === '50', 5000);
  assert.equal(await app.text('#kmhV'), '72'); assert.equal(await app.text('#lim'), '50');
  assert.ok(await app.page.locator('#kmh.over').count(), 'velocímetro en rojo');
  const sp = await app.spoken();
  assert.ok(sp.includes('Límite de velocidad, 50'), 'avisa del límite'); assert.equal(sp.filter(s => /^Atención, vas a 72/.test(s)).length, 1, 'aviso de exceso 1 vez: ' + sp.filter(s => /Atención/.test(s)));
  const nl = app.log.overpass.filter(o => /around:18/.test(o.q)).length; assert.ok(nl <= 4, 'peticiones de límite a Overpass en ~240 m: ' + nl);
  await app.shot('03-nav-limite'); await app.close();
});

test('velocímetro fuera de navegación: oculto parado, visible a partir de 5 km/h', async () => {
  const app = await lib.openApp(browser, srv.url); await app.fix({ ...start, speed: 0 });
  assert.ok(!await app.visible('#speed'));
  await app.geo({ lat: start.lat + 0.0001, lng: start.lng, speed: 10, heading: 0 }); await app.page.waitForTimeout(200);
  assert.ok(await app.visible('#speed')); assert.equal(await app.text('#kmhV'), '36'); await app.close();
});

test('desvío: alejarse de la ruta recalcula (tras 8 s) desde la posición actual y avisa por voz', { timeout: 40000 }, async () => {
  const app = await startNavCar(); const before = app.log.osrm.length;
  await app.page.waitForTimeout(8300);
  const off = { lat: route[3].lat + 0.003, lng: route[3].lng + 0.003 };
  for (let i = 0; i < 5; i++) { await app.geo({ ...off, speed: 10, heading: 90 }); await app.page.waitForTimeout(150); }
  assert.ok(await until(() => app.log.osrm.length > before, 4000), 'no pidió una ruta nueva');
  assert.ok((await app.spoken()).includes('Recalculando ruta'));
  assert.ok(app.log.osrm.at(-1).url.includes(off.lng.toFixed(3).slice(0, 6)), 'la ruta nueva sale de la posición actual: ' + app.log.osrm.at(-1).url);
  await app.close();
});

test('desvío con la red caída: avisa "No se pudo recalcular" y la navegación sigue activa', { timeout: 40000 }, async () => {
  const app = await startNavCar(); await app.page.waitForTimeout(8300); app.net.routeFail = 'abort';
  const off = { lat: route[3].lat + 0.003, lng: route[3].lng + 0.003 };
  for (let i = 0; i < 5; i++) { await app.geo({ ...off, speed: 10, heading: 90 }); await app.page.waitForTimeout(150); }
  await app.page.waitForFunction(() => /No se pudo recalcular/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 });
  assert.ok(await app.visible('#navTop')); const nText = await app.text('#nText');
  assert.doesNotMatch(nText, /Recalculando/, 'el texto "Recalculando…" se queda pegado tras el fallo: ' + nText);
  await app.close();
});

test('botón de voz: silencia y reactiva; en silencio no se habla', async () => {
  const app = await startNavCar(); await app.page.waitForTimeout(600); await app.clearSpoken();
  await app.page.click('#nVoice'); assert.match(await app.text('#toast'), /Voz silenciada/);
  await app.drive(resample(route, 20).slice(5, 25), { speed: 14, ms: 30 });
  assert.deepEqual(await app.spoken(), []);
  assert.equal((await app.ls('settings')).voice, false);
  await app.page.click('#nVoice'); assert.match(await app.text('#toast'), /Voz activada/); await app.close();
});

test('terminar navegación (X): vuelve a la búsqueda y limpia la ruta del mapa', async () => {
  const app = await startNavCar();
  await app.page.click('#nEnd'); assert.match(await app.text('#toast'), /Navegación terminada/);
  assert.ok(await app.visible('#top')); assert.ok(!await app.visible('#navBot'));
  const lines = await app.page.evaluate(() => [...window.__map.lines.keys()].filter(k => { const l = window.__map.m.getLayer(k); return l && l.type === 'line'; }).length); // el círculo de precisión (L.circle, P2-09) es una capa 'fill', no cuenta
  assert.equal(lines, 1, 'solo queda el trazo de grabación'); await app.close();
});

test('compartir llegada: usa navigator.share con hora de llegada y enlace OSM', async () => {
  const app = await startNavCar(); await app.page.click('#nShare');
  const sh = await until(() => app.page.evaluate(() => window.__shares.length), 2000);
  assert.ok(sh); const d = await app.page.evaluate(() => window.__shares[0]);
  assert.match(d.text, /Voy de camino a Atocha\. Llego sobre las \d\d:\d\d/); assert.match(d.url, /openstreetmap\.org\/\?mlat=40\.4/); await app.close();
});

test('arrastrar el mapa en ruta muestra Recentrar y deja de seguir; Recentrar vuelve a seguir', async () => {
  const app = await startNavCar(); await app.drive(resample(route, 20).slice(0, 6), { speed: 14, ms: 100 });
  await app.page.mouse.move(200, 400); await app.page.mouse.down(); await app.page.mouse.move(120, 300, { steps: 6 }); await app.page.mouse.up();
  await app.page.waitForSelector('#recenter:not(.hide)', { timeout: 3000 });
  await app.page.waitForTimeout(1500); const c1 = await app.page.evaluate(() => window.__map.getCenter());
  await app.geo({ ...route[10], speed: 14, heading: 30 }); await app.page.waitForTimeout(1500);
  const c2 = await app.page.evaluate(() => window.__map.getCenter()); assert.deepEqual(c1.lat.toFixed(4), c2.lat.toFixed(4), 'el mapa no debe moverse solo');
  await app.shot('03-nav-recentrar');
  await app.page.click('#recenter'); await app.page.waitForSelector('#recenter.hide', { state: 'attached' }); await app.close();
});

for (const [name, w, h] of [['vertical-412x860', 412, 860], ['horizontal-860x412', 860, 412], ['pequeno-360x640', 360, 640]]) {
  test(`navegación ${name}: paneles sin solaparse entre sí`, { timeout: 40000 }, async () => {
    const app = await startNavCar({ viewport: { width: w, height: h } });
    await app.drive(resample(route, 20).slice(0, 10), { speed: 14, ms: 80 });
    // fuerza la píldora "Después" y la de señal visibles para el peor caso
    await app.page.waitForTimeout(500);
    const boxes = await app.page.evaluate(() => ['#navTop', '#navBot', '#speed', '#fabs', '#recenter'].map(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return { s, hide: e.classList.contains('hide'), l: r.left, t: r.top, r: r.right, b: r.bottom }; }).filter(x => !x.hide && x.r > x.l));
    const hit = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.l < b.r - 2 && b.l < a.r - 2 && a.t < b.b - 2 && b.t < a.b - 2) hit.push(a.s + ' x ' + b.s); }
    await app.shot('03-nav-' + name);
    assert.deepEqual(hit, [], 'solapes en ' + name + ': ' + JSON.stringify(boxes.map(b => [b.s, Math.round(b.l), Math.round(b.t), Math.round(b.r), Math.round(b.b)])));
    await app.close();
  });
}

test('girar el móvil durante la navegación: el panel pasa a columna izquierda y vuelve', async () => {
  const app = await startNavCar(); const W = async () => app.page.$eval('#navTop', e => Math.round(e.getBoundingClientRect().width));
  const wp = await W(); await app.page.setViewportSize({ width: 860, height: 412 }); await app.page.waitForTimeout(500);
  assert.equal(await W(), 300, 'en horizontal el panel mide 300 px'); await app.shot('03-giro-horizontal');
  await app.page.setViewportSize({ width: 412, height: 860 }); await app.page.waitForTimeout(500);
  assert.equal(await W(), wp); assert.deepEqual(app.realErrors(), []); await app.close();
});
