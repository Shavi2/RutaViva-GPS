/* RutaViva GPS — mapas OpenStreetMap, rutas OSRM, búsqueda Nominatim */
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('rv_' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('rv_' + k, JSON.stringify(v)); } catch {} }
};
const Cap = window.Capacitor, P = (Cap && Cap.Plugins) || {};
const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

/* ---------- utilidades geo ---------- */
const R = 6371000, rad = x => x * Math.PI / 180;
function hav(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
function projSeg(p, a, b) {
  const k = Math.cos(rad(p.lat));
  const ax = (a.lng - p.lng) * k, ay = a.lat - p.lat, bx = (b.lng - p.lng) * k, by = b.lat - p.lat;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = L2 ? -(ax * dx + ay * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy;
  return { d: Math.sqrt(x * x + y * y) * 111320, t };
}
const fmtDist = m => m < 1000 ? (Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';
const fmtVoice = m => m < 1000 ? (Math.round(m / 50) * 50 || 50) + ' metros' : (m / 1000).toFixed(1).replace('.0', '').replace('.', ',') + ' kilómetros';
const fmtDur = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
const fmtDurV = s => { const m = Math.round(s / 60), h = Math.floor(m / 60), r = m % 60; return h ? (h === 1 ? 'una hora' : h + ' horas') + (r ? ' y ' + r + ' minutos' : '') : (m || 1) + ' minutos'; };
const clock = d => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const lower = t => t.charAt(0).toLowerCase() + t.slice(1);
const osmLink = p => `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(5)}&mlon=${p.lng.toFixed(5)}#map=17/${p.lat.toFixed(5)}/${p.lng.toFixed(5)}`;

/* ---------- avisos ---------- */
let toastT;
function toast(t, ms = 2600) { const e = $('#toast'); e.textContent = t; e.style.opacity = 1; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => { e.style.opacity = 0; e.classList.remove('show'); }, ms); }
const settings = Object.assign({ voice: true, style: 'auto', tolls: false, rate: 1, voiceName: '', limitVoice: true, d3: true }, LS.get('settings', {}));
settings.signs = Object.assign({ signals: true, stop: true, camera: true, rail: true, crossing: false }, settings.signs || {});
const saveSettings = () => LS.set('settings', settings);
/* voz: cola para que las indicaciones no se pisen; urgente = corta lo que suena */
const voiceQ = []; let talking = false, talkT;
function esVoices() { try { return speechSynthesis.getVoices().filter(v => v.lang && v.lang.toLowerCase().startsWith('es')); } catch { return []; } }
try { speechSynthesis.onvoiceschanged = () => {}; } catch {}
function speak(text, urgent) {
  if (!settings.voice || !text) return;
  if (urgent) { voiceQ.length = 0; stopVoice(); }
  if (voiceQ.includes(text)) return;
  voiceQ.push(text); if (!talking) nextVoice();
}
function stopVoice() { talking = false; try { P.TextToSpeech ? P.TextToSpeech.stop().catch(() => {}) : speechSynthesis.cancel(); } catch {} }
function nextVoice() {
  const text = voiceQ.shift(); if (!text) { talking = false; return; }
  talking = true; clearTimeout(talkT);
  const done = () => { clearTimeout(talkT); talking = false; setTimeout(nextVoice, 150); };
  talkT = setTimeout(done, 9000);
  if (P.TextToSpeech) { P.TextToSpeech.speak({ text, lang: 'es-ES', rate: settings.rate, pitch: 1, volume: 1 }).then(done, done); return; }
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = 'es-ES'; u.rate = settings.rate;
    const vs = esVoices(); const v = vs.find(v => v.name === settings.voiceName) || vs.find(v => v.lang === 'es-ES') || vs[0]; if (v) u.voice = v;
    u.onend = done; u.onerror = done; speechSynthesis.speak(u);
  } catch { done(); }
}
let wake = null;
async function keepAwake(on) {
  try {
    if (P.KeepAwake) { on ? await P.KeepAwake.keepAwake() : await P.KeepAwake.allowSleep(); return; }
    if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
    if (!on && wake) { wake.release(); wake = null; }
  } catch {}
}
async function shareText(title, text, url) {
  try {
    if (isNative && P.Share) { await P.Share.share({ title, text, url }); return; }
    if (navigator.share) { await navigator.share({ title, text, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + ' ' + url); toast('Copiado al portapapeles'); } catch { toast(url, 6000); }
}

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
  $('#d3B').classList.toggle('on', on);
}
map.on('moveend', () => { const c = map.getCenter(); LS.set('view', [c.lat, c.lng]); LS.set('zoom', map.getZoom()); });

const routeLayer = L.layerGroup().addTo(map), pinLayer = L.layerGroup().addTo(map), repLayer = L.layerGroup().addTo(map), favLayer = L.layerGroup().addTo(map), signLayer = L.layerGroup().addTo(map);
let trackLine = L.polyline([], { color: '#ff4d3a', weight: 4, dashArray: '6 8' }).addTo(map);

/* ---------- posición ---------- */
let me = null, last = null, meMk = null, accC = null, follow = true, watchId = null, firstFix = true;
const arrowSvg = '<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="13" fill="#fff"/><circle cx="15" cy="15" r="10" fill="#2563ff"/><path d="M15 7l5 12-5-3-5 3z" fill="#fff"/></svg>';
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
    meMk = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: '<div class="me">' + arrowSvg + '</div>', iconSize: [34, 34] }), zIndexOffset: 1000, interactive: false }).addTo(map);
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
/* centra el mapa dejando tu flecha donde mejor se ve: más abajo en vertical, a la derecha del panel en horizontal */
const isLand = () => innerWidth > innerHeight && innerHeight <= 560;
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
map.on('dragstart', () => { if (me) { follow = false; $('#recenter').classList.remove('hide'); } });
function recenter() { follow = true; $('#recenter').classList.add('hide'); if (me) followView(nav ? 17 : Math.max(map.getZoom(), 16)); else startWatch(); }
$('#recenter').onclick = recenter;
$('#locB').onclick = () => { startWatch(); recenter(); };

/* ---------- velocidad y límite ---------- */
let limit = null, limAt = null, limBusy = false, overSaid = 0;
function parseLimit(v) {
  if (!v) return null;
  const z = { 'ES:urban': 50, 'ES:rural': 90, 'ES:motorway': 120, 'ES:trunk': 100, 'ES:living_street': 20, 'ES:zone30': 30 };
  if (z[v]) return z[v];
  const n = parseInt(v, 10); if (isNaN(n)) return null;
  return /mph/.test(v) ? Math.round(n * 1.609) : n;
}
async function fetchLimit() {
  if (limBusy || !me) return;
  if (limAt && Date.now() - limAt.t < 15000 && hav(limAt, me) < 150) return;
  limBusy = true; limAt = { lat: me.lat, lng: me.lng, t: Date.now() };
  try {
    const q = `[out:json][timeout:8];way(around:18,${me.lat},${me.lng})["highway"]["maxspeed"];out tags 1;`;
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then(r => r.json());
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
  $('#speed').classList.toggle('hide', !show);
  $('#kmhV').textContent = kmh;
  const l = $('#lim'); l.classList.toggle('hide', !limit); l.textContent = limit || '';
  const over = limit && kmh > limit + 3;
  $('#kmh').classList.toggle('over', !!over);
  if (over && Date.now() - overSaid > 60000) { overSaid = Date.now(); speak('Atención, vas a ' + kmh + '. El límite es ' + limit); }
  if (!noFetch && kmh >= 15 && (!nav || nav.mode === 'car')) fetchLimit();
}

/* ---------- búsqueda ---------- */
let sTimer, sCtl;
const qEl = $('#q'), resEl = $('#results');
function distTo(p) { return me ? fmtDist(hav(me, p)) : ''; }
const icoPin = '<svg class="i" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
const icoClock = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const icoStar = '<svg class="i" viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
const icoHome = '<svg class="i" viewBox="0 0 24 24"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg>';
const icoWork = '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3"/></svg>';
const icoCar = '<svg class="i" viewBox="0 0 24 24"><path d="M5 16l1.5-6h11L19 16"/><rect x="3" y="12" width="18" height="6" rx="2"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/></svg>';
const icoBike = '<svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2 7"/></svg>';
const icoWalk = '<svg class="i" viewBox="0 0 24 24"><circle cx="13" cy="4.5" r="2"/><path d="M10 21l2-6-2-3 1-4 4 3 3 1M8 12l2-4"/></svg>';
const places = () => LS.get('places', []);
function savedRows() {
  const pl = places(), home = pl.find(p => p.kind === 'home'), work = pl.find(p => p.kind === 'work');
  const rows = [{ sec: 'Mis sitios' }];
  rows.push({ k: 'home', ico: icoHome, name: 'Casa', sub: home ? home.addr || 'Guardada' : 'Toca un lugar y guárdalo como Casa', p: home });
  rows.push({ k: 'work', ico: icoWork, name: 'Trabajo', sub: work ? work.addr || 'Guardado' : 'Toca un lugar y guárdalo como Trabajo', p: work });
  pl.filter(p => p.kind === 'parking').forEach(p => rows.push({ k: 'car', ico: icoCar, name: 'Mi coche', sub: 'Aparcado ' + new Date(p.t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), p }));
  pl.filter(p => p.kind === 'fav').forEach(p => rows.push({ k: 'fav', ico: icoStar, name: p.name, sub: p.addr || '', p }));
  const rc = LS.get('recent', []); if (rc.length) rows.push({ sec: 'Recientes' });
  rc.forEach(p => rows.push({ ico: icoClock, name: p.name, sub: p.addr || '', p }));
  return rows;
}
function renderRows(rows) {
  resEl.innerHTML = rows.map((r, i) => r.sec ? `<div class="rsec">${esc(r.sec)}</div>` : `<div class="rw"><button class="row" data-i="${i}"><span class="dot ${r.k ? 'k-' + r.k : ''}">${r.ico}</span><span style="flex:1"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span><span class="d">${r.p ? esc(distTo(r.p)) : ''}</span></button>${r.p ? `<button class="goB" data-g="${i}" aria-label="Ir ahora a ${esc(r.name)}"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg></button>` : ''}</div>`).join('') || '<div class="row"><small>Sin resultados</small></div>';
  resEl.classList.remove('hide');
  resEl.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const r = rows[+b.dataset.g]; closeResults(); addRecent(r.p); goNow(r.p); });
  resEl.querySelectorAll('.row[data-i]').forEach(b => b.onclick = () => {
    const r = rows[+b.dataset.i]; if (!r.p) { toast(r.sub); return; }
    closeResults(); showPlace(r.p);
  });
}
function closeResults() { resEl.classList.add('hide'); qEl.blur(); }
qEl.addEventListener('focus', () => { if (!qEl.value.trim()) renderRows(savedRows()); });
qEl.addEventListener('input', () => {
  const v = qEl.value.trim(); $('#qx').classList.toggle('hide', !v);
  clearTimeout(sTimer);
  if (v.length < 3) { renderRows(savedRows()); return; }
  sTimer = setTimeout(() => search(v), 550);
});
qEl.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(sTimer); search(qEl.value.trim()); } if (e.key === 'Escape') closeResults(); });
$('#qx').onclick = () => { qEl.value = ''; $('#qx').classList.add('hide'); renderRows(savedRows()); qEl.focus(); };
async function search(v) {
  if (!v) return;
  if (sCtl) sCtl.abort(); sCtl = new AbortController();
  const c = me || map.getCenter();
  let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&addressdetails=0&accept-language=es&q=${encodeURIComponent(v)}`;
  url += `&viewbox=${c.lng - 1.5},${c.lat + 1},${c.lng + 1.5},${c.lat - 1}`;
  try {
    const r = await fetch(url, { signal: sCtl.signal }).then(r => r.json());
    const rows = r.map(x => {
      const parts = x.display_name.split(', ');
      const p = { lat: +x.lat, lng: +x.lon, name: x.name || parts[0], addr: parts.slice(x.name ? 1 : 1, 4).join(', ') };
      return { k: 'pin', ico: icoPin, name: p.name, sub: p.addr, p };
    });
    if (me) rows.sort((a, b) => hav(me, a.p) - hav(me, b.p));
    renderRows(rows);
  } catch (e) { if (e.name !== 'AbortError') toast('Sin conexión para buscar'); }
}
/* accesos rápidos y búsqueda por categoría cerca de ti */
const CATS = [
  ['Gasolineras', '["amenity"="fuel"]', '<svg class="i" viewBox="0 0 24 24"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>'],
  ['Parking', '["amenity"="parking"]', '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M10 17V8h3a2.5 2.5 0 0 1 0 5h-3"/></svg>'],
  ['Cargadores', '["amenity"="charging_station"]', '<svg class="i" viewBox="0 0 24 24"><path d="M13 2 5 13h6l-1 9 8-11h-6z"/></svg>'],
  ['Restaurantes', '["amenity"="restaurant"]', '<svg class="i" viewBox="0 0 24 24"><path d="M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 22V2c-2 1-3 4-3 8h3"/></svg>'],
  ['Cafeterías', '["amenity"="cafe"]', '<svg class="i" viewBox="0 0 24 24"><path d="M4 8h13v5a6 6 0 0 1-12 0zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M7 2v3M11 2v3"/></svg>'],
  ['Farmacias', '["amenity"="pharmacy"]', '<svg class="i" viewBox="0 0 24 24"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>']
];
function renderChips() {
  const pl = places(), quick = [['Casa', icoHome, pl.find(p => p.kind === 'home')], ['Trabajo', icoWork, pl.find(p => p.kind === 'work')], ['Mi coche', icoCar, pl.find(p => p.kind === 'parking')]].filter(x => x[2]);
  $('#chips').innerHTML = quick.map((q, i) => `<button class="chip glass" data-q="${i}">${q[1]}${q[0]}</button>`).join('') + CATS.map((c, i) => `<button class="chip glass" data-c="${i}">${c[2]}${c[0]}</button>`).join('');
  $('#chips').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const q = quick[+b.dataset.q]; goNow(q[2], q[0] === 'Mi coche' ? 'foot' : undefined); });
  $('#chips').querySelectorAll('[data-c]').forEach(b => b.onclick = () => nearby(CATS[+b.dataset.c]));
}
async function nearby([name, sel]) {
  const c = me || map.getCenter();
  qEl.value = name; $('#qx').classList.remove('hide');
  resEl.innerHTML = '<div class="row"><span class="spin"></span><small>Buscando ' + esc(name.toLowerCase()) + ' cerca…</small></div>'; resEl.classList.remove('hide');
  try {
    const q = `[out:json][timeout:12];nwr${sel}(around:5000,${c.lat},${c.lng});out center 25;`;
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then(r => r.json());
    const rows = r.elements.map(e => {
      const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
      const addr = [t['addr:street'] && (t['addr:street'] + (t['addr:housenumber'] ? ' ' + t['addr:housenumber'] : '')), t['addr:city'], t.brand && t.brand !== t.name ? t.brand : ''].filter(Boolean).join(', ');
      return { k: 'pin', ico: CATS.find(x => x[0] === name)[2], name: t.name || t.brand || name.replace(/s$/, ''), sub: addr || t.opening_hours || '', p: { lat, lng, name: t.name || t.brand || name, addr } };
    }).filter(x => x.p.lat != null);
    rows.sort((a, b) => hav(c, a.p) - hav(c, b.p));
    renderRows(rows.slice(0, 15));
  } catch { resEl.innerHTML = '<div class="row"><small>Sin conexión</small></div>'; }
}
async function reverse(p) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es&lat=${p.lat}&lon=${p.lng}`).then(r => r.json());
    const parts = (r.display_name || '').split(', ');
    return { name: r.name || parts.slice(0, 2).join(', ') || 'Punto del mapa', addr: parts.slice(1, 4).join(', ') };
  } catch { return { name: 'Punto del mapa', addr: p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) }; }
}

/* ---------- hoja inferior ---------- */
const sheet = $('#sheet'), sheetC = $('#sheetC');
function openSheet(html) { sheetC.innerHTML = html; sheet.classList.remove('closed'); document.body.classList.add('sheetOn'); setTimeout(liftUi, 30); }
function closeSheet() { sheet.classList.add('closed'); document.body.classList.remove('sheetOn'); liftUi(); }
function liftUi() {
  document.body.classList.toggle('navOn', !!nav);
  const h = nav ? (isLand() ? 0 : $('#navBot').offsetHeight) : (sheet.classList.contains('closed') ? 0 : sheet.offsetHeight);
  const b = `calc(var(--bot) + ${Math.max(h, 0) + 24}px)`;
  $('#fabs').style.bottom = b; $('#speed').style.bottom = b;
  const away = !nav && h + 24 + 260 > innerHeight - 140 && !isLand();
  $('#fabs').classList.toggle('away', away); $('#speed').classList.toggle('away', away); $('#recenter').style.bottom = `calc(var(--bot) + ${h + 36}px)`;
}
$('#shX').onclick = () => { closeSheet(); clearPreview(); };
let sy = null;
sheet.addEventListener('touchstart', e => { sy = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
sheet.addEventListener('touchend', e => { if (sy != null && e.changedTouches[0].clientY - sy > 80) { closeSheet(); clearPreview(); } sy = null; });

/* ---------- lugar ---------- */
let place = null;
function clearPreview() { if (!nav) { pinLayer.clearLayers(); routeLayer.clearLayers(); place = null; } }
function addRecent(p) {
  const r = LS.get('recent', []).filter(x => hav(x, p) > 30); r.unshift({ lat: p.lat, lng: p.lng, name: p.name, addr: p.addr });
  LS.set('recent', r.slice(0, 8));
}
function showPlace(p) {
  place = p; pinLayer.clearLayers(); routeLayer.clearLayers();
  L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(pinLayer);
  map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); follow = false;
  addRecent(p);
  const pl = places(), is = k => pl.some(x => x.kind === k && hav(x, p) < 15);
  openSheet(`<h2>${esc(p.name)}</h2><p class="sub" style="margin-bottom:10px">${esc(p.addr || '')}</p>
  ${me ? `<div class="meta"><span class="mtag">${icoPin}${esc(distTo(p))}</span></div>` : ''}
  <div class="acts">
    <button class="btn pri big" id="pNow"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg>Ir ahora</button>
    <button class="btn ghost" id="pGo"><svg class="i" viewBox="0 0 24 24"><path d="M4 18c4 0 4-12 8-12s4 12 8 12"/></svg>Rutas</button>
  </div>
  <div class="qa">
    <button id="pFav" class="${is('fav') ? 'on' : ''}"><span>${icoStar}</span>Guardar</button>
    <button id="pHome" class="${is('home') ? 'on' : ''}"><span>${icoHome}</span>Casa</button>
    <button id="pWork" class="${is('work') ? 'on' : ''}"><span>${icoWork}</span>Trabajo</button>
    <button id="pShare"><span><svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 11 7.6-4M8.2 13l7.6 4"/></svg></span>Compartir</button>
  </div>`);
  $('#pGo').onclick = () => planRoute(p);
  $('#pNow').onclick = () => goNow(p);
  const save = kind => { let pl = places(); if (kind !== 'fav') pl = pl.filter(x => x.kind !== kind); pl.push({ ...p, kind, id: Date.now() }); LS.set('places', pl); drawFavs(); $(kind === 'home' ? '#pHome' : kind === 'work' ? '#pWork' : '#pFav').classList.add('on'); toast(kind === 'home' ? 'Guardado como Casa' : kind === 'work' ? 'Guardado como Trabajo' : 'Guardado en favoritos'); };
  $('#pFav').onclick = () => save('fav'); $('#pHome').onclick = () => save('home'); $('#pWork').onclick = () => save('work');
  $('#pShare').onclick = () => shareText(p.name, p.name + (p.addr ? ' — ' + p.addr : ''), osmLink(p));
}
map.on('contextmenu', async e => {
  if (nav) return;
  const p = { lat: e.latlng.lat, lng: e.latlng.lng, name: 'Punto del mapa', addr: '' };
  showPlace(p);
  const r = await reverse(p); if (place === p) { Object.assign(p, r); showPlace(p); }
});
map.on('click', () => { closeResults(); });
function drawFavs() {
  favLayer.clearLayers(); renderChips();
  places().forEach(p => {
    const lab = p.kind === 'parking' ? 'P' : p.kind === 'home' ? 'C' : p.kind === 'work' ? 'T' : '★';
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="pk">${lab}</div>`, iconSize: [32, 32] }) })
      .on('click', () => showPlace(p)).addTo(favLayer);
  });
}

/* ---------- rutas ---------- */
let plan = null;
const MODES = { car: ['Coche', icoCar], bike: ['Bici', icoBike], foot: ['A pie', icoWalk] };
async function getRoutes(from, to, mode) {
  const base = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  const ex = mode === 'car' && settings.tolls ? '&exclude=toll' : '';
  let r = await fetch(base + ex).then(r => r.json());
  if (r.code !== 'Ok' && ex) { toast('No se pudieron evitar los peajes en esta ruta'); r = await fetch(base).then(r => r.json()); }
  if (r.code !== 'Ok' || !r.routes.length) throw new Error('sin ruta');
  return r.routes;
}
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
  openSheet(`<h2>${esc(dest.name)}</h2><div class="load"><span class="spin"></span>Calculando la mejor ruta…</div>`);
  try { const rs = await getRoutes(me, dest, mode); startNav(rs[0], dest, mode, false); }
  catch { openSheet(`<h2>No hay ruta</h2><p class="sub">No se encontró camino o no hay conexión.</p><button class="btn" id="bk">Volver</button>`); $('#bk').onclick = () => showPlace(dest); }
}
async function planRoute(dest, mode) {
  if (!await ensureMe()) return;
  mode = mode || LS.get('mode', 'car'); LS.set('mode', mode);
  plan = { dest, mode, routes: [], sel: 0 };
  openSheet(`<div class="seg">${Object.entries(MODES).map(([k, [n, ic]]) => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${ic}${n}</button>`).join('')}</div><div class="skel"></div><div class="skel" style="opacity:.6"></div>`);
  bindModes();
  try { plan.routes = await getRoutes(me, dest, mode); }
  catch { openSheet(`<h2>No hay ruta</h2><p class="sub">No se encontró camino o no hay conexión.</p><button class="btn" id="bk">Volver</button>`); $('#bk').onclick = () => showPlace(dest); return; }
  if (plan.mode !== mode) return;
  renderPlan();
}
function bindModes() { sheetC.querySelectorAll('[data-m]').forEach(b => b.onclick = () => planRoute(plan.dest, b.dataset.m)); }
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
  map.fitBounds(main.getBounds(), isLand() ? { paddingTopLeft: [450, 40], paddingBottomRight: [40, 40], pitch: settings.d3 ? 30 : 0 } : { paddingTopLeft: [30, 110], paddingBottomRight: [30, sheet.offsetHeight + 30 || 340], pitch: settings.d3 ? 30 : 0 });
  const fast = Math.min(...plan.routes.map(r => r.duration));
  openSheet(`<div class="seg">${Object.entries(MODES).map(([k, [n, ic]]) => `<button data-m="${k}" class="${k === plan.mode ? 'on' : ''}">${ic}${n}</button>`).join('')}</div>
  <p class="sub" style="margin:-4px 2px 12px">Hacia <b style="color:var(--ink)">${esc(plan.dest.name)}</b></p>
  ${plan.routes.map((r, i) => `<button class="rt ${i === plan.sel ? 'on' : ''}" data-r="${i}"><span class="bar"></span><span style="flex:1"><b>${i === 0 ? 'Recomendada' : 'Alternativa ' + i}</b>${r.duration === fast ? '<span class="tag">Más rápida</span>' : ''}<br><small>${fmtDist(r.distance)} · llegada ${clock(new Date(Date.now() + r.duration * 1000))}</small></span><span style="text-align:right"><big>${fmtDur(r.duration)}</big>${r.duration > fast + 30 ? `<br><small>+${fmtDur(r.duration - fast)}</small>` : ''}</span></button>`).join('')}
  ${plan.mode === 'car' ? `<div class="card" style="margin-top:6px"><label class="chk">Evitar peajes<input type="checkbox" id="tolls" ${settings.tolls ? 'checked' : ''}></label></div>` : ''}
  <div class="acts stick"><button class="btn pri big" id="go"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg>Iniciar</button><button class="btn ghost" id="simB"><svg class="i" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>Simular</button></div>`);
  bindModes();
  sheetC.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { plan.sel = +b.dataset.r; renderPlan(); });
  const t = $('#tolls'); if (t) t.onchange = () => { settings.tolls = t.checked; saveSettings(); planRoute(plan.dest, plan.mode); };
  $('#go').onclick = () => startNav(plan.routes[plan.sel], plan.dest, plan.mode, false);
  $('#simB').onclick = () => startNav(plan.routes[plan.sel], plan.dest, plan.mode, true);
}

/* ---------- instrucciones en español ---------- */
const DIR = { left: 'a la izquierda', right: 'a la derecha', 'slight left': 'ligeramente a la izquierda', 'slight right': 'ligeramente a la derecha', 'sharp left': 'muy cerrado a la izquierda', 'sharp right': 'muy cerrado a la derecha', straight: 'recto', uturn: 'de sentido' };
const ANG = { left: -90, right: 90, 'slight left': -45, 'slight right': 45, 'sharp left': -135, 'sharp right': 135, straight: 0, uturn: 180 };
const ORD = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava'];
function instr(s) {
  const m = s.maneuver, t = m.type, mod = m.modifier || '', d = DIR[mod] || '', nm = s.name || s.ref || '', by = nm ? ' por ' + nm : '', to = nm ? ' hacia ' + nm : '';
  switch (t) {
    case 'depart': return 'Comienza la ruta' + by;
    case 'arrive': return 'Has llegado a tu destino';
    case 'roundabout': case 'rotary': return m.exit ? `En la rotonda, toma la ${ORD[m.exit] || m.exit + 'ª'} salida${to}` : 'Entra en la rotonda' + to;
    case 'exit roundabout': case 'exit rotary': return 'Sal de la rotonda' + to;
    case 'merge': return 'Incorpórate' + (d ? ' ' + d : '') + by;
    case 'on ramp': return 'Toma el acceso' + (d && mod !== 'straight' ? ' ' + d : '') + to;
    case 'off ramp': return 'Toma la salida' + (d && mod !== 'straight' ? ' ' + d : '') + to;
    case 'fork': return 'En la bifurcación, mantente ' + (mod.includes('left') ? 'a la izquierda' : mod.includes('right') ? 'a la derecha' : 'recto') + to;
    case 'end of road': return 'Al final de la vía, gira ' + (mod.includes('left') ? 'a la izquierda' : 'a la derecha') + by;
    case 'continue': case 'new name': return (mod === 'straight' || !d ? 'Continúa recto' : 'Continúa ' + d) + by;
    default:
      if (mod === 'uturn') return 'Haz un cambio de sentido' + by;
      if (mod === 'straight') return 'Sigue recto' + by;
      return 'Gira ' + d + by;
  }
}
function setIcon(s) {
  const el = $('#nIcon'), t = s.maneuver.type;
  if (t === 'arrive') { el.innerHTML = '<path d="M6 3v18M6 4h11l-2 4 2 4H6"/>'; el.style.transform = ''; el.style.fill = 'none'; el.style.stroke = '#fff'; el.style.strokeWidth = 2.2; return; }
  el.style.fill = '#fff'; el.style.stroke = 'none';
  if (t === 'roundabout' || t === 'rotary') { el.innerHTML = '<circle cx="12" cy="13" r="5" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M12 2 8 7h3v3h2V7h3z"/><path d="M12 18v4" stroke="#fff" stroke-width="2.5"/>'; el.style.transform = ''; return; }
  el.innerHTML = '<path d="M12 2 5 11h4v11h6V11h4z"/>';
  el.style.transform = `rotate(${ANG[s.maneuver.modifier] ?? 0}deg)`;
}

/* ---------- navegación ---------- */
let nav = null, sim = null;
function prep(r) {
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
function drawNav() {
  routeLayer.clearLayers(); pinLayer.clearLayers();
  const ll = nav.c.map(p => [p.lat, p.lng]);
  L.polyline(ll, { color: '#0b3fa8', weight: 12, opacity: .9 }).addTo(routeLayer);
  L.polyline(ll, { color: "#2563ff", weight: 8 }).addTo(routeLayer);
  L.marker([nav.dest.lat, nav.dest.lng], { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(pinLayer);
}
function startNav(route, dest, mode, simulate) {
  nav = Object.assign(prep(route), { dest, mode, start: Date.now() });
  closeSheet(); drawNav();
  $('#top').classList.add('hide'); $('#navTop').classList.remove('hide'); $('#navBot').classList.remove('hide');
  follow = true; $('#recenter').classList.add('hide'); liftUi(); setVoiceBtn();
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
  $('#navTop').classList.add('hide'); $('#navBot').classList.add('hide'); signLayer.clearLayers(); $('#top').classList.remove('hide');
  routeLayer.clearLayers(); pinLayer.clearLayers(); liftUi();
  map.m.easeTo({ bearing: 0, pitch: settings.d3 ? 45 : 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 800 });
  if (msg) toast(msg);
}
$('#nEnd').onclick = () => stopNav('Navegación terminada');
function arrive() { speak('Has llegado a tu destino. ' + (nav.dest.name && nav.dest.name !== 'Punto del mapa' ? nav.dest.name : ''), true); const d = nav.dest; stopNav('Has llegado a ' + d.name); }
async function reroute() {
  const N = nav; N.lastRe = Date.now(); N.off = 0; speak('Recalculando ruta', true);
  $('#nText').textContent = 'Recalculando…';
  try { const rs = await getRoutes(me, N.dest, N.mode); if (nav !== N) return; Object.assign(nav, prep(rs[0])); nav.signs = []; nav.signsTo = null; drawNav(); fetchSigns(0); }
  catch { toast('No se pudo recalcular. Sigue hacia el destino.'); }
}
function navUpdate() {
  const N = nav; if (!N || !me) return;
  let best = { d: 1e12, i: 0, t: 0 };
  const scan = (a, b) => { for (let i = a; i < b; i++) { const q = projSeg(me, N.c[i], N.c[i + 1]); if (q.d < best.d) best = { d: q.d, i, t: q.t }; } };
  scan(Math.max(0, N.seg - 10), Math.min(N.c.length - 1, N.seg + 400));
  if (best.d > 60) scan(0, N.c.length - 1);
  N.seg = best.i;
  const done = N.cum[best.i] + (N.cum[best.i + 1] - N.cum[best.i] || 0) * best.t, left = Math.max(0, N.total - done);
  if (left < 25 || hav(me, N.dest) < 20) return arrive();
  const tol = Math.max(40, me.acc * 1.2);
  if (best.d > tol) { if (++N.off >= 3 && Date.now() - N.lastRe > 8000) { reroute(); return; } } else N.off = 0;
  let k = N.steps.findIndex(s => s.at > done + 3); if (k < 0) k = N.steps.length - 1;
  const s = N.steps[k], dist = Math.max(0, s.at - done), nx = N.steps[k + 1];
  setIcon(s); $('#nDist').textContent = fmtDist(dist); $('#nText').textContent = s.text;
  const nn = $('#nNext');
  if (nx && nx.at - s.at < 400 && nx.maneuver.type !== 'arrive') { nn.classList.remove('hide'); nn.innerHTML = `<svg class="i" viewBox="0 0 24 24" style="transform:rotate(${ANG[nx.maneuver.modifier] ?? 0}deg)"><path d="M12 4v16M6 10l6-6 6 6"/></svg>Después: ${esc(lower(nx.text))}`; }
  else nn.classList.add('hide');
  $('#nProg').style.width = Math.min(100, done / N.total * 100).toFixed(1) + '%';
  signsUpdate(done);
  const th = N.mode === 'car' ? [1000, 300, 45] : N.mode === 'bike' ? [250, 80, 20] : [120, 40, 12];
  const said = N.said[k] = N.said[k] || [];
  for (const t of th) {
    if (dist <= t && !said.includes(t)) {
      th.filter(x => x >= t).forEach(x => said.push(x));
      if (dist > t * 0.4 || t === th[2]) speak(t === th[2] ? 'Ahora, ' + lower(s.text) : `En ${fmtVoice(dist)}, ${lower(s.text)}` + (nx && nx.at - s.at < 150 && nx.maneuver.type !== 'arrive' ? ', y después, ' + lower(nx.text) : ''), t === th[2]);
      break;
    }
  }
  const remT = N.r.duration * (left / N.total);
  $('#nEta').textContent = clock(new Date(Date.now() + remT * 1000));
  $('#nRem').textContent = fmtDur(remT) + ' · ' + fmtDist(left);
}
/* señales de tráfico en la ruta (datos OpenStreetMap) */
const SIGN = {
  signals: ['Semáforo', '#12b76a', '<rect x="8" y="2" width="8" height="20" rx="3"/><circle cx="12" cy="7" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="17" r="1.6"/>', 150, 'signals'],
  stop: ['Stop', '#e3241b', '<path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z"/>', 120, 'stop'],
  give_way: ['Ceda el paso', '#e3241b', '<path d="M3 4h18L12 20z"/>', 120, 'stop'],
  camera: ['Radar fijo', '#6b3df5', '<rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="12" cy="13" r="3.5"/>', 500, 'camera'],
  rail: ['Paso a nivel', '#f08c00', '<path d="M5 5l14 14M19 5 5 19"/>', 300, 'rail'],
  crossing: ['Paso de peatones', '#2563ff', '<path d="M4 20h16M6 20l2-16M18 20 16 4M7 14h10M7.5 9h9"/>', 70, 'crossing']
};
function signType(t) {
  if (t.railway === 'level_crossing') return 'rail';
  return { traffic_signals: 'signals', stop: 'stop', give_way: 'give_way', speed_camera: 'camera', crossing: 'crossing' }[t.highway];
}
async function fetchSigns(from) {
  const N = nav; if (!N || N.mode === 'foot' || N.signBusy) return;
  N.signs = N.signs || []; N.signBusy = true;
  const to = from + 12000, pts = []; let i0 = -1, i1 = 0, lastP = null;
  for (let i = 0; i < N.c.length; i++) {
    if (N.cum[i] < from - 200) continue; if (N.cum[i] > to) break;
    if (i0 < 0) i0 = i; i1 = i;
    if (!lastP || hav(lastP, N.c[i]) > 60) { pts.push(N.c[i]); lastP = N.c[i]; }
  }
  if (i0 < 0 || pts.length < 2) { N.signsTo = 1e12; N.signBusy = false; return; }
  const line = pts.slice(0, 300).map(p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(',');
  const q = `[out:json][timeout:20];(node(around:14,${line})["highway"~"^(traffic_signals|stop|give_way|speed_camera|crossing)$"];node(around:14,${line})["railway"="level_crossing"];);out;`;
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then(r => r.json());
    if (nav !== N) return;
    r.elements.forEach(e => {
      const type = signType(e.tags || {}); if (!type || N.signs.some(x => x.id === e.id)) return;
      const p = { lat: e.lat, lng: e.lon }; let best = { d: 1e12, i: 0, t: 0 };
      for (let i = Math.max(0, i0 - 1); i < Math.min(N.c.length - 1, i1 + 1); i++) { const q = projSeg(p, N.c[i], N.c[i + 1]); if (q.d < best.d) best = { d: q.d, i, t: q.t }; }
      if (best.d > (type === 'stop' || type === 'give_way' ? 8 : 15)) return;
      const at = N.cum[best.i] + (N.cum[best.i + 1] - N.cum[best.i]) * best.t;
      if (N.signs.some(x => x.type === type && Math.abs(x.at - at) < 40)) return;
      N.signs.push({ id: e.id, type, at, lat: p.lat, lng: p.lng, max: parseLimit(e.tags.maxspeed), said: false });
    });
    N.signs.sort((a, b) => a.at - b.at);
    N.signsTo = to;
    signLayer.clearLayers();
    N.signs.forEach(x => { if (!settings.signs[SIGN[x.type][4]]) return; const [, col, ic] = SIGN[x.type];
      L.marker([x.lat, x.lng], { interactive: false, icon: L.divIcon({ className: '', html: `<div class="rmk" style="background:${col};width:26px;height:26px;border-radius:8px"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff;width:15px;height:15px">${ic}</svg></div>`, iconSize: [26, 26] }) }).addTo(signLayer); });
  } catch { N.signsTo = Math.max(N.signsTo || 0, from + 2000); }
  finally { N.signBusy = false; }
}
function signsUpdate(done) {
  const N = nav; if (!N || !N.signs) return;
  if (N.signsTo != null && done > N.signsTo - 3000) fetchSigns(done);
  const pill = $('#signP'); let shown = false;
  for (const x of N.signs) {
    const dist = x.at - done; if (dist < -5) continue; if (dist > 600) break;
    const [name, col, ic, th, key] = SIGN[x.type]; if (!settings.signs[key]) continue;
    if (!shown && dist <= 400) { shown = true; pill.classList.remove('hide'); pill.innerHTML = `<span class="sg" style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff;width:16px;height:16px">${ic}</svg></span>${name} · ${fmtDist(Math.max(dist, 0))}`; }
    if (!x.said && dist <= th) {
      x.said = true;
      const txt = x.type === 'crossing' ? 'Paso de peatones' : x.type === 'camera' ? `Radar fijo a ${fmtVoice(dist)}` + (x.max ? ', límite ' + x.max : '') : `${name} a ${fmtVoice(dist)}`;
      speak(txt);
    }
  }
  if (!shown) pill.classList.add('hide');
}
function setVoiceBtn() {
  $('#nVoice').innerHTML = settings.voice
    ? '<svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>'
    : '<svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>';
}
$('#nVoice').onclick = () => { settings.voice = !settings.voice; saveSettings(); setVoiceBtn(); toast(settings.voice ? 'Voz activada' : 'Voz silenciada'); };
$('#nShare').onclick = () => {
  if (!nav || !me) return;
  const remT = nav.r.duration * (Math.max(0, nav.total - (nav.cum[nav.seg] || 0)) / nav.total);
  shareText('Mi llegada', `Voy de camino a ${nav.dest.name}. Llego sobre las ${clock(new Date(Date.now() + remT * 1000))}. Mi posición:`, osmLink(me));
};
/* simulación: recorre la ruta para probar sin moverse */
function startSim() {
  const v = nav.mode === 'car' ? 14 : nav.mode === 'bike' ? 5 : 1.5; let pos = 0;
  if (sim) clearInterval(sim.t);
  sim = { t: setInterval(() => {
    if (!nav) { clearInterval(sim.t); sim = null; return; }
    pos += v; const c = nav.c, cum = nav.cum; let i = cum.findIndex(x => x > pos); if (i < 1) i = c.length - 1;
    const a = c[i - 1], b = c[i], f = Math.min(1, (pos - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1));
    const p = { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
    onPos({ coords: { latitude: p.lat, longitude: p.lng, accuracy: 5, speed: v, heading: bearing(a, b) }, timestamp: Date.now() });
  }, 1000) };
  toast('Simulación: el GPS recorre la ruta solo');
}

/* ---------- avisos tipo comunidad ---------- */
const REP = {
  police: ['Policía', '#1f6bff', '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>', 0],
  camera: ['Radar', '#6b3df5', '<rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>', 1],
  accident: ['Accidente', '#e3241b', '<path d="M5 16l1.5-6h11L19 16"/><rect x="3" y="12" width="18" height="6" rx="2"/><path d="M12 2v4M7 4l2 2M17 4l-2 2"/>', 0],
  works: ['Obras', '#f08c00', '<path d="M12 3 5 21h14z"/><path d="M8.5 13h7M7 17h10"/>', 0],
  jam: ['Atasco', '#c2185b', '<path d="M4 8h16M4 12h16M4 16h16"/>', 0],
  hazard: ['Peligro', '#d4a000', '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>', 0]
};
const reps = () => LS.get('reports', []).filter(r => REP[r.type] && (REP[r.type][3] || Date.now() - r.t < 3 * 3600e3));
function drawReps() {
  repLayer.clearLayers();
  reps().forEach(r => {
    const [n, col, ic] = REP[r.type];
    L.marker([r.lat, r.lng], { icon: L.divIcon({ className: '', html: `<div class="rmk" style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff">${ic}</svg></div>`, iconSize: [34, 34] }) })
      .bindPopup(`<b>${n}</b><br><small>Avisado ${new Date(r.t).toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</small><br><button data-del="${r.id}">Ya no está</button>`)
      .addTo(repLayer);
  });
}
map.on('popupopen', e => { const b = e.popup.getElement().querySelector('[data-del]'); if (b) b.onclick = () => { LS.set('reports', reps().filter(r => String(r.id) !== b.dataset.del)); map.closePopup(); drawReps(); }; });
$('#repB').onclick = () => {
  openSheet(`<h2>¿Qué hay en la carretera?</h2><p class="sub">Se marca en tu posición actual y te avisará al acercarte.</p>
  <div class="grid">${Object.entries(REP).map(([k, [n, col, ic]]) => `<button class="rp" data-k="${k}"><span style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff">${ic}</svg></span>${n}</button>`).join('')}</div>`);
  sheetC.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    const c = me || map.getCenter();
    const all = reps(); all.push({ id: Date.now(), type: b.dataset.k, lat: c.lat, lng: c.lng, t: Date.now() }); LS.set('reports', all);
    drawReps(); closeSheet(); toast(REP[b.dataset.k][0] + ' marcado' + (me ? '' : ' en el centro del mapa'));
  });
};
const alerted = new Set();
function checkReports() {
  if (!me || (me.speed || 0) < 3) return;
  reps().forEach(r => {
    const d = hav(me, r); if (d > 500 || alerted.has(r.id)) return;
    if (me.heading != null) { let diff = Math.abs(bearing(me, r) - me.heading); diff = Math.min(diff, 360 - diff); if (diff > 60) return; }
    alerted.add(r.id); const n = REP[r.type][0];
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
$('#menuB').onclick = () => { closeResults(); menu(); };
function menu() {
  const pk = places().find(p => p.kind === 'parking');
  const icoRec = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/></svg>';
  openSheet(`<div class="brand"><img src="icon-192.png" alt=""><div><h2>RutaViva</h2><p>Tu navegador sin anuncios ni rastreo</p></div></div>
  <div class="sec">Accesos rápidos</div>
  <div class="tiles">
    <button class="tile" id="mPark"><span class="ti">${icoCar}</span><span>Aparqué aquí<small>${pk ? 'Guardado ' + new Date(pk.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : 'Guardar sitio'}</small></span></button>
    <button class="tile rec ${rec.on ? 'on' : ''}" id="mRec"><span class="ti">${icoRec}</span><span>${rec.on ? 'Parar' : 'Grabar'}<small>${rec.pts.length ? fmtDist(trackLen()) : 'Recorrido GPX'}</small></span></button>
    ${pk ? `<button class="tile" id="mCar"><span class="ti" style="background:var(--green)">${icoWalk}</span><span>Mi coche<small>Volver a pie</small></span></button>` : `<button class="tile rp2" id="mRepT"><span class="ti"><svg class="i" viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/></svg></span><span>Avisar<small>En la carretera</small></span></button>`}
  </div>
  ${rec.pts.length ? '<div class="acts" style="margin-top:10px"><button class="btn" id="mGpx">Exportar GPX</button><button class="btn" id="mClr">Borrar grabación</button></div>' : ''}
  <div class="sec">Mis sitios</div><div class="card" id="mList"></div>
  <div class="sec">Voz</div>
  <div class="card">
  <label class="chk">Guía por voz<input type="checkbox" id="sVoice" ${settings.voice ? 'checked' : ''}></label>
  ${esVoices().length > 1 && !P.TextToSpeech ? `<label class="chk">Voz<select id="sVname">${esVoices().map(v => `<option ${v.name === settings.voiceName ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}
  <label class="chk">Velocidad de la voz<select id="sRate">${[[0.85, 'Lenta'], [1, 'Normal'], [1.2, 'Rápida']].map(([v, n]) => `<option value="${v}" ${settings.rate == v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  </div>
  <div class="acts" style="margin:10px 0 0"><button class="btn" id="sTest"><svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>Probar voz</button></div>
  <div class="sec">Avisar por voz de</div>
  <div class="card">${[['signals', 'Semáforos'], ['stop', 'Stop y ceda el paso'], ['camera', 'Radares fijos'], ['rail', 'Pasos a nivel'], ['crossing', 'Pasos de peatones']].map(([k, n]) => `<label class="chk">${n}<input type="checkbox" data-sg="${k}" ${settings.signs[k] ? 'checked' : ''}></label>`).join('')}
  <label class="chk">Cambios de límite de velocidad<input type="checkbox" id="sLim" ${settings.limitVoice ? 'checked' : ''}></label></div>
  <div class="sec">Rutas</div>
  <div class="card"><label class="chk">Evitar peajes<input type="checkbox" id="sToll" ${settings.tolls ? 'checked' : ''}></label></div>
  <div class="acts" style="margin-top:10px"><button class="btn" id="mRep">Borrar mis avisos</button></div>
  <p class="sub" style="margin-top:16px;font-size:13px">Datos © colaboradores de OpenStreetMap. Rutas OSRM. Sin anuncios y sin rastreo: todo se guarda solo en tu teléfono.</p>`);
  const pl = places().filter(p => p.kind !== 'parking');
  $('#mList').innerHTML = pl.length ? pl.map((p, i) => `<div class="row"><span class="dot k-${p.kind}">${p.kind === 'home' ? icoHome : p.kind === 'work' ? icoWork : icoStar}</span><span style="flex:1"><b>${esc(p.kind === 'home' ? 'Casa' : p.kind === 'work' ? 'Trabajo' : p.name)}</b><small>${esc(p.addr || '')}</small></span><button class="ib" data-go="${i}" aria-label="Ir"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg></button><button class="ib" data-rm="${i}" aria-label="Quitar"><svg class="i" viewBox="0 0 24 24"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/></svg></button></div>`).join('') : '<p class="sub" style="margin:0;padding:14px 0">Busca un lugar y pulsa Guardar, Casa o Trabajo.</p>';
  sheetC.querySelectorAll('[data-go]').forEach(b => b.onclick = () => planRoute(pl[+b.dataset.go]));
  sheetC.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const x = pl[+b.dataset.rm]; LS.set('places', places().filter(p => p.id !== x.id)); drawFavs(); menu(); });
  $('#mPark').onclick = () => {
    if (!me) { startWatch(); toast('Esperando GPS…'); return; }
    LS.set('places', places().filter(p => p.kind !== 'parking').concat({ id: Date.now(), kind: 'parking', name: 'Mi coche', addr: '', lat: me.lat, lng: me.lng, t: Date.now() }));
    drawFavs(); toast('Aparcamiento guardado'); menu();
  };
  if (pk) $('#mCar').onclick = () => planRoute(pk, 'foot');
  const rt = $('#mRepT'); if (rt) rt.onclick = () => $('#repB').onclick();
  $('#mRec').onclick = () => { rec.on = !rec.on; if (rec.on) startWatch(); LS.set('rec', rec); toast(rec.on ? 'Grabando recorrido' : 'Grabación parada'); menu(); };
  const g = $('#mGpx'); if (g) g.onclick = exportGPX;
  const cl = $('#mClr'); if (cl) cl.onclick = () => { rec.pts = []; rec.on = false; LS.set('rec', rec); trackLine.setLatLngs([]); menu(); };
  $('#sVoice').onchange = e => { settings.voice = e.target.checked; saveSettings(); if (settings.voice) speak('Guía por voz activada'); };
  $('#sToll').onchange = e => { settings.tolls = e.target.checked; saveSettings(); };
  const vn = $('#sVname'); if (vn) vn.onchange = () => { settings.voiceName = vn.value; saveSettings(); speak('Hola, esta es mi voz', true); };
  $('#sRate').onchange = e => { settings.rate = +e.target.value; saveSettings(); speak('En 300 metros, gira a la derecha', true); };
  $('#sTest').onclick = () => speak('En 300 metros, en la rotonda, toma la segunda salida. Semáforo a 150 metros.', true);
  $('#sLim').onchange = e => { settings.limitVoice = e.target.checked; saveSettings(); };
  sheetC.querySelectorAll('[data-sg]').forEach(c => c.onchange = () => { settings.signs[c.dataset.sg] = c.checked; saveSettings(); });
  $('#mRep').onclick = () => { LS.set('reports', []); drawReps(); toast('Avisos borrados'); };
}
$('#layB').onclick = () => {
  const opt = { auto: ['Automático', 'linear-gradient(135deg,#eef1f4 50%,#232a35 50%)'], normal: ['Callejero', 'linear-gradient(160deg,#f1efe9 30%,#fff 30% 36%,#cde6c4 36% 60%,#fff 60% 64%,#f1efe9 64%)'],
    oscuro: ['Oscuro', 'linear-gradient(160deg,#1d232b 30%,#3a4352 30% 36%,#243328 36% 60%,#3a4352 60% 64%,#1d232b 64%)'], satelite: ['Satélite', 'radial-gradient(circle at 30% 35%,#5f7a45,transparent 45%),radial-gradient(circle at 75% 70%,#8a7d5a,transparent 40%),#3e5236'] };
  openSheet(`<h2>Tipo de mapa</h2><div class="styles">${Object.entries(opt).map(([k, [n, bg]]) => `<button class="sty ${settings.style === k ? 'on' : ''}" data-s="${k}"><i style="background:${bg}"></i>${n}</button>`).join('')}</div>
  <div class="card" style="margin-top:18px"><label class="chk">Edificios en 3D<input type="checkbox" id="s3d" ${settings.d3 ? 'checked' : ''}></label></div>`);
  sheetC.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { settings.style = b.dataset.s; saveSettings(); applyStyle(); sheetC.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b)); setTimeout(closeSheet, 250); });
  $('#s3d').onchange = e => set3D(e.target.checked);
};

/* ---------- arranque ---------- */
drawFavs(); drawReps(); liftUi();
$('#d3B').classList.toggle('on', !!settings.d3);
/* vista de demostración para las capturas automáticas: index.html#demo3d o #demoland */
map.m.on('error', e => console.log('RVMAPERR ' + (e.error && e.error.message || e.error || '') + ' ' + (e.sourceId || '')));
if (/^#demo/.test(location.hash)) { map.m.on('idle', () => console.log('RVIDLE layers=' + map.m.getStyle().layers.length + ' rendered=' + map.m.queryRenderedFeatures().length + ' pitch=' + map.m.getPitch())); }
if (location.hash === '#demo2d') { settings.d3 = false; firstFix = false; map.m.jumpTo({ center: [-3.7038, 40.4168], zoom: 16.6 }); } else
if (/^#demo/.test(location.hash)) { settings.d3 = true; firstFix = false; map.m.jumpTo({ center: [-3.7038, 40.4168], zoom: 16.6, pitch: 58, bearing: 28 }); $('#d3B').classList.add('on'); }
$('#d3B').onclick = () => { set3D(!settings.d3); toast(settings.d3 ? 'Edificios en 3D activados' : 'Mapa en 2D'); };
startWatch();
if (rec.on) toast('Grabación de recorrido activa');
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('resize', () => { liftUi(); map.invalidateSize(); if (follow && me) followView(map.getZoom()); });
}
