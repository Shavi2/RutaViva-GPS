/* formatos e instrucciones en español (puro) */
/* 995 → "1 km"; 1000 → "1 km"; 1500 → "1,5 km" */
export const fmtDist = m => { const r = Math.round(m / 10) * 10; return r < 1000 ? r + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace(/\.0$/, '').replace('.', ',') + ' km'; };
/* distancia hablada: < 50 m de 10 en 10, < 950 m de 50 en 50, «un kilómetro», luego «1,5 kilómetros» */
export const fmtVoice = m => m < 50 ? (Math.round(m / 10) * 10 || 10) + ' metros' : m < 950 ? Math.round(m / 50) * 50 + ' metros' : m < 1050 ? 'un kilómetro' : (m / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' kilómetros';
export const fmtDur = s => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
const mins = n => n === 1 ? 'un minuto' : n + ' minutos';
export const fmtDurV = s => { const m = Math.round(s / 60), h = Math.floor(m / 60), r = m % 60; return h ? (h === 1 ? 'una hora' : h + ' horas') + (r ? ' y ' + mins(r) : '') : mins(m || 1); };
export const clock = d => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const lower = t => t.charAt(0).toLowerCase() + t.slice(1);
export const osmLink = p => `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(5)}&mlon=${p.lng.toFixed(5)}#map=17/${p.lat.toFixed(5)}/${p.lng.toFixed(5)}`;

export const DIR = { left: 'a la izquierda', right: 'a la derecha', 'slight left': 'ligeramente a la izquierda', 'slight right': 'ligeramente a la derecha', 'sharp left': 'muy cerrado a la izquierda', 'sharp right': 'muy cerrado a la derecha', straight: 'recto', uturn: 'de sentido' };
export const ANG = { left: -90, right: 90, 'slight left': -45, 'slight right': 45, 'sharp left': -135, 'sharp right': 135, straight: 0, uturn: 180 };
export const ORD = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava'];
export function instr(s) {
  const m = s.maneuver, t = m.type, mod = m.modifier || '', d = DIR[mod] || '', nm = s.name || s.ref || '', by = nm ? ' por ' + nm : '', to = nm ? ' hacia ' + nm : '';
  const dest = s.destinations ? ' hacia ' + s.destinations : to, exit = s.exits ? String(s.exits).split(';')[0] : '';
  switch (t) {
    case 'depart': return 'Comienza la ruta' + by;
    case 'arrive': return 'Has llegado a tu destino';
    case 'roundabout': case 'rotary': return m.exit ? `En la rotonda, toma la ${ORD[m.exit] || m.exit + 'ª'} salida${to}` : 'Entra en la rotonda' + to;
    case 'exit roundabout': case 'exit rotary': return 'Sal de la rotonda' + to;
    case 'merge': return 'Incorpórate' + (d ? ' ' + d : '') + by;
    case 'on ramp': return 'Toma el acceso' + (d && mod !== 'straight' ? ' ' + d : '') + dest;
    case 'off ramp': return 'Toma la salida' + (exit ? ' ' + exit : d && mod !== 'straight' ? ' ' + d : '') + dest;
    case 'fork': return 'En la bifurcación, mantente ' + (mod.includes('left') ? 'a la izquierda' : mod.includes('right') ? 'a la derecha' : 'recto') + to;
    case 'end of road': return 'Al final de la vía, ' + (mod.includes('left') ? 'gira a la izquierda' : mod.includes('right') ? 'gira a la derecha' : 'continúa') + by;
    case 'continue': case 'new name': return (mod === 'uturn' ? 'Haz un cambio de sentido' : mod === 'straight' || !d ? 'Continúa recto' : 'Continúa ' + d) + by;
    default:
      if (mod === 'uturn') return 'Haz un cambio de sentido' + by;
      if (mod === 'straight') return 'Sigue recto' + by;
      if (!d) return nm ? 'Continúa por ' + nm : 'Sigue la ruta';
      return 'Gira ' + d + by;
  }
}

/* nombres que se dicen y se muestran en avisos (el aspecto visual está en ui.js) */
export const SIGN_NAME = { signals: 'Semáforo', stop: 'Stop', give_way: 'Ceda el paso', camera: 'Radar fijo', rail: 'Paso a nivel', crossing: 'Paso de peatones' };
export const REP_NAME = { police: 'Policía', camera: 'Radar', accident: 'Accidente', works: 'Obras', jam: 'Atasco', hazard: 'Peligro' };
