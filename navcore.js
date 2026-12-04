/* núcleo de la navegación (puro): recibe la navegación N por parámetro */
import { hav, bearing, projSeg } from './geo.js';
import { instr, fmtVoice, lower } from './texto.js';

/* prepara una ruta OSRM: puntos, distancias acumuladas y posición de cada maniobra */
export function prep(r) {
  const c = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), cum = [0];
  for (let i = 1; i < c.length; i++) cum[i] = cum[i - 1] + hav(c[i - 1], c[i]);
  const steps = r.legs.flatMap(l => l.steps); let j = 0;
  steps.forEach(s => {
    const loc = { lng: s.maneuver.location[0], lat: s.maneuver.location[1] }; let best = 1e12, bi = j;
    for (let i = j; i < c.length; i++) { const d = hav(c[i], loc); if (d < best) { best = d; bi = i; } if (best < 5 && d > 200) break; }
    j = bi; s.at = cum[bi]; s.text = instr(s);
  });
  return { r, c, cum, steps, total: cum[cum.length - 1] || r.distance, seg: 0, off: 0, lastRe: Date.now(), said: {} };
}
/* ajusta la posición a la ruta; actualiza N.seg */
export function matchPosition(N, me) {
  let best = { d: 1e12, i: 0, t: 0 };
  const scan = (a, b) => { for (let i = a; i < b; i++) { const q = projSeg(me, N.c[i], N.c[i + 1]); if (q.d < best.d) best = { d: q.d, i, t: q.t }; } };
  scan(Math.max(0, N.seg - 10), Math.min(N.c.length - 1, N.seg + 400));
  if (best.d > 60) scan(0, N.c.length - 1);
  N.seg = best.i;
  const done = N.cum[best.i] + (N.cum[best.i + 1] - N.cum[best.i] || 0) * best.t, left = Math.max(0, N.total - done);
  return { i: best.i, t: best.t, d: best.d, done, left };
}
/* siguiente maniobra según lo recorrido */
export function currentStep(N, done) {
  let k = N.steps.findIndex(s => s.at > done + 3); if (k < 0) k = N.steps.length - 1;
  const s = N.steps[k], dist = Math.max(0, s.at - done), nx = N.steps[k + 1];
  return { k, s, dist, nx };
}
/* aviso de voz que toca decir ahora (o null); marca en N.said lo ya dicho */
export function voiceCue(N, k, dist, s, nx) {
  const th = N.mode === 'car' ? [1000, 300, 45] : N.mode === 'bike' ? [250, 80, 20] : [120, 40, 12];
  const said = N.said[k] = N.said[k] || [];
  for (const t of th) {
    if (dist <= t && !said.includes(t)) {
      th.filter(x => x >= t).forEach(x => said.push(x));
      if (dist > t * 0.4 || t === th[2]) {
        return { text: t === th[2] ? 'Ahora, ' + lower(s.text) : `En ${fmtVoice(dist)}, ${lower(s.text)}` + (nx && nx.at - s.at < 150 && nx.maneuver.type !== 'arrive' ? ', y después, ' + lower(nx.text) : ''), urgent: t === th[2] };
      }
      return null;
    }
  }
  return null;
}
/* tramo de ruta en el que buscar señales: desde `from` hasta 12 km después */
export function signWindow(N, from) {
  const to = from + 12000, pts = []; let i0 = -1, i1 = 0, lastP = null;
  for (let i = 0; i < N.c.length; i++) {
    if (N.cum[i] < from - 200) continue; if (N.cum[i] > to) break;
    if (i0 < 0) i0 = i; i1 = i;
    if (!lastP || hav(lastP, N.c[i]) > 60) { pts.push(N.c[i]); lastP = N.c[i]; }
  }
  return { pts, i0, i1, to };
}
/* proyecta los nodos de Overpass sobre la ruta y los añade a N.signs (ordenadas por distancia) */
export function projectSigns(N, elements, i0, i1) {
  elements.forEach(e => {
    const type = signType(e.tags || {}); if (!type || N.signs.some(x => x.id === e.id)) return;
    const p = { lat: e.lat, lng: e.lon }; let best = { d: 1e12, i: 0, t: 0 };
    for (let i = Math.max(0, i0 - 1); i < Math.min(N.c.length - 1, i1 + 1); i++) { const q = projSeg(p, N.c[i], N.c[i + 1]); if (q.d < best.d) best = { d: q.d, i, t: q.t }; }
    if (best.d > (type === 'stop' || type === 'give_way' ? 8 : 15)) return;
    const at = N.cum[best.i] + (N.cum[best.i + 1] - N.cum[best.i]) * best.t;
    if (N.signs.some(x => x.type === type && Math.abs(x.at - at) < 40)) return;
    N.signs.push({ id: e.id, type, at, lat: p.lat, lng: p.lng, max: parseLimit(e.tags.maxspeed), said: false });
  });
  N.signs.sort((a, b) => a.at - b.at);
}
export function parseLimit(v) {
  if (!v) return null;
  const z = { 'ES:urban': 50, 'ES:rural': 90, 'ES:motorway': 120, 'ES:trunk': 100, 'ES:living_street': 20, 'ES:zone30': 30 };
  if (z[v]) return z[v];
  const n = parseInt(v, 10); if (isNaN(n)) return null;
  return /mph/.test(v) ? Math.round(n * 1.609) : n;
}
export function signType(t) {
  if (t.railway === 'level_crossing') return 'rail';
  return { traffic_signals: 'signals', stop: 'stop', give_way: 'give_way', speed_camera: 'camera', crossing: 'crossing' }[t.highway];
}
/* punto de la ruta a `pos` metros del inicio, con el rumbo del tramo (simulación) */
export function simPoint(N, pos) {
  const c = N.c, cum = N.cum; let i = cum.findIndex(x => x > pos); if (i < 1) i = c.length - 1;
  const a = c[i - 1], b = c[i], f = Math.min(1, (pos - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1));
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, heading: bearing(a, b) };
}
