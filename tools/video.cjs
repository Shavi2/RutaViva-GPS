// TEMPORAL: graba una prueba de conducción simulada con el mapa real, cuadro a cuadro (el reloj de las animaciones avanza a mano)
const fs = require('fs'), path = require('path'), { execSync } = require('child_process'); const lib = require('../tests/lib.cjs'), { chromium } = require('playwright');
const V = '/tmp/v', OUT = lib.SHOTS, PASOS = process.env.RV_CORTA ? 3 : 12, CORTA = !!process.env.RV_CORTA; fs.mkdirSync(V, { recursive: true });
const RELOJ = `(()=>{const pn=performance.now.bind(performance),dn=Date.now.bind(Date),raf=window.requestAnimationFrame.bind(window),caf=window.cancelAnimationFrame.bind(window);let man=false,t=0,d0=0,id=1e6;const cola=new Map();
performance.now=()=>man?t:pn();Date.now=()=>man?Math.round(d0+t):dn();window.requestAnimationFrame=f=>{if(!man)return raf(f);cola.set(++id,f);return id;};window.cancelAnimationFrame=i=>{if(!cola.delete(i))caf(i);};
window.__manual=v=>{if(v&&!man){t=pn();d0=dn()-t;}man=v;if(!v){const c=[...cola.values()];cola.clear();c.forEach(f=>raf(f));}};window.__paso=ms=>{t+=ms;const c=[...cola.values()];cola.clear();for(const f of c)f(t);};
window.__dedo=(x,y)=>{let d=document.getElementById('dedoP');if(!d){d=document.createElement('div');d.id='dedoP';d.style.cssText='position:fixed;z-index:99999;width:46px;height:46px;margin:-23px;border-radius:50%;background:rgba(37,99,255,.35);border:3px solid rgba(255,255,255,.95);box-shadow:0 2px 12px rgba(0,0,0,.45);pointer-events:none';document.body.append(d);}d.style.display=x==null?'none':'block';d.style.left=x+'px';d.style.top=y+'px';};})();`;
(async () => {
  const srv = await lib.startServer(), browser = await chromium.launch({ executablePath: process.env.RV_CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const app = await lib.openApp(browser, srv.url, { ...(CORTA ? { ciudad: true, dpr: 1 } : { realTiles: true, dpr: 2 }), scheme: 'light', init: RELOJ + `if(!localStorage.getItem('rv_settings'))localStorage.setItem('rv_settings','${JSON.stringify({ calidad: 'alta', style: 'normal' })}')` }), p = app.page;
  let n = 0, vistas = 0; const marcas = [], t0 = Date.now(), marca = (tipo, texto) => marcas.push({ n, tipo, texto });
  const cuadro = async (veces = 1) => { const b = await p.screenshot({ type: 'jpeg', quality: 88 }); for (let i = 0; i < veces; i++) fs.writeFileSync(`${V}/${String(n++).padStart(5, '0')}.jpg`, b); };
  const listo = async () => { await p.evaluate(() => window.__map.escena.listo(40000)); await p.waitForTimeout(500); };
  const toca = async sel => { const l = p.locator(sel).first(), b = await l.boundingBox(); await p.evaluate(([x, y]) => window.__dedo(x, y), [b.x + b.width / 2, b.y + b.height / 2]); await cuadro(9); await p.evaluate(() => window.__dedo()); await l.click(); };
  const voz = async () => { const s = await app.spoken(); for (; vistas < s.length; vistas++) marca('voz', s[vistas].text || s[vistas]); };
  const pts = lib.resample(lib.coordsOf('car'), 12), ini = 67;
  const conduce = async (a, b) => { await p.evaluate(() => window.__manual(true)); for (let s = a; s < b; s++) { await app.fix({ lat: pts[s].lat, lng: pts[s].lng, speed: 12, heading: pts[s].heading }); await voz(); for (let k = 0; k < PASOS; k++) { await p.evaluate(ms => window.__paso(ms), 1000 / PASOS); await cuadro(); } } await p.evaluate(() => window.__manual(false)); };
  await app.fix({ lat: pts[ini].lat, lng: pts[ini].lng, speed: 0, heading: pts[ini].heading }); await p.evaluate(c => window.__map.m.jumpTo({ center: c, zoom: 16.8, pitch: 58, bearing: 0 }), [pts[ini].lng, pts[ini].lat]); await p.waitForTimeout(2500); await listo();
  marca('paso', 'Abre la app y busca un destino'); await cuadro(20); await toca('#q');
  for (const t of ['A', 'Ato', 'Atocha']) { await p.fill('#q', t); await p.waitForTimeout(t === 'Atocha' ? 900 : 120); await cuadro(t === 'Atocha' ? 18 : 5); }
  await p.evaluate(() => { const f = [...document.querySelectorAll('#results .row[data-i]')].find(r => r.querySelector('b') && r.querySelector('b').textContent === 'Atocha'); f.id = 'filaP'; }); await toca('#filaP'); await p.waitForSelector('#pGo'); await p.waitForTimeout(1500); await listo(); await cuadro(14);
  marca('paso', 'Calcula la ruta y pulsa Iniciar'); await toca('#pGo'); await p.waitForSelector('#go'); await p.waitForTimeout(2500); await listo(); await cuadro(26); await toca('#go'); await p.waitForSelector('#navTop:not(.hide)'); await app.fix({ lat: pts[ini].lat, lng: pts[ini].lng, speed: 3, heading: pts[ini].heading }); await p.waitForTimeout(1800); await listo();
  marca('paso', 'Conduce solo con un GPS simulado'); await conduce(ini, ini + 31);
  marca('paso', 'Cambia a modo noche sin parar la ruta'); await toca('#layB'); await p.waitForTimeout(600); await cuadro(8); await toca('[data-s=oscuro]'); await p.waitForTimeout(1500); await listo(); await cuadro(8); if (await p.locator('#sheet:not(.closed)').count()) { await toca('#shX'); await p.waitForTimeout(700); } await listo();
  await conduce(ini + 31, ini + 44); marca('fin', '');
  console.log(`${n} cuadros en ${Math.round((Date.now() - t0) / 1000)} s`, app.log.pageErrors, app.realErrors()); fs.writeFileSync(path.join(OUT, 'marcas.json'), JSON.stringify(marcas));
  await browser.close(); await srv.close();
  execSync(`ffmpeg -y -loglevel error -framerate 25 -i ${V}/%05d.jpg -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart ${path.join(OUT, 'prueba.mp4')}`);
})().catch(e => { console.log('FALLO', e.stack); process.exit(1); });
