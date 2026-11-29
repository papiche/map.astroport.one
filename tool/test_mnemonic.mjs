#!/usr/bin/env node
// Test de la connexion par phrase secrète (compte Ğecko) : dérivation, échange de messages, destinataire.
// Usage : node tool/test_mnemonic.mjs
//
// Les vecteurs de référence ont été calculés avec polkadart_keyring (Keyring.fromUri en Ed25519, adresse
// encodée avec le préfixe 4450), la bibliothèque sur laquelle s'appuie la dérivation de Ğecko, à partir de la
// phrase de test ci-dessous (phrase publique, sans fonds : ne jamais y mettre d'argent).
// Vérification définitive : importer cette phrase dans Ğecko et comparer l'adresse de la racine et du
// portefeuille n° 0 avec celles de REF.
import fs from 'fs'; import vm from 'vm'; import { readFileSync } from 'fs';
import { dirname, join } from 'path'; import { fileURLToPath } from 'url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { crypto: globalThis.crypto, TextEncoder, TextDecoder, atob, btoa, console, setTimeout, setImmediate, window: {}, Uint8Array, Uint32Array, Int32Array, Float64Array, Array };
ctx.self = ctx; vm.createContext(ctx);
for (const f of ['nacl-fast', 'scrypt']) vm.runInContext(fs.readFileSync(join(ROOT, 'vendor', `${f}.min.js`), 'utf8'), ctx);
globalThis.nacl = ctx.nacl; globalThis.scrypt = ctx.scrypt;
const posted = [];
globalThis.fetch = async (url, opt) => { posted.push({ url, body: JSON.parse(opt.body) }); return { ok: true }; };
const msg = await import(join(ROOT, 'js/messaging.js'));
const mn = await import(join(ROOT, 'js/mnemonic.js'));
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');
let fails = 0; const check = (label, ok, detail = '') => { console.log((ok ? 'OK    ' : 'ÉCHEC ') + label + (detail ? '  ' + detail : '')); if (!ok) fails++; };

console.log('== 1. Dérivation du coffre de test face à la bibliothèque de référence (polkadart_keyring, celle de Ğecko)');
const REF = {"racine": {"adresse": "g1NG5qSKbyBfXU4WoPTLo1wgky817tbC9zcvVt43i1hGTqsLr", "pub": "9125f505bdef2cb5825b9931769316d3e2f22150786489a04f39b434ec9fb294"}, "//0": {"adresse": "g1Nv9m3ZadFAxELj6RnKRexW9EWNtK1cK4iN1wWUqMZ4UmEgz", "pub": "ae2e7e24f9c4e876543384bcae70564d0f71ddb3c4c1a038073ef85d5b8dc972"}, "//1": {"adresse": "g1M3mHuVx4apfF8kNNCwK58SxpVemBYnS5tyBNqtZtmZHaL84", "pub": "5b845af7928306776b5317741e9fec44741ee56f837fd92c51a05c5ddbb0f1b0"}, "//2": {"adresse": "g1MwuQv5bkUNciDxJct1unZsSfPaAxJDrDHc3fTKxE4oPMBnt", "pub": "83487420d0c68961d80303064b18b38678952eb7359026674b6dde315c9a3583"}};
const ref = REF;
const PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
for (const [name, d] of [['racine', null], ['//0', 0], ['//1', 1], ['//2', 2]]) {
  const { seed } = mn.seedFromMnemonic(PHRASE, d);
  const pub = mn.publicKeyFromSeed(seed);
  check(`clé publique ${name}`, hex(pub) === ref[name].pub);
  check(`adresse Ğ1 ${name}`, mn.addressFromPublicKey(pub) === ref[name].adresse, mn.addressFromPublicKey(pub).slice(0, 14) + '…');
}

console.log('\n== 2. Messages entre un compte Ğecko (//0) et un compte Cesium v1');
const gecko = (() => { const { seed } = mn.seedFromMnemonic(PHRASE, 0); return seed; })();
const geckoPub = msg.loginWithSeed(gecko);
check('la clé de session Ğecko = clé publique dérivée', geckoPub === msg.pubkeyFromAddress(ref['//0'].adresse));
msg.logout(); const bobPub = await msg.login('bob', 'pwdB'); msg.logout();
msg.loginWithSeed(gecko);
await msg.sendMessage(bobPub, 'Salut depuis un compte Ğecko, é à ü 🌍');
const toBob = posted.find((p) => p.url.includes('/inbox') && p.body.recipient === bobPub).body;
msg.logout(); await msg.login('bob', 'pwdB');
let served = [{ _id: 'a', _source: toBob }];
globalThis.fetch = async (url) => ({ ok: true, json: async () => ({ hits: { hits: served } }) });
const readByBob = await msg.fetchBox('inbox');
check('Cesium v1 lit le message envoyé par Ğecko', readByBob[0]?.text === 'Salut depuis un compte Ğecko, é à ü 🌍', JSON.stringify(readByBob[0]?.text));
globalThis.fetch = async (url, opt) => { posted.push({ url, body: JSON.parse(opt.body) }); return { ok: true }; };
await msg.sendMessage(geckoPub, 'Réponse de Cesium v1');
const toGecko = posted.filter((p) => p.url.includes('/inbox') && p.body.recipient === geckoPub).pop().body;
msg.logout(); msg.loginWithSeed(gecko);
served = [{ _id: 'b', _source: toGecko }];
globalThis.fetch = async (url) => ({ ok: true, json: async () => ({ hits: { hits: served } }) });
const readByGecko = await msg.fetchBox('inbox');
check('Ğecko lit le message envoyé par Cesium v1', readByGecko[0]?.text === 'Réponse de Cesium v1', JSON.stringify(readByGecko[0]?.text));

console.log('\n== 3. Phrase dans une autre langue : même entropie, mêmes clés');
const fr = {"en": "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", "fr": "abaisser abaisser abaisser abaisser abaisser abaisser abaisser abaisser abaisser abaisser abaisser abeille"};
const a = mn.seedFromMnemonic(fr.fr, 0); const b = mn.seedFromMnemonic(fr.en, 0);
check('langue détectée', a.language === 'french' && b.language === 'english', `${a.language} / ${b.language}`);
check('phrase française et phrase anglaise donnent la même clé', hex(a.seed) === hex(b.seed));
let rejected = false; try { mn.seedFromMnemonic('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon'); } catch { rejected = true; }
check('phrase à somme de contrôle fausse rejetée', rejected);

console.log('\n== 4. Destinataire : clé de l\'adresse v2 (Ğecko) plutôt que clé v1 du profil');
const g1 = JSON.parse(readFileSync(join(ROOT, 'g1.json'), 'utf8'));
const { normalizeG1 } = await import(join(ROOT, 'js/data.js'));
const entries = normalizeG1(g1).filter((e) => e.pubkey && e.pubkeyV1);
const same = entries.filter((e) => msg.recipientPubkey(e) === e.pubkeyV1).length;
const diff = entries.filter((e) => msg.recipientPubkey(e) !== e.pubkeyV1);
console.log(`   ${entries.length} entrées avec les deux clés : ${same} identiques, ${diff.length} où le destinataire change (${((diff.length / entries.length) * 100).toFixed(1)} %)`);
const ex = diff[0];
console.log(`   exemple ${ex.uid} : clé v1 du profil ${ex.pubkeyV1.slice(0, 10)}… -> envoi à la clé de l'adresse v2 ${msg.recipientPubkey(ex).slice(0, 10)}…`);
check('toutes les clés d\'adresse sont décodables', entries.every((e) => msg.recipientPubkey(e) && msg.recipientPubkey(e).length >= 43));
console.log(fails ? `\n${fails} ÉCHEC(S)` : '\nTous les contrôles sont passés');
process.exit(fails ? 1 : 0);
