// Pruebas de humo de la Fase 0: los módulos puros cargan y se comportan como hoy (sin red, sin DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hav, bearing, projSeg, angDiff } from '../../geo.js';
import { fmtDist, fmtDur, instr } from '../../texto.js';
import { prep, matchPosition, currentStep, parseLimit, signType, simPoint } from '../../navcore.js';

const osrm = JSON.parse(readFileSync(new URL('../fixtures/osrm-car.json', import.meta.url), 'utf8'));
const route = () => structuredClone(osrm.routes[0]);

test('hav: Puerta del Sol → Atocha ≈ 1,65 km', () => {
  const d = hav({ lat: 40.4168, lng: -3.7038 }, { lat: 40.4065, lng: -3.6895 });
  assert.ok(d > 1600 && d < 1700, String(d));
  assert.equal(hav({ lat: 1, lng: 2 }, { lat: 1, lng: 2 }), 0);
});

test('bearing: norte 0°, este 90°, sur 180°, oeste 270°', () => {
  const o = { lat: 40, lng: -3 };
  assert.ok(Math.abs(bearing(o, { lat: 40.01, lng: -3 }) - 0) < 0.5);
  assert.ok(Math.abs(bearing(o, { lat: 40, lng: -2.99 }) - 90) < 0.5);
  assert.ok(Math.abs(bearing(o, { lat: 39.99, lng: -3 }) - 180) < 0.5);
  assert.ok(Math.abs(bearing(o, { lat: 40, lng: -3.01 }) - 270) < 0.5);
});

test('projSeg recorta a [0, 1] y angDiff da la diferencia menor', () => {
  const a = { lat: 40, lng: -3 }, b = { lat: 40, lng: -2.99 };
  assert.equal(projSeg({ lat: 40, lng: -3.01 }, a, b).t, 0);
  assert.equal(projSeg({ lat: 40, lng: -2.98 }, a, b).t, 1);
  assert.equal(angDiff(350, 10), 20);
  assert.equal(angDiff(10, 350), 20);
});

test('formatos actuales', () => {
  assert.equal(fmtDist(240), '240 m');
  assert.equal(fmtDist(1500), '1,5 km');
  assert.equal(fmtDur(3900), '1 h 5 min');
  assert.equal(instr({ maneuver: { type: 'turn', modifier: 'right' }, name: 'Calle Mayor' }), 'Gira a la derecha por Calle Mayor');
  assert.equal(instr({ maneuver: { type: 'roundabout', exit: 2 }, name: 'M-30' }), 'En la rotonda, toma la segunda salida hacia M-30');
});

test('prep con la ruta grabada: maniobras con "at" no decreciente y texto', () => {
  const N = prep(route());
  assert.ok(N.c.length > 10 && N.total > 1000);
  for (let i = 1; i < N.steps.length; i++) assert.ok(N.steps[i].at >= N.steps[i - 1].at);
  assert.ok(N.steps.every(s => typeof s.text === 'string' && s.text));
});

test('matchPosition y currentStep sobre la propia ruta', () => {
  const N = prep(route());
  const m = matchPosition(N, N.c[Math.floor(N.c.length / 2)]);
  assert.ok(m.d < 1 && m.done > 0 && m.left > 0);
  const st = currentStep(N, m.done);
  assert.ok(st.s.at > m.done && st.dist >= 0);
  const p = simPoint(N, 100);
  assert.ok(hav(p, N.c[0]) <= 101 && p.heading >= 0 && p.heading < 360);
});

test('parseLimit y signType', () => {
  assert.equal(parseLimit('50'), 50);
  assert.equal(parseLimit('ES:urban'), 50);
  assert.equal(parseLimit('30 mph'), 48);
  assert.equal(parseLimit(''), null);
  assert.equal(signType({ highway: 'traffic_signals' }), 'signals');
  assert.equal(signType({ railway: 'level_crossing' }), 'rail');
});

test('módulos puros sin document, window ni fetch', () => {
  for (const f of ['geo.js', 'texto.js', 'navcore.js']) {
    const src = readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\b(document|window|fetch)\b/, f);
  }
});
