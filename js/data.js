// Chargement + normalisation du jeu de données g1.json
// vers un schéma commun exploitable par le moteur de recherche et la carte.

import { fetchJSON } from './fetchjson.js';

const SOURCES = [
  { key: 'g1', file: './g1.json', label: 'Membres Ğ1' },
];

function stripAccents(str) {
  return str.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function normalizeText(str) {
  return stripAccents(String(str || '')).toLowerCase();
}

export function normalizeG1(raw) {
  const out = [];
  for (const m of raw.members || []) {
    const profile = m.profile;
    if (!profile || !profile.found) continue;
    const s = profile._source || {};
    const geo = s.geoPoint;
    out.push({
      id: `g1-${m.pubkey || m.uid}`,
      source: 'g1',
      title: s.title || m.uid || 'Sans nom',
      uid: m.uid || null,
      pubkey: m.pubkey || null,
      pubkeyV1: m.pubkey_v1 || null,
      pubkeyV1Old: Array.isArray(m.pubkey_v1_old) ? m.pubkey_v1_old : [],
      isMemberV2: typeof m.member_v2 === 'boolean' ? m.member_v2 : null,
      city: s.city || null,
      address: s.address || null,
      description: s.description || null,
      tags: Array.isArray(s.tags) ? s.tags : [],
      socials: Array.isArray(s.socials) ? s.socials : [],
      category: null,
      adType: null,
      price: null,
      currency: null,
      lat: geo ? geo.lat : null,
      lon: geo ? geo.lon : null,
      addedDate: m.added_date || null, // date d'import dans le fichier, non affichée : elle n'a pas de sens pour la personne
      dateLabel: 'Profil mis à jour le',
      dateMs: s.time ? s.time * 1000 : null,
    });
  }
  return out;
}

// Date de l'instantané g1.json (secondes epoch) : point de départ de la lecture en direct.
export const snapshotMeta = { g1Epoch: 0, membersV2: null };

const NORMALIZERS = { g1: normalizeG1 };

/** Charge une source ('g1') et retourne ses entrées normalisées. */
export async function loadSource(key, onProgress) {
  const src = SOURCES.find((x) => x.key === key);
  const raw = await fetchJSON(src.file, (fraction) => onProgress?.({ key, label: src.label, fraction }));
  if (key === 'g1') {
    snapshotMeta.membersV2 = raw.metadata?.members_v2_now ?? null;
    snapshotMeta.g1Epoch = Math.floor(Date.parse(raw.metadata?.updated_date) / 1000) || 0;
  }
  onProgress?.({ key, label: src.label, fraction: 1 });
  return NORMALIZERS[key](raw);
}

/** Charge toutes les sources l'une après l'autre (outils et tests). */
export async function loadEntries(onProgress) {
  const results = [];
  for (const { key } of SOURCES) results.push(...(await loadSource(key, onProgress)));
  return results;
}

export { SOURCES };
