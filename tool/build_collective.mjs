#!/usr/bin/env node
// Écrit collective.json : progression du collectif Ğ1FabLab sur Open Collective vers l'objectif
// d'ouverture du serveur Ẑen (production). Lu par la carte comme valeur de repli ; les navigateurs
// rafraîchissent ensuite le chiffre eux-mêmes (js/collective.js).
//
// Usage : node tool/build_collective.mjs [--help]
// Sortie : collective.json { slug, name, contributors, goal, recurringMonthEur, remaining, percent,
//          generated, url }
//
// Paramètres (variables d'environnement) :
//   OC_GOAL        nombre de membres visé (défaut 300)
//   OC_SLUG        collectif (défaut monnaie-libre)
// Un membre est un contributeur, quel que soit son don (« contributors » est le chiffre affiché par
// g1sms.fr). Le montant récurrent engagé est écrit à titre d'information.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeProgress, LIVE_QUERY, DEFAULTS } from '../js/collective.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 17).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

const slug = process.env.OC_SLUG || DEFAULTS.slug;
const cfg = { goal: Number(process.env.OC_GOAL || DEFAULTS.goal) };
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

const res = await fetch('https://api.opencollective.com/graphql/v2', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: LIVE_QUERY(slug).replace('account(slug:"' + slug + '"){', 'account(slug:"' + slug + '"){name slug ') }),
  signal: AbortSignal.timeout(30000),
});
if (!res.ok) { console.error(`ERREUR: Open Collective HTTP ${res.status} ${(await res.text()).slice(0, 160)}`); process.exit(1); }
const json = await res.json();
const a = json.data?.account;
if (!a) { console.error(`ERREUR: ${json.errors?.[0]?.message || 'compte introuvable'}`); process.exit(1); }

const r = a.stats.activeRecurringContributions;
const progress = computeProgress({ monthlyCents: r.monthly, yearlyCents: r.yearly, contributors: a.contributors.totalCount }, cfg);
const out = {
  slug: a.slug, name: a.name, ...progress,
  activeMonthly: r.monthlyCount, activeYearly: r.yearlyCount,
  generated: Math.floor(Date.now() / 1000), url: `https://opencollective.com/${a.slug}`,
};
writeFileSync(join(ROOT, 'collective.json'), JSON.stringify(out));
log(`${a.name} : ${out.contributors} contributeurs ; ${out.recurringMonthEur} €/mois récurrents ; il en reste ${out.remaining} sur ${cfg.goal} (${out.percent} %)`);
log('Écrit collective.json');
