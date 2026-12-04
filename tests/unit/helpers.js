// Utilidades compartidas por los tests unitarios (no es un test: node --test tests/unit/ solo recoge *.test.js)
import { readFileSync } from 'node:fs';
import { hav, bearing } from '../../geo.js';

export const fixture = n => JSON.parse(readFileSync(new URL('../fixtures/' + n, import.meta.url), 'utf8'));
export const carRoute = () => fixture('osrm-car.json').routes[0];
export const carCoords = () => carRoute().geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));

/** puntos cada `step` metros a lo largo de la polilinea, con el rumbo del tramo */
export function resample(coords, step) {
  const out = [{ ...coords[0], heading: bearing(coords[0], coords[1]) }]; let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i], d = hav(a, b); let t = step - acc;
    while (t <= d) { const f = t / d; out.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, heading: bearing(a, b) }); t += step; }
    acc = d - (t - step);
  }
  return out;
}

/** punto a `meters` de `p` hacia el rumbo `deg` (plano local, suficiente para decenas de metros) */
export function offset(p, deg, meters) {
  const r = deg * Math.PI / 180, dLat = Math.cos(r) * meters / 111320, dLng = Math.sin(r) * meters / (111320 * Math.cos(p.lat * Math.PI / 180));
  return { lat: p.lat + dLat, lng: p.lng + dLng };
}

/** ruta OSRM sintetica: `km` kilometros hacia el este y vuelta por la misma calle (puntos cada `stepM` m) */
export function outAndBack(km = 10, stepM = 20, origin = { lat: 40.4, lng: -3.7 }) {
  const n = Math.round(km * 1000 / stepM), out = [];
  for (let i = 0; i <= n; i++) out.push(offset(origin, 90, i * stepM));
  const back = out.slice(0, -1).reverse(), all = [...out, ...back];
  const loc = p => [p.lng, p.lat], mk = (type, modifier, p) => ({ distance: 0, duration: 0, name: 'Calle Larga', mode: 'driving', maneuver: { type, modifier, location: loc(p) } });
  const total = 2 * n * stepM;
  return { route: { distance: total, duration: total / 14, geometry: { type: 'LineString', coordinates: all.map(loc) }, legs: [{ steps: [mk('depart', 'right', all[0]), mk('turn', 'uturn', out[n]), mk('arrive', 'left', all.at(-1))], distance: total, duration: total / 14 }] }, out, back, n, stepM };
}
