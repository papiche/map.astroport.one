// Encapsule Leaflet + Leaflet.markercluster derrière une petite API :
// création, remplacement des marqueurs, focus/sélection d'une entrée.

// Trois familles de marqueurs : membre actuel de la toile de confiance Duniter v2 (violet),
// autre profil Ğ1 (turquoise).
// Stations astroportd (mode « stations ») : rose pour une station en ligne, gris si elle ne répond pas, bleu pour une
// station sans adresse web, joignable seulement par le maillage P2P de son UPlanet.
export const KIND_COLORS = {
  member: '#b794f6',
  g1: '#2dd4bf',
  station: '#ff6b8a',
  stationOff: '#8a8f98',
  stationMesh: '#8cc8ff',
};
const GLYPHS = { member: 'Ğ1', g1: 'Ğ1', station: '♥', stationOff: '♥', stationMesh: '♥' };

export function kindOf(entry) {
  // Silencieuse (pas de balise depuis plus de 12 h) : grise, comme une station injoignable.
  if (entry.source === 'station') return entry.silent || entry.online === false ? 'stationOff' : entry.p2pOnly ? 'stationMesh' : 'station';
  return entry.isMemberV2 === true ? 'member' : 'g1';
}

function coinIcon(kind) {
  const html = `
    <div class="coin-marker coin-marker--${kind}" style="--coin-color:${KIND_COLORS[kind]}">
      <span>${GLYPHS[kind]}</span>
    </div>`;
  return L.divIcon({
    html,
    className: 'coin-icon-wrapper',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

const ICONS = Object.fromEntries(Object.keys(KIND_COLORS).map((k) => [k, coinIcon(k)]));

function clusterIcon(cluster) {
  const counts = Object.fromEntries(Object.keys(KIND_COLORS).map((k) => [k, 0]));
  for (const m of cluster.getAllChildMarkers()) counts[m.options.__kind] += 1;
  // Couleur de la famille majoritaire (en cas d'égalité : l'ordre de KIND_COLORS, membre actuel d'abord)
  const majority = Object.keys(KIND_COLORS).reduce((best, k) => (counts[k] > counts[best] ? k : best), 'member');
  const count = cluster.getChildCount();
  const size = count < 10 ? 34 : count < 100 ? 42 : 52;
  return L.divIcon({
    html: `
      <div class="cluster-marker cluster-marker--${majority}" style="--coin-color:${KIND_COLORS[majority]}">
        <span>${count}</span>
      </div>`,
    className: 'coin-icon-wrapper',
    iconSize: [size, size],
  });
}

export class MapView {
  /**
   * @param {string} containerId
   * @param {object} [opts]
   * @param {(entry: object) => void} [opts.onSelect] appelé quand un marqueur est cliqué
   */
  constructor(containerId, opts = {}) {
    this.onSelect = opts.onSelect || null;

    this.map = L.map(containerId, { zoomControl: false, worldCopyJump: true }).setView([46.6, 2.2], 6);

    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    // Fond OpenStreetMap (sans clé API, comme Ğecko). CARTO exige désormais une clé : il répond
    // 200 avec une tuile « API KEY REQUIRED », ce qui empêche tout repli sur tileerror.
    // La page envoie son origine comme référent (<meta name="referrer">), requis par la
    // politique d'usage des tuiles OSM. Le thème sombre vient d'un filtre CSS (.osm-dark).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
      className: 'osm-dark',
    }).addTo(this.map);

    this.cluster = L.markerClusterGroup({
      iconCreateFunction: clusterIcon,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      maxClusterRadius: 50,
    });
    this.map.addLayer(this.cluster);
    this._markersById = new Map();
    this._focusToken = 0;
    this._lit = new Map();
    this._litTimer = null;
  }

  _makeMarker(entry, kindOverride) {
    const kind = kindOverride || kindOf(entry);
    const marker = L.marker([entry.lat, entry.lon], { icon: ICONS[kind], __kind: kind });
    marker.on('click', () => this.onSelect && this.onSelect(entry));
    return marker;
  }

  /** Cadre la carte sur un ensemble d'entrées géolocalisées. */
  fitEntries(entries) {
    const pts = entries.filter((e) => e.lat != null && e.lon != null).map((e) => [e.lat, e.lon]);
    if (!pts.length) return;
    if (pts.length === 1) this.map.setView(pts[0], 8);
    else this.map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 9 });
  }

  /** Remplace tous les marqueurs. `kind` impose une famille (couleur) à tous, sinon elle dépend de l'entrée. */
  setEntries(entries, { kind = null } = {}) {
    this.cluster.clearLayers();
    this._markersById.clear();
    const markers = [];
    for (const entry of entries) {
      if (entry.lat == null || entry.lon == null) continue;
      const marker = this._makeMarker(entry, kind);
      this._markersById.set(entry.id, marker);
      markers.push(marker);
    }
    this.cluster.addLayers(markers);
  }

  /**
   * Met à jour les marqueurs en ne touchant qu'à la différence (apparus / disparus) : indispensable
   * pour la frise chronologique, où quelques dizaines de comptes changent à chaque étape.
   * Les apparus brillent un instant (flash), les disparus s'estompent avant d'être retirés.
   */
  syncEntries(entries, { flash = false, kind = null } = {}) {
    const next = new Map();
    for (const e of entries) if (e.lat != null && e.lon != null) next.set(e.id, e);
    const gone = [];
    for (const [id, marker] of this._markersById) {
      if (!next.has(id)) { gone.push(marker); this._markersById.delete(id); }
    }
    const born = [];
    for (const [id, e] of next) {
      if (this._markersById.has(id)) continue;
      const marker = this._makeMarker(e, kind);
      this._markersById.set(id, marker);
      born.push(marker);
    }
    if (born.length) this.cluster.addLayers(born);
    if (gone.length) {
      if (flash) {
        for (const m of gone) m._icon?.firstElementChild?.classList.add('fading');
        setTimeout(() => this.cluster.removeLayers(gone), 320);
      } else {
        this.cluster.removeLayers(gone);
      }
    }
    if (flash && born.length) this._flash(born);
    return { born: born.length, gone: gone.length };
  }

  /** Fait briller les marqueurs nouvellement affichés ; un seul minuteur éteint le tout. */
  _flash(markers) {
    requestAnimationFrame(() => {
      const until = performance.now() + 900;
      for (const m of markers) {
        const el = m._icon?.firstElementChild;
        if (el) { el.classList.add('lit'); this._lit.set(el, until); }
      }
      if (this._litTimer) return;
      this._litTimer = setTimeout(() => {
        const now = performance.now();
        for (const [el, t] of this._lit) if (t <= now || !el.isConnected) { el.classList.remove('lit'); this._lit.delete(el); }
        this._litTimer = null;
        if (this._lit.size) this._flash([]);
      }, 950);
    });
  }

  /**
   * Centre la carte sur une entrée et la sort de son regroupement si besoin. Pas de
   * cluster.zoomToShowLayer : son gestionnaire reste en attente et plante si la liste est
   * rafraîchie (marqueur retiré du groupe) avant la fin du zoom. Ici, chaque étape est gardée
   * par un jeton et par la présence du marqueur dans le groupe.
   */
  focus(entry, { rightInset = 0 } = {}) {
    if (entry.lat == null || entry.lon == null) return;
    const token = ++this._focusToken;
    const target = L.latLng(entry.lat, entry.lon);
    const zoom = Math.max(this.map.getZoom(), 13);
    this.map.flyTo(this._centerFor(target, zoom, rightInset), zoom, { duration: 0.6 });
    const marker = this._markersById.get(entry.id);
    if (marker) this._reveal(marker, target, token, 3, rightInset);
  }

  /** Centre de la vue qui place `latlng` à gauche d'un panneau de `rightInset` px couvrant la droite. */
  _centerFor(latlng, zoom, rightInset) {
    if (!rightInset) return latlng;
    const p = this.map.project(latlng, zoom);
    p.x += rightInset / 2;
    return this.map.unproject(p, zoom);
  }

  _reveal(marker, target, token, tries, rightInset) {
    this.map.once('moveend', () => {
      if (token !== this._focusToken || !this.cluster.hasLayer(marker)) return;
      const visible = this.cluster.getVisibleParent(marker);
      if (!visible || visible === marker) return; // déjà affiché seul
      if (tries <= 0 || this.map.getZoom() >= this.map.getMaxZoom()) {
        if (typeof visible.spiderfy === 'function') visible.spiderfy(); // points confondus : on les écarte
        return;
      }
      const zoom = Math.min(this.map.getMaxZoom(), this.map.getZoom() + 3);
      this.map.flyTo(this._centerFor(target, zoom, rightInset), zoom, { duration: 0.4 });
      this._reveal(marker, target, token, tries - 1, rightInset);
    });
  }
}
