/* Interfaz: todo el HTML, las clases y los estilos de la pantalla. Nunca llama a la red. */
import { ANG } from './texto.js';

/* ---------- utilidades ---------- */
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* horizontal en pantalla baja: el panel va a la izquierda */
export const isLand = () => innerWidth > innerHeight && innerHeight <= 560;

let toastT;
export function toast(t, ms = 2600) { const e = $('#toast'); e.textContent = t; e.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => e.style.opacity = 0, ms); }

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
let navState = false;
function openSheet(html) { sheetC.innerHTML = html; sheet.classList.remove('closed'); document.body.classList.add('sheetOn'); setTimeout(() => liftUi(), 30); }
export function closeSheet() { sheet.classList.add('closed'); document.body.classList.remove('sheetOn'); liftUi(); }
/* sube los botones flotantes por encima de la hoja o del panel de navegación */
export function liftUi(navOn = navState) {
  navState = !!navOn;
  document.body.classList.toggle('navOn', navState);
  const h = navState ? (isLand() ? 0 : $('#navBot').offsetHeight) : (sheet.classList.contains('closed') ? 0 : sheet.offsetHeight);
  const b = `calc(var(--bot) + ${Math.max(h, 0) + 24}px)`;
  $('#fabs').style.bottom = b; $('#speed').style.bottom = b; $('#recenter').style.bottom = `calc(var(--bot) + ${h + 36}px)`;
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
  let sy = null;
  sheet.addEventListener('touchstart', e => { sy = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  sheet.addEventListener('touchend', e => { if (sy != null && e.changedTouches[0].clientY - sy > 80) { closeSheet(); if (h.onSheetSwipe) h.onSheetSwipe(); } sy = null; });
}

/* ---------- buscador ---------- */
export function renderRows(rows, h) {
  resEl.innerHTML = rows.map((r, i) => `<div class="rw"><button class="row" data-i="${i}"><span class="dot">${ico(r.ico)}</span><span style="flex:1"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span><span class="d">${r.hasPlace ? esc(r.distText) : ''}</span></button>${r.hasPlace ? `<button class="goB" data-g="${i}" aria-label="Ir ahora a ${esc(r.name)}"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg></button>` : ''}</div>`).join('') || '<div class="row"><small>Sin resultados</small></div>';
  resEl.classList.remove('hide');
  resEl.querySelectorAll('[data-g]').forEach(b => b.onclick = () => h.onGo(+b.dataset.g));
  resEl.querySelectorAll('.row[data-i]').forEach(b => b.onclick = () => h.onPick(+b.dataset.i));
}
export function showResultsMessage(text) { resEl.innerHTML = '<div class="row"><small>' + esc(text) + '</small></div>'; resEl.classList.remove('hide'); }
export function closeResults() { resEl.classList.add('hide'); qEl.blur(); }
export function setSearchText(v, showClear) { qEl.value = v; $('#qx').classList.toggle('hide', !showClear); }
export function renderChips(quick, cats, h) {
  $('#chips').innerHTML = quick.map((q, i) => `<button class="chip glass" data-q="${i}">${ico(q.ico)}${q.label}</button>`).join('') + cats.map(c => `<button class="chip glass" data-c="${c.i}">${CAT_ICO[c.i]}${c.label}</button>`).join('');
  $('#chips').querySelectorAll('[data-q]').forEach(b => b.onclick = () => h.onQuick(+b.dataset.q));
  $('#chips').querySelectorAll('[data-c]').forEach(b => b.onclick = () => h.onCat(+b.dataset.c));
}

/* ---------- hoja: lugar, rutas, menú, capas y avisos ---------- */
export function renderPlace(p, vm, h) {
  openSheet(`<h2>${esc(p.name)}</h2><p class="sub">${esc(p.addr || '')}${vm.distText != null ? ' · ' + esc(vm.distText) : ''}</p>
  <div class="acts">
    <button class="btn pri big" id="pNow"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg>Ir ahora</button>
    <button class="btn" id="pGo"><svg class="i" viewBox="0 0 24 24"><path d="M4 18c4 0 4-12 8-12s4 12 8 12"/></svg>Rutas</button>
    <button class="btn" id="pFav">${icoStar}Guardar</button>
    <button class="btn" id="pHome">${icoHome}Casa</button>
    <button class="btn" id="pWork">${icoWork}Trabajo</button>
    <button class="btn" id="pShare">Compartir</button>
  </div>`);
  $('#pGo').onclick = h.onRoutes;
  $('#pNow').onclick = h.onNow;
  $('#pFav').onclick = h.onFav; $('#pHome').onclick = h.onHome; $('#pWork').onclick = h.onWork;
  $('#pShare').onclick = h.onShare;
}
export function renderCalculating(destName) { openSheet(`<h2>Calculando ruta…</h2><p class="sub">Hacia ${esc(destName)}</p>`); }
const segHtml = mode => `<div class="seg">${Object.entries(MODES).map(([k, [n, ic]]) => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${ic}${n}</button>`).join('')}</div>`;
const bindModes = h => sheetC.querySelectorAll('[data-m]').forEach(b => b.onclick = () => h.onMode(b.dataset.m));
export function renderPlanLoading(mode, destName, h) {
  openSheet(`${segHtml(mode)}<p class="sub">Calculando ruta a ${esc(destName)}…</p>`);
  bindModes(h);
}
export function renderPlan(vm, h) {
  openSheet(`${segHtml(vm.mode)}
  ${vm.routes.map((r, i) => `<button class="rt ${i === vm.sel ? 'on' : ''}" data-r="${i}"><big>${r.durText}</big><span style="flex:1"><b>${r.label}</b> ${r.fastest ? '<span class="tag">Más rápida</span>' : ''}<br><small>${r.distText} · llegada ${r.etaText}${r.deltaText != null ? ' · +' + r.deltaText : ''}</small></span></button>`).join('')}
  ${vm.showTolls ? `<label class="chk">Evitar peajes<input type="checkbox" id="tolls" ${vm.tolls ? 'checked' : ''}></label>` : ''}
  <div class="acts" style="margin-top:12px"><button class="btn pri big" id="go"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg>Iniciar</button><button class="btn" id="simB">Simular</button><button class="btn" id="cx" aria-label="Cerrar"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`);
  bindModes(h);
  sheetC.querySelectorAll('[data-r]').forEach(b => b.onclick = () => h.onSelect(+b.dataset.r));
  const t = $('#tolls'); if (t && h.onTolls) t.onchange = () => h.onTolls(t.checked);
  $('#go').onclick = h.onStart;
  $('#simB').onclick = h.onSim;
  $('#cx').onclick = h.onClose;
}
export function renderNoRoute(h) {
  openSheet(`<h2>No hay ruta</h2><p class="sub">No se encontró camino o no hay conexión.</p><button class="btn" id="bk">Volver</button>`);
  $('#bk').onclick = h.onBack;
}
export function renderMenu(vm, h) {
  openSheet(`<h2>RutaViva</h2>
  <div class="sec">Aparcamiento</div>
  <div class="acts"><button class="btn pri" id="mPark">${icoCar}Guardar dónde aparqué</button>${vm.hasParking ? '<button class="btn" id="mCar">Ir a mi coche</button>' : ''}</div>
  <div class="sec">Grabar recorrido${vm.rec.lenText != null ? ' · ' + vm.rec.lenText : ''}</div>
  <div class="acts"><button class="btn ${vm.rec.on ? 'red' : ''}" id="mRec">${vm.rec.on ? 'Parar grabación' : 'Empezar a grabar'}</button>${vm.rec.hasPts ? '<button class="btn" id="mGpx">Exportar GPX</button><button class="btn" id="mClr">Borrar</button>' : ''}</div>
  <div class="sec">Mis sitios</div><div id="mList"></div>
  <div class="sec">Voz</div>
  <label class="chk">Guía por voz<input type="checkbox" id="sVoice" ${vm.voice.on ? 'checked' : ''}></label>
  ${vm.voice.names ? `<label class="chk">Voz<select id="sVname">${vm.voice.names.map(n => `<option ${n === vm.voice.sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
  <label class="chk">Velocidad de la voz<select id="sRate">${[[0.85, 'Lenta'], [1, 'Normal'], [1.2, 'Rápida']].map(([v, n]) => `<option value="${v}" ${vm.voice.rate == v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <div class="acts" style="margin:10px 0"><button class="btn" id="sTest"><svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>Probar voz</button></div>
  <div class="sec">Avisar por voz de</div>
  ${[['signals', 'Semáforos'], ['stop', 'Stop y ceda el paso'], ['camera', 'Radares fijos'], ['rail', 'Pasos a nivel'], ['crossing', 'Pasos de peatones']].map(([k, n]) => `<label class="chk">${n}<input type="checkbox" data-sg="${k}" ${vm.signs[k] ? 'checked' : ''}></label>`).join('')}
  <label class="chk">Cambios de límite de velocidad<input type="checkbox" id="sLim" ${vm.limitVoice ? 'checked' : ''}></label>
  <div class="sec">Rutas</div>
  <label class="chk">Evitar peajes<input type="checkbox" id="sToll" ${vm.tolls ? 'checked' : ''}></label>
  <div class="acts" style="margin-top:8px"><button class="btn" id="mRep">Borrar mis avisos</button></div>
  <p class="sub" style="margin-top:16px;font-size:13px">Datos © colaboradores de OpenStreetMap. Rutas OSRM. Sin anuncios y sin rastreo: todo se guarda solo en tu teléfono.</p>`);
  const pl = vm.places;
  $('#mList').innerHTML = pl.length ? pl.map((p, i) => `<div class="row" style="padding:8px 0"><span class="dot">${p.kind === 'home' ? icoHome : p.kind === 'work' ? icoWork : icoStar}</span><span style="flex:1"><b>${esc(p.kind === 'home' ? 'Casa' : p.kind === 'work' ? 'Trabajo' : p.name)}</b><small>${esc(p.addr || '')}</small></span><button class="ib" data-go="${i}" aria-label="Ir"><svg class="i" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg></button><button class="ib" data-rm="${i}" aria-label="Quitar"><svg class="i" viewBox="0 0 24 24"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/></svg></button></div>`).join('') : '<p class="sub">Busca un lugar y pulsa Guardar, Casa o Trabajo.</p>';
  sheetC.querySelectorAll('[data-go]').forEach(b => b.onclick = () => h.onGoPlace(+b.dataset.go));
  sheetC.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => h.onRemovePlace(+b.dataset.rm));
  $('#mPark').onclick = h.onPark;
  if (vm.hasParking) $('#mCar').onclick = h.onCar;
  $('#mRec').onclick = h.onRec;
  const g = $('#mGpx'); if (g) g.onclick = h.onGpx;
  const cl = $('#mClr'); if (cl) cl.onclick = h.onClearRec;
  $('#sVoice').onchange = e => h.onVoice(e.target.checked);
  $('#sToll').onchange = e => h.onTolls(e.target.checked);
  const vn = $('#sVname'); if (vn) vn.onchange = () => h.onVoiceName(vn.value);
  $('#sRate').onchange = e => h.onRate(+e.target.value);
  $('#sTest').onclick = h.onTestVoice;
  $('#sLim').onchange = e => h.onLimitVoice(e.target.checked);
  sheetC.querySelectorAll('[data-sg]').forEach(c => c.onchange = () => h.onSign(c.dataset.sg, c.checked));
  $('#mRep').onclick = h.onClearReports;
}
export function renderLayers(vm, h) {
  const opt = { auto: 'Automático (claro/oscuro)', normal: 'Callejero', oscuro: 'Oscuro', satelite: 'Satélite' };
  openSheet(`<h2>Estilo del mapa</h2><label class="chk">Edificios en 3D<input type="checkbox" id="s3d" ${vm.d3 ? 'checked' : ''}></label><div style="margin-top:12px">${Object.entries(opt).map(([k, n]) => `<button class="rt ${vm.style === k ? 'on' : ''}" data-s="${k}"><b>${n}</b></button>`).join('')}</div>`);
  sheetC.querySelectorAll('[data-s]').forEach(b => b.onclick = () => h.onStyle(b.dataset.s));
  $('#s3d').onchange = e => h.on3D(e.target.checked);
}
export function renderReportGrid(h) {
  openSheet(`<h2>¿Qué hay en la carretera?</h2><p class="sub">Se marca en tu posición actual y te avisará al acercarte.</p>
  <div class="grid">${Object.entries(REP_VIS).map(([k, { name: n, color: col, svg: ic }]) => `<button class="rp" data-k="${k}"><span style="background:${col}"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff">${ic}</svg></span>${n}</button>`).join('')}</div>`);
  sheetC.querySelectorAll('[data-k]').forEach(b => b.onclick = () => h.onPick(b.dataset.k));
}

/* ---------- navegación ---------- */
export function showNav(on) {
  $('#top').classList.toggle('hide', on); $('#navTop').classList.toggle('hide', !on); $('#navBot').classList.toggle('hide', !on);
  navState = !!on; document.body.classList.toggle('navOn', navState);
}
function setIcon(type, modifier) {
  const el = $('#nIcon');
  if (type === 'arrive') { el.innerHTML = '<path d="M6 3v18M6 4h11l-2 4 2 4H6"/>'; el.style.transform = ''; el.style.fill = 'none'; el.style.stroke = '#fff'; el.style.strokeWidth = 2.2; return; }
  el.style.fill = '#fff'; el.style.stroke = 'none';
  if (type === 'roundabout' || type === 'rotary') { el.innerHTML = '<circle cx="12" cy="13" r="5" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M12 2 8 7h3v3h2V7h3z"/><path d="M12 18v4" stroke="#fff" stroke-width="2.5"/>'; el.style.transform = ''; return; }
  el.innerHTML = '<path d="M12 2 5 11h4v11h6V11h4z"/>';
  el.style.transform = `rotate(${ANG[modifier] ?? 0}deg)`;
}
/* vm.sign: null oculta la pastilla; undefined la deja como está */
export function renderNav(vm) {
  setIcon(vm.icon.type, vm.icon.modifier); $('#nDist').textContent = vm.distText; $('#nText').textContent = vm.text;
  const nn = $('#nNext');
  if (vm.next) { nn.classList.remove('hide'); nn.innerHTML = `<svg class="i" viewBox="0 0 24 24" style="transform:rotate(${ANG[vm.next.modifier] ?? 0}deg)"><path d="M12 4v16M6 10l6-6 6 6"/></svg>Después: ${esc(vm.next.text)}`; }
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
export function setNavText(text) { $('#nText').textContent = text; }
export function renderSpeed(vm) {
  $('#speed').classList.toggle('hide', !vm.show);
  $('#kmhV').textContent = vm.kmh;
  const l = $('#lim'); l.classList.toggle('hide', !vm.limit); l.textContent = vm.limit || '';
  $('#kmh').classList.toggle('over', !!vm.over);
}
export function setVoiceBtn(on) {
  $('#nVoice').innerHTML = on
    ? '<svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>'
    : '<svg class="i" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>';
}
export function set3DBtn(on) { $('#d3B').classList.toggle('on', !!on); }
export function showRecenter(on) { $('#recenter').classList.toggle('hide', !on); }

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
