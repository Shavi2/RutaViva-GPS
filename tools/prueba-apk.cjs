// TEMPORAL: maneja la app instalada en un Android virtual, desde dentro de su WebView, y guarda fotos de la pantalla del teléfono
const { _android } = require('playwright'); const fs = require('fs'), { execSync } = require('child_process');
const OUT = process.env.OUT, log = [], di = t => { log.push(t); console.log(t); };
(async () => {
  const [d] = await _android.devices(); if (!d) { console.log('No hay ningún Android conectado'); return; } d.setDefaultTimeout(90000);
  const adb = (c, o) => execSync('timeout 60 adb ' + c, { maxBuffer: 9e7, ...o }), geo = (lat, lng) => adb(`emu geo fix ${lng} ${lat}`), foto = async n => fs.writeFileSync(`${OUT}/${n}.png`, adb('exec-out screencap -p'));
  try {
    geo(40.4168, -3.7038); adb('shell am start -W -n com.rutaviva.app/.MainActivity'); const p = await (await d.webView({ pkg: 'com.rutaviva.app' })).page();
    p.on('console', m => di(`   ${m.type()}: ${m.text().slice(0, 300)}`)); p.on('pageerror', e => di('   PAGEERROR ' + e.message + ' ' + String(e.stack).slice(0, 400)));
    await p.addInitScript(() => { let L; Object.defineProperty(window, 'L', { configurable: true, get: () => L, set(v) { L = v; const f = v.map; v.map = (...a) => (window.__map = f(...a)); } }); });
    const abre = async set => { await p.evaluate(s => localStorage.setItem('rv_settings', JSON.stringify(s)), set); await p.reload(); await p.waitForFunction(() => window.__map && window.__map.ready && window.__map.escena, null, { timeout: 90000 }); for (let i = 0; i < 4; i++) { geo(40.4168 + i * 1e-5, -3.7038); await p.waitForTimeout(900); } };
    const listo = async n => { const t = Date.now(), ok = await p.evaluate(() => window.__map.escena.listo(90000)); await p.waitForTimeout(1500); di(`[${n}] ciudad lista=${ok} en ${Date.now() - t} ms ` + await p.evaluate(() => { const e = window.__map.escena, c = e.ciudad, g = window.__map.m.painter.context.gl, x = g.getExtension('WEBGL_debug_renderer_info'); return JSON.stringify({ nivel: e.nivel, fallo: c.fallo && String(c.fallo), teselas: c.T.size, edificios: [...c.T.values()].reduce((a, t) => a + (t.nEdif || 0), 0), gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), v3d: document.body.classList.contains('v3d'), tam: [innerWidth, innerHeight, devicePixelRatio], ua: navigator.userAgent }); })); await foto(n); };
    await abre({ style: 'normal' }); await listo('2-automatico');
    await abre({ style: 'normal', calidad: 'alta' }); await listo('3-alta');
    await p.evaluate(() => document.querySelector('#menuB').click()); await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('#mVeh').click()); await p.waitForTimeout(2500); await foto('4-garaje');
    await p.evaluate(() => [...document.querySelectorAll('.gMod button')].find(b => /Deportivo/.test(b.textContent)).click()); await p.waitForTimeout(800); await p.evaluate(() => document.querySelector('[data-color="#f5b70a"]').click()); await p.waitForTimeout(800); await foto('5-garaje-deportivo'); await p.evaluate(() => document.querySelector('#shX').click());
    await abre({ style: 'oscuro', calidad: 'alta', vehiculo: { modelo: 'deportivo', color: '#f5b70a' } }); await listo('6-noche');
    await p.evaluate(() => window.__map.fire('contextmenu', { latlng: { lat: 40.4193, lng: -3.6931 } })); await p.waitForSelector('#pGo', { timeout: 30000 }); await p.evaluate(() => document.querySelector('#pGo').click()); await p.waitForSelector('#simB', { timeout: 60000 }); await p.waitForTimeout(3000); await foto('7-plan');
    await p.evaluate(() => document.querySelector('#simB').click()); await p.waitForTimeout(25000); await foto('8-ruta'); di('[8-ruta] ' + await p.evaluate(() => document.querySelector('#nDist').textContent + ' · ' + document.querySelector('#nText').textContent));
    adb('shell settings put system accelerometer_rotation 0'); adb('shell settings put system user_rotation 1'); await p.waitForTimeout(12000); await foto('9-ruta-horizontal');
  } catch (e) { di('FALLO ' + (e.stack || e)); await foto('fallo').catch(() => {}); }
  fs.appendFileSync(`${OUT}/registro.txt`, '\n--- manejo ---\n' + log.join('\n') + '\n'); await d.close();
})();
