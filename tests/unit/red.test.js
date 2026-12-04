// red.js: acceso a servicios publicos, con fetch inyectado (globalThis.fetch) y sin red real (MEJORAS.md 0.2 / 4).
// Los bloques `todo` dependen de P1-01 / P1-02 / P1-14, aun sin fusionar. Para activarlos: quitar `todo`.
// SUPUESTOS de interfaz (a confirmar con DEV; si difieren, ajustar solo estos tests):
//   P1-14 fetchJSON(url, {timeout, signal, method, body}) lanza un Error con la clase en e.kind (o e.type/e.code) = 'offline'|'timeout'|'http'|'server'|'parse'; e.status en 'http'.
//   P1-01 sugerencias de Photon: funcion exportada con alguno de estos nombres: suggestPlaces | suggest | photon | photonSearch | searchPhoton | suggestions; (v, center, signal) -> [{lat,lng,name,addr}]
//   P1-01 nominatim(url) -> JSON; cola >= 1100 ms entre inicios y cache por URL.
import { test, describe, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as red from '../../red.js';
import { fixture } from './helpers.js';

const P101 = { todo: 'pendiente de P1-01' }, P102 = { todo: 'pendiente de P1-02' }, P114 = { todo: 'pendiente de P1-14' };
const json = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const centre = { lat: 40.4168, lng: -3.7038 };
let calls;
/** fetch falso: enruta por URL a los fixtures grabados; `over(url, init)` puede devolver una Response para sustituir */
function installFetch(over) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); calls.push({ url: u, init, t: Date.now() });
    const o = over && await over(u, init); if (o) return o;
    if (/routing\.openstreetmap\.de\/routed-(car|bike|foot)/.test(u)) return json(fixture(`osrm-${u.match(/routed-(\w+)/)[1]}.json`));
    if (/nominatim\.openstreetmap\.org\/reverse/.test(u)) return json(fixture('nominatim-reverse.json'));
    if (/nominatim\.openstreetmap\.org\/search/.test(u)) return json(fixture('nominatim-search.json'));
    if (/photon\.komoot\.io/.test(u)) return json(fixture('photon-search.json'));
    if (/overpass/.test(u)) return json({ elements: [{ type: 'node', id: 1, lat: 40.4, lon: -3.7, tags: { name: 'x' } }] });
    throw new TypeError('fetch no simulado: ' + u);
  };
}
const realFetch = globalThis.fetch;
beforeEach(() => installFetch()); afterEach(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const flush = async (n = 30) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
const kindOf = e => e?.kind ?? e?.type ?? e?.code;

describe('getRoutes (comportamiento actual correcto)', () => {
  test('pide OSRM con overview, steps y alternativas y devuelve las rutas', async () => {
    const rs = await red.getRoutes({ lat: 40.4168, lng: -3.7038 }, { lat: 40.4065, lng: -3.6892 }, 'car');
    assert.ok(Array.isArray(rs) && rs.length >= 1 && rs[0].geometry.coordinates.length > 10);
    assert.match(calls[0].url, /routing\.openstreetmap\.de\/routed-car\/route\/v1\/driving\/-3\.7038,40\.4168;-3\.6892,40\.4065\?overview=full&geometries=geojson&steps=true&alternatives=true/);
  });
  for (const m of ['bike', 'foot']) test(`modo ${m}: usa routed-${m}`, async () => { await red.getRoutes(centre, { lat: 40.4065, lng: -3.6892 }, m); assert.match(calls[0].url, new RegExp('routed-' + m)); });
  test('lanza error si OSRM no encuentra ruta (code != Ok)', async () => { installFetch(u => /routing/.test(u) && json({ code: 'NoRoute', routes: [] })); await assert.rejects(red.getRoutes(centre, centre, 'car')); });
  test('lanza error si la respuesta no es JSON', async () => { installFetch(u => /routing/.test(u) && new Response('<html>bad gateway</html>', { status: 200 })); await assert.rejects(red.getRoutes(centre, centre, 'car')); });
  test('lanza error si la red cae (fetch rechaza)', async () => { installFetch(u => { if (/routing/.test(u)) throw new TypeError('Failed to fetch'); }); await assert.rejects(red.getRoutes(centre, centre, 'car')); });
});
describe('P1-02 getRoutes: sin exclude', P102, () => {
  test('nunca envia exclude aunque se pida evitar peajes', P102, async () => { await red.getRoutes(centre, { lat: 40.4065, lng: -3.6892 }, 'car', { tolls: true }); assert.ok(calls.length >= 1 && calls.every(c => !/exclude/.test(c.url)), calls.map(c => c.url).join(' | ')); });
  test('una sola peticion (sin reintento de peajes)', P102, async () => { installFetch(u => /routing/.test(u) && json({ code: 'InvalidValue' })); await assert.rejects(red.getRoutes(centre, centre, 'car', { tolls: true })); assert.equal(calls.length, 1); });
});

describe('reverse (comportamiento actual correcto)', () => {
  test('devuelve nombre y direccion a partir del fixture real de Nominatim', async () => { const r = await red.reverse({ lat: 40.4168, lng: -3.7038 }); assert.ok(r.name && r.name !== 'Punto del mapa', JSON.stringify(r)); assert.equal(typeof r.addr, 'string'); assert.match(calls[0].url, /nominatim\.openstreetmap\.org\/reverse\?.*lat=40\.4168&lon=-3\.7038/); });
  test('si falla la red devuelve "Punto del mapa" con las coordenadas', async () => { installFetch(() => { throw new TypeError('Failed to fetch'); }); const r = await red.reverse({ lat: 40.4168, lng: -3.7038 }); assert.equal(r.name, 'Punto del mapa'); assert.equal(r.addr, '40.41680, -3.70380'); });
});

describe('overpass (comportamiento actual correcto)', () => {
  test('envia la consulta por POST con data=<urlencoded> y devuelve el JSON', async () => {
    const q = '[out:json];node(1);out;', r = await red.overpass(q);
    assert.deepEqual(r.elements.map(e => e.id), [1]); assert.equal(calls[0].init.method, 'POST'); assert.equal(calls[0].init.body, 'data=' + encodeURIComponent(q)); assert.match(calls[0].url, /overpass.*\/api\/interpreter/);
  });
});

describe('searchPlaces (busqueda completa con Enter)', () => {
  test('devuelve lugares con lat, lng, name y addr numericos/textuales a partir del fixture', async () => {
    const rs = await red.searchPlaces('Atocha', centre); assert.ok(rs.length >= 5, 'resultados: ' + rs.length);
    rs.forEach(p => { assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng), JSON.stringify(p)); assert.equal(typeof p.name, 'string'); assert.ok(p.name.length > 0); assert.equal(typeof p.addr, 'string'); });
  });
  test('la peticion lleva accept-language=es, el texto codificado y el viewbox alrededor del centro', async () => {
    await red.searchPlaces('Plaza de España', centre); const u = calls.at(-1).url;
    assert.match(u, /nominatim\.openstreetmap\.org\/search\?/); assert.match(u, /accept-language=es/); assert.match(u, /q=Plaza%20de%20Espa%C3%B1a/); assert.match(u, /viewbox=/);
  });
  test('sin resultados devuelve una lista vacia', async () => { installFetch(u => /nominatim/.test(u) && json([])); assert.deepEqual(await red.searchPlaces('zzzzzz', centre), []); });
});

describe('P1-01 Photon: interpretacion de resultados', P101, () => {
  const suggest = red.suggestPlaces ?? red.suggest ?? red.photon ?? red.photonSearch ?? red.searchPhoton ?? red.suggestions;
  const feat = (id, o = {}, type = 'N', coords = [-3.69, 40.41]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: coords }, properties: { osm_type: type, osm_id: id, ...o } });
  const run = async (features, v = 'Atocha') => { assert.equal(typeof suggest, 'function', 'red.js no exporta la funcion de sugerencias de Photon'); installFetch(u => /photon/.test(u) && json({ type: 'FeatureCollection', features })); return suggest(v, centre); };
  test('lat sale de coordinates[1] y lng de coordinates[0]', P101, async () => { const [p] = await run([feat(1, { name: 'Atocha' }, 'N', [-3.6886, 40.4069])]); assert.equal(p.lat, 40.4069); assert.equal(p.lng, -3.6886); });
  test('name = properties.name; sin name usa "calle numero"', P101, async () => { const rs = await run([feat(1, { name: 'Atocha' }), feat(2, { street: 'Calle de Atocha', housenumber: '43' })]); assert.equal(rs[0].name, 'Atocha'); assert.equal(rs[1].name, 'Calle de Atocha 43'); });
  test('addr = calle + numero, ciudad/localidad/distrito y provincia, sin huecos', P101, async () => {
    const [a] = await run([feat(1, { name: 'Atocha 43', street: 'Calle de Atocha', housenumber: '43', city: 'Madrid', state: 'Comunidad de Madrid' })]); assert.equal(a.addr, 'Calle de Atocha 43, Madrid, Comunidad de Madrid');
    const [b] = await run([feat(2, { name: 'Atocha', locality: 'Jerónimos', state: 'Comunidad de Madrid' })]); assert.equal(b.addr, 'Jerónimos, Comunidad de Madrid');
    const [c] = await run([feat(3, { name: 'Atocha' })]); assert.equal(c.addr, '');
  });
  test('elimina duplicados por osm_type + osm_id (mismo id con distinto tipo no es duplicado)', P101, async () => { const rs = await run([feat(5, { name: 'A' }), feat(5, { name: 'A bis' }), feat(5, { name: 'A rel' }, 'R'), feat(6, { name: 'B' })]); assert.equal(rs.length, 3); assert.deepEqual(rs.map(p => p.name), ['A', 'A rel', 'B']); });
  test('interpreta el fixture real grabado de Photon (8 resultados, todos con lat/lng en Madrid)', P101, async () => { installFetch(); const rs = await suggest('Atocha', centre); assert.ok(rs.length >= 5); rs.forEach(p => { assert.ok(Math.abs(p.lat - 40.4) < 0.1 && Math.abs(p.lng + 3.7) < 0.1, JSON.stringify(p)); assert.ok(p.name); }); });
  test('resultado sin features devuelve lista vacia', P101, async () => assert.deepEqual(await run([]), []));
  test('ninguna URL de Photon lleva lang= y lleva q, limit=8 y el sesgo lat/lon', P101, async () => { await run([feat(1, { name: 'x' })]); const u = calls.at(-1).url; assert.match(u, /^https:\/\/photon\.komoot\.io\/api\/\?/); assert.doesNotMatch(u, /lang=/); assert.match(u, /[?&]q=Atocha/); assert.match(u, /limit=8/); assert.match(u, /lat=40\.4168/); assert.match(u, /lon=-3\.7038/); });
  test('con lang= en una consulta de otro texto tampoco aparece (acentos y espacios)', P101, async () => { await run([], 'Plaza de España'); assert.doesNotMatch(calls.at(-1).url, /lang=/); assert.match(calls.at(-1).url, /q=Plaza(%20|\+)de(%20|\+)Espa%C3%B1a/); });
});

describe('P1-01 cola de Nominatim', P101, () => {
  const url = n => `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${n}`;
  test('deja >= 1100 ms entre el inicio de dos peticiones', P101, async () => {
    assert.equal(typeof red.nominatim, 'function', 'red.js no exporta nominatim(url)');
    mock.timers.enable({ apis: ['setTimeout', 'Date'] }); installFetch(() => json([]));
    const a = red.nominatim(url('a')), b = red.nominatim(url('b')), c = red.nominatim(url('c'));
    await flush(); assert.equal(calls.length, 1, 'solo una en vuelo/inicio inmediato');
    mock.timers.tick(1099); await flush(); assert.equal(calls.length, 1, 'aun no han pasado 1100 ms');
    mock.timers.tick(1); await flush(); assert.equal(calls.length, 2);
    mock.timers.tick(1100); await flush(); assert.equal(calls.length, 3);
    await Promise.all([a, b, c]); assert.ok(calls[1].t - calls[0].t >= 1100 && calls[2].t - calls[1].t >= 1100, calls.map(x => x.t).join(','));
  });
  test('una peticion en vuelo como maximo (la segunda espera a que acabe la primera)', P101, async () => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] }); let release; installFetch(u => /q=slow/.test(u) ? new Promise(r => { release = () => r(json([])); }) : null);
    const a = red.nominatim(url('slow')), b = red.nominatim(url('fast')); await flush(); mock.timers.tick(5000); await flush(); assert.equal(calls.length, 1, 'la segunda no empieza con la primera en vuelo');
    release(); await flush(); mock.timers.tick(1100); await flush(); assert.equal(calls.length, 2); await Promise.all([a, b]);
  });
  test('la cache evita repetir la misma URL', P101, async () => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] }); installFetch(() => json([{ lat: '1', lon: '2' }]));
    const a = red.nominatim(url('cache')); await flush(); const x = await a; const b = red.nominatim(url('cache')); mock.timers.tick(5000); await flush(); const y = await b;
    assert.equal(calls.length, 1); assert.deepEqual(x, y);
  });
  test('reverse() tambien pasa por la cola', P101, async () => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] }); installFetch(u => /reverse/.test(u) ? json(fixture('nominatim-reverse.json')) : json([]));
    const a = red.nominatim(url('x')), r = red.reverse({ lat: 40.41, lng: -3.7 }); await flush(); assert.equal(calls.length, 1); mock.timers.tick(1100); await flush(); assert.equal(calls.length, 2); await Promise.all([a, r]); assert.ok(calls[1].t - calls[0].t >= 1100);
  });
});

describe('P1-14 fetchJSON: errores tipados', P114, () => {
  const fj = () => { assert.equal(typeof red.fetchJSON, 'function', 'red.js no exporta fetchJSON'); return red.fetchJSON; };
  const U = 'https://example.org/x';
  const fails = async (p) => { try { await p; } catch (e) { return e; } assert.fail('debia lanzar'); };
  test('devuelve el JSON si todo va bien', P114, async () => { installFetch(() => json({ ok: 1 })); assert.deepEqual(await fj()(U, { timeout: 1000 }), { ok: 1 }); });
  test('offline: fetch rechaza con TypeError', P114, async () => { installFetch(() => { throw new TypeError('Failed to fetch'); }); assert.equal(kindOf(await fails(fj()(U, { timeout: 1000 }))), 'offline'); });
  test('timeout: la peticion no responde dentro del limite', P114, async () => { installFetch((u, init) => new Promise((_, rej) => init.signal?.addEventListener('abort', () => rej(init.signal.reason)))); assert.equal(kindOf(await fails(fj()(U, { timeout: 30 }))), 'timeout'); });
  test('http: 429 conserva el status', P114, async () => { installFetch(() => json({ message: 'slow down' }, 429)); const e = await fails(fj()(U, { timeout: 1000 })); assert.equal(kindOf(e), 'http'); assert.equal(e.status, 429); });
  test('http: 504', P114, async () => { installFetch(() => json('x', 504)); const e = await fails(fj()(U, { timeout: 1000 })); assert.equal(kindOf(e), 'http'); assert.equal(e.status, 504); });
  test('server: 200 con cuerpo {error}', P114, async () => { installFetch(() => json({ error: { code: 429, message: 'Too many requests' } })); assert.equal(kindOf(await fails(fj()(U, { timeout: 1000 }))), 'server'); });
  test('parse: 200 con HTML', P114, async () => { installFetch(() => new Response('<html>bad gateway</html>', { status: 200 })); assert.equal(kindOf(await fails(fj()(U, { timeout: 1000 }))), 'parse'); });
  test('respeta la senal del llamador (abort no se clasifica como offline ni timeout)', P114, async () => { installFetch((u, init) => new Promise((_, rej) => init.signal?.addEventListener('abort', () => rej(init.signal.reason)))); const ac = new AbortController(), p = fails(fj()(U, { timeout: 5000, signal: ac.signal })); ac.abort(); const e = await p; assert.ok(!['offline', 'timeout'].includes(kindOf(e)), 'clase: ' + kindOf(e)); });
  test('envia method y body cuando se piden', P114, async () => { installFetch(() => json({})); await fj()(U, { timeout: 1000, method: 'POST', body: 'data=1' }); assert.equal(calls[0].init.method, 'POST'); assert.equal(calls[0].init.body, 'data=1'); });
});
