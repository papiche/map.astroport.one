// Logique pure de js/billets.js : validation des événements du relai (donnée non fiable) et regroupement en carnets.
import assert from 'node:assert/strict';
import { parseStep, groupTrails, KIND } from '../js/billets.js';

const G = '5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY';
const ev = (id, content, extra = {}) => ({ kind: KIND, pubkey: 'aa', created_at: Number(id), tags: [['d', `${G}:${id}`], ['t', 'g1billet']], content: JSON.stringify(content), ...extra });

const ok = parseStep(ev('1796650000', { note: 'Bonjour', lat: 48.12, lon: -1.68, blog: 'https://exemple.org/x' }));
assert.deepEqual([ok.billet, ok.lat, ok.lon, ok.note, ok.blog], [G, 48.12, -1.68, 'Bonjour', 'https://exemple.org/x']);
// Donnée hostile : rien d'inattendu ne passe.
assert.equal(parseStep(ev('1796650001', { blog: 'javascript:alert(1)' })).blog, '', 'lien non https écarté');
assert.equal(parseStep(ev('1796650002', { photo: 'data:text/html;base64,AAAA' })).photo, '', 'photo non JPEG écartée');
assert.equal(parseStep(ev('1796650003', { lat: 'x', lon: 5 })).lat, null, 'position illisible écartée');
assert.equal(parseStep(ev('1796650004', { lat: 95, lon: 5 })).lat, null, 'latitude impossible écartée');
assert.equal(parseStep(ev('1796650005', { note: 'a\u0000b' + 'x'.repeat(400) })).note.length, 280, 'note bornée, sans contrôle');
assert.equal(parseStep({ ...ev('1796650006', {}), kind: 1 }), null, 'autre kind');
assert.equal(parseStep({ ...ev('1796650007', {}), tags: [['d', `${G}:1796650007`]] }), null, 'sans étiquette g1billet');
assert.equal(parseStep({ ...ev('1796650008', {}), content: 'pas du json' }), null);
assert.equal(parseStep(ev('12', {})), null, 'date de l’étape invalide');
assert.equal(parseStep(null), null);
// Regroupement : trié par date, doublon (même d, même auteur) gardé une fois, plusieurs billets séparés.
const H = '5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty';
const e2 = { ...ev('1796650200', { note: 'deux' }) };
const e1 = { ...ev('1796650100', { note: 'un' }) };
const dup = { ...e1, created_at: 1796650101, content: JSON.stringify({ note: 'un (modifié)' }) };
const other = { ...ev('1796650300', { note: 'autre' }), tags: [['d', `${H}:1796650300`], ['t', 'g1billet']] };
const trails = groupTrails([e2, e1, dup, other, { kind: 1 }]);
assert.equal(trails.size, 2);
assert.deepEqual(trails.get(G).map((s) => s.note), ['un (modifié)', 'deux']);
console.log('billets.js : carnets de route, validation des données du relai OK');
