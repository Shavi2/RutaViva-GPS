/* Interfaz: todo el HTML, las clases y los estilos de la pantalla. Nunca llama a la red. */
import { ANG } from './texto.js';

/* ---------- utilidades ---------- */
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* horizontal en pantalla baja: el panel va a la izquierda */
export const isLand = () => innerWidth > innerHeight && innerHeight <= 560;

/* móviles con poca memoria: sin desenfoque de cristal (P2-17) */
if (navigator.deviceMemory && navigator.deviceMemory <= 2) document.body.classList.add('lite');

/* tema de la interfaz: true oscuro, false claro, null el del teléfono (satélite) */
export function setTheme(oscuro) {
  const r = document.documentElement; if (oscuro == null) delete r.dataset.tema; else r.dataset.tema = oscuro ? 'oscuro' : 'claro';
  const c = oscuro === false ? '#e9edf1' : '#0f1a30', m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; return c; // color de las barras del teléfono
}
/* con el vehículo en 3D, el marcador de flecha queda transparente (sigue marcando la posición) */
export const vehicle3D = on => document.body.classList.toggle('v3d', !!on);

let toastT;
export function toast(t, ms = 2600) {
  const e = $('#toast'); e.textContent = t; placeToast(e); e.style.opacity = 1;
  clearTimeout(toastT); toastT = setTimeout(() => e.style.opacity = 0, ms);
}
/* en navegación el aviso no tapa "Después…" ni la señal: va bajo la tira (vertical) o en el centro del mapa (horizontal) */
function placeToast(e) {
  e.style.top = e.style.left = e.style.maxWidth = '';
  if (!navState) return;
  const r = $('#navTop').getBoundingClientRect();
  if (isLand()) { e.style.left = `${(r.right + innerWidth) / 2}px`; e.style.maxWidth = `${Math.max(160, innerWidth - r.right - 24)}px`; }
  else e.style.top = `${Math.round(r.bottom + 10)}px`;
}

/* capa de error a pantalla completa (p. ej. sin WebGL 2): el mapa no puede arrancar */
export function showFatal(text) {
  let f = $('#fatal');
  if (!f) { f = document.createElement('div'); f.id = 'fatal'; f.setAttribute('role', 'alertdialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-labelledby', 'fatalT'); f.setAttribute('aria-describedby', 'fatalM'); document.body.appendChild(f); }
  f.innerHTML = `<div class="fx"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/></svg></div>
  <h1 id="fatalT" tabindex="-1">No se puede mostrar el mapa</h1><p id="fatalM">${esc(text)}</p>
  <button class="btn big" id="fatalR">Reintentar</button>`;
  $('#fatalR').onclick = () => location.reload();
  for (const id of ['top', 'fabs', 'sheet', 'navTop', 'navBot', 'speed', 'recenter']) { const el = document.getElementById(id); if (el) el.setAttribute('aria-hidden', 'true'); }
  $('#fatalT').focus();
}

/* ---------- iconos ---------- */
const icoPin = '<svg class="i" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
const icoClock = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const icoStar = '<svg class="i" viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
const icoHome = '<svg class="i" viewBox="0 0 24 24"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg>';
const icoWork = '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3"/></svg>';
const icoCar = '<svg class="i" viewBox="0 0 24 24"><path d="M5 16l1.5-6h11L19 16"/><rect x="3" y="12" width="18" height="6" rx="2"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/></svg>';
const icoBike = '<svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2 7"/></svg>';
const icoWalk = '<svg class="i" viewBox="0 0 24 24"><circle cx="13" cy="4.5" r="2"/><path d="M10 21l2-6-2-3 1-4 4 3 3 1M8 12l2-4"/></svg>';
/* iconos de las categorías, en el mismo orden que CATS de app.js */
const CAT_ICO = [
  '<svg class="i" viewBox="0 0 24 24"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>',
  '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M10 17V8h3a2.5 2.5 0 0 1 0 5h-3"/></svg>',
  '<svg class="i" viewBox="0 0 24 24"><path d="M13 2 5 13h6l-1 9 8-11h-6z"/></svg>',
  '<svg class="i" viewBox="0 0 24 24"><path d="M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 22V2c-2 1-3 4-3 8h3"/></svg>',
  '<svg class="i" viewBox="0 0 24 24"><path d="M4 8h13v5a6 6 0 0 1-12 0zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M7 2v3M11 2v3"/></svg>',
  '<svg class="i" viewBox="0 0 24 24"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>'
];
const ICO = { pin: icoPin, clock: icoClock, star: icoStar, home: icoHome, work: icoWork, car: icoCar };
const ico = k => /^cat:/.test(k) ? CAT_ICO[+k.slice(4)] : ICO[k];
const MODES = { car: ['Coche', icoCar], bike: ['Bici', icoBike], foot: ['A pie', icoWalk] };
const arrowSvg = '<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="13" fill="#fff"/><circle cx="15" cy="15" r="10" fill="#2563ff"/><path d="M15 7l5 12-5-3-5 3z" fill="#fff"/></svg>';

/* visual de las señales de tráfico y de los avisos */
export const SIGN_VIS = {
  signals: { name: 'Semáforo', color: '#12b76a', svg: '<rect x="8" y="2" width="8" height="20" rx="3"/><circle cx="12" cy="7" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="17" r="1.6"/>' },
  stop: { name: 'Stop', color: '#e3241b', svg: '<path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z"/>' },
  give_way: { name: 'Ceda el paso', color: '#e3241b', svg: '<path d="M3 4h18L12 20z"/>' },
  camera: { name: 'Radar fijo', color: '#6b3df5', svg: '<rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="12" cy="13" r="3.5"/>' },
  rail: { name: 'Paso a nivel', color: '#f08c00', svg: '<path d="M5 5l14 14M19 5 5 19"/>' },
  crossing: { name: 'Paso de peatones', color: '#2563ff', svg: '<path d="M4 20h16M6 20l2-16M18 20 16 4M7 14h10M7.5 9h9"/>' }
};
export const REP_VIS = {
  police: { name: 'Policía', color: '#1f6bff', svg: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>' },
  camera: { name: 'Radar', color: '#6b3df5', svg: '<rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>' },
  accident: { name: 'Accidente', color: '#e3241b', svg: '<path d="M5 16l1.5-6h11L19 16"/><rect x="3" y="12" width="18" height="6" rx="2"/><path d="M12 2v4M7 4l2 2M17 4l-2 2"/>' },
  works: { name: 'Obras', color: '#f08c00', svg: '<path d="M12 3 5 21h14z"/><path d="M8.5 13h7M7 17h10"/>' },
  jam: { name: 'Atasco', color: '#c2185b', svg: '<path d="M4 8h16M4 12h16M4 16h16"/>' },
  hazard: { name: 'Peligro', color: '#d4a000', svg: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>' }
};

/* ---------- hoja inferior y botones flotantes ---------- */
const sheet = $('#sheet'), sheetC = $('#sheetC'), qEl = $('#q'), resEl = $('#results');
/* copia del estado de navegación de app.js: SOLO la cambia showNav() */
let navState = false;
let sheetOpener = null;   // botón que abrió la hoja: recibe el foco al cerrarla
function openSheet(html, label) {
  const wasClosed = sheet.classList.contains('closed'), hadFocus = sheet.contains(document.activeElement);
  if (wasClosed) sheetOpener = document.activeElement;
  sheetC.innerHTML = html; sheet.classList.remove('closed'); document.body.classList.add('sheetOn');
  const h2 = sheetC.querySelector('h2');
  if (h2) { h2.id = 'sheetT'; h2.tabIndex = -1; sheet.setAttribute('aria-labelledby', 'sheetT'); sheet.removeAttribute('aria-label'); }
  else { sheet.removeAttribute('aria-labelledby'); sheet.setAttribute('aria-label', label || 'Panel'); }
  $('#shX').classList.toggle('hide', !!sheetC.querySelector('#cx'));   // la hoja de rutas trae su propio cerrar (#cx)
  if (wasClosed || hadFocus) (h2 || sheet).focus({ preventScroll: true });   // el foco entra en la hoja (y no se pierde al redibujarla)
  liftUi(); setTimeout(() => liftUi(), 30);
}
export function closeSheet() {
  const had = sheet.contains(document.activeElement);
  sheet.classList.add('closed'); document.body.classList.remove('sheetOn'); liftUi();
  if (had) { if (sheetOpener && sheetOpener.isConnected && sheetOpener !== document.body && sheetOpener.offsetParent) sheetOpener.focus({ preventScroll: true }); else document.activeElement.blur(); }
  sheetOpener = null;
}
/* Atribución del mapa. Con el satélite de Esri (decisión 2) va SIEMPRE desplegada; con OpenFreeMap puede plegarse a ⓘ.
   Va abajo a la derecha, justo encima de la hoja o del panel de navegación, y los botones flotantes suben por encima de ella. */
let attrObs = null, attrRaf = 0;
const isEsri = ab => /Esri/.test(ab.textContent);
function watchAttrib(ab) {
  if (attrObs) return;
  /* MapLibre la pliega al arrastrar el mapa y cambia el texto al cambiar de estilo: se vuelve a colocar todo */
  attrObs = new MutationObserver(() => { cancelAnimationFrame(attrRaf); attrRaf = requestAnimationFrame(() => liftUi()); });
  attrObs.observe(ab, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true });
}
/* sube los botones flotantes y la atribución por encima de la hoja o del panel de navegación.
   navOn es opcional: por defecto se usa el estado que fijó showNav() (no lo cambia) */
export function liftUi(navOn = navState) {
  const nav = !!navOn, land = isLand(), open = !sheet.classList.contains('closed');
  document.body.classList.toggle('navOn', nav);
  /* en horizontal la hoja y el panel van a la izquierda: no hace falta subir nada */
  const h = land ? (nav ? 8 : 0) : nav ? $('#navBot').offsetHeight : open ? sheet.offsetHeight : 0;
  const attr = document.querySelector('.maplibregl-ctrl-bottom-right'), ab = document.querySelector('.maplibregl-ctrl-attrib');
  let aH = 34, wide = false;   // ⓘ plegada: 24 px + 10 de margen
  if (attr && ab) {
    watchAttrib(ab);
    attr.style.bottom = `calc(var(--bot) + ${h}px)`;
    /* en horizontal no puede pasar por debajo del panel izquierdo (hoja o navegación) */
    const left = land ? (nav ? $('#navBot') : open ? sheet : null) : null, lr = left ? left.getBoundingClientRect().right : 0;
    ab.style.maxWidth = `${Math.max(160, innerWidth - lr - 66)}px`;   // 10+10 de márgenes y 36 de relleno
    const show = ab.classList.contains('maplibregl-compact-show');
    if (isEsri(ab)) { if (!show) ab.classList.add('maplibregl-compact-show'); }
    else if (show && (nav || open || ab.offsetHeight > 34)) ab.classList.remove('maplibregl-compact-show');
    if (ab.offsetHeight) aH = ab.offsetHeight + 10;
    wide = ab.offsetWidth > 60;
  }
  /* desplegada (satélite) ocupa el ancho: el velocímetro y Recentrar también suben */
  const fabs = $('#fabs'), fb = h + aH + 10;
  fabs.style.bottom = `calc(var(--bot) + ${fb}px)`;
  $('#speed').style.bottom = `calc(var(--bot) + ${wide ? fb : land && nav ? 12 : h + 24}px)`;   // = sb
  /* Recentrar va a la altura del velocímetro; si chocaría con él (horizontal o pantalla estrecha), encima */
  const sb = wide ? fb : land && nav ? 12 : h + 24, rc = $('#recenter'), sp = $('#speed');
  let rb = land && nav ? sb + 2 : wide ? fb + 2 : h + 36;
  if (!rc.classList.contains('hide') && !sp.classList.contains('hide')) { const x = rc.getBoundingClientRect(), y = sp.getBoundingClientRect(); if (x.left < y.right + 8 && x.right > y.left - 8) rb = sb + 62; }
  rc.style.bottom = `calc(var(--bot) + ${rb}px)`;
  /* si la columna entera no cabe bajo la barra de arriba, solo se deja "Mi ubicación" */
  document.body.classList.remove('fabsTight');
  const topEl = nav ? $('#navTop') : $('#top'), tr = topEl.getBoundingClientRect(), fr = fabs.getBoundingClientRect();
  const fTop = innerHeight - fb - fabs.offsetHeight;
  if (tr.height && fr.left < tr.right && fr.right > tr.left && fTop < tr.bottom + 8) document.body.classList.add('fabsTight');
}
/* altura actual de la hoja (para encuadrar la ruta encima) */
export const sheetHeight = () => sheet.offsetHeight;

/* botones estáticos: app.js entrega los handlers una vez al arrancar */
export function bindStatic(h) {
  $('#recenter').onclick = h.onRecenter;
  $('#locB').onclick = h.onLocate;
  $('#nEnd').onclick = h.onEnd;
  $('#nVoice').onclick = h.onVoiceToggle;
  $('#nShare').onclick = h.onShareEta;
  $('#menuB').onclick = h.onMenu;
  $('#layB').onclick = h.onLayers;
  $('#repB').onclick = h.onReport;
  $('#d3B').onclick = h.on3D;
  qEl.addEventListener('focus', () => h.onSearchFocus(qEl.value.trim()));
  qEl.addEventListener('input', () => { const v = qEl.value.trim(); $('#qx').classList.toggle('hide', !v); h.onSearchInput(v); });
  qEl.addEventListener('keydown', e => { if (e.key === 'Enter') h.onSearchEnter(qEl.value.trim()); if (e.key === 'Escape') h.onSearchEscape(); });
  $('#qx').onclick = () => { qEl.value = ''; $('#qx').classList.add('hide'); h.onSearchClear(); qEl.focus(); };
  /* cerrar la hoja con la X: mismo efecto que el gesto hacia abajo (h.onSheetClose opcional) */
  $('#shX').onclick = () => { closeSheet(); (h.onSheetClose || h.onSheetSwipe || (() => {}))(); };
  let sy = null;
  sheet.addEventListener('touchstart', e => { sy = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  sheet.addEventListener('touchend', e => { if (sy != null && e.changedTouches[0].clientY - sy > 80) { closeSheet(); if (h.onSheetSwipe) h.onSheetSwipe(); } sy = null; });
}

/* ---------- buscador ---------- */
const icoSearch = '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';
/* color del icono según el tipo de fila */
const KIND = { home: 'home', work: 'work', car: 'car', star: 'fav', pin: 'pin' };
const kindOf = k => /^cat:/.test(k) ? 'pin' : KIND[k] || '';
/* encabezados de sección: rows[i].section (opcional) abre una sección antes de esa fila.
   Si no llega, la lista de sitios guardados (empieza por Casa) se agrupa sola en "Mis sitios" y "Recientes" */
function sectionsOf(rows) {
  if (rows.some(r => r.section)) return rows.map(r => r.section || '');
  if (!rows.length || rows[0].ico !== 'home') return rows.map(() => '');
  let rec = false; return rows.map((r, i) => i === 0 ? 'Mis sitios' : r.ico === 'clock' && !rec ? (rec = true, 'Recientes') : '');
}
/* h.emptyText (opcional): texto con la lista vacía, p. ej. 'Buscando…'. Las filas sin lugar (consejos) no se pueden pulsar */
export function renderRows(rows, h) {
  const sr = h.searchRow, secs = sectionsOf(rows);
  resEl.innerHTML = (sr ? `<div class="rw"><button class="row sRow"><span class="dot">${icoSearch}</span><span style="flex:1"><b>Buscar «${esc(sr.text)}»</b><small>Ver todos los resultados</small></span></button></div>` : '') + (rows.map((r, i) => `${secs[i] ? `<div class="rsec" role="heading" aria-level="3">${esc(secs[i])}</div>` : ''}<div class="rw"><button class="row${r.hasPlace ? '' : ' off'}" data-i="${i}"${r.hasPlace ? '' : ' aria-disabled="true"'}><span class="dot ${kindOf(r.ico) ? 'k-' + kindOf(r.ico) : ''}">${ico(r.ico)}</span><span style="flex:1"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span><span class="d">${r.hasPlace ? esc(r.distText) : ''}</span></button>${r.hasPlace ? `<button class="goB" data-g="${i}" aria-label="Ir ahora a ${esc(r.name)}"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg></button>` : ''}</div>`).join('') || `<div class="row"><small>${esc(h.emptyText || 'Sin resultados')}</small></div>`);
  resEl.classList.remove('hide');
  if (sr) resEl.querySelector('.sRow').onclick = () => sr.onSearch(sr.text);
  resEl.querySelectorAll('[data-g]').forEach(b => b.onclick = () => h.onGo(+b.dataset.g));
  resEl.querySelectorAll('.row[data-i]').forEach(b => b.onclick = () => h.onPick(+b.dataset.i));
}
/* busy (opcional): muestra el indicador de carga; por defecto, si el texto acaba en "…" ("Buscando gasolineras cerca…") */
export function showResultsMessage(text, busy = /…$/.test(text)) {
  resEl.innerHTML = `<div class="row" role="status">${busy ? '<span class="spin" aria-hidden="true"></span>' : ''}<small>${esc(text)}</small></div>`; resEl.classList.remove('hide');
}
export function closeResults() { resEl.classList.add('hide'); qEl.blur(); }
export function setSearchText(v, showClear) { qEl.value = v; $('#qx').classList.toggle('hide', !showClear); }
export function renderChips(quick, cats, h) {
  $('#chips').innerHTML = quick.map((q, i) => `<button class="chip glass q" data-q="${i}">${ico(q.ico)}${q.label}</button>`).join('') + cats.map(c => `<button class="chip glass" data-c="${c.i}">${CAT_ICO[c.i]}${c.label}</button>`).join('');
  $('#chips').querySelectorAll('[data-q]').forEach(b => b.onclick = () => h.onQuick(+b.dataset.q));
  $('#chips').querySelectorAll('[data-c]').forEach(b => b.onclick = () => h.onCat(+b.dataset.c));
}

/* ---------- hoja: lugar, rutas, menú, capas y avisos ---------- */
const icoShare = '<svg class="i" viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 11 7.6-4M8.2 13l7.6 4"/></svg>';
const icoGo = '<svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg>';
const SAVED = '<span class="vh"> (guardado)</span>';
/* vm: { distText, saved?: { fav, home, work } } — saved (opcional) marca los botones ya activos */
export function renderPlace(p, vm, h) {
  const sv = vm.saved || {}, qa = (id, k, ic, n) => `<button id="${id}" class="${sv[k] ? 'on' : ''}"><span aria-hidden="true">${ic}</span>${n}${sv[k] ? SAVED : ''}</button>`;
  openSheet(`<h2>${esc(p.name)}</h2><p class="sub" style="margin-bottom:10px">${esc(p.addr || '')}</p>
  ${vm.distText != null ? `<div class="meta"><span class="mtag">${icoPin}${esc(vm.distText)}</span></div>` : ''}
  <div class="acts">
    <button class="btn pri big" id="pNow">${icoGo}Ir ahora</button>
    <button class="btn ghost" id="pGo"><svg class="i" viewBox="0 0 24 24"><path d="M4 18c4 0 4-12 8-12s4 12 8 12"/></svg>Rutas</button>
  </div>
  <div class="qa">${qa('pFav', 'fav', icoStar, 'Guardar')}${qa('pHome', 'home', icoHome, 'Casa')}${qa('pWork', 'work', icoWork, 'Trabajo')}${qa('pShare', '', icoShare, 'Compartir')}</div>`);
  $('#pGo').onclick = h.onRoutes;
  $('#pNow').onclick = h.onNow;
  /* volver a pulsar no lo quita: no es un interruptor (sin aria-pressed); el estado va en el nombre, " (guardado)" */
  const mark = (id, fn) => $(id).onclick = () => { fn(); const b = $(id); if (b && !b.classList.contains('on')) { b.classList.add('on'); b.insertAdjacentHTML('beforeend', SAVED); } };
  mark('#pFav', h.onFav); mark('#pHome', h.onHome); mark('#pWork', h.onWork);
  $('#pShare').onclick = h.onShare;
}
export function renderCalculating(destName) { openSheet(`<h2>${esc(destName)}</h2><div class="load" role="status"><span class="spin" aria-hidden="true"></span>Calculando ruta…</div>`); }
const segHtml = mode => `<div class="seg">${Object.entries(MODES).map(([k, [n, ic]]) => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${ic}${n}</button>`).join('')}</div>`;
const bindModes = h => sheetC.querySelectorAll('[data-m]').forEach(b => b.onclick = () => h.onMode(b.dataset.m));
export function renderPlanLoading(mode, destName, h) {
  openSheet(`${segHtml(mode)}<div class="load" role="status"><span class="spin" aria-hidden="true"></span>Calculando ruta a ${esc(destName)}…</div><div class="skel"></div><div class="skel" style="opacity:.6"></div>`, 'Rutas');
  bindModes(h);
}
/* vm.destName (opcional): "Hacia <destino>" bajo los modos */
export function renderPlan(vm, h) {
  openSheet(`${segHtml(vm.mode)}
  ${vm.destName ? `<p class="sub" style="margin:-4px 2px 12px">Hacia <b style="color:var(--ink)">${esc(vm.destName)}</b></p>` : ''}
  ${vm.routes.map((r, i) => `<button class="rt ${i === vm.sel ? 'on' : ''}" data-r="${i}" aria-pressed="${i === vm.sel}"><span class="bar"></span><span style="flex:1"><b>${esc(r.label)}</b>${r.fastest ? '<span class="tag">Más rápida</span>' : ''}<br><small>${esc(r.distText)} · llegada ${esc(r.etaText)}</small></span><span class="rtT"><big>${esc(r.durText)}</big>${r.deltaText != null ? `<br><small>+${esc(r.deltaText)}</small>` : ''}</span></button>`).join('')}
  <div class="acts goBar"><button class="btn pri big" id="go">${icoGo}Iniciar</button><button class="btn ghost" id="simB"><svg class="i" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>Simular</button></div>
  <button class="shX" id="cx" aria-label="Cerrar"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`, 'Rutas');
  bindModes(h);
  sheetC.querySelectorAll('[data-r]').forEach(b => b.onclick = () => h.onSelect(+b.dataset.r));
  $('#go').onclick = h.onStart;
  $('#simB').onclick = h.onSim;
  $('#cx').onclick = h.onClose;
}
export function renderNoRoute(h) {
  openSheet(`<h2>No hay ruta</h2><p class="sub">No se encontró camino o no hay conexión.</p><button class="btn" id="bk">Volver</button>`);
  $('#bk').onclick = h.onBack;
}
const icoRec = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/></svg>';
const icoWarn = '<svg class="i" viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/></svg>';
/* vm.parkingText (opcional): "Guardado 18:40" bajo "Aparqué aquí". h.onReport (opcional): el acceso "Avisar" (si no, pulsa #repB) */
export function renderMenu(vm, h) {
  openSheet(`<div class="brand"><img src="icon-192.png" alt=""><div><h2>RutaViva</h2><p>Tu navegador sin anuncios ni rastreo</p></div></div>
  ${vm.vehiculo ? `<button class="vCard" id="mVeh">${vm.vehiculo.img ? `<img src="${vm.vehiculo.img}" alt="">` : ''}<span>Tu vehículo<small>${esc(vm.vehiculo.nombre)}</small></span><span class="vGo">Personalizar</span></button>` : ''}
  <div class="sec">Accesos rápidos</div>
  <div class="tiles">
    <button class="tile" id="mPark"><span class="ti">${icoCar}</span><span>Aparqué aquí<small>${esc(vm.parkingText || (vm.hasParking ? 'Guardado' : 'Guardar sitio'))}</small></span></button>
    <button class="tile rec ${vm.rec.on ? 'on' : ''}" id="mRec" aria-pressed="${!!vm.rec.on}"><span class="ti">${icoRec}</span><span>${vm.rec.on ? 'Parar grabación' : 'Grabar'}<small>${esc(vm.rec.lenText || 'Recorrido GPX')}</small></span></button>
    ${vm.hasParking ? `<button class="tile car" id="mCar"><span class="ti">${icoWalk}</span><span>Ir a mi coche<small>Volver a pie</small></span></button>` : `<button class="tile rp2" id="mRepT"><span class="ti">${icoWarn}</span><span>Avisar<small>En la carretera</small></span></button>`}
  </div>
  ${vm.rec.hasPts ? `<div class="sec">Grabar recorrido${vm.rec.lenText != null ? ' · ' + esc(vm.rec.lenText) : ''}</div><div class="acts"><button class="btn" id="mGpx">Exportar GPX</button><button class="btn" id="mClr">Borrar grabación</button></div>` : ''}
  <div class="sec">Mis sitios</div><div class="card" id="mList"></div>
  <div class="sec">Voz</div>
  <div class="card">
  <label class="chk">Guía por voz<input type="checkbox" id="sVoice" ${vm.voice.on ? 'checked' : ''}></label>
  ${vm.voice.names ? `<label class="chk">Voz<select id="sVname">${vm.voice.names.map(n => `<option ${n === vm.voice.sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
  <label class="chk">Velocidad de la voz<select id="sRate">${[[0.85, 'Lenta'], [1, 'Normal'], [1.2, 'Rápida']].map(([v, n]) => `<option value="${v}" ${vm.voice.rate == v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  </div>
  <div class="acts" style="margin-top:10px"><button class="btn" id="sTest"><svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>Probar voz</button></div>
  <div class="sec">Avisar por voz de</div>
  <div class="card">${[['signals', 'Semáforos'], ['stop', 'Stop y ceda el paso'], ['camera', 'Radares fijos'], ['rail', 'Pasos a nivel'], ['crossing', 'Pasos de peatones']].map(([k, n]) => `<label class="chk">${n}<input type="checkbox" data-sg="${k}" ${vm.signs[k] ? 'checked' : ''}></label>`).join('')}
  <label class="chk">Cambios de límite de velocidad<input type="checkbox" id="sLim" ${vm.limitVoice ? 'checked' : ''}></label></div>
  <div class="sec">Avisos</div>
  <div class="acts"><button class="btn" id="mRep">Borrar mis avisos</button></div>
  <p class="sub" style="margin-top:16px;font-size:13px">Datos © colaboradores de OpenStreetMap. Rutas OSRM. Sin anuncios y sin rastreo: todo se guarda solo en tu teléfono.</p>`);
  const pl = vm.places;
  $('#mList').innerHTML = pl.length ? pl.map((p, i) => `<div class="row"><span class="dot k-${p.kind === 'home' || p.kind === 'work' ? p.kind : 'fav'}">${p.kind === 'home' ? icoHome : p.kind === 'work' ? icoWork : icoStar}</span><span style="flex:1"><b>${esc(p.kind === 'home' ? 'Casa' : p.kind === 'work' ? 'Trabajo' : p.name)}</b><small>${esc(p.addr || '')}</small></span><button class="ib" data-go="${i}" aria-label="Ir"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg></button><button class="ib" data-rm="${i}" aria-label="Quitar"><svg class="i" viewBox="0 0 24 24"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/></svg></button></div>`).join('') : '<p class="sub" style="margin:0;padding:14px 0">Busca un lugar y pulsa Guardar, Casa o Trabajo.</p>';
  sheetC.querySelectorAll('[data-go]').forEach(b => b.onclick = () => h.onGoPlace(+b.dataset.go));
  sheetC.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => h.onRemovePlace(+b.dataset.rm));
  $('#mPark').onclick = h.onPark;
  if (vm.vehiculo) $('#mVeh').onclick = h.onGaraje;
  if (vm.hasParking) $('#mCar').onclick = h.onCar;
  else $('#mRepT').onclick = () => (h.onReport ? h.onReport() : $('#repB').click());
  $('#mRec').onclick = h.onRec;
  const g = $('#mGpx'); if (g) g.onclick = h.onGpx;
  const cl = $('#mClr'); if (cl) cl.onclick = h.onClearRec;
  $('#sVoice').onchange = e => h.onVoice(e.target.checked);
  const vn = $('#sVname'); if (vn) vn.onchange = () => h.onVoiceName(vn.value);
  $('#sRate').onchange = e => h.onRate(+e.target.value);
  $('#sTest').onclick = h.onTestVoice;
  $('#sLim').onchange = e => h.onLimitVoice(e.target.checked);
  sheetC.querySelectorAll('[data-sg]').forEach(c => c.onchange = () => h.onSign(c.dataset.sg, c.checked));
  $('#mRep').onclick = h.onClearReports;
}
/* miniaturas de los tipos de mapa (solo decoración) */
const STY = { auto: ['Automático', 'linear-gradient(135deg,#e9edf1 50%,#101b30 50%)'], normal: ['Día', 'linear-gradient(160deg,#e9edf1 30%,#fff 30% 36%,#c0e0ab 36% 60%,#ffe1a0 60% 65%,#8fcaf0 65%)'],
  oscuro: ['Noche', 'linear-gradient(160deg,#101b30 30%,#40506f 30% 35%,#14382f 35% 60%,#e0a050 60% 64%,#0b2a4d 64%)'], satelite: ['Satélite', 'radial-gradient(circle at 30% 35%,#5f7a45,transparent 45%),radial-gradient(circle at 75% 70%,#8a7d5a,transparent 40%),#3e5236'] };
const CALIDAD = [['auto', 'Auto'], ['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']];
const calTxt = (c, n) => c === 'auto' ? `Se adapta a tu dispositivo. Ahora usa la calidad ${n}.` : c === 'alta' ? 'Sombras suaves, árboles y todos los detalles.' : c === 'media' ? 'Sombras y árboles más ligeros.' : 'Sin sombras ni árboles, para que vaya más fluido.';
/* grupo de botones data-<k> donde solo uno queda marcado */
function elegir(k, fn) { const l = [...sheetC.querySelectorAll(`[data-${k}]`)]; l.forEach(b => b.onclick = () => { l.forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); fn(b.dataset[k]); }); }
/* ---------- garaje ---------- */
/* vm: { v: vehículo, modelos: [{ id, nombre, img }], colores: [[nombre, '#rrggbb']] }. h: { onLienzo(canvas), onCambio(campo, valor) → miniaturas nuevas o null } */
export function renderGaraje(vm, h) {
  const v = vm.v, op = (k, l) => `<div class="seg" role="group" aria-labelledby="g-${k}">${l.map(([x, n]) => `<button data-${k}="${x}" class="${String(v[k]) === x ? 'on' : ''}" aria-pressed="${String(v[k]) === x}">${n}</button>`).join('')}</div>`, sec = (k, n) => `<div class="sec" id="g-${k}">${n}</div>`, propio = !vm.colores.some(c => c[1] === v.color);
  openSheet(`<h2>Tu vehículo</h2>
  <div class="gEsc"><canvas id="gL" role="img" aria-label="Tu vehículo en 3D. Arrastra para girarlo"></canvas></div>
  <div class="gMod" role="group" aria-label="Modelo">${vm.modelos.map(m => `<button data-modelo="${m.id}" class="${v.modelo === m.id ? 'on' : ''}" aria-pressed="${v.modelo === m.id}">${m.img ? `<img src="${m.img}" alt="" data-mini="${m.id}">` : ''}${esc(m.nombre)}</button>`).join('')}</div>
  ${sec('color', 'Color')}<div class="gCol" role="group" aria-labelledby="g-color">${vm.colores.map(([n, c]) => `<button data-color="${c}" class="${v.color === c ? 'on' : ''}" aria-pressed="${v.color === c}" aria-label="${esc(n)}" style="background:${c}"></button>`).join('')}<label class="gOtro ${propio ? 'on' : ''}" style="${propio ? 'background:' + v.color : ''}"><span class="vh">Otro color</span><input type="color" id="gOtro" value="${v.color}"></label></div>
  ${sec('acabado', 'Acabado')}${op('acabado', [['brillo', 'Brillante'], ['metal', 'Metalizado'], ['mate', 'Mate']])}
  <div id="gCoche">${sec('techo', 'Techo')}${op('techo', [['', 'Igual'], ['#14171c', 'Negro'], ['#f2f4f6', 'Blanco']])}
  ${sec('llanta', 'Llantas')}${op('llanta', [['radios', 'Radios'], ['multi', 'Oscuras'], ['aero', 'Aero']])}
  <div class="sec">Extras</div><div class="card">${[['franjas', 'Franjas deportivas'], ['aleron', 'Alerón'], ['baca', 'Baca'], ['techoSolar', 'Techo de cristal']].map(([k, n]) => `<label class="chk">${n}<input type="checkbox" data-ex="${k}" ${v[k] ? 'checked' : ''}></label>`).join('')}</div></div>
  <div id="gMat"><div class="sec"><label for="gPl">Matrícula</label></div><input id="gPl" class="gPl" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" value="${esc(v.matricula)}"></div>
  ${sec('tam', 'Tamaño en el mapa')}${op('tam', [['0.8', 'Pequeño'], ['1', 'Normal'], ['1.3', 'Grande']])}`);
  const aplica = m => { $('#gCoche').hidden = m === 'moto' || m === 'flecha'; $('#gMat').hidden = m === 'flecha'; };
  const cambia = (k, x) => { const m = h.onCambio(k, x); if (m) sheetC.querySelectorAll('[data-mini]').forEach(i => { if (m[i.dataset.mini]) i.src = m[i.dataset.mini]; }); };
  aplica(v.modelo); h.onLienzo($('#gL'));
  elegir('modelo', x => { aplica(x); cambia('modelo', x); }); for (const k of ['acabado', 'techo', 'llanta']) elegir(k, x => cambia(k, x)); elegir('tam', x => cambia('tam', +x));
  const otro = $('#gOtro'), caja = otro.parentNode; elegir('color', x => { caja.classList.remove('on'); caja.style.background = ''; cambia('color', x); });
  otro.oninput = () => { sheetC.querySelectorAll('[data-color]').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); caja.classList.add('on'); caja.style.background = otro.value; cambia('color', otro.value); };
  sheetC.querySelectorAll('[data-ex]').forEach(c => c.onchange = () => cambia(c.dataset.ex, c.checked));
  const pl = $('#gPl'); pl.oninput = () => cambia('matricula', pl.value); pl.onkeydown = e => { if (e.key === 'Enter') pl.blur(); };
  const act = sheetC.querySelector('.gMod .on'); if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest', inline: 'center' });
}
export function renderLayers(vm, h) {
  openSheet(`<h2>Tipo de mapa</h2><div class="styles">${Object.entries(STY).map(([k, [n, bg]]) => `<button class="sty ${vm.style === k ? 'on' : ''}" data-s="${k}" aria-pressed="${vm.style === k}"><i aria-hidden="true" style="background:${bg}"></i>${n}</button>`).join('')}</div>
  <p class="sub" style="margin:10px 2px 0">Automático se oscurece al hacerse de noche o si tu teléfono está en modo oscuro.</p>
  <div class="card" style="margin-top:14px"><label class="chk">Edificios en 3D<input type="checkbox" id="s3d" ${vm.d3 ? 'checked' : ''}></label></div>
  <div class="sec" id="calT">Calidad gráfica</div>
  <div class="seg" role="group" aria-labelledby="calT">${CALIDAD.map(([k, n]) => `<button data-cal="${k}" class="${vm.calidad === k ? 'on' : ''}" aria-pressed="${vm.calidad === k}">${n}</button>`).join('')}</div>
  <p class="sub" id="calP" style="margin:-4px 2px 0">${vm.sencillos ? 'Ahora hay gráficos sencillos, porque la app se cerró al arrancar los 3D. Toca una calidad para volver a probarlos.' : calTxt(vm.calidad, vm.nivel)}</p>`);
  sheetC.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sheetC.querySelectorAll('[data-s]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); h.onStyle(b.dataset.s); });
  $('#s3d').onchange = e => h.on3D(e.target.checked);
  elegir('cal', v => { $('#calP').textContent = calTxt(v, h.onCalidad(v)); });
}
export function renderReportGrid(h) {
  openSheet(`<h2>¿Qué hay en la carretera?</h2><p class="sub">Se marca en tu posición actual y te avisará al acercarte.</p>
  <div class="grid">${Object.entries(REP_VIS).map(([k, { name: n, color: col, svg: ic }]) => `<button class="rp" data-k="${k}"><span style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff">${ic}</svg></span>${n}</button>`).join('')}</div>`);
  sheetC.querySelectorAll('[data-k]').forEach(b => b.onclick = () => h.onPick(b.dataset.k));
}

/* ---------- navegación ---------- */
export function showNav(on) {
  $('#top').classList.toggle('hide', on); $('#navTop').classList.toggle('hide', !on); $('#navBot').classList.toggle('hide', !on);
  navState = !!on; document.body.classList.toggle('navOn', navState);   // único sitio que cambia navState
}
/* dibujo de cada maniobra (trazo, rejilla de 24). Las de la izquierda son las de la derecha en espejo */
const MANIOBRA = {
  recto: '<path d="M12 21.5V4.5M6 10.5l6-6 6 6"/>', giro: '<path d="M6.5 21.5V14A4.5 4.5 0 0 1 11 9.5h8.5M14.5 4.5l5 5-5 5"/>', leve: '<path d="M8.5 21.5v-7c0-1.4.5-2.7 1.5-3.7L17 4M10.3 3.7h7v7"/>',
  cerrado: '<path d="M6 21.5V9a3.6 3.6 0 0 1 6.2-2.5l6.3 6.7M18.8 6.2v7.3h-7.3"/>', vuelta: '<path d="M18 21.5V10a5.5 5.5 0 0 0-11 0v8.5M3 14.7l4 4 4-4"/>',
  bifurca: '<path opacity=".4" d="M9 17V4.5"/><path d="M9 21.5v-4.5c0-6 8-5 8-12M12.5 9 17 4.5 21.5 9"/>', une: '<path opacity=".4" d="M18 21.5V17c0-3.5-3.5-4-5-6.5"/><path d="M6.5 21.5V17c0-5 5.5-5 5.5-10.5V4M7 8.7l5-5 5 5"/>',
  llega: '<path d="M12 21.5S5.5 15.7 5.5 10.3a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11.2-6.5 11.2z"/><path d="m9.2 10.4 2.1 2.1 3.6-3.9"/>'
};
function maniobra(type, modifier, exit) {
  const md = modifier || 'straight', izq = /left/.test(md), giro = d => izq ? `<g transform="matrix(-1 0 0 1 24 0)">${MANIOBRA[d]}</g>` : MANIOBRA[d];
  if (type === 'arrive') return MANIOBRA.llega;
  if (type === 'roundabout' || type === 'rotary') { // anillo con el tramo que se recorre y la salida
    const a = (ANG[md] ?? 0) * Math.PI / 180, p = r => `${(12 + r * Math.sin(a)).toFixed(2)} ${(12.5 - r * Math.cos(a)).toFixed(2)}`, q = (r, d) => `${(12 + r * Math.sin(a) + d * Math.cos(a)).toFixed(2)} ${(12.5 - r * Math.cos(a) + d * Math.sin(a)).toFixed(2)}`;
    return `<circle opacity=".4" cx="12" cy="12.5" r="4.6"/><path d="M12 22.5v-5.4A4.6 4.6 0 ${180 - (ANG[md] ?? 0) > 180 ? 1 : 0} 0 ${p(4.6)}L${p(10.4)}M${q(7.4, -3)}L${p(10.4)}L${q(7.4, 3)}"/>${exit ? `<text x="12" y="15" text-anchor="middle" font-size="6.5" font-weight="800" fill="currentColor" stroke="none">${+exit}</text>` : ''}`;
  }
  if (/uturn/.test(md)) return MANIOBRA.vuelta;
  if (/fork|ramp/.test(type)) return /straight/.test(md) ? MANIOBRA.recto : giro('bifurca');
  if (type === 'merge') return giro('une');
  return /sharp/.test(md) ? giro('cerrado') : /slight/.test(md) ? giro('leve') : /left|right/.test(md) ? giro('giro') : MANIOBRA.recto;
}
function setIcon(i) { const h = maniobra(i.type, i.modifier, i.exit), el = $('#nIcon'); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }
/* vm.sign: null oculta la pastilla; undefined la deja como está */
export function renderNav(vm) {
  setIcon(vm.icon); $('#nDist').textContent = vm.distText; setNavText(vm.text);
  const nn = $('#nNext');
  if (vm.next) { nn.classList.remove('hide'); nn.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${maniobra(vm.next.type, vm.next.modifier)}</svg><span class="tx">Después: ${esc(vm.next.text)}</span>`; }
  else nn.classList.add('hide');
  $('#nProg').style.width = Math.min(100, vm.progress * 100).toFixed(1) + '%';
  if (vm.sign !== undefined) {
    const pill = $('#signP');
    if (vm.sign) { const { name, color: col, svg: ic } = SIGN_VIS[vm.sign.type]; pill.classList.remove('hide'); pill.innerHTML = `<span class="sg" style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff;width:16px;height:16px">${ic}</svg></span>${name} · ${vm.sign.distText}`; }
    else pill.classList.add('hide');
  }
  $('#nEta').textContent = vm.etaText;
  $('#nRem').textContent = vm.remText;
}
/* #nText es una región aria-live: solo se reescribe si cambia, para no repetir el anuncio */
export function setNavText(text) { const e = $('#nText'); if (e.textContent !== text) e.textContent = text; }
export function renderSpeed(vm) {
  $('#speed').classList.toggle('hide', !vm.show);
  $('#kmhV').textContent = vm.kmh;
  const l = $('#lim'); l.classList.toggle('hide', !vm.limit); l.textContent = vm.limit || '';
  $('#kmh').classList.toggle('over', !!vm.over);
}
export function setVoiceBtn(on) {
  $('#nVoice').setAttribute('aria-pressed', on ? 'true' : 'false');
  $('#nVoice').innerHTML = on
    ? '<svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>'
    : '<svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>';
}
export function set3DBtn(on) { $('#d3B').classList.toggle('on', !!on); $('#d3B').setAttribute('aria-pressed', on ? 'true' : 'false'); }
export function showRecenter(on) { $('#recenter').classList.toggle('hide', !on); if (on) liftUi(); }

/* ---------- marcadores del mapa ---------- */
export function markerHtml(kind, arg) {
  if (kind === 'me') return '<div class="me">' + arrowSvg + '</div>';
  if (kind === 'pin') return '<div class="pin"></div>';
  if (kind === 'fav') return `<div class="pk">${arg}</div>`;
  if (kind === 'report') { const { color: col, svg: ic } = REP_VIS[arg]; return `<div class="rmk" style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff">${ic}</svg></div>`; }
  if (kind === 'sign') { const { color: col, svg: ic } = SIGN_VIS[arg]; return `<div class="rmk" style="background:${col};width:26px;height:26px;border-radius:8px"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff;width:15px;height:15px">${ic}</svg></div>`; }
  return '';
}
export function reportPopupHtml(r) {
  return `<b>${REP_VIS[r.type].name}</b><br><small>Avisado ${new Date(r.t).toLocaleString('es-ES', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</small><br><button data-del="${r.id}">Ya no está</button>`;
}
