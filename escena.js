/* Escena 3D del mapa: junta la ciudad (ciudad.js), tu vehículo (vehiculo.js), la luz (luz.js) y el nivel de gráficos.
   El controlador solo le dice dónde estás, qué estilo hay puesto y qué has elegido en los ajustes. */
import { Ciudad } from './ciudad.js';
import { CapaVehiculo, contextoEstudio } from './vehiculo.js';
import { ambiente, sol } from './luz.js';
import { NOMBRES, PRIMERA_ETIQUETA } from './estilo.js';
import { ponerIconos } from './iconos.js';
import { mercX, mercY } from './mate.js';
import { LS } from './estado.js';

const NIVELES = ['baja', 'media', 'alta'];
/* gráficos que aguanta el dispositivo según su tarjeta y su memoria. 'baja': sin GPU, Raspberry Pi y móviles muy antiguos */
export function nivelPara(gpu, memoria) {
  let n = 2; if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render|V3D|VideoCore|Mali-[4T]|Adreno[^0-9]*(3|4)\d\d|Adreno[^0-9]*50[0-9]|PowerVR.*(SGX|GE8|Rogue G)|Vivante|Tegra 3/i.test(gpu)) n = 0;
  else if (/Mali-G(31|51|52|57)|Adreno[^0-9]*(5\d\d|60\d|61\d)|PowerVR|Intel.*(HD|UHD) Graphics [456]\d\d?\b/i.test(gpu)) n = 1;
  if (memoria && memoria <= 2) n = 0; else if (memoria && memoria <= 3) n = Math.min(n, 1);
  return NIVELES[n];
}
/* nombre de la tarjeta gráfica. Se mira una vez, con el contexto del garaje: crear otro y soltarlo se llevaría el del mapa en Android */
let gpu = '';
function tarjeta() {
  if (!gpu) try { const gl = contextoEstudio(), e = gl && gl.getExtension('WEBGL_debug_renderer_info'); if (gl) gpu = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { /* sin datos */ }
  return gpu;
}
/* nivel automático: el que toca por tarjeta, o el que se aprendió al ver que iba a tirones */
export function nivelAuto() { const g = tarjeta(), v = LS.get('gpu', {}); return v.g === g && NIVELES.includes(v.nivel) ? v.nivel : nivelPara(g, navigator.deviceMemory); }
/* píxeles de lienzo por píxel de pantalla: por encima de 2 no se nota y cuesta el doble */
export const nitidez = nivel => Math.min(window.devicePixelRatio || 1, nivel === 'alta' ? 2.25 : nivel === 'media' ? 1.75 : 1.5);

const rumbo = (a, b) => Math.atan2((b.lng - a.lng) * Math.cos(a.lat * Math.PI / 180), b.lat - a.lat) * 180 / Math.PI;
/* deja la línea en n puntos quitando los que menos cambian su forma */
export function resumir(pts, n) {
  const p = pts.slice(), k = Math.cos(p[0].lat * Math.PI / 180), ar = i => Math.abs((p[i].lng - p[i - 1].lng) * k * (p[i + 1].lat - p[i - 1].lat) - (p[i].lat - p[i - 1].lat) * (p[i + 1].lng - p[i - 1].lng) * k);
  while (p.length > n) { let m = Infinity, j = 1; for (let i = 1; i < p.length - 1; i++) { const a = ar(i); if (a < m) { m = a; j = i; } } p.splice(j, 1); } return p;
}

export function crearEscena(map, { settings, auto }) {
  const m = map.m; let clave = 'normal', nivel = settings.calidad === 'auto' ? auto : settings.calidad, donde = null, hora = 0, navegando = false, ruta = false;
  const luz = () => { const c = donde || map.getCenter(); return ambiente(clave, sol(hora || Date.now(), c.lat, c.lng)); };
  const ciudad = new Ciudad({ luz: luz(), nivel }), coche = new CapaVehiculo({ op: settings.vehiculo, luz: luz() });
  /* Seguro contra cierres (app de Android, movil/RvTelefono.java): antes de dibujar los gráficos propios por primera vez se deja una marca y se quita cuando llevan unos segundos bien.
     Si la app se cierra de golpe en ese rato, la siguiente vez arranca con los sencillos: bloques lisos y flecha */
  const seguro = window.RvSeguro || null; let sencillos = !!(seguro && seguro.mal()), estrenado = false; const apagar = e => { ciudad.fallo = coche.fallo = e; }; if (sencillos) apagar(new Error('gráficos sencillos'));
  function estreno() {
    if (!seguro || sencillos || estrenado) return; estrenado = true; seguro.probando(true); let n = 0;
    const t = setInterval(() => { if (document.hidden || hay('rv-ciudad') && !ciudad.cuadros && !ciudad.fallo) return; if (++n >= 6) { clearInterval(t); seguro.probando(false); } }, 1000);
  }
  const faros = { id: 'rv-faros', type: 'custom', renderingMode: '3d', render: (gl, M) => coche.faros(gl, M) };
  ciudad.antes = M => { ciudad.veh = coche.calcular(M); };
  /* dónde van las rutas: bajo los edificios, y su copia tenue justo debajo de los textos */
  map.bajoCiudad = () => ['rv-ciudad', 'rv-3d', 'rv-faros', PRIMERA_ETIQUETA, 'rv-signs', 'rv-vehiculo'].find(hay); map.bajoTextos = () => [PRIMERA_ETIQUETA, 'rv-signs', 'rv-vehiculo'].find(hay); // en satélite no hay ni ciudad ni textos
  const hay = id => !!m.getLayer(id), encima = () => [...map.lines.values()].map(l => l.id + 'f').find(hay) || map.bajoTextos();
  const comercios = () => { for (const id of ['l-cerca', 'l-farmacia', 'l-dormir']) if (hay(id)) m.setLayoutProperty(id, 'visibility', ruta ? 'none' : 'visible'); };
  function alumbrar() { ciudad.luz = coche.luz = luz(); m.triggerRepaint(); }
  /* edificios en relieve; si la capa propia no puede arrancar, los bloques lisos de MapLibre */
  function poner3D() {
    if (!m.getStyle || !m.style || !m.style._loaded) return; const on = !!settings.d3, vect = !!m.getSource('openmaptiles');
    NOMBRES.forEach((ids, i) => ids.forEach(id => { if (hay(id)) m.setLayoutProperty(id, 'visibility', !!i === on ? 'visible' : 'none'); }));
    try {
      estreno(); if (on && vect && !ciudad.fallo) { if (!hay('rv-ciudad')) m.addLayer(ciudad, encima()); }
      else { if (hay('rv-ciudad')) m.removeLayer('rv-ciudad'); if (!on) ciudad.vaciar(); }
      const bloques = on && vect && !!ciudad.fallo;
      if (bloques && !hay('rv-3d')) m.addLayer({ id: 'rv-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': clave === 'oscuro' ? '#3a475c' : '#e4dccf', 'fill-extrusion-opacity': .9, 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_height'], 8]], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } }, encima());
      else if (!bloques && hay('rv-3d')) m.removeLayer('rv-3d');
      if (!coche.fallo) { if (hay('rv-faros')) m.moveLayer('rv-faros', encima()); else m.addLayer(faros, encima()); if (!hay('rv-vehiculo')) m.addLayer(coche); }
    } catch (e) { console.error(e); }
  }
  /* flecha blanca sobre la ruta en el próximo giro; por encima de los edificios, para que se vea siempre */
  let flecha = null; const EXP = (...p) => ['interpolate', ['exponential', 1.6], ['zoom'], ...p];
  function ponGiro() {
    if (!m.style || !m.style._loaded) return;
    try {
      const f = flecha ? [{ type: 'Feature', properties: { r: flecha.rumbo }, geometry: { type: 'LineString', coordinates: flecha.c } }, { type: 'Feature', properties: { r: flecha.rumbo }, geometry: { type: 'Point', coordinates: flecha.c[flecha.c.length - 1] } }] : [], data = { type: 'FeatureCollection', features: f }, src = m.getSource('rv-giro');
      if (src) src.setData(data); else if (flecha) m.addSource('rv-giro', { type: 'geojson', data }); else return;
      const w = k => EXP(14, 4.4 * k, 16.5, 6.6 * k, 18, 12 * k, 20, 27 * k), linea = { 'line-join': 'round', 'line-cap': 'round' }, solo = t => ['==', ['geometry-type'], t];
      for (const l of [{ id: 'rv-giro-b', type: 'line', filter: solo('LineString'), layout: linea, paint: { 'line-color': '#0f3fae', 'line-width': w(1.55) } }, { id: 'rv-giro-l', type: 'line', filter: solo('LineString'), layout: linea, paint: { 'line-color': '#ffffff', 'line-width': w(1) } },
        { id: 'rv-giro-p', type: 'symbol', filter: solo('Point'), layout: { 'icon-image': 'rv-cabeza', 'icon-size': EXP(14, .58, 16.5, .86, 18, 1.55, 20, 3.5), 'icon-rotate': ['get', 'r'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } }])
        if (hay(l.id)) m.moveLayer(l.id, map.bajoTextos()); else m.addLayer(Object.assign({ source: 'rv-giro', minzoom: 14 }, l), map.bajoTextos());
    } catch (e) { console.error(e); }
  }
  map.on('styleload', ponGiro);
  /* si la capa falla en marcha (memoria, controlador gráfico…), se cambia a los bloques lisos */
  let avisado = false; m.on('render', () => { if (ciudad.fallo && !avisado) { avisado = true; setTimeout(poner3D, 0); } medir(); });
  /* calidad automática: si el mapa va a tirones un buen rato, baja un nivel y lo recuerda */
  let ult = 0, media = 0, n = 0;
  function medir() {
    const t = performance.now(), dt = t - ult; ult = t; if (settings.calidad !== 'auto' || document.hidden) return; if (dt > 400) { n = 0; media = 0; return; }
    n++; media += (dt - media) / Math.min(n, 45); if (n < 130 || media < 46) return; n = 0; media = 0;
    const i = NIVELES.indexOf(nivel); if (i > 0) { LS.set('gpu', { g: tarjeta(), nivel: NIVELES[i - 1] }); cambiarNivel(NIVELES[i - 1]); }
  }
  function cambiarNivel(v) { if (v === nivel) return; nivel = v; ciudad.nivel = v; ciudad.rehacer(); m.setPixelRatio(nitidez(v)); }
  /* Android puede retirarle la tarjeta gráfica a la app (con otra app delante, por ejemplo). Al recuperarla, MapLibre no repone las calles, los nombres ni la ruta: 'recargar' vuelve a poner el estilo entero */
  m.on('webglcontextrestored', () => { const e = sencillos ? ciudad.fallo : null; ciudad.perder(); coche.p = null; apagar(e); avisado = false; map.fire('recargar'); });
  setInterval(alumbrar, 180000); // el sol se mueve
  return {
    ciudad, coche, poner3D, alumbrar,
    get nivel() { return nivel; },
    /* antes de volver a dibujar las rutas, tras cargar un estilo */
    estilo(k) { clave = k; ponerIconos(m, k === 'oscuro'); alumbrar(); poner3D(); comercios(); },
    calidad(v) { settings.calidad = v; if (sencillos) { sencillos = false; seguro.olvidar(); apagar(null); avisado = false; map.fire('recargar'); } cambiarNivel(v === 'auto' ? nivelAuto() : v); },
    /* ¿se está usando el dibujo sencillo porque la app se cerró al arrancar los gráficos 3D? */
    get sencillos() { return sencillos; },
    /* modo: null | 'car' | 'bike' | 'foot'. En bici y a pie el vehículo cambia solo */
    vehiculo(op, modo) { navegando = !!modo; coche.nav = navegando; if (!modo) coche.freno = 0; coche.poner(Object.assign({}, op, modo === 'bike' ? { modelo: 'bici' } : modo === 'foot' ? { modelo: 'peaton' } : {})); },
    /* pts: tramo de la ruta que cubre el giro ([{ lat, lng }…]); null lo quita */
    giro(pts) { flecha = pts && pts.length > 1 ? { c: pts.map(p => [p.lng, p.lat]), rumbo: rumbo(pts[pts.length - 2], pts[pts.length - 1]) } : null; ponGiro(); },
    /* en ruta se esconden los comercios: solo quedan gasolineras, cargadores, metro, hospitales y monumentos */
    navegar(on) { ruta = on; comercios(); },
    mover(p, ms) { const primero = !donde; donde = { lat: p.lat, lng: p.lng }; coche.mover(p, ms); if (primero) alumbrar(); },
    intermitente: l => coche.intermitente(l),
    /* tramo de ruta por delante ([{ lat, lng }…], el primero es tu posición): los edificios que lo tapan se transparentan. null = ninguno */
    camino(pts) { ciudad.camino = pts && pts.length > 1 ? resumir(pts, 7).map(p => [mercX(p.lng), mercY(p.lat)]) : null; },
    get conVehiculo() { return !!coche.p && !coche.fallo; },
    /* ¿se ha tocado el vehículo? p = { lat, lng } del toque */
    tocado(p) { if (!coche.a) return false; const a = m.project([p.lng, p.lat]), b = m.project([coche.a.lng, coche.a.lat]); return Math.hypot(a.x - b.x, a.y - b.y) < 34; },
    /* para capturas y pruebas: fija la hora de la luz y espera a que la ciudad visible esté construida */
    hora(t) { hora = t; alumbrar(); },
    listo: (max = 30000) => new Promise(ok => { const t0 = Date.now(), f = () => { m.triggerRepaint(); if (Date.now() - t0 > max || !hay('rv-ciudad') || ciudad.fallo || ciudad.cuadros > 0 && ciudad.lista100 && m.areTilesLoaded()) ok(!ciudad.fallo); else setTimeout(f, 120); }; f(); })
  };
}
