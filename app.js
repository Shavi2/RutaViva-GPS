/* RutaViva GPS — mapas OpenStreetMap, rutas OSRM, búsqueda Nominatim. Controlador: estado, mapa y orquestación */
import { hav, bearing, angDiff } from './geo.js';
import { fmtDist, fmtVoice, fmtDur, fmtDurV, clock, lower, osmLink } from './texto.js';
import { prep, matchPosition, currentStep, voiceCue, signWindow, projectSigns, parseLimit, simPoint } from './navcore.js';
import { overpass, getRoutes, searchPlaces, reverse } from './red.js';
import { P, isNative, speak, esVoices, keepAwake, shareText } from './voz.js';
import { LS, settings, saveSettings, places } from './estado.js';
import * as ui from './ui.js';
const { toast, isLand } = ui;

/* ---------- mapa ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
/* mapa vectorial OpenFreeMap (sin clave) con edificios 3D; satélite de Esri */
const OFM = 'https://tiles.openfreemap.org/styles/';
const SAT = { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: '© Esri, Maxar' } },
  layers: [{ id: 'sat', type: 'raster', source: 'sat' }] };
const styleKey = () => settings.style === 'auto' ? (dark.matches ? 'oscuro' : 'normal') : settings.style;
const styleFor = k => k === 'satelite' ? SAT : OFM + (k === 'oscuro' ? 'dark' : 'liberty');
const map = L.map('map', { style: styleFor(styleKey()), center: LS.get('view', [40.42, -3.70]), zoom: LS.get('zoom', 6) });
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
map.on('styleload', () => { apply3D(); drawArrow(); });
function set3D(on) {
  settings.d3 = on; saveSettings(); apply3D();
  map.m.easeTo({ pitch: on ? (nav ? 55 : 45) : 0, duration: 600 });
  if (on && map.getZoom() < 15.5 && !nav) map.m.easeTo({ zoom: 16, pitch: 45, duration: 800 });
  ui.set3DBtn(on);
}
map.on('moveend', () => { const c = map.getCenter(); LS.set('view', [c.lat, c.lng]); LS.set('zoom', map.getZoom()); });

const routeLayer = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map), repLayer = L.layerGroup().addTo(map), favLayer = L.layerGroup().addTo(map), signLayer = L.layerGroup().addTo(map);
let trackLine = L.polyline([], { color: '#ff4d3a', weight: 4, dashArray: '6 8' }).addTo(map);

/* ---------- posición ---------- */
let me = null, last = null, meMk = null, accC = null, follow = true, watchId = null, firstFix = true;
function onPos(p) {
  const c = p.coords;
  const cur = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 0, t: p.timestamp || Date.now(), speed: c.speed, heading: c.heading };
  if (last) {
    const d = hav(last, cur), dt = (cur.t - last.t) / 1000;
    if ((cur.speed == null || isNaN(cur.speed)) && dt > 0) cur.speed = d / dt;
    if ((cur.heading == null || isNaN(cur.heading)) && d > 3) cur.heading = bearing(last, cur);
    if (cur.heading == null || isNaN(cur.heading)) cur.heading = last.heading;
  }
  me = cur; last = cur;
  if (!meMk) {
    meMk = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('me'), iconSize: [34, 34] }), zIndexOffset: 1000, interactive: false }).addTo(map);
    accC = L.circle([me.lat, me.lng], { radius: me.acc, color: '#1f6bff', weight: 1, fillOpacity: .08, interactive: false }).addTo(map);
  } else { meMk.setLatLng([me.lat, me.lng]); accC.setLatLng([me.lat, me.lng]).setRadius(me.acc); }
  drawArrow();
  if (firstFix) { firstFix = false; map.m.jumpTo({ center: [me.lng, me.lat], zoom: 16, pitch: settings.d3 ? 45 : 0 }); }
  else if (follow) followView(nav ? (nav.mode === 'car' ? 17 : 18) : map.getZoom());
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
function onPosErr(e) {
  if (e.code === 1) toast('Activa el permiso de ubicación para usar el GPS', 5000);
  else toast('Buscando señal GPS…');
}
function startWatch() {
  if (!navigator.geolocation) { toast('Este dispositivo no tiene GPS disponible'); return; }
  if (watchId != null) return;
  watchId = navigator.geolocation.watchPosition(p => { if (!sim) onPos(p); }, onPosErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
map.on('dragstart', () => { if (me) { follow = false; ui.showRecenter(true); } });
function recenter() { follow = true; ui.showRecenter(false); if (me) followView(nav ? 17 : Math.max(map.getZoom(), 16)); else startWatch(); }

/* ---------- velocidad y límite ---------- */
let limit = null, limAt = null, limBusy = false, overSaid = 0;
async function fetchLimit() {
  if (limBusy || !me) return;
  if (limAt && Date.now() - limAt.t < 15000 && hav(limAt, me) < 150) return;
  limBusy = true; limAt = { lat: me.lat, lng: me.lng, t: Date.now() };
  try {
    const q = `[out:json][timeout:8];way(around:18,${me.lat},${me.lng})["highway"]["maxspeed"];out tags 1;`;
    const r = await overpass(q);
    const w = r.elements && r.elements[0];
    const nl = w ? parseLimit(w.tags.maxspeed) : null;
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
  if (!noFetch && kmh >= 15 && (!nav || nav.mode === 'car')) fetchLimit();
}

/* ---------- búsqueda ---------- */
let sTimer, sCtl;
function distTo(p) { return me ? fmtDist(hav(me, p)) : ''; }
/* filas del buscador: { ico, name, sub, p } → la interfaz recibe solo datos de presentación */
function showRows(rows) {
  ui.renderRows(rows.map(r => ({ ico: r.ico, name: r.name, sub: r.sub, distText: r.p ? distTo(r.p) : '', hasPlace: !!r.p })), {
    onGo: i => { const r = rows[i]; ui.closeResults(); addRecent(r.p); goNow(r.p); },
    onPick: i => { const r = rows[i]; if (!r.p) { toast(r.sub); return; } ui.closeResults(); showPlace(r.p); }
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
async function search(v) {
  if (!v) return;
  if (sCtl) sCtl.abort(); sCtl = new AbortController();
  const c = me || map.getCenter();
  try {
    const found = await searchPlaces(v, c, sCtl.signal);
    const rows = found.map(p => ({ ico: 'pin', name: p.name, sub: p.addr, p }));
    if (me) rows.sort((a, b) => hav(me, a.p) - hav(me, b.p));
    showRows(rows);
  } catch (e) { if (e.name !== 'AbortError') toast('Sin conexión para buscar'); }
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
  ui.showResultsMessage('Buscando ' + name.toLowerCase() + ' cerca…');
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
  ui.renderPlace(p, { distText: me ? distTo(p) : null }, {
    onRoutes: () => planRoute(p),
    onNow: () => goNow(p),
    onFav: () => save('fav'), onHome: () => save('home'), onWork: () => save('work'),
    onShare: () => shareText(p.name, p.name + (p.addr ? ' — ' + p.addr : ''), osmLink(p), toast)
  });
}
map.on('contextmenu', async e => {
  if (nav) return;
  const p = { lat: e.latlng.lat, lng: e.latlng.lng, name: 'Punto del mapa', addr: '' };
  showPlace(p);
  const r = await reverse(p); if (place === p) { Object.assign(p, r); showPlace(p); }
});
map.on('click', () => { ui.closeResults(); });
function drawFavs() {
  favLayer.clearLayers(); renderChips();
  places().forEach(p => {
    const lab = p.kind === 'parking' ? 'P' : p.kind === 'home' ? 'C' : p.kind === 'work' ? 'T' : '★';
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('fav', lab), iconSize: [32, 32] }) })
      .on('click', () => showPlace(p)).addTo(favLayer);
  });
}

/* ---------- rutas ---------- */
let plan = null;
const routes = (from, to, mode) => getRoutes(from, to, mode, { tolls: settings.tolls, onTollFail: () => toast('No se pudieron evitar los peajes en esta ruta') });
async function ensureMe() {
  if (me) return true;
  startWatch(); toast('Esperando tu ubicación GPS…');
  const t0 = Date.now(); while (!me && Date.now() - t0 < 15000) await new Promise(r => setTimeout(r, 400));
  if (!me) toast('No hay señal GPS'); return !!me;
}
/* Ir ahora: desde tu ubicación actual, con la ruta recomendada, sin pasos intermedios */
async function goNow(dest, mode) {
  if (nav) stopNav();
  if (!await ensureMe()) return;
  mode = mode || LS.get('mode', 'car');
  ui.renderCalculating(dest.name);
  try { const rs = await routes(me, dest, mode); startNav(rs[0], dest, mode, false); }
  catch { ui.renderNoRoute({ onBack: () => showPlace(dest) }); }
}
const planModes = { onMode: m => planRoute(plan.dest, m) };
async function planRoute(dest, mode) {
  if (!await ensureMe()) return;
  mode = mode || LS.get('mode', 'car'); LS.set('mode', mode);
  plan = { dest, mode, routes: [], sel: 0 };
  ui.renderPlanLoading(mode, dest.name, planModes);
  try { plan.routes = await routes(me, dest, mode); }
  catch { ui.renderNoRoute({ onBack: () => showPlace(dest) }); return; }
  if (plan.mode !== mode) return;
  renderPlan();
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
  ui.renderPlan({
    mode: plan.mode, sel: plan.sel, showTolls: plan.mode === 'car', tolls: settings.tolls,
    routes: plan.routes.map((r, i) => ({ durText: fmtDur(r.duration), distText: fmtDist(r.distance), etaText: clock(new Date(Date.now() + r.duration * 1000)),
      deltaText: r.duration > fast + 30 ? fmtDur(r.duration - fast) : null, fastest: r.duration === fast, label: i === 0 ? 'Ruta recomendada' : 'Alternativa ' + i }))
  }, {
    ...planModes,
    onSelect: i => { plan.sel = i; renderPlan(); },
    onTolls: checked => { settings.tolls = checked; saveSettings(); planRoute(plan.dest, plan.mode); },
    onStart: () => startNav(plan.routes[plan.sel], plan.dest, plan.mode, false),
    onSim: () => startNav(plan.routes[plan.sel], plan.dest, plan.mode, true),
    onClose: () => { ui.closeSheet(); clearPreview(); }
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
  nav = Object.assign(prep(route), { dest, mode, start: Date.now() });
  ui.closeSheet(); drawNav();
  ui.showNav(true);
  follow = true; ui.showRecenter(false); ui.liftUi(true); ui.setVoiceBtn(settings.voice);
  keepAwake(true);
  speak(`Ruta de ${fmtVoice(nav.total)}, unos ${fmtDurV(route.duration)}. ` + nav.steps[0].text + '.', true);
  if (nav.steps[1]) speak('Después, ' + lower(nav.steps[1].text));
  fetchSigns(0);
  nav.said[0] = [1e9]; if (nav.steps[1]) nav.said[1] = [1e9];
  if (simulate) startSim(); else startWatch();
  if (me) navUpdate();
}
function stopNav(msg) {
  if (sim) { clearInterval(sim.t); sim = null; }
  nav = null; keepAwake(false);
  ui.showNav(false); signLayer.clearLayers();
  routeLayer.clearLayers(); pinLayer.clearLayers(); ui.liftUi(false);
  map.m.easeTo({ bearing: 0, pitch: settings.d3 ? 45 : 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 });
  if (msg) toast(msg);
}
function arrive() { speak('Has llegado a tu destino. ' + (nav.dest.name && nav.dest.name !== 'Punto del mapa' ? nav.dest.name : ''), true); const d = nav.dest; stopNav('Has llegado a ' + d.name); }
async function reroute() {
  const N = nav; N.lastRe = Date.now(); N.off = 0; speak('Recalculando ruta', true);
  ui.setNavText('Recalculando…');
  try { const rs = await routes(me, N.dest, N.mode); if (nav !== N) return; Object.assign(nav, prep(rs[0])); nav.signs = []; nav.signsTo = null; drawNav(); fetchSigns(0); }
  catch { toast('No se pudo recalcular. Sigue hacia el destino.'); }
}
function navUpdate() {
  const N = nav; if (!N || !me) return;
  const { d, done, left } = matchPosition(N, me);
  if (left < 25 || hav(me, N.dest) < 20) return arrive();
  const tol = Math.max(40, me.acc * 1.2);
  if (d > tol) { if (++N.off >= 3 && Date.now() - N.lastRe > 8000) { reroute(); return; } } else N.off = 0;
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
async function fetchSigns(from) {
  const N = nav; if (!N || N.mode === 'foot' || N.signBusy) return;
  N.signs = N.signs || []; N.signBusy = true;
  const { pts, i0, i1, to } = signWindow(N, from);
  if (i0 < 0 || pts.length < 2) { N.signsTo = 1e12; N.signBusy = false; return; }
  const line = pts.slice(0, 300).map(p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(',');
  const q = `[out:json][timeout:20];(node(around:14,${line})["highway"~"^(traffic_signals|stop|give_way|speed_camera|crossing)$"];node(around:14,${line})["railway"="level_crossing"];);out;`;
  try {
    const r = await overpass(q);
    if (nav !== N) return;
    projectSigns(N, r.elements, i0, i1);
    N.signsTo = to;
    signLayer.clearLayers();
    N.signs.forEach(x => { if (!settings.signs[SIGN[x.type][1]]) return;
      L.marker([x.lat, x.lng], { interactive: false, icon: L.divIcon({ className: '', html: ui.markerHtml('sign', x.type), iconSize: [26, 26] }) }).addTo(signLayer); });
  } catch { N.signsTo = Math.max(N.signsTo || 0, from + 2000); }
  finally { N.signBusy = false; }
}
/* avisa de las señales cercanas; devuelve la pastilla a mostrar (null = ocultar, undefined = no tocar) */
function signsUpdate(done) {
  const N = nav; if (!N || !N.signs) return undefined;
  if (N.signsTo != null && done > N.signsTo - 3000) fetchSigns(done);
  let shown = null;
  for (const x of N.signs) {
    const dist = x.at - done; if (dist < -5) continue; if (dist > 600) break;
    const [th, key] = SIGN[x.type], name = ui.SIGN_VIS[x.type].name; if (!settings.signs[key]) continue;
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
    if (!nav) { clearInterval(sim.t); sim = null; return; }
    pos += v; const p = simPoint(nav, pos);
    onPos({ coords: { latitude: p.lat, longitude: p.lng, accuracy: 5, speed: v, heading: p.heading }, timestamp: Date.now() });
  }, 1000) };
  toast('Simulación: el GPS recorre la ruta solo');
}

/* ---------- avisos tipo comunidad (el aspecto está en ui.REP_VIS) ---------- */
/* 1 = el aviso no caduca (radar); 0 = caduca a las 3 horas */
const REP = { police: 0, camera: 1, accident: 0, works: 0, jam: 0, hazard: 0 };
const reps = () => LS.get('reports', []).filter(r => REP[r.type] !== undefined && (REP[r.type] || Date.now() - r.t < 3 * 3600e3));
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
  ui.renderReportGrid({ onPick: k => {
    const c = me || map.getCenter();
    const all = reps(); all.push({ id: Date.now(), type: k, lat: c.lat, lng: c.lng, t: Date.now() }); LS.set('reports', all);
    drawReps(); ui.closeSheet(); toast(ui.REP_VIS[k].name + ' marcado' + (me ? '' : ' en el centro del mapa'));
  } });
}
const alerted = new Set();
function checkReports() {
  if (!me || (me.speed || 0) < 3) return;
  reps().forEach(r => {
    const d = hav(me, r); if (d > 500 || alerted.has(r.id)) return;
    if (me.heading != null) { if (angDiff(bearing(me, r), me.heading) > 60) return; }
    alerted.add(r.id); const n = ui.REP_VIS[r.type].name;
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
    if (isNative && P.Filesystem && P.Share) {
      const w = await P.Filesystem.writeFile({ path: name, data: xml, directory: 'CACHE', encoding: 'utf8' });
      await P.Share.share({ title: name, files: [w.uri] }); return;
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
  ui.renderMenu({
    hasParking: !!pk,
    rec: { on: rec.on, lenText: rec.pts.length ? fmtDist(trackLen()) : null, hasPts: !!rec.pts.length },
    places: pl.map(p => ({ kind: p.kind, name: p.name, addr: p.addr })),
    voice: { on: settings.voice, names: vs.length > 1 && !P.TextToSpeech ? vs.map(v => v.name) : null, sel: settings.voiceName, rate: settings.rate },
    signs: settings.signs, limitVoice: settings.limitVoice, tolls: settings.tolls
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
    onTolls: b => { settings.tolls = b; saveSettings(); },
    onVoiceName: n => { settings.voiceName = n; saveSettings(); speak('Hola, esta es mi voz', true); },
    onRate: r => { settings.rate = r; saveSettings(); speak('En 300 metros, gira a la derecha', true); },
    onTestVoice: () => speak('En 300 metros, en la rotonda, toma la segunda salida. Semáforo a 150 metros.', true),
    onLimitVoice: b => { settings.limitVoice = b; saveSettings(); },
    onSign: (k, b) => { settings.signs[k] = b; saveSettings(); },
    onClearReports: () => { LS.set('reports', []); drawReps(); toast('Avisos borrados'); }
  });
}
function layers() {
  ui.renderLayers({ style: settings.style, d3: settings.d3 }, {
    onStyle: k => { settings.style = k; saveSettings(); applyStyle(); ui.closeSheet(); },
    on3D: b => set3D(b)
  });
}

/* ---------- arranque ---------- */
ui.bindStatic({
  onRecenter: () => recenter(),
  onLocate: () => { startWatch(); recenter(); },
  onEnd: () => stopNav('Navegación terminada'),
  onVoiceToggle: () => { settings.voice = !settings.voice; saveSettings(); ui.setVoiceBtn(settings.voice); toast(settings.voice ? 'Voz activada' : 'Voz silenciada'); },
  onShareEta: () => shareEta(),
  onMenu: () => { ui.closeResults(); menu(); },
  onLayers: () => layers(),
  onReport: () => reportGrid(),
  on3D: () => { set3D(!settings.d3); toast(settings.d3 ? 'Edificios en 3D activados' : 'Mapa en 2D'); },
  onSearchFocus: v => { if (!v) showRows(savedRows()); },
  onSearchInput: v => {
    clearTimeout(sTimer);
    if (v.length < 3) { showRows(savedRows()); return; }
    sTimer = setTimeout(() => search(v), 550);
  },
  onSearchEnter: v => { clearTimeout(sTimer); search(v); },
  onSearchEscape: () => ui.closeResults(),
  onSearchClear: () => showRows(savedRows()),
  onSheetSwipe: () => clearPreview()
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
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('resize', () => { ui.liftUi(); map.invalidateSize(); if (follow && me) followView(map.getZoom()); });
