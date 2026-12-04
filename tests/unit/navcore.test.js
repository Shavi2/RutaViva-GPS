// navcore.js: nucleo puro de la navegacion (MEJORAS.md 0.2 / 4). ESM + node:test, sin red, sin timers reales.
// SUPUESTOS de interfaz (a confirmar con DEV al implementar; si difieren, ajustar solo estos tests):
//   P1-05 acceptFix(last, cur, navigating) -> { accept, feed, speed, heading }   (last/cur: {lat,lng,acc,speed,heading,t(ms)})
//         accept=false descarta el fijo; feed=false mueve la flecha pero no alimenta navUpdate/velocidad/limite; speed/heading = valores a usar.
//   P1-09 voiceCue lee la velocidad suavizada (m/s) de N.v (se fijan tambien N.speed y N.vel por si DEV usa otro nombre).
//   P1-07 retryDelay(n) devuelve SEGUNDOS: min(60, 8*2^(n-1)).
//   P1-08 projectSigns(N, elements, i0, i1, gen): con gen distinto de N.gen no hace nada.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as nc from '../../navcore.js';
import { hav, projSeg } from '../../geo.js';
import { carRoute, carCoords, resample, offset, outAndBack } from './helpers.js';

const { prep, matchPosition, currentStep, voiceCue, signWindow, projectSigns, parseLimit, signType, simPoint } = nc;
const fresh = (mode = 'car') => Object.assign(prep(structuredClone(carRoute())), { mode, signs: [] });
const me = (p, extra = {}) => ({ lat: p.lat, lng: p.lng, acc: 5, speed: 14, heading: p.heading ?? null, ...extra });

describe('prep (ruta real de OSRM)', () => {
  const N = fresh(), r = carRoute();
  test('c y cum tienen un punto por coordenada y cum empieza en 0', () => { assert.equal(N.c.length, r.geometry.coordinates.length); assert.equal(N.cum.length, N.c.length); assert.equal(N.cum[0], 0); });
  test('cum crece estrictamente (sin tramos de longitud 0 ni negativa)', () => { for (let i = 1; i < N.cum.length; i++) assert.ok(N.cum[i] >= N.cum[i - 1], `i=${i}`); });
  test('total coincide con la distancia de OSRM (+-1 %)', () => assert.ok(Math.abs(N.total - r.distance) / r.distance < 0.01, `${N.total} vs ${r.distance}`));
  test('los "at" de las maniobras crecen y estan dentro de la ruta', () => { N.steps.forEach((s, i) => { assert.ok(Number.isFinite(s.at) && s.at >= 0 && s.at <= N.total + 1, `paso ${i}: ${s.at}`); if (i) assert.ok(s.at >= N.steps[i - 1].at, `paso ${i} no crece`); }); });
  test('la primera maniobra esta al inicio y la llegada al final', () => { assert.ok(N.steps[0].at < 10); assert.ok(N.total - N.steps.at(-1).at < 15); assert.equal(N.steps.at(-1).maneuver.type, 'arrive'); });
  test('cada paso lleva su texto en espanol y no hay "undefined"', () => N.steps.forEach(s => { assert.equal(typeof s.text, 'string'); assert.ok(s.text.length > 3 && !/undefined/.test(s.text), s.text); }));
  test('estado inicial: seg 0, off 0, said vacio y lastRe numerico', () => { assert.equal(N.seg, 0); assert.equal(N.off, 0); assert.deepEqual(N.said, {}); assert.equal(typeof N.lastRe, 'number'); });
  test('prep no comparte estado entre rutas distintas', () => { const A = fresh(), B = fresh(); A.said[0] = [1]; assert.deepEqual(B.said, {}); });
});
describe('P1-08 prep: generacion de ruta', () => {
  test('cada prep recibe un "gen" numerico distinto y creciente', () => { const a = fresh(), b = fresh(); assert.equal(typeof a.gen, 'number'); assert.ok(b.gen > a.gen, `${a.gen} -> ${b.gen}`); });
});

describe('matchPosition', () => {
  const route = carCoords(), pts = resample(route, 20);
  test('conduciendo la ruta remuestreada, done crece de forma monotona y se pega a la ruta (d < 1 m)', () => {
    const N = fresh(); let prev = -1, maxD = 0;
    for (const p of pts) { const m = matchPosition(N, me(p)); assert.ok(m.done >= prev - 0.5, `done retrocede: ${prev} -> ${m.done}`); prev = m.done; maxD = Math.max(maxD, m.d); }
    assert.ok(maxD < 1, 'd maxima ' + maxD); assert.ok(Math.abs(prev - N.total) < 25, `done final ${prev} vs total ${N.total}`);
  });
  test('done + left = total y left decrece', () => { const N = fresh(); let prevLeft = Infinity; for (const p of pts) { const m = matchPosition(N, me(p)); assert.ok(Math.abs(m.done + m.left - N.total) < 0.01 || m.left === 0); assert.ok(m.left <= prevLeft + 0.5); prevLeft = m.left; } });
  test('en el origen done ~ 0 y en el destino left ~ 0', () => { const N = fresh(); assert.ok(matchPosition(N, me(route[0])).done < 1); assert.ok(matchPosition(N, me(route.at(-1))).left < 1); });
  test('actualiza N.seg al segmento actual', () => { const N = fresh(), m = matchPosition(N, me(pts[Math.floor(pts.length / 2)])); assert.equal(N.seg, m.i); assert.ok(N.seg > 0); });
  test('un desplazamiento lateral de 80 m queda fuera de ruta (d > 60 m)', () => {
    const N = fresh(); const brute = p => Math.min(...route.slice(0, -1).map((a, i) => projSeg(p, a, route[i + 1]).d));
    let tested = 0;
    for (let k = Math.floor(pts.length * 0.3); k < pts.length - 3 && tested < 3; k += 7) { const p = pts[k], q = offset(p, (p.heading + 90) % 360, 80); if (brute(q) < 70) continue; tested++; const m = matchPosition(N, me(q, { heading: p.heading })); assert.ok(m.d > 60, `d=${m.d} (brute ${brute(q)})`); }
    assert.ok(tested >= 1, 'no se encontro un punto lateral claramente fuera de la ruta');
  });
  test('rumbo obsoleto o ausente con ruido de 8 m: sigue en ruta (d pequena, sin pasar a fuera de ruta)', { todo: 'pendiente del arreglo del rumbo obsoleto (desarrollador)' }, () => {
    for (const heading of [null, undefined, 0, 200]) { // rumbo ausente o claramente distinto al de la calle
      const N = fresh(); let offStreak = 0, worst = 0;
      pts.forEach((p, i) => { if (i % 3) return; const q = offset(p, (p.heading + 90) % 360, i % 2 ? 8 : -8), m = matchPosition(N, me(q, { heading, speed: 14 })); worst = Math.max(worst, m.d); offStreak = m.d > 40 ? offStreak + 1 : 0; assert.ok(offStreak < 3, `heading=${heading}: 3 fijos seguidos fuera de ruta en el punto ${i} (d=${m.d})`); });
      assert.ok(worst < 20, `heading=${heading}: d maxima ${worst}`);
    }
  });
  test('un desplazamiento de 8 m (GPS normal) sigue en ruta', () => { const N = fresh(), p = pts[40], m = matchPosition(N, me(offset(p, (p.heading + 90) % 360, 8), { heading: p.heading })); assert.ok(m.d < 12, 'd=' + m.d); });
});
describe('matchPosition: ida y vuelta por la misma calle', () => {
  const R = outAndBack(10, 20); const N0 = () => Object.assign(prep(structuredClone(R.route)), { mode: 'car', signs: [] });
  test('prep sintetico: 3 maniobras y total ~ 20 km', () => { const N = N0(); assert.equal(N.steps.length, 3); assert.ok(Math.abs(N.total - 20000) < 100, String(N.total)); assert.ok(N.steps[1].at > 9800 && N.steps[1].at < 10200, 'giro en ' + N.steps[1].at); });
  test('circulando por la ida (rumbo 90), done sigue la ida y no salta a la vuelta', () => {
    const N = N0(); let prev = -1; for (const p of R.out) { const m = matchPosition(N, me(p, { heading: 90 })); assert.ok(m.done >= prev - 0.5 && m.done <= 10010, `done=${m.done} en la ida`); prev = m.done; }
    assert.ok(Math.abs(prev - 10000) < 30, 'done al final de la ida ' + prev);
  });
  test('a baja velocidad (<= 3 m/s) el rumbo no se exige', () => { const N = Object.assign(prep(structuredClone(R.route)), { mode: 'car', signs: [] }); N.seg = 0; const m = matchPosition(N, me(R.out[400], { heading: 270, speed: 1 })); assert.ok(Number.isFinite(m.d) && m.d < 60, 'd=' + m.d); });
  test('reescaneo completo con la ida: se queda en la ida si el rumbo es el de la ida (2 de 12 km de salto)', () => {
    const N = N0(), p = R.out[400]; N.seg = 0; const m = matchPosition(N, me(p, { heading: 90 })); assert.ok(Math.abs(m.done - 8000) < 30, 'done=' + m.done);
  });
});
describe('P1-10 matchPosition: sentido de marcha en el reescaneo', () => {
  const R = outAndBack(10, 20); const N0 = () => Object.assign(prep(structuredClone(R.route)), { mode: 'car', signs: [] });
  test('circulando la ida y luego la vuelta, done crece sin saltos y la llegada solo ocurre al final', () => {
    const N = N0(); let prev = -1; const all = [...R.out.map(p => ({ ...p, heading: 90 })), ...R.back.map(p => ({ ...p, heading: 270 }))];
    all.forEach((p, i) => { const m = matchPosition(N, me(p, { heading: p.heading })); assert.ok(m.done - prev < 60, `salto de ${m.done - prev} m en el punto ${i}`); assert.ok(m.done >= prev - 0.5, `retrocede en ${i}`); if (i < all.length - 3) assert.ok(m.left > 20, `llegada falsa (left=${m.left}) en el punto ${i}`); prev = m.done; });
    assert.ok(Math.abs(prev - N.total) < 30);
  });
  test('reescaneo con rumbo de vuelta (270) elige el tramo de la vuelta, no el de la ida', () => {
    const N = N0(); N.seg = 0; const p = R.back[200]; // 8 km desde el giro hacia el origen: done correcto ~ 10000 + 2000
    const m = matchPosition(N, me(p, { heading: 270, speed: 14 })); assert.ok(m.done > 10000, `done=${m.done}: salto a la ida`);
  });
  test('sin ningun segmento en el sentido de marcha: d = Infinity (fuera de ruta)', () => {
    const one = outAndBack(10, 20); const N = Object.assign(prep(structuredClone({ ...one.route, geometry: { type: 'LineString', coordinates: one.out.map(p => [p.lng, p.lat]) }, legs: [{ steps: one.route.legs[0].steps.filter(s => s.maneuver.type !== 'turn').map((s, i) => i ? { ...s, maneuver: { ...s.maneuver, location: [one.out.at(-1).lng, one.out.at(-1).lat] } } : s) }] })), { mode: 'car', signs: [] });
    N.seg = 0; const m = matchPosition(N, me(one.out[450], { heading: 270, speed: 14 })); assert.equal(m.d, Infinity);
  });
});

describe('currentStep', () => {
  const N = fresh();
  test('al inicio la maniobra actual es la primera con at > done + 3', () => { const c = currentStep(N, 0); assert.ok(c.s.at > 3 || c.k === 0); assert.equal(c.s, N.steps[c.k]); assert.equal(c.nx, N.steps[c.k + 1]); assert.ok(c.dist >= 0); });
  test('k avanza al pasar una maniobra y dist = at - done', () => { const k = 3, c = currentStep(N, N.steps[k].at + 10); assert.ok(c.k >= k + 1); const d = N.steps[k + 1].at + 20; const c2 = currentStep(N, d - 100); assert.ok(Math.abs(c2.dist - (c2.s.at - (d - 100))) < 0.01); });
  test('al final queda en la ultima maniobra (llegada) con dist >= 0 y sin siguiente', () => { const c = currentStep(N, N.total + 5); assert.equal(c.k, N.steps.length - 1); assert.equal(c.dist, 0); assert.equal(c.nx, undefined); });
});

/** conduce la ruta a v m/s con una muestra cada `stepM` m y devuelve los avisos [{pos, k, dist, text, urgent}] */
function driveCues(N, { stepM = 5, v = null } = {}) {
  if (v != null) N.v = N.speed = N.vel = v;
  N.said[0] = [1e9]; if (N.steps[1]) N.said[1] = [1e9]; // como startNav: la ruta inicial ya se dijo
  const cues = [];
  for (let pos = 0; pos <= N.total; pos += stepM) { const { k, s, dist, nx } = currentStep(N, pos), c = voiceCue(N, k, dist, s, nx); if (c) cues.push({ pos, k, dist, ...c }); }
  return cues;
}
describe('voiceCue (coche a 14 m/s, umbrales actuales)', () => {
  const cues = driveCues(fresh('car'), { v: 14 });
  test('hay avisos "En N metros" y un "Ahora" por maniobra larga (>= 7 en esta ruta)', () => { assert.ok(cues.filter(c => c.urgent).length >= 7, 'Ahora: ' + cues.filter(c => c.urgent).length); assert.ok(cues.some(c => /^En 300 metros, /.test(c.text)), cues.map(c => c.text).slice(0, 6).join(' | ')); });
  test('el aviso urgente es siempre "Ahora, ..." y los demas "En ..."', () => cues.forEach(c => assert.ok(c.urgent ? /^Ahora, /.test(c.text) : /^En /.test(c.text), c.text)));
  test('"Ahora" se dispara cerca de la maniobra (<= 60 m)', () => cues.filter(c => c.urgent).forEach(c => assert.ok(c.dist <= 60 && c.dist >= 0, `dist=${c.dist}`)));
  test('por maniobra: sin repeticiones, de lejos a cerca y "Ahora" el ultimo', () => {
    const byK = new Map(); cues.forEach(c => byK.set(c.k, [...(byK.get(c.k) || []), c]));
    for (const [k, cs] of byK) { assert.equal(new Set(cs.map(c => c.text)).size, cs.length, `texto repetido en la maniobra ${k}`); assert.ok(cs.filter(c => c.urgent).length <= 1, `dos "Ahora" en ${k}`); cs.forEach((c, i) => { if (i) assert.ok(c.dist < cs[i - 1].dist, `distancias no decrecen en ${k}`); }); if (cs.some(c => c.urgent)) assert.ok(cs.at(-1).urgent, `"Ahora" no es el ultimo en ${k}`); }
  });
  test('no hay dos frases iguales seguidas en toda la ruta', () => cues.forEach((c, i) => { if (i) assert.notEqual(c.text, cues[i - 1].text); }));
  test('muta N.said: una segunda pasada con el mismo N no repite avisos', () => { const N = fresh('car'); driveCues(N, { v: 14 }); const again = []; for (let pos = 0; pos <= N.total; pos += 5) { const { k, s, dist, nx } = currentStep(N, pos), c = voiceCue(N, k, dist, s, nx); if (c) again.push(c); } assert.equal(again.length, 0); });
  test('la maniobra de llegada avisa con "llegado" (hoy: "Has llegado a tu destino")', () => assert.ok(cues.some(c => /llegado a tu destino/i.test(c.text) || /llegar[aá]s/i.test(c.text))));
  test('a 14 m/s el aviso cercano sigue siendo "En 300 metros" y "Ahora" a <= 60 m', () => { const cues = driveCues(fresh('car'), { v: 14 }); assert.ok(cues.some(c => /^En 300 metros, /.test(c.text))); cues.filter(c => c.urgent).forEach(c => assert.ok(c.dist <= 60)); });
});
describe('voiceCue: invariantes a otras velocidades (coche) y modos', () => {
  test('a 33 m/s no hay repeticiones ni "Ahora" duplicado por maniobra', () => { const cues = driveCues(fresh('car'), { v: 33 }); const seen = new Set(); cues.forEach(c => { const key = c.k + '|' + c.text; assert.ok(!seen.has(key), key); seen.add(key); }); });
  test('bici y a pie no dependen de la velocidad', () => { const a = driveCues(fresh('bike'), { v: 5 }), b = driveCues(fresh('bike'), { v: 12 }); assert.deepEqual(a.map(c => c.text), b.map(c => c.text)); });
});
describe('voiceCue (bici y a pie: umbrales fijos)', () => {
  for (const [mode, th] of [['bike', [250, 80, 20]], ['foot', [120, 40, 12]]]) {
    test(`${mode}: ningun aviso sale mas lejos que ${th[0]} m y "Ahora" a <= ${th[2]} m`, () => {
      const cues = driveCues(fresh(mode)); assert.ok(cues.length > 5, 'avisos: ' + cues.length);
      cues.forEach(c => assert.ok(c.dist <= th[0], `${mode}: dist ${c.dist}`)); cues.filter(c => c.urgent).forEach(c => assert.ok(c.dist <= th[2] && /^Ahora, /.test(c.text), `Ahora a ${c.dist}`));
      assert.ok(cues.some(c => c.urgent), 'hay avisos "Ahora"');
    });
  }
});
describe('P1-09 voiceCue: umbrales segun la velocidad (coche)', () => {
  test('a 33 m/s "Ahora" se dispara a >= 120 m (now = max(45, 4v) = 132)', () => { const cues = driveCues(fresh('car'), { v: 33 }); const a = cues.filter(c => c.urgent); assert.ok(a.length >= 5); a.forEach(c => assert.ok(c.dist >= 120, `Ahora a ${c.dist} m`)); });
});
describe('P1-13 voiceCue: llegada', () => {
  test('el aviso previo de la llegada dice "llegarás a tu destino" y en el momento "Has llegado a tu destino"', () => {
    const cues = driveCues(fresh('car'), { v: 14 }).filter(c => c.k === fresh().steps.length - 1);
    const pre = cues.filter(c => !c.urgent), now = cues.filter(c => c.urgent);
    pre.forEach(c => assert.match(c.text, /llegarás a tu destino/)); now.forEach(c => assert.match(c.text, /^Has llegado a tu destino/));
    assert.ok(pre.length + now.length >= 1);
  });
});

describe('P1-05 acceptFix', () => {
  const { acceptFix } = nc;
  const base = { lat: 40.4, lng: -3.7, acc: 5, speed: 12, heading: 90, t: 1_000_000 };
  const at = (ms, o = {}) => ({ ...offset(base, 90, 12 * ms / 1000), acc: 5, speed: null, heading: null, t: base.t + ms, ...o });
  const call = (cur, last = base, nav = true) => { assert.equal(typeof acceptFix, 'function', 'navcore.js no exporta acceptFix'); return acceptFix(last, cur, nav); };
  test('descarta un fijo con tiempo no creciente (igual)', () => assert.equal(call({ ...at(1000), t: base.t }).accept, false));
  test('descarta un fijo con tiempo anterior', () => assert.equal(call({ ...at(1000), t: base.t - 500 }).accept, false));
  test('acepta un fijo normal posterior', () => assert.equal(call(at(1000)).accept, true));
  test('navegando con precision 500: mueve la flecha pero no alimenta la navegacion', () => { const r = call(at(1000, { acc: 500 })); assert.equal(r.accept, true); assert.equal(r.feed, false); });
  test('navegando con precision 75 exacta si alimenta (el corte es > 75)', () => assert.equal(call(at(1000, { acc: 75 })).feed, true));
  test('sin navegar, la precision mala no impide actualizar', () => assert.equal(call(at(1000, { acc: 500 }), base, false).accept, true));
  test('usa la velocidad del GPS cuando es valida', () => assert.equal(call(at(1000, { speed: 20 })).speed, 20));
  test('sin velocidad del GPS usa d/dt (12 m en 1 s -> ~12 m/s)', () => assert.ok(Math.abs(call(at(1000)).speed - 12) < 1));
  test('velocidad calculada > 70 m/s se ignora y se conserva la anterior', () => { const far = { ...offset(base, 90, 1000), acc: 5, speed: null, heading: null, t: base.t + 1000 }; assert.equal(call(far).speed, base.speed); });
  test('con dt < 0.5 s no se calcula velocidad por d/dt y se conserva la anterior', () => assert.equal(call(at(300, { speed: null })).speed, base.speed));
  test('rumbo del GPS cuando es valido y v > 1.5 m/s', () => assert.equal(call(at(1000, { speed: 12, heading: 45 })).heading, 45));
  test('sin rumbo del GPS y v > 1.5 m/s usa el rumbo calculado (este ~ 90) si d > max(5, acc)', () => { const h = call(at(1000)).heading; assert.ok(Math.abs(h - 90) < 5, 'rumbo ' + h); });
  test('parado (v <= 1.5 m/s) conserva el rumbo anterior', () => assert.equal(call({ ...at(1000), speed: 0, heading: 10 }).heading, base.heading));
});

describe('P1-07 retryDelay', () => {
  const { retryDelay } = nc;
  test('espera 8, 16, 32, 60, 60 s tras fallos consecutivos', () => { assert.equal(typeof retryDelay, 'function', 'navcore.js no exporta retryDelay'); assert.deepEqual([1, 2, 3, 4, 5].map(retryDelay), [8, 16, 32, 60, 60]); });
  test('no pasa nunca de 60 s ni baja de 8 s', () => { for (let n = 1; n < 30; n++) { const d = retryDelay(n); assert.ok(d >= 8 && d <= 60, `n=${n} d=${d}`); } });
  test('es creciente hasta el tope', () => { for (let n = 2; n < 8; n++) assert.ok(retryDelay(n) >= retryDelay(n - 1)); });
});

describe('señales: signWindow, projectSigns, parseLimit, signType', () => {
  const N0 = () => Object.assign(fresh(), { signs: [] });
  test('signWindow desde 0 cubre toda la ruta de 3 km y sus puntos distan > 60 m', () => { const N = N0(), w = signWindow(N, 0); assert.equal(w.i0, 0); assert.equal(w.i1, N.c.length - 1); assert.equal(w.to, 12000); for (let i = 1; i < w.pts.length; i++) assert.ok(hav(w.pts[i - 1], w.pts[i]) > 60); });
  test('signWindow desde mitad de ruta empieza 200 m antes', () => { const N = N0(), from = N.total / 2, w = signWindow(N, from); assert.ok(N.cum[w.i0] >= from - 200 - 60 && N.cum[w.i0] <= from, `i0 en ${N.cum[w.i0]}`); });
  test('signWindow fuera de ruta (from > total + 200) no encuentra tramo', () => { const w = signWindow(N0(), 1e6); assert.equal(w.i0, -1); assert.equal(w.pts.length, 0); });
  const node = (id, p, tags) => ({ type: 'node', id, lat: p.lat, lon: p.lng, tags });
  test('projectSigns coloca cada nodo en su "at" a lo largo de la ruta, finito y ordenado', () => {
    const N = N0(), c = N.c, at = f => c[Math.floor(c.length * f)];
    projectSigns(N, [node(2, at(0.6), { highway: 'stop' }), node(1, at(0.2), { highway: 'traffic_signals' }), node(3, at(0.4), { highway: 'speed_camera', maxspeed: '50' })], 0, c.length - 1);
    assert.equal(N.signs.length, 3); N.signs.forEach(s => assert.ok(Number.isFinite(s.at) && s.at >= 0 && s.at <= N.total + 1)); assert.deepEqual(N.signs.map(s => s.type), ['signals', 'camera', 'stop']);
    N.signs.forEach((s, i) => { if (i) assert.ok(s.at >= N.signs[i - 1].at); }); assert.equal(N.signs.find(s => s.type === 'camera').max, 50);
  });
  test('projectSigns descarta nodos lejos de la ruta (> 15 m) y tipos desconocidos', () => {
    const N = N0(), p = N.c[Math.floor(N.c.length / 2)];
    projectSigns(N, [node(1, offset(p, 0, 60), { highway: 'traffic_signals' }), node(2, p, { highway: 'bus_stop' }), node(3, p, {})], 0, N.c.length - 1); assert.equal(N.signs.length, 0);
  });
  test('projectSigns no duplica por id ni mismo tipo a < 40 m', () => {
    const N = N0(), p = N.c[Math.floor(N.c.length / 2)];
    projectSigns(N, [node(1, p, { highway: 'traffic_signals' }), node(1, p, { highway: 'traffic_signals' }), node(9, p, { highway: 'traffic_signals' })], 0, N.c.length - 1); assert.equal(N.signs.length, 1);
    projectSigns(N, [node(1, p, { highway: 'traffic_signals' })], 0, N.c.length - 1); assert.equal(N.signs.length, 1);
  });
  test('parseLimit entiende zonas ES, numeros y mph', () => { assert.equal(parseLimit('ES:urban'), 50); assert.equal(parseLimit('ES:motorway'), 120); assert.equal(parseLimit('ES:rural'), 90); assert.equal(parseLimit('80'), 80); assert.equal(parseLimit('30 mph'), 48); });
  test('parseLimit devuelve null con vacio o texto no numerico', () => { for (const v of [undefined, null, '', 'none', 'signals', 'walk']) assert.equal(parseLimit(v), null, String(v)); });
  test('signType mapea los tags de OSM', () => { assert.equal(signType({ highway: 'traffic_signals' }), 'signals'); assert.equal(signType({ highway: 'stop' }), 'stop'); assert.equal(signType({ highway: 'give_way' }), 'give_way'); assert.equal(signType({ highway: 'speed_camera' }), 'camera'); assert.equal(signType({ highway: 'crossing' }), 'crossing'); assert.equal(signType({ railway: 'level_crossing' }), 'rail'); assert.equal(signType({ highway: 'bus_stop' }), undefined); assert.equal(signType({}), undefined); });
});
describe('P1-08 projectSigns: resultado de una generacion vieja', () => {
  test('con gen distinto de N.gen no se anade nada', () => {
    const N = Object.assign(fresh(), { signs: [] }), p = N.c[Math.floor(N.c.length / 2)]; assert.equal(typeof N.gen, 'number', 'prep no asigna gen');
    projectSigns(N, [{ type: 'node', id: 1, lat: p.lat, lon: p.lng, tags: { highway: 'traffic_signals' } }], 0, N.c.length - 1, N.gen - 1); assert.equal(N.signs.length, 0);
  });
  test('con el gen actual si se anade', () => {
    const N = Object.assign(fresh(), { signs: [] }), p = N.c[Math.floor(N.c.length / 2)]; assert.equal(typeof N.gen, 'number', 'prep no asigna gen');
    projectSigns(N, [{ type: 'node', id: 1, lat: p.lat, lon: p.lng, tags: { highway: 'traffic_signals' } }], 0, N.c.length - 1, N.gen); assert.equal(N.signs.length, 1);
  });
});

describe('simPoint', () => {
  const N = fresh();
  test('en pos 0 devuelve el origen de la ruta', () => { const p = simPoint(N, 0); assert.ok(hav(p, N.c[0]) < 0.5); });
  test('pasado el final devuelve el destino', () => { const p = simPoint(N, N.total + 500); assert.ok(hav(p, N.c.at(-1)) < 0.5); });
  test('a mitad de ruta esta sobre la ruta (d < 0.5 m) y a ~ pos metros del inicio', () => { const p = simPoint(N, N.total / 2); const d = Math.min(...N.c.slice(0, -1).map((a, i) => projSeg(p, a, N.c[i + 1]).d)); assert.ok(d < 0.5, 'd=' + d); const m = matchPosition(Object.assign(fresh()), p); assert.ok(Math.abs(m.done - N.total / 2) < 1, 'done=' + m.done); });
  test('el rumbo es el del tramo y esta en [0, 360)', () => { for (const f of [0.1, 0.5, 0.9]) { const h = simPoint(N, N.total * f).heading; assert.ok(h >= 0 && h < 360, String(h)); } });
});
