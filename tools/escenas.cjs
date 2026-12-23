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
  await app.fix({ ...SOL, speed: 0, heading: 28 });
  await cam(app, extra.cam || { center: [-3.7038, 40.4168], zoom: 16.6, pitch: 58, bearing: 28 });
  await settle(app); return app;
};
const nav = (scheme, extra = {}) => async ({ open }) => {
  const app = await open({ scheme, ...extra });
  await app.fix({ lat: route[0].lat, lng: route[0].lng, speed: 0, heading: 0 });
  await lib.searchAndPick(app); await app.page.click('#pGo'); await app.page.waitForSelector('#go'); await app.page.waitForTimeout(800);
  if (extra.plan) { await settle(app); return app; }
  await app.page.click('#go'); await app.page.waitForSelector('#navTop:not(.hide)');
  await app.drive(lib.resample(route, 15).slice(0, extra.puntos || 14), { speed: 12, ms: 350 });
  await app.page.waitForTimeout(1500); await settle(app); return app;
};
S['mapa-dia'] = mapa('light');
S['mapa-noche'] = mapa('dark');
S['nav-dia'] = nav('light');
S['nav-noche'] = nav('dark');
S['nav-horizontal'] = nav('light', { viewport: { width: 860, height: 412 } });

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
      log.push(`[${n}] ok ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { log.push(`[${n}] FALLO ${e.message.split('\n')[0]}`); try { await app.page.screenshot({ path: path.join(OUT, n + '-fallo.png') }); } catch {} }
    if (app) {
      for (const e of [...new Set([...app.log.pageErrors.map(x => 'PAGEERROR ' + x), ...app.log.errors, ...app.log.warnings, ...app.log.other.filter(x => /^RV/.test(x))])].slice(0, 25)) log.push(`   ${e.slice(0, 260)}`);
      if (app.log.failed.length) log.push('   red: ' + app.log.failed.slice(0, 6).join(' | '));
      await app.close();
    }
    console.log(log.filter(l => l.startsWith('[')).pop());
  }
  await browser.close(); await srv.close();
  fs.writeFileSync(path.join(OUT, 'registro.txt'), log.join('\n') + '\n');
})();
