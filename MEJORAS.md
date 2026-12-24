# MEJORAS.md — Plan de mejora de RutaViva GPS

> **Estado final:** hechos todos los ítems de las Fases 0, 1 y 2, salvo los de «No se hace». Pruebas: 255 unitarias (`node --test "tests/unit/*.test.js"`) y 144 e2e (`node tests/run.cjs`: 140 en verde, 2 en vivo que se saltan sin `RV_LIVE=1` y las 2 de `07-capturas`, que necesitan el mapa real), sin `[BUG]` abiertos.

Rama: `mejoras-oficina`. Fuentes: auditorías de arquitecto, revisor (REQUEST CHANGES: 1 ALTA, 12 MEDIAS, 22 BAJAS) y qa (13 bugs). Arnés e2e de qa en `tests/`: 100 tests, 86 pasan, 12 `[BUG]` fallan a propósito y 2 son en vivo (se saltan).

Mesas y dueños:
- **DEV** (desarrollador): lógica, red, voz, `sw.js`, workflow y README.
- **DIS** (diseñador): `index.html` (salvo lo que haga DEV en la Fase 0), `estilos.css`, `ui.js` y el manifiesto.
- **QA**: todo lo que está bajo `tests/**`.
- **REV** (revisor): aprueba.

Regla de oro: en la Fase 1 y la Fase 2 nadie edita un archivo de otra mesa. Si hace falta un cambio de interfaz, se pide por la oficina y solo se admiten cambios **aditivos** (parámetros o claves de handler opcionales).

---

## Decisiones tomadas (vinculantes)

1. **Firma**: clave de publicación privada guardada en secretos de GitHub. Se compila un APK *release* firmado y se borra `firma/debug.keystore`. Los usuarios reinstalan una vez.
   - Si faltan los secretos: se compila un APK de prueba que solo se sube como *artifact*, se emite un aviso `::warning::` y **no se publica Release**. Nunca se publica una Release rota ni sin firmar.
2. **Satélite**: se mantiene Esri, **sin caché sin conexión** de sus teselas y con la atribución completa siempre visible.
3. **Búsqueda**: las sugerencias mientras se escribe salen de **Photon** (`photon.komoot.io`). **Nominatim** se usa solo con Enter o «Buscar» y para la geocodificación inversa, detrás de una cola de ≥1,1 s entre peticiones.
   - Comprobado en vivo: Photon responde **400** con `lang=es` («Supported are: default, de, en, fr»). **No se envía `lang`**: el idioma por defecto ya da los nombres locales en España.
   - Photon devuelve `Access-Control-Allow-Origin: *`.
4. **«Evitar peajes» se ELIMINA** (interruptor de la hoja de rutas y del menú).
   - Comprobado en vivo: `routing.openstreetmap.de` responde `InvalidValue "Exclude flag combination is not supported"`.
   - Además, las rutas de ese servidor no traen `classes` (probado con Bilbao→Donostia por la AP-8: el conjunto de clases sale vacío), así que ni siquiera se puede marcar una ruta como «con peaje».
   - No hay otro servidor gratuito alcanzable que lo soporte. Va a «No se hace».

---

## FASE 0 — División en módulos sin cambiar el comportamiento (solo DEV, nadie más toca código)

Objetivo: separar `app.js` (765 líneas, 56 KB) en módulos ES por responsabilidad, sin cambiar **nada** que el usuario o los tests puedan ver. DIS y QA esperan a que se fusione (estimado ~2–3 h).

### 0.1 Carga
`index.html` termina así, en este orden:
```html
<script src="vendor/maplibre-gl.js"></script>   <!-- clásico, crea window.maplibregl -->
<script src="mapshim.js"></script>              <!-- clásico, crea window.L (el arnés de qa engancha window.L) -->
<script type="module" src="app.js"></script>    <!-- módulo ES: diferido, se ejecuta tras parsear el DOM -->
```
- Funciona en GitHub Pages, en Capacitor (`https://localhost`) y en el servidor del arnés (`.js` → `text/javascript`).
- Ya **no** funciona abriendo `index.html` con `file://`. Se acepta.
- `mapshim.js` y `sw.js` siguen siendo scripts clásicos.

### 0.2 Archivos, dueños y exportaciones
Grafo de dependencias, sin ciclos: `geo ← texto ← navcore`; `estado`; `red`; `voz → estado`; `ui → texto`; `app → todos`. `ui.js` **nunca** importa `app.js`, `red.js` ni `voz.js`.

| Archivo | Dueño (F1+) | Exporta (origen actual) | Reglas |
|---|---|---|---|
| `geo.js` | DEV | `R, rad, hav, bearing, projSeg` (app.js:13-31) y `angDiff(a,b)` nuevo (la diferencia angular 0..180 que hoy está en línea en :670) | Puro: sin DOM, sin red, sin globales |
| `texto.js` | DEV | `fmtDist, fmtVoice, fmtDur, fmtDurV, clock, lower, osmLink, DIR, ANG, ORD, instr` (:32-38, :438-459) | Puro |
| `navcore.js` | DEV | `prep(route)` (:471-481); `matchPosition(N, me) → {i, t, d, done, left}` (:520-525); `currentStep(N, done) → {k, s, dist, nx}` (:529-530); `voiceCue(N, k, dist, s, nx) → {text, urgent} \| null` (:537-545, muta `N.said`); `signWindow(N, from) → {pts, i0, i1, to}` (:566-572); `projectSigns(N, elements, i0, i1)` (:578-587); `parseLimit` (:183-189); `signType` (:559-562); `simPoint(N, pos)` (:628-630) | Puro. Recibe `N` por parámetro y nunca lee el `nav` global |
| `red.js` | DEV | `overpass(q)` (cuerpo de :196, :297, :576), `getRoutes(from, to, mode)` (:375-382), `searchPlaces(v, center)` (:263-271, devuelve datos, no filas HTML), `reverse(p)` (:307-313) | Sin DOM. En F0 conserva exactamente las mismas URLs y los mismos errores |
| `voz.js` | DEV | `Cap, P, isNative` (:9-10), `speak, stopVoice, esVoices` (:47-68), `keepAwake` (:69-76), `shareText` (:77-83). `shareText` recibe `toast` por parámetro (no importa `ui.js`) | Sin DOM salvo `speechSynthesis` y `navigator` |
| `estado.js` | DEV | `LS, settings, saveSettings, places()` (:5-8, :43-45, :229) | Las claves de localStorage quedan congeladas (ver 0.4) |
| `app.js` | DEV | Nada. Es el controlador: estado mutable (`me, last, nav, sim, plan, place, rec, follow, firstFix, watchId, limit…`), mapa y capas (:85-124), `onPos`, `followView`, `startWatch`, velocidad y límite, orquestación de la búsqueda, plan, navegación (`startNav/stopNav/reroute/navUpdate`), señales, simulación, avisos, GPX, acciones del menú, arranque y ganchos `RVIDLE`/`RVMAPERR` (:756-759) | Solo toca el DOM a través de `ui.js`. Excepción: el contenedor del mapa y `map.m` |
| `controlador.js` | DEV | Nada (Fase 2). El controlador que antes estaba en `app.js`; `app.js` queda como arranque: `mapa.js` crea el mapa (si falla llama a `ui.showFatal` y deja `map = null`); si existe, `app.js` carga `controlador.js` con `import()` (sin `await` de nivel superior). `controlador.js` importa `mapa.js`, nunca `app.js` | Igual que `app.js` |
| `extras.js` | DEV | `createRecorder(map)`, `createReports(map)` (Fase 2: grabación GPX y avisos de carretera, sacados del controlador) | Sin HTML: usa `ui.markerHtml`/`ui.reportPopupHtml` |
| `ui.js` | DIS | Ver 0.3 | Todo `innerHTML`, todas las cadenas HTML, `classList` y `style` de la UI |
| `estilos.css` | DIS | El CSS movido tal cual desde `index.html:13-155` | — |
| `index.html` | DIS | Marcado. Las 3 etiquetas `<script>` y los `<link>` de vendor son de DEV | — |
| `mapshim.js`, `sw.js`, `.github/workflows/android.yml`, `package.json`, `vendor/`, `README.md` | DEV | — | — |

Tamaño orientativo: ningún archivo pasa de ~350 líneas.

### 0.3 Interfaz `ui.js` (contrato DEV↔DIS)
`ui.js` exporta lo siguiente. Los handlers son funciones que pasa `app.js`, y la UI nunca llama a la red.

```js
// utilidades
export const $, esc, isLand;
export function toast(text, ms = 2600);
export function liftUi(navOn);                       // hoy :319-324
// botones estáticos: app.js entrega todos los handlers una vez al arrancar
export function bindStatic(h);  // h = { onRecenter, onLocate, onEnd, onVoiceToggle, onShareEta, onMenu, onLayers, onReport, on3D,
                                //       onSearchFocus(v), onSearchInput(v), onSearchEnter(v), onSearchClear(), onSearchEscape() }
// buscador
export function renderRows(rows, h);   // rows: [{ ico:'pin'|'clock'|'star'|'home'|'work'|'car'|'cat:<i>', name, sub, distText, hasPlace }]
                                       // h: { onPick(i), onGo(i), searchRow?: { text, onSearch } }   (searchRow se añade en F1)
export function showResultsMessage(text);   // "Buscando gasolineras cerca…", "Sin conexión"
export function closeResults();
export function setSearchText(v, showClear);
export function renderChips(quick, cats, h); // quick: [{label, ico}], cats: [{label, i}], h: { onQuick(i), onCat(i) }
// hoja inferior
export function closeSheet();
export function renderPlace(p, vm, h);      // vm: { distText }, h: { onNow, onRoutes, onFav, onHome, onWork, onShare }
export function renderCalculating(destName);
export function renderPlanLoading(mode, destName, h);   // h: { onMode(m) }
export function renderPlan(vm, h);   // vm: { mode, sel, routes:[{ durText, distText, etaText, deltaText|null, fastest, label }], showTolls, tolls }
                                     // h: { onMode(m), onSelect(i), onStart(), onSim(), onClose(), onTolls(checked) }
export function renderNoRoute(h);    // h: { onBack }
export function renderMenu(vm, h);   // vm: { hasParking, rec:{ on, lenText|null, hasPts }, places:[{kind,name,addr}], voice:{ on, names:[]|null, sel, rate },
                                     //       signs:{signals,stop,camera,rail,crossing}, limitVoice, tolls }
                                     // h: { onPark, onCar, onRec, onGpx, onClearRec, onGoPlace(i), onRemovePlace(i), onVoice(b), onVoiceName(n),
                                     //       onRate(r), onTestVoice, onSign(k,b), onLimitVoice(b), onTolls(b), onClearReports }
export function renderLayers(vm, h);       // vm: { style, d3 }, h: { onStyle(k), on3D(b) }
export function renderReportGrid(h);       // h: { onPick(type) }
// navegación
export function showNav(on);               // #top, #navTop, #navBot, body.navOn
export function renderNav(vm);   // vm: { icon:{type, modifier}, distText, text, next:null|{text, modifier}, progress:0..1, etaText, remText, sign:null|{type, distText} }
export function setNavText(text);          // "Recalculando…"
export function renderSpeed(vm);           // vm: { show, kmh, limit:null|number, over }
export function setVoiceBtn(on); export function set3DBtn(on); export function showRecenter(on);
// marcadores y elementos visuales que usa app.js
export function markerHtml(kind, arg);     // 'me' | 'pin' | 'fav' (arg 'C'|'T'|'P'|'★') | 'report' (arg type) | 'sign' (arg type)
export function reportPopupHtml(r);
export const SIGN_VIS;  // { signals:{name,color,svg}, stop:…, give_way:…, camera:…, rail:…, crossing:… }  (visual de SIGN :551-558)
export const REP_VIS;   // { police:{name,color,svg}, … }                                             (visual de REP :637-644)
```
- Los datos que no son visuales se quedan en DEV: umbral de aviso y clave de ajuste de `SIGN`, persistencia de `REP` y las consultas de `CATS`.
- `renderNav` recibe textos ya formateados. DIS decide la forma; DEV decide el contenido.
- **Añadidos de la Fase 0** (aditivos, aprobados por REV):
  - `sheetHeight()`: altura actual de `#sheet`, para que `app.js` encuadre la ruta encima sin leer el DOM.
  - `bindStatic(h)` acepta `h.onSheetSwipe()` (opcional): deslizar la hoja hacia abajo la cierra y `app.js` quita la vista previa.
  - `renderNav(vm)`: `vm.sign === undefined` deja `#signP` como está; `null` la oculta; `{type, distText}` la muestra.
- **Añadidos de la Fase 1/2 y del rediseño** (aditivos, opcionales):
  - `showFatal(text)`: capa a pantalla completa (sin WebGL 2).
  - `bindStatic(h)`: `h.onSheetClose()` tras cerrar la hoja con `#shX` (si falta, se usa `h.onSheetSwipe`).
  - `renderRows(rows, h)`: `rows[i].section` abre una sección («Mis sitios», «Recientes») antes de esa fila; `h.searchRow = { text, onSearch }` dibuja la fila «Buscar «texto»» (`.row.sRow`, sin `data-i`); `h.emptyText` sustituye a «Sin resultados» (p. ej. «Buscando…»).
  - `renderPlace(p, vm, h)`: `vm.saved = { fav, home, work }` (booleanos).
  - `renderPlan(vm, h)`: `vm.destName` («Hacia <destino>»); `showTolls`, `tolls` y `onTolls` ya no se usan.
  - `renderMenu(vm, h)`: `vm.parkingText` (p. ej. «Guardado 18:40») y `h.onReport` (acceso «Avisar», `#mRepT`); `tolls`/`onTolls` ya no se usan.
- Firmas de `red.js` tras la Fase 1: `searchPlaces(v, center, signal)` (Nominatim, por la cola), `suggestPlaces(v, center, signal)` (Photon), `nominatim(url, {signal, cache})`, `fetchJSON(url, {timeout, signal, method, body, headers})` (errores con `e.kind` y `e.status`), `getRoutes(from, to, mode, {heading, speed, timeout, signal})`. El `opts = {tolls, onTollFail}` temporal de la Fase 0 desapareció con P1-02.
- Los nombres que se dicen y se muestran en avisos de señales y de carretera (`SIGN_NAME`, `REP_NAME`) están en `texto.js` (DEV); `SIGN_VIS`/`REP_VIS` de `ui.js` solo deciden el aspecto.

### 0.4 Superficie congelada (no se renombra sin acuerdo de DEV, DIS y QA)
- **ids estáticos**: `map top q qx menuB chips results fabs d3B layB repB locB recenter speed kmh kmhV lim navTop nIcon nDist nText nNext signP navBot nEta nRem nVoice nShare nEnd nProg sheet sheetC shX toast`.
  - Tras el rediseño: `#d3B` y `#layB` están dentro de un grupo `.fgrp` (solo el grupo lleva `.glass`); `#shX` es el botón de cerrar de todas las hojas; la etiqueta accesible de `#nEnd` es «Salir de la navegación».
- **ids dinámicos de la hoja**: `pNow pGo pFav pHome pWork pShare go simB cx bk mPark mCar mRec mGpx mClr mList sVoice sVname sRate sTest sLim mRep s3d`. `tolls` y `sToll` ya no existen (P1-02). Nuevo: `mRepT` (acceso «Avisar» del menú). La hoja de rutas mantiene `#cx`, que ahora lleva también la clase `.shX`.
- **atributos**: `data-i data-g data-q data-c data-m data-r data-s data-k data-sg data-go data-rm data-del`.
- **clases que miran los tests**: `.row .rw .goB .chip .seg .rt .on .chk .rp .rmk .pk .pin .me .hide .closed .pill .over .end .sec .dot`.
- **localStorage**: `rv_settings rv_places rv_recent rv_reports rv_rec rv_view rv_zoom rv_mode`.
- **Ganchos**:
  - `window.L` (mapshim).
  - Consola `RVIDLE …` y `RVMAPERR …`.
  - Hashes `#demo3d #demoland #demo2d`. Los usan `tools/captura.mjs` y los tests.

### 0.5 Recursos de terceros en local (también en F0, porque toca el `<head>` antes de que entre DIS)
- **MapLibre 4.7.1**:
  - Obtener con `npm pack maplibre-gl@4.7.1` y copiar `dist/maplibre-gl.js` y `dist/maplibre-gl.css` a `vendor/`.
  - Añadir `vendor/MAPLIBRE-LICENSE.txt` (BSD-3) y `vendor/SHA256SUMS`.
  - Quitar unpkg de `index.html`.
- **Inter**:
  - Obtener con `npm pack @fontsource-variable/inter` y copiar a `vendor/inter/` solo `inter-latin-wght-normal.woff2`, `inter-latin-ext-wght-normal.woff2` y la licencia OFL.
  - Poner el `@font-face` al principio de `estilos.css`.
  - Quitar Google Fonts. El aspecto queda idéntico y se acaba el envío de la IP de cada usuario a Google, que contradecía «sin rastreo».
- El arnés de qa sigue funcionando: su intercepción de unpkg simplemente deja de usarse y el servidor estático sirve `vendor/`.

### 0.6 Empaquetado
- `sw.js`: `V = 'rv-app-8'` y en `SHELL`:
  ```
  './', './index.html', './estilos.css', './app.js', './geo.js', './texto.js', './navcore.js', './red.js', './voz.js', './estado.js', './ui.js', './mapshim.js',
  './vendor/maplibre-gl.js', './vendor/maplibre-gl.css', './vendor/inter/inter-latin-wght-normal.woff2', './vendor/inter/inter-latin-ext-wght-normal.woff2',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'
  ```
  Se quitan las URLs de unpkg.
- `android.yml`, paso «Preparar web» (línea 21):
  ```
  cp -r index.html estilos.css *.js vendor manifest.webmanifest icon-192.png icon-512.png build/www/
  ```
  `*.js` solo coge los de la raíz: `tests/` y `tools/` no se copian. Cualquier `.js` nuevo en la raíz se copia solo, pero sigue habiendo que añadirlo a `SHELL`.
- `package.json` en la raíz:
  ```json
  { "name": "rutaviva-gps", "private": true, "type": "module",
    "scripts": { "test": "node --test \"tests/unit/*.test.js\"", "e2e": "node tests/run.cjs" } }
  ```
  - Los `.cjs` del arnés siguen siendo CommonJS por su extensión.
  - Importante: `node --test` **sin ruta** recogería también los e2e. Usar siempre `node --test "tests/unit/*.test.js"` (con comillas): Node 22 no admite una carpeta como argumento de `--test` (`node --test tests/unit/` falla con `Cannot find module`).
- **Tests unitarios**:
  - Ubicación: `tests/unit/*.test.js`, en ESM con `node:test` y `node:assert/strict`, sin red y en menos de 5 s.
  - En F0, DEV deja solo pruebas de humo de comportamiento correcto actual (por ejemplo `hav`, `bearing`, `prep` con `tests/fixtures/osrm-car.json`).
  - No se fijan bugs en tests.
- **CI**: paso «Tests unitarios» (`node --test "tests/unit/*.test.js"`) antes de «Crear proyecto Capacitor».

### 0.7 Aceptación de la Fase 0 (REV la comprueba)
- [ ] `node --test "tests/unit/*.test.js"` pasa.
- [ ] `node tests/run.cjs`: **los mismos 86 en verde, los mismos 12 `[BUG]` en rojo con el mismo mensaje y 2 saltados**. `RV_KNOWN=1 node tests/run.cjs` sale con 0.
- [ ] `tools/captura.mjs` contra una copia de `build/www` hecha con el nuevo `cp`: 3 capturas con `idle=true` y sin `PAGEERROR`.
- [ ] `grep -n "unpkg\|googleapis" index.html sw.js` no encuentra nada. `app.js` no contiene `innerHTML`, `classList` ni `$(` (salvo el contenedor del mapa).
- [ ] Ningún módulo puro (`geo`, `texto`, `navcore`) referencia `document`, `window` ni `fetch`.

---

## FASE 1 — ALTAS/MEDIAS (DEV y DIS en paralelo, archivos disjuntos)

Formato de cada ítem: **ID · mesa · archivos**, qué se hace, aceptación y test de qa que pasa a verde.

Orden recomendado para DEV: P1-05, P1-06, P1-11, P1-12, P1-08, P1-07, P1-14, P1-01, P1-02, P1-13, P1-09, P1-10, P1-15, P1-17, P1-04, P1-03, P1-16.

DIS: todos sus ítems desde el día 1.

### DEV

**P1-01 · DEV · `red.js`, `app.js` — Búsqueda: Photon al escribir y Nominatim con cola** (revisor ALTA, decisión 3)
- **Sugerencias (Photon)**:
  - Al escribir (≥3 caracteres, 350 ms de espera), petición a `https://photon.komoot.io/api/?q=<v>&limit=8&lat=<c.lat>&lon=<c.lng>`, **sin `lang`**.
  - Se aborta la petición anterior con `AbortController` y hay caché en memoria de 50 consultas.
  - Mapeo de cada resultado:
    - `lat = geometry.coordinates[1]`, `lng = geometry.coordinates[0]`.
    - `name = properties.name || [street, housenumber].join(' ')`.
    - `addr = [street + housenumber, city || locality || district, state]` (unidos con comas, sin vacíos).
    - Se eliminan duplicados por `osm_type + osm_id`.
  - Se ordena por distancia como hoy.
- **Búsqueda completa (Nominatim)**:
  - Solo con Enter o con la fila «Buscar «texto»» (`searchRow` de `renderRows`).
  - URL y `viewbox` actuales, con caché por URL.
- **Cola única de Nominatim** en `red.js` (`nominatim(url)`):
  - Una petición en vuelo como máximo y **≥1100 ms entre inicios**.
  - Por ella pasan también `reverse()`.
- **Pulsación larga**: se ignora un segundo `contextmenu` si llega menos de 1000 ms después del anterior (protege contra la doble pulsación larga, `mapshim.js:25` + nativo).
- **Errores**:
  - Fallo de red (`TypeError`) o modo sin conexión: toast «Sin conexión para buscar». Se mantiene para el test 05:56.
  - HTTP distinto de 2xx, cuerpo con `error` o JSON inválido: toast «El buscador no responde ahora. Inténtalo en un momento».
- **Aceptación**:
  - Escribir «Atocha» letra a letra genera 1 petición a Photon y 0 a Nominatim.
  - Enter genera 1 petición a Nominatim.
  - Dos Enter seguidos dejan ≥1100 ms entre peticiones.
  - Nunca se envía `lang=es`.
- **Tests**:
  - Pasa a verde **05:62 `[BUG]` «búsqueda con respuesta de error de Nominatim»**, cuando qa lo adapte para pulsar Enter (ver §4).
  - QA debe reescribir 02:11, 02:20, `searchAndPick` y el test XSS para el mock de Photon **antes** de que DEV fusione P1-01.

**P1-02 · DEV (`red.js`, `app.js`) + DIS (`ui.js`) — Quitar «Evitar peajes»** (qa MEDIA)
- DEV:
  - `getRoutes` deja de enviar `exclude` y el reintento (:377-379).
  - `app.js` deja de pasar `onTolls` y pasa `showTolls:false`.
  - `settings.tolls` se ignora (no hace falta migrar nada).
  - Quitar la mención del README.
- DIS: `renderPlan` y `renderMenu` dejan de dibujar `#tolls` y `#sToll`.
- **Aceptación**: no hay `#tolls` ni `#sToll` en el DOM y ninguna URL de OSRM contiene `exclude`.
- **Tests**: QA borra 02:86, la aserción `#tolls` de 02:71 y el test en vivo 06:92.

**P1-03 · DEV · `.github/workflows/android.yml`, borrar `firma/`, `README.md` — Firma de publicación** (revisor MEDIA, decisión 1)
1. Secretos: `RV_KEYSTORE_B64`, `RV_KEYSTORE_PASSWORD`, `RV_KEY_ALIAS`, `RV_KEY_PASSWORD`. El usuario genera la clave **una vez y guarda copia fuera de GitHub**:
   ```
   keytool -genkeypair -v -keystore rutaviva-release.jks -alias rutaviva -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 rutaviva-release.jks   # → secreto RV_KEYSTORE_B64
   ```
   Si se pierde la clave, los usuarios tendrán que reinstalar otra vez.
2. Paso `id: firma`:
   - Con `env: KS: ${{ secrets.RV_KEYSTORE_B64 }}`: si `KS` no está vacío, escribe `firmado=true` en `$GITHUB_OUTPUT`.
   - Si está vacío: `firmado=false` y `echo "::warning title=APK sin firmar::Faltan los secretos RV_KEYSTORE_*: se compila un APK de PRUEBA y no se publica Release"`.
3. Con `firmado == 'true'`:
   - Decodificar a `$RUNNER_TEMP/rv.jks`.
   - Compilar:
     ```
     ./gradlew assembleRelease -Pandroid.injected.signing.store.file=$RUNNER_TEMP/rv.jks \
       -Pandroid.injected.signing.store.password="$RV_KEYSTORE_PASSWORD" \
       -Pandroid.injected.signing.key.alias="$RV_KEY_ALIAS" \
       -Pandroid.injected.signing.key.password="$RV_KEY_PASSWORD"
     ```
   - Verificar con `$ANDROID_HOME/build-tools/<última>/apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk`. **El paso falla** si la salida contiene `CN=Android Debug`.
   - Borrar `rv.jks` en un paso con `if: always()`.
4. Con `firmado == 'false'`: `assembleDebug` con la clave de depuración autogenerada del runner, y `upload-artifact` con el nombre `RutaViva-PRUEBA-sin-firma-de-publicacion`.
5. Antes de compilar: `sed -i "s/versionCode 1/versionCode ${{ github.run_number }}/; s/versionName \"1.0\"/versionName \"1.${{ github.run_number }}\"/" build/android/app/build.gradle`.
6. El paso de Release solo corre con `if: steps.firma.outputs.firmado == 'true' && github.ref == 'refs/heads/main'`. Su `body` avisa: «Esta versión usa una firma nueva. Si tienes instalada una versión anterior a v1.<N>, desinstálala antes (se borrarán tus sitios guardados y avisos) e instala esta. Solo hace falta una vez».
7. `git rm -r firma/` y quitar el paso «Firma fija». En el README: modelo de confianza, la reinstalación única y que la clave antigua se considera comprometida (sigue en el historial de git).
- **Aceptación**:
  - Un fork sin secretos termina en verde con el aviso y **sin Release**.
  - Con secretos, la Release lleva `RutaViva-GPS.apk` firmado (no de depuración, `debuggable=false`) y con `versionCode` = número de ejecución.

**P1-04 · DEV (`app.js` `SAT`, `sw.js`) + DIS (`estilos.css`) — Esri: sin caché y con atribución completa** (revisor MEDIA, decisión 2)
- DEV:
  - Quitar `arcgisonline\.com` de la expresión `TILE` (`sw.js:5`). Esas peticiones ya no pasan por el SW.
  - En `SAT.sources.sat.attribution` (:90) poner «Imágenes: Esri, Maxar, Earthstar Geographics y la comunidad de usuarios de GIS | Powered by Esri».
- DIS:
  - Borrar `index.html:27` (que ocultaba la atribución en navegación y con la hoja abierta).
  - La atribución compacta (ⓘ) debe quedar visible siempre, sin chocar con `#fabs`, `#navBot` ni `#sheet`. Por ejemplo, arriba a la derecha bajo `#top` o encima de la hoja.
- **Aceptación**:
  - En satélite, `.maplibregl-ctrl-attrib` es visible en navegación y con la hoja abierta, y contiene «Esri».
  - La caché `rv-tiles-*` no contiene ninguna URL de `arcgisonline`.

**P1-05 · DEV · `app.js` (y `acceptFix` en `navcore.js`) — GPS: filtrado, permiso denegado y `ensureMe`** (revisor MEDIA ×2, qa MEDIA ×2, arquitecto N5)
- **Función pura `acceptFix(last, cur, navigating)`** en `navcore.js`:
  - Descarta un fijo si `cur.t <= last.t`.
  - Con `navigating` y `acc > 75`: mueve la flecha pero **no** alimenta `navUpdate`, la velocidad ni el límite.
  - Velocidad: se usa `coords.speed` si es válida. Si no, `d/dt` solo con `dt ≥ 0.5 s`. Una velocidad calculada > 70 m/s se ignora y se conserva la anterior.
  - Rumbo: el del GPS si es válido y v > 1,5 m/s. Si no, el calculado solo cuando v > 1,5 m/s y `d > max(5, acc)`. En otro caso se conserva.
  - **No limitar por tiempo real**: el arnés envía fijos cada 30-120 ms con velocidad explícita.
- **Simulación**: al pararla (`stopNav`/`sim`), `last = null`, para que el primer fijo real no calcule una velocidad absurda.
- **Permiso denegado** (`onPosErr`, `e.code === 1`):
  - `navigator.geolocation.clearWatch(watchId); watchId = null; geoDenied = true;`.
  - El toast conserva «Activa el permiso de ubicación…» (05:29 espera `/permiso de ubicación/`).
  - Si existe `navigator.permissions`: `query({name:'geolocation'})` y en `onchange` a `granted` → `startWatch()`.
- **`ensureMe`**:
  - Si `geoDenied`, reintenta `startWatch()` y espera ≤1,5 s.
  - Si sigue denegado: toast «Sin permiso de ubicación: actívalo en los ajustes del teléfono» y `return false` (sin esperar 15 s).
- **Aceptación**: con precisión 500 m no recalcula (05:51 sigue verde).
- **Tests**: pasan a verde **05:22 `[BUG]`** (mensaje del permiso en <3 s) y **05:29 `[BUG]`** (denegado → concedido → `#locB` muestra `.me`).

**P1-06 · DEV · `voz.js` (+ un gancho en `app.js`) — Volver a pedir la pantalla activa** (revisor y qa MEDIA)
- `document.addEventListener('visibilitychange', …)`: si la página está visible, hay navegación y no hay bloqueo, se vuelve a pedir `navigator.wakeLock.request('screen')`.
- Se escucha `wake.addEventListener('release', () => wake = null)`.
- `keepAwake(on)` guarda la intención en `wantAwake`.
- **Tests**: pasa a verde **06:19 `[BUG]`** (`__wl.req === 2`).

**P1-07 · DEV · `red.js`, `app.js` — Recálculo robusto** (revisor MEDIA, arquitecto N8)
- `getRoutes(from, to, mode, {bearing, timeout = 12000})` usa `fetchJSON` (P1-14). Añade `&bearings=${Math.round(h)},45;` si v > 3 m/s y hay rumbo.
- En `reroute`:
  - Un solo recálculo en vuelo (`N.rerouting`) con `N.reSeq` creciente. Una respuesta cuyo `seq` no sea el último o con `nav !== N` se descarta.
  - Tras un fallo, `N.reFail++` y el siguiente intento solo cuando `Date.now() - N.lastRe ≥ min(60, 8·2^(reFail-1)) s`.
  - «Recalculando ruta» se dice solo si `reFail === 0`. El toast de fallo, solo en el primer fallo de cada racha.
  - Al volver a la ruta, `reFail = 0`.
- Función pura `retryDelay(n)` en `navcore.js`, con test unitario.
- **Aceptación**:
  - Sin red y fuera de ruta durante 60 s: ≤4 peticiones de OSRM y 1 sola voz «Recalculando».
  - Si una respuesta lenta llega después de una rápida, gana la rápida.
- **Tests**: el test e2e «recálculo sin red» sigue verde.

**P1-08 · DEV · `navcore.js`, `app.js` — Señales: generación de ruta, una sola capa y poda** (arquitecto N1, revisor MEDIA)
- `prep()` asigna `gen` (contador global) y `reroute` resetea `N.signs = []`, `N.signsTo = null` y `N.signBusy = false`.
- `fetchSigns` captura `gen` y las referencias `c`/`cum`. Al volver descarta el resultado si `nav !== N || N.gen !== gen`, y solo toca `signBusy` si `gen` coincide.
- **Dibujo**: se sustituyen los `L.marker` de señales por **una** fuente GeoJSON `rv-signs` con una capa `circle`:
  - Color por tipo desde `SIGN_VIS[type].color`, radio 7 y borde blanco de 2.
  - Se vuelve a añadir en `map.on('styleload')`.
  - Solo contiene señales con `at` entre `done - 200` y `done + 3000` y se actualiza con `setData` cuando `done` avanza ≥200 m o cambian los ajustes de señales.
  - Las señales con `at < done - 200` se eliminan de `N.signs`.
  - El aviso en pastilla (`#signP`) no cambia.
- **Aceptación**: tras un recálculo, las señales corresponden a la ruta nueva (`at` finito y creciente). En una ruta de 30 km hay ≤1 fuente y 0 marcadores DOM de señal.
- **Tests**: QA ajusta los tests de señales que cuenten marcadores DOM, si los hay (los `.rmk` actuales son de avisos y no cambian).

**P1-09 · DEV · `navcore.js` — Umbrales de voz según la velocidad** (revisor MEDIA)
- Coche, con v = velocidad suavizada (EMA α = 0,3, m/s): `far = max(1000, 35v)`, `near = max(300, 12v)`, `now = max(45, 4v)`.
- Bici y a pie: fijos como hoy, `[250, 80, 20]` y `[120, 40, 12]`. Los tests de 06 dependen de ellos.
- La distancia hablada sale de `fmtVoice` (redondeada).
- **Aceptación** (unitario): a 33 m/s, «Ahora» se dispara a ≥130 m. A 14 m/s el texto es «En 300 metros…» (03 sigue verde).

**P1-10 · DEV · `navcore.js` — Ajuste a la ruta según el sentido de marcha y llegada solo en ruta** (arquitecto N3, revisor BAJA :521-526)
- En `matchPosition`, el reescaneo completo (cuando `d > 60`) solo acepta segmentos con `angDiff(rumbo del segmento, me.heading) ≤ 90` si v > 3 m/s. Si no hay ninguno, `d = Infinity` y cuenta como fuera de ruta.
- Se penalizan los saltos hacia atrás de más de 200 m.
- **Llegada**: `(left < 25 && d ≤ tol) || hav(me, dest) < 20`.
- **Aceptación** (unitario, ida y vuelta sintética por la misma calle): circulando en la ida, `done` no salta a la vuelta, y no se declara la llegada lejos de la ruta.

**P1-11 · DEV · `app.js` — Carrera al planificar ruta** (arquitecto N2, revisor BAJA, provoca TypeError)
- Código:
  ```js
  const P = plan = {…}; const rs = await getRoutes(…); if (plan !== P) return; P.routes = rs; renderPlan()
  ```
- Lo mismo en `goNow`, con `navSeq`.
- **Aceptación**: cambiar coche → bici → coche con una respuesta de bici retrasada no da `pageerror` y la hoja muestra la ruta del último modo.

**P1-12 · DEV · `voz.js` — Cola de voz idempotente** (arquitecto N4, revisor BAJA)
- Cada frase lleva un `token`. `done(token)` ignora tokens viejos y es idempotente.
- El temporizador de seguridad pasa a `max(9000, 80 ms × caracteres / rate)`.
- `stopVoice` invalida el token en curso.
- **Aceptación** (e2e con el espía de `speechSynthesis`): una frase urgente cortando a otra no duplica la siguiente, y el resumen inicial largo no se corta.

**P1-13 · DEV · `texto.js` — Español correcto en las indicaciones** (arquitecto N6, qa y revisor BAJA con test `[BUG]`)
- `fmtVoice`:
  - < 50 m: redondeo a 10 («20 metros»).
  - < 950 m: redondeo a 50.
  - 950–1049 m: «un kilómetro».
  - Resto: «1,5 kilómetros», «12 kilómetros».
- `fmtDurV`: «un minuto», «una hora», «una hora y un minuto», «2 horas y 5 minutos».
- `fmtDist`: 995 → «1 km» (no «1000 m»).
- `instr`:
  - Para `arrive` en avisos previos: «llegarás a tu destino». En el momento: «Has llegado a tu destino».
  - `notification` o tipo sin modificador: «Continúa por X», o «Sigue la ruta».
  - `continue` + `uturn`: «Haz un cambio de sentido».
  - `end of road` + `straight`: «Al final de la vía, continúa».
  - `off ramp`/`on ramp`: usar `s.destinations` y `s.exits` si existen («Toma la salida 12 hacia Toledo»).
- **Tests**: pasan a verde **06:41 `[BUG]`** («Ruta de un kilómetro, unos un minuto…»; la frase debe ser «unos 1 minuto» o «un minuto», ajustar a «Ruta de un kilómetro, un minuto.») y **06:47 `[BUG]`**.

**P1-14 · DEV · `red.js`, `app.js` — `fetchJSON` con tiempo límite y Overpass con moderación** (arquitecto N8/N9, revisor BAJA)
- `fetchJSON(url, {timeout, signal, method, body})` usa `AbortSignal.timeout` combinado con `signal`. Errores tipados: `offline | timeout | http(status) | server | parse`. Todas las llamadas de `red.js` pasan por aquí.
- `overpass(q)`:
  - Una petición a la vez y timeout de 10 s.
  - Ante un 429/504, pausa global de 60 s.
  - Si falla, un reintento contra `https://overpass.kumi.systems/api/interpreter`. Si ese host no es alcanzable, solo la pausa.
- **Límite de velocidad**:
  - Solo navegando en coche.
  - Mínimo 30 s o 300 m entre consultas.
  - Se elige la vía con `maxspeed` más cercana al **segmento de ruta** actual (`out geom`), no la primera.
- **Aceptación**: a 72 km/h durante 5 min, ≤10 consultas de límite. Con Overpass caído, la guía sigue (05 sigue verde).

**P1-15 · DEV · `sw.js`, `app.js` — Service worker** (revisor MEDIA)
- **APK**: en `isNative` no se registra. Se desregistran las registraciones existentes y se borran las cachés `rv-*` (APK que ya lo tenían).
- **Web**:
  - Navegación y JS/CSS propios en **red primero con 3 s de tiempo límite** y la caché como respaldo.
  - Teselas de OpenFreeMap en caché primero, como hoy.
  - En `activate` solo se borran las claves que empiezan por `rv-` y no son las actuales.
  - `trim()` va dentro de `e.waitUntil` y captura los errores de cuota.
  - `V = 'rv-app-9'`.
- **Aceptación**: tras desplegar un `app.js` nuevo, la **primera** recarga ya lo ejecuta. Siguen verdes 05:107 («arranca sin conexión») y la comprobación estática de `sw.js`.

**P1-16 · DEV · `android.yml`, `movil/package.json` y `movil/package-lock.json` — CI reproducible** (revisor MEDIA, arquitecto R4)
- `movil/package.json` con versiones **exactas**, todas de la misma versión mayor de Capacitor: `@capacitor/core`, `cli`, `android`, `app`, `share`, `filesystem`, `@capacitor-community/text-to-speech`, `@capacitor-community/keep-awake` y `@capacitor/assets`. Se resuelven con `npm view` el día de la implementación y se elige la versión de cada plugin compatible con esa versión mayor del núcleo.
- Lockfile con `npm i --package-lock-only`. En CI: `cp movil/package*.json build/ && npm ci` sin `--legacy-peer-deps`, y `npx cap assets` usando la versión fijada.
- Acciones fijadas por SHA (`actions/checkout`, `setup-node`, `setup-java`, `upload-artifact`, `softprops/action-gh-release`), con la etiqueta en comentario.
- `permissions: contents: write` a nivel de *job*.
- Disparadores: `push` a `main`, `pull_request` y `workflow_dispatch`. Release solo en `main` (P1-03).
- **Aceptación**: dos ejecuciones seguidas instalan las mismas versiones (`npm ls` idéntico en el log).

**P1-17 · DEV · `voz.js`, `app.js`, `android.yml` — Plugins nativos y botón Atrás** (pregunta abierta del revisor, arquitecto R3)
- Función `plugin(name)`:
  ```js
  Cap?.Plugins?.[name] || (Cap?.isPluginAvailable?.(name) && Cap.registerPlugin ? Cap.registerPlugin(name) : null)
  ```
  Se usa para `TextToSpeech`, `KeepAwake`, `Share`, `Filesystem` y `App`.
- Al arrancar en nativo: `console.log('RVPLUGINS ' + nombres disponibles)`.
- Botón Atrás: `plugin('App')?.addListener('backButton', …)`. Orden:
  1. Cerrar `#results`.
  2. Cerrar la hoja.
  3. En navegación, confirmar con el toast «Pulsa atrás otra vez para salir de la navegación» (2 s).
  4. Si no, `App.minimizeApp()`.
- Añadir `@capacitor/app` a `movil/package.json`.
- **Aceptación**:
  - e2e con un `window.Capacitor` simulado: Atrás cierra la hoja antes que nada.
  - **En un dispositivo** (manual, lo hace el usuario): `RVPLUGINS` lista los 5 plugins y la voz suena por TTS nativo.

### DIS

**P1-D1 · DIS · `estilos.css`, `ui.js` — Compatibilidad con WebView antiguo** (revisor MEDIA, arquitecto R2)
- Variables con valores claros planos en `:root` y oscuros en `@media (prefers-color-scheme: dark)`. Sin `light-dark()`.
- `color-mix` sustituido por `rgba()`.
- Nuevo `ui.showFatal(text)`: una capa a pantalla completa con un mensaje.
- DEV envuelve `L.map(...)` en `try/catch` y llama a `ui.showFatal('Tu dispositivo no puede mostrar el mapa (falta WebGL 2). Actualiza "Android System WebView".')`.
- **Aceptación**:
  - Con `light-dark` desactivado (Chromium con la regla eliminada por CSSOM en un test) los fondos de `#sheet` y `.search` siguen siendo opacos.
  - Con `maplibregl.Map` lanzando una excepción aparece el mensaje y no hay `pageerror` sin capturar.

**P1-D2 · DIS · `estilos.css`, `ui.js` (`liftUi`) — 360×640 con la hoja abierta** (qa MEDIA)
- Con `body.sheetOn` y `max-height: 700px`, ocultar `#fabs` y `#speed`, o limitar `#sheet` a `max-height: calc(100vh - 140px)`. El mapa tiene que seguir mostrando la ruta (≥30 % de la altura).
- **Tests**: pasa a verde **06:83 `[BUG]`**.

**P1-D3 · DIS · `estilos.css` — Horizontal 740×360: «Iniciar» visible** (qa MEDIA)
- En horizontal, la fila `.acts` que contiene `#go` es `position: sticky; bottom: 0` con fondo `var(--bg)`, y la hoja más compacta (`.rt` con menos relleno).
- La hoja ocupa ≤60 % del ancho.
- **Tests**: pasa a verde **06:55 `[BUG]` (740×360)**; 860×412 sigue verde.

**P1-D4 · DIS — Atribución siempre visible.** Ver P1-04.

**P1-D5 · DIS · `ui.js` — Soporte de P1-01 y P1-02**
- `renderRows` dibuja la fila opcional `searchRow` («Buscar «texto»», primera fila, icono de lupa).
- Se quitan `#tolls` y `#sToll`.
- El texto de ayuda del buscador vacío no cambia.

---

## FASE 2 — BAJAS que merece la pena hacer

| ID | Mesa | Archivos | Qué se hace y aceptación | Test que pasa a verde |
|---|---|---|---|---|
| P2-01 | DEV | `app.js` | Favoritos sin duplicados: si existe un `fav` a menos de 30 m, toast «Ya está en favoritos» | **04:138 `[BUG]`** |
| P2-02 | DEV | `app.js` | La grabación se guarda en cada punto nuevo (como mucho 1 escritura/s, `setTimeout` agrupado) y en `pagehide` o al ocultarse la página | **04:111 `[BUG]`** |
| P2-03 | DEV | `app.js` | Al enfocar `#q` con texto, se vuelven a mostrar los últimos resultados (o se busca de nuevo). Las filas sin lugar no son pulsables | **06:77 `[BUG]`** |
| P2-04 | DEV | `estado.js` | `LS.get(k, d)` devuelve `d` si el tipo no coincide (`Array.isArray(d) !== Array.isArray(v)` o `typeof` distinto). `places()` y `reps()` siempre devuelven arrays | **06:130 `[BUG]`** |
| P2-05 | DEV | `texto.js` | Instrucciones de salida con `exits` y `destinations` (si no entraron en P1-13) | unitario |
| P2-06 | DEV | `app.js` | Quitar el código muerto `nav.said[0/1] = [1e9]` (:498) y `x.name ? 1 : 1` (:269) | — |
| P2-07 | DEV | `app.js`, `mapshim.js` | Pellizcar para hacer zoom pausa el seguimiento (`zoomstart` con `originalEvent` en `mapshim.js:20`). Zoom según la velocidad en navegación (17 → 15 a 120 km/h). Rumbo suavizado (EMA circular) | e2e |
| P2-08 | DEV | `app.js` | La flecha se ajusta a la ruta cuando `d ≤ tol` (se muestra el punto proyectado) | e2e visual |
| P2-09 | DEV | `mapshim.js` | `L.circle` real (polígono GeoJSON de 48 lados) para el círculo de precisión. `m.off` del manejador de clic en `Pl.remove()` | e2e |
| P2-10 | DEV | `app.js` | `rv_view`/`rv_zoom`: como mucho 1 escritura cada 5 s y ninguna con `nav`. `trackLine` con `setData` como mucho cada 2 s | — |
| P2-11 | DEV | `app.js` | `clearWatch` cuando la página está oculta y no hay navegación ni grabación; `startWatch` al volver | e2e |
| P2-12 | DEV | `app.js` | `alerted` se vacía en `startNav`. El velocímetro se muestra al entrar en navegación (`renderSpeed` inmediato) | e2e |
| P2-13 | DEV | `app.js` | Búsqueda con Enter: si hay posición, `&bounded=1` en el primer intento y sin límite si no hay resultados (qa: resultados a 8.825 km) | e2e |
| P2-14 | DEV | raíz | `LICENSE`, `.gitignore` (`node_modules/`, `build/`, `tests/.cache/`) y corregir «Ábrelo… ábrelo» en el README | — |
| P2-15 | DIS | `index.html`, `ui.js` | Accesibilidad: `role="status" aria-live="polite"` en `#toast` y `#nText`; `aria-pressed` en `#nVoice` y `#d3B`; `#sheet` con `role="dialog" aria-modal="false" aria-labelledby`; el foco va al `h2` al abrir y vuelve al disparador al cerrar | e2e de accesibilidad |
| P2-16 | DIS | `estilos.css`, `index.html` | Zonas táctiles ≥44 px (`.chip` 38 → 44, `.rnd` 42 → 44). Quitar `maximum-scale=1` (`index.html:5`) | e2e |
| P2-17 | DIS | `estilos.css`, `ui.js` | Sin `backdrop-filter` durante la navegación o con `navigator.deviceMemory ≤ 2` (clase `body.lite`, que pone DIS en `ui.js`) | — |
| P2-18 | DIS | `estilos.css` | En navegación, el toast no tapa `#nNext` ni `#signP` (va bajo `.strip` o encima de `#navBot`) | e2e |
| P2-19 | DIS | `manifest.webmanifest`, nuevos `icon-maskable-512.png` e `icon-maskable-192.png` | Iconos `any` y `maskable` separados (con zona segura del 80 %), `id: "./"`, `theme_color` igual que el `meta` de `index.html:6`. DEV añade los PNG nuevos a `SHELL` y a la lista de copia (el `cp` usa nombres explícitos de PNG) | 01 (manifiesto) |

### No se hace (y por qué)

| Qué | Por qué |
|---|---|
| Evitar peajes | El servidor gratuito no admite `exclude` y no expone clases de vía (comprobado). Haría falta un OSRM o GraphHopper propio o de pago |
| Avisos de carretera compartidos entre usuarios (tipo Waze) | Necesita un servidor y moderación |
| Tráfico en tiempo real / ETA con tráfico | Solo con proveedores de pago |
| Descarga de países sin conexión | Requiere empaquetar teselas (PMTiles o MBTiles) y mucho almacenamiento. Queda como proyecto aparte |
| Navegación con la pantalla apagada | Requiere un servicio en primer plano, ubicación en segundo plano y la declaración de Play. La app mantiene la pantalla encendida |
| Proveedores de pago (MapTiler, Stadia, GraphHopper, clave de ArcGIS) | Decisión del usuario: servicios gratuitos |
| Identificar la app ante Nominatim con `email=` | Requeriría publicar un correo personal del usuario. Se mitiga con la cola, la caché y Photon |
| Publicar en Google Play (AAB, ficha, política de privacidad alojada) | Fuera de alcance. El APK firmado de P1-03 es el paso previo. Si se hace, revisar antes los términos de Esri |
| Empaquetador o TypeScript | Rompería el despliegue estático en GitHub Pages sin compilación. Los módulos ES bastan |
| SRI en CDN | Ya no aplica: MapLibre y la fuente se sirven en local (0.5) |
| e2e en CI | Tarda unos 7 min y necesita Chromium. Se ejecuta en local o por QA; en CI van los tests unitarios |
| Versión para iOS | Sin Mac ni cuenta de desarrollador |

---

## 4. Lo que QA debe añadir o cambiar (solo `tests/**`)

### Unitarios: `tests/unit/*.test.js` (ESM, `node:test`, sin red, <5 s)
- **`geo.test.js`**:
  - `hav` contra distancias conocidas (±0,5 %).
  - `bearing` para N, E, S y O.
  - `projSeg` en los extremos, la proyección perpendicular y el recorte a [0, 1].
  - `angDiff` con el salto 350° ↔ 10° (= 20).
- **`texto.test.js`**:
  - Tabla de `fmtVoice` (20, 49, 50, 990, 1000, 1049, 1500, 12000).
  - `fmtDurV` (60, 120, 3600, 3660, 7500).
  - `fmtDist` (995).
  - `instr` para cada `type × modifier`, incluidos `notification`, `continue` + `uturn`, `end of road` + `straight`, rotonda con salida 3, `off ramp` con `destinations` y `arrive` (aviso previo y momento).
- **`navcore.test.js`** (usa `tests/fixtures/osrm-car.json`):
  - `prep`: los `at` crecen.
  - `matchPosition` sobre puntos remuestreados: `done` crece de forma monótona.
  - Desplazamiento de 80 m: fuera de ruta.
  - Ida y vuelta sintética: sin saltos ni llegada falsa.
  - `voiceCue` a 14 y a 33 m/s: orden y distancias, sin repeticiones.
  - `acceptFix`: precisión 500 en navegación, velocidad calculada > 70 m/s, tiempo no creciente.
  - `retryDelay`: 8, 16, 32, 60, 60.
  - `projectSigns`: un resultado con `gen` viejo se descarta.
- **`red.test.js`** (con `fetch` inyectado y `mock.timers`):
  - Interpretación de Photon y eliminación de duplicados.
  - Ninguna URL de Photon contiene `lang=`.
  - La cola de Nominatim deja ≥1100 ms entre peticiones y la caché evita la segunda.
  - `fetchJSON` clasifica bien `offline`, `timeout`, `http` 429, `server` (`{error}`) y `parse`.

### Cambios en e2e (antes de que DEV fusione P1-01 y P1-02)
- **`lib.cjs`**:
  - Mock de `photon.komoot.io`. Se graba una vez `fixtures/photon-search.json` (`q=Atocha`) con `record-fixtures.cjs`.
  - Opciones `net.suggestBody` y `net.suggestFail`.
  - El modo sin conexión también corta Photon.
  - `searchAndPick` sigue escribiendo y eligiendo una sugerencia.
- **02:11**: al escribir, ≤1 petición a Photon por pausa y 0 a Nominatim.
- **02:20**: con «At» no hay red; Enter genera 1 petición a Nominatim.
- **Test XSS**: el cuerpo malicioso también se inyecta en el mock de Photon.
- **05:62 `[BUG]`**: pulsa Enter (para que el error venga de Nominatim). Añadir el caso equivalente con Photon devolviendo 500.
- **Borrar**: 02:86 (peajes), la aserción `#tolls` de 02:71 y el test en vivo 06:92. Añadir un test en vivo `RV_LIVE=1` que compruebe que Photon responde sin `lang`.
- **Tests nuevos**:
  - Recálculo con respuestas desordenadas (gana la última).
  - Recálculo sin red: ≤4 peticiones en 60 s y 1 sola voz.
  - Carrera de modos en la hoja de rutas: sin `pageerror`.
  - Señales tras un recálculo.
  - Fijos de precisión 500 m y fin de simulación: sin aviso de exceso de velocidad.
  - «Ahora» a 30 m/s se dice a ≥100 m.
  - SW: la primera recarga ejecuta el `app.js` nuevo, no hay URLs de `arcgisonline` en `rv-tiles-*` y no hay registro con un `window.Capacitor` nativo simulado.
  - Atribución visible en navegación y con la hoja abierta, y contiene «Esri» en satélite.
  - Botón Atrás simulado (orden: resultados, hoja, navegación).
  - `light-dark` desactivado: fondos opacos.
  - Fallo de WebGL: mensaje visible.
  - Cola de voz: frase urgente sin duplicados.
- Se mantienen los 12 `[BUG]` hasta que su ítem esté fusionado. Entonces pasan a ser `test` normales: quitar el prefijo `bug(` y el comentario «hoy…».

---

## 5. Lista de aprobación del revisor (por cada PR o fusión)

- [ ] El PR solo toca archivos de su mesa (§0.2) o de su ítem. La superficie de §0.4 no cambia, o el cambio está acordado y anotado aquí.
- [ ] `node --test "tests/unit/*.test.js"` en verde y `node tests/run.cjs` sin fallos nuevos. El número de `[BUG]` en rojo baja exactamente en los tests que indica el ítem.
- [ ] Los módulos puros siguen siendo puros (sin `document`, `window`, `fetch` ni `localStorage`). `app.js` no escribe HTML. `ui.js` no importa `red`, `voz` ni `app`.
- [ ] Todo texto externo que vaya a HTML pasa por `esc()`. Las instrucciones y los nombres de calle van por `textContent`.
- [ ] Ninguna URL de Photon lleva `lang=`. Nominatim solo se llama por la cola, y nunca desde `input`.
- [ ] Todo `fetch` pasa por `fetchJSON` con tiempo límite. Ningún bucle de reintento sin espera.
- [ ] Cada archivo nuevo en la raíz está en `SHELL` y lo copia el `cp` de `android.yml`. `V` se ha subido si cambió algún archivo de la app.
- [ ] `sw.js` no menciona `nominatim`, `routing.openstreetmap`, `overpass`, `photon` ni `arcgisonline`.
- [ ] Workflow: sin secretos en el log (`set +x`, `rv.jks` borrado con `always()`), acciones fijadas por SHA y versiones exactas de npm. Sin secretos no hay Release (aviso visible), y con secretos `apksigner` no muestra `CN=Android Debug`.
- [ ] `firma/` no existe en el árbol y el README explica la reinstalación única.
- [ ] `tools/captura.mjs`: 3 capturas con `idle=true` y sin `PAGEERROR`.
- [ ] Revisión visual de qa a 412×860, 860×412, 740×360 y 360×640 (claro, oscuro y satélite) sin solapes.
- [ ] Sin `test.skip` ni `.only` nuevos, sin `TODO` sin implementar y sin código muerto añadido.

---

## 6. Gráficos 3D (diciembre de 2026)

La disposición de la pantalla no cambia; cambian el mapa, los edificios, el modo noche y el vehículo. Sin bibliotecas nuevas ni servicios con clave: el estilo del mapa va dentro de la app y las teselas siguen siendo las de OpenFreeMap.

| Archivo | Qué hace | Reglas |
|---|---|---|
| `mate.js`, `luz.js` | Matrices y Mercator; posición del sol, `esNoche` y luz de la escena | Puros |
| `estilo.js` | Estilo del mapa, de día y de noche: `estilo('normal' \| 'oscuro')`. Los colores están en `DIA` y `NOCHE` | Puro. `PRIMERA_ETIQUETA` separa el suelo de los textos: detrás solo hay capas `symbol` |
| `iconos.js` | Dibuja con canvas los iconos de lugares, carteles de carretera, señales y farolas | Todo icono `rv-*` que pida el estilo tiene que estar aquí (lo comprueba un test) |
| `ciudad-malla.js` | De la tesela a los triángulos: lee el MVT, estima alturas que faltan, fachadas, tejados y árboles | Puro. Se ejecuta en `ciudad-obrero.js` (worker) |
| `ciudad.js` | Capa WebGL 2 `rv-ciudad`: sombras, fachadas, niebla y edificios transparentes sobre la ruta | Si falla, `escena.js` pone los bloques lisos de MapLibre (`rv-3d`) |
| `vehiculo-op.js`, `vehiculo-malla.js` | Opciones guardadas y modelos generados por código | Puros. Un modelo nuevo: entrada en `COCHES` (malla), en `TIPOS`/`NOMBRE` (op) y tamaño en `LARGO` (`vehiculo.js`) |
| `vehiculo.js` | Dibuja el vehículo en el mapa (`rv-vehiculo`, `rv-faros`), en el garaje y en las miniaturas | |
| `escena.js` | Une todo con el mapa y elige el nivel de calidad | Única puerta para `controlador.js` (`map.escena`) |

- **Orden de las capas:** suelo → ruta → `rv-ciudad` → `rv-faros` → ruta atenuada → `rv-giro` → textos → `rv-signs` → `rv-vehiculo`. En satélite no hay ciudad ni textos, pero el resto del orden es el mismo.
- **Calidad** (`settings.calidad`): `auto`, `alta`, `media` o `baja`. En `auto` se parte de la tarjeta gráfica y se baja un nivel si los cuadros tardan más de 46 ms de media; se recuerda en `rv_gpu`. La geometría en memoria está limitada (190, 110 y 60 MB).
- **Contextos WebGL:** solo hay dos, el del mapa y `contextoEstudio()` (garaje, miniaturas y nombre de la tarjeta). No se crea ninguno más y nunca se llama a `loseContext()`: en Android 14 con la WebView de fábrica, el garaje y el mapa se quedaban en blanco. El escaparate `#gL` es un lienzo 2D al que se copia lo dibujado.
- **Si Android retira la tarjeta gráfica** (`webglcontextrestored`), `escena.js` lanza `recargar` y el controlador vuelve a poner el estilo entero: MapLibre 4 no repone por sí solo las calles, los nombres ni la ruta.
- **`movil/RvTelefono.java`** (el workflow lo copia en el proyecto de Capacitor): `barras({ color, claro })` pone las barras del teléfono a juego con el mapa (`ponTema()`), y `window.RvSeguro` recuerda si la app se cerró de golpe al estrenar los gráficos 3D. En ese caso `escena.sencillos` es `true` y se dibujan los bloques lisos y la flecha hasta que se toque una calidad en Capas.
- **Interfaz añadida:** ids `mVeh gL gOtro gPl calP`; atributos `data-cal data-modelo data-color data-ex`; clases `vCard gEsc gMod gCol gOtro gPl` y `body.v3d`; `html[data-tema]`. Claves nuevas dentro de `rv_settings`: `calidad` y `vehiculo`; aparte, `rv_gpu` y `rv_avisoSencillos`.
- **Pruebas:** `tests/unit/mapa3d.test.js`, `tests/unit/vehiculo.test.js` y `tests/10-graficos.test.cjs`, con una ciudad inventada (`tests/unit/mvt.js`). `node tools/escenas.cjs [filtro]` hace capturas con el mapa real donde haya red.
