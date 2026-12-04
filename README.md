# RutaViva GPS

Un navegador GPS para el móvil, con mapas de OpenStreetMap, rutas para coche, bici y a pie, guía por voz en español, avisos en carretera y grabación de recorridos.

## Qué se ha tomado de cada app

| App | Lo que se ha copiado en RutaViva |
|---|---|
| Google Maps | Buscador de lugares, rutas alternativas con la diferencia de tiempo, modos coche / bici / a pie, vista satélite, compartir tu hora de llegada |
| Waze | Avisos en carretera (policía, radar, accidente, obras, atasco, peligro) con alerta por voz al acercarte, velocímetro y aviso de límite de velocidad |
| Apple Maps | Interfaz limpia, "guardar dónde aparqué" y volver al coche a pie |
| Organic Maps / OsmAnd | Mapas OpenStreetMap, sin anuncios ni rastreo, modo oscuro, grabar el recorrido y exportarlo en GPX |
| Magic Earth | Todo gratis, Casa / Trabajo / favoritos a un toque |

**Voz:** indicaciones de giro en español (a 1 km, 300 m y en el momento), y avisos de semáforos, stop, ceda el paso, radares fijos, pasos a nivel, pasos de peatones y cambios de límite de velocidad. Se elige la voz, su velocidad y qué avisos quieres, en Menú → Voz.

Extra: un botón **Simular** que recorre la ruta solo, para probar la navegación sin salir de casa.

## Opción A: instalarla ya como app web (lo más rápido)

1. Crea un repositorio en GitHub (por ejemplo `rutaviva`) y sube **todos** los archivos de esta carpeta, también la carpeta `.github`.
2. En el repositorio: **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**.
3. Al minuto tendrás una dirección del tipo `https://TU-USUARIO.github.io/rutaviva/`.
4. Ábrela en Chrome en el móvil → menú ⋮ → **Instalar aplicación** (o "Añadir a pantalla de inicio"). En iPhone: Safari → Compartir → "Añadir a pantalla de inicio".

El GPS solo funciona en direcciones con `https://`, y GitHub Pages ya lo es. Necesita un navegador o una WebView de Android basada en Chrome 80 o posterior, con WebGL 2 para el mapa.

## Opción B: APK para Android

Al subir los archivos a la rama `main`, GitHub compila el APK solo:

1. Espera a que termine la compilación (5–8 min, pestaña **Actions**).
2. En la portada del repositorio, a la derecha, entra en **Releases** y descarga **RutaViva-GPS.apk** (desde el móvil también funciona).
3. Ábrelo en el móvil y permite "instalar apps de origen desconocido". La primera vez acepta el permiso de ubicación.

### Firma del APK (quien mantiene el repositorio)

El APK de las Releases va firmado con una clave de publicación propia, guardada como secretos de GitHub. Android solo instala una actualización si viene firmada con la misma clave que la versión instalada.

1. Genera la clave **una sola vez** y guarda una copia fuera de GitHub (si se pierde, los usuarios tendrán que reinstalar otra vez):
   ```
   keytool -genkeypair -v -keystore rutaviva-release.jks -alias rutaviva -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 rutaviva-release.jks
   ```
2. En **Settings → Secrets and variables → Actions** crea los secretos `RV_KEYSTORE_B64` (la salida de `base64`), `RV_KEYSTORE_PASSWORD`, `RV_KEY_ALIAS` y `RV_KEY_PASSWORD`.
3. Opcional: la variable `RV_FIRST_SIGNED` con el número de la primera ejecución firmada, para que el aviso de reinstalación de las Releases cite esa versión.

Sin los secretos (por ejemplo, en un fork o en un pull request) la compilación termina en verde con un aviso, deja un APK **de prueba** como artefacto de la ejecución y **no publica ninguna Release**.

**Cambio de firma:** las versiones antiguas se firmaban con una clave de depuración que estaba en el propio repositorio (`firma/`). Esa clave sigue en el historial de git y se considera comprometida: cualquiera podía firmar con ella un APK que se instalara como actualización de RutaViva. Por eso se ha retirado. Si tienes instalada una versión de antes del cambio, desinstálala una vez (se borran tus sitios guardados y avisos) e instala la nueva; a partir de ahí las actualizaciones se instalan encima.

## Límites de esta versión

- Necesita internet para el mapa, la búsqueda y las rutas. Las zonas ya vistas quedan guardadas y se ven sin conexión, pero no hay descarga de países enteros como en Organic Maps.
- Los avisos de carretera se guardan en tu teléfono; para que los vean otros usuarios (como en Waze) hace falta un servidor.
- Con la pantalla apagada la navegación se pausa; la app mantiene la pantalla encendida mientras navegas.
- Las imágenes de satélite (Esri) no se guardan para verlas sin conexión: sus condiciones no lo permiten.
- Usa los servidores gratuitos de OpenStreetMap, OSRM, Photon (sugerencias al escribir) y Nominatim (búsqueda completa con Enter, como mucho 1 petición por segundo), pensados para uso personal. Para publicarla en Google Play con muchos usuarios, cambia a un proveedor de pago (MapTiler, Stadia Maps, GraphHopper…) o a servidores propios.

## Trabajar en la app con Claude Code

El repositorio trae configurados los agentes de [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) y el comando `/office`. En la carpeta `.claude/`:
- `settings.json` añade el plugin.
- `skills/office/SKILL.md` define `/office`.

La primera vez que abras el repositorio con Claude Code, acepta instalar el plugin cuando te lo pregunte.

- `/office <tarea>` reparte la tarea entre cinco especialistas: arquitecto, desarrollador, diseñadora, QA y revisor.
- `/office ralph <tarea>` hace lo mismo, pero repite hasta que todas las pruebas pasen y el revisor apruebe.
- `/oh-my-claudecode:team 3:executor "<tarea>"` lanza varios agentes del mismo tipo.
- Para usar un especialista concreto, pídelo por su nombre (por ejemplo: «que el security-reviewer revise el código»).

Las pruebas se ejecutan con `npm test` (unitarias) y `node tests/run.cjs` (navegador con GPS simulado, unos 9 minutos). Más detalles en `tests/README.md` y en `MEJORAS.md`.
