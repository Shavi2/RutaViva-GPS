/* RutaViva GPS — mapas OpenStreetMap, rutas OSRM, búsqueda Photon/Nominatim.
   Arranque: mapa.js crea el mapa; si existe, se carga el controlador (controlador.js).
   Sin «await» de nivel superior para seguir funcionando en WebView anteriores a Chrome 89. */
import { map } from './mapa.js';
import * as ui from './ui.js';

if (map) import('./controlador.js').catch(e => { console.error(e); ui.showFatal('No se pudo cargar la aplicación. Recarga la página.'); });
