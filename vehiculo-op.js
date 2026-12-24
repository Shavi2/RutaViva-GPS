/* Opciones del vehículo: modelos, colores y comprobación de lo guardado (puro) */
export const TIPOS = ['compacto', 'berlina', 'suv', 'deportivo', 'furgoneta', 'pickup', 'moto', 'flecha'];
export const NOMBRE = { compacto: 'Compacto', berlina: 'Berlina', suv: 'SUV', deportivo: 'Deportivo', furgoneta: 'Furgoneta', pickup: 'Pickup', moto: 'Moto', flecha: 'Flecha' };
export const COLORES = [['Azul RutaViva', '#1f5cff'], ['Rojo', '#d5161f'], ['Blanco', '#f2f4f6'], ['Negro', '#14171c'], ['Plata', '#aeb6c0'], ['Grafito', '#4a525e'], ['Verde', '#0f7a4d'], ['Turquesa', '#12a5b0'], ['Amarillo', '#f5b70a'], ['Naranja', '#f2600c'], ['Rosa', '#e2559a'], ['Morado', '#6a35d6']];
export const DEFECTO = { modelo: 'compacto', color: '#1f5cff', techo: '', acabado: 'brillo', llanta: 'radios', franjas: false, aleron: false, baca: false, techoSolar: true, matricula: 'RUTAVIVA', tam: 1 };
const HEX = /^#[0-9a-f]{6}$/i;
/* deja solo valores conocidos (lo guardado puede ser viejo o estar tocado) */
export function limpiarVehiculo(v) {
  const o = Object.assign({}, DEFECTO), q = v && typeof v === 'object' ? v : {};
  if (TIPOS.includes(q.modelo)) o.modelo = q.modelo;
  if (HEX.test(q.color)) o.color = q.color.toLowerCase();
  if (q.techo === '' || HEX.test(q.techo)) o.techo = q.techo;
  if (['brillo', 'metal', 'mate'].includes(q.acabado)) o.acabado = q.acabado;
  if (['radios', 'multi', 'aero'].includes(q.llanta)) o.llanta = q.llanta;
  for (const k of ['franjas', 'aleron', 'baca', 'techoSolar']) if (typeof q[k] === 'boolean') o[k] = q[k];
  if (typeof q.matricula === 'string') o.matricula = q.matricula.toUpperCase().replace(/[^A-Z0-9ÑÇ -]/g, '').slice(0, 9);
  if ([.8, 1, 1.3].includes(q.tam)) o.tam = q.tam;
  return o;
}
