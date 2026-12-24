/* RutaViva GPS — controlador: estado, mapa y orquestación (lo carga app.js cuando mapa.js ha creado el mapa) */
import { hav, bearing, angDiff, projSeg } from './geo.js';
import { fmtDist, fmtVoice, fmtDur, fmtDurV, clock, lower, osmLink, SIGN_NAME, REP_NAME } from './texto.js';
import { prep, matchPosition, currentStep, voiceCue, signWindow, projectSigns, parseLimit, simPoint, acceptFix, retryDelay } from './navcore.js';
import { overpass, getRoutes, searchPlaces, suggestPlaces, reverse } from './red.js';
import { isNative, plugin, speak, esVoices, keepAwake, resumeAwake, shareText } from './voz.js';
import { createRecorder, createReports } from './extras.js';
import { LS, settings, saveSettings, places } from './estado.js';
import { map, dark, styleKey, styleFor, mirarSol, auto } from './mapa.js';
import { crearEscena } from './escena.js';
import { Garaje, miniaturas } from './vehiculo.js';
import { TIPOS, NOMBRE, COLORES, limpiarVehiculo } from './vehiculo-op.js';
import * as ui from './ui.js';
const { toast, isLand } = ui;

/* ---------- mapa ---------- */
const PITCH = 58; // inclinación al navegar en 3D
let curStyle = styleKey();
/* colores de la interfaz y, en la app de Android, de las barras del teléfono (movil/RvTelefono.java) */
function ponTema(k) { const color = ui.setTheme(k === 'satelite' ? null : k === 'oscuro'), t = plugin('RvTelefono'); if (t) t.barras({ color, claro: k === 'normal' }).catch(() => {}); }
function applyStyle() { const k = styleKey(); if (k === curStyle) return; ponTema(k); curStyle = k; map.m.setStyle(styleFor(k), { diff: false }); }
ponTema(curStyle);
dark.addEventListener('change', applyStyle);
const noche = () => curStyle === 'oscuro';
const escena = map.escena = crearEscena(map, { settings, auto });
map.on('estilo', () => escena.estilo(curStyle));
map.on('recargar', () => { curStyle = null; applyStyle(); });
const onStyle = () => { escena.poner3D(); addSignLayer(); drawArrow(); ui.vehicle3D(escena.conVehiculo); };
map.on('styleload', onStyle);
/* de noche oscurece solo (estilo «Automático»): se mira al tener posición y cada minuto */
const vigilarSol = () => { if (me) mirarSol(me); if (settings.style === 'auto') applyStyle(); };
setInterval(vigilarSol, 60000);
function set3D(on) {
  settings.d3 = on; saveSettings(); escena.poner3D();
  if (on && map.getZoom() < 15.5 && !nav) map.m.easeTo({ zoom: 16, pitch: 50, duration: 800 }); else map.m.easeTo({ pitch: on ? (nav ? PITCH : 50) : 0, duration: 600 });
  ui.set3DBtn(on);
}
/* última vista: como mucho una escritura cada 5 s y ninguna navegando */
let viewT = null, viewAt = 0;
const saveView = () => { viewT = null; viewAt = Date.now(); const c = map.getCenter(); LS.set('view', [c.lat, c.lng]); LS.set('zoom', map.getZoom()); };
map.on('moveend', () => { if (nav || viewT) return; const w = 5000 - (Date.now() - viewAt); if (w <= 0) saveView(); else viewT = setTimeout(() => { if (!nav) saveView(); else viewT = null; }, w); });

const routeLayer = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map), favLayer = L.layerGroup().addTo(map);
const recorder = createRecorder(map), rec = recorder.rec, reports = createReports(map);

/* ---------- qué hay abierto (para el botón Atrás) ---------- */
let resOpen = false, sheetOpen = false;
const closeResults = () => { resOpen = false; ui.closeResults(); };
const closeSheet = () => { sheetOpen = false; cierraTaller(); ui.closeSheet(); };
let taller = null; // vista giratoria del garaje, mientras está abierto
function cierraTaller() { if (taller) { taller.soltar(); taller = null; } }
const sheet = () => { sheetOpen = true; cierraTaller(); return ui; }; // sheet().renderX(...) abre la hoja

/* ---------- posición ---------- */
let me = null, last = null, meMk = null, accC = null, follow = true, watchId = null, firstFix = true, justFixed = false, geoDenied = false;
let shown = null, hx = null, hy = null, hdg = null; // shown: posición ajustada a la ruta; hdg: rumbo suavizado (media circular) para girar el mapa
function smoothHeading(p) {
  if (p.heading == null || isNaN(p.heading) || (p.speed || 0) < 1) return;
  const r = p.heading * Math.PI / 180;
  if (hx == null) { hx = Math.cos(r); hy = Math.sin(r); } else { hx = 0.7 * hx + 0.3 * Math.cos(r); hy = 0.7 * hy + 0.3 * Math.sin(r); }
  hdg = (Math.atan2(hy, hx) * 180 / Math.PI + 360) % 360;
}
/* zoom en navegación: coche de 17,3 (parado) a 15,1 (120 km/h), y se acerca un poco al llegar a cada giro; bici y a pie 18,2 */
const navZoom = () => nav.mode !== 'car' ? 18.2 : 17.3 - 2.2 * Math.min(1, Math.max(0, (me && me.speed || 0) * 3.6) / 120) + (nav.aGiro < 220 ? .55 * (1 - nav.aGiro / 220) : 0);
function onPos(p) {
  const c = p.coords;
  const cur = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 0, t: p.timestamp || Date.now(), speed: c.speed, heading: c.heading };
  const f = acceptFix(last, cur, !!nav);
  if (!f.accept) return;
  if (f.reset) last = null;
  cur.speed = f.speed; cur.heading = f.heading; cur.headingFresh = f.headingFresh;
  me = cur; geoDenied = false;
  if (f.feed) last = cur; // un fijo impreciso en navegación mueve la flecha pero no cuenta para velocidad, rumbo ni guía
  if (!meMk) {
    meMk = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('me'), iconSize: [34, 34] }), zIndexOffset: 1000, interactive: false }).addTo(map);
    accC = L.circle([me.lat, me.lng], { radius: me.acc, color: '#1f6bff', weight: 1, fillOpacity: .08, interactive: false }).addTo(map);
  } else { meMk.setLatLng([me.lat, me.lng]); accC.setLatLng([me.lat, me.lng]).setRadius(me.acc); }
  drawArrow(); const primera = firstFix;
  if (firstFix) { firstFix = false; justFixed = true; map.m.jumpTo({ center: [me.lng, me.lat], zoom: 16.2, pitch: settings.d3 ? 50 : 0 }); vigilarSol(); }
  if (f.feed) smoothHeading(me);
  shown = null;
  const wasNav = nav;
  if (f.feed && nav) navUpdate(); // puede ajustar la flecha a la ruta (shown) o terminar la navegación
  { const p = (nav && shown) || me; escena.mover({ lat: p.lat, lng: p.lng, rumbo: me.heading, vel: me.speed || 0 }, primera ? 0 : 950); }
  if (follow && !justFixed && !(wasNav && !nav)) followView(nav ? navZoom() : map.getZoom());
  justFixed = false;
  if (!f.feed) return;
  updateSpeed();
  if (rec.on) recorder.add(me);
  reports.check(me, toast);
}
/* gira la flecha de tu posición (elemento del marcador del mapa) */
function drawArrow() {
  const sv = meMk && meMk.getElement() && meMk.getElement().querySelector('svg');
  if (sv && me && me.heading != null) sv.style.transform = `rotate(${me.heading - map.m.getBearing()}deg)`;
}
map.on('rotate', drawArrow);
/* sigue tu posición: en ruta el mapa gira hacia donde vas y deja la flecha más abajo (o a la derecha del panel en horizontal) */
function followView(z) {
  if (!me) return;
  const H = map.m.getContainer().clientHeight;
  const at = (nav && shown) || me;
  const o = { center: [at.lng, at.lat], zoom: z, duration: 950, easing: t => t,
    padding: nav ? (isLand() ? { left: 310, top: H * 0.3, right: 0, bottom: 0 } : { top: H * 0.42, bottom: 0, left: 0, right: 0 }) : { top: 0, bottom: 0, left: 0, right: 0 } };
  if (nav) { o.pitch = settings.d3 ? PITCH : 0; if (hdg != null && (me.speed || 0) > 0.8) o.bearing = hdg; }
  map.m.easeTo(o);
}
let permWatched = false;
function onPosErr(e) {
  if (e.code === 1) {
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    watchId = null; geoDenied = true;
    toast('Activa el permiso de ubicación para usar el GPS', 5000);
    if (!permWatched && navigator.permissions && navigator.permissions.query) {
      permWatched = true;
      navigator.permissions.query({ name: 'geolocation' }).then(st => { st.onchange = () => { if (st.state === 'granted') setTimeout(startWatch, 1000); }; }).catch(() => {}); // al conceder el permiso se reintenta, tras un momento (justo al cambiar, Chromium aún no entrega posición)
    }
  } else toast('Buscando señal GPS…');
}
function startWatch() {
  if (!navigator.geolocation) { toast('Este dispositivo no tiene GPS disponible'); return; }
  if (watchId != null) return;
  geoDenied = false;
  watchId = navigator.geolocation.watchPosition(p => { if (!sim) onPos(p); }, onPosErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
map.on('dragstart', () => { if (me) { follow = false; ui.showRecenter(true); } });
function recenter() { follow = true; ui.showRecenter(false); if (me) followView(nav ? navZoom() : Math.max(map.getZoom(), 16)); else startWatch(); }

/* ---------- velocidad y límite ---------- */
let limit = null, limAt = null, limBusy = false, overSaid = 0;
/* límite de la vía: solo navegando en coche, como mucho una consulta cada 30 s y 300 m; vía con maxspeed más cercana al tramo de ruta */
async function fetchLimit() {
  const N = nav; if (limBusy || !me || !N || N.mode !== 'car') return;
  if (limAt && (Date.now() - limAt.t < 30000 || hav(limAt, me) < 300)) return;
  limBusy = true; limAt = { lat: me.lat, lng: me.lng, t: Date.now() };
  try {
    const q = `[out:json][timeout:8];way(around:18,${me.lat},${me.lng})["highway"]["maxspeed"];out geom;`;
    const r = await overpass(q);
    const a = N.c[N.seg], b = N.c[N.seg + 1] || a;
    let w = null, wd = Infinity;
    for (const e of r.elements || []) {
      const g = e.geometry || [], d = g.length ? Math.min(...g.map(x => projSeg({ lat: x.lat, lng: x.lon }, a, b).d)) : Infinity;
      if (!w || d < wd) { w = e; wd = d; }
    }
    const nl = w ? parseLimit(w.tags && w.tags.maxspeed) : null;
    if (nl && nl !== limit && nav && nav.mode === 'car' && settings.limitVoice) speak('Límite de velocidad, ' + nl, false, 'repeat');
    limit = nl;
  } catch { /* sin conexión: se mantiene el último */ }
  limBusy = false; updateSpeed(true);
}
function updateSpeed(noFetch) {
  if (!me) return;
  const kmh = Math.max(0, Math.round((me.speed || 0) * 3.6));
  const show = kmh >= 5 || nav;
  const over = limit && kmh > limit + 3;
  ui.renderSpeed({ show: !!show, kmh, limit, over: !!over });
  if (over && Date.now() - overSaid > 60000) { overSaid = Date.now(); speak('Atención, vas a ' + kmh + '. El límite es ' + limit, false, true); }
  if (!noFetch && kmh >= 15 && nav && nav.mode === 'car') fetchLimit();
}

/* ---------- búsqueda: Photon al escribir, Nominatim con Enter o «Buscar» ---------- */
let sTimer, sCtl;
const sugCache = new Map();
function distTo(p) { return me ? fmtDist(hav(me, p)) : ''; }
/* filas del buscador: { ico, name, sub, p } → la interfaz recibe solo datos de presentación. `q`: texto para la fila «Buscar» */
let lastRes = null; // últimos resultados (no los guardados), para volver a mostrarlos al tocar el buscador
function showRows(rows, q, emptyText) {
  resOpen = true;
  ui.renderRows(rows.map(r => ({ ico: r.ico, name: r.name, sub: r.sub, distText: r.p ? distTo(r.p) : '', hasPlace: !!r.p, section: r.section })), {
    onGo: i => { const r = rows[i]; closeResults(); addRecent(r.p); goNow(r.p); },
    onPick: i => { const r = rows[i]; if (!r.p) return; closeResults(); showPlace(r.p); }, // las filas sin lugar no hacen nada
    searchRow: q ? { text: q, onSearch: () => search(q) } : undefined,
    emptyText // texto de la lista vacía (por defecto «Sin resultados»)
  });
}
function savedRows() {
  const pl = places(), home = pl.find(p => p.kind === 'home'), work = pl.find(p => p.kind === 'work');
  const rows = [];
  rows.push({ section: 'Mis sitios', ico: 'home', name: 'Casa', sub: home ? home.addr || 'Guardada' : 'Toca un lugar y guárdalo como Casa', p: home });
  rows.push({ ico: 'work', name: 'Trabajo', sub: work ? work.addr || 'Guardado' : 'Toca un lugar y guárdalo como Trabajo', p: work });
  pl.filter(p => p.kind === 'parking').forEach(p => rows.push({ ico: 'car', name: 'Mi coche', sub: 'Aparcado ' + new Date(p.t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), p }));
  pl.filter(p => p.kind === 'fav').forEach(p => rows.push({ ico: 'star', name: p.name, sub: p.addr || '', p }));
  LS.get('recent', []).filter(p => p && isFinite(p.lat) && isFinite(p.lng)).forEach((p, i) => rows.push({ section: i ? undefined : 'Recientes', ico: 'clock', name: p.name, sub: p.addr || '', p }));
  return rows;
}
function searchError(e) {
  if (!e || e.name === 'AbortError' || e.kind === 'abort') return;
  toast(e.kind === 'offline' || navigator.onLine === false ? 'Sin conexión para buscar' : 'El buscador no responde ahora. Inténtalo en un momento');
}
const byDistance = rows => { if (me) rows.sort((a, b) => hav(me, a.p) - hav(me, b.p)); return rows; };
/* sugerencias (Photon): la petición anterior se cancela y hay caché de 50 consultas */
async function suggest(v) {
  if (sCtl) sCtl.abort(); const ctl = sCtl = new AbortController();
  const c = me || map.getCenter(), key = v + '|' + c.lat.toFixed(3) + ',' + c.lng.toFixed(3);
  try {
    let found = sugCache.get(key);
    if (!found) { found = await suggestPlaces(v, c, ctl.signal); sugCache.set(key, found); if (sugCache.size > 50) sugCache.delete(sugCache.keys().next().value); }
    if (ctl !== sCtl) return;
    const rows = byDistance(found.map(p => ({ ico: 'pin', name: p.name, sub: p.addr, p })));
    lastRes = { v, rows, q: v }; showRows(rows, v);
  } catch (e) { if (ctl === sCtl) searchError(e); }
}
/* búsqueda completa (Nominatim, por su cola de 1 petición/s) */
async function search(v) {
  if (!v) return;
  clearTimeout(sTimer);
  if (sCtl) sCtl.abort(); const ctl = sCtl = new AbortController();
  const c = me || map.getCenter();
  try {
    let found = await searchPlaces(v, c, ctl.signal, { bounded: !!me }); // con posición: primero solo en la zona
    if (!found.length && me && ctl === sCtl) found = await searchPlaces(v, c, ctl.signal);
    if (ctl !== sCtl) return;
    const rows = byDistance(found.map(p => ({ ico: 'pin', name: p.name, sub: p.addr, p })));
    lastRes = { v, rows }; showRows(rows);
  } catch (e) { if (ctl === sCtl) searchError(e); }
}
/* accesos rápidos y búsqueda por categoría cerca de ti (los iconos están en ui.js, en el mismo orden) */
const CATS = [
  ['Gasolineras', '["amenity"="fuel"]'],
  ['Parking', '["amenity"="parking"]'],
  ['Cargadores', '["amenity"="charging_station"]'],
  ['Restaurantes', '["amenity"="restaurant"]'],
  ['Cafeterías', '["amenity"="cafe"]'],
  ['Farmacias', '["amenity"="pharmacy"]']
];
function renderChips() {
  const pl = places(), quick = [['Casa', 'home', pl.find(p => p.kind === 'home')], ['Trabajo', 'work', pl.find(p => p.kind === 'work')], ['Mi coche', 'car', pl.find(p => p.kind === 'parking')]].filter(x => x[2]);
  ui.renderChips(quick.map(q => ({ label: q[0], ico: q[1] })), CATS.map((c, i) => ({ label: c[0], i })), {
    onQuick: i => { const q = quick[i]; goNow(q[2], q[0] === 'Mi coche' ? 'foot' : undefined); },
    onCat: i => nearby(CATS[i])
  });
}
async function nearby([name, sel]) {
  const c = me || map.getCenter();
  ui.setSearchText(name, true);
  resOpen = true; ui.showResultsMessage('Buscando ' + name.toLowerCase() + ' cerca…');
  try {
    const q = `[out:json][timeout:12];nwr${sel}(around:5000,${c.lat},${c.lng});out center 25;`;
    const r = await overpass(q);
    const rows = r.elements.map(e => {
      const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
      const addr = [t['addr:street'] && (t['addr:street'] + (t['addr:housenumber'] ? ' ' + t['addr:housenumber'] : '')), t['addr:city'], t.brand && t.brand !== t.name ? t.brand : ''].filter(Boolean).join(', ');
      return { ico: 'cat:' + CATS.findIndex(x => x[0] === name), name: t.name || t.brand || name.replace(/s$/, ''), sub: addr || t.opening_hours || '', p: { lat, lng, name: t.name || t.brand || name, addr } };
    }).filter(x => x.p.lat != null);
    rows.sort((a, b) => hav(c, a.p) - hav(c, b.p));
    showRows(rows.slice(0, 15));
  } catch { resOpen = true; ui.showResultsMessage('Sin conexión'); }
}

/* ---------- lugar ---------- */
let place = null;
function clearPreview() { if (!nav) { pinLayer.clearLayers(); routeLayer.clearLayers(); place = null; } }
function addRecent(p) {
  const r = LS.get('recent', []).filter(x => x && isFinite(x.lat) && hav(x, p) > 30); r.unshift({ lat: p.lat, lng: p.lng, name: p.name, addr: p.addr });
  LS.set('recent', r.slice(0, 8));
}
function showPlace(p) {
  place = p; pinLayer.clearLayers(); routeLayer.clearLayers();
  L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('pin'), iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(pinLayer);
  map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); follow = false;
  addRecent(p);
  const save = kind => { let pl = places(); if (kind === 'fav' && pl.some(x => x.kind === 'fav' && hav(x, p) < 30)) { toast('Ya está en favoritos'); return; } if (kind !== 'fav') pl = pl.filter(x => x.kind !== kind); pl.push({ ...p, kind, id: Date.now() }); LS.set('places', pl); drawFavs(); toast(kind === 'home' ? 'Guardado como Casa' : kind === 'work' ? 'Guardado como Trabajo' : 'Guardado en favoritos'); };
  const near = k => places().some(x => x.kind === k && hav(x, p) < 15);
  sheet().renderPlace(p, { distText: me ? distTo(p) : null, saved: { fav: near('fav'), home: near('home'), work: near('work') } }, {
    onRoutes: () => planRoute(p),
    onNow: () => goNow(p),
    onFav: () => save('fav'), onHome: () => save('home'), onWork: () => save('work'),
    onShare: () => shareText(p.name, p.name + (p.addr ? ' — ' + p.addr : ''), osmLink(p), toast)
  });
}
let lastCtx = 0;
map.on('contextmenu', async e => {
  if (nav) return;
  if (Date.now() - lastCtx < 1000) return; // pulsación larga doble (mapshim + evento nativo)
  lastCtx = Date.now();
  const p = { lat: e.latlng.lat, lng: e.latlng.lng, name: 'Punto del mapa', addr: '' };
  showPlace(p);
  const r = await reverse(p); if (place === p) { Object.assign(p, r); showPlace(p); }
});
map.on('click', e => { if (!nav && !resOpen && escena.tocado(e.latlng)) { garaje(); return; } closeResults(); });
function drawFavs() {
  favLayer.clearLayers(); renderChips();
  places().forEach(p => {
    const lab = p.kind === 'parking' ? 'P' : p.kind === 'home' ? 'C' : p.kind === 'work' ? 'T' : '★';
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('fav', lab), iconSize: [32, 32] }) })
      .on('click', () => showPlace(p)).addTo(favLayer);
  });
}

/* ---------- rutas ---------- */
let plan = null, navSeq = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ensureMe() {
  if (me) return true;
  if (geoDenied) {
    startWatch(); const t0 = Date.now();
    while (!me && Date.now() - t0 < 1500) await sleep(100);
    if (!me && geoDenied) { toast('Sin permiso de ubicación: actívalo en los ajustes del teléfono', 5000); return false; }
  } else { startWatch(); toast('Esperando tu ubicación GPS…'); }
  const t0 = Date.now(); while (!me && !geoDenied && Date.now() - t0 < 15000) await sleep(400);
  if (!me) toast(geoDenied ? 'Sin permiso de ubicación: actívalo en los ajustes del teléfono' : 'No hay señal GPS', 5000);
  return !!me;
}
/* Ir ahora: desde tu ubicación actual, con la ruta recomendada, sin pasos intermedios */
async function goNow(dest, mode) {
  const seq = ++navSeq;
  if (nav) stopNav();
  if (!await ensureMe() || seq !== navSeq) return;
  mode = mode || LS.get('mode', 'car');
  sheet().renderCalculating(dest.name);
  let rs;
  try { rs = await getRoutes(me, dest, mode); }
  catch { if (seq === navSeq) sheet().renderNoRoute({ onBack: () => showPlace(dest) }); return; }
  if (seq === navSeq) startNav(rs[0], dest, mode, false);
}
const planModes = { onMode: m => planRoute(plan.dest, m) };
async function planRoute(dest, mode) {
  const seq = ++navSeq;
  if (!await ensureMe() || seq !== navSeq) return;
  mode = mode || LS.get('mode', 'car'); LS.set('mode', mode);
  const P = plan = { dest, mode, routes: [], sel: 0 };
  sheet().renderPlanLoading(mode, dest.name, planModes);
  let rs;
  try { rs = await getRoutes(me, dest, mode); }
  catch { if (plan === P && seq === navSeq) sheet().renderNoRoute({ onBack: () => showPlace(dest) }); return; }
  if (plan !== P || seq !== navSeq) return; // otra petición más nueva (cambio de modo, Ir ahora…)
  P.routes = rs; renderPlan();
}
/* la ruta: resplandor de noche, borde, línea con flechas y una copia tenue que se ve a través de los edificios */
function lineaRuta(ll, w, hecho) {
  const h = hecho ? { hecho: () => noche() ? '#3b4c6b' : '#a9b6c8' } : {};
  L.polyline(ll, { color: () => noche() ? '#0a2a66' : '#0f3fae', weight: w * 1.5, ruta: true, resplandor: () => noche() && '#2f8dff', ...(hecho ? { hecho: () => noche() ? '#1c2942' : '#8593a8' } : {}) }).addTo(routeLayer);
  return L.polyline(ll, { color: () => noche() ? '#4aa3ff' : '#2468ff', weight: w, ruta: true, fantasma: .34, flechas: true, ...h }).addTo(routeLayer);
}
function drawPlan() {
  routeLayer.clearLayers();
  plan.routes.forEach((r, i) => {
    if (i === plan.sel) return;
    L.polyline(r.geometry.coordinates.map(([a, b]) => [b, a]), { color: () => noche() ? '#6f83a6' : '#8a97a8', weight: 7, opacity: .85, ruta: true, fantasma: .3 }).on('click', () => { plan.sel = i; renderPlan(); }).addTo(routeLayer);
  });
  const r = plan.routes[plan.sel], ll = r.geometry.coordinates.map(([a, b]) => [b, a]);
  return lineaRuta(ll, 7);
}
function renderPlan() {
  const main = drawPlan();
  map.fitBounds(main.getBounds(), isLand() ? { paddingTopLeft: [450, 40], paddingBottomRight: [40, 40], pitch: settings.d3 ? 30 : 0 } : { paddingTopLeft: [30, 110], paddingBottomRight: [30, ui.sheetHeight() + 30 || 340], pitch: settings.d3 ? 30 : 0 });
  const fast = Math.min(...plan.routes.map(r => r.duration));
  sheet().renderPlan({
    mode: plan.mode, sel: plan.sel, showTolls: false, tolls: false, destName: plan.dest.name,
    routes: plan.routes.map((r, i) => ({ durText: fmtDur(r.duration), distText: fmtDist(r.distance), etaText: clock(new Date(Date.now() + r.duration * 1000)),
      deltaText: r.duration > fast + 30 ? fmtDur(r.duration - fast) : null, fastest: r.duration === fast, label: i === 0 ? 'Ruta recomendada' : 'Alternativa ' + i }))
  }, {
    ...planModes,
    onSelect: i => { plan.sel = i; renderPlan(); },
    onStart: () => startNav(plan.routes[plan.sel], plan.dest, plan.mode, false),
    onSim: () => startNav(plan.routes[plan.sel], plan.dest, plan.mode, true),
    onClose: () => { closeSheet(); clearPreview(); }
  });
}

/* ---------- navegación ---------- */
let nav = null, sim = null;
function drawNav() {
  routeLayer.clearLayers(); pinLayer.clearLayers();
  const ll = nav.c.map(p => [p.lat, p.lng]);
  lineaRuta(ll, 8, true);
  L.marker([nav.dest.lat, nav.dest.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('pin'), iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(pinLayer);
}
function startNav(route, dest, mode, simulate) {
  nav = Object.assign(prep(route), { dest, mode, start: Date.now(), reFail: 0, reSeq: 0 });
  reports.resetAlerts(); shown = null;
  ui.renderSpeed({ show: true, kmh: me ? Math.max(0, Math.round((me.speed || 0) * 3.6)) : 0, limit, over: false });
  closeSheet(); drawNav(); escena.vehiculo(settings.vehiculo, mode); escena.navegar(true);
  ui.showNav(true);
  follow = true; ui.showRecenter(false); ui.liftUi(true); ui.setVoiceBtn(settings.voice);
  keepAwake(true);
  const dur = fmtDurV(route.duration);
  speak(`Ruta de ${fmtVoice(nav.total)}, ${/^\d/.test(dur) ? 'unos ' : ''}${dur}. ` + nav.steps[0].text + '.', true);
  if (nav.steps[1]) speak('Después, ' + lower(nav.steps[1].text));
  fetchSigns(0);
  nav.said[0] = [1e9]; // la salida ya se dijo en el resumen; el primer giro conserva sus avisos
  if (simulate) startSim(); else startWatch();
  if (me) navUpdate();
}
function stopNav(msg) {
  const simulated = !!sim;
  if (sim) { clearInterval(sim.t); sim = null; last = null; } // el primer fijo real tras simular no calcula velocidad con el último simulado
  nav = null; keepAwake(false); limit = null; limAt = null; escena.intermitente(null); escena.camino(null); escena.giro(null); escena.vehiculo(settings.vehiculo, null); escena.navegar(false);
  ui.showNav(false); setSigns([]);
  /* fuera de navegación el velocímetro solo se ve en marcha (>= 5 km/h); tras simular, la velocidad simulada no cuenta */
  const kmh = me && !simulated ? Math.max(0, Math.round((me.speed || 0) * 3.6)) : 0;
  ui.renderSpeed({ show: kmh >= 5, kmh, limit: null, over: false });
  routeLayer.clearLayers(); pinLayer.clearLayers(); ui.liftUi(false);
  map.m.easeTo({ bearing: 0, pitch: settings.d3 ? 50 : 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 });
  if (msg) toast(msg);
}
function arrive() { speak('Has llegado a tu destino. ' + (nav.dest.name && nav.dest.name !== 'Punto del mapa' ? nav.dest.name : ''), true); const d = nav.dest; stopNav('Has llegado a ' + d.name); }
/* recálculo: uno en vuelo como mucho; tras fallos, espera creciente (retryDelay); una respuesta vieja se descarta */
async function reroute() {
  const N = nav; if (!N || N.rerouting) return;
  const seq = ++N.reSeq; N.rerouting = true; N.lastRe = Date.now(); N.off = 0;
  if (!N.reFail) speak('Recalculando ruta', true);
  ui.setNavText('Recalculando…');
  try {
    const rs = await getRoutes(me, N.dest, N.mode, { heading: me.headingFresh ? me.heading : null, speed: me.speed });
    if (nav !== N || seq !== N.reSeq) return;
    Object.assign(N, prep(rs[0]), { signs: [], signsTo: null, signBusy: false, reFail: 0 });
    setSigns([]); drawNav(); fetchSigns(0);
  } catch {
    if (nav !== N || seq !== N.reSeq) return;
    if (++N.reFail === 1) toast('No se pudo recalcular. Sigue hacia el destino.');
  } finally { if (seq === N.reSeq) N.rerouting = false; }
}
/* trozo de la ruta entre dos distancias (m) desde la salida */
function tramo(N, a, b) {
  const o = [];
  for (let i = 1; i < N.c.length; i++) {
    const u = N.cum[i - 1], v = N.cum[i], p = N.c[i - 1], q = N.c[i]; if (v <= a) continue; if (u >= b) break;
    const f = x => { const k = v > u ? Math.min(1, Math.max(0, (x - u) / (v - u))) : 0; return { lat: p.lat + (q.lat - p.lat) * k, lng: p.lng + (q.lng - p.lng) * k }; };
    if (!o.length) o.push(f(a)); o.push(f(b));
  }
  return o;
}
/* puntos de la ruta desde `de` hasta `m` metros más allá */
function porDelante(N, de, i, m) {
  const o = [de]; let a = de, queda = m;
  for (; i < N.c.length && queda > 0; i++) { const b = N.c[i], l = hav(a, b); if (l < .5) continue; const k = Math.min(1, queda / l); a = { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k }; o.push(a); queda -= l; }
  return o;
}
function navUpdate() {
  const N = nav; if (!N || !me) return;
  const sp = me.speed || 0; N.v = N.v == null || N.v < 2 ? sp : 0.3 * sp + 0.7 * N.v; // velocidad suavizada para los avisos de voz
  const { d, done, left, i, t } = matchPosition(N, me);
  const tol = Math.max(40, me.acc * 1.2);
  if (d <= tol && meMk) { // en ruta, la flecha se dibuja sobre la ruta
    const a = N.c[i], b = N.c[i + 1] || a; shown = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    meMk.setLatLng([shown.lat, shown.lng]);
  }
  if ((left < 25 && d <= tol) || hav(me, N.dest) < 20) return arrive();
  if (d > tol) {
    const wait = N.reFail ? retryDelay(N.reFail) * 1000 : 8000;
    if (++N.off >= 3 && !N.rerouting && Date.now() - N.lastRe > wait) { reroute(); return; }
  } else { N.off = 0; N.reFail = 0; }
  const { k, s, dist, nx } = currentStep(N, done);
  const sign = signsUpdate(done);
  const cue = voiceCue(N, k, dist, s, nx); if (cue) speak(cue.text, cue.urgent);
  { const md = s.maneuver.modifier || '', giro = /turn|end of road|fork|ramp|merge|continue/.test(s.maneuver.type) && !/straight/.test(md), aviso = Math.max(38, (N.v || 0) * 4.5); // intermitente del vehículo antes de girar
    escena.intermitente(giro && dist < aviso ? (/left|uturn/.test(md) ? 'izq' : /right/.test(md) ? 'der' : null) : null); }
  N.aGiro = s.maneuver.type === 'arrive' ? Infinity : dist;
  if (N.giroK !== k + '/' + N.gen) { // flecha blanca sobre la ruta en el próximo giro; en las rotondas, hasta la salida
    N.giroK = k + '/' + N.gen; const rot = /round|rotary/.test(s.maneuver.type) && nx ? Math.min(nx.at, s.at + 120) : s.at; escena.giro(s.maneuver.type === 'arrive' || s.maneuver.type === 'depart' ? null : tramo(N, s.at - 24, rot + 24));
  }
  escena.camino(d <= tol && shown ? porDelante(N, shown, i + 1, 240) : null);
  if (Math.abs(done - (N.pintado || 0)) > Math.max(6, N.total / 4000)) { N.pintado = done; routeLayer.items.forEach(l => l.avance && l.avance(done / N.total)); }
  const remT = N.r.duration * (left / N.total);
  ui.renderNav({
    icon: { type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit }, distText: fmtDist(dist), text: s.text,
    next: nx && nx.at - s.at < 400 && nx.maneuver.type !== 'arrive' ? { text: lower(nx.text), type: nx.maneuver.type, modifier: nx.maneuver.modifier } : null,
    progress: done / N.total, sign,
    etaText: clock(new Date(Date.now() + remT * 1000)), remText: fmtDur(remT) + ' · ' + fmtDist(left)
  });
}
/* señales de tráfico en la ruta (datos OpenStreetMap): distancia de aviso y ajuste que las activa */
const SIGN = { signals: [150, 'signals'], stop: [120, 'stop'], give_way: [120, 'stop'], camera: [500, 'camera'], rail: [300, 'rail'], crossing: [70, 'crossing'] };
/* dibujo: una sola fuente GeoJSON con una capa de iconos (sin marcadores DOM) */
let signData = { type: 'FeatureCollection', features: [] };
function addSignLayer() {
  const m = map.m;
  try {
    if (!m.getSource('rv-signs')) m.addSource('rv-signs', { type: 'geojson', data: signData });
    if (!m.getLayer('rv-signs')) m.addLayer({ id: 'rv-signs', type: 'symbol', source: 'rv-signs', minzoom: 12,
      layout: { 'icon-image': ['concat', 'rv-s-', ['get', 'type']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, .62, 16, .92, 18, 1.15], 'icon-allow-overlap': true, 'icon-ignore-placement': true } }, m.getLayer('rv-vehiculo') ? 'rv-vehiculo' : undefined);
  } catch (e) { console.error(e); }
}
function setSigns(list) {
  signData = { type: 'FeatureCollection', features: list.map(x => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lng, x.lat] }, properties: { type: x.type, color: ui.SIGN_VIS[x.type].color } })) };
  const src = map.m.getSource && map.m.getSource('rv-signs'); if (src) src.setData(signData);
}
function drawSigns(N, done) {
  N.drawnAt = done; N.signsDirty = false;
  setSigns(N.signs.filter(x => x.at >= done - 200 && x.at <= done + 3000 && settings.signs[SIGN[x.type][1]]));
}
async function fetchSigns(from) {
  const N = nav; if (!N || N.mode === 'foot' || N.signBusy) return;
  N.signs = N.signs || []; N.signBusy = true; const gen = N.gen;
  const { pts, i0, i1, to } = signWindow(N, from);
  if (i0 < 0 || pts.length < 2) { N.signsTo = 1e12; N.signBusy = false; return; }
  const line = pts.slice(0, 300).map(p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(',');
  const q = `[out:json][timeout:20];(node(around:14,${line})["highway"~"^(traffic_signals|stop|give_way|speed_camera|crossing)$"];node(around:14,${line})["railway"="level_crossing"];);out;`;
  try {
    const r = await overpass(q, { timeout: 25000 }); // la consulta pide [timeout:20] al servidor
    if (nav !== N || N.gen !== gen) return; // la ruta cambió mientras tanto
    projectSigns(N, r.elements, i0, i1, gen);
    N.signsTo = to; N.signsDirty = true;
  } catch { if (nav === N && N.gen === gen) N.signsTo = Math.max(N.signsTo || 0, from + 2000); }
  finally { if (N.gen === gen) N.signBusy = false; }
}
/* avisa de las señales cercanas; devuelve la pastilla a mostrar (null = ocultar, undefined = no tocar) */
function signsUpdate(done) {
  const N = nav; if (!N || !N.signs) return undefined;
  if (N.signsTo != null && done > N.signsTo - 3000) fetchSigns(done);
  if (N.signs.length && N.signs[0].at < done - 200) N.signs = N.signs.filter(x => x.at >= done - 200);
  if (N.signsDirty || N.drawnAt == null || Math.abs(done - N.drawnAt) >= 200) drawSigns(N, done);
  let shown = null;
  for (const x of N.signs) {
    const dist = x.at - done; if (dist < -5) continue; if (dist > 600) break;
    const [th, key] = SIGN[x.type], name = SIGN_NAME[x.type]; if (!settings.signs[key]) continue;
    if (!shown && dist <= 400) shown = { type: x.type, distText: fmtDist(Math.max(dist, 0)) };
    if (!x.said && dist <= th) {
      x.said = true;
      const txt = x.type === 'crossing' ? 'Paso de peatones' : x.type === 'camera' ? `Radar fijo a ${fmtVoice(dist)}` + (x.max ? ', límite ' + x.max : '') : `${name} a ${fmtVoice(dist)}`;
      speak(txt, false, x.type === 'camera' ? 'repeat' : true); // un «Ahora» no la descarta de la cola; el radar se repite si se corta pronto
    }
  }
  return shown;
}
function shareEta() {
  if (!nav || !me) return;
  const remT = nav.r.duration * (Math.max(0, nav.total - (nav.cum[nav.seg] || 0)) / nav.total);
  shareText('Mi llegada', `Voy de camino a ${nav.dest.name}. Llego sobre las ${clock(new Date(Date.now() + remT * 1000))}. Mi posición:`, osmLink(me), toast);
}
/* simulación: recorre la ruta para probar sin moverse */
function startSim() {
  const v = nav.mode === 'car' ? 14 : nav.mode === 'bike' ? 5 : 1.5; let pos = 0;
  if (sim) clearInterval(sim.t);
  sim = { t: setInterval(() => {
    if (!nav) { clearInterval(sim.t); sim = null; last = null; return; }
    pos += v; const p = simPoint(nav, pos);
    onPos({ coords: { latitude: p.lat, longitude: p.lng, accuracy: 5, speed: v, heading: p.heading }, timestamp: Date.now() });
  }, 1000) };
  toast('Simulación: el GPS recorre la ruta solo');
}

/* ---------- avisos tipo comunidad (extras.js) ---------- */
function reportGrid() {
  sheet().renderReportGrid({ onPick: k => {
    reports.add(k, me || map.getCenter());
    closeSheet(); toast(REP_NAME[k] + ' marcado' + (me ? '' : ' en el centro del mapa'));
  } });
}

/* ---------- menú y capas ---------- */
function menu() {
  const pk = places().find(p => p.kind === 'parking');
  const vs = esVoices();
  const pl = places().filter(p => p.kind !== 'parking');
  sheet().renderMenu({
    hasParking: !!pk, parkingText: pk ? 'Guardado ' + clock(new Date(pk.t)) : null,
    rec: { on: rec.on, lenText: rec.pts.length ? fmtDist(recorder.length()) : null, hasPts: !!rec.pts.length },
    places: pl.map(p => ({ kind: p.kind, name: p.name, addr: p.addr })),
    voice: { on: settings.voice, names: vs.length > 1 && !plugin('TextToSpeech') ? vs.map(v => v.name) : null, sel: settings.voiceName, rate: settings.rate },
    signs: settings.signs, limitVoice: settings.limitVoice, tolls: false,
    vehiculo: { nombre: NOMBRE[settings.vehiculo.modelo], img: minis()[settings.vehiculo.modelo] || '' }
  }, {
    onGaraje: () => garaje(),
    onGoPlace: i => planRoute(pl[i]),
    onRemovePlace: i => { const x = pl[i]; LS.set('places', places().filter(p => p.id !== x.id)); drawFavs(); menu(); },
    onPark: () => {
      if (!me) { startWatch(); toast('Esperando GPS…'); return; }
      LS.set('places', places().filter(p => p.kind !== 'parking').concat({ id: Date.now(), kind: 'parking', name: 'Mi coche', addr: '', lat: me.lat, lng: me.lng, t: Date.now() }));
      drawFavs(); toast('Aparcamiento guardado'); menu();
    },
    onCar: () => planRoute(pk, 'foot'),
    onRec: () => { if (recorder.toggle()) startWatch(); toast(rec.on ? 'Grabando recorrido' : 'Grabación parada'); menu(); },
    onGpx: () => recorder.exportGPX(toast),
    onClearRec: () => { recorder.clear(); menu(); },
    onVoice: b => { settings.voice = b; saveSettings(); if (settings.voice) speak('Guía por voz activada'); },
    onVoiceName: n => { settings.voiceName = n; saveSettings(); speak('Hola, esta es mi voz', true); },
    onRate: r => { settings.rate = r; saveSettings(); speak('En 300 metros, gira a la derecha', true); },
    onTestVoice: () => speak('En 300 metros, en la rotonda, toma la segunda salida. Semáforo a 150 metros.', true),
    onLimitVoice: b => { settings.limitVoice = b; saveSettings(); },
    onSign: (k, b) => { settings.signs[k] = b; saveSettings(); if (nav) nav.signsDirty = true; },
    onClearReports: () => { reports.clear(); toast('Avisos borrados'); },
    onReport: () => reportGrid()
  });
}
/* ---------- garaje: tu vehículo ---------- */
let mini = null, miniK = '';
/* miniaturas de los modelos con tu color (se rehacen solo si cambia el aspecto) */
function minis() { const v = settings.vehiculo, k = [v.color, v.techo, v.acabado, v.llanta].join(); if (k !== miniK) { try { mini = miniaturas(v); } catch (e) { console.error(e); mini = {}; } if (Object.keys(mini).length) miniK = k; } return mini || {}; }
function garaje() {
  sheet().renderGaraje({ v: settings.vehiculo, modelos: TIPOS.map(id => ({ id, nombre: NOMBRE[id], img: minis()[id] || '' })), colores: COLORES }, {
    onLienzo: c => { try { taller = new Garaje(c, settings.vehiculo); } catch (e) { console.error(e); } },
    onCambio: (k, x) => {
      const v = settings.vehiculo = limpiarVehiculo(Object.assign({}, settings.vehiculo, { [k]: x })); saveSettings();
      escena.vehiculo(v, nav ? nav.mode : null); if (taller && taller.vivo) taller.poner(v);
      return ['color', 'techo', 'acabado', 'llanta'].includes(k) ? minis() : null;
    }
  });
}
function layers() {
  sheet().renderLayers({ style: settings.style, d3: settings.d3, calidad: settings.calidad, nivel: escena.nivel, sencillos: escena.sencillos }, {
    onCalidad: v => { escena.calidad(v); saveSettings(); LS.set('avisoSencillos', 0); return escena.nivel; },
    onStyle: k => { settings.style = k; saveSettings(); applyStyle(); closeSheet(); },
    on3D: b => set3D(b)
  });
}

/* ---------- botón Atrás de Android: resultados, hoja, salir de la navegación (confirmando) y minimizar ---------- */
let backAt = 0;
function onBack() {
  if (resOpen) { closeResults(); return; }
  if (sheetOpen) { closeSheet(); clearPreview(); return; }
  if (nav) {
    if (Date.now() - backAt < 2000) { backAt = 0; stopNav('Navegación terminada'); }
    else { backAt = Date.now(); toast('Pulsa atrás otra vez para salir de la navegación', 2000); }
    return;
  }
  const app = plugin('App'); if (app && app.minimizeApp) app.minimizeApp().catch?.(() => {});
}

/* ---------- arranque ---------- */
ui.bindStatic({
  onRecenter: () => recenter(),
  onLocate: () => { startWatch(); recenter(); },
  onEnd: () => stopNav('Navegación terminada'),
  onVoiceToggle: () => { settings.voice = !settings.voice; saveSettings(); ui.setVoiceBtn(settings.voice); toast(settings.voice ? 'Voz activada' : 'Voz silenciada'); },
  onShareEta: () => shareEta(),
  onMenu: () => { closeResults(); menu(); },
  onLayers: () => layers(),
  onReport: () => reportGrid(),
  on3D: () => { set3D(!settings.d3); toast(settings.d3 ? 'Edificios en 3D activados' : 'Mapa en 2D'); },
  onSearchFocus: v => { if (!v) showRows(savedRows()); else if (lastRes && lastRes.v === v) showRows(lastRes.rows, lastRes.q); else if (v.length >= 3) suggest(v); },
  onSearchInput: v => {
    clearTimeout(sTimer);
    if (sCtl) sCtl.abort(); // una respuesta vieja no puede sustituir la lista ni la fila «Buscar»
    if (v.length < 3) { showRows(savedRows()); return; }
    showRows([], v, 'Buscando…'); // la fila «Buscar «texto»» aparece al momento; las sugerencias llegan tras la pausa
    sTimer = setTimeout(() => suggest(v), 350);
  },
  onSearchEnter: v => search(v),
  onSearchEscape: () => closeResults(),
  onSearchClear: () => showRows(savedRows()),
  onSheetSwipe: () => { sheetOpen = false; cierraTaller(); clearPreview(); },
  onSheetClose: () => { sheetOpen = false; cierraTaller(); clearPreview(); } // la X de la hoja: igual que el gesto
});
drawFavs(); reports.draw(); ui.liftUi(false);
ui.set3DBtn(!!settings.d3);
/* vista de demostración para las capturas automáticas: index.html#demo3d o #demoland */
map.m.on('error', e => console.log('RVMAPERR ' + (e.error && e.error.message || e.error || '') + ' ' + (e.sourceId || '')));
if (/^#demo/.test(location.hash)) { map.m.on('idle', () => console.log('RVIDLE layers=' + map.m.getStyle().layers.length + ' rendered=' + map.m.queryRenderedFeatures().length + ' pitch=' + map.m.getPitch())); }
if (location.hash === '#demo2d') { settings.d3 = false; firstFix = false; map.m.jumpTo({ center: [-3.7038, 40.4168], zoom: 16.6 }); } else
if (/^#demo/.test(location.hash)) { settings.d3 = true; firstFix = false; map.m.jumpTo({ center: [-3.7038, 40.4168], zoom: 16.6, pitch: 58, bearing: 28 }); ui.set3DBtn(true); }
startWatch();
if (rec.on) toast('Grabación de recorrido activa');
if (escena.sencillos && !LS.get('avisoSencillos', 0)) { LS.set('avisoSencillos', 1); toast('La app se cerró al arrancar los gráficos 3D, así que ahora usa unos más sencillos. Puedes volver a probarlos en Capas.', 9000); }
if (isNative) {
  console.log('RVPLUGINS ' + ['TextToSpeech', 'KeepAwake', 'Share', 'Filesystem', 'App'].filter(n => plugin(n)).join(','));
  const app = plugin('App'); if (app && app.addListener) app.addListener('backButton', onBack);
}
/* service worker: solo en la web. En la APK se quita el que hubiera de versiones anteriores, con sus cachés */
if ('serviceWorker' in navigator) {
  if (isNative) {
    const sw = navigator.serviceWorker;
    if (sw.controller) sw.controller.postMessage('rv-off');
    sw.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))).catch(() => {})
      .then(() => window.caches && caches.keys().then(ks => Promise.all(ks.filter(k => /^rv-/.test(k)).map(k => caches.delete(k))))).catch(() => {});
  } else if (/^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
}
/* al ocultar la página: se guarda la grabación y, si no se navega ni se graba, se apaga el GPS; al volver se enciende */
let watchPaused = false;
document.addEventListener('visibilitychange', () => {
  const visible = document.visibilityState === 'visible';
  resumeAwake(visible);
  if (!visible) {
    recorder.flush();
    if (!nav && !rec.on && watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; watchPaused = true; }
  } else if (watchPaused) { watchPaused = false; startWatch(); }
});
window.addEventListener('pagehide', () => recorder.flush());
window.addEventListener('resize', () => { ui.liftUi(); map.invalidateSize(); if (follow && me) followView(map.getZoom()); });
if (map.ready) { escena.estilo(curStyle); onStyle(); } // el estilo pudo cargarse antes de que llegara este módulo
