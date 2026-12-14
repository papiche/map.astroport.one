// Logique pure de js/stations.js : UPlanet Ẑen servies par chaque station, identifiées par leur empreinte (donnée non fiable).
import assert from 'node:assert/strict';
import { planesOf, addPlanes, planeLabels, servingPlane, beaconRow, pairOld } from '../js/stations.js';

const A = 'b70bc59fa4da4991', B = '0123456789abcdef', C = 'fedcba9876543210';
// Étiquette de la balise : empreinte, sigle, nom ; empreinte seule si la monnaie n'a pas encore de sigle.
assert.deepEqual(planesOf(`${A} Â Âstro|${B} Ẑ Ẑen|${C}`), [{ fp: A, symbol: 'Â', name: 'Âstro', coop: '' }, { fp: B, symbol: 'Ẑ', name: 'Ẑen', coop: '' }, { fp: C, symbol: '', name: '', coop: '' }]);
// Annuaire (`/api/v1/stations`) : même résultat.
assert.deepEqual(planesOf([{ fingerprint: A, symbol: 'Â', name: 'Âstro' }, { fingerprint: C, symbol: null, name: null }]), [{ fp: A, symbol: 'Â', name: 'Âstro', coop: '' }, { fp: C, symbol: '', name: '', coop: '' }]);
// Repli sur `uplanet:serves` d'une station plus ancienne ; donnée hostile écartée, 8 au plus, sans doublon.
assert.deepEqual(planesOf('', `${A}|${B}`).map((p) => p.fp), [A, B]);
assert.deepEqual(planesOf('pasunempreinte Ẑ Z|0123|zzzzzzzzzzzzzzzz Ẑ Z|<script> x y'), []);
assert.equal(planesOf(`${A} Â Âstro|`.repeat(20)).length, 1, 'doublon gardé une fois');
assert.equal(planesOf(Array.from({ length: 20 }, (_, i) => ({ fingerprint: i.toString(16).padStart(16, '0'), symbol: 'Ẑ', name: 'Z' }))).length, 8);
assert.deepEqual(planesOf(null), []);

// Deux UPlanet homonymes restent distinctes : le libellé porte le début de l'empreinte.
const st1 = { id: 's1', planes: planesOf(`${A} Ẑ Ẑen|${C}`) };
const st2 = { id: 's2', planes: planesOf(`${B} Ẑ Ẑen`) };
const st3 = { id: 's3', planes: [] };
const labels = planeLabels([st1, st2, st3]);
assert.equal(labels.get(A), 'Ẑ Ẑen · b70bc5');
assert.equal(labels.get(B), 'Ẑ Ẑen · 012345');
assert.equal(labels.get(C), 'UPlanet fedcba98');
// Une station sans nom pour une UPlanet que d'autres nomment : le nom connu l'emporte.
const unnamed = { planes: planesOf('', A) };
assert.equal(planeLabels([unnamed, { planes: planesOf(`${A} Â Âstro`) }]).get(A), 'Â Âstro');
addPlanes(unnamed, planesOf(`${A} Â Âstro|${B} Ẑ Ẑen`));
assert.deepEqual(unnamed.planes, [{ fp: A, symbol: 'Â', name: 'Âstro', coop: '' }, { fp: B, symbol: 'Ẑ', name: 'Ẑen', coop: '' }]);
// Filtre par empreinte.
assert.deepEqual(servingPlane([st1, st2, st3], A).map((s) => s.id), ['s1']);
assert.equal(servingPlane([st1, st2, st3], '').length, 3);

// Balise 30850 : les UPlanet servies viennent de `uplanet:planes`, sinon de `uplanet:serves`.
const tags = (extra) => [['d', 'economic-health'], ['station', '12D3KooWMbbWfSd8vq4eUKkhpnLh3ZMzgTghnH1fJ7bxfqmyNCkv'], ['swarm_id', 'g1LBF94vApBWxJExucfEQyTRkAN1eFEnD5EFA2ZN8J1PpcdZ5'], ...extra];
assert.deepEqual(beaconRow({ kind: 30850, created_at: 1, tags: tags([['uplanet:planes', `${A} Â Âstro`], ['uplanet:serves', B]]) }).planes, [{ fp: A, symbol: 'Â', name: 'Âstro', coop: '' }]);
assert.deepEqual(beaconRow({ kind: 30850, created_at: 1, tags: tags([['uplanet:serves', A]]) }).planes, [{ fp: A, symbol: '', name: '', coop: '' }]);
// Station d'avant `uplanet:planes` : une empreinte et une monnaie s'apparient ; deux de chaque, rien n'est deviné.
assert.deepEqual(beaconRow({ kind: 30850, created_at: 1, tags: tags([['uplanet:serves', A], ['uplanet:currencies', 'Â Âstro']]) }).planes, [{ fp: A, symbol: 'Â', name: 'Âstro', coop: '' }]);
assert.deepEqual(pairOld(planesOf('', `${A}|${B}`), [{ symbol: 'Â', name: 'Âstro' }, { symbol: 'Ẑ', name: 'Ẑen' }]).map((p) => p.name), ['', '']);
// Charte publique : la clé de la coopérative vient de `uplanet:coops` (balise) ou du champ `coop` (annuaire) ; clé invalide écartée.
const K = 'ab'.repeat(32);
assert.equal(beaconRow({ kind: 30850, created_at: 1, tags: tags([['uplanet:planes', `${A} Â Âstro|${B} Ẑ Ẑen`], ['uplanet:coops', `${A} ${K}|${B} pas-une-cle`]]) }).planes.map((p) => p.coop).join(','), `${K},`);
assert.equal(planesOf([{ fingerprint: A, symbol: 'Â', name: 'Âstro', coop: K }])[0].coop, K);
assert.equal(planesOf([{ fingerprint: A, symbol: 'Â', name: 'Âstro', coop: 'javascript:' }])[0].coop, '');
const merged = { planes: planesOf(`${A} Â Âstro`) };
addPlanes(merged, planesOf(`${A} Â Âstro`, '', `${A} ${K}`));
assert.equal(merged.planes[0].coop, K, 'la clé lue dans la balise complète la station de l’annuaire');
console.log('stations.js : UPlanet Ẑen servies, par empreinte (homonymes distincts, données hostiles écartées) OK');
