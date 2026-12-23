/* Vehículos en 3D generados por código (puro: sin DOM ni WebGL). Metros; x adelante, y a la izquierda, z arriba.
   Cada modelo devuelve { pos, nor, mat, uv, idx, largo, ancho, alto, luces } listo para subir a la tarjeta gráfica. */
import { clamp, mix, smooth, cross, norm3, dot } from './mate.js';

/* materiales: el color de cada uno lo decide vehiculo.js */
export const MAT = { pintura: 0, cristal: 1, negro: 2, cromo: 3, faro: 4, piloto: 5, interIzq: 6, interDer: 7, matricula: 8, techo: 9, franja: 10, goma: 11, llanta: 12, ropa: 13, casco: 14, piel: 15, hueco: 16, blanco: 17, freno: 18, faroBase: 19 };
const M = MAT;

/* interpolación cúbica monótona por puntos [x, y] ordenados por x */
export function curva(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return x => {
    if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

export class Malla {
  constructor() { this.pos = []; this.nor = []; this.mat = []; this.uv = []; this.idx = []; }
  v(p, n, m, u = 0, w = 0) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.mat.push(m); this.uv.push(u, w); return this.mat.length - 1; }
  /* cuadrilátero plano a-b-c-d; se orienta hacia fuera de `centro` */
  quad(a, b, c, d, m, centro) {
    let n = norm3(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]])), p = [a, b, c, d], t = [[0, 0], [1, 0], [1, 1], [0, 1]];
    if (centro && dot(n, [a[0] - centro[0], a[1] - centro[1], a[2] - centro[2]]) < 0) { n = [-n[0], -n[1], -n[2]]; p = [a, d, c, b]; t = [t[0], t[3], t[2], t[1]]; }
    const i = p.map((q, k) => this.v(q, n, m, t[k][0], t[k][1]))[0]; this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  /* superficie f(u, v) → [x, y, z] con normales suaves. o: { centro, off (desplaza hacia fuera), cerrada (u da la vuelta), mats(i, j) } */
  rejilla(f, nu, nv, m, o = {}) {
    const P = [], N = [], at = (i, j) => P[clamp(i, 0, nu) * (nv + 1) + clamp(j, 0, nv)];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(f(i / nu, j / nv));
    const wrap = i => o.cerrada ? (i + nu) % nu : i; let s = 0;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = at(wrap(i + 1), j), b = at(o.cerrada && i === 0 ? nu - 1 : i - 1, j), c = at(i, j + 1), d = at(i, j - 1);
      let n = cross([a[0] - b[0], a[1] - b[1], a[2] - b[2]], [c[0] - d[0], c[1] - d[1], c[2] - d[2]]);
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) { // polo: usa la fila o columna vecina
        const j2 = j === 0 ? 1 : j === nv ? nv - 1 : j, i2 = i === 0 ? 1 : i === nu ? nu - 1 : i;
        const a2 = at(wrap(i2 + 1), j2), b2 = at(i2 - 1, j2), c2 = at(i2, j2 + 1), d2 = at(i2, j2 - 1);
        n = cross([a2[0] - b2[0], a2[1] - b2[1], a2[2] - b2[2]], [c2[0] - d2[0], c2[1] - d2[1], c2[2] - d2[2]]);
      }
      n = norm3(n); N.push(n);
      const p = at(i, j), c0 = o.centro || [0, 0, 0]; s += dot(n, norm3([p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]]));
    }
    const g = s < 0 ? -1 : 1, off = (o.off || 0), base = this.mat.length;
    for (let k = 0; k < P.length; k++) { const n = [N[k][0] * g, N[k][1] * g, N[k][2] * g], p = P[k]; this.v([p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off], n, m, Math.floor(k / (nv + 1)) / nu, (k % (nv + 1)) / nv); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = base + i * (nv + 1) + j, b = a + nv + 1;
      if (g > 0) this.idx.push(a, b, b + 1, a, b + 1, a + 1); else this.idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    return this;
  }
  elipsoide(c, r, m, nu = 14, nv = 9) {
    return this.rejilla((u, v) => { const a = u * 2 * Math.PI, b = (v - .5) * Math.PI, k = Math.cos(b); return [c[0] + r[0] * Math.cos(a) * k, c[1] + r[1] * Math.sin(a) * k, c[2] + r[2] * Math.sin(b)]; }, nu, nv, m, { centro: c, cerrada: true });
  }
  /* tubo con extremos redondeados entre a y b (radios ra, rb) */
  capsula(a, b, ra, rb, m, n = 9) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1e-6, z = norm3(d), x = norm3(cross(Math.abs(z[2]) < .9 ? [0, 0, 1] : [1, 0, 0], z)), y = cross(z, x);
    const filas = [[-ra, 0], [-ra * .7, ra * .7], [0, ra], [L, rb], [L + rb * .7, rb * .7], [L + rb, 0]], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    return this.rejilla((u, v) => { const k = Math.min(5, Math.round(v * 5)), [h, r] = filas[k], t = u * 2 * Math.PI, p = Math.cos(t) * r, q = Math.sin(t) * r; return [a[0] + z[0] * h + x[0] * p + y[0] * q, a[1] + z[1] * h + x[1] * p + y[1] * q, a[2] + z[2] * h + x[2] * p + y[2] * q]; }, n, 5, m, { centro: c, cerrada: true });
  }
  /* perfil [[radio, y]...] girado alrededor de un eje paralelo a y que pasa por (cx, cz) */
  torno(cx, cz, perfil, m, n = 28, centro) {
    const k = perfil.length - 1;
    return this.rejilla((u, v) => { const [r, y] = perfil[Math.round(v * k)], t = u * 2 * Math.PI; return [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]; }, n, k, m, { centro: centro || [cx, perfil.reduce((s, p) => s + p[1], 0) / perfil.length, cz], cerrada: true });
  }
  caja(x0, x1, y0, y1, z0, z1, m) {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], q = (a, b, d, e) => this.quad(a, b, d, e, m, c);
    q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]); q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]); return this;
  }
  /* contorno 2D [[x, y]...] convexo o en flecha, levantado de z0 a z1 con el borde superior biselado */
  prisma(pts, z0, z1, bisel, m, mTop = m) {
    const n = pts.length, c = [pts.reduce((s, p) => s + p[0], 0) / n, 0, (z0 + z1) / 2], arr = pts.map((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], e1 = norm3([p[0] - a[0], p[1] - a[1], 0]), e2 = norm3([b[0] - p[0], b[1] - p[1], 0]);
      const k = 1 + dot(e1, e2), nx = -(e1[1] + e2[1]) / k, ny = (e1[0] + e2[0]) / k; return [p[0] + nx * bisel, p[1] + ny * bisel];
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = pts[i], b = pts[j], d = arr[i], e = arr[j], zb = z1 - bisel * .8, out = [(a[0] + b[0]) / 2 - (a[1] - b[1]) * -.01, (a[1] + b[1]) / 2, 0];
      const e1 = norm3([b[0] - a[0], b[1] - a[1], 0]), inn = [out[0] - e1[1] * 5, out[1] + e1[0] * 5, c[2]]; // punto hacia dentro del contorno (antihorario)
      this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], zb], [a[0], a[1], zb], m, inn);
      this.quad([a[0], a[1], zb], [b[0], b[1], zb], [e[0], e[1], z1], [d[0], d[1], z1], mTop, [inn[0], inn[1], z0 - 5]);
    }
    return arr;
  }
  salida(extra) {
    return Object.assign({ pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), mat: new Float32Array(this.mat), uv: new Float32Array(this.uv), idx: new Uint32Array(this.idx) }, extra);
  }
}

/* ---------- ruedas ---------- */
/* s = +1 rueda izquierda (cara hacia +y), -1 derecha */
function rueda(G, x, y, R, w, s, llanta, disco = true) {
  const o = y + s * w / 2, i = y - s * w / 2, c = [x, y, R], ri = R * .70;
  G.torno(x, R, [[ri, i], [R * .86, i], [R * .965, mix(i, o, .06)], [R, mix(i, o, .2)], [R, mix(i, o, .8)], [R * .965, mix(i, o, .94)], [R * .86, o], [ri, o - s * .012]], M.goma, 30, c);
  G.torno(x, R, [[ri, o - s * .012], [ri * .965, o - s * .004], [ri * .93, o - s * .02], [ri * .9, o - s * .07]], M.llanta, 30, [x, o - s * .5, R]);
  G.torno(x, R, [[ri * .92, o - s * .075], [.001, o - s * .075]], M.hueco, 20, [x, o - s * 1, R]);
  if (disco) G.torno(x, R, [[ri * .62, o - s * .06], [ri * .2, o - s * .06]], M.freno, 20, [x, o - s * 1, R]);
  const radio = (a, r0, r1, a0, a1, y0, y1) => { // radio de llanta: trapecio con algo de relieve
    const p = (r, d, yy) => { const t = a + d / r; return [x + Math.cos(t) * r, yy, R + Math.sin(t) * r]; };
    G.quad(p(r0, -a0, y0), p(r1, -a1, y1), p(r1, a1, y1), p(r0, a0, y0), M.llanta, [x, y0 - s * 5, R]);
    for (const k of [-1, 1]) G.quad(p(r0, k * a0, y0), p(r1, k * a1, y1), p(r1, k * a1, y1 - s * .035), p(r0, k * a0, y0 - s * .035), M.llanta, p((r0 + r1) / 2, 0, y0));
  };
  const y0 = o - s * .022, y1 = o - s * .010, r0 = ri * .16, r1 = ri * .95;
  if (llanta === 'multi') for (let k = 0; k < 10; k++) radio(k * Math.PI / 5, r0, r1, .013, .016, y0, y1);
  else if (llanta === 'aero') {
    G.torno(x, R, [[r1, y1], [ri * .55, o - s * .001], [.001, o - s * .004]], M.llanta, 30, [x, o - s * 1, R]);
    for (let k = 0; k < 5; k++) { const a = k * 2 * Math.PI / 5 + .3, q = (r, d) => [x + Math.cos(a + d) * r, o + s * .004, R + Math.sin(a + d) * r]; G.quad(q(ri * .5, -.16), q(ri * .86, .06), q(ri * .86, .42), q(ri * .5, .22), M.hueco, [x, o - s * 5, R]); }
  } else for (let k = 0; k < 5; k++) for (const e of [-.11, .11]) radio(k * 2 * Math.PI / 5 + Math.PI / 2 + e, r0, r1, .012, .021, y0, y1);
  G.torno(x, R, [[ri * .2, o - s * .024], [ri * .19, o - s * .008], [.001, o - s * .004]], M.llanta, 14, [x, o - s * 1, R]);
}

/* ---------- coches ---------- */
/* alto: perfil superior de la carrocería baja [[x, z]] (maletero, línea de cintura, capó). cab: cabina.
   x0/x1: base y borde superior del parabrisas; x2/x3: borde superior y base de la luneta. */
/* faro/piloto: altura de la óptica; quedan justo bajo el hombro del morro y de la zaga */
const COCHES = {
  compacto: { L: 4.05, W: .885, bajo: .20, ejes: [1.30, -1.27], R: .325, rw: .215, morro: .24, cola: .14, alto: [[-2.03, .93], [-1.93, .965], [-1.2, .955], [0, .92], [.72, .935], [1.25, .905], [1.7, .845], [1.95, .785], [2.03, .755]],
    cab: { x0: 1.06, x1: .20, xm: -.45, x2: -1.52, x3: -1.94, H: 1.475, tum: .185, zc: .925, zd: .965, b: [-.12], c: [-1.94, -1.40] }, faro: .10, rejilla: [.45, .53], piloto: .17, aleron: .10 },
  berlina: { L: 4.72, W: .915, bajo: .19, ejes: [1.43, -1.40], R: .34, rw: .225, morro: .26, cola: .20, alto: [[-2.36, .92], [-2.24, .985], [-1.85, 1.0], [-1.1, .965], [0, .92], [.86, .935], [1.45, .895], [2.0, .82], [2.28, .75], [2.36, .72]],
    cab: { x0: 1.16, x1: .26, xm: -.35, x2: -1.05, x3: -1.86, H: 1.44, tum: .20, zc: .925, zd: .99, b: [-.10], c: [-1.86, -1.22] }, faro: .082, rejilla: [.40, .52], piloto: .11 },
  suv: { L: 4.50, W: .935, bajo: .285, ejes: [1.36, -1.33], R: .375, rw: .235, morro: .22, cola: .12, alto: [[-2.25, 1.05], [-2.14, 1.085], [-1.2, 1.085], [0, 1.05], [.84, 1.07], [1.4, 1.045], [1.95, .99], [2.18, .925], [2.25, .89]],
    cab: { x0: 1.16, x1: .44, xm: -.4, x2: -1.78, x3: -2.12, H: 1.68, tum: .185, zc: 1.06, zd: 1.085, b: [-.02, -1.0], c: [-2.12, -1.62] }, faro: .088, rejilla: [.48, .66], piloto: .19, plastico: 1, rieles: 1, aleron: .08 },
  deportivo: { L: 4.48, W: .955, bajo: .135, ejes: [1.30, -1.24], R: .34, rw: .27, morro: .34, cola: .20, alto: [[-2.24, .86], [-2.12, .91], [-1.6, .945], [-1.0, .88], [0, .775], [.62, .80], [1.05, .815], [1.32, .815], [1.62, .785], [1.92, .71], [2.14, .63], [2.24, .59]],
    cab: { x0: 1.10, x1: .16, xm: -.28, x2: -.72, x3: -1.86, H: 1.235, tum: .24, zc: .785, zd: .925, b: [], c: [-1.86, -.92] }, faro: .066, rejilla: [.215, .335], piloto: .07, aleron: .30, escape: 1 },
  furgoneta: { L: 5.10, W: .975, bajo: .245, ejes: [1.68, -1.52], R: .345, rw: .22, morro: .20, cola: .05, alto: [[-2.55, 1.16], [-2.4, 1.18], [0, 1.17], [1.4, 1.17], [1.85, 1.12], [2.25, 1.05], [2.47, .97], [2.55, .93]],
    cab: { x0: 2.02, x1: 1.24, xm: .3, x2: -2.46, x3: -2.545, H: 2.02, tum: .115, zc: 1.15, zd: 1.17, b: [.42], c: [-2.545, .36], panel: 1 }, faro: .15, rejilla: [.46, .62], piloto: .38 },
  pickup: { L: 5.25, W: .955, bajo: .37, ejes: [1.66, -1.52], R: .395, rw: .25, morro: .20, cola: .05, alto: [[-2.625, 1.12], [-2.5, 1.13], [0, 1.11], [.95, 1.15], [1.5, 1.13], [2.2, 1.09], [2.5, 1.03], [2.625, .985]],
    cab: { x0: 1.26, x1: .56, xm: 0, x2: -.86, x3: -1.02, H: 1.83, tum: .18, zc: 1.14, zd: 1.12, b: [-.14], c: [-1.02, -.80] }, faro: .11, rejilla: [.50, .75], piloto: .28, plastico: 1, caja: [-2.52, -1.08] }
};
const LADO = curva([[0, .925], [.14, .975], [.42, 1], [.66, .994], [.76, .988], [.80, .976], [1, .95]]); // perfil lateral: panza, nervio y hombro

function coche(P, op) {
  const G = new Malla(), L2 = P.L / 2, C = P.cab, zt = curva(P.alto), Ra = P.R + .055, eje = [0, 0, .5];
  const W = curva([[-L2, P.W * .90], [-L2 + .5, P.W * .985], [-L2 + 1.2, P.W], [L2 - 1.3, P.W], [L2 - .55, P.W * .97], [L2, P.W * .87]]);
  const comba = x => x > 0 ? P.morro * smooth(L2 - 1.05, L2, x) : -P.cola * smooth(L2 - .8, L2, -x);
  const rq = x => { const d = L2 - Math.abs(x), r = .16; return d >= r ? 0 : 1 - Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)); }; // redondeo de los extremos
  const zb = x => { let z = P.bajo + .05 * smooth(L2 - .45, L2, Math.abs(x)); for (const e of P.ejes) { const d = Math.abs(x - e); if (d < Ra) z = Math.max(z, P.R + Math.sqrt(Ra * Ra - d * d)); } return z; };
  const hombro = .085, zs = x => zt(x) - hombro - .05 * rq(x), wx = x => W(x) - .10 * rq(x);
  /* punto del lateral a la altura z */
  const lado = (x, z) => { const y = wx(x) * LADO(clamp((z - P.bajo) / (zs(x) - P.bajo), 0, 1)); return [x - comba(x) * (y / P.W) ** 2, y, z]; };
  /* sección completa: j de 0 (bajos) a 1 (centro de arriba) */
  const sec = (x, j) => {
    const s = zs(x), b = Math.min(zb(x), s - .01);
    if (j <= .6) return lado(x, mix(b, s, j / .6));
    const y0 = wx(x) * LADO(1), top = zt(x) - .05 * rq(x), ry = .13;
    if (j <= .76) { const a = (j - .6) / .16 * Math.PI / 2, y = y0 - ry * (1 - Math.cos(a)), z = s + (top - s) * Math.sin(a); return [x - comba(x) * (y / P.W) ** 2, y, z]; }
    const y = (y0 - ry) * (1 - (j - .76) / .24), z = top + .028 * (1 - (y / (y0 - ry)) ** 2); return [x - comba(x) * (y / P.W) ** 2, y, z];
  };
  /* estaciones: densas en los pasos de rueda y en los extremos */
  const xs = new Set();
  for (let i = 0; i <= 30; i++) xs.add(+(-L2 + P.L * i / 30).toFixed(4));
  for (const d of [.006, .025, .06, .11, .17]) { xs.add(+(L2 - d).toFixed(4)); xs.add(+(-L2 + d).toFixed(4)); }
  for (const e of P.ejes) for (let k = 0; k <= 14; k++) xs.add(+(e + Ra * .9999 * Math.cos(k / 14 * Math.PI)).toFixed(4));
  const X = [...xs].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > .004), nx = X.length - 1;
  const mir = (f, s) => (u, v) => { const p = f(u, v); return [p[0], p[1] * s, p[2]]; };
  for (const s of [1, -1]) {
    G.rejilla(mir((u, v) => sec(X[Math.round(u * nx)], v), s), nx, 25, M.pintura, { centro: eje });
    for (const [e, g] of [[L2, 1], [-L2, -1]]) G.rejilla(mir((u, v) => { const p = sec(e, u), k = 1 - v, y = p[1] * k; return [e - comba(e) * (y / P.W) ** 2, y, p[2]]; }, s), 25, 6, M.pintura, { centro: [0, 0, .5] });
    /* interior de los pasos de rueda y ruedas */
    for (const e of P.ejes) {
      G.rejilla(mir((u, v) => { const t = u * Math.PI, x = e + Math.cos(t) * Ra, q = lado(x, clamp(P.R + Math.sin(t) * Ra, P.bajo, zs(x) - .01)); return [q[0], mix(q[1] - .004, P.W - .36, v), q[2]]; }, s), 18, 1, M.hueco, { centro: [e, s * P.W, 5] });
      rueda(G, e, s * (P.W - P.rw / 2 - .012), P.R, P.rw, s, op.llanta);
    }
    const parche = (f, nu, nv, m, off = .006) => G.rejilla(mir(f, s), nu, nv, m, { centro: eje, off });
    const enLado = (x0, x1, a, b) => (u, v) => { const x = mix(x0, x1, u); return lado(x, mix(typeof a === 'function' ? a(u) : a, typeof b === 'function' ? b(u) : b, v)); };
    const enMorro = (g, y0, y1, a, b) => (u, v) => { const y = mix(y0, y1, u), z = mix(typeof a === 'function' ? a(u) : a, typeof b === 'function' ? b(u) : b, v); return [g * L2 - comba(g * L2) * (y / P.W) ** 2, y, z]; };
    /* banda que dobla la esquina: t de 0 (lateral, a `d` metros del extremo) a 1 (frente, a y = yi); a(t), b(t) alturas */
    const enEsquina = (g, d, yi, a, b) => { const y0 = lado(g * L2, (a(.5) + b(.5)) / 2)[1], tot = d + y0 - yi, tc = d / tot; return (u, v) => { const z = mix(a(u), b(u), v); if (u < tc) return lado(g * (L2 - d * (1 - u / tc)), Math.min(z, zs(g * (L2 - d * (1 - u / tc))) - .004)); const y = mix(lado(g * L2, z)[1], yi, (u - tc) / (1 - tc)); return [g * L2 - comba(g * L2) * (y / P.W) ** 2, y, Math.min(z, zs(g * L2) - .004)]; }; };
    /* bajos: faldón oscuro */
    const [ed, et] = P.ejes, zf = P.bajo + (P.plastico ? .13 : .055);
    parche(enLado(et + Ra + .01, ed - Ra - .01, P.bajo + .002, zf), 12, 2, M.negro, .008);
    if (P.plastico) for (const e of P.ejes) G.rejilla(mir((u, v) => { const t = mix(-.12, Math.PI + .12, u), r = Ra + v * .065, x = e + Math.cos(t) * r, z = Math.max(P.bajo, P.R + Math.sin(t) * r); return lado(x, Math.min(z, zs(x))); }, s), 20, 1, M.negro, { centro: eje, off: .014 });
    /* puertas: juntas y tiradores */
    const pb = C.b.length ? C.b[0] : (C.x0 + C.x2) / 2 - .5, jx = [Math.min(ed - Ra - .06, C.x0 - .12), pb - .02]; if (!C.panel && C.b.length) jx.push(Math.max(et + Ra * .62, C.x3 + .55));
    for (const x of jx) parche(enLado(x - .006, x + .006, zf, zs(x) - .005), 1, 8, M.hueco, .004);
    for (let k = 0; k < jx.length - 1; k++) parche(enLado(jx[k + 1] + .10, jx[k + 1] + .27, zs(0) - .085, zs(0) - .055), 3, 2, M.pintura, .02);
    /* junta del capó */
    if (!C.panel) G.rejilla(mir((u, v) => { const x = mix(C.x0 + .06, L2 - .34, u), y0 = wx(x) * LADO(1) - .13, y = mix(y0 * .93, y0 * .86, smooth(0, 1, u)) - v * .010, z = zt(x) - .05 * rq(x) + .028 * (1 - (y / y0) ** 2); return [x - comba(x) * (y / P.W) ** 2, y, z]; }, s), 12, 1, M.hueco, { centro: eje, off: .004 });
    /* faros, rejilla, parachoques, matrícula */
    const wL = wx(L2) * .95, f1 = zs(L2) - .014, f0 = f1 - P.faro;
    /* faro: carcasa oscura, tira de luz diurna arriba y dos ópticas */
    const fa = t => mix(f1 - .02, f0, smooth(0, .34, t)), fb = t => f1 + .012 * (1 - t);
    parche(enEsquina(1, .50, wL * .42, fa, fb), 18, 4, M.faroBase, .008);
    parche(enEsquina(1, .47, wL * .43, t => fb(t) - .024, t => fb(t) - .007), 18, 1, M.faro, .014);
    for (const [q, r] of [[.80, .027], [.62, .030]]) { const y = wL * q, x = L2 - comba(L2) * (y / P.W) ** 2; G.elipsoide([x + .004, s * y, (f0 + f1) / 2 - .012], [.014, r, r], M.faro, 12, 6); }
    parche(enMorro(1, wL * .99, wL * .84, P.bajo + .10, P.bajo + .24), 3, 2, M.negro, .008);
    parche(enMorro(1, wL * .80, 0, P.bajo + .045, P.bajo + .145), 8, 2, M.negro, .009);
    parche(enMorro(1, wL * .44, 0, P.rejilla[0], P.rejilla[1]), 8, 2, M.negro, .009);
    parche(enMorro(1, wL * .47, 0, P.rejilla[1], P.rejilla[1] + .010), 8, 1, M.cromo, .012);
    parche(enLado(L2 - .36, L2 - .10, f0 - .032, f0 - .016), 4, 1, s > 0 ? M.interIzq : M.interDer, .010);
    /* pilotos traseros, difusor */
    const wT = wx(-L2) * .95, p1 = zs(-L2) - .014, p0 = p1 - P.piloto, alta = P.piloto > .25;
    if (alta) { parche(enEsquina(-1, .07, wT * .84, () => p0, () => p1), 6, 5, M.piloto, .010); }
    else {
      const ta = t => mix(p1 - .03, p0, smooth(0, .30, t)), tb = () => p1;
      parche(enEsquina(-1, .34, wT * .46, ta, tb), 16, 3, M.piloto, .009);
      if (op.modelo !== 'suv' && op.modelo !== 'pickup' && op.modelo !== 'compacto') parche(enMorro(-1, wT * .47, 0, tb() - .036, tb() - .014), 6, 1, M.piloto, .010);
    }
    parche(enMorro(-1, wT * .97, wT * .72, p0 - .055, p0 - .025), 3, 1, s > 0 ? M.interIzq : M.interDer, .009);
    parche(enMorro(-1, wT * .96, 0, P.bajo + .05, P.bajo + .20), 8, 2, M.negro, .009);
    /* cabina */
    const zr = curva([[C.x3, C.zd], [C.x2, C.H - .045], [C.xm, C.H], [C.x1, C.H - .035], [C.x0, C.zc]]), hM = C.H - zt(C.xm);
    const cab = (x, j) => {
      const yB = wx(x) * LADO(1) - .055, z0 = zt(x) - .035, z1 = Math.max(z0 + .002, zr(x)), h = z1 - z0, tum = C.tum * clamp(h / hM, 0, 1.05), rc = Math.min(.11, h * .5), yT = yB - tum;
      if (j <= .55) { const t = j / .55, z = mix(z0, z1 - rc, t); return [x, yB - tum * ((z - z0) / h) ** 1.15, z]; }
      const yc = yB - tum * ((h - rc) / h) ** 1.15, rr = .11 * clamp(h / hM, 0, 1);
      if (j <= .74) { const a = (j - .55) / .19 * Math.PI / 2; return [x, yc - rr * (1 - Math.cos(a)), z1 - rc + rc * Math.sin(a)]; }
      const y = (yc - rr) * (1 - (j - .74) / .26); return [x, y, z1 + .022 * clamp(h / hM, 0, 1) * (1 - (y / Math.max(.01, yc - rr)) ** 2)];
    };
    const xc = []; for (let i = 0; i <= 34; i++) xc.push(mix(C.x3 + .002, C.x0 - .002, i / 34));
    const cc = [C.xm, 0, zt(C.xm)];
    G.rejilla(mir((u, v) => cab(xc[Math.round(u * 34)], v), s), 34, 22, C.panel ? M.pintura : M.cristal, { centro: cc });
    const pc = (x0, x1, j0, j1, nu, nv, m, off = .007) => G.rejilla(mir((u, v) => cab(mix(typeof x0 === 'function' ? x0(v) : x0, typeof x1 === 'function' ? x1(v) : x1, u), mix(j0, j1, v)), s), nu, nv, m, { centro: cc, off });
    const mt = op.techoSolar ? M.cristal : M.techo;
    if (C.panel) { pc(C.x1 + .03, C.x0 - .015, .66, 1, 12, 10, M.cristal, .008); pc(C.c[1] + .02, v => mix(C.x0 - .19, C.x1 + .02, v), .02, .50, 12, 8, M.cristal, .008); }
    pc(C.x2 - .01, C.x1 + .02, .485, 1, 18, 12, M.techo, .009);
    if (op.techoSolar && !C.panel) pc(C.x2 + .30, C.x1 - .16, .80, 1, 8, 3, mt, .013);
    if (!C.panel) pc(C.x1 - .02, C.x0 - .01, .485, .68, 14, 4, M.techo, .009);                                  // montante delantero
    if (!C.panel) { pc(C.c[0] + .004, v => mix(C.c[1] - .16, C.c[1] + .02, v), 0, .55, 12, 8, M.techo, .009); pc(C.x3 + .004, C.x2 + .03, .485, .70, 12, 4, M.techo, .009); } // montante trasero
    for (const x of C.panel ? [] : C.b) pc(x - .045, x + .045, 0, .52, 2, 6, M.negro, .009);
    if (!C.panel) pc(C.c[1] - .10, C.x0 - .16, 0, .035, 18, 1, op.modelo === 'berlina' ? M.cromo : M.negro, .011);
    /* retrovisor */
    const xe = C.x0 - .30, ye = wx(xe) * LADO(1) + .085, ze = zt(xe) + .075;
    G.elipsoide([xe, s * ye, ze], [.085, .115, .072], M.pintura, 12, 8); G.elipsoide([xe - .035, s * ye, ze], [.062, .095, .058], M.negro, 10, 6); G.capsula([xe, s * (ye - .13), ze - .06], [xe, s * (ye - .05), ze - .03], .022, .022, M.negro, 6);
    if (P.rieles || op.baca) G.capsula([C.x2 + .12, s * (cab(C.xm, .60)[1] - .015), C.H + .02], [C.x1 - .10, s * (cab(C.xm, .60)[1] - .015), C.H + .015], .018, .018, M.negro, 6);
    if (P.rieles || op.baca) for (const x of [C.x2 + .16, (C.x1 + C.x2) / 2, C.x1 - .14]) G.capsula([x, s * (cab(C.xm, .60)[1] - .012), C.H - .05], [x, s * (cab(C.xm, .60)[1] - .012), C.H + .015], .016, .016, M.negro, 5);
    /* franjas deportivas: capó, techo y maletero */
    if (op.franjas) {
      const fr = (f, x0, x1, n) => G.rejilla(mir((u, v) => { const x = mix(x0, x1, u), y = mix(.07, .27, v); return f(x, y); }, s), n, 2, M.franja, { centro: eje, off: .014 });
      const yTop = (x, y) => { const y0 = wx(x) * LADO(1) - .13, z = zt(x) - .05 * rq(x) + .028 * (1 - (y / y0) ** 2); return [x - comba(x) * (y / P.W) ** 2, y, z]; };
      const yCab = (x, y) => { const e = cab(x, .74), h = zr(x) - zt(x); return [x, y, e[2] + .022 * clamp(h / hM, 0, 1) * (1 - (y / Math.max(.01, e[1])) ** 2)]; };
      fr(yTop, C.x0 + .03, L2 - .14, 14); fr(yCab, C.x2 + .02, C.x1 - .02, 10);
      if (!P.caja && C.x3 > -L2 + .25) fr(yTop, -L2 + .14, C.x3 - .03, 6);
    }
  }
  /* bajos y habitáculo oscuros */
  G.caja(-L2 + .28, L2 - .34, -P.W + .33, P.W - .33, P.bajo - .01, P.bajo + .42, M.hueco);
  /* matrículas (la textura la pone vehiculo.js); u crece hacia la derecha de quien mira */
  const pl = (g, z) => { const x = g * (L2 + .013), y = .26, h = .055, a = [x, g * y, z - h], b = [x, -g * y, z - h], c = [x, -g * y, z + h], d = [x, g * y, z + h]; const i = [a, b, c, d].map((p, k) => G.v(p, [g, 0, 0], M.matricula, [1, 0, 0, 1][k], [0, 0, 1, 1][k]))[0]; if (g > 0) G.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else G.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); };
  pl(1, Math.max(P.bajo + .20, P.rejilla[0] - .08)); pl(-1, op.modelo === 'furgoneta' || op.modelo === 'pickup' ? P.bajo + .34 : zs(-L2) - P.piloto - .13);
  if (P.escape) for (const s of [1, -1]) for (const y of [.42, .56]) { G.capsula([-L2 + .10, s * y, P.bajo + .10], [-L2 - .035, s * y, P.bajo + .10], .042, .042, M.cromo, 10); G.elipsoide([-L2 - .055, s * y, P.bajo + .10], [.022, .030, .030], M.hueco, 8, 5); }
  /* alerón */
  const al = op.aleron ? Math.max(P.aleron || 0, .16) : (P.aleron && !P.escape ? P.aleron : 0);
  if (al && !P.caja && !C.panel) {
    const alto = P.escape || op.modelo === 'berlina', xb = alto ? -L2 + .24 : C.x2 + .05, zz = alto ? zt(xb) + (op.aleron ? .20 : .05) : C.H - .062, an = (alto ? P.W * .84 : wx(C.x2) - C.tum - .13), f = alto ? .20 : al + .08;
    G.rejilla((u, v) => { const y = mix(-an, an, u), t = v * 2 * Math.PI, k = 1 - .12 * (y / an) ** 2; return [xb - f * .35 - Math.cos(t) * f * .55 * k, y, zz + Math.sin(t) * .017 + Math.cos(t) * .012 - .02 * (y / an) ** 2]; }, 12, 12, alto && op.aleron ? M.negro : M.techo, { centro: [xb - f * .35, 0, zz] });
    if (alto) for (const s of [1, -1]) G.capsula([xb - f * .3, s * an * .62, zt(xb) - .03], [xb - f * .35, s * an * .62, zz], .017, .017, M.negro, 6);
  }
  /* caja abierta de la pickup */
  if (P.caja) {
    const [a, b] = P.caja, y = P.W * .77, z = zt(a) + .034, c = [(a + b) / 2, 0, z + 9];
    G.quad([a, -y, z], [b, -y, z], [b, y, z], [a, y, z], M.hueco, [c[0], 0, 0]);
    G.quad([a + .02, -y + .02, z + .003], [b - .02, -y + .02, z + .003], [b - .02, y - .02, z + .003], [a + .02, y - .02, z + .003], M.negro, [c[0], 0, 0]);
    for (const s of [1, -1]) G.capsula([a - .02, s * (y + .06), z + .015], [b + .02, s * (y + .06), z + .015], .032, .032, M.negro, 8);
    G.capsula([a - .03, -y, z + .012], [a - .03, y, z + .012], .028, .028, M.negro, 8);
    for (const s of [1, -1]) G.capsula([b + .06, s * (y - .10), z], [b + .06, s * (y - .16), C.H - .10], .026, .026, M.cromo, 8); G.capsula([b + .06, -(y - .16), C.H - .10], [b + .06, y - .16, C.H - .10], .026, .026, M.cromo, 8);
  }
  /* baca: barras y cofre */
  if (op.baca && !C.panel) {
    const xa = (C.x1 + C.x2) / 2 - .05, l = Math.min(.95, (C.x1 - C.x2) * .46), z = C.H + .21;
    for (const x of [xa - l * .55, xa + l * .55]) G.caja(x - .03, x + .03, -P.W * .66, P.W * .66, C.H + .03, C.H + .055, M.negro);
    G.rejilla((u, v) => { const t = u * 2 * Math.PI, b = (v - .5) * Math.PI, q = (c, e) => Math.sign(c) * Math.abs(c) ** e, k = q(Math.cos(b), .45); return [xa + l * q(Math.cos(t), .5) * k, .39 * q(Math.sin(t), .5) * k, z + .155 * q(Math.sin(b), .55)]; }, 28, 12, M.negro, { centro: [xa, 0, z], cerrada: true });
  } else if (op.baca) for (const x of [-1.8, -.7, .4]) G.caja(x - .035, x + .035, -P.W * .74, P.W * .74, C.H + .03, C.H + .06, M.negro);
  const zl = (P.faro[0] + P.faro[1]) / 2;
  return G.salida({ largo: P.L, ancho: P.W * 2, alto: C.H, luces: { x: L2 - .05, y: P.W * .68, z: zl } });
}

/* ---------- dos ruedas, persona y flecha ---------- */
function toro(G, x, R, r) { // neumático: toro bien orientado
  const nu = 32, nv = 8, base = G.mat.length;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const a = i / nu * 2 * Math.PI, b = j / nv * 2 * Math.PI, k = R - r + Math.cos(b) * r; G.v([x + Math.cos(a) * k, Math.sin(b) * r * .9, R + Math.sin(a) * k], [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)], M.goma); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j, b = a + nv + 1; G.idx.push(a, a + 1, b + 1, a, b + 1, b); }
}
function llantaFina(G, x, R, r, m, radios) {
  G.torno(x, R, [[R - r * 1.6, -r * .6], [R - r * 2.1, 0], [R - r * 1.6, r * .6]], m, 28, [x, 0, R + 9]); G.torno(x, R, [[R - r * 1.6, r * .6], [R - r * 1.6, -r * .6]], m, 28);
  for (let k = 0; k < radios; k++) { const a = k / radios * 2 * Math.PI; G.capsula([x + Math.cos(a) * .03, 0, R + Math.sin(a) * .03], [x + Math.cos(a) * (R - r * 1.8), 0, R + Math.sin(a) * (R - r * 1.8)], radios > 8 ? .0045 : .02, radios > 8 ? .0045 : .015, m, 5); }
  G.elipsoide([x, 0, R], [.05, .065, .05], m, 10, 6);
}
/* piloto o ciclista: articulaciones en el lado izquierdo; el derecho se refleja */
function persona(G, j, op = {}) {
  G.capsula(j.cadera, j.pecho, j.rc || .145, j.rp || .165, M.ropa, 12); G.capsula([j.pecho[0], -j.hombro[1] * .8, j.hombro[2]], [j.pecho[0], j.hombro[1] * .8, j.hombro[2]], .085, .085, M.ropa, 10);
  for (const s of [1, -1]) {
    const k = p => [p[0], p[1] * s, p[2]], a = s < 0 && j.derecha || j;
    G.capsula(k(j.hombro), k(a.codo), .062, .05, M.ropa, 8); G.capsula(k(a.codo), k(a.mano), .05, .04, M.ropa, 8); G.elipsoide(k(a.mano), [.05, .04, .045], op.guantes === false ? M.piel : M.negro, 8, 6);
    G.capsula([j.cadera[0], .09 * s, j.cadera[2]], k(a.rodilla), .088, .066, op.pantalon ?? M.negro, 9); G.capsula(k(a.rodilla), k(a.pie), .06, .045, op.pantalon ?? M.negro, 8); G.elipsoide([a.pie[0] + .055, a.pie[1] * s, a.pie[2] - .03], [.125, .048, .05], M.negro, 9, 6);
  }
  const c = j.cabeza; G.capsula(j.pecho, [c[0] - .02, 0, c[2] - .1], .06, .055, M.piel, 8);
  if (op.integral) { G.elipsoide(c, [.155, .135, .15], M.casco, 16, 11); G.rejilla((u, v) => { const a = mix(-1.15, 1.15, u), b = mix(-.38, .30, v); return [c[0] + .158 * Math.cos(a) * Math.cos(b), .138 * Math.sin(a) * Math.cos(b), c[2] + .152 * Math.sin(b)]; }, 12, 5, M.cristal, { centro: c, off: .004 }); }
  else { G.elipsoide(c, [.098, .085, .115], M.piel, 14, 9); G.rejilla((u, v) => { const a = u * 2 * Math.PI, b = mix(.10, Math.PI / 2, v); return [c[0] - .012 + .132 * Math.cos(a) * Math.cos(b), .102 * Math.sin(a) * Math.cos(b), c[2] + .012 + .125 * Math.sin(b)]; }, 16, 7, op.pelo ? M.negro : M.casco, { centro: c, cerrada: true }); }
}
function moto() {
  const G = new Malla(), R = .315, d = .74, t = -.70;
  for (const [x, r] of [[d, .062], [t, .078]]) { toro(G, x, R, r); llantaFina(G, x, R, r, M.llanta, 5); G.torno(x, R, [[.15, .075], [.09, .075]], M.freno, 18, [x, 0, R]); }
  G.elipsoide([.02, 0, .42], [.27, .155, .19], M.hueco, 14, 9); G.elipsoide([.10, 0, .56], [.20, .17, .13], M.negro, 12, 8);
  G.elipsoide([.17, 0, .82], [.29, .155, .155], M.pintura, 18, 12); G.elipsoide([.44, 0, .72], [.26, .185, .21], M.pintura, 16, 10);
  G.elipsoide([.60, 0, .92], [.20, .165, .15], M.pintura, 16, 10); G.elipsoide([.745, 0, .895], [.055, .115, .048], M.faro, 12, 8);
  G.rejilla((u, v) => { const a = mix(-1.0, 1.0, u); return [.60 + .14 * Math.cos(a) * (1 - v * .5) - v * .16, .16 * Math.sin(a) * (1 - v * .22), .99 + v * .20]; }, 10, 4, M.cristal, { centro: [.45, 0, 1.0] });
  G.elipsoide([-.30, 0, .80], [.36, .135, .065], M.negro, 14, 8); G.elipsoide([-.66, 0, .87], [.24, .10, .075], M.pintura, 14, 8); G.elipsoide([-.885, 0, .885], [.028, .075, .03], M.piloto, 10, 6);
  for (const s of [1, -1]) {
    G.capsula([.52, .095 * s, .86], [d, .095 * s, R], .028, .024, M.cromo, 8); G.capsula([-.10, .11 * s, .37], [t, .105 * s, R], .035, .028, M.negro, 7);
    G.capsula([.44, .06 * s, 1.0], [.36, .36 * s, 1.03], .018, .018, M.negro, 7); G.capsula([.375, .30 * s, 1.03], [.355, .40 * s, 1.03], .026, .026, M.negro, 8);
    G.elipsoide([.47, .33 * s, 1.17], [.03, .075, .045], M.negro, 9, 6); G.capsula([.42, .24 * s, 1.03], [.47, .31 * s, 1.15], .009, .009, M.negro, 5);
    G.elipsoide([.60, .19 * s, .80], [.035, .035, .025], s > 0 ? M.interIzq : M.interDer, 8, 5); G.elipsoide([-.80, .13 * s, .80], [.03, .03, .022], s > 0 ? M.interIzq : M.interDer, 8, 5);
  }
  G.capsula([.05, -.17, .30], [-.42, -.185, .34], .04, .045, M.cromo, 9); G.capsula([-.42, -.185, .34], [-.80, -.20, .50], .058, .052, M.cromo, 10); G.elipsoide([-.835, -.202, .515], [.02, .036, .036], M.hueco, 8, 5);
  G.quad([-.915, .10, .60], [-.915, -.10, .60], [-.90, -.10, .73], [-.90, .10, .73], M.matricula, [0, 0, .6]); G.rejilla((u, v) => { const a = mix(.5, 2.4, u); return [d + Math.cos(a) * (R + .03), mix(-.065, .065, v), R + Math.sin(a) * (R + .03)]; }, 12, 2, M.pintura, { centro: [d, 0, R] });
  persona(G, { cadera: [-.27, 0, .95], pecho: [.03, 0, 1.33], hombro: [.05, .205, 1.38], codo: [.20, .345, 1.16], mano: [.365, .335, 1.055], rodilla: [.17, .225, .78], pie: [-.13, .20, .38], cabeza: [.155, 0, 1.60] }, { integral: true });
  return G.salida({ largo: 2.1, ancho: .8, alto: 1.75, luces: { x: .78, y: 0, z: .89 } });
}
function bici() {
  const G = new Malla(), R = .345, d = .52, t = -.50, tubo = (a, b, r = .019, m = M.pintura) => G.capsula(a, b, r, r, m, 8);
  for (const x of [d, t]) { toro(G, x, R, .021); llantaFina(G, x, R, .021, M.llanta, 16); }
  const pd = [-.02, 0, .30], si = [-.17, 0, .82], di = [.36, 0, .86], dj = [.385, 0, .74];
  tubo(pd, [si[0], 0, si[2]]); tubo(si, di); tubo(pd, dj, .024); tubo([di[0] - .008, 0, di[2] + .04], [dj[0] + .01, 0, dj[2] - .03], .024);
  for (const s of [1, -1]) { tubo([t, .06 * s, R], [pd[0], .04 * s, pd[2]], .012); tubo([t, .06 * s, R], [si[0], .025 * s, si[2] - .06], .011); tubo([dj[0] + .01, .045 * s, dj[2] - .03], [d, .055 * s, R], .014, M.negro); }
  tubo([di[0], 0, di[2]], [di[0] + .04, 0, 1.0], .014, M.negro); tubo([.42, -.29, 1.02], [.42, .29, 1.02], .014, M.negro); for (const s of [1, -1]) tubo([.42, .20 * s, 1.02], [.41, .30 * s, 1.02], .019, M.negro);
  tubo(si, [-.20, 0, .92], .014, M.negro); G.elipsoide([-.215, 0, .945], [.14, .075, .03], M.negro, 12, 7); G.torno(pd[0], pd[2], [[.095, .055], [.03, .055]], M.cromo, 18, [pd[0], 0, pd[2]]);
  G.elipsoide([.47, 0, .985], [.03, .032, .028], M.faro, 8, 6); G.elipsoide([-.245, 0, .80], [.018, .028, .028], M.piloto, 8, 6);
  G.capsula([pd[0], .07, pd[2]], [pd[0] + .10, .09, pd[2] - .14], .012, .012, M.negro, 6); G.capsula([pd[0], -.07, pd[2]], [pd[0] - .10, -.09, pd[2] + .14], .012, .012, M.negro, 6);
  persona(G, { cadera: [-.20, 0, 1.03], pecho: [.11, 0, 1.42], hombro: [.12, .185, 1.46], codo: [.28, .26, 1.24], mano: [.42, .25, 1.05], rodilla: [.16, .13, .73], pie: [.06, .11, .22], cabeza: [.235, 0, 1.67], rc: .125, rp: .145,
    derecha: { codo: [.28, .26, 1.24], mano: [.42, .25, 1.05], rodilla: [.21, .13, .98], pie: [-.07, .11, .50] } }, { guantes: false });
  return G.salida({ largo: 1.75, ancho: .6, alto: 1.8, luces: { x: .5, y: 0, z: .98 } });
}
function peaton() {
  const G = new Malla();
  persona(G, { cadera: [0, 0, .93], pecho: [.03, 0, 1.34], hombro: [.03, .19, 1.39], codo: [-.10, .27, 1.13], mano: [.03, .28, .93], rodilla: [.17, .10, .52], pie: [.27, .10, .10], cabeza: [.06, 0, 1.63], rc: .14, rp: .155,
    derecha: { codo: [.10, .27, 1.13], mano: [.27, .25, 1.02], rodilla: [.0, .10, .50], pie: [-.24, .10, .14] } }, { guantes: false, pelo: true, pantalon: M.negro });
  G.rejilla((u, v) => { const t = u * 2 * Math.PI, b = (v - .5) * Math.PI, q = (c, e) => Math.sign(c) * Math.abs(c) ** e, k = q(Math.cos(b), .5); return [-.21 + .10 * q(Math.cos(t), .6) * k, .15 * q(Math.sin(t), .6) * k, 1.20 + .22 * q(Math.sin(b), .6)]; }, 20, 10, M.pintura, { centro: [-.21, 0, 1.2], cerrada: true });
  return G.salida({ largo: .9, ancho: .6, alto: 1.76, luces: null });
}
function flecha() {
  const G = new Malla(), f = k => [[2.05 * k, 0], [-1.55 * k, 1.42 * k], [-.88 * k, 0], [-1.55 * k, -1.42 * k]];
  /* contorno antihorario: punta, ala izquierda, muesca, ala derecha */
  const tapa = (p, z, m) => { for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) { const i = G.v([p[a][0], p[a][1], z], [0, 0, 1], m); G.v([p[b][0], p[b][1], z], [0, 0, 1], m); G.v([p[c][0], p[c][1], z], [0, 0, 1], m); G.idx.push(i, i + 1, i + 2); } };
  const a = G.prisma(f(1.17), .10, .46, .06, M.blanco); tapa(a, .46, M.blanco);
  /* cuerpo a dos aguas: arista central de la punta a la muesca */
  const p = f(1), z0 = .46, z1 = 1.05, r = [[1.62, 0, .70], [-.82, 0, z1]], c = [0, 0, 0];
  for (const s of [1, -1]) { const w = [p[1][0], p[1][1] * s, z0 + .06]; G.quad([p[0][0], 0, z0], w, r[1], r[0], M.pintura, c); G.quad([p[0][0], 0, z0], [p[0][0], 0, z0], w, [w[0], w[1], z0], M.pintura, c); G.quad(w, [w[0], w[1], z0], [p[2][0], 0, z0], r[1], M.pintura, [2, 0, 0]); }
  return G.salida({ largo: 4.2, ancho: 3.3, alto: 1.05, luces: null });
}

export const TIPOS = ['compacto', 'berlina', 'suv', 'deportivo', 'furgoneta', 'pickup', 'moto', 'flecha'];
/* op: { modelo, llanta: 'radios'|'multi'|'aero', franjas, aleron, baca, techoSolar }. 'bici' y 'peaton' se usan solos al ir en bici o a pie */
export function construirVehiculo(op) {
  const m = op.modelo;
  if (m === 'moto') return moto(); if (m === 'bici') return bici(); if (m === 'peaton') return peaton(); if (m === 'flecha') return flecha();
  return coche(COCHES[m] || COCHES.compacto, Object.assign({}, op, { modelo: COCHES[m] ? m : 'compacto' }));
}
