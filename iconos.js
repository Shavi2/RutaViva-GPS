/* Iconos del mapa dibujados al momento con Canvas 2D (sin descargar hojas de iconos): lugares, escudos de carretera y flechas. */
const T = 2; // píxeles por punto
/* glifos en una rejilla de 24 (trazo blanco de 2,1 salvo los marcados con f: relleno) */
const LUGAR = {
  'rv-gasolinera': ['#2f6bff', 'M6 19V6.5A1.5 1.5 0 0 1 7.5 5h5A1.5 1.5 0 0 1 14 6.5V19M5 19h10M6 11h8M14 9l3 2.6V16a1.3 1.3 0 0 0 2.6 0V9.5L17 7'],
  'rv-cargador': ['#0c9a6a', 'M13 4 7 13h4.6L11 20l6-9h-4.6z', 1],
  'rv-parking': ['#2563ff', 'M9 19V5h4.2a4.1 4.1 0 0 1 0 8.2H9'],
  'rv-hospital': ['#e5383b', 'M12 6v12M6 12h12'],
  'rv-farmacia': ['#12a150', 'M12 6v12M6 12h12'],
  'rv-tren': ['#0f6f8f', 'M7 5h10a1 1 0 0 1 1 1v8.5a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1zM6 11.5h12M9 14h.1M15 14h.1M8.5 17 7 19.5M15.5 17l1.5 2.5'],
  'rv-metro': ['#d6331f', 'M6 17V7l6 7 6-7v10'],
  'rv-bus': ['#0f6f8f', 'M6 6h12v10H6zM6 11h12M8.5 16v2.4M15.5 16v2.4M8.6 13.6h.1M15.4 13.6h.1'],
  'rv-comida': ['#e06a1b', 'M8.5 5v14M6 5v4a2.5 2.5 0 0 0 5 0V5M16 19V5c-1.8 1-2.5 3.6-2.5 7H16'],
  'rv-cafe': ['#9a6433', 'M6 9h10v4.5a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4zM16 10h1.4a2 2 0 0 1 0 4H16M9 4.6v1.6M12.6 4.6v1.6'],
  'rv-bar': ['#a8472f', 'M6 6h12l-6 7zM12 13v6M8.5 19h7'],
  'rv-hotel': ['#b04793', 'M5 18V7M5 15h14v3M19 15v-2a3 3 0 0 0-3-3h-6v5M7.6 11.6h.1'],
  'rv-turismo': ['#8a4bd0', 'M5 9.5 12 5l7 4.5zM7 12v5M12 12v5M17 12v5M5.5 19h13'],
  'rv-parque': ['#3f9142', 'M12 5a4.4 4.4 0 0 1 3.6 6.9A3.6 3.6 0 0 1 14 16h-4a3.6 3.6 0 0 1-1.6-4.1A4.4 4.4 0 0 1 12 5zM12 12v8'],
  'rv-estudio': ['#8c6a00', 'M4.5 9.5 12 6l7.5 3.5L12 13zM8 11.5V15c0 1 1.8 2 4 2s4-1 4-2v-3.5'],
  'rv-compra': ['#7a56e0', 'M6.5 9h11l-.9 10H7.4zM9.2 11V8a2.8 2.8 0 0 1 5.6 0v3'],
  'rv-banco': ['#3d7a68', 'M5 9.5 12 5l7 4.5zM7.5 12v4.5M12 12v4.5M16.5 12v4.5M5.5 19h13'],
  'rv-punto': ['#7a8698', 'M12 12h.01']
};
function lienzo(w, h) { const c = document.createElement('canvas'); c.width = w * T; c.height = h * T; const g = c.getContext('2d'); g.scale(T, T); return [c, g]; }
const datos = (c, g) => { const d = g.getImageData(0, 0, c.width, c.height); return { width: d.width, height: d.height, data: new Uint8Array(d.data.buffer) }; };

function lugar([color, d, relleno], noche) {
  const [c, g] = lienzo(26, 26), punto = d === LUGAR['rv-punto'][1], r = punto ? 5 : 11;
  g.shadowColor = 'rgba(10,20,40,.35)'; g.shadowBlur = 2.4 * T; g.shadowOffsetY = 1 * T;
  g.fillStyle = noche ? '#dfe8f6' : '#ffffff'; g.beginPath(); g.arc(13, 13, r, 0, 7); g.fill(); g.shadowColor = 'transparent';
  g.fillStyle = color; g.beginPath(); g.arc(13, 13, r - 1.5, 0, 7); g.fill();
  if (!punto) { g.translate(13 - 12 * .68, 13 - 12 * .68); g.scale(.68, .68); g.lineWidth = 2.3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#fff'; const p = new Path2D(d); if (relleno) g.fill(p); g.stroke(p); }
  return datos(c, g);
}
function escudo(color, borde) {
  const [c, g] = lienzo(22, 16); g.beginPath(); const r = 4, x = 1, y = 1, w = 20, h = 14;
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  g.fillStyle = color; g.fill(); g.lineWidth = 1.2; g.strokeStyle = borde; g.stroke(); return datos(c, g);
}
/* flecha pintada en la calzada (un solo color: se tiñe con icon-color, así que va como SDF) */
function sentido() {
  const W = 26, H = 14, N = W * T, M = H * T, out = new Uint8Array(N * M * 4), seg = [[3, 7, 19, 7, 1.5]], tri = [[17, 2.6], [24, 7], [17, 11.4]];
  const ds = (px, py, a) => { const dx = a[2] - a[0], dy = a[3] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy) - a[4]; };
  const dt = (px, py) => { let d = 1e9, s = 1; for (let i = 0; i < 3; i++) { const a = tri[i], b = tri[(i + 1) % 3]; d = Math.min(d, ds(px, py, [a[0], a[1], b[0], b[1], 0])); if ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]) < 0) s = 0; } return s ? -d : d; };
  for (let y = 0; y < M; y++) for (let x = 0; x < N; x++) { const px = (x + .5) / T, py = (y + .5) / T, d = Math.min(ds(px, py, seg[0]), dt(px, py)); out[(y * N + x) * 4 + 3] = Math.max(0, Math.min(255, Math.round(255 * (.75 - d * T / 8)))); }
  return { width: N, height: M, data: out };
}
/* puntas de flecha que avanzan sobre la ruta */
function punta(color) {
  const [c, g] = lienzo(16, 16); g.lineCap = g.lineJoin = 'round'; g.lineWidth = 2.6; g.strokeStyle = color; g.beginPath(); g.moveTo(5.5, 3.5); g.lineTo(10.5, 8); g.lineTo(5.5, 12.5); g.stroke(); return datos(c, g);
}
/* charco de luz de una farola sobre la calle */
function farola() {
  const [c, g] = lienzo(32, 32), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,214,150,.80)'); r.addColorStop(.12, 'rgba(255,196,116,.55)'); r.addColorStop(.45, 'rgba(255,170,84,.20)'); r.addColorStop(1, 'rgba(255,160,70,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32); return datos(c, g);
}
/* señales de tráfico sobre la ruta, con la forma de las de verdad */
const SENAL = {
  signals(g) { caja(g, 7, 1.5, 12, 23, 4.5, '#1c2532'); [['#ff4b3e', 6.6], ['#ffc12e', 13], ['#2fd07a', 19.4]].forEach(([c, y]) => { g.fillStyle = c; g.beginPath(); g.arc(13, y, 2.5, 0, 7); g.fill(); }); },
  stop(g) { const p = new Path2D(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4, x = 13 + Math.cos(a) * 11.6, y = 13 + Math.sin(a) * 11.6; if (i) p.lineTo(x, y); else p.moveTo(x, y); } p.closePath(); relleno(g, p, '#d9261c'); g.fillStyle = '#fff'; g.font = '800 7.4px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', 13, 13.4); },
  give_way(g) { triangulo(g, 13, 24, 1); },
  rail(g) { triangulo(g, 13, 2, -1); g.strokeStyle = '#1c2532'; g.lineWidth = 2; g.beginPath(); g.moveTo(9.8, 13); g.lineTo(16.2, 19.6); g.moveTo(16.2, 13); g.lineTo(9.8, 19.6); g.stroke(); },
  crossing(g) { caja(g, 2, 2, 22, 22, 5, '#1f62e0'); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(13, 5.4); g.lineTo(21, 20); g.lineTo(5, 20); g.closePath(); g.fill(); g.fillStyle = g.strokeStyle = '#1c2532'; g.beginPath(); g.arc(13.2, 10.4, 1.35, 0, 7); g.fill(); g.lineWidth = 1.5; g.beginPath(); g.moveTo(13.1, 11.8); g.lineTo(12.8, 14.8); g.lineTo(11, 18); g.moveTo(12.8, 14.8); g.lineTo(14.8, 18); g.moveTo(11, 13.6); g.lineTo(13, 12.6); g.lineTo(15, 13.8); g.stroke(); },
  camera(g) { caja(g, 2, 2, 22, 22, 7, '#6b3df5'); g.strokeStyle = '#fff'; g.lineWidth = 1.9; g.strokeRect(6, 9, 14, 9.6); g.beginPath(); g.arc(13, 13.8, 2.7, 0, 7); g.moveTo(10, 8.6); g.lineTo(11.2, 6.8); g.lineTo(14.8, 6.8); g.lineTo(16, 8.6); g.stroke(); }
};
function relleno(g, p, color) { g.save(); g.shadowColor = 'rgba(8,16,34,.45)'; g.shadowBlur = 2.4 * T; g.shadowOffsetY = T; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(p); g.restore(); g.fillStyle = color; g.fill(p); }
function caja(g, x, y, w, h, r, color) { const p = new Path2D(); p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath(); relleno(g, p, color); }
function triangulo(g, x, punta, s) { const p = new Path2D(), b = punta - s * 20.5; p.moveTo(x, punta); p.lineTo(x + 11.4, b); p.lineTo(x - 11.4, b); p.closePath(); relleno(g, p, '#d9261c'); g.save(); g.translate(x, b + s * 6.6); g.scale(.56, .56); g.translate(-x, -(b + s * 6.6)); g.fillStyle = '#fff'; g.fill(p); g.restore(); }
/* punta de la flecha blanca que marca el próximo giro (mira hacia arriba) */
function cabeza() {
  const [c, g] = lienzo(30, 30), p = new Path2D(); p.moveTo(15, 4); p.lineTo(26, 21.5); p.lineTo(4, 21.5); p.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#0f3fae'; g.stroke(p); g.lineWidth = 2; g.strokeStyle = g.fillStyle = '#fff'; g.stroke(p); g.fill(p); return datos(c, g);
}
/* añade a MapLibre los iconos del estilo; se llama cada vez que se carga un estilo */
export function ponerIconos(m, noche) {
  const pon = (id, img, o) => { try { if (m.hasImage(id)) m.removeImage(id); m.addImage(id, img, Object.assign({ pixelRatio: T }, o)); } catch (e) { console.error(e); } };
  for (const id in LUGAR) pon(id, lugar(LUGAR[id], noche));
  const s = { stretchX: [[8 * T, 14 * T]], stretchY: [[6 * T, 10 * T]], content: [3 * T, 2 * T, 19 * T, 14 * T] };
  pon('rv-escudo-azul', escudo(noche ? '#1c4fb8' : '#1d5fd6', noche ? '#b9c9ea' : '#ffffff'), s); pon('rv-escudo-rojo', escudo(noche ? '#a92a2a' : '#cf2f2f', noche ? '#e3bcbc' : '#ffffff'), s); pon('rv-escudo-naranja', escudo(noche ? '#c78532' : '#ffb03b', noche ? '#5a3a12' : '#8a5a12'), s);
  if (noche) pon('rv-farola', farola());
  for (const t in SENAL) { const [c, g] = lienzo(26, 26); SENAL[t](g); pon('rv-s-' + t, datos(c, g)); }
  pon('rv-cabeza', cabeza()); pon('rv-sentido', sentido(), { sdf: true }); pon('rv-punta', punta('rgba(255,255,255,.95)'));
}
