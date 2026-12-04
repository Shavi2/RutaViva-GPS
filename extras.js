/* Extras del controlador: grabación de recorrido (GPX) y avisos de carretera. Sin HTML: el aspecto está en ui.js */
import { hav, bearing, angDiff } from './geo.js';
import { fmtDist, fmtVoice, REP_NAME } from './texto.js';
import { LS } from './estado.js';
import { isNative, plugin, speak } from './voz.js';
import * as ui from './ui.js';

/* ---------- grabación de recorrido ---------- */
/* se guarda como mucho 1 vez por segundo (y al ocultar o cerrar la página con flush()); la línea se redibuja como mucho cada 2 s */
export function createRecorder(map) {
  const rec = Object.assign({ on: false, pts: [] }, LS.get('rec', {}));
  rec.pts = (Array.isArray(rec.pts) ? rec.pts : []).filter(p => p && isFinite(p.lat) && isFinite(p.lng));
  const line = L.polyline(rec.pts.map(p => [p.lat, p.lng]), { color: '#ff4d3a', weight: 4, dashArray: '6 8' }).addTo(map);
  let saveT = null, savedAt = 0, lineT = null, lineAt = 0;
  const save = () => { clearTimeout(saveT); saveT = null; savedAt = Date.now(); LS.set('rec', rec); };
  const saveSoon = () => { if (saveT) return; const w = 1000 - (Date.now() - savedAt); if (w <= 0) save(); else saveT = setTimeout(save, w); };
  const redraw = () => { clearTimeout(lineT); lineT = null; lineAt = Date.now(); line.setLatLngs(rec.pts.map(p => [p.lat, p.lng])); };
  const redrawSoon = () => { if (lineT) return; const w = 2000 - (Date.now() - lineAt); if (w <= 0) redraw(); else lineT = setTimeout(redraw, w); };
  return {
    rec,
    add(me) {
      const l = rec.pts[rec.pts.length - 1];
      if (l && hav(l, me) < 8) return;
      rec.pts.push({ lat: +me.lat.toFixed(6), lng: +me.lng.toFixed(6), t: me.t });
      redrawSoon(); saveSoon();
    },
    flush() { if (saveT) save(); },
    toggle() { rec.on = !rec.on; save(); return rec.on; },
    clear() { rec.pts = []; rec.on = false; save(); redraw(); },
    length: () => rec.pts.reduce((s, p, i) => i ? s + hav(rec.pts[i - 1], p) : 0, 0),
    async exportGPX(toast) {
      if (rec.pts.length < 2) { toast('La grabación está vacía'); return; }
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="RutaViva" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>RutaViva ${new Date(rec.pts[0].t).toLocaleDateString('es-ES')}</name><trkseg>${rec.pts.map(p => `<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.t).toISOString()}</time></trkpt>`).join('')}</trkseg></trk></gpx>`;
      const name = 'ruta-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.gpx';
      try {
        const fs = plugin('Filesystem'), sh = plugin('Share');
        if (isNative && fs && sh) {
          const w = await fs.writeFile({ path: name, data: xml, directory: 'CACHE', encoding: 'utf8' });
          await sh.share({ title: name, files: [w.uri] }); return;
        }
        const f = new File([xml], name, { type: 'application/gpx+xml' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      } catch (e) { if (!e || e.name !== 'AbortError') toast('No se pudo exportar'); }
    }
  };
}

/* ---------- avisos tipo comunidad ---------- */
/* 1 = el aviso no caduca (radar); 0 = caduca a las 3 horas */
const REP = { police: 0, camera: 1, accident: 0, works: 0, jam: 0, hazard: 0 };
export function createReports(map) {
  const layer = L.layerGroup().addTo(map), alerted = new Set();
  const reps = () => LS.get('reports', []).filter(r => r && typeof r === 'object' && Object.prototype.hasOwnProperty.call(REP, r.type) && isFinite(r.lat) && isFinite(r.lng) && (REP[r.type] || Date.now() - r.t < 3 * 3600e3));
  function draw() {
    layer.clearLayers();
    reps().forEach(r => {
      L.marker([r.lat, r.lng], { icon: L.divIcon({ className: '', html: ui.markerHtml('report', r.type), iconSize: [34, 34] }) })
        .bindPopup(ui.reportPopupHtml(r))
        .addTo(layer);
    });
  }
  map.on('popupopen', e => { const b = e.popup.getElement().querySelector('[data-del]'); if (b) b.onclick = () => { LS.set('reports', reps().filter(r => String(r.id) !== b.dataset.del)); map.closePopup(); draw(); }; });
  return {
    draw,
    add(type, c) { const all = reps(); all.push({ id: Date.now(), type, lat: c.lat, lng: c.lng, t: Date.now() }); LS.set('reports', all); draw(); },
    clear() { LS.set('reports', []); draw(); },
    resetAlerts() { alerted.clear(); },
    /* avisa una vez de cada aviso a menos de 500 m por delante */
    check(me, toast) {
      if (!me || (me.speed || 0) < 3) return;
      reps().forEach(r => {
        const d = hav(me, r); if (d > 500 || alerted.has(r.id)) return;
        if (me.heading != null && angDiff(bearing(me, r), me.heading) > 60) return;
        alerted.add(r.id); const n = REP_NAME[r.type];
        speak(`Atención, ${n.toLowerCase()} a ${fmtVoice(d)}`, false, 'repeat'); toast(n + ' a ' + fmtDist(d), 4000);
      });
    }
  };
}
