/* RutaViva GPS — mapas OpenStreetMap, rutas OSRM, búsqueda Photon/Nominatim.
   Arranque: crea el mapa y, si el dispositivo puede mostrarlo, carga el controlador (controlador.js).
   Sin «await» de nivel superior para seguir funcionando en WebView anteriores a Chrome 89. */
import { LS, settings } from './estado.js';
import * as ui from './ui.js';

export const dark = matchMedia('(prefers-color-scheme: dark)');
/* mapa vectorial OpenFreeMap (sin clave) con edificios 3D; satélite de Esri (sin caché sin conexión, con su atribución completa) */
const OFM = 'https://tiles.openfreemap.org/styles/';
const SAT = { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19,
    attribution: 'Imágenes: Esri, Maxar, Earthstar Geographics y la comunidad de usuarios de GIS | Powered by Esri' } },
  layers: [{ id: 'sat', type: 'raster', source: 'sat' }] };
export const styleKey = () => settings.style === 'auto' ? (dark.matches ? 'oscuro' : 'normal') : settings.style;
export const styleFor = k => k === 'satelite' ? SAT : OFM + (k === 'oscuro' ? 'dark' : 'liberty');

export let map = null;
try { map = L.map('map', { style: styleFor(styleKey()), center: LS.get('view', [40.42, -3.70]), zoom: LS.get('zoom', 6) }); }
catch (e) {
  console.error(e);
  ui.showFatal('Tu dispositivo no puede mostrar el mapa (falta WebGL 2). Actualiza "Android System WebView".');
}
if (map) import('./controlador.js').catch(e => { console.error(e); ui.showFatal('No se pudo cargar la aplicación. Recarga la página.'); });
