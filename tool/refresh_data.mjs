#!/usr/bin/env node
// Met à jour g1.json avec les données en ligne : profils Cesium+ modifiés depuis le dernier
// instantané, statut de membre actuel (indexeur Squid), adresse v2 des nouveaux profils.
// Écrit un fichier allégé (champs inutilisés par la carte retirés) en JSON compact.
//
// Usage : node tool/refresh_data.mjs [--file g1.json] [--dry-run] [--help]
// Sans dépendance (Node >= 20). Le fichier précédent est gardé en g1.prev.json.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 8).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}
const DRY = args.includes('--dry-run');
const fileArg = args.indexOf('--file');
const FILE = join(ROOT, fileArg >= 0 ? args[fileArg + 1] : 'g1.json');

const POD = process.env.CESIUM_POD || 'https://g1.data.e-is.pro';
const SQUIDS = [
  'https://indexer.duniter.org/v1/graphql',
  'https://g1-squid.asycn.io/v1/graphql',
  'https://squid.g1.gyroi.de/v1/graphql',
  'https://squidv2s.syoul.fr/v1/graphql',
];
const SS58_PREFIX = 4450; // Ğ1
const MARGIN_S = 86400; // recouvrement d'un jour sur l'instantané précédent

const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

// ---------- base58 + SS58 (adresse v2 à partir de la clé v1) ----------
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58encode(bytes) {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) + BigInt(b);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = `1${out}`; else break; }
  return out;
}
function b58decode(str) {
  let n = 0n;
  for (const c of str) {
    const i = B58.indexOf(c);
    if (i < 0) throw new Error(`base58 invalide: ${str}`);
    n = n * 58n + BigInt(i);
  }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n; }
  for (const c of str) { if (c === '1') bytes.unshift(0); else break; }
  return Uint8Array.from(bytes);
}
function ss58FromV1(pubkeyV1) {
  const pub = b58decode(pubkeyV1);
  if (pub.length !== 32) throw new Error('clé v1 de longueur inattendue');
  const first = ((SS58_PREFIX & 0xfc) >> 2) | 0x40;
  const second = (SS58_PREFIX >> 8) | ((SS58_PREFIX & 0x03) << 6);
  const body = Buffer.concat([Buffer.from([first, second]), Buffer.from(pub)]);
  const sum = createHash('blake2b512').update(Buffer.concat([Buffer.from('SS58PRE'), body])).digest().subarray(0, 2);
  return b58encode(Buffer.concat([body, sum]));
}

// ---------- réseau ----------
async function post(url, body, retries = 3) {
  let last;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
      return await res.json();
    } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  throw last;
}

/** Profils Cesium+ avec time >= since, par fenêtres successives (pas de limite de pagination ES). */
async function fetchProfiles(since) {
  const byId = new Map();
  let cursor = since;
  for (;;) {
    const data = await post(`${POD}/user/profile/_search`, {
      size: 1000,
      query: { range: { time: { gte: cursor } } },
      sort: [{ time: 'asc' }],
      _source: { excludes: ['avatar', 'avatar._content'] },
    });
    const hits = data.hits?.hits || [];
    let newest = cursor;
    let fresh = 0;
    for (const h of hits) {
      if (!byId.has(h._id)) fresh++;
      byId.set(h._id, h._source || {});
      newest = Math.max(newest, Number(h._source?.time) || 0);
    }
    log(`  Cesium+ : ${byId.size} profils (curseur ${cursor})`);
    if (hits.length < 1000 || fresh === 0) break; // dernière fenêtre, ou plus de progression
    cursor = newest;
  }
  return byId;
}

async function fetchMembers() {
  let last;
  for (const ep of SQUIDS) {
    try {
      const members = new Map();
      for (let offset = 0; ; offset += 1000) {
        const data = await post(ep, { query: `{ identities(first:1000, offset:${offset}, orderBy:INDEX_ASC, filter:{isMember:{equalTo:true}}){ nodes{ accountId name } } }` });
        if (data.errors) throw new Error(`${ep} : ${data.errors[0].message}`);
        const nodes = data.data.identities.nodes;
        for (const n of nodes) members.set(n.accountId, n.name);
        if (nodes.length < 1000) break;
      }
      if (members.size > 0) { log(`  Squid ${ep} : ${members.size} membres`); return members; }
    } catch (e) { last = e; log(`  Squid ${ep} : échec (${e.message})`); }
  }
  throw last || new Error('aucun indexeur Squid');
}

/** Toutes les identités de l'indexeur : par adresse v2 (nom, statut) et par nom d'identité. */
async function fetchIdentities() {
  let last;
  for (const ep of SQUIDS) {
    try {
      const byAccount = new Map();
      const byName = new Map();
      for (let offset = 0; ; offset += 1000) {
        const data = await post(ep, { query: `{ identities(first:1000, offset:${offset}, orderBy:INDEX_ASC){ nodes{ accountId name isMember } } }` });
        if (data.errors) throw new Error(`${ep} : ${data.errors[0].message}`);
        const nodes = data.data.identities.nodes;
        for (const n of nodes) {
          if (!n.accountId) continue;
          byAccount.set(n.accountId, { name: n.name, isMember: n.isMember === true });
          if (n.name) byName.set(n.name, n.accountId);
        }
        if (nodes.length < 1000) break;
      }
      const members = [...byAccount.values()].filter((v) => v.isMember).length;
      if (byAccount.size > 0) { log(`  Squid ${ep} : ${byAccount.size} identités dont ${members} membres`); return { byAccount, byName }; }
    } catch (e) { last = e; log(`  Squid ${ep} : échec (${e.message})`); }
  }
  throw last || new Error('aucun indexeur Squid');
}

/** Une adresse Ğ1 v2 (SS58, préfixe 4450) : 36 octets dont les deux premiers sont 0x58 0x91. */
function isSs58(a) {
  try { const raw = b58decode(String(a)); return raw.length === 36 && raw[0] === 0x58 && raw[1] === 0x91; } catch { return false; }
}

/**
 * Certaines entrées anciennes ont une clé v1 dans le champ « pubkey » au lieu d'une adresse v2 : elles ne
 * correspondaient donc jamais à l'indexeur (statut de membre, chronologie). On range la clé en pubkey_v1 puis on
 * retrouve l'adresse v2 : par l'encodage de la clé v1 quand l'indexeur la connaît, sinon par le nom d'identité
 * (cas d'une identité qui a changé de clé), sinon on garde l'encodage de la clé v1 faute de mieux.
 */
function resolveAddresses(members, ids) {
  const stat = { already: 0, byKey: 0, byName: 0, guess: 0, invalid: 0 };
  for (const m of members) {
    if (!m.pubkey || isSs58(m.pubkey)) { stat.already++; continue; }
    let candidate;
    try { candidate = ss58FromV1(m.pubkey_v1 || m.pubkey); } catch { stat.invalid++; continue; } // valeur inexploitable : laissée telle quelle
    if (!m.pubkey_v1) m.pubkey_v1 = m.pubkey;
    if (ids.byAccount.has(candidate)) { m.pubkey = candidate; stat.byKey++; }
    else if (m.uid && ids.byName.has(m.uid)) { m.pubkey = ids.byName.get(m.uid); stat.byName++; }
    else { m.pubkey = candidate; stat.guess++; }
  }
  return stat;
}

// ---------- fusion ----------
const slimSource = (s) => ({
  title: s.title || null,
  city: s.city || null,
  address: s.address || null,
  description: s.description || null,
  tags: Array.isArray(s.tags) ? s.tags : [],
  socials: Array.isArray(s.socials) ? s.socials : [],
  geoPoint: s.geoPoint && Number.isFinite(Number(s.geoPoint.lat)) && Number.isFinite(Number(s.geoPoint.lon))
    && Math.abs(Number(s.geoPoint.lat)) <= 90 && Math.abs(Number(s.geoPoint.lon)) <= 180
    ? { lat: Number(s.geoPoint.lat), lon: Number(s.geoPoint.lon) } : null,
  time: s.time || 0,
});


// ---------- fusion des doublons ----------
// Une même identité Ğ1 peut avoir deux profils Cesium+ (ancienne et nouvelle clé v1) qui donnent la
// même adresse v2. On garde une seule entrée : le profil le plus récent l'emporte champ par champ,
// ses champs vides sont complétés par les profils plus anciens, tags et contacts sont réunis.
const unionBy = (lists, keyFn) => {
  const seen = new Set();
  const out = [];
  for (const item of lists.flat()) {
    const k = keyFn(item);
    if (!seen.has(k)) { seen.add(k); out.push(item); }
  }
  return out;
};

function mergeGroup(group) {
  // Profils du plus récent au plus ancien ; ceux qui n'ont pas de profil passent en dernier
  const ranked = [...group].sort((a, b) => (b.profile?._source?.time || 0) - (a.profile?._source?.time || 0));
  const base = group.find((e) => e.source === 'g1_wot') || ranked[0];
  const srcs = ranked.map((e) => e.profile?._source).filter(Boolean);
  const pick = (field) => srcs.map((x) => x[field]).find((v) => v !== null && v !== undefined && v !== '') ?? null;
  const merged = {
    ...base,
    uid: group.map((e) => e.uid).find(Boolean) || null,
    added_date: group.map((e) => e.added_date).filter(Boolean).sort()[0],
    member_v2: group.some((e) => e.member_v2),
    profile: srcs.length ? { found: true, _source: {
      title: pick('title'), city: pick('city'), address: pick('address'), description: pick('description'),
      geoPoint: pick('geoPoint'),
      tags: unionBy(srcs.map((x) => x.tags || []), (t) => String(t).toLowerCase()),
      socials: unionBy(srcs.map((x) => x.socials || []), (c) => `${c.type}|${c.url}`),
      time: Math.max(...srcs.map((x) => x.time || 0)),
    } } : { found: false },
  };
  // Clé v1 du profil le plus récent en tête (c'est elle qu'on contacte), les autres en mémoire
  const keys = unionBy([ranked.map((e) => e.pubkey_v1).filter(Boolean), group.flatMap((e) => e.pubkey_v1_old || [])], (k) => k);
  if (keys.length) merged.pubkey_v1 = keys[0];
  if (keys.length > 1) merged.pubkey_v1_old = keys.slice(1); else delete merged.pubkey_v1_old;
  const linked = unionBy(group.map((e) => e.linked_accounts || []).filter((l) => Array.isArray(l)), (x) => JSON.stringify(x));
  if (linked.length) merged.linked_accounts = linked;
  return merged;
}

/** Une seule entrée par adresse v2 ; retourne { members, merged } (nombre de groupes fusionnés). */
export function mergeDuplicates(members) {
  const groups = new Map();
  const order = [];
  for (const m of members) {
    const key = m.pubkey || m.uid;
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key).push(m);
  }
  let merged = 0;
  const out = order.map((k) => {
    const g = groups.get(k);
    if (g.length === 1) return g[0];
    merged++;
    return mergeGroup(g);
  });
  return { members: out, merged };
}

async function main() {
  const raw = JSON.parse(readFileSync(FILE, 'utf8'));
  const before = raw.members.length;
  const sinceIso = raw.metadata?.updated_date;
  const since = Math.max(0, Math.floor(Date.parse(sinceIso) / 1000) - MARGIN_S) || 0;
  log(`${FILE} : ${before} entrées, instantané du ${sinceIso}`);

  // Contrôle de l'encodeur SS58 sur les paires connues. Environ 6 % des identités ont migré vers une
  // autre clé : leur adresse v2 n'est pas l'encodage de leur clé v1, ce n'est pas une erreur.
  const pairs = raw.members.filter((m) => m.pubkey_v1 && m.pubkey);
  const same = pairs.filter((m) => ss58FromV1(m.pubkey_v1) === m.pubkey).length;
  const rate = pairs.length ? same / pairs.length : 1;
  if (rate < 0.85) throw new Error(`encodage SS58 incohérent (${(rate * 100).toFixed(0)} % de concordance) : abandon`);
  log(`Encodeur SS58 : ${(rate * 100).toFixed(1)} % de concordance sur ${pairs.length} paires (le reste : clés migrées)`);

  log('Lecture des profils Cesium+…');
  const profiles = await fetchProfiles(since);
  log('Lecture des identités (Squid)…');
  const ids = await fetchIdentities();
  const members = new Map([...ids.byAccount].filter(([, v]) => v.isMember).map(([a, v]) => [a, v.name]));
  const fixed = resolveAddresses(raw.members, ids);
  log(`Adresses v2 : ${fixed.already} déjà valides, ${fixed.byKey + fixed.byName + fixed.guess} reconstituées depuis une clé v1 (${fixed.byKey} par la clé, ${fixed.byName} par le nom d'identité, ${fixed.guess} par simple encodage), ${fixed.invalid} valeurs inexploitables laissées telles quelles`);

  const byV1 = new Map();
  for (const m of raw.members) {
    if (m.pubkey_v1) byV1.set(m.pubkey_v1, m);
    for (const old of m.pubkey_v1_old || []) byV1.set(old, m);
  }
  let updated = 0; let added = 0;
  for (const [id, s] of profiles) {
    const slim = slimSource(s);
    const known = byV1.get(id);
    if (known) {
      known.profile = { found: true, _source: slim };
      updated++;
    } else if (slim.title || slim.description || slim.geoPoint) {
      const addr = ss58FromV1(id);
      const entry = {
        pubkey: addr, uid: members.get(addr) || null, added_date: new Date().toISOString(),
        source: 'g1_wallet_cesium_live', pubkey_v1: id, profile: { found: true, _source: slim },
      };
      raw.members.push(entry);
      byV1.set(id, entry);
      added++;
    }
  }

  const dedup = mergeDuplicates(raw.members);
  raw.members = dedup.members;
  log(`Doublons fusionnés: ${dedup.merged} identités (${before + added - raw.members.length} entrées en moins)`);

  let flagged = 0;
  const out = raw.members.map((m) => {
    const isMember = m.pubkey ? ids.byAccount.get(m.pubkey)?.isMember === true : false;
    if (isMember) flagged++;
    const entry = { pubkey: m.pubkey, uid: m.uid || (isMember ? members.get(m.pubkey) : null) || null,
      added_date: m.added_date, source: m.source, member_v2: isMember };
    if (m.pubkey_v1) entry.pubkey_v1 = m.pubkey_v1;
    if (m.pubkey_v1_old) entry.pubkey_v1_old = m.pubkey_v1_old;
    if (m.linked_accounts) entry.linked_accounts = m.linked_accounts;
    const p = m.profile;
    if (p && p.found) {
      const s = p._source || {};
      entry.profile = { found: true, _source: s.time !== undefined && !s.signature ? s : slimSource(s) };
    } else {
      entry.profile = { found: false };
    }
    return entry;
  });

  const result = {
    metadata: { ...raw.metadata, updated_date: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
      total_members: out.length, members_v2_now: flagged, source: 'g1_wot_v2s_squid+cesium_live' },
    members: out,
  };
  log(`Profils mis à jour: ${updated}, ajoutés: ${added}, membres v2 actuels dans le fichier: ${flagged}`);
  const json = JSON.stringify(result);
  log(`Taille: ${(json.length / 1e6).toFixed(1)} Mo (avant: ${(readFileSync(FILE).length / 1e6).toFixed(1)} Mo)`);
  if (DRY) { log('--dry-run : rien écrit'); return; }
  if (existsSync(FILE)) renameSync(FILE, FILE.replace(/\.json$/, '.prev.json'));
  writeFileSync(FILE, json);
  log(`Écrit: ${FILE}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`ERREUR: ${e.message}`); process.exit(1); });
}
