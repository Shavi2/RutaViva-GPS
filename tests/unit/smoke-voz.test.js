// Cola de voz (voz.js) con un speechSynthesis falso: avisos de seguridad frente a frases urgentes.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const spoken = []; let current = null, endMs = 40;
before(() => {
  globalThis.window = globalThis;
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  globalThis.speechSynthesis = {
    getVoices: () => [{ name: 'Monica', lang: 'es-ES' }],
    speak(u) { spoken.push(u.text); current = u; setTimeout(() => { if (current === u) { current = null; u.onend && u.onend(); } }, endMs); },
    cancel() { current = null; } // cortar: el onend de la frase cortada no llega
  };
});
let speak;
const wait = ms => new Promise(r => setTimeout(r, ms));
const idle = async () => { let n = -1, quiet = 0; while (quiet < 700) { await wait(50); if (current || spoken.length !== n) { n = spoken.length; quiet = 0; } else quiet += 50; } }; // hasta 700 ms sin voz
beforeEach(async () => { ({ speak } = await import('../../voz.js')); await idle(); spoken.length = 0; endMs = 40; });

test('un aviso de señal en cola sobrevive a una frase urgente y se dice una vez, después de ella', async () => {
  endMs = 300; speak('Frase larga que está sonando');
  speak('Radar fijo a 300 metros, límite 50', false, 'repeat'); speak('Semáforo a 150 metros', false, true);
  speak('Ahora, gira a la derecha', true); await idle();
  assert.deepEqual(spoken, ['Frase larga que está sonando', 'Ahora, gira a la derecha', 'Radar fijo a 300 metros, límite 50', 'Semáforo a 150 metros']);
});
test("'repeat' que terminó con normalidad no se repite", async () => {
  speak('Límite de velocidad, 50', false, 'repeat'); await wait(300); speak('Ahora, gira a la izquierda', true); await idle();
  assert.deepEqual(spoken, ['Límite de velocidad, 50', 'Ahora, gira a la izquierda']);
});
test("'repeat' cortado al principio se repite una sola vez", async () => {
  endMs = 300; speak('Atención, policía a 300 metros', false, 'repeat'); await wait(10);
  speak('Ahora, gira a la izquierda', true); await wait(5); speak('Ahora, gira a la derecha', true); await idle();
  assert.equal(spoken.filter(t => /policía/.test(t)).length, 2, spoken.join(' | '));
});
test('el aviso de exceso de velocidad cortado no se repite', async () => {
  endMs = 300; speak('Atención, vas a 72. El límite es 50', false, true); await wait(10);
  speak('Ahora, gira a la izquierda', true); await idle();
  assert.deepEqual(spoken, ['Atención, vas a 72. El límite es 50', 'Ahora, gira a la izquierda']);
});
