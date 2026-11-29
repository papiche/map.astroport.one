#!/usr/bin/env node
// Construit timeline.json : pour chaque compte de la carte, les périodes pendant lesquelles il était
// membre de la toile de confiance, lues sur l'indexeur Squid de Duniter v2.
//
// Usage : node tool/build_timeline.mjs [--help]
// Entrée  : g1.json (comptes géolocalisés ayant une adresse v2)
// Sortie  : timeline.json  { genesis, start, end, accounts: { "<adresse g1…>": [début1, fin1, début2, …] } }
//           Les dates sont en secondes Unix. Un nombre impair d'éléments = période encore ouverte.
//
// Sources et limites :
//  - Apparition : date du bloc de création de l'identité (remonte à mars 2017, blocs de la Ğ1 v1).
//  - Sortie / retour : événements d'adhésion (Removal, Creation) depuis le passage en v2
//    (7 mars 2026). Avant cette date l'indexeur n'a pas d'événements de sortie : un compte qui n'était
//    plus membre au passage en v2 est donc daté de sa sortie « au plus tard à la date du passage en v2 ».

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

const SQUIDS = [
  'https://indexer.duniter.org/v1/graphql',
  'https://g1-squid.asycn.io/v1/graphql',
  'https://squid.g1.gyroi.de/v1/graphql',
  'https://squidv2s.syoul.fr/v1/graphql',
];
const PAGE = 1000;
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const epoch = (iso) => Math.floor(Date.parse(iso) / 1000);

async function query(endpoint, q) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.errors) throw new Error(json.errors[0].message);
      return json.data;
    } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  throw last;
}

async function fetchAll(endpoint) {
  const genesis = (await query(endpoint, '{ blocks(first:1, filter:{height:{equalTo:0}}){ nodes{ timestamp } } }')).blocks.nodes[0]?.timestamp;
  if (!genesis) throw new Error('bloc 0 introuvable');

  const identities = [];
  for (let o = 0; ; o += PAGE) {
    const d = await query(endpoint, `{ identities(first:${PAGE}, offset:${o}, orderBy:INDEX_ASC){ nodes{ accountId isMember createdIn{ block{ timestamp } } } } }`);
    identities.push(...d.identities.nodes);
    if (d.identities.nodes.length < PAGE) break;
  }
  const events = [];
  for (let o = 0; ; o += PAGE) {
    const d = await query(endpoint, `{ membershipEvents(first:${PAGE}, offset:${o}, orderBy:ID_ASC){ nodes{ eventType identity{ accountId } event{ block{ timestamp } } } } }`);
    events.push(...d.membershipEvents.nodes);
    if (d.membershipEvents.nodes.length < PAGE) break;
  }
  return { genesis: epoch(genesis), identities, events };
}

/** Périodes d'adhésion d'un compte, à partir de sa création, de ses événements et de son état actuel. */
function intervals({ born, events, isMember, genesis }) {
  const out = [];
  let open = born;
  // Les événements « Creation » du bloc 0 sont l'import de l'identité au passage en v2 : pas un retour.
  for (const ev of events) {
    if (ev.type === 'Removal' && open !== null) { out.push(open, Math.max(ev.ts, open)); open = null; }
    else if (ev.type === 'Creation' && open === null && ev.ts > genesis) { open = ev.ts; }
  }
  if (open !== null && !isMember) {
    // Plus membre aujourd'hui sans événement de sortie daté : sortie avant ou au passage en v2.
    const last = events.length ? Math.max(genesis, events[events.length - 1].ts) : genesis;
    out.push(open, Math.max(last, open));
    open = null;
  }
  if (open === null && isMember && out.length) {
    // Membre aujourd'hui alors que la dernière période est close : on la rouvre à la dernière date connue.
    const ts = events.length ? events[events.length - 1].ts : out[out.length - 1];
    out.push(Math.max(ts, out[out.length - 1]));
  } else if (open !== null) out.push(open);
  return out;
}

async function main() {
  const g1 = JSON.parse(readFileSync(join(ROOT, 'g1.json'), 'utf8'));
  const wanted = new Set();
  for (const m of g1.members) if (m.pubkey && m.profile?.found && m.profile._source?.geoPoint) wanted.add(m.pubkey);
  log(`${wanted.size} comptes géolocalisés à dater`);

  let data; let lastErr;
  for (const ep of SQUIDS) {
    try { log(`Lecture sur ${ep}…`); data = await fetchAll(ep); break; } catch (e) { lastErr = e; log(`  échec : ${e.message}`); }
  }
  if (!data) throw lastErr || new Error('aucun indexeur disponible');
  log(`${data.identities.length} identités, ${data.events.length} événements d'adhésion`);

  const byAccount = new Map();
  for (const ev of data.events) {
    const acc = ev.identity?.accountId; const ts = ev.event?.block?.timestamp;
    if (!acc || !ts) continue;
    if (!byAccount.has(acc)) byAccount.set(acc, []);
    byAccount.get(acc).push({ type: ev.eventType, ts: epoch(ts) });
  }
  for (const list of byAccount.values()) list.sort((a, b) => a.ts - b.ts);

  const accounts = {};
  let start = Infinity; let covered = 0; const typeCount = {};
  for (const id of data.identities) {
    if (!id.accountId || !wanted.has(id.accountId)) continue;
    const born = id.createdIn?.block?.timestamp ? epoch(id.createdIn.block.timestamp) : null;
    if (born === null) continue;
    const evs = byAccount.get(id.accountId) || [];
    for (const e of evs) typeCount[e.type] = (typeCount[e.type] || 0) + 1;
    accounts[id.accountId] = intervals({ born, events: evs, isMember: id.isMember, genesis: data.genesis });
    start = Math.min(start, born);
    covered++;
  }
  const end = Math.floor(Date.now() / 1000);
  const out = { generated: end, genesis: data.genesis, start, end, accounts };
  const json = JSON.stringify(out);
  writeFileSync(join(ROOT, 'timeline.json'), json);
  log(`Types d'événements vus : ${JSON.stringify(typeCount)}`);
  log(`${covered}/${wanted.size} comptes datés ; début ${new Date(start * 1000).toISOString().slice(0, 10)}, passage v2 ${new Date(data.genesis * 1000).toISOString().slice(0, 10)}`);
  log(`Écrit timeline.json (${(json.length / 1e6).toFixed(2)} Mo)`);
}

main().catch((e) => { console.error(`ERREUR: ${e.message}`); process.exit(1); });
