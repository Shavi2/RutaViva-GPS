// TEMPORAL: maneja la app instalada en un Android virtual, desde dentro de su WebView, y guarda fotos de la pantalla del teléfono
const { _android } = require('playwright'); const fs = require('fs'), { execSync } = require('child_process');
const OUT = process.env.OUT, log = [], di = t => { log.push(t); console.log(t); }, P = 'com.rutaviva.app', espera = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [d] = await _android.devices(); if (!d) { console.log('No hay ningún Android conectado'); return; } d.setDefaultTimeout(60000);
  const adb = (c, o) => execSync('timeout 60 adb ' + c, { maxBuffer: 9e7, ...o }), geo = (lat, lng) => adb(`emu geo fix ${lng} ${lat}`), foto = async n => fs.writeFileSync(`${OUT}/${n}.png`, adb('exec-out screencap -p'));
  const arranca = async (ms = 12000) => { geo(40.4168, -3.7038); adb(`shell am start -W -n ${P}/.MainActivity`); await espera(ms); }; let p;
  const une = async () => {
    p = await (await d.webView({ pkg: P })).page(); p.setDefaultTimeout(40000);
    p.on('console', m => { if (/error|warning/.test(m.type()) || /RVMAPERR|FALLO/.test(m.text())) di(`   ${m.type()}: ${m.text().slice(0, 260)}`); }); p.on('pageerror', e => di('   PAGEERROR ' + e.message + ' ' + String(e.stack).slice(0, 400)));
    await p.addInitScript(() => { window.__ev = []; let L; Object.defineProperty(window, 'L', { configurable: true, get: () => L, set(v) { L = v; const f = v.map; v.map = (...a) => { const m = window.__map = f(...a), c = m.m.getCanvas(); c.addEventListener('webglcontextlost', () => window.__ev.push('perdido')); c.addEventListener('webglcontextrestored', () => window.__ev.push('vuelto')); return m; }; } }); });
  };
  const paso = async (n, f) => { const t = Date.now(); try { await f(); di(`[${n}] bien, ${Math.round((Date.now() - t) / 1000)} s`); } catch (e) { di(`[${n}] FALLO ${String(e.message).split('\n').slice(0, 3).join(' ')}`); await foto('fallo-' + n).catch(() => {}); await arranca(9000).catch(() => {}); await une().catch(x => di('sin WebView: ' + x.message)); } };
  const abre = async set => { await p.evaluate(s => localStorage.setItem('rv_settings', JSON.stringify(s)), set); await p.reload(); await p.waitForFunction(() => window.__map && window.__map.ready && window.__map.escena, null, { timeout: 60000 }); for (let i = 0; i < 4; i++) { geo(40.4168 + i * 1e-5, -3.7038); await espera(700); } };
  const estado = () => p.evaluate(() => { const e = window.__map.escena, c = e.ciudad, g = window.__map.m.painter.context.gl; return JSON.stringify({ nivel: e.nivel, fallo: c.fallo && String(c.fallo), cocheFallo: e.coche.fallo && String(e.coche.fallo), edificios: [...c.T.values()].reduce((a, t) => a + (t.nEdif || 0), 0), mapaPerdido: g.isContextLost(), sucesos: window.__ev.join() }); });
  const listo = async n => { const t = Date.now(), ok = await p.evaluate(() => window.__map.escena.listo(45000)); await espera(1500); di(`   ${n}: ciudad lista=${ok} en ${Date.now() - t} ms ${await estado()}`); await foto(n); };
  await arranca(); await une();
  di('   ' + await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), x = g && g.getExtension('WEBGL_debug_renderer_info'); return JSON.stringify({ gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), tam: [innerWidth, innerHeight, devicePixelRatio], ua: navigator.userAgent.replace(/^.*?\(/, '('), barras: !!(window.Capacitor && Capacitor.Plugins.RvTelefono), seguro: window.RvSeguro ? RvSeguro.mal() : 'no está' }); }));
  await paso('dia', async () => { await abre({ style: 'normal' }); await listo('2-dia'); });
  const escaparate = () => p.evaluate(() => { const c = document.querySelector('#gL'), g = c.getContext('2d'); if (!g || c.width < 2) return 'sin lienzo'; const a = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 200) n++; return `${(400 * n / a.length).toFixed(1)} % ocupado`; });
  await paso('garaje', async () => {
    await p.evaluate(() => document.querySelector('#menuB').click()); await espera(1200); await p.evaluate(() => document.querySelector('#mVeh').click()); await espera(2500); di('   escaparate: ' + await escaparate() + ' ' + await estado()); await foto('3-garaje');
    await p.evaluate(() => [...document.querySelectorAll('.gMod button')].find(b => /Deportivo/.test(b.textContent)).click()); await espera(700); await p.evaluate(() => document.querySelector('[data-color="#f5b70a"]').click()); await espera(1500); di('   tras cambiar: ' + await escaparate() + ' ' + await estado()); await foto('4-garaje-cambiado');
    await p.evaluate(() => document.querySelector('#shX').click()); await espera(2500); di('   al cerrar: ' + await estado()); await foto('5-al-cerrar');
  });
  await paso('noche', async () => { await abre({ style: 'oscuro', calidad: 'alta', vehiculo: { modelo: 'deportivo', color: '#f5b70a' } }); await listo('6-noche'); });
  await paso('ruta', async () => {
    await p.evaluate(() => window.__map.fire('contextmenu', { latlng: { lat: 40.4193, lng: -3.6931 } })); await p.waitForSelector('#pGo', { timeout: 30000 }); await p.evaluate(() => document.querySelector('#pGo').click()); await p.waitForSelector('#simB', { timeout: 40000 }); await espera(2500); await foto('7-plan');
    await p.evaluate(() => document.querySelector('#simB').click()); await espera(20000); await foto('8-ruta'); di('   ' + await p.evaluate(() => document.querySelector('#nDist').textContent + ' · ' + document.querySelector('#nText').textContent));
    adb('shell settings put system accelerometer_rotation 0'); adb('shell settings put system user_rotation 1'); await espera(14000); await foto('9-horizontal'); adb('shell settings put system user_rotation 0'); await espera(5000);
  });
  await paso('vuelta', async () => { adb('shell input keyevent HOME'); await espera(3000); try { adb(`shell am send-trim-memory ${P} COMPLETE`); } catch (e) { di('   trim: ' + e.message.split('\n')[0]); } await espera(3000); await arranca(7000); di('   al volver: ' + await estado()); await foto('10-al-volver'); });
  await paso('apagon', async () => {
    await abre({ style: 'normal', calidad: 'media' }); await listo('11-antes'); await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); g.clear(g.COLOR_BUFFER_BIT); g.getExtension('WEBGL_lose_context').loseContext(); }); await espera(300); di('   al soltar otro contexto: ' + await estado()); await espera(6000); di('   6 s después: ' + await estado()); await foto('12-despues');
  });
  /* la app se cierra de golpe justo al estrenar los gráficos 3D: la siguiente vez tiene que abrir con los sencillos */
  await paso('seguro', async () => {
    const nota = () => { try { return String(adb(`shell run-as ${P} cat shared_prefs/rv_seguro.xml`)).replace(/\s+/g, ' ').match(/<boolean.*<\/map>/)[0]; } catch (e) { return 'sin nota'; } };
    adb(`shell am force-stop ${P}`); await espera(1000); geo(40.4168, -3.7038); adb(`shell am start -n ${P}/.MainActivity`); let v = ''; for (let i = 0; i < 60; i++) { v = nota(); if (/probando" value="true/.test(v)) break; await espera(250); }
    adb(`shell am force-stop ${P}`); di('   cerrada de golpe con la nota: ' + v); await espera(1500); await arranca(9000); await une(); di('   nota al volver: ' + nota() + ' ' + await p.evaluate(() => JSON.stringify({ mal: RvSeguro.mal(), sencillos: window.__map ? window.__map.escena.sencillos : 'sin gancho', v3d: document.body.classList.contains('v3d'), aviso: document.querySelector('#toast').textContent }))); await foto('13-sencillos');
    await p.evaluate(() => document.querySelector('#layB').click()); await espera(1500); await foto('14-capas'); await p.evaluate(() => document.querySelector('[data-cal=media]').click()); await espera(9000); await p.evaluate(() => document.querySelector('#shX').click()); await espera(1500); di('   tras elegir calidad: ' + nota() + ' ' + await p.evaluate(() => JSON.stringify({ mal: RvSeguro.mal(), v3d: document.body.classList.contains('v3d') }))); await foto('15-otra-vez-3d');
  });
  fs.appendFileSync(`${OUT}/registro.txt`, '\n--- manejo ---\n' + log.join('\n') + '\n'); await d.close();
})().catch(e => { di('FALLO GENERAL ' + (e.stack || e)); fs.appendFileSync(`${OUT}/registro.txt`, '\n--- manejo ---\n' + log.join('\n') + '\n'); process.exit(1); });
