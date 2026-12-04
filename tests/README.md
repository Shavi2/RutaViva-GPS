# Pruebas de RutaViva GPS

Arnés automático con Playwright (Chromium) y `node --test`. No toca el código de la app: abre `index.html` desde un servidor estático mínimo, simula el GPS, espía la voz y sustituye los servidores públicos por respuestas **reales grabadas una vez** (OSRM coche/bici/pie, Nominatim) y datos sintéticos (Overpass), así que es repetible y no castiga a los servidores gratuitos.

## Cómo ejecutarlo

```bash
cd rutaviva-gps
node tests/run.cjs                                   # todo (unos 6-8 min)
node --test --test-concurrency=1 tests/03-navegacion.test.cjs   # un solo fichero
node --test --test-concurrency=1 --test-name-pattern="satélite" "tests/*.test.cjs"   # por nombre
```

Requisitos: Node 22 y el módulo `playwright` ya instalado (se carga con `require('playwright')`; no ejecutes `playwright install`). Usa `--test-concurrency=1`: cada fichero abre un Chromium con WebGL por software y en paralelo se vuelve lento e inestable.

Variables de entorno:

| Variable | Efecto |
|---|---|
| `RV_SHOTS=/ruta` | Carpeta de capturas (por defecto la carpeta `qa-rv` del scratchpad). |
| `RV_REAL_TILES=1` | Usa teselas reales de OpenFreeMap en todos los tests (por defecto, estilo vacío rápido; los tests de demos, 3D y `07-capturas` ya usan mapa real). |
| `RV_KNOWN=1` | Los tests `[BUG]` (fallos conocidos) pasan a "todo" y no ponen en rojo el resultado. Sin esto, fallan mientras el bug exista. |
| `RV_P1=1` | Activa los cambios de e2e de la Fase 1 (MEJORAS.md §4): versiones nuevas de 02:11, 02:20, 02:86, 05:62, el XSS y el test en vivo de peajes/Photon, y los tests de `08-fase1.p1.cjs`. Acepta una lista por item: `RV_P1=P1-01,P1-05`. Sin la variable no cambia nada (línea base de la Fase 0). |
| `RV_LIVE=1` | Activa 2 comprobaciones EN VIVO contra routing.openstreetmap.de (1 petición cada una). |

## Ficheros

- `lib.cjs`: servidor estático, lanzamiento de Chromium, `openApp()` (GPS falso, espía de `speechSynthesis`, mocks de red, recogida de errores), `drive()` para "conducir" por una ruta, `bug()` para marcar fallos conocidos.
- `record-fixtures.cjs`: vuelve a grabar `fixtures/` (8 peticiones en total, con 1,2 s entre ellas). Solo hace falta si cambian las URLs de la app. Overpass puede no responder; entonces se usan datos sintéticos.
- `fixtures/`: respuestas reales de OSRM (Puerta del Sol -> Atocha) y Nominatim.
- `01-carga` carga, tamaños (412x860, 860x412, 360x640), manifest, accesibilidad y demos `#demo3d/#demoland/#demo2d` (esperan `RVIDLE`).
- `02-busqueda-ruta` buscador, rutas coche/bici/pie, alternativas, peajes, Iniciar, Ir ahora, Simular (acelerado x20).
- `03-navegacion` conducción con GPS falso: instrucciones, voz, señales, velocidad/límite, desvío, giro de pantalla, compartir llegada.
- `04-funciones` avisos de carretera, aparcamiento, grabar + GPX, Casa/Trabajo/favoritos, compartir, satélite/oscuro/3D, Menú -> Voz.
- `05-resiliencia` GPS denegado, red caída, Overpass/teselas caídos, sin conexión + service worker.
- `06-extra` pantalla activa, XSS, gramática de la voz, horizontal pequeño, táctil, datos corruptos, comprobaciones en vivo.
- `07-capturas` capturas con mapa real.

## Notas

- El GPS es un `navigator.geolocation` falso inyectado (permite velocidad y rumbo). Solo los tests de `05-resiliencia` con `realGeo`/`playwrightGeo` usan la geolocalización real de Chromium.
- Las voces se comprueban espiando `speechSynthesis.speak` (`app.spoken()`), no se oye nada.
- Los tests marcados `[BUG]` describen el comportamiento correcto y hoy fallan: son la lista de errores abiertos. Cuando se arregle uno, pasará a verde.

## Tests unitarios y e2e de la Fase 1

- Unitarios: `node --test "tests/unit/*.test.js"` (o `npm test`). **Con Node 22 hay que usar el glob entre comillas**: `node --test tests/unit/` (directorio) falla con `Cannot find module`. Duración < 1 s, sin red. Los casos que dependen de un item de la Fase 1 aún sin fusionar llevan `{ todo: 'pendiente de P1-xx' }`: se ejecutan, se ven en el informe como `# TODO` y no rompen el resultado. Al fusionarse el item, quitar el `todo` del `describe` y de sus `test`.
- e2e de la Fase 1, apagados por defecto (ver `RV_P1` arriba). `lib.p1('P1-xx')` decide si un cambio está activo. `08-fase1.p1.cjs` no coincide con `*.test.cjs`: `run.cjs` solo lo añade cuando hay `RV_P1`, así la línea base no cambia ni en el número de tests.
- `lib.cjs`: mock de `photon.komoot.io` (fixture `fixtures/photon-search.json`, `log.photon`, opciones `net.suggestBody` / `net.suggestFail` = `true|'abort'|'500'|'error'|'html'`; responde 400 si la URL lleva `lang=`), `net.offline` corta también Nominatim y Photon, `srv.override['/app.js'] = () => texto` para los tests de service worker, y `app.net` se puede mutar a mitad de test (p. ej. `app.net.routeFail = 'abort'`).
