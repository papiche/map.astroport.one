// Statut de membre actuel de la toile de confiance Duniter v2 (Ğ1), lu sur un indexeur Squid
// (PostGraphile). Liste officielle des indexeurs : git.duniter.org/nodes/networks, g1.json.

const SQUIDS = [
  'https://indexer.duniter.org/v1/graphql',
  'https://g1-squid.asycn.io/v1/graphql',
  'https://squid.g1.gyroi.de/v1/graphql',
  'https://squidv2s.syoul.fr/v1/graphql',
];
const PAGE = 1000;
const TIMEOUT_MS = 20000;

async function gql(endpoint, query) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${endpoint} : ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`${endpoint} : ${json.errors[0].message}`);
  return json.data;
}

async function fetchFrom(endpoint) {
  const members = new Map(); // adresse g1… -> nom d'identité
  for (let offset = 0; ; offset += PAGE) {
    const data = await gql(endpoint, `{ identities(first:${PAGE}, offset:${offset}, orderBy:INDEX_ASC,
      filter:{isMember:{equalTo:true}}){ nodes{ accountId name } } }`);
    const nodes = data.identities.nodes;
    for (const n of nodes) if (n.accountId) members.set(n.accountId, n.name);
    if (nodes.length < PAGE) break;
  }
  return members;
}

/** Adresses des membres actuels (Map adresse -> nom). Essaie chaque indexeur à tour de rôle. */
export async function fetchCurrentMembers() {
  let lastError = null;
  for (const endpoint of SQUIDS) {
    try {
      const members = await fetchFrom(endpoint);
      if (members.size > 0) return members;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Aucun indexeur Squid disponible');
}

/**
 * Marque chaque entrée Ğ1 : isMemberV2 = true/false d'après l'indexeur, null si on ne peut pas
 * trancher (profil connu seulement par sa clé v1, sans adresse v2). Retourne le nombre de membres.
 */
export function applyMembership(entries, members) {
  let count = 0;
  for (const e of entries) {
    if (e.source !== 'g1') continue;
    if (e.pubkey) {
      e.isMemberV2 = members.has(e.pubkey);
      if (e.isMemberV2) { e.memberName = members.get(e.pubkey); count++; }
    } else {
      e.isMemberV2 = null;
    }
  }
  return count;
}
