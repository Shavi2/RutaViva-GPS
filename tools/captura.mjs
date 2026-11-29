// Abre la app en un navegador sin pantalla y guarda capturas + registro (solo para pruebas en GitHub Actions)
import { chromium } from 'playwright';
import fs from 'fs';
const shots = [['vertical', 412, 860, 'demo3d'], ['horizontal', 860, 412, 'demoland'], ['plano', 412, 860, 'demo2d']];
const log = [];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [name, w, h, hash] of shots) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  let idle = false;
  p.on('console', m => { const t = m.text(); if (/RVIDLE/.test(t)) idle = true; if (!/could not be loaded/.test(t)) log.push(`[${name}] ${m.type()}: ${t}`); });
  p.on('pageerror', e => log.push(`[${name}] PAGEERROR: ${e.message}`));
  p.on('requestfailed', r => log.push(`[${name}] FALLO RED: ${r.url().slice(0, 120)} ${r.failure()?.errorText}`));
  await p.goto(`http://localhost:8080/index.html#${hash}`);
  const t0 = Date.now(); while (!idle && Date.now() - t0 < 45000) await p.waitForTimeout(500);
  await p.waitForTimeout(1500);
  log.push(`[${name}] idle=${idle} tras ${Math.round((Date.now() - t0) / 1000)} s`);
  await p.screenshot({ path: `captura-${name}.png` });
  await p.close();
}
await b.close();
fs.writeFileSync('consola.txt', log.slice(0, 200).join('\n') + '\n--- fin ---\n');
