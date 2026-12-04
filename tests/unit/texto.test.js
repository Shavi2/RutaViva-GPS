// texto.js: formatos y frases en español (MEJORAS.md 0.2 / 4 / P1-13). ESM + node:test, sin red.
// Los casos que dependen de P1-13 (aun sin implementar) van en bloques con `todo`: node --test los ejecuta pero no rompe el resultado.
// Para activar un caso: quitar la clave `todo` del describe/test correspondiente cuando el item este fusionado.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDist, fmtVoice, fmtDur, fmtDurV, clock, lower, osmLink, DIR, ANG, ORD, instr } from '../../texto.js';

const step = (type, modifier, name, extra = {}) => ({ name, maneuver: { type, ...(modifier ? { modifier } : {}), ...(extra.exit ? { exit: extra.exit } : {}) }, ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'exit')) });
const PEND13 = { todo: 'pendiente de P1-13' };

describe('fmtVoice (comportamiento actual correcto)', () => {
  for (const [m, exp] of [[49, '50 metros'], [50, '50 metros'], [300, '300 metros'], [320, '300 metros'], [330, '350 metros'], [1500, '1,5 kilómetros'], [12000, '12 kilómetros'], [2000, '2 kilómetros']]) {
    test(`fmtVoice(${m}) = "${exp}"`, () => assert.equal(fmtVoice(m), exp));
  }
  test('de 50 a 950 m redondea a 50 y nunca dice "1000 metros"', () => { for (let m = 50; m < 950; m += 7) { const t = fmtVoice(m); assert.match(t, /^\d+ metros$/); assert.equal(parseInt(t) % 50, 0, t); } });
});
describe('P1-13 fmtVoice: tabla completa del plan', PEND13, () => {
  for (const [m, exp] of [[20, '20 metros'], [990, 'un kilómetro'], [1000, 'un kilómetro'], [1049, 'un kilómetro']]) {
    test(`fmtVoice(${m}) = "${exp}"`, PEND13, () => assert.equal(fmtVoice(m), exp));
  }
});

describe('fmtDurV (comportamiento actual correcto)', () => {
  for (const [s, exp] of [[120, '2 minutos'], [600, '10 minutos'], [3600, 'una hora'], [7200, '2 horas'], [7500, '2 horas y 5 minutos'], [5400, 'una hora y 30 minutos']]) {
    test(`fmtDurV(${s}) = "${exp}"`, () => assert.equal(fmtDurV(s), exp));
  }
});
describe('P1-13 fmtDurV: singulares', PEND13, () => {
  for (const [s, exp] of [[60, 'un minuto'], [3660, 'una hora y un minuto']]) {
    test(`fmtDurV(${s}) = "${exp}"`, PEND13, () => assert.equal(fmtDurV(s), exp));
  }
});

describe('fmtDist / fmtDur / clock / lower / osmLink', () => {
  test('fmtDist redondea a 10 m por debajo del km', () => { assert.equal(fmtDist(0), '0 m'); assert.equal(fmtDist(94), '90 m'); assert.equal(fmtDist(96), '100 m'); });
  test('fmtDist usa coma decimal con un decimal hasta 10 km y sin decimales despues', () => { assert.equal(fmtDist(1500), '1,5 km'); assert.equal(fmtDist(3108), '3,1 km'); assert.equal(fmtDist(12000), '12 km'); });
  test('P1-13 fmtDist(995) = "1 km" (no "1000 m")', PEND13, () => assert.equal(fmtDist(995), '1 km'));
  test('fmtDur: minutos y horas', () => { assert.equal(fmtDur(474), '8 min'); assert.equal(fmtDur(3600), '1 h 0 min'); assert.equal(fmtDur(5400), '1 h 30 min'); });
  test('clock da HH:MM en 24 h', () => assert.match(clock(new Date(2026, 0, 1, 9, 5)), /^09:05$/));
  test('lower baja solo la primera letra', () => { assert.equal(lower('Gira a la izquierda'), 'gira a la izquierda'); assert.equal(lower('AB'), 'aB'); });
  test('osmLink genera el enlace con 5 decimales', () => assert.equal(osmLink({ lat: 40.4168, lng: -3.7038 }), 'https://www.openstreetmap.org/?mlat=40.41680&mlon=-3.70380#map=17/40.41680/-3.70380'));
  test('DIR, ANG y ORD cubren los 8 modificadores y 8 ordinales', () => { for (const k of ['left', 'right', 'slight left', 'slight right', 'sharp left', 'sharp right', 'straight', 'uturn']) { assert.ok(DIR[k], k); assert.ok(k in ANG, k); } assert.equal(ORD[3], 'tercera'); assert.equal(ANG.left, -90); assert.equal(ANG.right, 90); });
});

describe('instr: casos actuales correctos', () => {
  const cases = [
    ['depart con calle', step('depart', 'right', 'Calle de Tetuán'), 'Comienza la ruta por Calle de Tetuán'],
    ['depart sin calle', step('depart', 'right', ''), 'Comienza la ruta'],
    ['turn left', step('turn', 'left', 'Plaza del Carmen'), 'Gira a la izquierda por Plaza del Carmen'],
    ['turn right', step('turn', 'right', 'Gran Vía'), 'Gira a la derecha por Gran Vía'],
    ['turn slight left', step('turn', 'slight left', 'Calle X'), 'Gira ligeramente a la izquierda por Calle X'],
    ['turn sharp right', step('turn', 'sharp right', 'Calle X'), 'Gira muy cerrado a la derecha por Calle X'],
    ['turn right sin nombre', step('turn', 'right', ''), 'Gira a la derecha'],
    ['turn straight', step('turn', 'straight', 'Calle X'), 'Sigue recto por Calle X'],
    ['turn uturn', step('turn', 'uturn', 'Calle X'), 'Haz un cambio de sentido por Calle X'],
    ['rotonda salida 3', step('roundabout', 'right', 'Avenida Y', { exit: 3 }), 'En la rotonda, toma la tercera salida hacia Avenida Y'],
    ['rotary salida 2', step('rotary', 'right', 'Avenida de la Ciudad de Barcelona', { exit: 2 }), 'En la rotonda, toma la segunda salida hacia Avenida de la Ciudad de Barcelona'],
    ['rotonda salida 9 (sin ordinal)', step('roundabout', 'right', 'Z', { exit: 9 }), 'En la rotonda, toma la 9ª salida hacia Z'],
    ['rotonda sin salida', step('roundabout', 'right', 'Z'), 'Entra en la rotonda hacia Z'],
    ['exit rotary', step('exit rotary', 'straight', 'Paseo del Prado'), 'Sal de la rotonda hacia Paseo del Prado'],
    ['exit roundabout sin nombre', step('exit roundabout', 'straight', ''), 'Sal de la rotonda'],
    ['merge con modificador', step('merge', 'left', 'A-3'), 'Incorpórate a la izquierda por A-3'],
    ['merge sin modificador', step('merge', '', 'A-3'), 'Incorpórate por A-3'],
    ['on ramp', step('on ramp', 'right', 'M-30'), 'Toma el acceso a la derecha hacia M-30'],
    ['on ramp recto', step('on ramp', 'straight', 'M-30'), 'Toma el acceso hacia M-30'],
    ['off ramp', step('off ramp', 'right', 'Toledo'), 'Toma la salida a la derecha hacia Toledo'],
    ['off ramp recto', step('off ramp', 'straight', 'Toledo'), 'Toma la salida hacia Toledo'],
    ['fork izquierda', step('fork', 'slight left', 'A-4'), 'En la bifurcación, mantente a la izquierda hacia A-4'],
    ['fork derecha', step('fork', 'right', ''), 'En la bifurcación, mantente a la derecha'],
    ['end of road izquierda', step('end of road', 'left', 'Calle Z'), 'Al final de la vía, gira a la izquierda por Calle Z'],
    ['end of road derecha', step('end of road', 'right', 'Calle Z'), 'Al final de la vía, gira a la derecha por Calle Z'],
    ['continue recto', step('continue', 'straight', 'Calle Mayor'), 'Continúa recto por Calle Mayor'],
    ['continue izquierda', step('continue', 'slight left', 'Calle Mayor'), 'Continúa ligeramente a la izquierda por Calle Mayor'],
    ['new name', step('new name', 'straight', 'Calle Nueva'), 'Continúa recto por Calle Nueva'],
    ['arrive', step('arrive', 'left', ''), 'Has llegado a tu destino'],
    ['usa ref si no hay nombre', { name: '', ref: 'M-30', maneuver: { type: 'turn', modifier: 'left' } }, 'Gira a la izquierda por M-30']
  ];
  for (const [name, s, exp] of cases) test(name, () => assert.equal(instr(s), exp));
  test('toda maniobra del fixture real de OSRM produce texto no vacio y sin "undefined"', async () => {
    const { readFileSync } = await import('node:fs'); const fx = JSON.parse(readFileSync(new URL('../fixtures/osrm-car.json', import.meta.url)));
    for (const s of fx.routes[0].legs[0].steps) { const t = instr(s); assert.ok(t.length > 3 && !/undefined|\bnull\b/.test(t), t); }
  });
});

describe('P1-13 instr: español correcto', PEND13, () => {
  test('notification sin modificador: "Continúa por X"', PEND13, () => assert.equal(instr(step('notification', '', 'Calle X')), 'Continúa por Calle X'));
  test('notification sin modificador ni nombre: "Sigue la ruta"', PEND13, () => assert.equal(instr(step('notification', '', '')), 'Sigue la ruta'));
  test('tipo desconocido sin modificador no genera "Gira  por"', PEND13, () => assert.doesNotMatch(instr(step('use lane', '', 'Calle X')), /^Gira\s+por/));
  test('continue + uturn: "Haz un cambio de sentido"', PEND13, () => assert.match(instr(step('continue', 'uturn', 'Calle X')), /^Haz un cambio de sentido/));
  test('end of road + straight: "Al final de la vía, continúa"', PEND13, () => assert.match(instr(step('end of road', 'straight', 'Calle X')), /^Al final de la vía, continúa/));
  test('off ramp con exits y destinations: "Toma la salida 12 hacia Toledo"', PEND13, () => assert.equal(instr(step('off ramp', 'right', 'A-42', { exits: '12', destinations: 'Toledo' })), 'Toma la salida 12 hacia Toledo'));
  test('on ramp con destinations: usa el destino en vez de la via', PEND13, () => assert.match(instr(step('on ramp', 'right', 'M-30', { destinations: 'Valencia' })), /hacia Valencia/));
});
