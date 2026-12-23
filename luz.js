/* luz del mapa 3D: posición real del sol y ambiente de día, atardecer y noche (puro) */
import { clamp, mix, mix3, smooth, hex } from './mate.js';
const rad = Math.PI / 180;

/* altura y azimut del sol en radianes (azimut desde el norte, en sentido horario). Error < 0,5°: de sobra para la luz del mapa */
export function sol(t, lat, lng) {
  const d = t / 864e5 - .5 + 2440588 - 2451545, M = (357.5291 + .98560028 * d) * rad;
  const L = M + (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M) + .0003 * Math.sin(3 * M)) * rad + 102.9372 * rad + Math.PI, e = 23.4397 * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const H = (280.16 + 360.9856235 * d) * rad + lng * rad - ra, p = lat * rad;
  return {
    alt: Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)),
    az: (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(dec) * Math.cos(p)) + 3 * Math.PI) % (2 * Math.PI)
  };
}
/* ¿es de noche? Con margen para no parpadear en el cambio: oscurece con el sol a -1,5° y aclara a +0,5° */
export const esNoche = (t, lat, lng, antes = false) => sol(t, lat, lng).alt < (antes ? .5 : -1.5) * rad;

const dir = (az, alt) => [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt)]; // x este, y norte, z arriba

/* ambiente para la clave de mapa ('normal' | 'oscuro' | 'satelite'). `s` = sol(...) o null (sol fijo de media tarde).
   Las sombras se quedan siempre legibles: la altura del sol se limita a 30°–58°. */
export function ambiente(clave, s) {
  if (clave === 'oscuro') return {
    noche: 1, sol: dir(140 * rad, 50 * rad), solC: [.060, .085, .165], cieloC: [.048, .070, .145], sueloC: [.050, .046, .060],
    niebla: hex('#0f1a31'), cenit: hex('#050a18'), horizonte: hex('#22335c'), sombra: [.01, .02, .06, .5], farola: hex('#ffb765'), calido: 0
  };
  const alto = s && s.alt > 5 * rad, az = alto ? s.az : 232 * rad, alt = alto ? clamp(s.alt, 30 * rad, 58 * rad) : 44 * rad;
  const c = alto ? 1 - smooth(7 * rad, 24 * rad, s.alt) : 0; // 1 = luz dorada
  return {
    noche: 0, sol: dir(az, alt), solC: mix3([1.02, .96, .86], [1.12, .80, .55], c), cieloC: mix3([.50, .58, .70], [.50, .50, .62], c), sueloC: mix3([.30, .29, .28], [.34, .28, .24], c),
    niebla: mix3(hex('#dfe9f3'), hex('#f3dcc4'), c), cenit: mix3(hex('#5aa5e6'), hex('#6f8fc9'), c), horizonte: mix3(hex('#e3eef8'), hex('#ffd9b0'), c),
    sombra: [.12, .17, .30, mix(.34, .30, c)], farola: hex('#ffb765'), calido: c
  };
}
