/* RutaViva GPS — mapas OpenStreetMap, rutas OSRM, búsqueda Photon/Nominatim. Controlador: estado, mapa y orquestación */
import { hav, bearing, angDiff, projSeg } from './geo.js';
import { fmtDist, fmtVoice, fmtDur, fmtDurV, clock, lower, osmLink, SIGN_NAME, REP_NAME } from './texto.js';
import { prep, matchPosition, currentStep, voiceCue, signWindow, projectSigns, parseLimit, simPoint, acceptFix, retryDelay } from './navcore.js';
import { overpass, getRoutes, searchPlaces, suggestPlaces, reverse } from './red.js';
import { isNative, plugin, speak, esVoices, keepAwake, resumeAwake, shareText } from './voz.js';
import { LS, settings, saveSettings, places } from './estado.js';
import * as ui from './ui.js';
const { toast, isLand } = ui;

/* ---------- mapa ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
/* mapa vectorial OpenFreeMap (sin clave) con edificios 3D; satélite de Esri (sin caché sin conexión, con su atribución completa) */
const OFM = 'https://tiles.openfreemap.org/styles/';
const SAT = { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19,
    attribution: 'Imágenes: Esri, Maxar, Earthstar Geographics y la comunidad de usuarios de GIS | Powered by Esri' } },
  layers: [{ id: 'sat', type: 'raster', source: 'sat' }] };
const styleKey = () => settings.style === 'auto' ? (dark.matches ? 'oscuro' : 'normal') : settings.style;
const styleFor = k => k === 'satelite' ? SAT : OFM + (k === 'oscuro' ? 'dark' : 'liberty');
let map;
try { map = L.map('map', { style: styleFor(styleKey()), center: LS.get('view', [40.42, -3.70]), zoom: LS.get('zoom', 6) }); }
catch (e) {
  console.error(e);
  if (ui.showFatal) ui.showFatal('Tu dispositivo no puede mostrar el mapa (falta WebGL 2). Actualiza "Android System WebView".');
  await new Promise(() => {}); // sin mapa la app no puede seguir: se detiene aquí sin lanzar un error sin capturar
}
let curStyle = styleKey();
function applyStyle() { const k = styleKey(); if (k === curStyle) return; curStyle = k; map.m.setStyle(styleFor(k), { diff: false }); }
dark.addEventListener('change', applyStyle);
function apply3D() {
  const m = map.m; if (!m.isStyleLoaded || !m.getStyle()) return;
  const ext = m.getStyle().layers.filter(l => l.type === 'fill-extrusion');
  ext.forEach(l => m.setLayoutProperty(l.id, 'visibility', settings.d3 ? 'visible' : 'none'));
  if (settings.d3 && !ext.length && m.getSource('openmaptiles')) {
    const dk = curStyle === 'oscuro';
    try {
      m.addLayer({ id: 'rv-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: { 'fill-extrusion-color': dk ? '#3a475c' : '#dfe3e9', 'fill-extrusion-opacity': .9,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_height'], 8]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } },
        m.getStyle().layers.find(l => l.type === 'symbol')?.id);
    } catch (e) { console.error(e); }
  }
}
map.on('styleload', () => { apply3D(); addSignLayer(); drawArrow(); });
function set3D(on) {
  settings.d3 = on; saveSettings(); apply3D();
  map.m.easeTo({ pitch: on ? (nav ? 55 : 45) : 0, duration: 600 });
  if (on && map.getZoom() < 15.5 && !nav) map.m.easeTo({ zoom: 16, pitch: 45, duration: 800 });
  ui.set3DBtn(on);
}
map.on('moveend', () => { const c = map.getCenter(); LS.set('view', [c.lat, c.lng]); LS.set('zoom', map.getZoom()); });

const routeLayer = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map), repLayer = L.layerGroup().addTo(map), favLayer = L.layerGroup().addTo(map);
let trackLine = L.polyline([], { color: '#ff4d3a', weight: 4, dashArray: '6 8' }).addTo(map);

/* ---------- qué hay abierto (para el botón Atrás) ---------- */
let resOpen = false, sheetOpen = false;
const closeResults = () => { resOpen = false; ui.closeResults(); };
const closeSheet = () => { sheetOpen = false; ui.closeSheet(); };
const sheet = () => { sheetOpen = true; return ui; }; // sheet().renderX(...) abre la hoja

/* ---------- posición ---------- */
let me = null, last = null, meMk = null, accC = null, follow = true, watchId = null, firstFix = true, geoDenied = false;
function onPos(p) {
  const c = p.coords;
  const cur = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 0, t: p.timestamp || Date.now(), speed: c.speed, heading: c.heading };
  const f = acceptFix(last, cur, !!nav);
  if (!f.accept) return;
  cur.speed = f.speed; cur.heading = f.heading;
  me = cur; geoDenied = false;
  if (f.feed) last = cur; // un fijo impreciso en navegación mueve la flecha pero no cuenta para velocidad, rumbo ni guía
  if (!meMk) {
    meMk = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('me'), iconSize: [34, 34] }), zIndexOffset: 1000, interactive: false }).addTo(map);
    accC = L.circle([me.lat, me.lng], { radius: me.acc, color: '#1f6bff', weight: 1, fillOpacity: .08, interactive: false }).addTo(map);
  } else { meMk.setLatLng([me.lat, me.lng]); accC.setLatLng([me.lat, me.lng]).setRadius(me.acc); }
  drawArrow();
  if (firstFix) { firstFix = false; map.m.jumpTo({ center: [me.lng, me.lat], zoom: 16, pitch: settings.d3 ? 45 : 0 }); }
  else if (follow) followView(nav ? (nav.mode === 'car' ? 17 : 18) : map.getZoom());
  if (!f.feed) return;
  updateSpeed();
  if (rec.on) addTrackPoint();
  if (nav) navUpdate();
  checkReports();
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
  const o = { center: [me.lng, me.lat], zoom: z, duration: 950, easing: t => t,
    padding: nav ? (isLand() ? { left: 310, top: H * 0.3, right: 0, bottom: 0 } : { top: H * 0.42, bottom: 0, left: 0, right: 0 }) : { top: 0, bottom: 0, left: 0, right: 0 } };
  if (nav) { o.pitch = settings.d3 ? 55 : 0; if (me.heading != null && (me.speed || 0) > 0.8) o.bearing = me.heading; }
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
function recenter() { follow = true; ui.showRecenter(false); if (me) followView(nav ? 17 : Math.max(map.getZoom(), 16)); else startWatch(); }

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
    if (nl && nl !== limit && nav && nav.mode === 'car' && settings.limitVoice) speak('Límite de velocidad, ' + nl);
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
  if (over && Date.now() - overSaid > 60000) { overSaid = Date.now(); speak('Atención, vas a ' + kmh + '. El límite es ' + limit); }
  if (!noFetch && kmh >= 15 && nav && nav.mode === 'car') fetchLimit();
}

/* ---------- búsqueda: Photon al escribir, Nominatim con Enter o «Buscar» ---------- */
let sTimer, sCtl;
const sugCache = new Map();
function distTo(p) { return me ? fmtDist(hav(me, p)) : ''; }
/* filas del buscador: { ico, name, sub, p } → la interfaz recibe solo datos de presentación. `q`: texto para la fila «Buscar» */
function showRows(rows, q) {
  resOpen = true;
  ui.renderRows(rows.map(r => ({ ico: r.ico, name: r.name, sub: r.sub, distText: r.p ? distTo(r.p) : '', hasPlace: !!r.p })), {
    onGo: i => { const r = rows[i]; closeResults(); addRecent(r.p); goNow(r.p); },
    onPick: i => { const r = rows[i]; if (!r.p) { toast(r.sub); return; } closeResults(); showPlace(r.p); },
    searchRow: q ? { text: q, onSearch: () => search(q) } : undefined
  });
}
function savedRows() {
  const pl = places(), home = pl.find(p => p.kind === 'home'), work = pl.find(p => p.kind === 'work');
  const rows = [];
  rows.push({ ico: 'home', name: 'Casa', sub: home ? home.addr || 'Guardada' : 'Toca un lugar y guárdalo como Casa', p: home });
  rows.push({ ico: 'work', name: 'Trabajo', sub: work ? work.addr || 'Guardado' : 'Toca un lugar y guárdalo como Trabajo', p: work });
  pl.filter(p => p.kind === 'parking').forEach(p => rows.push({ ico: 'car', name: 'Mi coche', sub: 'Aparcado ' + new Date(p.t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), p }));
  pl.filter(p => p.kind === 'fav').forEach(p => rows.push({ ico: 'star', name: p.name, sub: p.addr || '', p }));
  LS.get('recent', []).forEach(p => rows.push({ ico: 'clock', name: p.name, sub: p.addr || '', p }));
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
    showRows(byDistance(found.map(p => ({ ico: 'pin', name: p.name, sub: p.addr, p }))), v);
  } catch (e) { if (ctl === sCtl) searchError(e); }
}
/* búsqueda completa (Nominatim, por su cola de 1 petición/s) */
async function search(v) {
  if (!v) return;
  clearTimeout(sTimer);
  if (sCtl) sCtl.abort(); const ctl = sCtl = new AbortController();
  const c = me || map.getCenter();
  try {
    const found = await searchPlaces(v, c, ctl.signal);
    if (ctl !== sCtl) return;
    showRows(byDistance(found.map(p => ({ ico: 'pin', name: p.name, sub: p.addr, p }))));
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
  } catch { ui.showResultsMessage('Sin conexión'); }
}

/* ---------- lugar ---------- */
let place = null;
function clearPreview() { if (!nav) { pinLayer.clearLayers(); routeLayer.clearLayers(); place = null; } }
function addRecent(p) {
  const r = LS.get('recent', []).filter(x => hav(x, p) > 30); r.unshift({ lat: p.lat, lng: p.lng, name: p.name, addr: p.addr });
  LS.set('recent', r.slice(0, 8));
}
function showPlace(p) {
  place = p; pinLayer.clearLayers(); routeLayer.clearLayers();
  L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('pin'), iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(pinLayer);
  map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); follow = false;
  addRecent(p);
  const save = kind => { let pl = places(); if (kind !== 'fav') pl = pl.filter(x => x.kind !== kind); pl.push({ ...p, kind, id: Date.now() }); LS.set('places', pl); drawFavs(); toast(kind === 'home' ? 'Guardado como Casa' : kind === 'work' ? 'Guardado como Trabajo' : 'Guardado en favoritos'); };
  sheet().renderPlace(p, { distText: me ? distTo(p) : null }, {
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
map.on('click', () => { closeResults(); });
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
function drawPlan() {
  routeLayer.clearLayers();
  plan.routes.forEach((r, i) => {
    if (i === plan.sel) return;
    L.polyline(r.geometry.coordinates.map(([a, b]) => [b, a]), { color: '#8a97a8', weight: 7, opacity: .8 }).on('click', () => { plan.sel = i; renderPlan(); }).addTo(routeLayer);
  });
  const r = plan.routes[plan.sel], ll = r.geometry.coordinates.map(([a, b]) => [b, a]);
  L.polyline(ll, { color: '#0b3fa8', weight: 11, opacity: .9 }).addTo(routeLayer);
  const main = L.polyline(ll, { color: "#2563ff", weight: 7 }).addTo(routeLayer);
  return main;
}
function renderPlan() {
  const main = drawPlan();
  map.fitBounds(main.getBounds(), isLand() ? { paddingTopLeft: [450, 40], paddingBottomRight: [40, 40], pitch: settings.d3 ? 30 : 0 } : { paddingTopLeft: [30, 110], paddingBottomRight: [30, ui.sheetHeight() + 30 || 340], pitch: settings.d3 ? 30 : 0 });
  const fast = Math.min(...plan.routes.map(r => r.duration));
  sheet().renderPlan({
    mode: plan.mode, sel: plan.sel, showTolls: false, tolls: false,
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
  L.polyline(ll, { color: '#0b3fa8', weight: 12, opacity: .9 }).addTo(routeLayer);
  L.polyline(ll, { color: "#2563ff", weight: 8 }).addTo(routeLayer);
  L.marker([nav.dest.lat, nav.dest.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('pin'), iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(pinLayer);
}
function startNav(route, dest, mode, simulate) {
  nav = Object.assign(prep(route), { dest, mode, start: Date.now(), reFail: 0, reSeq: 0 });
  closeSheet(); drawNav();
  ui.showNav(true);
  follow = true; ui.showRecenter(false); ui.liftUi(true); ui.setVoiceBtn(settings.voice);
  keepAwake(true);
  const dur = fmtDurV(route.duration);
  speak(`Ruta de ${fmtVoice(nav.total)}, ${/^\d/.test(dur) ? 'unos ' : ''}${dur}. ` + nav.steps[0].text + '.', true);
  if (nav.steps[1]) speak('Después, ' + lower(nav.steps[1].text));
  fetchSigns(0);
  nav.said[0] = [1e9]; if (nav.steps[1]) nav.said[1] = [1e9];
  if (simulate) startSim(); else startWatch();
  if (me) navUpdate();
}
function stopNav(msg) {
  if (sim) { clearInterval(sim.t); sim = null; last = null; } // el primer fijo real tras simular no calcula velocidad con el último simulado
  nav = null; keepAwake(false); limit = null; limAt = null;
  ui.showNav(false); setSigns([]);
  routeLayer.clearLayers(); pinLayer.clearLayers(); ui.liftUi(false);
  map.m.easeTo({ bearing: 0, pitch: settings.d3 ? 45 : 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 });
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
    const rs = await getRoutes(me, N.dest, N.mode, { heading: me.heading, speed: me.speed });
    if (nav !== N || seq !== N.reSeq) return;
    Object.assign(N, prep(rs[0]), { signs: [], signsTo: null, signBusy: false, reFail: 0 });
    setSigns([]); drawNav(); fetchSigns(0);
  } catch {
    if (nav !== N || seq !== N.reSeq) return;
    if (++N.reFail === 1) toast('No se pudo recalcular. Sigue hacia el destino.');
  } finally { if (seq === N.reSeq) N.rerouting = false; }
}
function navUpdate() {
  const N = nav; if (!N || !me) return;
  const sp = me.speed || 0; N.v = N.v == null || N.v < 2 ? sp : 0.3 * sp + 0.7 * N.v; // velocidad suavizada para los avisos de voz
  const { d, done, left } = matchPosition(N, me);
  const tol = Math.max(40, me.acc * 1.2);
  if ((left < 25 && d <= tol) || hav(me, N.dest) < 20) return arrive();
  if (d > tol) {
    const wait = N.reFail ? retryDelay(N.reFail) * 1000 : 8000;
    if (++N.off >= 3 && !N.rerouting && Date.now() - N.lastRe > wait) { reroute(); return; }
  } else { N.off = 0; N.reFail = 0; }
  const { k, s, dist, nx } = currentStep(N, done);
  const sign = signsUpdate(done);
  const cue = voiceCue(N, k, dist, s, nx); if (cue) speak(cue.text, cue.urgent);
  const remT = N.r.duration * (left / N.total);
  ui.renderNav({
    icon: { type: s.maneuver.type, modifier: s.maneuver.modifier }, distText: fmtDist(dist), text: s.text,
    next: nx && nx.at - s.at < 400 && nx.maneuver.type !== 'arrive' ? { text: lower(nx.text), modifier: nx.maneuver.modifier } : null,
    progress: done / N.total, sign,
    etaText: clock(new Date(Date.now() + remT * 1000)), remText: fmtDur(remT) + ' · ' + fmtDist(left)
  });
}
/* señales de tráfico en la ruta (datos OpenStreetMap): distancia de aviso y ajuste que las activa */
const SIGN = { signals: [150, 'signals'], stop: [120, 'stop'], give_way: [120, 'stop'], camera: [500, 'camera'], rail: [300, 'rail'], crossing: [70, 'crossing'] };
/* dibujo: una sola fuente GeoJSON con una capa de círculos (sin marcadores DOM) */
let signData = { type: 'FeatureCollection', features: [] };
function addSignLayer() {
  const m = map.m;
  try {
    if (!m.getSource('rv-signs')) m.addSource('rv-signs', { type: 'geojson', data: signData });
    if (!m.getLayer('rv-signs')) m.addLayer({ id: 'rv-signs', type: 'circle', source: 'rv-signs',
      paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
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
    const r = await overpass(q);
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
      speak(txt);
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

/* ---------- avisos tipo comunidad (el aspecto está en ui.REP_VIS) ---------- */
/* 1 = el aviso no caduca (radar); 0 = caduca a las 3 horas */
const REP = { police: 0, camera: 1, accident: 0, works: 0, jam: 0, hazard: 0 };
const reps = () => LS.get('reports', []).filter(r => Object.hasOwn(REP, r.type) && (REP[r.type] || Date.now() - r.t < 3 * 3600e3));
function drawReps() {
  repLayer.clearLayers();
  reps().forEach(r => {
    L.marker([r.lat, r.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('report', r.type), iconSize: [34, 34] }) })
      .bindPopup(ui.reportPopupHtml(r))
      .addTo(repLayer);
  });
}
map.on('popupopen', e => { const b = e.popup.getElement().querySelector('[data-del]'); if (b) b.onclick = () => { LS.set('reports', reps().filter(r => String(r.id) !== b.dataset.del)); map.closePopup(); drawReps(); }; });
function reportGrid() {
  sheet().renderReportGrid({ onPick: k => {
    const c = me || map.getCenter();
    const all = reps(); all.push({ id: Date.now(), type: k, lat: c.lat, lng: c.lng, t: Date.now() }); LS.set('reports', all);
    drawReps(); closeSheet(); toast(REP_NAME[k] + ' marcado' + (me ? '' : ' en el centro del mapa'));
  } });
}
const alerted = new Set();
function checkReports() {
  if (!me || (me.speed || 0) < 3) return;
  reps().forEach(r => {
    const d = hav(me, r); if (d > 500 || alerted.has(r.id)) return;
    if (me.heading != null) { if (angDiff(bearing(me, r), me.heading) > 60) return; }
    alerted.add(r.id); const n = REP_NAME[r.type];
    speak(`Atención, ${n.toLowerCase()} a ${fmtVoice(d)}`); toast(n + ' a ' + fmtDist(d), 4000);
  });
}

/* ---------- grabación de ruta (GPX) ---------- */
const rec = Object.assign({ on: false, pts: [] }, LS.get('rec', {}));
trackLine.setLatLngs(rec.pts.map(p => [p.lat, p.lng]));
function addTrackPoint() {
  const l = rec.pts[rec.pts.length - 1];
  if (l && hav(l, me) < 8) return;
  rec.pts.push({ lat: +me.lat.toFixed(6), lng: +me.lng.toFixed(6), t: me.t }); trackLine.addLatLng([me.lat, me.lng]);
  if (rec.pts.length % 5 === 0) LS.set('rec', rec);
}
const trackLen = () => rec.pts.reduce((s, p, i) => i ? s + hav(rec.pts[i - 1], p) : 0, 0);
async function exportGPX() {
  if (rec.pts.length < 2) { toast('La grabación está vacía'); return; }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="RutaViva" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>RutaViva ${new Date(rec.pts[0].t).toLocaleDateString('es-ES')}</name><trkseg>${rec.pts.map(p => `<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.t).toISOString()}</time></trkpt>`).join('')}</trkseg></trk></gpx>`;
  const name = 'ruta-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.gpx';
  try {
    const fs = plugin('Filesystem'), sh = plugin('Share');
    if (isNative && fs && sh) {
      const w = await fs.writeFile({ path: name, data: xml, directory: 'CACHE', encoding: 'utf8' });
      await sh.share({ title: name, files: [w.uri] }); return;
    }
    const f = new File([xml], name, { type: 'application/gpx+xml' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { if (!e || e.name !== 'AbortError') toast('No se pudo exportar'); }
}

/* ---------- menú y capas ---------- */
function menu() {
  const pk = places().find(p => p.kind === 'parking');
  const vs = esVoices();
  const pl = places().filter(p => p.kind !== 'parking');
  sheet().renderMenu({
    hasParking: !!pk,
    rec: { on: rec.on, lenText: rec.pts.length ? fmtDist(trackLen()) : null, hasPts: !!rec.pts.length },
    places: pl.map(p => ({ kind: p.kind, name: p.name, addr: p.addr })),
    voice: { on: settings.voice, names: vs.length > 1 && !plugin('TextToSpeech') ? vs.map(v => v.name) : null, sel: settings.voiceName, rate: settings.rate },
    signs: settings.signs, limitVoice: settings.limitVoice, tolls: false
  }, {
    onGoPlace: i => planRoute(pl[i]),
    onRemovePlace: i => { const x = pl[i]; LS.set('places', places().filter(p => p.id !== x.id)); drawFavs(); menu(); },
    onPark: () => {
      if (!me) { startWatch(); toast('Esperando GPS…'); return; }
      LS.set('places', places().filter(p => p.kind !== 'parking').concat({ id: Date.now(), kind: 'parking', name: 'Mi coche', addr: '', lat: me.lat, lng: me.lng, t: Date.now() }));
      drawFavs(); toast('Aparcamiento guardado'); menu();
    },
    onCar: () => planRoute(pk, 'foot'),
    onRec: () => { rec.on = !rec.on; if (rec.on) startWatch(); LS.set('rec', rec); toast(rec.on ? 'Grabando recorrido' : 'Grabación parada'); menu(); },
    onGpx: () => exportGPX(),
    onClearRec: () => { rec.pts = []; rec.on = false; LS.set('rec', rec); trackLine.setLatLngs([]); menu(); },
    onVoice: b => { settings.voice = b; saveSettings(); if (settings.voice) speak('Guía por voz activada'); },
    onVoiceName: n => { settings.voiceName = n; saveSettings(); speak('Hola, esta es mi voz', true); },
    onRate: r => { settings.rate = r; saveSettings(); speak('En 300 metros, gira a la derecha', true); },
    onTestVoice: () => speak('En 300 metros, en la rotonda, toma la segunda salida. Semáforo a 150 metros.', true),
    onLimitVoice: b => { settings.limitVoice = b; saveSettings(); },
    onSign: (k, b) => { settings.signs[k] = b; saveSettings(); if (nav) nav.signsDirty = true; },
    onClearReports: () => { LS.set('reports', []); drawReps(); toast('Avisos borrados'); }
  });
}
function layers() {
  sheet().renderLayers({ style: settings.style, d3: settings.d3 }, {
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
  onSearchFocus: v => { if (!v) showRows(savedRows()); },
  onSearchInput: v => {
    clearTimeout(sTimer);
    if (v.length < 3) { if (sCtl) sCtl.abort(); showRows(savedRows()); return; }
    showRows([], v); // la fila «Buscar «texto»» aparece al momento; las sugerencias llegan tras la pausa
    sTimer = setTimeout(() => suggest(v), 350);
  },
  onSearchEnter: v => search(v),
  onSearchEscape: () => closeResults(),
  onSearchClear: () => showRows(savedRows()),
  onSheetSwipe: () => { sheetOpen = false; clearPreview(); }
});
drawFavs(); drawReps(); ui.liftUi(false);
ui.set3DBtn(!!settings.d3);
/* vista de demostración para las capturas automáticas: index.html#demo3d o #demoland */
map.m.on('error', e => console.log('RVMAPERR ' + (e.error && e.error.message || e.error || '') + ' ' + (e.sourceId || '')));
if (/^#demo/.test(location.hash)) { map.m.on('idle', () => console.log('RVIDLE layers=' + map.m.getStyle().layers.length + ' rendered=' + map.m.queryRenderedFeatures().length + ' pitch=' + map.m.getPitch())); }
if (location.hash === '#demo2d') { settings.d3 = false; firstFix = false; map.m.jumpTo({ center: [-3.7038, 40.4168], zoom: 16.6 }); } else
if (/^#demo/.test(location.hash)) { settings.d3 = true; firstFix = false; map.m.jumpTo({ center: [-3.7038, 40.4168], zoom: 16.6, pitch: 58, bearing: 28 }); ui.set3DBtn(true); }
startWatch();
if (rec.on) toast('Grabación de recorrido activa');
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
document.addEventListener('visibilitychange', () => resumeAwake(document.visibilityState === 'visible'));
window.addEventListener('resize', () => { ui.liftUi(); map.invalidateSize(); if (follow && me) followView(map.getZoom()); });
