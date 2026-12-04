/* Pequeña capa compatible con la parte de Leaflet que usa la app, montada sobre MapLibre (mapa vectorial con 3D) */
(function () {
  const LL = a => Array.isArray(a) ? { lat: a[0], lng: a[1] } : { lat: a.lat, lng: a.lng };
  let uid = 0;
  class Ev {
    constructor() { this._h = {}; }
    on(t, f) { (this._h[t] = this._h[t] || []).push(f); return this; }
    fire(t, e) { (this._h[t] || []).forEach(f => { try { f(e || {}); } catch (err) { console.error(err); } }); }
  }
  class MapW extends Ev {
    constructor(id, o) {
      super(); this.lines = new Map(); this.areas = new Map(); this.ready = false;
      const m = this.m = new maplibregl.Map({
        container: id, style: o.style, center: [o.center[1], o.center[0]], zoom: o.zoom,
        attributionControl: { compact: true }, maxPitch: 70, dragRotate: true, touchPitch: true
      });
      const ll = e => ({ latlng: { lat: e.lngLat.lat, lng: e.lngLat.lng } });
      m.on('style.load', () => { this.ready = true; this.areas.forEach(l => l._add()); this.lines.forEach(l => l._add()); this.fire('styleload'); });
      m.on('moveend', () => this.fire('moveend'));
      ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart'].forEach(t => m.on(t, e => { if (e.originalEvent) this.fire('dragstart'); })); // gestos del usuario (también pellizcar) pausan el seguimiento
      m.on('click', e => this.fire('click', ll(e)));
      m.on('contextmenu', e => this.fire('contextmenu', ll(e)));
      m.on('rotate', () => this.fire('rotate'));
      let t;
      m.on('touchstart', e => { clearTimeout(t); if (e.originalEvent.touches.length > 1) return; const x = ll(e); t = setTimeout(() => this.fire('contextmenu', x), 650); });
      ['touchend', 'touchcancel', 'dragstart', 'zoomstart'].forEach(ev => m.on(ev, () => clearTimeout(t)));
    }
    setView(c, z, o) { const p = LL(c); this.m[o && o.animate ? 'easeTo' : 'jumpTo']({ center: [p.lng, p.lat], zoom: z ?? this.m.getZoom() }); return this; }
    getCenter() { const c = this.m.getCenter(); return { lat: c.lat, lng: c.lng }; }
    getZoom() { return this.m.getZoom(); }
    fitBounds(b, o = {}) {
      const tl = o.paddingTopLeft || [20, 20], br = o.paddingBottomRight || [20, 20];
      const W = this.m.getContainer().clientWidth, H = this.m.getContainer().clientHeight;
      const pad = { left: tl[0], top: tl[1], right: br[0], bottom: br[1] };
      if (pad.top + pad.bottom > H - 60) pad.bottom = Math.max(20, H - 60 - pad.top);
      if (pad.left + pad.right > W - 60) pad.left = 20;
      try { this.m.fitBounds(b, { padding: pad, maxZoom: 17, duration: 700, bearing: 0, pitch: o.pitch || 0 }); } catch {}
    }
    invalidateSize() { this.m.resize(); }
    closePopup() { if (this._pop) { this._pop.remove(); this._pop = null; } }
    removeLayer(x) { x && x.remove && x.remove(); }
  }
  class Group {
    constructor() { this.items = new Set(); }
    addTo(m) { this.map = m; return this; }
    clearLayers() { this.items.forEach(x => x.remove()); this.items.clear(); }
  }
  const target = (self, t) => { if (t instanceof Group) { t.items.add(self); return t.map; } return t; };
  class Mk extends Ev {
    constructor(ll, o) { super(); this.ll = LL(ll); this.o = o || {}; }
    addTo(t) {
      const map = this.map = target(this, t), ic = this.o.icon || { html: '' };
      const el = document.createElement('div'), sz = ic.iconSize || [30, 30], an = ic.iconAnchor;
      el.innerHTML = ic.html; el.style.width = sz[0] + 'px'; el.style.height = sz[1] + 'px';
      if (this.o.interactive === false) el.style.pointerEvents = 'none';
      if (this.o.zIndexOffset) el.style.zIndex = 5;
      el.addEventListener('click', e => { e.stopPropagation(); this.fire('click'); if (this.pop) this._open(); });
      this.mk = new maplibregl.Marker({ element: el, anchor: an && an[1] >= sz[1] ? 'bottom' : 'center' }).setLngLat([this.ll.lng, this.ll.lat]).addTo(map.m);
      return this;
    }
    setLatLng(ll) { this.ll = LL(ll); if (this.mk) this.mk.setLngLat([this.ll.lng, this.ll.lat]); return this; }
    getElement() { return this.mk && this.mk.getElement(); }
    bindPopup(h) { this.pop = h; return this; }
    _open() {
      const map = this.map; map.closePopup();
      const p = map._pop = new maplibregl.Popup({ offset: 20, maxWidth: '260px' }).setLngLat([this.ll.lng, this.ll.lat]).setHTML(this.pop).addTo(map.m);
      map.fire('popupopen', { popup: { getElement: () => p.getElement() } });
    }
    remove() { if (this.mk) this.mk.remove(); this.mk = null; }
  }
  class Pl extends Ev {
    constructor(lls, o) { super(); this.c = lls.map(LL); this.o = o || {}; this.id = 'rvl' + (++uid); }
    addTo(t) { this.map = target(this, t); this.map.lines.set(this.id, this); if (this.map.ready) this._add(); return this; }
    _geo() { return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: this.c.map(p => [p.lng, p.lat]) } }; }
    _add() {
      const m = this.map.m, o = this.o; if (m.getSource(this.id)) return;
      try {
        m.addSource(this.id, { type: 'geojson', data: this._geo() });
        const w = o.weight || 4, paint = { 'line-color': o.color || '#2563ff', 'line-width': w, 'line-opacity': o.opacity ?? 1 };
        if (o.dashArray) paint['line-dasharray'] = o.dashArray.split(' ').map(n => +n / w);
        m.addLayer({ id: this.id, type: 'line', source: this.id, layout: { 'line-join': 'round', 'line-cap': o.dashArray ? 'butt' : 'round' }, paint });
        if (this._h.click && !this._clk) { this._clk = e => { e.preventDefault && e.preventDefault(); this.fire('click'); }; m.on('click', this.id, this._clk); }
      } catch (e) { console.error(e); }
    }
    _upd() { const s = this.map && this.map.m.getSource(this.id); if (s) s.setData(this._geo()); }
    setLatLngs(l) { this.c = l.map(LL); this._upd(); return this; }
    addLatLng(p) { this.c.push(LL(p)); this._upd(); return this; }
    getBounds() {
      let a = [180, 90], b = [-180, -90];
      this.c.forEach(p => { a = [Math.min(a[0], p.lng), Math.min(a[1], p.lat)]; b = [Math.max(b[0], p.lng), Math.max(b[1], p.lat)]; });
      return [a, b];
    }
    remove() {
      const m = this.map && this.map.m; if (!m) return;
      try { if (this._clk) { m.off('click', this.id, this._clk); this._clk = null; } if (m.getLayer(this.id)) m.removeLayer(this.id); if (m.getSource(this.id)) m.removeSource(this.id); } catch {}
      this.map.lines.delete(this.id);
    }
  }
  /* círculo real (polígono de 48 lados), p. ej. la precisión del GPS */
  class Circle {
    constructor(ll, o) { this.ll = LL(ll); this.o = o || {}; this.r = this.o.radius || 0; this.id = 'rvc' + (++uid); }
    addTo(t) { this.map = target(this, t); this.map.areas.set(this.id, this); if (this.map.ready) this._add(); return this; }
    _geo() {
      const { lat, lng } = this.ll, k = Math.cos(lat * Math.PI / 180) || 1e-6, ring = [];
      for (let i = 0; i <= 48; i++) { const a = i / 48 * 2 * Math.PI; ring.push([lng + Math.sin(a) * this.r / (111320 * k), lat + Math.cos(a) * this.r / 111320]); }
      return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
    }
    _add() {
      const m = this.map.m, o = this.o; if (m.getSource(this.id)) return;
      try {
        m.addSource(this.id, { type: 'geojson', data: this._geo() });
        // debajo de las rutas y de las señales de la app, aunque se añada después
        const before = [...this.map.lines.keys(), 'rv-signs'].find(id => m.getLayer(id));
        m.addLayer({ id: this.id, type: 'fill', source: this.id, paint: { 'fill-color': o.color || '#2563ff', 'fill-opacity': o.fillOpacity ?? .2 } }, before);
        m.addLayer({ id: this.id + 'b', type: 'line', source: this.id, paint: { 'line-color': o.color || '#2563ff', 'line-width': o.weight ?? 1 } }, before);
      } catch (e) { console.error(e); }
    }
    _upd() { const s = this.map && this.map.m.getSource(this.id); if (s) s.setData(this._geo()); }
    setLatLng(ll) { this.ll = LL(ll); this._upd(); return this; }
    setRadius(r) { this.r = r || 0; this._upd(); return this; }
    remove() {
      const m = this.map && this.map.m; if (!m) return;
      try { for (const id of [this.id + 'b', this.id]) if (m.getLayer(id)) m.removeLayer(id); if (m.getSource(this.id)) m.removeSource(this.id); } catch {}
      this.map.areas.delete(this.id);
    }
  }
  window.L = {
    map: (id, o) => new MapW(id, o), layerGroup: () => new Group(), marker: (a, o) => new Mk(a, o),
    divIcon: o => o, polyline: (a, o) => new Pl(a, o), circle: (a, o) => new Circle(a, o)
  };
})();
