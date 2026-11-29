// Moteur de recherche générique, indépendant du DOM et de la carte.
// Peut être réutilisé tel quel pour indexer/chercher dans n'importe quelle
// liste d'objets plats (membres, stations, ZEN Cards).

import { normalizeText } from './data.js';
import { canonicalType } from './channels.js';

const SEARCHABLE_FIELDS = ['title', 'uid', 'city', 'address', 'description', 'category'];

export class SearchIndex {
  constructor(entries) {
    this.entries = entries;
    // Types de contact normalisés de chaque entrée, calculés une fois
    this._types = entries.map((entry) => new Set((entry.socials || []).map(canonicalType).filter(Boolean)));
    // Blob texte pré-normalisé (minuscules, sans accents) pour une recherche
    // multi-mots rapide, calculé une seule fois à la construction.
    this._blobs = entries.map((entry) => {
      const parts = SEARCHABLE_FIELDS.map((f) => entry[f]).filter(Boolean);
      parts.push(...(entry.tags || []));
      parts.push(...(entry.socials || []).map((s) => s.url).filter(Boolean));
      return normalizeText(parts.join(' '));
    });
  }

  get size() {
    return this.entries.length;
  }

  /**
   * @param {string} query texte libre, plusieurs mots = ET logique
   * @param {object} [filters]
   * @param {Set<string>|string[]} [filters.sources] sources autorisées ('g1')
   * @param {boolean} [filters.geoOnly] ne garder que les entrées géolocalisées
   * @param {Set<string>|string[]} [filters.contactTypes] ne garder que les entrées ayant au
   *   moins un des types de contact demandés dans `socials` (ex: 'phone', 'email')
   * @param {boolean} [filters.memberOnly] ne garder que les membres actuels de la toile de confiance v2
   * @returns {Array} sous-ensemble de this.entries
   */
  search(query, filters = {}) {
    const sources = filters.sources ? new Set(filters.sources) : null;
    const geoOnly = !!filters.geoOnly;
    const memberOnly = !!filters.memberOnly;
    const contactTypes = filters.contactTypes && filters.contactTypes.size ? filters.contactTypes : null;
    const words = normalizeText(query).split(/\s+/).filter(Boolean);

    const out = [];
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (sources && !sources.has(entry.source)) continue;
      if (geoOnly && (entry.lat == null || entry.lon == null)) continue;
      if (memberOnly && entry.isMemberV2 !== true) continue;
      if (contactTypes && ![...contactTypes].some((t) => this._types[i].has(t))) continue;
      if (words.length) {
        const blob = this._blobs[i];
        let allMatch = true;
        for (const w of words) {
          if (!blob.includes(w)) { allMatch = false; break; }
        }
        if (!allMatch) continue;
      }
      out.push(entry);
    }
    return out;
  }
}
