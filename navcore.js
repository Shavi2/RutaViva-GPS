/* núcleo de la navegación (puro): recibe la navegación N por parámetro */
import { hav, bearing, projSeg, angDiff } from './geo.js';
import { instr, fmtVoice, lower } from './texto.js';

let GEN = 0;
/* prepara una ruta OSRM: puntos, distancias acumuladas y posición de cada maniobra; `gen` identifica la ruta */
export function prep(r) {
  const c = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), cum = [0];
  for (let i = 1; i < c.length; i++) cum[i] = cum[i - 1] + hav(c[i - 1], c[i]);
  const steps = r.legs.flatMap(l => l.steps); let j = 0;
  steps.forEach(s => {
    const loc = { lng: s.maneuver.location[0], lat: s.maneuver.location[1] }; let best = 1e12, bi = j;
    for (let i = j; i < c.length; i++) { const d = hav(c[i], loc); if (d < best) { best = d; bi = i; } if (best < 5 && d > 200) break; }
    j = bi; s.at = cum[bi]; s.text = instr(s);
  });
  return { r, c, cum, steps, total: cum[cum.length - 1] || r.distance, seg: 0, off: 0, lastRe: Date.now(), said: {}, gen: ++GEN };
}
/* ajusta la posición a la ruta; actualiza N.seg.
   Con v > 3 m/s solo valen los tramos en el sentido de marcha (±90°), también en la ventana local (si no, en una calle
   de ida y vuelta se engancharía al otro sentido); si no hay ninguno, d = Infinity (fuera de ruta).
   En el reescaneo completo se penalizan los saltos hacia atrás de más de 200 m. */
export function matchPosition(N, me) {
  let best = { d: Infinity, i: N.seg, t: 0 };
  const dir = (me.speed || 0) > 3 && me.heading != null && !isNaN(me.heading) && me.headingFresh !== false; // un rumbo viejo solo sirve para girar el mapa
  const here = N.cum[N.seg] || 0;
  const scan = (a, b, full) => {
    for (let i = a; i < b; i++) {
      if (dir && angDiff(bearing(N.c[i], N.c[i + 1]), me.heading) > 90) continue;
      const q = projSeg(me, N.c[i], N.c[i + 1]), score = q.d + (full && N.cum[i + 1] < here - 200 ? 50 : 0);
      if (score < best.s || best.s === undefined) best = { d: q.d, i, t: q.t, s: score };
    }
  };
  scan(Math.max(0, N.seg - 10), Math.min(N.c.length - 1, N.seg + 400), false);
  if (!(best.d <= 60)) { const loc = best; best = { d: Infinity, i: N.seg, t: 0 }; scan(0, N.c.length - 1, true); if (loc.d < best.d) best = loc; }
  if (best.d !== Infinity) N.seg = best.i;
  const i = best.i, done = N.cum[i] + (N.cum[i + 1] - N.cum[i] || 0) * best.t, left = Math.max(0, N.total - done);
  return { i, t: best.t, d: best.d, done, left };
}
/* siguiente maniobra según lo recorrido */
export function currentStep(N, done) {
  let k = N.steps.findIndex(s => s.at > done + 3); if (k < 0) k = N.steps.length - 1;
  const s = N.steps[k], dist = Math.max(0, s.at - done), nx = N.steps[k + 1];
  return { k, s, dist, nx };
}
/* umbrales [lejos, cerca, ahora] en metros; en coche dependen de la velocidad suavizada N.v (m/s) */
export function cueThresholds(mode, v = 0) {
  if (mode === 'car') return [Math.max(1000, 35 * v), Math.max(300, 12 * v), Math.max(45, 4 * v)];
  return mode === 'bike' ? [250, 80, 20] : [120, 40, 12];
}
/* aviso de voz que toca decir ahora (o null): el nivel más cercano aún no dicho. Marca en N.said[k] el nivel ya dicho (0 lejos, 1 cerca, 2 ahora; 1e9 = todo) */
export function voiceCue(N, k, dist, s, nx) {
  const th = cueThresholds(N.mode, N.v || 0);
  const said = N.said[k] = N.said[k] || [], top = Math.max(-1, ...said);
  for (let j = 2; j > top; j--) {
    if (dist <= th[j]) {
      said.push(j);
      if (dist > th[j] * 0.4 || j === 2) {
        const arrive = s.maneuver.type === 'arrive', chain = nx && nx.at - s.at < 150 && nx.maneuver.type !== 'arrive';
        const then = chain ? ', y después, ' + lower(nx.text) : '';
        if (j === 2) {
          if (arrive) return null; // la llegada la anuncia arrive() en app.js
          // si la siguiente está dentro de la distancia de «Ahora», va en esta misma frase y no se repite
          const join = nx && nx.at - s.at < th[2] && nx.maneuver.type !== 'arrive';
          if (join) (N.said[k + 1] = N.said[k + 1] || []).push(2);
          return { text: 'Ahora, ' + lower(s.text) + (join ? ', y después, ' + lower(nx.text) : ''), urgent: true };
        }
        return { text: `En ${fmtVoice(dist)}, ` + (arrive ? 'llegarás a tu destino' : lower(s.text)) + then, urgent: false };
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
/* proyecta los nodos de Overpass sobre la ruta y los añade a N.signs (ordenadas por distancia); con `gen` de otra ruta no hace nada */
export function projectSigns(N, elements, i0, i1, gen) {
  if (gen !== undefined && gen !== N.gen) return;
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
/* espera (s) antes del siguiente recálculo tras n fallos seguidos: 8, 16, 32, 60, 60… */
export const retryDelay = n => Math.min(60, 8 * 2 ** (Math.max(1, n) - 1));

/* filtra un fijo del GPS. last/cur: { lat, lng, acc, speed, heading, t (ms) }.
   accept=false: se descarta. feed=false: mueve la flecha pero no alimenta la navegación, la velocidad ni el límite.
   headingFresh: el rumbo viene del GPS en este fijo o se ha calculado con este fijo (solo entonces sirve para ajustar a la ruta).
   reset: el reloj saltó hacia atrás más de 5 s (cambio de proveedor…): se acepta y se empieza de cero (last = null). */
const ok = x => x != null && !isNaN(x);
export function acceptFix(last, cur, navigating) {
  let reset = false;
  if (last && !(cur.t > last.t)) {
    if (last.t - cur.t <= 5000) return { accept: false, feed: false, speed: last.speed, heading: last.heading, headingFresh: false };
    last = null; reset = true;
  }
  const feed = !(navigating && cur.acc > 75);
  let speed = ok(cur.speed) && cur.speed >= 0 ? cur.speed : null;
  if (!last) { const h = ok(cur.heading); return { accept: true, feed, speed, heading: h ? cur.heading : null, headingFresh: h, reset }; }
  const d = hav(last, cur), dt = (cur.t - last.t) / 1000;
  if (speed == null) { const v = dt >= 0.5 ? d / dt : null; speed = v != null && v <= 70 ? v : last.speed ?? null; }
  const v = speed || 0;
  let heading, headingFresh = true;
  if (ok(cur.heading) && v > 1.5) heading = cur.heading;
  else if (v > 1.5 && d > Math.max(5, cur.acc || 0)) heading = bearing(last, cur);
  else { heading = last.heading ?? null; headingFresh = false; }
  return { accept: true, feed, speed, heading, headingFresh, reset };
}
