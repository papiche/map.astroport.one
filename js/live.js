// Lecture en direct des profils Cesium+ : complète l'instantané g1.json avec les
// profils créés ou modifiés depuis sa date (position, description, contacts…).
// L'index des pods est un Elasticsearch ; chaque profil est identifié par la
// clé publique v1 (base58) de son propriétaire.

const PODS = ['https://g1.data.e-is.pro'];
const PAGE = 500;
const MAX_PAGES = 20; // fenêtre ES par défaut : 10 000 résultats

async function searchPage(pod, sinceEpoch, from) {
  const res = await fetch(`${pod}/user/profile/_search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      size: PAGE,
      query: { range: { time: { gt: sinceEpoch } } },
      sort: [{ time: 'asc' }],
      _source: { excludes: ['avatar', 'avatar._content'] },
    }),
  });
  if (!res.ok) throw new Error(`Cesium+ ${pod} : ${res.status}`);
  return (await res.json()).hits?.hits || [];
}

/** Profils modifiés après `sinceEpoch`, en essayant chaque pod à tour de rôle. */
export async function fetchUpdatedProfiles(sinceEpoch) {
  let lastError = null;
  for (const pod of PODS) {
    try {
      const out = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const hits = await searchPage(pod, sinceEpoch, page * PAGE);
        out.push(...hits);
        if (hits.length < PAGE) break;
      }
      return out;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Aucun pod Cesium+ configuré');
}

function validGeo(g) {
  const lat = Number(g?.lat);
  const lon = Number(g?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/**
 * Applique les profils en direct sur `entries` (modifiées en place).
 * Retourne { updated, added, latest } ; `latest` est le `time` le plus récent vu.
 */
export function applyProfiles(entries, hits) {
  const byV1 = new Map();
  for (const e of entries) {
    if (e.source !== 'g1') continue;
    if (e.pubkeyV1) byV1.set(e.pubkeyV1, e);
    for (const old of e.pubkeyV1Old || []) byV1.set(old, e);
  }

  let updated = 0;
  let added = 0;
  let latest = 0;
  for (const hit of hits) {
    const s = hit._source || {};
    latest = Math.max(latest, Number(s.time) || 0);
    const geo = validGeo(s.geoPoint);
    const fields = {
      title: s.title || null,
      city: s.city || null,
      address: s.address || null,
      description: s.description || null,
      tags: Array.isArray(s.tags) ? s.tags : [],
      socials: Array.isArray(s.socials) ? s.socials : [],
      lat: geo ? geo.lat : null,
      lon: geo ? geo.lon : null,
    };
    const known = byV1.get(hit._id);
    if (known) {
      Object.assign(known, { ...fields, title: fields.title || known.title, live: true });
      updated++;
    } else if (geo) {
      // Profil absent de l'instantané : sans lien v2s connu, on garde la clé v1.
      const entry = {
        id: `g1-v1-${hit._id}`, source: 'g1', uid: null, pubkey: null, pubkeyV1: hit._id,
        category: null, adType: null, price: null, currency: null, addedDate: null,
        ...fields, title: fields.title || 'Sans nom', live: true,
      };
      entries.push(entry);
      byV1.set(hit._id, entry);
      added++;
    }
  }
  return { updated, added, latest };
}
