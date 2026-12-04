// Revisión de la Fase 1 (ALTA): sin rumbo del GPS y con ruido, un rumbo viejo no debe sacar de la ruta al conductor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prep, matchPosition, acceptFix } from '../../navcore.js';
import { carRoute, carCoords, resample, offset } from './helpers.js';

function drive({ noise, v, step }) {
  const N = prep(structuredClone(carRoute())); N.mode = 'car';
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // determinista
  let last = null, run = 0, maxRun = 0, t = 1_000_000;
  for (const p of resample(carCoords(), step)) {
    t += step / v * 1000;
    const q = offset(p, rnd() * 360, rnd() * noise);
    const cur = { lat: q.lat, lng: q.lng, acc: 20, speed: v, heading: null, t };
    const f = acceptFix(last, cur, true); if (!f.accept) continue;
    Object.assign(cur, { speed: f.speed, heading: f.heading, headingFresh: f.headingFresh }); if (f.feed) last = cur;
    const m = matchPosition(N, cur), tol = Math.max(40, cur.acc * 1.2);
    run = m.d > tol ? run + 1 : 0; maxRun = Math.max(maxRun, run);
  }
  return maxRun;
}
test('sin rumbo del GPS, ±5 m a 10 m/s: nunca 3 fijos seguidos fuera de ruta', () => assert.ok(drive({ noise: 5, v: 10, step: 10 }) < 3));
test('sin rumbo del GPS, ±8 m a 5 m/s (con giros): nunca 3 fijos seguidos fuera de ruta', () => assert.ok(drive({ noise: 8, v: 5, step: 5 }) < 3));
test('acceptFix: un salto del reloj hacia atrás de más de 5 s se acepta y reinicia; uno pequeño se descarta', () => {
  const last = { lat: 40.4, lng: -3.7, acc: 5, speed: 10, heading: 90, t: 10_000_000 };
  assert.equal(acceptFix(last, { ...last, t: last.t - 2000 }, true).accept, false);
  const r = acceptFix(last, { ...last, speed: null, heading: null, t: last.t - 3600_000 }, true); assert.equal(r.accept, true); assert.equal(r.reset, true);
});
test('acceptFix: el rumbo heredado no es "fresco"', () => {
  const last = { lat: 40.4, lng: -3.7, acc: 5, speed: 10, heading: 90, t: 1000 };
  assert.equal(acceptFix(last, { lat: 40.4, lng: -3.7, acc: 20, speed: 10, heading: null, t: 2000 }, true).headingFresh, false);
  assert.equal(acceptFix(last, { lat: 40.4, lng: -3.7, acc: 20, speed: 10, heading: 45, t: 2000 }, true).headingFresh, true);
});
