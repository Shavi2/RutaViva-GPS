/* Aspecto del mapa: estilo propio de día y de noche sobre las teselas de OpenFreeMap (esquema OpenMapTiles, sin clave).
   Puro: solo construye el objeto de estilo. Los edificios en relieve los dibuja ciudad.js; los iconos, iconos.js. */
const OFM = 'https://tiles.openfreemap.org/';
const R = ['Noto Sans Regular'], B = ['Noto Sans Bold'], I = ['Noto Sans Italic'];

/* día: suelo claro y frío para que las fachadas y los tejados cálidos destaquen */
export const DIA = {
  suelo: '#e9edf1', barrio: '#e4e9ee', comercio: '#eeebe8', industria: '#e2e5ec', salud: '#f4e6e4', estudio: '#f0ebdd', hierba: '#cfe6bd', parque: '#c0e0ab', bosque: '#a9d093', deporte: '#a4d391', camposanto: '#cfdcc6', arena: '#f3e5c0', roca: '#dcdedd', hielo: '#f2f8fc', cultivo: '#eef0dd',
  agua: '#8fcaf0', orilla: '#6cb4e4', texAgua: '#2b6f9e', pista: '#d5dae2',
  auto: '#ffb648', autoB: '#d98a1e', troncal: '#ffcb76', troncalB: '#dfa045', primaria: '#ffe1a0', primariaB: '#e0b769', secundaria: '#fff0cd', secundariaB: '#d9c69a', calle: '#ffffff', calleB: '#c5cdd8', servicio: '#fbfcfd', servicioB: '#d3d9e1', peatonal: '#f4f1ea', peatonalB: '#d8d3c8', senda: '#cdbfa8',
  centro: '#ffffff', centroClaro: '#ccd4de', sentido: '#a3aebb', tren: '#aeb6c1', limite: '#a99bb5', planta: '#d9dee5', plantaB: '#c3cad4',
  texto: '#27313f', texCalle: '#46515f', halo: '#ffffff', texSuave: '#66717f', texParque: '#3f7a2f', brillo: 0
};
/* noche: azul profundo; la luz la ponen las calles (farolas cálidas) y las ventanas */
export const NOCHE = {
  suelo: '#101b30', barrio: '#121f37', comercio: '#17233c', industria: '#141f35', salud: '#251f36', estudio: '#1f2335', hierba: '#12302f', parque: '#14382f', bosque: '#0f2d28', deporte: '#184138', camposanto: '#152b30', arena: '#2b2a36', roca: '#1c2536', hielo: '#24344f', cultivo: '#15232f',
  agua: '#0b2a4d', orilla: '#1b4a7a', texAgua: '#6ea8dc', pista: '#26324a',
  auto: '#e0a050', autoB: '#4e3a26', troncal: '#c98f4b', troncalB: '#46372a', primaria: '#a5815a', primariaB: '#332e30', secundaria: '#7a6a5c', secundariaB: '#262a38', calle: '#40506f', calleB: '#0b1424', servicio: '#33415c', servicioB: '#0d1626', peatonal: '#2e3a54', peatonalB: '#0f192b', senda: '#3a4a68',
  centro: '#f3d3a0', centroClaro: '#6d7f9f', sentido: '#8496b5', tren: '#3f4d68', limite: '#5d587c', planta: '#1b2943', plantaB: '#2a3b5b',
  texto: '#eaf1fc', texCalle: '#c4d2e8', halo: '#0b1426', texSuave: '#8fa2c0', texParque: '#79c08c', brillo: 1
};

const cl = ['get', 'class'], nombre = ['coalesce', ['get', 'name:latin'], ['get', 'name']], esp = ['coalesce', ['get', 'name:es'], ['get', 'name:latin'], ['get', 'name']];
const seg = (def, o) => { const m = ['match', cl]; for (const k in o) m.push(k.indexOf('|') > 0 ? k.split('|') : k, o[k]); m.push(def); return m; };
const lin = (...p) => ['interpolate', ['linear'], ['zoom'], ...p], exp = (b, ...p) => ['interpolate', ['exponential', b], ['zoom'], ...p];
const en = (...v) => ['match', cl, v, true, false];

/* ancho de la calzada por tipo y zoom, en píxeles; desde el 16 crece como el ancho real de la calle */
const ANCHO = {
  5: [.8, .5, 0, 0, 0, 0, 0], 8: [2, 1.5, .8, .3, 0, 0, 0], 11: [3.6, 3, 2.2, 1.4, .7, .25, 0], 13: [5, 4.6, 3.8, 3, 2, 1, .4], 14.5: [7, 6.6, 5.8, 4.8, 3.8, 2.6, 1.2], 16: [13, 13, 12, 10.5, 9, 7.2, 3.6], 18: [46, 46, 44, 38, 33, 27, 14], 20: [178, 178, 170, 148, 128, 104, 54]
};
const TIPOS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor|busway|bus_guideway|raceway', 'service|track'];
const ancho = (mas = 0) => exp(1.7, ...Object.keys(ANCHO).map(Number).sort((a, b) => a - b).flatMap(z => {
  const o = {}; TIPOS.forEach((t, i) => { o[t] = ANCHO[z][i] ? ANCHO[z][i] + mas * (z < 11 ? .5 : z < 15 ? 1 : z < 17 ? 1.4 : z < 19 ? 2.4 : 5) : 0; });
  return [z, ['*', seg(0, o), ['case', ['==', ['get', 'ramp'], 1], .62, 1]]];
}));

export function estilo(clave) {
  const n = clave === 'oscuro', C = n ? NOCHE : DIA, L = [], src = 'openmaptiles';
  const capa = (id, type, sl, o) => L.push(Object.assign({ id, type, source: src, 'source-layer': sl }, o));
  L.push({ id: 'fondo', type: 'background', paint: { 'background-color': C.suelo } });

  /* ---- suelo ---- */
  capa('zonas', 'fill', 'landuse', { minzoom: 10, filter: ['match', cl, ['residential', 'suburb', 'neighbourhood', 'quarter', 'commercial', 'retail', 'industrial', 'garages', 'hospital', 'school', 'university', 'college', 'kindergarten', 'library', 'railway', 'military'], true, false],
    paint: { 'fill-color': seg(C.barrio, { 'commercial|retail': C.comercio, 'industrial|garages|railway|military': C.industria, hospital: C.salud, 'school|university|college|kindergarten|library': C.estudio }), 'fill-opacity': lin(10, .4, 13, 1) } });
  capa('cubierta', 'fill', 'landcover', { paint: { 'fill-color': seg(C.hierba, { wood: C.bosque, farmland: C.cultivo, sand: C.arena, rock: C.roca, ice: C.hielo, wetland: C.hierba }), 'fill-opacity': lin(5, .55, 10, .85, 15, 1) } });
  capa('parques', 'fill', 'park', { minzoom: 9, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.parque, 'fill-opacity': lin(9, .35, 13, .55, 15, .5) } });
  capa('recreo', 'fill', 'landuse', { minzoom: 12, filter: en('cemetery', 'pitch', 'stadium', 'track', 'playground', 'zoo', 'theme_park'), paint: { 'fill-color': seg(C.deporte, { cemetery: C.camposanto, 'zoo|theme_park': C.parque, playground: C.hierba }) } });
  capa('recreo-linea', 'line', 'landuse', { minzoom: 15.5, filter: en('pitch', 'track'), paint: { 'line-color': n ? '#4b7a69' : '#ffffff', 'line-opacity': .75, 'line-width': 1.2 } });
  capa('rios', 'line', 'waterway', { minzoom: 8, filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': C.agua, 'line-width': exp(1.5, 8, .5, 13, seg(1, { 'river|canal': 3 }), 18, seg(4, { 'river|canal': 16 })) } });
  capa('agua', 'fill', 'water', { filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': C.agua, 'fill-antialias': true } });
  capa('orilla', 'line', 'water', { minzoom: 11, filter: ['!=', ['get', 'brunnel'], 'tunnel'], layout: { 'line-join': 'round' }, paint: { 'line-color': C.orilla, 'line-opacity': n ? .7 : .55, 'line-width': lin(11, .5, 15, 1.4, 18, 3), 'line-blur': lin(13, 0, 18, 2) } });
  capa('pistas', 'fill', 'aeroway', { minzoom: 11, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.pista } });
  capa('pistas-linea', 'line', 'aeroway', { minzoom: 11, filter: en('runway', 'taxiway'), paint: { 'line-color': C.pista, 'line-width': exp(1.6, 11, seg(1, { runway: 3 }), 16, seg(9, { runway: 36 })) } });

  /* ---- calles ---- */
  const color = seg(C.calle, { motorway: C.auto, trunk: C.troncal, primary: C.primaria, secondary: C.secundaria, 'service|track': C.servicio }), borde = seg(C.calleB, { motorway: C.autoB, trunk: C.troncalB, primary: C.primariaB, secondary: C.secundariaB, 'service|track': C.servicioB });
  const orden = seg(1, { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, 'service|track': 0 }), via = en('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'busway', 'bus_guideway', 'raceway');
  const linea = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], br = ['get', 'brunnel'], red = { 'line-cap': 'round', 'line-join': 'round' };
  capa('plazas', 'fill', 'transportation', { minzoom: 13, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.peatonal, 'fill-outline-color': C.peatonalB } });
  capa('tunel-borde', 'line', 'transportation', { minzoom: 12, filter: ['all', linea, via, ['==', br, 'tunnel']], layout: { 'line-join': 'round', 'line-sort-key': orden }, paint: { 'line-color': borde, 'line-width': ancho(2), 'line-dasharray': [.6, .35], 'line-opacity': .55 } });
  capa('tunel', 'line', 'transportation', { minzoom: 12, filter: ['all', linea, via, ['==', br, 'tunnel']], layout: { 'line-join': 'round', 'line-sort-key': orden }, paint: { 'line-color': color, 'line-width': ancho(), 'line-opacity': n ? .35 : .5 } });
  if (n) { // resplandor de las farolas
    capa('farolas', 'line', 'transportation', { minzoom: 11, filter: ['all', linea, ['!=', br, 'tunnel'], en('motorway', 'trunk', 'primary', 'secondary', 'tertiary')], layout: red, paint: { 'line-color': '#ffab52', 'line-width': exp(1.6, 11, seg(4, { 'motorway|trunk': 9, primary: 7 }), 16, seg(26, { 'motorway|trunk': 42, primary: 38, secondary: 32 }), 18, seg(70, { 'motorway|trunk': 110, primary: 100, secondary: 86 })), 'line-blur': exp(1.6, 11, 4, 16, 20, 18, 52), 'line-opacity': lin(11, .12, 14, .22, 17, .34) } });
    capa('farolas-calle', 'line', 'transportation', { minzoom: 14.5, filter: ['all', linea, ['!=', br, 'tunnel'], en('minor', 'service')], layout: red, paint: { 'line-color': '#ffc27c', 'line-width': exp(1.6, 15, 9, 18, 46), 'line-blur': exp(1.6, 15, 6, 18, 34), 'line-opacity': lin(14.5, 0, 16, .20, 18, .30) } });
  }
  capa('sendas', 'line', 'transportation', { minzoom: 14.5, filter: ['all', linea, en('path'), ['!=', br, 'tunnel'], ['!=', ['get', 'subclass'], 'pedestrian']], layout: red, paint: { 'line-color': C.senda, 'line-width': lin(14.5, .5, 17, 1.4, 19, 3), 'line-opacity': n ? .55 : .6, 'line-dasharray': [2, 1.6] } });
  capa('peatonal-borde', 'line', 'transportation', { minzoom: 14, filter: ['all', linea, en('path'), ['==', ['get', 'subclass'], 'pedestrian'], ['!=', br, 'tunnel']], layout: red, paint: { 'line-color': C.peatonalB, 'line-width': exp(1.7, 14, 2, 16, 7.5, 18, 26) } });
  capa('peatonal', 'line', 'transportation', { minzoom: 14, filter: ['all', linea, en('path'), ['==', ['get', 'subclass'], 'pedestrian'], ['!=', br, 'tunnel']], layout: red, paint: { 'line-color': C.peatonal, 'line-width': exp(1.7, 14, 1.2, 16, 5.8, 18, 22) } });
  for (const [s, f] of [['', ['all', linea, via, ['match', br, ['tunnel', 'bridge'], false, true]]], ['puente-', ['all', linea, via, ['==', br, 'bridge']]]]) {
    if (s) capa('puente-sombra', 'line', 'transportation', { minzoom: 14, filter: f, layout: { 'line-join': 'round' }, paint: { 'line-color': n ? '#02060f' : '#5d6b80', 'line-width': ancho(5), 'line-blur': lin(14, 2, 18, 9), 'line-opacity': .35, 'line-translate': [2, 3] } });
    capa(s + 'calle-borde', 'line', 'transportation', { minzoom: 6, filter: f, layout: { 'line-cap': s ? 'butt' : 'round', 'line-join': 'round', 'line-sort-key': orden }, paint: { 'line-color': borde, 'line-width': ancho(2), 'line-opacity': lin(6, 0, 9, 1) } });
    capa(s + 'calle', 'line', 'transportation', { minzoom: 4.5, filter: f, layout: Object.assign({ 'line-sort-key': orden }, red), paint: { 'line-color': color, 'line-width': ancho() } });
  }
  /* marcas viales: eje discontinuo y flechas de sentido único */
  capa('eje', 'line', 'transportation', { minzoom: 16, filter: ['all', linea, en('trunk', 'primary', 'secondary', 'tertiary'), ['!=', ['get', 'ramp'], 1], ['match', ['to-string', ['get', 'oneway']], ['1', '-1'], false, true], ['!=', br, 'tunnel']], paint: { 'line-color': seg(C.centroClaro, { 'trunk|primary': C.centro, secondary: n ? C.centro : '#e0c98f' }), 'line-width': lin(16, .7, 18, 1.8, 20, 4), 'line-dasharray': [6, 5], 'line-opacity': lin(16, 0, 16.6, n ? .55 : .95) } });
  capa('carriles', 'line', 'transportation', { minzoom: 15, filter: ['all', linea, en('motorway', 'trunk', 'primary'), ['!=', ['get', 'ramp'], 1], ['==', ['to-string', ['get', 'oneway']], '1'], ['!=', br, 'tunnel']], paint: { 'line-color': C.centro, 'line-width': lin(15, .6, 18, 1.8, 20, 4), 'line-dasharray': [5, 6], 'line-opacity': lin(15, 0, 16, n ? .5 : .95) } });
  capa('tren', 'line', 'transportation', { minzoom: 11, filter: ['all', en('rail', 'transit'), ['!=', br, 'tunnel']], paint: { 'line-color': C.tren, 'line-width': exp(1.5, 11, .6, 15, 1.6, 18, 4) } });
  capa('tren-traviesas', 'line', 'transportation', { minzoom: 15, filter: ['all', en('rail', 'transit'), ['!=', br, 'tunnel']], paint: { 'line-color': C.tren, 'line-width': exp(1.5, 15, 4.5, 18, 13), 'line-dasharray': [.12, .5] } });
  capa('fronteras', 'line', 'boundary', { filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': C.limite, 'line-width': lin(3, .5, 8, 1.6), 'line-dasharray': [3, 2], 'line-opacity': ['match', ['get', 'admin_level'], [2], .9, .45] } });
  /* planta de los edificios: mapa plano y zooms lejanos (de cerca los tapa el relieve) */
  capa('edificios', 'fill', 'building', { minzoom: 13, paint: { 'fill-color': C.planta, 'fill-outline-color': C.plantaB, 'fill-opacity': lin(13, 0, 14, .9) } });
  if (n) capa('farolas-luz', 'symbol', 'transportation', { minzoom: 15.5, filter: ['all', linea, via, ['!=', br, 'tunnel']],
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 58, 'icon-image': 'rv-farola', 'icon-size': exp(1.8, 15.5, .7, 17, 1.5, 19, 4.4), 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-padding': 0 }, paint: { 'icon-opacity': lin(15.5, 0, 16.2, .85) } });
  capa('sentido', 'symbol', 'transportation', { minzoom: 16, filter: ['all', linea, ['match', ['to-string', ['get', 'oneway']], ['1', '-1'], true, false], en('primary', 'secondary', 'tertiary', 'minor', 'service', 'trunk')],
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 130, 'icon-image': 'rv-sentido', 'icon-size': lin(16, .55, 18, 1), 'icon-rotate': ['match', ['to-string', ['get', 'oneway']], '-1', 180, 0], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-padding': 0 }, paint: { 'icon-color': C.sentido, 'icon-opacity': lin(16, 0, 16.5, n ? .55 : .8) } });

  /* ---- textos (por encima de los edificios) ---- */
  const h = { 'text-halo-color': C.halo, 'text-halo-width': 1.6, 'text-halo-blur': .4 };
  for (const [id, sl, f, pl] of [['t-rio', 'waterway', true, 'line'], ['t-lago', 'water_name', linea, 'line'], ['t-mar', 'water_name', ['==', ['geometry-type'], 'Point'], 'point']])
    capa(id, 'symbol', sl, { minzoom: sl === 'waterway' ? 13 : 0, filter: f === true ? ['has', 'name'] : f, layout: { 'text-field': nombre, 'text-font': I, 'text-size': lin(8, 11, 14, 14), 'text-max-width': 7, 'symbol-placement': pl, 'symbol-spacing': 400 }, paint: { 'text-color': C.texAgua, 'text-halo-color': C.halo, 'text-halo-width': n ? 1 : .8 } });
  capa('t-portal', 'symbol', 'housenumber', { minzoom: 18, layout: { 'text-field': ['get', 'housenumber'], 'text-font': R, 'text-size': 10, 'text-padding': 6 }, paint: { 'text-color': C.texSuave, 'text-halo-color': C.halo, 'text-halo-width': 1 } });
  const tCalle = (id, min, f, t, extra) => capa(id, 'symbol', 'transportation_name', { minzoom: min, filter: f, layout: Object.assign({ 'text-field': nombre, 'text-font': t.b ? B : R, 'text-size': t.s, 'text-letter-spacing': .01, 'symbol-sort-key': ['-', 10, orden], 'text-padding': t.p || 4 }, extra), paint: Object.assign({ 'text-color': C.texCalle }, h) });
  const grande = en('motorway', 'trunk', 'primary', 'secondary'), chica = en('tertiary', 'minor', 'service', 'path', 'track');
  /* en plano el nombre sigue la calle; en 3D va de pie, mirando a la cámara, para que se lea entre los edificios */
  const plano = { 'symbol-placement': 'line', 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'viewport', 'symbol-spacing': 260 }, pie = { 'symbol-placement': 'line', 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'symbol-spacing': 420, 'text-max-width': 9 };
  tCalle('t-calle', 15, chica, { s: lin(15, 10.5, 18, 13) }, plano); tCalle('t-via', 12.5, grande, { s: lin(13, 11, 18, 14), b: 1 }, plano);
  tCalle('t-calle-3d', 15.5, chica, { s: lin(15.5, 10.5, 18, 13), p: 16 }, Object.assign({ visibility: 'none' }, pie)); tCalle('t-via-3d', 13, grande, { s: lin(13, 11, 18, 14), b: 1, p: 14 }, Object.assign({ visibility: 'none' }, pie));
  /* carreteras: escudo con los colores de la señalización española (azul autopista y autovía, rojo nacional, naranja el resto) */
  const ref = ['to-string', ['get', 'ref']], ini = ['slice', ref, 0, 1], dos = ['slice', ref, 0, 2];
  capa('t-escudo', 'symbol', 'transportation_name', { minzoom: 8, filter: ['all', ['has', 'ref'], en('motorway', 'trunk', 'primary', 'secondary'), ['<=', ['length', ref], 7]],
    layout: { 'symbol-placement': ['step', ['zoom'], 'point', 11, 'line'], 'symbol-spacing': 380, 'text-field': ref, 'text-font': B, 'text-size': lin(8, 9, 14, 11), 'icon-image': ['case', ['any', ['==', dos, 'AP'], ['==', dos, 'A-'], ['==', cl, 'motorway']], 'rv-escudo-azul', ['==', ini, 'N'], 'rv-escudo-rojo', 'rv-escudo-naranja'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 2, 5], 'text-rotation-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'text-padding': 20 },
    paint: { 'text-color': ['case', ['any', ['==', dos, 'AP'], ['==', dos, 'A-'], ['==', cl, 'motorway'], ['==', ini, 'N']], '#ffffff', '#2a1a05'] } });
  /* lugares de interés útiles al conducir; de cerca, también comercios */
  const icono = ['match', ['get', 'subclass'], ['pharmacy'], 'rv-farmacia', ['fuel'], 'rv-gasolinera', ['charging_station'], 'rv-cargador', ['subway', 'subway_entrance'], 'rv-metro', ['tram_stop', 'station', 'halt'], 'rv-tren', ['bus_station', 'bus_stop'], 'rv-bus', ['supermarket', 'convenience', 'greengrocer', 'butcher'], 'rv-compra',
    ['match', cl, ['fuel'], 'rv-gasolinera', ['parking'], 'rv-parking', ['hospital', 'doctors', 'clinic'], 'rv-hospital', ['railway'], 'rv-tren', ['bus'], 'rv-bus', ['restaurant', 'fast_food', 'food_court'], 'rv-comida', ['cafe', 'bakery', 'ice_cream'], 'rv-cafe', ['bar', 'beer'], 'rv-bar', ['lodging'], 'rv-hotel', ['attraction', 'monument', 'castle', 'art_gallery', 'museum', 'theatre', 'cinema'], 'rv-turismo', ['park', 'garden', 'zoo', 'playground'], 'rv-parque', ['school', 'college', 'library'], 'rv-estudio', ['shop', 'clothing_store', 'grocery'], 'rv-compra', ['bank', 'atm'], 'rv-banco', 'rv-punto']];
  const poi = (id, min, f, op) => capa(id, 'symbol', 'poi', { minzoom: min, filter: f, layout: { 'icon-image': icono, 'icon-size': lin(14, .78, 18, 1), 'text-field': nombre, 'text-font': R, 'text-size': lin(14, 10.5, 18, 12), 'text-anchor': 'top', 'text-offset': [0, 1.05], 'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['to-number', ['get', 'rank'], 99], 'icon-padding': 6, 'text-padding': 6 }, paint: Object.assign({ 'text-color': C.texSuave, 'icon-opacity': op }, h) });
  const rango = n => ['<=', ['to-number', ['get', 'rank'], 99], n], sub = (...v) => ['match', ['get', 'subclass'], v, true, false];
  poi('l-cerca', 16.8, ['all', en('restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'bakery', 'shop', 'grocery', 'bank', 'clothing_store', 'school', 'college', 'library', 'cinema', 'theatre', 'park', 'garden'), ['step', ['zoom'], rango(10), 17.6, rango(30), 18.5, true]], n ? .85 : 1);
  poi('l-farmacia', 16.8, sub('pharmacy'), n ? .85 : 1); poi('l-dormir', 16, ['all', en('lodging', 'parking'), ['step', ['zoom'], rango(8), 17.5, rango(40)]], n ? .85 : 1);
  poi('l-clave', 14, ['any', sub('hospital', 'subway', 'station', 'halt', 'bus_station', 'fuel'), ['all', sub('charging_station'), ['>=', ['zoom'], 16]], ['all', en('attraction', 'castle', 'museum', 'stadium', 'monument'), rango(20)]], n ? .92 : 1);
  capa('t-parque', 'symbol', 'park', { minzoom: 11, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': nombre, 'text-font': I, 'text-size': 11.5, 'text-max-width': 7, 'text-padding': 12 }, paint: Object.assign({}, h, { 'text-color': C.texParque }) });
  /* poblaciones */
  const lugar = (id, f, o, min, max) => capa(id, 'symbol', 'place', Object.assign({ minzoom: min, filter: f, layout: Object.assign({ 'text-field': esp, 'text-font': B, 'text-max-width': 8, 'symbol-sort-key': ['to-number', ['get', 'rank'], 99] }, o), paint: Object.assign({ 'text-color': C.texto }, h, { 'text-halo-width': 1.8 }) }, max ? { maxzoom: max } : {}));
  lugar('t-barrio', en('suburb', 'quarter', 'neighbourhood'), { 'text-size': lin(12, 11, 16, 14), 'text-font': B, 'text-letter-spacing': .03, 'text-padding': 18 }, 12.5, 17); L[L.length - 1].paint['text-color'] = C.texSuave;
  lugar('t-pueblo', en('village', 'hamlet', 'town'), { 'text-size': exp(1.2, 8, seg(9, { town: 11 }), 14, seg(13, { town: 18 })) }, 8, 16);
  lugar('t-ciudad', en('city'), { 'text-size': exp(1.2, 4, 11, 8, 15, 13, 24) }, 4, 14);
  lugar('t-region', en('state', 'province'), { 'text-size': lin(5, 10, 8, 14), 'text-font': I }, 5, 8);
  lugar('t-pais', en('country'), { 'text-size': lin(2, 11, 6, 20) }, 1.5, 7);
  return {
    version: 8, name: n ? 'RutaViva noche' : 'RutaViva día', glyphs: OFM + 'fonts/{fontstack}/{range}.pbf', sources: { openmaptiles: { type: 'vector', url: OFM + 'planet' } }, layers: L,
    sky: n ? { 'sky-color': '#050a18', 'horizon-color': '#22335c', 'fog-color': '#0f1a31', 'sky-horizon-blend': .75, 'horizon-fog-blend': .6, 'fog-ground-blend': .8 } : { 'sky-color': '#6db2ec', 'horizon-color': '#e3eef8', 'fog-color': '#dfe9f3', 'sky-horizon-blend': .7, 'horizon-fog-blend': .6, 'fog-ground-blend': .8 }
  };
}
/* los edificios en relieve van justo debajo de la primera capa de textos */
export const PRIMERA_ETIQUETA = 't-rio';
/* capas de nombres de calle según el modo: [visibles en plano, visibles en 3D] */
export const NOMBRES = [['t-calle', 't-via'], ['t-calle-3d', 't-via-3d']];
