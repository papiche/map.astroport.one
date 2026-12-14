// Publications des sites /Public des MULTIPASS : chaque station astroportd sert `GET /api/v1/sites`, l'annuaire des sites
// que leurs membres ont choisi de montrer sur la carte (case « Sur la carte des UPlanet » de Mon blog, décochée par défaut),
// avec leurs derniers articles publics. Rien n'est lu sans cet accord ; tout ce qui vient d'une station est une donnée non fiable.

/** Adresse de l'annuaire des sites d'une station. */
export const sitesUrl = (base) => `${String(base).replace(/\/$/, '')}/api/v1/sites`;

const MAX_STATIONS = 40;
const MAX_SITES_PER_STATION = 300;
const MAX_ARTICLES = 3;

/** Adresse `https` absolue (relative : résolue sur la station) ; '' si elle n'est pas sûre. */
export function absolute(base, u) {
  if (typeof u !== 'string' || !u || u.length > 600) return '';
  try {
    const url = new URL(u, `${String(base).replace(/\/$/, '')}/`);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * Réponses `{ base, station, data }` des stations → articles du plus récent au plus ancien, chacun avec son auteur.
 * Un membre listé par deux stations n'apparaît qu'une fois ; un article sans titre ni adresse sûre est écarté.
 */
export function mergeSites(replies) {
  const seen = new Set();
  const sites = [];
  const articles = [];
  for (const { base, station, data } of replies) {
    const list = Array.isArray(data?.sites) ? data.sites.slice(0, MAX_SITES_PER_STATION) : [];
    for (const s of list) {
      const hex = typeof s?.hex === 'string' && /^[0-9a-f]{64}$/.test(s.hex) ? s.hex : '';
      const url = absolute(base, s?.url);
      if (!hex || !url || seen.has(hex)) continue;
      seen.add(hex);
      const author = { hex, name: text(s.name, 80) || 'Membre', picture: absolute(base, s.picture), url, station: text(station, 80) };
      const own = (Array.isArray(s.articles) ? s.articles : []).slice(0, MAX_ARTICLES).map((a) => ({
        title: text(a?.title, 160),
        summary: text(a?.summary, 280),
        image: absolute(base, a?.image),
        published: Number.isSafeInteger(a?.published) && a.published > 0 ? a.published : 0,
        url: absolute(base, a?.url),
        author,
      })).filter((a) => a.title && a.url);
      sites.push({ ...author, count: own.length });
      articles.push(...own);
    }
  }
  articles.sort((a, b) => b.published - a.published || a.title.localeCompare(b.title, 'fr'));
  return { sites, articles };
}

/** Lit l'annuaire des sites de chaque station joignable en `https` (en parallèle, temps borné). */
export async function loadSites(stations, { timeoutMs = 6000 } = {}) {
  const bases = new Map();
  for (const st of stations || []) {
    const base = /^https:\/\/[\w.-]+(:\d+)?\/?$/.test(st?.url || '') ? st.url.replace(/\/$/, '') : '';
    if (base && !st.silent && !bases.has(base)) bases.set(base, st.title || base.replace(/^https:\/\//, ''));
  }
  const targets = [...bases].slice(0, MAX_STATIONS);
  const replies = await Promise.all(targets.map(async ([base, station]) => {
    try {
      const res = await fetch(sitesUrl(base), { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
      if (!res.ok) return null; // station plus ancienne : pas d'annuaire des sites
      return { base, station, data: await res.json() };
    } catch { return null; }
  }));
  const answered = replies.filter(Boolean);
  return { ...mergeSites(answered), asked: targets.length, answered: answered.length };
}
