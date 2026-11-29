#!/usr/bin/env node
// Audit de conformité des données de la carte : ce que la carte affiche, comparé au contenu des JSON.
//
// Usage : node tool/audit_data.mjs [--online] [--help]
//   --online   recoupe aussi le statut de membre avec l'indexeur Squid (réseau)
// Sortie : un rapport lisible ; code de sortie 1 si une anomalie bloquante est trouvée.
//
// Contrôles :
//  1. Fidélité de la normalisation : chaque champ affiché (titre, ville, adresse, description, tags, contacts,
//     position) est égal à celui du JSON source, avec les mêmes règles de repli que l'affichage.
//  2. Cohérence : identifiants uniques, coordonnées valides, adresses v2 à somme de contrôle correcte,
//     clés v1 plausibles, membres actuels = métadonnées, types de contacts reconnus.
//  3. Pièges d'affichage : dates (« Ajouté le » est une date d'import), positions par défaut partagées,
//     liens non cliquables, textes vides.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}
const ONLINE = process.argv.includes('--online');

const { normalizeG1 } = await import(join(ROOT, 'js/data.js'));
const { canonicalType, describeChannel } = await import(join(ROOT, 'js/channels.js'));
const g1 = JSON.parse(readFileSync(join(ROOT, 'g1.json'), 'utf8'));

let blocking = 0;
const out = [];
const section = (t) => out.push(`\n== ${t}`);
const ok = (m) => out.push(`  OK     ${m}`);
const warn = (m) => out.push(`  NOTE   ${m}`);
const bad = (m) => { blocking++; out.push(`  ÉCHEC  ${m}`); };
const pct = (n, t) => `${n} (${((n / t) * 100).toFixed(1)} %)`;

// ---------- 1. Fidélité de la normalisation ----------
section('1. Fidélité entre les JSON et ce que la carte affiche');
const e1 = normalizeG1(g1);
const rawFound = g1.members.filter((m) => m.profile?.found).length;
const rawGeo = g1.members.filter((m) => m.profile?.found && m.profile._source?.geoPoint).length;
(e1.length === rawFound ? ok : bad)(`g1.json : ${e1.length} entrées affichées pour ${rawFound} profils trouvés (${g1.members.length - rawFound} entrées sans profil, volontairement absentes)`);
(e1.filter((e) => e.lat != null).length === rawGeo ? ok : bad)(`g1 : ${e1.filter((e) => e.lat != null).length} positions affichées pour ${rawGeo} geoPoint dans le JSON`);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let mismatch = 0; const examples = [];
const byPub = new Map(g1.members.filter((m) => m.profile?.found).map((m) => [`g1-${m.pubkey || m.uid}`, m]));
for (const e of e1) {
  const m = byPub.get(e.id); const s = m.profile._source;
  const expect = { title: s.title || m.uid || 'Sans nom', city: s.city || null, address: s.address || null, description: s.description || null,
    tags: Array.isArray(s.tags) ? s.tags : [], socials: Array.isArray(s.socials) ? s.socials : [], lat: s.geoPoint ? s.geoPoint.lat : null, lon: s.geoPoint ? s.geoPoint.lon : null };
  for (const k of Object.keys(expect)) if (!same(e[k], expect[k])) { mismatch++; if (examples.length < 3) examples.push(`${e.id} ${k}`); }
}
(mismatch === 0 ? ok : bad)(`g1 : champs affichés identiques au JSON pour ${e1.length} entrées${mismatch ? ` (${mismatch} écarts, ex. ${examples.join(', ')})` : ''}`);

// ---------- 2. Cohérence ----------
section('2. Cohérence des données');
const ids = new Map(); for (const e of e1) ids.set(e.id, (ids.get(e.id) || 0) + 1);
const dup = [...ids.values()].filter((v) => v > 1).length;
(dup === 0 ? ok : bad)(`identifiants uniques (${ids.size} entrées, ${dup} doublons)`);

const badCoord = e1.filter((e) => e.lat != null && !(Math.abs(e.lat) <= 90 && Math.abs(e.lon) <= 180));
(badCoord.length === 0 ? ok : bad)(`coordonnées dans les bornes (${badCoord.length} hors bornes)`);
const nullIsland = e1.filter((e) => e.lat === 0 && e.lon === 0);
(nullIsland.length === 0 ? ok : warn)(`position 0,0 (« île nulle ») : ${nullIsland.length}`);

// Positions partagées par beaucoup d'entrées : position par défaut ou centre de commune
const spots = new Map();
for (const e of e1.filter((x) => x.lat != null)) { const k = `${e.lat},${e.lon}`; spots.set(k, (spots.get(k) || 0) + 1); }
const top = [...spots.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
warn(`positions les plus partagées (g1) : ${top.map(([k, n]) => `${k} → ${n}`).join(' ; ')} (centres de communes ou positions par défaut : elles se superposent sur la carte)`);

// SS58 : somme de contrôle de chaque adresse v2
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const dec = (s) => { let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) return null; n = n * 58n + BigInt(i); } const b = []; while (n > 0n) { b.unshift(Number(n & 0xffn)); n >>= 8n; } for (const c of s) { if (c === '1') b.unshift(0); else break; } return Buffer.from(b); };
let badSs58 = 0; let badV1 = 0;
for (const e of e1) {
  if (e.pubkey) {
    const raw = dec(e.pubkey);
    const okLen = raw && raw.length === 36 && raw[0] === 0x58 && raw[1] === 0x91;
    const sum = okLen && createHash('blake2b512').update(Buffer.concat([Buffer.from('SS58PRE'), raw.subarray(0, 34)])).digest().subarray(0, 2);
    if (!okLen || !sum.equals(raw.subarray(34))) badSs58++;
  }
  if (e.pubkeyV1) { const raw = dec(e.pubkeyV1); if (!raw || raw.length !== 32) badV1++; }
}
(badSs58 === 0 ? ok : bad)(`adresses v2 : somme de contrôle SS58 valide pour toutes (${badSs58} invalides)`);
(badV1 === 0 ? ok : bad)(`clés v1 : 32 octets en base58 pour toutes (${badV1} invalides)`);

const members = e1.filter((e) => e.isMemberV2 === true).length;
const metaN = g1.metadata?.members_v2_now;
(members === metaN ? ok : warn)(`membres actuels : ${members} entrées marquées, métadonnées : ${metaN} (l'écart vient des membres sans profil Cesium+, absents de la carte)`);

if (ONLINE) {
  const res = await fetch('https://indexer.duniter.org/v1/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ identities(first:1){ totalCount } m: identities(first:1, filter:{isMember:{equalTo:true}}){ totalCount } }' }), signal: AbortSignal.timeout(30000) });
  const j = (await res.json()).data;
  const live = new Set(); for (let o = 0; ; o += 1000) { const r = await (await fetch('https://indexer.duniter.org/v1/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: `{ identities(first:1000, offset:${o}, orderBy:INDEX_ASC, filter:{isMember:{equalTo:true}}){ nodes{ accountId } } }` }) })).json(); const n = r.data.identities.nodes; n.forEach((x) => live.add(x.accountId)); if (n.length < 1000) break; }
  const flagged = e1.filter((e) => e.isMemberV2 === true);
  const wrong = flagged.filter((e) => !live.has(e.pubkey)).length;
  const missed = e1.filter((e) => e.isMemberV2 !== true && live.has(e.pubkey)).length;
  (wrong === 0 && missed === 0 ? ok : bad)(`statut de membre vs indexeur en direct : ${wrong} marqués à tort, ${missed} oubliés (membres actuels en direct : ${live.size}, total ${j.identities.totalCount} identités)`);
}

// ---------- 3. Pièges d'affichage ----------
section("3. Pièges d'affichage");
const dates = new Map(); for (const m of g1.members) { const d = (m.added_date || '').slice(0, 10); dates.set(d, (dates.get(d) || 0) + 1); }
const topDate = [...dates.entries()].sort((a, b) => b[1] - a[1])[0];
warn(`date d'import (added_date) : ${pct(topDate[1], g1.members.length)} des entrées portent la même (${topDate[0]}) ; elle n'est plus affichée`);
// des profils Cesium+ datent de février 2017, avant le lancement de la Ğ1
const MIN = Date.parse('2017-01-01');
const NOW = Date.now();
const shown = e1;
const noDate = shown.filter((e) => !e.dateMs).length;
const outOfRange = shown.filter((e) => e.dateMs && (e.dateMs < MIN || e.dateMs > NOW)).length;
(outOfRange === 0 ? ok : bad)(`dates affichées (mise à jour du profil) : toutes entre 2017 et aujourd'hui (${outOfRange} hors plage, ${noDate} sans date, donc ligne masquée)`);

const allSocials = e1.flatMap((e) => e.socials);
const unknown = allSocials.filter((s) => !canonicalType(s)).length;
const unclickable = allSocials.filter((s) => { const d = describeChannel(s); return d && !d.href; }).length;
warn(`contacts : ${allSocials.length} au total ; ${unknown} de type indéterminé ; ${unclickable} sans lien cliquable (valeur affichée en texte)`);
const noTitle = e1.filter((e) => e.title === 'Sans nom').length;
(noTitle === 0 ? ok : warn)(`entrées sans nom (affichées « Sans nom ») : ${noTitle}`);
const noText = e1.filter((e) => !e.description && !e.city && !e.address && !e.socials.length).length;
warn(`profils sans aucun texte (ni description, ville, adresse, contact) : ${pct(noText, e1.length)} : seulement un nom sur la carte`);
const html = e1.filter((e) => /<[a-z!\/][^>]*>/i.test(`${e.title} ${e.description || ''} ${e.city || ''}`)).length;
warn(`textes contenant du balisage HTML : ${html} (échappés à l'affichage, jamais interprétés)`);

console.log(out.join('\n'));
console.log(blocking ? `\n${blocking} anomalie(s) bloquante(s)` : '\nAucune anomalie bloquante');
process.exit(blocking ? 1 : 0);
