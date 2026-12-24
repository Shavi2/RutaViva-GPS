// Codificador mínimo de teselas vectoriales (MVT) para las pruebas y una ciudad inventada: así no hace falta red.
const vi = (n, o) => { n = Math.round(n); while (n > 127) { o.push(n % 128 + 128); n = Math.floor(n / 128); } o.push(n); };
const campo = (f, bytes, o) => { vi(f * 8 + 2, o); vi(bytes.length, o); for (const b of bytes) o.push(b); };
const zz = n => n < 0 ? -n * 2 - 1 : n * 2;
const txt = s => [...new TextEncoder().encode(s)];
/** capas: { nombre: [{ id, type: 1|2|3, props, geom: [[x,y,x,y…]…] }] } → Uint8Array */
export function codificar(capas, extent = 4096) {
  const T = [];
  for (const n in capas) {
    const L = [], keys = [], vals = []; campo(1, txt(n), L);
    for (const f of capas[n]) {
      const F = [], tags = [], G = []; if (f.id) { vi(8, F); vi(f.id, F); }
      for (const k in f.props || {}) { let a = keys.indexOf(k); if (a < 0) a = keys.push(k) - 1; const v = JSON.stringify(f.props[k]); let b = vals.indexOf(v); if (b < 0) b = vals.push(v) - 1; vi(a, tags); vi(b, tags); }
      campo(2, tags, F); vi(24, F); vi(f.type, F); let x = 0, y = 0;
      for (const g of f.geom) { const p = g.map(Math.round); vi(9, G); vi(zz(p[0] - x), G); vi(zz(p[1] - y), G); x = p[0]; y = p[1]; const m = p.length / 2 - 1; if (m) { vi(m * 8 + 2, G); for (let i = 1; i <= m; i++) { vi(zz(p[i * 2] - x), G); vi(zz(p[i * 2 + 1] - y), G); x = p[i * 2]; y = p[i * 2 + 1]; } } if (f.type === 3) vi(15, G); }
      campo(4, G, F); campo(2, F, L);
    }
    for (const k of keys) campo(3, txt(k), L);
    for (const v of vals.map(JSON.parse)) { const V = []; if (typeof v === 'string') campo(1, txt(v), V); else if (typeof v === 'boolean') { vi(56, V); vi(v ? 1 : 0, V); } else { vi(25, V); V.push(...new Uint8Array(new Float64Array([v]).buffer)); } campo(4, V, L); }
    vi(40, L); vi(extent, L); vi(120, L); vi(2, L); campo(3, L, T);
  }
  return new Uint8Array(T);
}
const rnd = s => () => { s = Math.imul(s ^ s >>> 15, 1 | s); s ^= s + Math.imul(s ^ s >>> 7, 61 | s); return ((s ^ s >>> 14) >>> 0) / 4294967296; };
/** ciudad inventada en una tesela: ensanche con patios, casco con casas, torres, naves, parque y río */
export function ciudadFalsa(sem = 7) {
  const r = rnd(sem), building = [], transportation = [], landcover = [], water = [], landuse = []; let id = 100;
  const rot = (cx, cy, a) => (x, y) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)], pol = (f, pts) => pts.flatMap(([x, y]) => f(x, y)), P = 260, A = .12;
  const pon = (geom, h, extra) => building.push({ id: id++, type: 3, props: Object.assign({ render_height: h, render_min_height: 0 }, extra), geom });
  for (let i = -1; i < 17; i++) for (let j = -1; j < 17; j++) {
    const cx = i * P + 130, cy = j * P + 130, f = rot(cx, cy, A), zona = i < 6 ? 'ensanche' : i < 11 ? (j < 7 ? 'casas' : 'mixta') : j < 8 ? 'torres' : 'naves';
    if (i === 6 && j >= 7 && j < 12 || i === 7 && j >= 7 && j < 12) { landcover.push({ type: 3, props: { class: 'grass', subclass: 'park' }, geom: [pol(f, [[-125, -125], [125, -125], [125, 125], [-125, 125]])] }); continue; }
    const m = 104;
    if (zona === 'ensanche') { // manzana cerrada con patio, partida en fincas
      const n = 4, d = 34; for (let k = 0; k < n; k++) { const a = -m + k * 2 * m / n, b = a + 2 * m / n, h = 12 + Math.floor(r() * 5) * 3.1; pon([pol(f, [[a, -m], [b, -m], [b, -m + d], [a, -m + d]])], h); pon([pol(f, [[a, m - d], [b, m - d], [b, m], [a, m]])], 12 + Math.floor(r() * 5) * 3.1); }
      for (let k = 0; k < 3; k++) { const a = -m + d + k * (2 * m - 2 * d) / 3, b = a + (2 * m - 2 * d) / 3; pon([pol(f, [[-m, a], [-m + d, a], [-m + d, b], [-m, b]])], 12 + Math.floor(r() * 5) * 3.1); pon([pol(f, [[m - d, a], [m, a], [m, b], [m - d, b]])], 12 + Math.floor(r() * 5) * 3.1); }
      if (r() < .5) pon([pol(f, [[-30, -40], [30, -40], [30, 20], [-30, 20]])], 5);
    } else if (zona === 'casas') { for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { const w = 15 + r() * 8, h = 11 + r() * 5, x = -78 + a * 52 + (r() - .5) * 8, y = -52 + b * 104 + (r() - .5) * 10; if (r() < .25) pon([pol(f, [[x - w, y - h], [x + w, y - h], [x + w, y + h * .2], [x + w * .1, y + h * .2], [x + w * .1, y + h], [x - w, y + h]])], 6.2); else pon([pol(f, [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]])], r() < .5 ? 6.2 : 3.4); } }
    else if (zona === 'mixta') { const o = pol(f, [[-m, -m], [m, -m], [m, m * .4], [m * .3, m], [-m, m]]); building.push({ id: id++, type: 3, props: { render_height: 20, render_min_height: 0, hide_3d: true }, geom: [o] }); pon([pol(f, [[-m, -m], [m, -m], [m, -20], [-m, -20]]), ], 21); pon([pol(f, [[-m, -20], [m, -20], [m, m * .4], [m * .3, m], [-m, m]]), pol(f, [[-40, 10], [-40, 50], [20, 50], [20, 10]])], 14.5); pon([pol(f, [[-12, -70], [0, -70], [0, -58], [-12, -58]])], 24.5); }
    else if (zona === 'torres') { const h = 38 + r() * 75; pon([pol(f, [[-45, -45], [45, -45], [45, 45], [-45, 45]])], h); pon([pol(f, [[-m, -m], [-55, -m], [-55, m], [-m, m]])], 14); }
    else pon([pol(f, [[-m, -m * .7], [m, -m * .7], [m, m * .7], [-m, m * .7]])], 7 + r() * 4);
  }
  const g = rot(0, 0, 0); for (let i = -1; i < 18; i++) { transportation.push({ type: 2, props: { class: i % 5 ? 'minor' : 'primary' }, geom: [[i * P, -60, i * P, 4160]] }); transportation.push({ type: 2, props: { class: i % 4 ? 'minor' : 'secondary' }, geom: [[-60, i * P, 4160, i * P]] }); } void g;
  landcover.push({ type: 3, props: { class: 'wood' }, geom: [[1700, 3300, 2400, 3250, 2500, 4000, 1650, 4050]] }); water.push({ type: 3, props: { class: 'river' }, geom: [[-80, 3000, 1500, 3100, 1500, 3190, -80, 3100]] });
  return { building, transportation, landcover, water, landuse };
}
