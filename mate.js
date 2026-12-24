/* matrices 4x4 (por columnas, como WebGL) y utilidades numéricas (puro: sin DOM, sin red, sin globales) */
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/* '#rrggbb' → [r, g, b] de 0 a 1 */
export const hex = h => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
/* m * (x, y, z, 1) */
export const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
export const translation = (x, y, z) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const scaling = (x, y, z) => new Float64Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
export const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float64Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
export const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float64Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
export function perspective(fovy, aspect, n, f) {
  const t = 1 / Math.tan(fovy / 2);
  return new Float64Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
}
export function lookAt(eye, at, up) {
  const z = norm3([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), x = norm3(cross(up, z)), y = cross(z, x);
  return new Float64Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
export function invert(m) {
  const b00 = m[0] * m[5] - m[1] * m[4], b01 = m[0] * m[6] - m[2] * m[4], b02 = m[0] * m[7] - m[3] * m[4], b03 = m[1] * m[6] - m[2] * m[5], b04 = m[1] * m[7] - m[3] * m[5], b05 = m[2] * m[7] - m[3] * m[6],
    b06 = m[8] * m[13] - m[9] * m[12], b07 = m[8] * m[14] - m[10] * m[12], b08 = m[8] * m[15] - m[11] * m[12], b09 = m[9] * m[14] - m[10] * m[13], b10 = m[9] * m[15] - m[11] * m[13], b11 = m[10] * m[15] - m[11] * m[14];
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!det) return null;
  const d = 1 / det, o = new Float64Array(16);
  o[0] = (m[5] * b11 - m[6] * b10 + m[7] * b09) * d; o[1] = (m[2] * b10 - m[1] * b11 - m[3] * b09) * d; o[2] = (m[13] * b05 - m[14] * b04 + m[15] * b03) * d; o[3] = (m[10] * b04 - m[9] * b05 - m[11] * b03) * d;
  o[4] = (m[6] * b08 - m[4] * b11 - m[7] * b07) * d; o[5] = (m[0] * b11 - m[2] * b08 + m[3] * b07) * d; o[6] = (m[14] * b02 - m[12] * b05 - m[15] * b01) * d; o[7] = (m[8] * b05 - m[10] * b02 + m[11] * b01) * d;
  o[8] = (m[4] * b10 - m[5] * b08 + m[7] * b06) * d; o[9] = (m[1] * b08 - m[0] * b10 - m[3] * b06) * d; o[10] = (m[12] * b04 - m[13] * b02 + m[15] * b00) * d; o[11] = (m[9] * b02 - m[8] * b04 - m[11] * b00) * d;
  o[12] = (m[5] * b07 - m[4] * b09 - m[6] * b06) * d; o[13] = (m[0] * b09 - m[1] * b07 + m[2] * b06) * d; o[14] = (m[13] * b01 - m[12] * b03 - m[14] * b00) * d; o[15] = (m[8] * b03 - m[9] * b01 + m[10] * b00) * d;
  return o;
}
/* mundo Mercator de 0 a 1, como lo usa MapLibre */
export const mercX = lng => (180 + lng) / 360;
export const mercY = lat => (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
export const latOf = y => 360 / Math.PI * Math.atan(Math.exp((180 - y * 360) * Math.PI / 180)) - 90;
export const CIRC = 2 * Math.PI * 6371008.8; // perímetro que usa MapLibre
/* unidades Mercator por metro a una latitud */
export const mercPerMeter = lat => 1 / (CIRC * Math.cos(lat * Math.PI / 180));
