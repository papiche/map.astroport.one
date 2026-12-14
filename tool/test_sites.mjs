// Logique pure de js/sites.js : fusion des annuaires `/api/v1/sites` des stations (donnée non fiable).
import assert from 'node:assert/strict';
import { absolute, mergeSites, sitesUrl } from '../js/sites.js';

const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64);
assert.equal(sitesUrl('https://relay.qo-op.com/'), 'https://relay.qo-op.com/api/v1/sites');
// Adresse relative résolue sur la station ; seul https passe.
assert.equal(absolute('https://st.exemple.org', '/site/alice/'), 'https://st.exemple.org/site/alice/');
assert.equal(absolute('https://st.exemple.org', 'https://alice.zone.org/'), 'https://alice.zone.org/');
for (const bad of ['javascript:alert(1)', 'http://x.org/a', 'https://u:p@x.org/', null, 42, 'x'.repeat(700)]) assert.equal(absolute('https://st.exemple.org', bad), '', String(bad).slice(0, 20));

const site = (hex, name, articles) => ({ hex, name, url: `/site/${name}/`, picture: 'http://pas-sur/a.jpg', articles });
const { sites, articles } = mergeSites([
  { base: 'https://a.org', station: 'Station A', data: { sites: [
    site(H1, 'alice', [{ title: 'Vieux', published: 10, url: '/site/alice/blog/vieux' }, { title: 'Récent', summary: '  Le   chapeau ', published: 30, url: '/site/alice/blog/recent', image: 'javascript:x' }, { title: '', url: '/x' }, { title: 'Sans adresse', url: 'javascript:x' }]),
    { hex: 'pas-une-cle', name: 'x', url: '/site/x/', articles: [{ title: 'Hostile', url: '/x' }] },
  ] } },
  // Le même membre listé par une autre station : gardé une fois.
  { base: 'https://b.org', station: 'Station B', data: { sites: [site(H1, 'alice', [{ title: 'Doublon', published: 99, url: '/d' }]), site(H2, 'bob', [{ title: 'Milieu', published: 20, url: 'https://bob.zone.org/blog/milieu' }])] } },
  { base: 'https://c.org', station: 'Cassée', data: { sites: 'pas une liste' } },
]);
assert.deepEqual(articles.map((a) => a.title), ['Récent', 'Milieu', 'Vieux'], 'du plus récent au plus ancien, sans article hostile ni doublon');
assert.equal(articles[0].summary, 'Le chapeau');
assert.equal(articles[0].image, '', 'image non sûre écartée');
assert.equal(articles[0].author.picture, '', 'photo http écartée');
assert.equal(articles[0].author.station, 'Station A');
assert.equal(articles[0].url, 'https://a.org/site/alice/blog/recent');
assert.deepEqual(sites.map((s) => s.name), ['alice', 'bob']);
assert.deepEqual(mergeSites([]), { sites: [], articles: [] });
console.log('sites ok');
