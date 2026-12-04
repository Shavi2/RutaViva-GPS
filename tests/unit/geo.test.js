// geo.js: funciones puras de geometría (MEJORAS.md 0.2 / 4). ESM + node:test, sin red.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { hav, bearing, projSeg, angDiff, R, rad } from '../../geo.js';

const near = (actual, expected, relTol, msg) => assert.ok(Math.abs(actual - expected) <= expected * relTol, `${msg || ''} esperado ${expected} ±${relTol * 100}%, obtenido ${actual}`);

describe('hav', () => {
  test('devuelve 0 para el mismo punto', () => assert.equal(hav({ lat: 40, lng: -3 }, { lat: 40, lng: -3 }), 0));
  test('un grado de latitud mide unos 111,19 km', () => near(hav({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111195, 0.005));
  test('un grado de longitud en el ecuador mide unos 111,19 km', () => near(hav({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 111195, 0.005));
  test('un grado de longitud a 60 grados de latitud mide la mitad', () => near(hav({ lat: 60, lng: 0 }, { lat: 60, lng: 1 }), 55597, 0.005));
  test('Londres-Paris mide unos 343,6 km', () => near(hav({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 }), 343600, 0.005));
  test('Puerta del Sol-Atocha (Madrid) mide unos 1,69 km en linea recta', () => near(hav({ lat: 40.4168, lng: -3.7038 }, { lat: 40.4065, lng: -3.6892 }), 1685, 0.01));
  test('es simetrica', () => { const a = { lat: 40.4, lng: -3.7 }, b = { lat: 41.4, lng: 2.17 }; assert.equal(hav(a, b), hav(b, a)); });
  test('la constante R es el radio terrestre medio y rad convierte grados', () => { assert.equal(R, 6371000); near(rad(180), Math.PI, 1e-12); });
});

describe('bearing', () => {
  const o = { lat: 40, lng: -3 };
  for (const [name, to, exp] of [['norte', { lat: 41, lng: -3 }, 0], ['este', { lat: 40, lng: -2 }, 90], ['sur', { lat: 39, lng: -3 }, 180], ['oeste', { lat: 40, lng: -4 }, 270]]) {
    test(`apunta al ${name} (${exp} grados)`, () => assert.ok(Math.abs(bearing(o, to) - exp) < 0.5 || (exp === 0 && bearing(o, to) > 359.5), `obtenido ${bearing(o, to)}`));
  }
  test('siempre devuelve un valor en [0, 360)', () => { for (const to of [{ lat: 41, lng: -4 }, { lat: 39, lng: -4 }, { lat: 39, lng: -2 }, { lat: 41, lng: -2 }]) { const b = bearing(o, to); assert.ok(b >= 0 && b < 360, String(b)); } });
  test('el noreste ecuatorial es 45 grados', () => assert.ok(Math.abs(bearing({ lat: 0, lng: 0 }, { lat: 0.001, lng: 0.001 }) - 45) < 0.1));
});

describe('projSeg', () => {
  const a = { lat: 40, lng: -3 }, b = { lat: 40, lng: -2.998 }; // segmento este de ~170 m
  test('proyeccion perpendicular en el medio: t=0.5 y distancia = desplazamiento norte', () => {
    const r = projSeg({ lat: 40.0005, lng: -2.999 }, a, b);
    assert.ok(Math.abs(r.t - 0.5) < 1e-6, 't=' + r.t); near(r.d, 0.0005 * 111320, 0.01, 'distancia');
  });
  test('un punto sobre el segmento esta a 0 m', () => { const r = projSeg({ lat: 40, lng: -2.999 }, a, b); assert.ok(r.d < 0.01, 'd=' + r.d); assert.ok(Math.abs(r.t - 0.5) < 1e-6); });
  test('recorta a t=0 antes del origen y mide hasta el origen', () => {
    const p = { lat: 40, lng: -3.001 }, r = projSeg(p, a, b); assert.equal(r.t, 0); near(r.d, hav(p, a), 0.01, 'distancia');
  });
  test('recorta a t=1 despues del final y mide hasta el final', () => {
    const p = { lat: 40.0002, lng: -2.996 }, r = projSeg(p, a, b); assert.equal(r.t, 1); near(r.d, hav(p, b), 0.01, 'distancia');
  });
  test('en los extremos exactos t es 0 y 1', () => { assert.equal(projSeg(a, a, b).t, 0); assert.equal(projSeg(b, a, b).t, 1); });
  test('segmento degenerado (a == b): t=0 y distancia al punto', () => { const p = { lat: 40.001, lng: -3 }, r = projSeg(p, a, a); assert.equal(r.t, 0); near(r.d, hav(p, a), 0.01, 'distancia'); });
  test('t siempre queda dentro de [0, 1]', () => { for (const lng of [-4, -3, -2.999, -2.998, -1]) { const t = projSeg({ lat: 40.0003, lng }, a, b).t; assert.ok(t >= 0 && t <= 1, String(t)); } });
});

describe('angDiff', () => {
  for (const [x, y, exp] of [[350, 10, 20], [10, 350, 20], [0, 180, 180], [90, 90, 0], [0, 270, 90], [270, 0, 90], [0, 359, 1], [45, 135, 90], [725, 5, 0]]) {
    test(`angDiff(${x}, ${y}) = ${exp}`, () => assert.equal(angDiff(x, y), exp));
  }
  test('nunca supera 180 ni es negativa', () => { for (let a = 0; a < 360; a += 17) for (let b = 0; b < 360; b += 23) { const d = angDiff(a, b); assert.ok(d >= 0 && d <= 180, `${a},${b}=${d}`); } });
});
