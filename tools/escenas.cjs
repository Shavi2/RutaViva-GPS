// Capturas de trabajo con mapa REAL (solo para revisar el aspecto): node tools/escenas.cjs [filtro]
// Usa el arnés de tests/ (GPS falso y rutas grabadas) y guarda PNG + registro en RV_SHOTS.
const fs = require('fs'), path = require('path');
const lib = require('../tests/lib.cjs');
const { chromium } = require('playwright');
const OUT = lib.SHOTS, log = [];
const SOL = { lat: 40.4168, lng: -3.7038 };
const route = lib.coordsOf('car');
const idle = (app, ms = 20000) => app.page.evaluate(ms => new Promise(r => { const m = window.__map.m, t = setTimeout(() => r(false), ms); const ok = () => { clearTimeout(t); r(true); }; m.once('idle', ok); m.triggerRepaint(); }), ms);
const settle = async app => { const a = await idle(app); await app.page.waitForTimeout(1200); await app.page.evaluate(async () => { const e = window.__map.escena; if (e) await e.listo(40000); }); await app.page.waitForTimeout(400); return a; };
const cam = (app, c) => app.page.evaluate(c => window.__map.m.jumpTo(c), c);

const S = {};
const mapa = (scheme, extra = {}) => async ({ open }) => {
  const app = await open({ scheme, ...extra });
  await app.fix({ ...(extra.pos || SOL), speed: 0, heading: extra.cam ? extra.cam.bearing : 28 });
  if (extra.hora) await app.page.evaluate(t => window.__map.escena && window.__map.escena.hora(t), extra.hora);
  await cam(app, extra.cam || { center: [-3.7038, 40.4168], zoom: 16.6, pitch: 58, bearing: 28 });
  await settle(app); return app;
};
const nav = (scheme, extra = {}) => async ({ open }) => {
  const app = await open({ scheme, ...extra });
  const pts = lib.resample(route, 15).slice(extra.desde || 0); await app.fix({ lat: pts[0].lat, lng: pts[0].lng, speed: 0, heading: pts[0].heading });
  await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(800);
  if (extra.plan) { await settle(app); return app; }
  await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.drive(pts.slice(0, extra.puntos || 14), { speed: 12, ms: 350 });
  await app.page.waitForTimeout(1500); await settle(app); return app;
};
S['mapa-dia'] = mapa('light');
S['mapa-noche'] = mapa('dark');
S['tarragona-dia'] = mapa('light', { cam: { center: [1.2572, 41.1160], zoom: 16.3, pitch: 60, bearing: -35 }, pos: { lat: 41.1160, lng: 1.2572 } });
S['tarragona-noche'] = mapa('dark', { cam: { center: [1.2572, 41.1160], zoom: 16.3, pitch: 60, bearing: -35 }, pos: { lat: 41.1160, lng: 1.2572 } });
S['nav-dia'] = nav('light', { desde: 46, puntos: 9 });
S['nav-noche'] = nav('dark', { desde: 46, puntos: 9 });
/* solo números: cómo vienen los edificios en las teselas reales (alturas, colores por material, margen) */
S['datos'] = async ({ open }) => {
  const app = await open({ scheme: 'light' }); await app.fix({ ...SOL, speed: 0, heading: 28 });
  for (const [n, c, z] of [['madrid', [-3.7038, 40.4168], 16], ['tarragona', [1.2445, 41.1189], 16], ['montblanc', [1.1614, 41.3766], 15.5]]) {
    await cam(app, { center: c, zoom: z, pitch: 45, bearing: 0 }); await settle(app);
    await app.page.evaluate(async n => {
      const { leerTesela, construir } = await import('/ciudad-malla.js'), cu = (o, k) => { o[k] = (o[k] || 0) + 1; }, top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14).map(e => e.join(':')).join(' ');
      for (const t of window.__map.escena.ciudad.delMapa().slice(0, 3)) {
        const T = leerTesela(new Uint8Array(t.datos), ['building', 'landuse']), al = {}, co = {}, lu = {}; let x0 = 9e9, x1 = -9e9, N = 0, sin = 0, plano = 0, puntos = 0;
        for (const f of T.building ? T.building.features : []) { N++; if (f.props.hide_3d) plano++; const h = f.props.render_height; if (h === 5 || !h) sin++; cu(al, h); cu(co, f.props.colour); for (const g of f.geom) { puntos += g.length / 2; for (let i = 0; i < g.length; i += 2) { x0 = Math.min(x0, g[i]); x1 = Math.max(x1, g[i]); } } }
        for (const f of T.landuse ? T.landuse.features : []) cu(lu, f.props.class);
        const m = [.15, .3, .5, .8, 1.2].map(tol => { const t0 = performance.now(), g = construir(t.datos, { z: 14, x: t.x, y: t.y }, { tol }); let a = 0, b = 0; for (const r of g.rangos) { a += r[1] / 3; b += r[3] / 3; } return [tol, Math.round(performance.now() - t0) + 'ms', a, b, ((g.vert.byteLength + g.idx.byteLength) / 1048576).toFixed(1) + 'MB', g.nEdif].join('/'); });
        console.log('RV ' + JSON.stringify({ n, x: t.x, y: t.y, kb: Math.round(t.datos.byteLength / 1024), N, plano, sin, puntos, x0, x1, al: top(al), co: top(co), lu: top(lu), m }));
      }
    }, n);
  }
  return app;
};
S['nav-horizontal'] = nav('light', { viewport: { width: 860, height: 412 }, desde: 46, puntos: 9 });
S['nav-horizontal-noche'] = nav('dark', { viewport: { width: 860, height: 412 }, desde: 46, puntos: 9 });
S['ruta-dia'] = nav('light', { plan: true });
S['ruta-noche'] = nav('dark', { plan: true });
const PLANO = { center: [-3.6925, 40.4155], zoom: 15.4, pitch: 0, bearing: 0 }, d2 = { d3: false };
S['plano-dia'] = mapa('light', { cam: PLANO, settings: d2 });
S['plano-noche'] = mapa('dark', { cam: PLANO, settings: d2 });
S['ciudad-dia'] = mapa('light', { cam: { center: [1.23, 41.13], zoom: 12.6, pitch: 0, bearing: 0 } });
S['region-noche'] = mapa('dark', { cam: { center: [1.4, 41.4], zoom: 8.6, pitch: 0, bearing: 0 } });
S['atardecer'] = mapa('light', { hora: Date.parse('2026-06-20T18:35:00Z'), cam: { center: [-3.6936, 40.4193], zoom: 16.4, pitch: 62, bearing: -20 }, pos: { lat: 40.4193, lng: -3.6936 } });
const coche = (scheme, vehiculo, desde, extra) => nav(scheme, { settings: { vehiculo }, desde, puntos: 5, ...extra });
S['veh-deportivo'] = coche('light', { modelo: 'deportivo', color: '#f5b70a', franjas: true }, 62);
S['veh-moto'] = coche('light', { modelo: 'moto', color: '#d4141c' }, 62);
S['veh-furgoneta'] = coche('dark', { modelo: 'furgoneta', color: '#f4f5f7' }, 62);
S['garaje'] = async ({ open }) => { const app = await mapa('light')({ open }); await app.page.click('#menuB'); await app.page.click('#mVeh'); await app.page.waitForTimeout(1500); return app; };
S['baja'] = mapa('light', { settings: { calidad: 'baja' } });
S['media'] = mapa('light', { settings: { calidad: 'media' } });
S['nav-baja'] = nav('dark', { desde: 46, puntos: 9, settings: { calidad: 'baja' } });
S['nav-media'] = nav('light', { desde: 46, puntos: 9, settings: { calidad: 'media' } });
S['satelite'] = nav('light', { desde: 46, puntos: 9, settings: { style: 'satelite' } });
S['cerca'] = mapa('light', { cam: { center: [-3.7072, 40.4153], zoom: 18.3, pitch: 62, bearing: 30 }, pos: { lat: 40.4153, lng: -3.7072 } });
S['cerca-noche'] = mapa('dark', { cam: { center: [-3.7072, 40.4153], zoom: 18.3, pitch: 62, bearing: 30 }, pos: { lat: 40.4153, lng: -3.7072 } });
S['torres'] = mapa('light', { cam: { center: [-3.6880, 40.4760], zoom: 15.4, pitch: 66, bearing: 10 }, pos: { lat: 40.4735, lng: -3.6885 } });
S['autopista'] = mapa('light', { cam: { center: [1.1935, 41.1290], zoom: 16, pitch: 60, bearing: 60 }, pos: { lat: 41.1290, lng: 1.1935 } });
S['pueblo'] = mapa('light', { cam: { center: [1.1614, 41.3766], zoom: 16.4, pitch: 58, bearing: 20 }, pos: { lat: 41.3766, lng: 1.1614 } });
S['menu-noche'] = async ({ open }) => { const app = await mapa('dark')({ open }); await app.page.click('#menuB'); await app.page.waitForTimeout(1200); return app; };

(async () => {
  const filtro = process.argv[2] ? new RegExp(process.argv[2]) : null;
  const srv = await lib.startServer();
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const exe = process.env.RV_CHROME;
  const browser = await chromium.launch({ args, ...(exe ? { executablePath: exe } : {}) });
  for (const [n, f] of Object.entries(S)) {
    if (filtro && !filtro.test(n)) continue;
    const t0 = Date.now(); let app;
    try {
      app = await f({ open: o => {
        const set = Object.assign({ calidad: 'alta', style: o.scheme === 'dark' ? 'oscuro' : 'normal' }, o.settings);
        return lib.openApp(browser, srv.url, { realTiles: true, dpr: 2, init: `if(!localStorage.getItem('rv_settings'))localStorage.setItem('rv_settings',${JSON.stringify(JSON.stringify(set))})`, ...o }).then(a => (app = a));
      } });
      await app.page.screenshot({ path: path.join(OUT, n + '.png') });
      /* cuánto se dibuja en cada cuadro */
      log.push('   ' + await app.page.evaluate(() => { const c = window.__map.escena && window.__map.escena.ciudad; if (!c || !c.lista || !c.lejos) return ''; let a = 0, b = 0, t = 0, mb = 0; for (const l of c.lista) { for (const [i, d] of l.vis) { a += l.t.rangos[i][1] / 3; if (d < c.lejos[1] * (c.nivel === 'alta' ? .55 : .3)) b += l.t.rangos[i][3] / 3; } t += l.t.nArb ? l.t.nArb[0] + l.t.nArb[1] : 0; } for (const x of c.T.values()) mb += x.peso || 0; return `cuadro: nivel ${c.nivel}, ${c.lista.length} teselas, ${Math.round(a / 1000)}k triángulos + ${Math.round(b / 1000)}k de detalle, ${t} árboles, ${mb.toFixed(0)} MB, alcance ${Math.round(c.lejos[1])} m, recorte ${c.recorte.toFixed(2)}`; }));
      log.push(`[${n}] ok ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { log.push(`[${n}] FALLO ${e.message.split('\n')[0]}`); try { await app.page.screenshot({ path: path.join(OUT, n + '-fallo.png') }); } catch {} }
    if (app) {
      for (const e of [...new Set([...app.log.pageErrors.map(x => 'PAGEERROR ' + x), ...app.log.errors, ...app.log.warnings, ...app.log.other.filter(x => /^RV/.test(x))])].slice(0, 25)) log.push(`   ${e.slice(0, 900)}`);
      if (app.log.failed.length) log.push('   red: ' + app.log.failed.slice(0, 6).join(' | '));
      await app.close();
    }
    console.log(log.filter(l => l.startsWith('[')).pop());
  }
  await browser.close(); await srv.close();
  fs.writeFileSync(path.join(OUT, 'registro.txt'), log.join('\n') + '\n');
})();
