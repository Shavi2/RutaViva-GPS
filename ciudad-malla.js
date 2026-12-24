/* Geometría de la ciudad en 3D (pura: sin DOM ni WebGL; se ejecuta en un hilo aparte, ciudad-obrero.js).
   Lee una tesela vectorial (MVT, esquema OpenMapTiles) y construye paredes con ventanas, tejados, detalles de azotea y árboles. */

/* ---------- lector de teselas MVT ---------- */
class Pbf {
  constructor(b, p = 0, e = b.length) { this.b = b; this.p = p; this.e = e; }
  vi() { const b = this.b; let r = 0, m = 1, c; do { c = b[this.p++]; r += (c & 127) * m; m *= 128; } while (c >= 128); return r; }
  sub() { const n = this.vi(), q = new Pbf(this.b, this.p, this.p + n); this.p += n; return q; }
  salta(t) { if (t === 0) this.vi(); else if (t === 1) this.p += 8; else if (t === 2) { const n = this.vi(); this.p += n; } else if (t === 5) this.p += 4; else throw new Error('tesela dañada'); }
  txt() { const n = this.vi(), s = this.b.subarray(this.p, this.p + n); this.p += n; return UTF.decode(s); }
}
const UTF = new TextDecoder();
function valor(p) {
  let v = null; const d = new DataView(p.b.buffer, p.b.byteOffset, p.b.byteLength);
  while (p.p < p.e) {
    const t = p.vi(), f = Math.floor(t / 8), w = t % 8;
    if (f === 1) v = p.txt(); else if (f === 2) { v = d.getFloat32(p.p, true); p.p += 4; } else if (f === 3) { v = d.getFloat64(p.p, true); p.p += 8; }
    else if (f === 4 || f === 5) v = p.vi(); else if (f === 6) { const n = p.vi(); v = n % 2 ? -(n + 1) / 2 : n / 2; } else if (f === 7) v = p.vi() !== 0; else p.salta(w);
  }
  return v;
}
/* devuelve { capa: { extent, features: [{ id, type, props, geom: [[x, y, x, y…]…] }] } } solo de las capas pedidas */
export function leerTesela(b, capas) {
  const out = {}, p = new Pbf(b);
  while (p.p < p.e) {
    const t = p.vi(); if (t !== 26) { p.salta(t % 8); continue; }
    const c = p.sub(), feats = [], keys = [], vals = []; let nombre = '', extent = 4096;
    const q0 = c.p; while (c.p < c.e) { const k = c.vi(); if (k === 10) { nombre = c.txt(); break; } c.salta(k % 8); }
    if (capas.indexOf(nombre) < 0) continue;
    c.p = q0;
    while (c.p < c.e) {
      const k = c.vi(), f = Math.floor(k / 8);
      if (f === 2) feats.push(c.sub()); else if (f === 3) keys.push(c.txt()); else if (f === 4) vals.push(valor(c.sub())); else if (f === 5) extent = c.vi(); else c.salta(k % 8);
    }
    out[nombre] = { extent, features: feats.map(f => {
      const o = { id: 0, type: 0, props: {}, geom: [] };
      while (f.p < f.e) {
        const k = f.vi(), n = Math.floor(k / 8);
        if (n === 1) o.id = f.vi(); else if (n === 3) o.type = f.vi();
        else if (n === 2) { const s = f.sub(); while (s.p < s.e) { const a = s.vi(), v = s.vi(); o.props[keys[a]] = vals[v]; } }
        else if (n === 4) {
          const s = f.sub(); let x = 0, y = 0, r = null;
          while (s.p < s.e) {
            const h = s.vi(), cmd = h % 8; let c2 = Math.floor(h / 8);
            if (cmd === 7) continue;
            while (c2-- > 0) { const a = s.vi(), d = s.vi(); x += a % 2 ? -(a + 1) / 2 : a / 2; y += d % 2 ? -(d + 1) / 2 : d / 2; if (cmd === 1) { r = [x, y]; o.geom.push(r); } else if (r) r.push(x, y); }
          }
        } else f.salta(k % 8);
      }
      return o;
    }) };
  }
  return out;
}

/* ---------- polígonos ---------- */
export function area2(r) { let s = 0; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1]; return s; } // > 0: exterior (y hacia abajo)
/* quita puntos repetidos y casi alineados */
export function limpiar(r, tol = .35) {
  let p = []; for (let i = 0; i < r.length; i += 2) { const n = p.length; if (n && Math.abs(p[n - 2] - r[i]) < .01 && Math.abs(p[n - 1] - r[i + 1]) < .01) continue; p.push(r[i], r[i + 1]); }
  while (p.length > 2 && Math.abs(p[0] - p[p.length - 2]) < .01 && Math.abs(p[1] - p[p.length - 1]) < .01) p.length -= 2;
  for (let vez = 0; vez < 2; vez++) {
    const q = [], n = p.length / 2; if (n < 4) break;
    for (let i = 0; i < n; i++) {
      const a = q.length ? q.length / 2 - 1 : -1, ax = a >= 0 ? q[a * 2] : p[(n - 1) * 2], ay = a >= 0 ? q[a * 2 + 1] : p[(n - 1) * 2 + 1], bx = p[i * 2], by = p[i * 2 + 1], cx = p[(i + 1) % n * 2], cy = p[(i + 1) % n * 2 + 1];
      const l = Math.hypot(cx - ax, cy - ay) || 1e-6, d = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / l, dentro = (bx - ax) * (cx - bx) + (by - ay) * (cy - by) > 0;
      if (d < tol && dentro) continue; q.push(bx, by);
    }
    if (q.length === p.length || q.length < 6) break; p = q;
  }
  return p;
}
/* recorta un anillo al cuadrado [0, E] (Sutherland-Hodgman) */
export function recortar(r, E) {
  const lados = [[0, 0, 1], [0, E, -1], [1, 0, 1], [1, E, -1]]; let p = r;
  for (const [k, lim, s] of lados) {
    const q = [], n = p.length; if (n < 6) return [];
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const a = (p[j + k] - lim) * s >= 0, b = (p[i + k] - lim) * s >= 0;
      if (a !== b) { const t = (lim - p[j + k]) / (p[i + k] - p[j + k]), o = p[j + 1 - k] + (p[i + 1 - k] - p[j + 1 - k]) * t; if (k) q.push(o, lim); else q.push(lim, o); }
      if (b) q.push(p[i], p[i + 1]);
    }
    p = q;
  }
  return p.length >= 6 ? p : [];
}
export function dentro(x, y, anillos) {
  let c = false; for (const r of anillos) for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
function distBorde(x, y, anillos) {
  let m = 1e9; for (const r of anillos) for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) { const dx = r[i] - r[j], dy = r[i + 1] - r[j + 1], t = Math.max(0, Math.min(1, ((x - r[j]) * dx + (y - r[j + 1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - r[j] - t * dx, y - r[j + 1] - t * dy)); }
  return m;
}
/* mete el contorno d unidades hacia dentro (esquinas a inglete); null si el resultado no es válido */
export function encoger(r, d) {
  const n = r.length / 2, o = []; if (n < 3) return null;
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n; let e1x = r[i * 2] - r[a * 2], e1y = r[i * 2 + 1] - r[a * 2 + 1], e2x = r[b * 2] - r[i * 2], e2y = r[b * 2 + 1] - r[i * 2 + 1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1; e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
    const k = 1 + e1x * e2x + e1y * e2y; if (k < .12) return null; // esquina casi cerrada
    o.push(r[i * 2] - (e1y + e2y) / k * d, r[i * 2 + 1] + (e1x + e2x) / k * d); // la normal hacia fuera es (dy, -dx)
  }
  for (let i = 0; i < n; i++) { const b = (i + 1) % n; if ((r[b * 2] - r[i * 2]) * (o[b * 2] - o[i * 2]) + (r[b * 2 + 1] - r[i * 2 + 1]) * (o[b * 2 + 1] - o[i * 2 + 1]) <= 0) return null; }
  return area2(o) * area2(r) > 0 ? o : null;
}

/* triangulación por recorte de orejas con huecos. Sigue el algoritmo de earcut (© Mapbox, licencia ISC), reescrito y sin índice espacial */
export function triangular(d, huecos) {
  const tri = [], ini = huecos && huecos.length ? huecos[0] : d.length / 2; let o = lista(d, 0, ini, true); if (!o || o.n === o.p) return tri;
  if (huecos && huecos.length) {
    const izq = []; for (let i = 0; i < huecos.length; i++) { const l = lista(d, huecos[i], i + 1 < huecos.length ? huecos[i + 1] : d.length / 2, false); if (!l) continue; if (l === l.n) l.s = true; let m = l, q = l; do { if (q.x < m.x || q.x === m.x && q.y < m.y) m = q; q = q.n; } while (q !== l); izq.push(m); }
    izq.sort((a, b) => a.x - b.x || a.y - b.y); for (const h of izq) { const b = puente(h, o); if (!b) continue; const r = partir(b, h); filtrar(r, r.n); o = filtrar(b, b.n); }
  }
  cortar(o, tri, 0); return tri;
}
function lista(d, a, b, horario) { let u = null, s = 0; for (let i = a, j = b - 1; i < b; j = i++) s += (d[j * 2] - d[i * 2]) * (d[i * 2 + 1] + d[j * 2 + 1]); if (horario === s > 0) for (let i = a; i < b; i++) u = nodo(i, d[i * 2], d[i * 2 + 1], u); else for (let i = b - 1; i >= a; i--) u = nodo(i, d[i * 2], d[i * 2 + 1], u); if (u && igual(u, u.n)) { quitar(u); u = u.n; } return u; }
function nodo(i, x, y, u) { const q = { i, x, y, p: null, n: null, s: false }; if (!u) { q.p = q; q.n = q; } else { q.n = u.n; q.p = u; u.n.p = q; u.n = q; } return q; }
function quitar(q) { q.n.p = q.p; q.p.n = q.n; }
const igual = (a, b) => a.x === b.x && a.y === b.y, ar = (p, q, r) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
const enTri = (ax, ay, bx, by, cx, cy, x, y) => (cx - x) * (ay - y) >= (ax - x) * (cy - y) && (ax - x) * (by - y) >= (bx - x) * (ay - y) && (bx - x) * (cy - y) >= (cx - x) * (by - y);
function filtrar(a, b) { if (!a) return a; if (!b) b = a; let p = a, otra; do { otra = false; if (!p.s && (igual(p, p.n) || ar(p.p, p, p.n) === 0)) { quitar(p); p = b = p.p; if (p === p.n) break; otra = true; } else p = p.n; } while (otra || p !== b); return b; }
function cortar(e, tri, fase) {
  if (!e) return; let fin = e;
  while (e.p !== e.n) {
    const a = e.p, c = e.n; let oreja = ar(a, e, c) < 0;
    if (oreja) for (let p = c.n; p !== a; p = p.n) if (!(p.x === a.x && p.y === a.y) && enTri(a.x, a.y, e.x, e.y, c.x, c.y, p.x, p.y) && ar(p.p, p, p.n) >= 0) { oreja = false; break; }
    if (oreja) { tri.push(a.i, e.i, c.i); quitar(e); e = c.n; fin = c.n; continue; }
    e = c;
    if (e === fin) { if (!fase) cortar(filtrar(e), tri, 1); else if (fase === 1) { e = curar(filtrar(e), tri); cortar(e, tri, 2); } else dividir(e, tri); break; }
  }
}
function curar(a, tri) { let p = a; do { const q = p.p, r = p.n.n; if (!igual(q, r) && cruza(q, p, p.n, r) && local(q, r) && local(r, q)) { tri.push(q.i, p.i, r.i); quitar(p); quitar(p.n); p = a = r; } p = p.n; } while (p !== a); return filtrar(p); }
function dividir(a, tri) { let p = a; do { let b = p.n.n; while (b !== p.p) { if (p.i !== b.i && diagonal(p, b)) { let c = partir(p, b); p = filtrar(p, p.n); c = filtrar(c, c.n); cortar(p, tri, 0); cortar(c, tri, 0); return; } b = b.n; } p = p.n; } while (p !== a); }
function puente(h, o) {
  let p = o, qx = -Infinity, m = null; const hx = h.x, hy = h.y;
  if (igual(h, p)) return p;
  do { if (igual(h, p.n)) return p.n; if (hy <= p.y && hy >= p.n.y && p.n.y !== p.y) { const x = p.x + (hy - p.y) * (p.n.x - p.x) / (p.n.y - p.y); if (x <= hx && x > qx) { qx = x; m = p.x < p.n.x ? p : p.n; if (x === hx) return m; } } p = p.n; } while (p !== o);
  if (!m) return null; const fin = m, mx = m.x, my = m.y; let tm = Infinity; p = m;
  do { if (hx >= p.x && p.x >= mx && hx !== p.x && enTri(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y)) { const t = Math.abs(hy - p.y) / (hx - p.x); if (local(p, h) && (t < tm || t === tm && (p.x > m.x || p.x === m.x && ar(m.p, m, p.p) < 0 && ar(p.n, m, m.n) < 0))) { m = p; tm = t; } } p = p.n; } while (p !== fin);
  return m;
}
const sg = x => x > 0 ? 1 : x < 0 ? -1 : 0, sobre = (p, q, r) => q.x <= Math.max(p.x, r.x) && q.x >= Math.min(p.x, r.x) && q.y <= Math.max(p.y, r.y) && q.y >= Math.min(p.y, r.y);
function cruza(p1, q1, p2, q2) { const a = sg(ar(p1, q1, p2)), b = sg(ar(p1, q1, q2)), c = sg(ar(p2, q2, p1)), d = sg(ar(p2, q2, q1)); return a !== b && c !== d || a === 0 && sobre(p1, p2, q1) || b === 0 && sobre(p1, q2, q1) || c === 0 && sobre(p2, p1, q2) || d === 0 && sobre(p2, q1, q2); }
function diagonal(a, b) {
  if (a.n.i === b.i || a.p.i === b.i) return false; let p = a; do { if (p.i !== a.i && p.n.i !== a.i && p.i !== b.i && p.n.i !== b.i && cruza(p, p.n, a, b)) return false; p = p.n; } while (p !== a);
  if (!(local(a, b) && local(b, a))) return igual(a, b) && ar(a.p, a, a.n) > 0 && ar(b.p, b, b.n) > 0;
  let c = false; const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; p = a; do { if (p.y > y !== p.n.y > y && p.n.y !== p.y && x < (p.n.x - p.x) * (y - p.y) / (p.n.y - p.y) + p.x) c = !c; p = p.n; } while (p !== a);
  return c && (ar(a.p, a, b.p) !== 0 || ar(a, b.p, b) !== 0);
}
const local = (a, b) => ar(a.p, a, a.n) < 0 ? ar(a, b, a.n) >= 0 && ar(a, a.p, b) >= 0 : ar(a, b, a.p) < 0 || ar(a, a.n, b) < 0;
function partir(a, b) { const c = { i: a.i, x: a.x, y: a.y, p: null, n: null, s: false }, d = { i: b.i, x: b.x, y: b.y, p: null, n: null, s: false }, an = a.n, bp = b.p; a.n = b; b.p = a; c.n = an; an.p = c; d.n = c; c.p = d; bp.n = d; d.p = bp; return d; }

/* ---------- azar repetible ---------- */
export const azar = (a, b = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15 | 0, 0xc2b2ae35); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return ((h ^ h >>> 15) >>> 0) / 4294967296; };

/* ---------- tipos de superficie (los pinta ciudad.js) ---------- */
export const SUP = { ventanas: 0, balcones: 1, ladrillo: 2, oficinas: 3, cristal: 4, nave: 5, casa: 6, ciega: 7, caja: 8, azotea: 10, teja: 11, pretil: 12, solar: 13, cubiertaNave: 14 };
const rgb = h => { const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lista3 = s => s.split(' ').map(rgb);
const FACHADA = lista3('ecdfc9 e6d2b2 dfc19a f0e9da dccab0 ead9c8 d3a987 cf9874 ece8e0 dad6ce c4a68e f3ecdf e2c5aa ccbba1 e6ceaa d9b7a4 efe3cf cdd1cf'), LADRILLO = lista3('b9775a a9694f c28a69 b06a4c 9c5f49'), CASA = lista3('f4efe6 efe4d0 f7f4ee e9d6b8 f0dcc4 e8c9a4 f2ebdf dfd8cc'), NAVE = lista3('d7dce2 c9d0d8 e0e3e6 bfc8d2 d2d3cf'), VIDRIO = lista3('8ea6bb 7f98ae a6b5c2 7790a6 9aaebb 6f8798');
const TEJA = lista3('b9745a b06a50 c08468 a7644c c69277 b47e63 bb8a70'), AZOTEA = lista3('c9c6be bdb0a4 d3d0c8 adaeab c1ac9b bdbfc1 a5a8aa d8d2c4 b9a79b'), CUBIERTA = lista3('dcdfe0 c9cdd0 d6d2c8 b9bfc4 cbbfb0'), PIEDRA = lista3('d9cdb6 cfc4b0 e0d6c3 c8bda8 d6cbbd');
const elige = (l, r) => l[Math.min(l.length - 1, Math.floor(r * l.length))];
const COLORES = { white: 'f3f1ec', grey: 'b4b7ba', gray: 'b4b7ba', brown: '9c7458', red: 'b4553f', yellow: 'e8cf8a', beige: 'e6d8bd', orange: 'd9935a', black: '4a4d52', pink: 'e3b9ae', blue: '8fa9c4', green: '9db292', silver: 'c4c9cd', tan: 'd2b48c', cream: 'f3e9cf', ivory: 'f5f1e2', wheat: 'ecd9b4', salmon: 'e2a78f', ochre: 'd3a35c', gold: 'dcc27a', maroon: '8e4a40', darkred: '95483b', sandybrown: 'dcae7c', peachpuff: 'f0d3ba', lightyellow: 'f3ecc9', lightgrey: 'd0d3d5', lightgray: 'd0d3d5', darkgrey: '7f8488', darkgray: '7f8488', lightbrown: 'c39f80' };
/* cuando OpenStreetMap solo dice el material, la tesela trae un color fijo por material (un bloque de cemento sería gris oscuro):
   se usa como pista del acabado, no como color de la fachada */
const MATERIAL = { '#6a7880': 'enfoscado', '#dadbdb': 'enfoscado', '#d3c2b0': 'enfoscado', '#b3b0a9': 'enfoscado', '#bd8161': 'ladrillo', '#b4a995': 'piedra', '#9d8b75': 'piedra', '#5a81a0': 'vidrio', '#b7b1a6': 'metal' };
/* uso del suelo que cambia el tipo de edificio */
const ZONA = { industrial: 'nave', garages: 'nave', railway: 'nave', retail: 'tienda', school: 'escuela', kindergarten: 'escuela', college: 'escuela', university: 'escuela', hospital: 'escuela' };
/* building:colour de OpenStreetMap, suavizado para que no desentone */
function colorOSM(c) { if (typeof c !== 'string') return null; let h = c.trim().toLowerCase().replace(/[\s_-]/g, ''); h = COLORES[h] || (/^#[0-9a-f]{6}$/.test(h) ? h.slice(1) : /^#[0-9a-f]{3}$/.test(h) ? h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : ''); if (!h) return null; const v = rgb(h), g = (v[0] + v[1] + v[2]) / 3; return v.map(x => Math.round((x * .7 + g * .3) * .92 + 18)); }

const BYTES = 24, ES = 4; // bytes por vértice; subdivisiones de la unidad de tesela
class Buf { // búfer entrelazado que crece solo
  constructor(n) { this.n = 0; this.cap = n; this.b = new ArrayBuffer(n * BYTES); this.vistas(); }
  vistas() { this.i16 = new Int16Array(this.b); this.i8 = new Int8Array(this.b); this.u8 = new Uint8Array(this.b); }
  /* x, y en unidades de tesela; z, top y bot en metros; u en columnas; normal (este, norte, arriba); c = [r, g, b] */
  v(x, y, z, u, top, bot, nx, ny, nz, c, sem, tipo, extra = 0) {
    if (this.n === this.cap) { const o = this.u8; this.cap *= 2; this.b = new ArrayBuffer(this.cap * BYTES); this.vistas(); this.u8.set(o); }
    const i = this.n++, s = i * 12, k = i * BYTES; this.i16[s] = Math.round(x * ES); this.i16[s + 1] = Math.round(y * ES); this.i16[s + 2] = Math.round(z * 10); this.i16[s + 3] = Math.max(-32768, Math.min(32767, Math.round(u * 64))); this.i16[s + 4] = Math.round(top * 10); this.i16[s + 5] = Math.round(bot * 10);
    this.i8[k + 12] = Math.round(nx * 127); this.i8[k + 13] = Math.round(ny * 127); this.i8[k + 14] = Math.round(nz * 127); this.u8[k + 16] = c[0]; this.u8[k + 17] = c[1]; this.u8[k + 18] = c[2]; this.u8[k + 19] = sem; this.u8[k + 20] = tipo; this.u8[k + 21] = extra; return i;
  }
}

/* capas de la tesela que hacen falta */
export const CAPAS = ['building', 'landcover', 'landuse', 'transportation', 'water'];
export const REJ = 4; // la tesela se dibuja en 4 × 4 trozos para descartar los que no se ven
const CIRC = 40075016.686;

export function construir(datos, { z, x, y }, op = {}) {
  const T = leerTesela(datos instanceof Uint8Array ? datos : new Uint8Array(datos), CAPAS), E = (T.building || T.landcover || { extent: 4096 }).extent;
  const n = Math.PI - 2 * Math.PI * (y + .5) / 2 ** z, lat = Math.atan(Math.sinh(n)), mu = CIRC * Math.cos(lat) / 2 ** z / E; // metros por unidad
  const B = new Buf(16384), celdas = Array.from({ length: REJ * REJ }, () => ({ a: [], d: [], top: 0 }));
  const piezas = edificios(T.building, T.landuse, E, mu, x * E, y * E, (op.tol || .3) / mu);
  /* aristas compartidas: la pared entre dos edificios pegados solo se dibuja por encima del más bajo */
  const ar2 = new Map(), clave = (ax, ay, bx, by) => { const a = Math.round(ax + 512) * 8192 + Math.round(ay + 512), b = Math.round(bx + 512) * 8192 + Math.round(by + 512); return a < b ? a * 67108864 + b : b * 67108864 + a; };
  piezas.forEach((p, k) => p.r.forEach(r => { for (let i = 0, m = r.length, j = m - 2; i < m; j = i, i += 2) { const c = clave(r[j], r[j + 1], r[i], r[i + 1]), l = ar2.get(c); if (l) l.push(k); else ar2.set(c, [k]); } }));
  piezas.forEach((p, k) => {
    if (p.sitio === true) return; const cx = Math.max(0, Math.min(REJ - 1, Math.floor(p.cx / E * REJ))), cy = Math.max(0, Math.min(REJ - 1, Math.floor(p.cy / E * REJ))), cel = celdas[cy * REJ + cx]; cel.top = Math.max(cel.top, p.h + 4);
    paredes(B, cel.a, p, k, piezas, ar2, clave, E, mu); tejado(B, cel, p, E, mu, op.detalle !== false);
  });
  /* índices: primero lo principal de cada celda y luego sus detalles */
  let total = 0; for (const c of celdas) total += c.a.length + c.d.length;
  const idx = new Uint32Array(total), rangos = []; let q = 0;
  for (const c of celdas) { const r = [q, c.a.length, 0, c.d.length, c.top]; idx.set(c.a, q); q += c.a.length; r[2] = q; idx.set(c.d, q); q += c.d.length; rangos.push(r); }
  const arb = op.arboles === 0 ? { b: new Int16Array(0), n: [0, 0], cel: [] } : arboles(T, piezas, E, mu, z, x, y, op.arboles || 2600);
  return { vert: B.b.slice(0, B.n * BYTES), idx, rangos, arb: arb.b, nArb: arb.n, celArb: arb.cel, mu, E, nEdif: piezas.length };
}

const SOBRA = 64; // las teselas traen los edificios completos hasta 64 unidades más allá de su borde
/* un edificio que cruza el borde lo dibuja entero una sola tesela: la que contiene su centro. true: lo hace la vecina; 'corta': no cabe en ninguna y se recorta */
function reparto(x0, y0, x1, y1, E) {
  const lados = []; if (x0 < 0) lados.push([-x0, x1]); if (x1 > E) lados.push([x1 - E, E - x0]); if (y0 < 0) lados.push([-y0, y1]); if (y1 > E) lados.push([y1 - E, E - y0]);
  if (!lados.length) return false; if (lados.length > 1) return 'corta'; const [f, d] = lados[0], entera = f < SOBRA - 1, enOtra = d < SOBRA - 1;
  return entera ? enOtra && (f > d || f === d && (x0 < 0 || y0 < 0)) : enOtra ? true : 'corta';
}

/* reúne las piezas de edificio y las agrupa por el contorno del edificio al que pertenecen (mismo color y estilo) */
function edificios(capa, suelo, E, mu, X0, Y0, tol) {
  const P = [], cont = []; if (!capa) return P;
  capa.features.forEach(f => {
    if (f.type !== 3) return; const pr = f.props, plano = pr.hide_3d === true, mat = MATERIAL[pr.colour] || null; let ext = null;
    for (const g of f.geom) {
      if (g.length < 6) continue; const r = limpiar(g, tol); if (r.length < 6) continue; const a = area2(r);
      if (a > 0) {
        ext = null; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
        if (x1 <= 0 || y1 <= 0 || x0 >= E || y0 >= E) continue;
        const m2 = a / 2 * mu * mu, o = { r: [r], m2, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, b: [x0, y0, x1, y1], id: Math.floor(azar(X0 + x0, Y0 + y0) * 2147483646) + 1 }; // la tesela junta en un elemento todos los edificios de igual altura y color: su id no sirve
        if (plano) { cont.push(o); ext = o; continue; }
        const h0 = +pr.render_height || 0, base = Math.max(0, +pr.render_min_height || 0), h = Math.min(400, Math.max(2.4, h0 || 5)); if (m2 < 1.5 || base >= h) continue;
        ext = o; o.h = h; o.base = base; o.sin = !base && (!h0 || h0 === 5); o.mat = mat; o.color = mat ? null : colorOSM(pr.colour); o.sitio = reparto(x0, y0, x1, y1, E); o.corta = o.sitio === 'corta'; P.push(o);
      } else if (a < 0 && ext) ext.r.push(r);
    }
  });
  /* rejilla para encontrar el contorno de cada pieza */
  const G = 32, tam = E / G, rej = new Map(); cont.forEach((c, i) => { for (let gx = Math.max(0, Math.floor(c.b[0] / tam)); gx <= Math.min(G - 1, Math.floor(c.b[2] / tam)); gx++) for (let gy = Math.max(0, Math.floor(c.b[1] / tam)); gy <= Math.min(G - 1, Math.floor(c.b[3] / tam)); gy++) { const k = gy * G + gx, l = rej.get(k); if (l) l.push(i); else rej.set(k, [i]); } });
  const grupos = new Map();
  for (const p of P) {
    let id = p.id, m2 = p.m2, px = 0, py = 0; { const r = p.r[0]; px = (r[0] + r[2] + r[4]) / 3; py = (r[1] + r[3] + r[5]) / 3; if (!dentro(px, py, p.r)) { px = p.cx; py = p.cy; } }
    for (const i of rej.get(Math.max(0, Math.min(G - 1, Math.floor(py / tam))) * G + Math.max(0, Math.min(G - 1, Math.floor(px / tam)))) || []) { const c = cont[i]; if (px >= c.b[0] && px <= c.b[2] && py >= c.b[1] && py <= c.b[3] && dentro(px, py, c.r)) { id = c.id; m2 = c.m2; break; } }
    p.g = id; p.s = Math.imul(id % 2147483647, 2654435761) ^ id % 65521; let g = grupos.get(id); if (!g) grupos.set(id, g = { m2, h: 0, n: 0 }); g.n++; g.m2 = Math.max(g.m2, m2); p.G = g;
  }
  alturas(P, zonas(suelo), E, mu);
  for (const p of P) p.G.h = Math.max(p.G.h, p.h);
  for (const p of P) {
    const s = p.s, r1 = azar(s, 1), r2 = azar(s, 2), r3 = azar(s, 3), G2 = p.G; p.sem = Math.floor(azar(s, 4) * 256); p.r3 = r3;
    p.tipo = p.m2 < 13 && p.h > 6 ? 'caja' : p.zona === 'nave' && G2.h <= 14 && G2.m2 > 180 || p.zona !== 'escuela' && !p.casco && G2.m2 > 1300 && G2.h <= 13 ? 'nave' : G2.h >= 44 ? 'torre' : G2.m2 < 260 && G2.h <= 10 ? 'casa' : 'bloque';
    if (p.tipo === 'nave') { p.pared = SUP.nave; p.c = elige(NAVE, r1); p.ct = elige(CUBIERTA, r2); }
    else if (p.tipo === 'torre') { const v = p.mat === 'vidrio' || r1 < .62; p.pared = v ? SUP.cristal : SUP.oficinas; p.c = v ? elige(VIDRIO, r2) : elige(FACHADA, r2); p.ct = elige(AZOTEA, r3); }
    else if (p.tipo === 'casa') { p.pared = SUP.casa; p.c = elige(CASA, r1); p.teja = r2 < .84; p.ct = p.teja ? elige(TEJA, r3) : elige(AZOTEA, r3); }
    else {
      const lad = p.mat ? p.mat === 'ladrillo' : r1 < (p.casco ? .13 : .24); p.pared = p.mat === 'vidrio' ? SUP.cristal : lad ? SUP.ladrillo : r1 < (p.casco ? .72 : .55) ? SUP.balcones : r1 < .92 ? SUP.ventanas : SUP.oficinas;
      p.c = p.mat === 'vidrio' ? elige(VIDRIO, r2) : lad ? elige(LADRILLO, r2) : p.mat === 'piedra' ? elige(PIEDRA, r2) : elige(FACHADA, r2);
      p.teja = p.m2 < 1500 && G2.h < 27 && p.zona !== 'tienda' && r3 < (p.casco ? .74 : p.m2 < 420 ? .46 : .22); p.ct = p.teja ? elige(TEJA, azar(s, 5)) : elige(AZOTEA, azar(s, 5));
    }
    if (p.color) p.c = p.color;
  }
  return P;
}
const zonas = capa => (capa ? capa.features : []).filter(f => f.type === 3 && ZONA[f.props.class]).map(f => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const g = f.geom.filter(r => r.length >= 6); for (const r of g) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); } return { z: ZONA[f.props.class], g, b: [x0, y0, x1, y1] }; });

/* Muchos edificios de OpenStreetMap no dicen su altura y la tesela pone 5 m a todos. Se les calcula una creíble con las alturas
   conocidas de alrededor, lo apretado que está el barrio y el tamaño de las fincas. También marca el casco (manzanas compactas) */
function alturas(P, Z, E, mu) {
  const n = Math.max(4, Math.round(E * mu / 110)), t = E / n, R = Array.from({ length: n * n }, () => [0, 0, 0, 0, 0]), lim = v => Math.max(0, Math.min(n - 1, Math.floor(v / t)));
  for (const p of P) {
    p.zona = null; for (const z of Z) if (p.cx >= z.b[0] && p.cx <= z.b[2] && p.cy >= z.b[1] && p.cy <= z.b[3] && dentro(p.cx, p.cy, z.g)) { p.zona = z.z; break; }
    const c = R[lim(p.cy) * n + lim(p.cx)]; if (p.base > 3) continue; c[0] += p.m2; if (p.m2 < 40) continue; c[1]++; c[2] += Math.min(p.m2, 1200); if (!p.sin && p.h < 45) { const w = Math.min(p.m2, 500); c[3] += w; c[4] += w * Math.min(p.h, 26); }
  }
  for (const p of P) {
    const gx = lim(p.cx), gy = lim(p.cy); let A = 0, N = 0, S = 0, W = 0, H = 0, q = 0; for (let x = Math.max(0, gx - 1); x <= Math.min(n - 1, gx + 1); x++) for (let y = Math.max(0, gy - 1); y <= Math.min(n - 1, gy + 1); y++) { const c = R[y * n + x], k = x === gx && y === gy ? 1 : .5; q += k; A += c[0] * k; N += c[1] * k; S += c[2] * k; W += c[3] * k; H += c[4] * k; }
    const area = (t * mu) ** 2, dens = Math.min(.85, A / (q * area)), propia = Math.min(.85, R[gy * n + gx][0] / area), tam = N ? S / N : 120; p.casco = dens > .33 && tam < 760;
    if (!p.sin) continue; const r = azar(p.s, 30);
    if (p.zona === 'nave' || dens < .3 && p.m2 > 1500) { p.h = p.m2 > 220 ? 7 + Math.round(r * 3) : 4.2; continue; }
    if (p.m2 < 26) { p.h = 2.9; continue; }
    let pisos = 1.45 + 5.6 * dens * Math.max(.42, Math.min(1.2, tam / 260)); if (W) { const k = Math.min(.8, W / 2600); pisos += ((H / W - .6) / 3.1 - pisos) * k; }
    if (p.zona === 'escuela') pisos = Math.min(3.4, pisos + .6); if (p.zona === 'tienda') pisos = Math.min(2, pisos); if (p.m2 < 62) pisos = Math.min(pisos, dens > .33 ? 3 : 1.4); else if (p.m2 < 300) pisos = Math.min(pisos, 1.7 + 9 * Math.max(0, propia - .12)); // casas sueltas: bajas aunque al lado haya bloques
    pisos = Math.max(1, Math.min(9, Math.round(p.corta ? pisos / 2 : pisos + (r - .5) * 1.9))) * (p.corta ? 2 : 1); p.h = Math.round((pisos * 3.1 + .7) * 10) / 10;
  }
}

function paredes(B, out, p, k, P, ar2, clave, E, mu) {
  const ws = p.pared === SUP.cristal ? 1.9 : p.pared === SUP.casa ? 3.4 : 2.7 + azar(p.s, 6) * .8;
  for (const r of p.r) for (let i = 0, m = r.length, j = m - 2; i < m; j = i, i += 2) {
    const ax = r[j], ay = r[j + 1], bx = r[i], by = r[i + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < .05) continue;
    /* recorte al cuadrado de la tesela (Liang-Barsky) */
    let t0 = 0, t1 = 1, fuera = false; if (p.corta) for (const [q, w] of [[-dx, ax], [dx, E - ax], [-dy, ay], [dy, E - ay]]) { if (q === 0) { if (w <= 0) fuera = true; } else { const t = w / q; if (q < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); } } if (fuera || t1 - t0 < 1e-6) continue;
    let bot = p.base, vec = false; const l2 = ar2.get(clave(ax, ay, bx, by)); if (l2) for (const o of l2) if (o !== k) { const q = P[o]; if (q.base <= bot + .5 && q.h > bot) { bot = Math.min(p.h, q.h); vec = vec || q.g !== p.g; } }
    if (p.h - bot < .25) continue;
    const L = l * mu, nc = Math.max(1, Math.round(L / ws)), tipo = p.tipo === 'caja' ? SUP.caja : L < 2.1 || vec && azar(p.s, i + 40) < .72 ? SUP.ciega : p.pared, nx = dy / l, ny = dx / l;
    const x0 = ax + dx * t0, y0 = ay + dy * t0, x1 = ax + dx * t1, y1 = ay + dy * t1, u0 = nc * t0, u1 = nc * t1, ex = Math.min(255, Math.round(L * 4));
    const a = B.v(x0, y0, bot, u0, p.h, bot, nx, ny, 0, p.c, p.sem, tipo, ex); B.v(x1, y1, bot, u1, p.h, bot, nx, ny, 0, p.c, p.sem, tipo, ex); B.v(x1, y1, p.h, u1, p.h, bot, nx, ny, 0, p.c, p.sem, tipo, ex); B.v(x0, y0, p.h, u0, p.h, bot, nx, ny, 0, p.c, p.sem, tipo, ex);
    out.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
}

/* triángulo con normal propia; los puntos van en [x, y, z, u] */
function cara(B, out, p, pts, c, tipo, mu) {
  const [a, b, d] = pts, ux = (b[0] - a[0]) * mu, uy = -(b[1] - a[1]) * mu, uz = b[2] - a[2], vx = (d[0] - a[0]) * mu, vy = -(d[1] - a[1]) * mu, vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1, s = nz < 0 ? -1 : 1; nx *= s / l; ny *= s / l; nz *= s / l;
  const i = pts.map(q => B.v(q[0], q[1], q[2], q[3] || 0, p.h, p.base, nx, ny, nz, c, p.sem, tipo))[0];
  for (let k = 2; k < pts.length; k++) if (s < 0) out.push(i, i + k - 1, i + k); else out.push(i, i + k, i + k - 1); // cara vista: sentido horario desde arriba
}

function tejado(B, cel, p, E, mu, detalle) {
  const out = cel.a, r = p.r[0], N = r.length / 2, h = p.h, tapa = p.tipo === 'nave' ? SUP.cubiertaNave : p.teja ? SUP.teja : SUP.azotea;
  if (p.corta) { // en el borde de la tesela: tapa plana recortada, igual en las dos teselas
    const rs = p.r.map(q => recortar(q, E)).filter(q => q.length); if (rs.length) tapaPlana(B, out, p, rs, h, p.ct, tapa === SUP.teja ? SUP.azotea : tapa, mu); return;
  }
  if (p.teja && p.m2 > 14) {
    if (N === 4 && p.r.length === 1 && aDosAguas(B, cel, p, r, mu, detalle)) return;
    /* planta irregular o con patios: faldones inclinados desde cada borde, lo más anchos que quepan, y una parte alta plana */
    const per = p.r.reduce((a, q) => a + perimetro(q), 0) * mu, tope = Math.min(p.r.length > 1 ? 3.6 : 6.5, p.m2 / per * 1.9); let q = null, d = 0;
    if (p.r.reduce((a, v) => a + v.length, 0) < 180) for (d = tope; d > .8; d *= .74) { q = p.r.map(v => encoger(v, d / mu)); if (q.every(v => v) && separados(q)) break; q = null; }
    if (q) {
      const z1 = h + d * .42; p.r.forEach((v, w) => { const e = q[w], M = v.length / 2; let u = 0; for (let i = 0; i < M; i++) { const j = (i + 1) % M, L = Math.hypot(v[j * 2] - v[i * 2], v[j * 2 + 1] - v[i * 2 + 1]) * mu; cara(B, out, p, [[v[i * 2], v[i * 2 + 1], h, u], [v[j * 2], v[j * 2 + 1], h, u + L], [e[j * 2], e[j * 2 + 1], z1, u + L], [e[i * 2], e[i * 2 + 1], z1, u]], p.ct, SUP.teja, mu); u += L; if (u > 400) u = 0; } });
      tapaPlana(B, out, p, q, z1, p.ct, SUP.teja, mu); if (detalle) chimenea(B, cel.d, p, q, z1, mu); return;
    }
  }
  /* azotea con pretil: una tira de borde (0 fuera, 1 dentro) y la tapa */
  const an = p.tipo === 'caja' ? .5 : 1.15, inter = p.m2 > 9 ? p.r.map(q => encoger(q, an / mu)) : [null];
  if (inter.every(q => q)) {
    p.r.forEach((q, w) => { const e = inter[w], M = q.length / 2, b = B.n; for (let i = 0; i < M; i++) { B.v(q[i * 2], q[i * 2 + 1], h, 0, h, p.base, 0, 0, 1, p.c, p.sem, SUP.pretil); B.v(e[i * 2], e[i * 2 + 1], h, 1, h, p.base, 0, 0, 1, p.ct, p.sem, SUP.pretil); } for (let i = 0; i < M; i++) { const a = b + i * 2, c = b + (i + 1) % M * 2; out.push(a, c, c + 1, a, c + 1, a + 1); } });
    tapaPlana(B, out, p, inter, h, p.ct, tapa, mu); if (detalle) azotea(B, cel.d, p, inter, h, mu);
  } else tapaPlana(B, out, p, p.r, h, p.ct, tapa, mu);
}
/* ¿siguen los patios separados del borde y entre sí tras inclinar los faldones? */
function separados(q) { for (let i = 1; i < q.length; i++) for (let k = 0; k < q[i].length; k += 2) { if (!dentro(q[i][k], q[i][k + 1], [q[0]])) return false; for (let j = 1; j < q.length; j++) if (j !== i && dentro(q[i][k], q[i][k + 1], [q[j]])) return false; } for (let i = 1; i < q.length; i++) for (let k = 0; k < q[0].length; k += 2) if (dentro(q[0][k], q[0][k + 1], [q[i]])) return false; return true; }
const perimetro = r => { let s = 0; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) s += Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); return s; };
/* dirección del lado más largo (vector unitario) */
function ejeLargo(r) { let m = 0, e = [1, 0]; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) { const dx = r[i] - r[j], dy = r[i + 1] - r[j + 1], l = Math.hypot(dx, dy); if (l > m) { m = l; e = [dx / l, dy / l]; } } return e; }
function tapaPlana(B, out, p, rs, h, c, tipo, mu) {
  const d = [], hu = []; rs.forEach((r, i) => { if (i) hu.push(d.length / 2); for (const v of r) d.push(v); }); const t = triangular(d, hu), b = B.n, e = ejeLargo(rs[0]);
  for (let i = 0; i < d.length; i += 2) B.v(d[i], d[i + 1], h, ((d[i] - rs[0][0]) * e[0] + (d[i + 1] - rs[0][1]) * e[1]) * mu, h, p.base, 0, 0, 1, c, p.sem, tipo);
  for (let i = 0; i < t.length; i += 3) { const a = t[i], s = t[i + 1], q = t[i + 2], cr = (d[s * 2] - d[a * 2]) * (d[q * 2 + 1] - d[a * 2 + 1]) - (d[s * 2 + 1] - d[a * 2 + 1]) * (d[q * 2] - d[a * 2]); if (cr > 0) out.push(b + a, b + s, b + q); else out.push(b + a, b + q, b + s); }
}
/* tejado a dos o cuatro aguas sobre una planta rectangular */
function aDosAguas(B, cel, p, r, mu, detalle) {
  const out = cel.a, h = p.h, L = [0, 1, 2, 3].map(i => Math.hypot(r[(i + 1) % 4 * 2] - r[i * 2], r[(i + 1) % 4 * 2 + 1] - r[i * 2 + 1]) * mu), k = L[0] + L[2] >= L[1] + L[3] ? 0 : 1, an = (L[k + 1] + L[(k + 3) % 4]) / 2, la = (L[k] + L[k + 2]) / 2;
  if (an > 15 || p.m2 / (an * la) < .86 || an < 2.2) return false;
  const V = i => [r[(i + k) % 4 * 2], r[(i + k) % 4 * 2 + 1]], z1 = h + Math.min(3.1, an / 2 * .44), m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a = V(0), b = V(1), c = V(2), d = V(3), m1 = m(b, c), m0 = m(d, a), aguas4 = p.r3 < .5 && la > an * 1.15, t = aguas4 ? Math.min(.42, an / 2 / la) : 0;
  const r0 = [m0[0] + (m1[0] - m0[0]) * t, m0[1] + (m1[1] - m0[1]) * t], r1 = [m1[0] + (m0[0] - m1[0]) * t, m1[1] + (m0[1] - m1[1]) * t];
  /* alero de 35 cm: el tejado sobresale y baja un poco */
  const al = .35 / mu, o = aguas4 ? encoger(r, -al) : null, W = i => o ? [o[(i + k) % 4 * 2], o[(i + k) % 4 * 2 + 1]] : V(i), hz = o ? h - .15 : h, f = (...q) => cara(B, out, p, q, p.ct, SUP.teja, mu);
  f([...W(0), hz, 0], [...W(1), hz, la], [...r1, z1, la * (1 - t)], [...r0, z1, la * t]); f([...W(2), hz, 0], [...W(3), hz, la], [...r0, z1, la * (1 - t)], [...r1, z1, la * t]);
  if (aguas4) { f([...W(1), hz, 0], [...W(2), hz, an], [...r1, z1, an / 2]); f([...W(3), hz, 0], [...W(0), hz, an], [...r0, z1, an / 2]); }
  else for (const [q, s, u] of [[b, c, r1], [d, a, r0]]) { const dx = s[0] - q[0], dy = s[1] - q[1], l = Math.hypot(dx, dy) || 1, i = B.v(q[0], q[1], h, 0, z1, p.base, dy / l, dx / l, 0, p.c, p.sem, SUP.ciega, 9); B.v(s[0], s[1], h, 1, z1, p.base, dy / l, dx / l, 0, p.c, p.sem, SUP.ciega, 9); B.v(u[0], u[1], z1, .5, z1, p.base, dy / l, dx / l, 0, p.c, p.sem, SUP.ciega, 9); out.push(i, i + 1, i + 2); }
  if (detalle && azar(p.s, 9) < .7) { const q = .25 + azar(p.s, 10) * .5; caja(B, cel.d, p, r0[0] + (r1[0] - r0[0]) * q, r0[1] + (r1[1] - r0[1]) * q, h, z1 + .9, .32, .32, [1, 0], mu, [196, 150, 128], SUP.caja); }
  return true;
}
/* cajón orientado según e, de medio ancho ax y medio fondo ay (metros) */
function caja(B, out, p, x, y, z0, z1, ax, ay, e, mu, c, tipo) {
  const ex = e[0] * ax / mu, ey = e[1] * ax / mu, fx = -e[1] * ay / mu, fy = e[0] * ay / mu, v = [[x - ex - fx, y - ey - fy], [x + ex - fx, y + ey - fy], [x + ex + fx, y + ey + fy], [x - ex + fx, y - ey + fy]];
  for (let i = 0; i < 4; i++) { const a = v[i], b = v[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, k = B.v(a[0], a[1], z0, 0, z1, z0, dy / l, dx / l, 0, c, p.sem, tipo); B.v(b[0], b[1], z0, 1, z1, z0, dy / l, dx / l, 0, c, p.sem, tipo); B.v(b[0], b[1], z1, 1, z1, z0, dy / l, dx / l, 0, c, p.sem, tipo); B.v(a[0], a[1], z1, 0, z1, z0, dy / l, dx / l, 0, c, p.sem, tipo); out.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const k = B.n; for (const a of v) B.v(a[0], a[1], z1, 0, z1, z0, 0, 0, 1, c, p.sem, tipo); out.push(k, k + 1, k + 2, k, k + 2, k + 3);
}
function sitio(p, rs, margen, mu, k) { // punto al azar dentro de la azotea, lejos del borde
  const r = rs[0]; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
  for (let t = 0; t < 7; t++) { const x = x0 + (x1 - x0) * azar(p.s, k * 17 + t * 2 + 100), y = y0 + (y1 - y0) * azar(p.s, k * 17 + t * 2 + 101); if (dentro(x, y, rs) && distBorde(x, y, rs) * mu > margen) return [x, y]; } return null;
}
const chimenea = (B, out, p, rs, z, mu) => { if (azar(p.s, 11) < .6) { const q = sitio(p, rs, .4, mu, 1); if (q) caja(B, out, p, q[0], q[1], z - .1, z + 1.1, .32, .32, ejeLargo(rs[0]), mu, [196, 150, 128], SUP.caja); } };
/* casetones de escalera, aires acondicionados y placas solares */
function azotea(B, out, p, rs, h, mu) {
  if (p.m2 < 70 || p.tipo === 'caja') return; const e = ejeLargo(rs[0]), r = k => azar(p.s, k), gr = [186, 189, 192];
  if (p.tipo === 'nave') { for (let k = 0, n = Math.min(7, Math.round(p.m2 / 700)); k < n; k++) { const q = sitio(p, rs, 2, mu, k + 2); if (q) caja(B, out, p, q[0], q[1], h, h + 1.3, 1.5, 1.1, e, mu, gr, SUP.caja); } return; }
  const nc = p.G.n > 1 ? 0 : p.m2 > 130 ? 1 + (p.m2 > 700 ? 1 : 0) : 0; for (let k = 0; k < nc; k++) { const q = sitio(p, rs, 2.2, mu, k + 2); if (q) caja(B, out, p, q[0], q[1], h, h + 2.6, 1.9, 1.5, e, mu, p.c, SUP.caja); }
  for (let k = 0, n = Math.min(6, Math.round(p.m2 / 95 * (.4 + r(20) * 1.2))); k < n; k++) { const q = sitio(p, rs, 1, mu, k + 6); if (q) caja(B, out, p, q[0], q[1], h, h + .95, .62, .42, e, mu, gr, SUP.caja); }
  if (r(21) < .2 && p.m2 > 110) for (let k = 0; k < 5; k++) { const q = sitio(p, rs, 1.6, mu, k + 14); if (!q) continue; const a = 1.7 / mu, b = .55 / mu; cara(B, out, p, [[q[0] - a, q[1] + b, h + .25, 0], [q[0] + a, q[1] + b, h + .25, 3.4], [q[0] + a, q[1] - b, h + .85, 3.4], [q[0] - a, q[1] - b, h + .85, 0]], [34, 48, 84], SUP.solar, mu); }
}

/* ---------- árboles ---------- */
/* en bosques, parques y jardines, sin pisar calles, agua ni edificios. Repetible: cada punto sale de su posición en el mundo.
   Devuelve Int16 [x·4, y·4, escala·100, matiz] por árbol: primero los de copa redonda, luego los cipreses y pinos, cada especie por trozos. */
const ANCHOS = { motorway: 13, trunk: 11, primary: 9, secondary: 8, tertiary: 7, minor: 5.5, service: 4, path: 2.4, track: 3, rail: 5, transit: 4 };
function arboles(T, P, E, mu, z, tx, ty, max) {
  const zonas = [], pon = (f, paso, ci) => { const rs = f.geom.filter(g => g.length >= 6); if (rs.length) zonas.push([rs, paso, ci]); };
  for (const f of (T.landcover || { features: [] }).features) if (f.type === 3) { const s = f.props.subclass; if (f.props.class === 'wood') pon(f, 9.5, .45); else if (s === 'park' || s === 'garden' || s === 'village_green') pon(f, 14, .18); else if (s === 'grass' || s === 'recreation_ground') pon(f, 24, .1); }
  for (const f of (T.landuse || { features: [] }).features) if (f.type === 3 && f.props.class === 'cemetery') pon(f, 15, .95);
  if (!zonas.length) return { b: new Int16Array(0), n: [0, 0], cel: [] };
  /* rejilla con las calles y los edificios para no plantar encima */
  const G = 64, tam = E / G, rej = Array.from({ length: G * G }, () => null), mete = (x0, y0, x1, y1, o) => { for (let gx = Math.max(0, Math.floor(x0 / tam)); gx <= Math.min(G - 1, Math.floor(x1 / tam)); gx++) for (let gy = Math.max(0, Math.floor(y0 / tam)); gy <= Math.min(G - 1, Math.floor(y1 / tam)); gy++) { const k = gy * G + gx; (rej[k] || (rej[k] = [])).push(o); } };
  for (const f of (T.transportation || { features: [] }).features) { const w = ANCHOS[f.props.class]; if (!w || f.props.brunnel === 'tunnel') continue; const m = (w / 2 + 2) / mu; if (f.type === 2) for (const g of f.geom) for (let i = 2; i < g.length; i += 2) mete(Math.min(g[i], g[i - 2]) - m, Math.min(g[i + 1], g[i - 1]) - m, Math.max(g[i], g[i - 2]) + m, Math.max(g[i + 1], g[i - 1]) + m, [0, g[i - 2], g[i - 1], g[i], g[i + 1], m]); }
  for (const f of (T.water || { features: [] }).features) if (f.type === 3) mete(0, 0, E, E, [1, f.geom.filter(g => g.length >= 6)]);
  for (const p of P) mete(p.b[0], p.b[1], p.b[2], p.b[3], [1, p.r, 2.6 / mu]);
  const libre = (x, y) => { for (const o of rej[Math.min(G - 1, Math.floor(y / tam)) * G + Math.min(G - 1, Math.floor(x / tam))] || []) { if (o[0]) { if (dentro(x, y, o[1]) || o[2] && distBorde(x, y, o[1]) < o[2]) return false; } else { const dx = o[3] - o[1], dy = o[4] - o[2], t = Math.max(0, Math.min(1, ((x - o[1]) * dx + (y - o[2]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(x - o[1] - t * dx, y - o[2] - t * dy) < o[5]) return false; } } return true; };
  const red = [], alt = [], visto = new Set(); let vistos = 0;
  for (const [rs, paso, ci] of zonas) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const r of rs) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
    const s = paso / mu, X0 = tx * E, Y0 = ty * E; x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(E, x1); y1 = Math.min(E, y1);
    for (let gx = Math.floor((X0 + x0) / s); gx <= (X0 + x1) / s; gx++) for (let gy = Math.floor((Y0 + y0) / s); gy <= (Y0 + y1) / s; gy++) {
      const a = azar(gx, gy), x = (gx + .1 + a * .8) * s - X0, y = (gy + .1 + azar(gy, gx) * .8) * s - Y0; if (x < 0 || y < 0 || x >= E || y >= E || !dentro(x, y, rs)) continue;
      if (++vistos > 60000) break; const k = Math.floor(x / 14) * 4096 + Math.floor(y / 14); if (visto.has(k) || !libre(x, y)) continue; visto.add(k);
      const c = azar(gx + 7, gy + 3); (c < ci ? alt : red).push([Math.round(x * ES), Math.round(y * ES), Math.round((.78 + azar(gx + 1, gy) * .55) * 100), Math.floor(azar(gx, gy + 1) * 255)]);
    }
  }
  const tot = red.length + alt.length, f = tot > max ? max / tot : 1, q = l => f < 1 ? l.filter((_, i) => azar(i, 5) < f) : l, A = q(red), C = q(alt), b = new Int16Array((A.length + C.length) * 4);
  /* ordenados por trozo de la tesela, para dibujar solo los que se ven: cel[especie][trozo] = [primero, cuántos] */
  const nc = v => Math.min(REJ - 1, Math.floor(v[1] / ES / E * REJ)) * REJ + Math.min(REJ - 1, Math.floor(v[0] / ES / E * REJ)); let ini = 0;
  const cel = [A, C].map(l => { const g = Array.from({ length: REJ * REJ }, () => []); for (const v of l) g[nc(v)].push(v); return g.map(vs => { const r = [ini, vs.length]; for (const v of vs) b.set(v, 4 * ini++); return r; }); });
  return { b, n: [A.length, C.length], cel };
}
