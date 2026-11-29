// Progression du collectif Ğ1FabLab sur Open Collective : combien de membres manquent encore pour
// ouvrir le serveur Ẑen (production).
//
// Un membre est un contributeur, quel que soit son don : tous les dons sont bienvenus. L'objectif
// (300 membres) est une valeur de travail : ces 300 adresses serviront de clés « amis par défaut » du
// futur réseau social des membres. Il est réglé dans collective.json par tool/build_collective.mjs
// (OC_GOAL). Le montant récurrent engagé reste fourni à titre d'information.
//
// Chiffres : le navigateur lit collective.json (écrit au déploiement), puis tente un rafraîchissement
// anonyme auprès de l'API publique d'Open Collective, comme g1sms.fr (cache d'une heure par session).

const API = 'https://api.opencollective.com/graphql/v2';
const CACHE_KEY = 'g1map.oc';
const CACHE_MS = 3600000;

export const DEFAULTS = { slug: 'monnaie-libre', goal: 300 };

export const LIVE_QUERY = (slug) => `query{account(slug:"${slug}"){stats{activeRecurringContributions}
  ... on AccountWithContributions{contributors(limit:1){totalCount}}}}`;

/** Contributeurs déjà engagés et reste à trouver. Fonction pure, utilisée aussi par le build. */
export function computeProgress({ monthlyCents, yearlyCents, contributors }, { goal }) {
  const recurringMonthEur = (monthlyCents + yearlyCents / 12) / 100;
  return {
    contributors,
    goal,
    recurringMonthEur: Math.round(recurringMonthEur * 100) / 100,
    remaining: Math.max(0, goal - contributors),
    percent: Math.min(100, Math.round((contributors / goal) * 1000) / 10),
  };
}

function fromRaw(a, cfg) {
  const r = a.stats.activeRecurringContributions;
  return computeProgress({ monthlyCents: r.monthly, yearlyCents: r.yearly, contributors: a.contributors.totalCount }, cfg);
}

/** Progression courante : collective.json puis rafraîchissement en direct (silencieux en cas d'échec). */
export async function loadCollective() {
  let base = null;
  try {
    const res = await fetch(new URL('../collective.json', import.meta.url));
    if (res.ok) base = await res.json();
  } catch { /* fichier non publié */ }
  const cfg = { slug: base?.slug || DEFAULTS.slug, goal: base?.goal || DEFAULTS.goal };
  const url = base?.url || `https://opencollective.com/${cfg.slug}`;
  const fallback = base ? { ...base, url } : null;

  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    if (c && Date.now() - c.t < CACHE_MS) return { ...computeProgress(c.raw, cfg), url, live: true };
  } catch { /* stockage indisponible */ }

  try {
    const res = await fetch(API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: LIVE_QUERY(cfg.slug) }), signal: AbortSignal.timeout(8000),
    });
    const a = (await res.json()).data.account;
    const raw = { monthlyCents: a.stats.activeRecurringContributions.monthly, yearlyCents: a.stats.activeRecurringContributions.yearly, contributors: a.contributors.totalCount };
    if (!(raw.contributors > 0)) throw new Error('réponse vide');
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), raw })); } catch { /* ignoré */ }
    return { ...fromRaw(a, cfg), url, live: true };
  } catch {
    return fallback;
  }
}
