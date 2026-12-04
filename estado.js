/* ajustes y datos guardados en el teléfono (claves rv_* congeladas) */
export const LS = {
  /* devuelve `d` si no hay dato, si está roto o si su forma no coincide con la de `d` (lista/objeto/número…) */
  get(k, d) {
    try {
      const v = JSON.parse(localStorage.getItem('rv_' + k));
      if (v == null) return d;
      if (d !== undefined && (Array.isArray(d) !== Array.isArray(v) || typeof d !== typeof v)) return d;
      return v;
    } catch { return d; }
  },
  set(k, v) { try { localStorage.setItem('rv_' + k, JSON.stringify(v)); } catch {} }
};
export const settings = Object.assign({ voice: true, style: 'auto', tolls: false, rate: 1, voiceName: '', limitVoice: true, d3: true }, LS.get('settings', {}));
settings.signs = Object.assign({ signals: true, stop: true, camera: true, rail: true, crossing: false }, settings.signs || {});
export const saveSettings = () => LS.set('settings', settings);
export const places = () => LS.get('places', []).filter(p => p && typeof p === 'object' && isFinite(p.lat) && isFinite(p.lng));
