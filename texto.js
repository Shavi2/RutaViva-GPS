/* formatos e instrucciones en español (puro) */
export const fmtDist = m => m < 1000 ? (Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';
export const fmtVoice = m => m < 1000 ? (Math.round(m / 50) * 50 || 50) + ' metros' : (m / 1000).toFixed(1).replace('.0', '').replace('.', ',') + ' kilómetros';
export const fmtDur = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
export const fmtDurV = s => { const m = Math.round(s / 60), h = Math.floor(m / 60), r = m % 60; return h ? (h === 1 ? 'una hora' : h + ' horas') + (r ? ' y ' + r + ' minutos' : '') : (m || 1) + ' minutos'; };
export const clock = d => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const lower = t => t.charAt(0).toLowerCase() + t.slice(1);
export const osmLink = p => `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(5)}&mlon=${p.lng.toFixed(5)}#map=17/${p.lat.toFixed(5)}/${p.lng.toFixed(5)}`;

export const DIR = { left: 'a la izquierda', right: 'a la derecha', 'slight left': 'ligeramente a la izquierda', 'slight right': 'ligeramente a la derecha', 'sharp left': 'muy cerrado a la izquierda', 'sharp right': 'muy cerrado a la derecha', straight: 'recto', uturn: 'de sentido' };
export const ANG = { left: -90, right: 90, 'slight left': -45, 'slight right': 45, 'sharp left': -135, 'sharp right': 135, straight: 0, uturn: 180 };
export const ORD = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava'];
export function instr(s) {
  const m = s.maneuver, t = m.type, mod = m.modifier || '', d = DIR[mod] || '', nm = s.name || s.ref || '', by = nm ? ' por ' + nm : '', to = nm ? ' hacia ' + nm : '';
  switch (t) {
    case 'depart': return 'Comienza la ruta' + by;
    case 'arrive': return 'Has llegado a tu destino';
    case 'roundabout': case 'rotary': return m.exit ? `En la rotonda, toma la ${ORD[m.exit] || m.exit + 'ª'} salida${to}` : 'Entra en la rotonda' + to;
    case 'exit roundabout': case 'exit rotary': return 'Sal de la rotonda' + to;
    case 'merge': return 'Incorpórate' + (d ? ' ' + d : '') + by;
    case 'on ramp': return 'Toma el acceso' + (d && mod !== 'straight' ? ' ' + d : '') + to;
    case 'off ramp': return 'Toma la salida' + (d && mod !== 'straight' ? ' ' + d : '') + to;
    case 'fork': return 'En la bifurcación, mantente ' + (mod.includes('left') ? 'a la izquierda' : mod.includes('right') ? 'a la derecha' : 'recto') + to;
    case 'end of road': return 'Al final de la vía, gira ' + (mod.includes('left') ? 'a la izquierda' : 'a la derecha') + by;
    case 'continue': case 'new name': return (mod === 'straight' || !d ? 'Continúa recto' : 'Continúa ' + d) + by;
    default:
      if (mod === 'uturn') return 'Haz un cambio de sentido' + by;
      if (mod === 'straight') return 'Sigue recto' + by;
      return 'Gira ' + d + by;
  }
}
