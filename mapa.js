/* El mapa: estilos (OpenFreeMap / satélite Esri) y creación. Lo importan app.js (arranque) y controlador.js.
   Si el dispositivo no puede crear el mapa (sin WebGL 2), `map` queda en null y se muestra un aviso a pantalla completa. */
import { LS, settings } from './estado.js';
import { estilo } from './estilo.js';
import { esNoche } from './luz.js';
import { nivelAuto, nitidez } from './escena.js';
import * as ui from './ui.js';

export const dark = matchMedia('(prefers-color-scheme: dark)');
/* mapa vectorial con teselas de OpenFreeMap (sin clave) y estilo propio (estilo.js); satélite de Esri (sin caché sin conexión, con su atribución completa) */
const SAT = { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19,
    attribution: 'Imágenes: Esri, Maxar, Earthstar Geographics y la comunidad de usuarios de GIS | Powered by Esri' } },
  layers: [{ id: 'sat', type: 'raster', source: 'sat' }] };
/* «Automático»: oscuro si el teléfono está en modo oscuro o si en tu posición ya es de noche (sol bajo el horizonte) */
let noche = false;
export function mirarSol(p) { noche = esNoche(Date.now(), p.lat, p.lng, noche); return noche; }
{ const v = LS.get('view', [40.42, -3.70]); mirarSol({ lat: +v[0] || 40.42, lng: +v[1] || -3.7 }); }
export const styleKey = () => settings.style === 'auto' ? (dark.matches || noche ? 'oscuro' : 'normal') : settings.style;
export const styleFor = k => k === 'satelite' ? SAT : estilo(k);

export const auto = nivelAuto(); // nivel de gráficos que aguanta el dispositivo
export let map = null;
{ const n = settings.calidad === 'auto' ? auto : settings.calidad;
  try { map = L.map('map', { style: styleFor(styleKey()), center: LS.get('view', [40.42, -3.70]), zoom: LS.get('zoom', 6), antialias: n !== 'baja', pixelRatio: nitidez(n) }); }
  catch (e) {
    console.error(e);
    ui.showFatal('Tu dispositivo no puede mostrar el mapa (falta WebGL 2). Actualiza "Android System WebView".');
  }
}
