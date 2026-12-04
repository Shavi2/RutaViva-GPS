// Graba UNA vez respuestas reales (OSRM x3, Nominatim x2, Overpass x1) en tests/fixtures/. Uso: node tests/record-fixtures.cjs
// Es educado con los servidores públicos: pocas peticiones, con 1,2 s entre cada una.
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'fixtures');
const A = '-3.7038,40.4168', B = '-3.6892,40.4065'; // Puerta del Sol -> Atocha
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = { 'User-Agent': 'RutaViva-QA-fixtures/1.0 (grabacion unica de pruebas)' };
const { execFileSync } = require('child_process');
// curl respeta el proxy del entorno (fetch de Node no)
async function get(url, name, opt = {}) {
  const args = ['-s', '-m', '40', '-A', UA['User-Agent'], '-w', '\n%{http_code}'];
  if (opt.body) args.push('-H', 'Content-Type: application/x-www-form-urlencoded', '--data-raw', opt.body);
  const o = execFileSync('curl', [...args, url], { encoding: 'utf8', maxBuffer: 5e7 }), i = o.lastIndexOf('\n');
  fs.writeFileSync(path.join(out, name), o.slice(0, i)); console.log(name, o.slice(i + 1), i); await sleep(1200);
}
(async () => {
  for (const m of ['car', 'bike', 'foot'])
    await get(`https://routing.openstreetmap.de/routed-${m}/route/v1/driving/${A};${B}?overview=full&geometries=geojson&steps=true&alternatives=true`, `osrm-${m}.json`);
  await get('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&addressdetails=0&accept-language=es&q=Atocha', 'nominatim-search.json');
  await get('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es&lat=40.4168&lon=-3.7038', 'nominatim-reverse.json');
  const q = `[out:json][timeout:20];node(around:60,40.4168,-3.7038)["highway"~"^(traffic_signals|crossing)$"];out;`;
  // Overpass puede no estar accesible: las pruebas usan datos sintéticos si falta el fichero
  try { await get('https://overpass-api.de/api/interpreter', 'overpass-sample.json', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' } }); } catch (e) { console.log('Overpass no disponible (se omite)'); }
})().catch(e => { console.error(e); process.exit(1); });
