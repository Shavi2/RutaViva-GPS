/* hilo aparte que convierte teselas en geometría 3D (ciudad-malla.js) sin frenar el mapa */
import { construir } from './ciudad-malla.js';
self.onmessage = e => {
  const { id, datos, t, op } = e.data;
  try { const g = construir(datos, t, op); self.postMessage({ id, g }, [g.vert, g.idx.buffer, g.arb.buffer]); }
  catch (err) { self.postMessage({ id, error: String(err && err.stack || err).slice(0, 400) }); }
};
