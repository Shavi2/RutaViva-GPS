// Vehículo: mallas de todos los modelos, limpieza de lo guardado, nivel de gráficos y lista de archivos del service worker.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { construirVehiculo, MAT } from '../../vehiculo-malla.js';
import { TIPOS, NOMBRE, COLORES, DEFECTO, limpiarVehiculo } from '../../vehiculo-op.js';
import { nivelPara, resumir } from '../../escena.js';

describe('modelos', () => {
  for (const m of [...TIPOS, 'bici', 'peaton']) test(m + ': malla sana y con medidas creíbles', () => {
    for (const extra of [{}, { franjas: true, aleron: true, baca: true, techoSolar: false, llanta: 'multi' }, { llanta: 'aero' }]) {
      const g = construirVehiculo(Object.assign({}, DEFECTO, { modelo: m }, extra)), n = g.mat.length;
      assert.ok(n > 10 && g.idx.length % 3 === 0); assert.equal(g.pos.length, n * 3); assert.equal(g.nor.length, n * 3); assert.equal(g.uv.length, n * 2); assert.ok(g.idx.every(i => i < n)); assert.ok([...g.pos, ...g.nor, ...g.uv].every(Number.isFinite));
      let x0 = 9, x1 = -9, z0 = 9, z1 = -9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, g.pos[i * 3]); x1 = Math.max(x1, g.pos[i * 3]); z0 = Math.min(z0, g.pos[i * 3 + 2]); z1 = Math.max(z1, g.pos[i * 3 + 2]); }
      assert.ok(Math.abs(x1 - x0 - g.largo) < .9, `largo ${x1 - x0} frente a ${g.largo}`); assert.ok(z0 > -.05 && z1 < 3.6, 'apoyado en el suelo'); assert.ok(g.idx.length / 3 < 32000, 'demasiados triángulos: ' + g.idx.length / 3);
    }
  });
  test('los coches llevan faros, pilotos, intermitentes a cada lado y matrícula', () => {
    for (const m of ['compacto', 'berlina', 'suv', 'deportivo', 'furgoneta', 'pickup', 'moto']) {
      const g = construirVehiculo({ ...DEFECTO, modelo: m }), lado = k => { let s = 0, n = 0; g.mat.forEach((v, i) => { if (v === k) { s += g.pos[i * 3 + 1]; n++; } }); return n ? s / n : NaN; };
      for (const k of ['faro', 'piloto', 'matricula']) assert.ok([...g.mat].includes(MAT[k]), m + ' sin ' + k); assert.ok(lado(MAT.interIzq) > 0 && lado(MAT.interDer) < 0, m + ': intermitentes cambiados'); assert.ok(g.luces && g.luces.x > 0);
    }
  });
});

describe('lo guardado', () => {
  test('valores por defecto y basura', () => {
    for (const v of [undefined, null, 7, 'x', [], { modelo: 'tanque', color: 'rojo', techo: 'javascript:', acabado: 1, llanta: null, franjas: 'sí', tam: 40, matricula: 5 }]) assert.deepEqual(limpiarVehiculo(v), DEFECTO);
    assert.notEqual(limpiarVehiculo(null), DEFECTO, 'copia, no la misma referencia');
  });
  test('conserva lo válido y limpia la matrícula', () => {
    assert.deepEqual(limpiarVehiculo({ modelo: 'moto', color: '#ABCDEF', techo: '#15181d', acabado: 'mate', llanta: 'aero', franjas: true, tam: 1.3, matricula: '1234 bbb<script>' }), { ...DEFECTO, modelo: 'moto', color: '#abcdef', techo: '#15181d', acabado: 'mate', llanta: 'aero', franjas: true, tam: 1.3, matricula: '1234 BBBS' });
  });
  test('todos los modelos tienen nombre y todos los colores son válidos', () => { for (const t of TIPOS) assert.ok(NOMBRE[t], t); for (const [n, c] of COLORES) assert.ok(n && /^#[0-9a-f]{6}$/.test(c), n); assert.ok(TIPOS.includes(DEFECTO.modelo)); });
});

describe('nivel de gráficos', () => {
  test('según la tarjeta y la memoria', () => {
    const casos = [['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', 8, 'alta'], ['Adreno (TM) 619', 8, 'media'], ['Adreno (TM) 505', 4, 'baja'], ['Mali-G78', 8, 'alta'], ['Mali-G57', 4, 'media'], ['Mali-T830', 3, 'baja'], ['Google SwiftShader', 8, 'baja'], ['Apple GPU', undefined, 'alta'], ['Adreno (TM) 740', 2, 'baja'], ['', undefined, 'alta']];
    for (const [g, m, n] of casos) assert.equal(nivelPara(g, m), n, g + ' ' + m);
  });
  test('resumir conserva los extremos y las esquinas', () => {
    const l = []; for (let i = 0; i <= 20; i++) l.push({ lat: 40, lng: -3 + i * 1e-4 }); for (let i = 1; i <= 20; i++) l.push({ lat: 40 + i * 1e-4, lng: -3 + 20e-4 });
    const r = resumir(l, 3); assert.equal(r.length, 3); assert.deepEqual(r[0], l[0]); assert.deepEqual(r[2], l.at(-1)); assert.deepEqual(r[1], l[20], 'la esquina'); assert.equal(resumir(l.slice(0, 2), 7).length, 2);
  });
});

test('sw.js guarda para usar sin conexión todos los módulos de la app, y todos existen', () => {
  const raiz = new URL('../../', import.meta.url), sw = readFileSync(new URL('sw.js', raiz), 'utf8'), shell = [...sw.slice(sw.indexOf('const SHELL'), sw.indexOf('];', sw.indexOf('const SHELL'))).matchAll(/'\.\/([^']*)'/g)].map(m => m[1]);
  for (const f of readdirSync(raiz).filter(f => f.endsWith('.js') && f !== 'sw.js')) assert.ok(shell.includes(f), f + ' falta en SHELL');
  for (const f of shell) if (f) assert.ok(existsSync(new URL(f, raiz)), f + ' no existe');
});
