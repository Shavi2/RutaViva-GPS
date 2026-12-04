/* acceso a los servicios públicos (sin DOM): Overpass, OSRM, Photon y Nominatim */

/* error con clase: kind = 'offline' | 'timeout' | 'http' (con status) | 'server' | 'parse' | 'abort' | 'paused' */
const fail = (kind, msg, status) => Object.assign(new Error(msg || kind), { kind, status, name: kind === 'abort' ? 'AbortError' : 'RedError' });

/* fetch con tiempo límite y errores tipados. `signal` (opcional) es la cancelación del llamador */
export async function fetchJSON(url, { timeout = 12000, signal, method, body, headers } = {}) {
  const ac = new AbortController(); let timedOut = false;
  const t = setTimeout(() => { timedOut = true; ac.abort(); }, timeout);
  const stop = () => ac.abort();
  if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
  const why = e => signal && signal.aborted ? fail('abort', 'cancelada') : timedOut ? fail('timeout', 'sin respuesta en ' + timeout + ' ms') : e;
  try {
    let r;
    try { r = await fetch(url, { method, body, headers, signal: ac.signal }); }
    catch (e) { throw why(fail('offline', String(e && e.message || e))); }
    if (!r.ok) throw fail('http', 'HTTP ' + r.status, r.status);
    let text;
    try { text = await r.text(); } catch (e) { throw why(fail('offline', String(e && e.message || e))); }
    let j; try { j = JSON.parse(text); } catch { throw fail('parse', 'respuesta no es JSON'); }
    if (j && typeof j === 'object' && !Array.isArray(j) && j.error) throw fail('server', typeof j.error === 'string' ? j.error : j.error.message || 'error del servidor');
    return j;
  } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', stop); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Overpass: una consulta a la vez, 10 s de límite, pausa global de 60 s ante 429/504 y un reintento en un espejo */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let ovChain = Promise.resolve(), ovPauseUntil = 0;
/* opts.timeout: límite del cliente (10 s por defecto; las consultas con [timeout:N] mayor deben pedir más) */
export function overpass(q, opts = {}) {
  const run = ovChain.then(async () => {
    if (Date.now() < ovPauseUntil) throw fail('paused', 'Overpass en pausa');
    const opt = { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: opts.timeout || 10000 };
    try { return await fetchJSON(OVERPASS[0], opt); }
    catch (e) {
      if (e.kind === 'http' && (e.status === 429 || e.status === 504)) ovPauseUntil = Date.now() + 60000;
      if (e.kind === 'offline' || e.kind === 'abort') throw e; // sin red: el espejo tampoco responderá
      try { return await fetchJSON(OVERPASS[1], opt); } catch { throw e; }
    }
  });
  ovChain = run.catch(() => {});
  return run;
}

/* OSRM. opts: { heading, speed (m/s), timeout, signal }. Con v > 3 m/s y rumbo se pide salir en ese sentido */
export async function getRoutes(from, to, mode, opts = {}) {
  const h = opts.heading, b = h != null && !isNaN(h) && (opts.speed || 0) > 3 ? `&bearings=${Math.round(h)},45;` : '';
  const url = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true&alternatives=true${b}`;
  const r = await fetchJSON(url, { timeout: opts.timeout || 12000, signal: opts.signal });
  if (r.code !== 'Ok' || !r.routes || !r.routes.length) throw fail('server', 'sin ruta');
  return r.routes;
}

/* Nominatim: una petición en vuelo como mucho, >= 1100 ms entre inicios y caché por URL (opts.cache = false para no usarla) */
const nomCache = new Map(); let nomChain = Promise.resolve(), nomLast = -Infinity;
export function nominatim(url, opts = {}) {
  const useCache = opts.cache !== false;
  if (useCache && nomCache.has(url)) return Promise.resolve(nomCache.get(url));
  const run = nomChain.then(async () => {
    if (useCache && nomCache.has(url)) return nomCache.get(url);
    if (opts.signal && opts.signal.aborted) throw fail('abort', 'cancelada');
    if (nomLast > Date.now()) nomLast = -Infinity; // el reloj ha ido hacia atrás
    const wait = nomLast + 1100 - Date.now(); if (wait > 0) await sleep(wait);
    nomLast = Date.now();
    const j = await fetchJSON(url, { timeout: 10000, signal: opts.signal });
    if (useCache) nomCache.set(url, j);
    if (nomCache.size > 100) nomCache.delete(nomCache.keys().next().value);
    return j;
  });
  nomChain = run.catch(() => {});
  return run;
}
/* búsqueda completa (Enter o fila «Buscar»): devuelve [{ lat, lng, name, addr }] */
/* opts.bounded: solo dentro del viewbox (la app reintenta sin límite si no hay resultados) */
export async function searchPlaces(v, center, signal, opts = {}) {
  const c = center;
  let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&addressdetails=0&accept-language=es&q=${encodeURIComponent(v)}`;
  url += `&viewbox=${c.lng - 1.5},${c.lat + 1},${c.lng + 1.5},${c.lat - 1}` + (opts.bounded ? '&bounded=1' : '');
  const r = await nominatim(url, { signal });
  if (!Array.isArray(r)) throw fail('server', 'respuesta inesperada');
  return r.map(x => {
    const parts = String(x.display_name || '').split(', ');
    return { lat: +x.lat, lng: +x.lon, name: x.name || parts[0], addr: parts.slice(1, 4).join(', ') };
  });
}
export async function reverse(p) {
  try {
    const r = await nominatim(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es&lat=${p.lat}&lon=${p.lng}`, { cache: false });
    const parts = (r.display_name || '').split(', ');
    return { name: r.name || parts.slice(0, 2).join(', ') || 'Punto del mapa', addr: parts.slice(1, 4).join(', ') };
  } catch { return { name: 'Punto del mapa', addr: p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) }; }
}

/* sugerencias mientras se escribe (Photon, sin `lang`: responde 400 con lang=es). La caché de consultas está en app.js */
export async function suggestPlaces(v, center, signal) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(v)}&limit=8&lat=${(+center.lat).toFixed(4)}&lon=${(+center.lng).toFixed(4)}`;
  const r = await fetchJSON(url, { timeout: 8000, signal });
  if (!r || !Array.isArray(r.features)) throw fail('server', 'respuesta inesperada');
  const seen = new Set(), out = [];
  for (const f of r.features) {
    const p = f.properties || {}, key = p.osm_type + ':' + p.osm_id, co = f.geometry && f.geometry.coordinates;
    if (!co || seen.has(key)) continue; seen.add(key);
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const name = p.name || street; if (!name) continue;
    out.push({ lat: co[1], lng: co[0], name, addr: [street, p.city || p.locality || p.district, p.state].filter(Boolean).join(', ') });
  }
  return out;
}
