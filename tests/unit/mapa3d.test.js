// Mapa 3D: posición del sol, matrices, estilo propio y geometría de la ciudad (todo puro: sin red, sin DOM, sin WebGL).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sol, esNoche, ambiente } from '../../luz.js';
import { mul, invert, apply, translation, scaling, rotZ, perspective, lookAt, mercX, mercY, latOf } from '../../mate.js';
import { estilo, PRIMERA_ETIQUETA, NOMBRES } from '../../estilo.js';
import { leerTesela, area2, encoger, triangular, construir, REJ, SUP } from '../../ciudad-malla.js';
import { codificar, ciudadFalsa } from './mvt.js';

const G = 180 / Math.PI, MADRID = [40.4168, -3.7038], cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} ≠ ${b} (±${tol})`);

describe('luz', () => {
  test('altura del sol a mediodía solar: 73° en el solsticio de verano y 26° en el de invierno', () => {
    const v = sol(Date.parse('2026-06-21T12:17:00Z'), ...MADRID), i = sol(Date.parse('2026-12-21T12:13:00Z'), ...MADRID);
    cerca(v.alt * G, 73, .6, 'verano'); cerca(v.az * G, 180, 2.5, 'verano, azimut'); cerca(i.alt * G, 26.2, .6, 'invierno'); cerca(i.az * G, 180, 1.5, 'invierno, azimut');
  });
  test('por la mañana el sol está al este y por la tarde al oeste', () => {
    assert.ok(sol(Date.parse('2026-06-21T08:00:00Z'), ...MADRID).az * G < 120); assert.ok(sol(Date.parse('2026-06-21T18:00:00Z'), ...MADRID).az * G > 260);
  });
  test('esNoche con margen: en el crepúsculo conserva lo que había', () => {
    assert.equal(esNoche(Date.parse('2026-12-23T22:00:00Z'), ...MADRID), true); assert.equal(esNoche(Date.parse('2026-12-23T12:00:00Z'), ...MADRID), false);
    let t = Date.parse('2026-12-23T16:30:00Z'); while (sol(t, ...MADRID).alt * G > -.5) t += 30000; // sol a -0,5°
    assert.equal(esNoche(t, ...MADRID, false), false, 'aún de día si venía de día'); assert.equal(esNoche(t, ...MADRID, true), true, 'sigue de noche si venía de noche');
  });
  test('ambiente: dirección del sol unitaria y nunca rasante; de noche, farolas; al atardecer, luz cálida', () => {
    for (const k of ['normal', 'oscuro', 'satelite']) for (const h of [0, 6, 7, 9, 12, 15, 18, 19, 22]) { const a = ambiente(k, sol(Date.parse('2026-06-21T00:00:00Z') + h * 36e5, ...MADRID)); cerca(Math.hypot(...a.sol), 1, 1e-9); assert.ok(a.sol[2] > .49, `${k} ${h} h: sombras interminables`); assert.equal(a.noche, k === 'oscuro' ? 1 : 0); for (const c of ['solC', 'cieloC', 'sueloC', 'niebla', 'cenit', 'horizonte', 'farola']) assert.ok(a[c].length === 3 && a[c].every(isFinite), c); }
    const tarde = ambiente('normal', sol(Date.parse('2026-06-20T18:35:00Z'), ...MADRID)), medio = ambiente('normal', sol(Date.parse('2026-06-20T12:00:00Z'), ...MADRID)); assert.ok(tarde.calido > .5 && medio.calido === 0);
  });
});

describe('matrices', () => {
  test('invert deshace la transformación completa', () => {
    const m = mul(mul(perspective(.8, .5, .1, 90), lookAt([4, -7, 5], [0, 1, 0], [0, 0, 1])), mul(translation(1, -2, 3), mul(rotZ(.7), scaling(2, -2, 2)))), i = mul(m, invert(m));
    for (let k = 0; k < 16; k++) cerca(i[k], k % 5 ? 0 : 1, 1e-9, 'elemento ' + k); assert.equal(invert(scaling(1, 0, 1)), null);
  });
  test('Mercator de ida y vuelta', () => { for (const lat of [-60, -10, 0, 40.4168, 70]) cerca(latOf(mercY(lat)), lat, 1e-9); assert.equal(mercX(-180), 0); assert.equal(mercX(180), 1); cerca(mercY(0), .5, 1e-12); });
  test('la cámara mira al objetivo', () => { const p = apply(mul(perspective(1, 1, .1, 50), lookAt([10, 0, 4], [0, 0, 1], [0, 0, 1])), 0, 0, 1); cerca(p[0] / p[3], 0, 1e-9); cerca(p[1] / p[3], 0, 1e-9); assert.ok(p[3] > 0); });
});

describe('estilo del mapa', () => {
  for (const k of ['normal', 'oscuro']) test(`${k}: capas sin repetir, textos al final y sin servidores con clave`, () => {
    const s = estilo(k), ids = s.layers.map(l => l.id), txt = JSON.stringify(s); assert.equal(s.version, 8); assert.equal(new Set(ids).size, ids.length);
    const i = ids.indexOf(PRIMERA_ETIQUETA); assert.ok(i > 0); assert.ok(s.layers.slice(i).every(l => l.type === 'symbol'), 'tras la primera etiqueta solo hay textos e iconos'); for (const id of NOMBRES.flat()) assert.ok(ids.includes(id), id);
    assert.deepEqual([...new Set(txt.match(/https?:\/\/[^/"]+/g))], ['https://tiles.openfreemap.org']); assert.ok(!/[?&](key|api_key|access_token)=/i.test(txt));
    for (const l of s.layers) if (l.source) assert.ok(s.sources[l.source], l.id + ': fuente');
  });
  test('todos los iconos que pide el estilo existen en iconos.js', () => {
    const src = readFileSync(new URL('../../iconos.js', import.meta.url), 'utf8'), pide = new Set((JSON.stringify(estilo('normal')) + JSON.stringify(estilo('oscuro'))).match(/"rv-[a-z-]+"/g).map(x => x.slice(1, -1)).filter(x => x !== 'rv-ciudad'));
    assert.ok(pide.size > 15); for (const id of pide) assert.ok(src.includes(`'${id}'`), id + ' no se dibuja');
  });
});

/* tesela con los edificios dados: [[polígono…], props] en unidades de tesela (0,455 m en Madrid) */
const T14 = { z: 14, x: 8023, y: 6176 }, rect = (x, y, w, h) => [[x, y, x + w, y, x + w, y + h, x, y + h]];
const tesela = (edif, extra = {}) => codificar({ building: edif.map(([geom, props], i) => ({ id: i + 1, type: 3, geom, props: Object.assign({ render_height: 5, render_min_height: 0 }, props) })), ...extra });
/* vértices como objetos: posición en unidades, altura en metros, tipo de superficie y color */
function vertices(g) { const i16 = new Int16Array(g.vert), u8 = new Uint8Array(g.vert), o = []; for (let i = 0; i < g.vert.byteLength / 24; i++) o.push({ x: i16[i * 12] / 4, y: i16[i * 12 + 1] / 4, z: i16[i * 12 + 2] / 10, tipo: u8[i * 24 + 20], c: [u8[i * 24 + 16], u8[i * 24 + 17], u8[i * 24 + 18]] }); return o; }
/* altura de las paredes con ventanas del edificio que está en el rectángulo dado */
const alto = (g, x, y, w, h) => Math.max(0, ...vertices(g).filter(v => v.tipo < SUP.ciega && v.x >= x - 1 && v.x <= x + w + 1 && v.y >= y - 1 && v.y <= y + h + 1).map(v => v.z));

describe('ciudad: geometría', () => {
  test('lee una tesela vectorial', () => {
    const t = leerTesela(tesela([[rect(10, 20, 30, 40), { render_height: 12.5, colour: '#ff0000', hide_3d: true }]]), ['building']); const f = t.building.features[0];
    assert.equal(t.building.extent, 4096); assert.deepEqual(f.geom[0].slice(0, 6), [10, 20, 40, 20, 40, 60]); assert.deepEqual([f.props.render_height, f.props.colour, f.props.hide_3d], [12.5, '#ff0000', true]);
    assert.throws(() => leerTesela(new Uint8Array([26, 200, 1, 7, 7, 7]), ['building']));
  });
  test('triangula polígonos con patios sin perder ni solapar superficie', () => {
    const casos = [[[0, 0, 10, 0, 10, 10, 0, 10], [2, 2, 2, 6, 6, 6, 6, 2]], [[0, 0, 20, 0, 20, 5, 5, 5, 5, 20, 0, 20]], [[0, 0, 30, 0, 30, 30, 0, 30], [3, 3, 3, 9, 9, 9, 9, 3], [15, 12, 15, 25, 26, 25, 26, 12]]];
    for (const [ext, ...hu] of casos) { const d = [...ext, ...hu.flat()], ini = []; let n = ext.length / 2; for (const h of hu) { ini.push(n); n += h.length / 2; } const t = triangular(d, ini); let s = 0; for (let i = 0; i < t.length; i += 3) s += Math.abs(area2([0, 1, 2].flatMap(k => [d[t[i + k] * 2], d[t[i + k] * 2 + 1]]))) / 2; cerca(s, Math.abs(area2(ext)) / 2 - hu.reduce((a, h) => a + Math.abs(area2(h)) / 2, 0), 1e-6, 'área'); }
  });
  test('encoger mete el contorno la distancia pedida y devuelve null si no cabe', () => {
    assert.deepEqual(encoger([0, 0, 10, 0, 10, 10, 0, 10], 2).map(v => Math.round(v * 1e6) / 1e6), [2, 2, 8, 2, 8, 8, 2, 8]); assert.equal(encoger([0, 0, 10, 0, 10, 10, 0, 10], 6), null);
  });
  test('ciudad inventada: índices válidos, trozos completos y siempre el mismo resultado', () => {
    const t = codificar(ciudadFalsa()), a = construir(t, T14), b = construir(t, T14), n = a.vert.byteLength / 24;
    assert.ok(a.nEdif > 1500 && n > 50000); assert.equal(a.rangos.length, REJ * REJ); assert.ok(a.idx.every(i => i < n)); assert.equal(a.idx.length % 3, 0);
    assert.equal(a.rangos.reduce((s, r) => s + r[1] + r[3], 0), a.idx.length); assert.deepEqual(new Uint8Array(a.vert), new Uint8Array(b.vert)); assert.ok(a.nArb[0] + a.nArb[1] > 100, 'árboles en el parque y el bosque');
    const sin = construir(t, T14, { detalle: false, arboles: 0 }); assert.ok(sin.idx.length < a.idx.length * .8); assert.deepEqual(sin.nArb, [0, 0]);
    assert.equal(construir(codificar({}), T14).nEdif, 0, 'una tesela sin edificios no falla');
  });
  test('respeta la altura conocida y estima la que falta con las de los vecinos', () => {
    const l = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) l.push([rect(1000 + i * 40, 1000 + j * 40, 38, 38), { render_height: i === 2 && j === 2 ? 5 : 22 }]);
    const g = construir(tesela(l), T14); cerca(alto(g, 1000, 1000, 38, 38), 22, .1, 'conocida'); const h = alto(g, 1080, 1080, 38, 38); assert.ok(h >= 13 && h <= 29, 'estimada entre edificios de 22 m: ' + h);
  });
  test('sin vecinos: una casa suelta queda baja, una nave de un polígono industrial no pasa de 11 m', () => {
    cerca(alto(construir(tesela([[rect(2000, 2000, 26, 24), {}]]), T14), 2000, 2000, 26, 24), 5.5, 3, 'casa');
    const suelo = { landuse: [{ type: 3, props: { class: 'industrial' }, geom: rect(1500, 1500, 1200, 1200) }] }, g = construir(tesela([[rect(2000, 2000, 120, 90), {}]], suelo), T14), h = alto(g, 2000, 2000, 120, 90); assert.ok(h >= 6 && h <= 11, 'nave: ' + h); assert.ok(vertices(g).some(v => v.tipo === SUP.nave));
  });
  test('un edificio entre dos teselas lo dibuja entero una sola', () => {
    const A = construir(tesela([[rect(4070, 500, 46, 40), { render_height: 15 }]]), T14), B = construir(tesela([[rect(4070 - 4096, 500, 46, 40), { render_height: 15 }]]), { ...T14, x: T14.x + 1 });
    assert.deepEqual([vertices(A).length > 0, vertices(B).length > 0], [true, false]); assert.ok(Math.max(...vertices(A).map(v => v.x)) >= 4115, 'completo, sin recortar');
    const largo = construir(tesela([[rect(3900, 500, 260, 40), { render_height: 15 }]]), T14); assert.ok(Math.max(...vertices(largo).map(v => v.x)) <= 4096.5, 'el que no cabe en el margen se recorta en el borde');
  });
  test('«bloque de cemento» es un material, no una fachada gris oscura', () => {
    const muro = colour => vertices(construir(tesela([[rect(2000, 2000, 60, 40), { render_height: 16, colour }]]), T14)).find(v => v.tipo < 8).c, luz = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
    assert.ok(luz(muro('#6a7880')) > 140); const rojo = muro('#c03020'); assert.ok(rojo[0] > rojo[1] + 40, 'un color de verdad sí se respeta: ' + rojo);
  });
});
