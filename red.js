/* acceso a los servicios públicos (sin DOM): Overpass, OSRM y Nominatim */
export function overpass(q) {
  return fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then(r => r.json());
}
/* opts.tolls: evitar peajes (coche); opts.onTollFail: aviso si el servidor no puede evitarlos */
export async function getRoutes(from, to, mode, opts = {}) {
  const base = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  const ex = mode === 'car' && opts.tolls ? '&exclude=toll' : '';
  let r = await fetch(base + ex).then(r => r.json());
  if (r.code !== 'Ok' && ex) { if (opts.onTollFail) opts.onTollFail(); r = await fetch(base).then(r => r.json()); }
  if (r.code !== 'Ok' || !r.routes.length) throw new Error('sin ruta');
  return r.routes;
}
/* búsqueda de lugares cerca de `center`; devuelve [{ lat, lng, name, addr }] */
export async function searchPlaces(v, center, signal) {
  const c = center;
  let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&addressdetails=0&accept-language=es&q=${encodeURIComponent(v)}`;
  url += `&viewbox=${c.lng - 1.5},${c.lat + 1},${c.lng + 1.5},${c.lat - 1}`;
  const r = await fetch(url, { signal }).then(r => r.json());
  return r.map(x => {
    const parts = x.display_name.split(', ');
    return { lat: +x.lat, lng: +x.lon, name: x.name || parts[0], addr: parts.slice(x.name ? 1 : 1, 4).join(', ') };
  });
}
export async function reverse(p) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es&lat=${p.lat}&lon=${p.lng}`).then(r => r.json());
    const parts = (r.display_name || '').split(', ');
    return { name: r.name || parts.slice(0, 2).join(', ') || 'Punto del mapa', addr: parts.slice(1, 4).join(', ') };
  } catch { return { name: 'Punto del mapa', addr: p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) }; }
}
