// Stations astroportd en ligne, lues dans l'annuaire que chaque station sert (`GET /api/v1/stations`) et dans les balises
// 30850 du relai ORIGIN. Aucune donnée personnelle n'est conservée.

export const SERVERS = [
  // Les stations ORIGIN : l'annuaire de `relay.qo-op.com`, complété par les balises de l'UPlanet ORIGIN lues sur le relai ORIGIN (voir `ORIGIN_SWARM`).
  // Les UPlanet Ẑen (Âstro, caisses) ne sont plus listées à part : leurs monnaies s'affichent sur les stations ORIGIN qui les servent.
  { id: 'origin', base: 'relay.qo-op.com', label: 'ORIGIN', role: 'bac à sable ouvert',
    blurb: 'Réseau ouvert : le bac à sable pour découvrir UPlanet.' },
];

// Annuaires de coopératives connues : une station qui y figure (même PeerID que dans ORIGIN) sert aussi cette monnaie. Utile tant
// que les stations n'annoncent pas encore leurs monnaies dans leur balise ORIGIN (`uplanet:currencies`, astroportd ≥ 2.6.3).
// `fp` : empreinte courte de l'UPlanet (étiquette `uplanet:serves`), pour que le filtre par UPlanet retienne aussi ces stations.
export const COOP_DIRECTORIES = [{ base: 'astro.astroport.one', symbol: 'Â', name: 'Âstro', fp: 'b70bc59fa4da4991' }];

// Une station qui n'a pas réémis sa balise depuis 12 heures est dite silencieuse (elle en publie une toutes les 6 heures).
export const SILENT_AFTER = 12 * 3600;
export const isSilent = (st, now = Date.now() / 1000) => !!st.seenAt && now - st.seenAt > SILENT_AFTER;

/** « Â Âstro|☕ Café » (étiquette `uplanet:currencies`) ou [{ symbol, name }] (annuaire) → [{ symbol, name }], 8 au plus. */
export function currenciesOf(v) {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split('|').map((c) => { const i = c.trim().indexOf(' '); return i > 0 ? { symbol: c.trim().slice(0, i), name: c.trim().slice(i + 1) } : null; }) : [];
  return list.filter((c) => c && typeof c.symbol === 'string' && typeof c.name === 'string' && c.symbol.trim() && c.name.trim())
    .slice(0, 8).map((c) => ({ symbol: c.symbol.trim().slice(0, 8), name: c.name.trim().slice(0, 32) }));
}

/** UPlanet Ẑen servies par une station, chacune **identifiée par son empreinte courte** (16 caractères hexadécimaux, unique) :
 * étiquette `uplanet:planes` de la balise ORIGIN (« <empreinte> <sigle> <nom>|… »), ou liste `planes` de l'annuaire
 * ([{ fingerprint, symbol, name }]). Repli : `uplanet:serves` (empreintes seules) d'une station d'avant astroportd 3.11.0.
 * `coops` : étiquette `uplanet:coops` (« <empreinte> <clé de la coopérative>|… »), présente pour les chartes publiques.
 * → [{ fp, symbol, name, coop }] (vides s'ils manquent), sans doublon, 8 au plus. */
export function planesOf(v, serves = '', coops = '') {
  const keys = new Map(typeof coops === 'string' ? coops.split('|').map((e) => e.trim().split(/\s+/)).filter(([f, k]) => /^[0-9a-f]{16}$/.test(f || '') && /^[0-9a-f]{64}$/.test(k || '')) : []);
  const raw = Array.isArray(v) ? v.map((p) => [p?.fingerprint ?? p?.fp, p?.symbol, p?.name, p?.coop])
    : typeof v === 'string' && v.trim() ? v.split('|').map((e) => { const w = e.trim().split(/\s+/); return [w[0], w[1], w.slice(2).join(' ')]; }) : [];
  if (!raw.length && typeof serves === 'string') raw.push(...serves.split('|').map((f) => [f.trim()]));
  const out = [];
  for (const [fp, sym, name, coop] of raw) {
    const f = String(fp || '').toLowerCase();
    if (!/^[0-9a-f]{16}$/.test(f) || out.some((p) => p.fp === f)) continue;
    const s = typeof sym === 'string' ? sym.trim().slice(0, 8) : '';
    const n = typeof name === 'string' ? name.trim().slice(0, 32) : '';
    // Clé de la coopérative : seulement quand sa charte est publique (étiquette `uplanet:coops` ou champ `coop` de l'annuaire).
    const k = /^[0-9a-f]{64}$/.test(coop || '') ? coop : keys.get(f) || '';
    out.push({ fp: f, symbol: s && n ? s : '', name: s && n ? n : '', coop: k });
    if (out.length >= 8) break;
  }
  return out;
}

/** Station d'avant `uplanet:planes` : ses empreintes (`uplanet:serves`) et ses monnaies (`uplanet:currencies`) ne sont pas
 * reliées. Une seule de chaque : c'est forcément la même UPlanet, on les apparie ; au-delà, rien n'est deviné. */
export function pairOld(planes, currencies) {
  if (planes.length === 1 && !planes[0].name && currencies.length === 1) return [{ ...planes[0], symbol: currencies[0].symbol, name: currencies[0].name }];
  return planes;
}

/** Complète les UPlanet d'une station (même empreinte : le nom connu l'emporte sur l'absence de nom). */
export function addPlanes(st, list) {
  st.planes ||= [];
  for (const p of list) {
    const known = st.planes.find((x) => x.fp === p.fp);
    if (!known) st.planes.push({ ...p });
    else {
      if (!known.name && p.name) Object.assign(known, { symbol: p.symbol, name: p.name });
      if (!known.coop && p.coop) known.coop = p.coop;
    }
  }
}

/** Libellés des UPlanet Ẑen vues sur la carte : Map<empreinte, libellé>. Deux UPlanet homonymes (même sigle et même nom,
 * empreintes différentes) reçoivent chacune le début de leur empreinte ; une UPlanet sans nom, « UPlanet <empreinte> ». */
export function planeLabels(stations) {
  const seen = new Map();
  for (const st of stations || []) for (const p of st.planes || []) if (!seen.has(p.fp) || (!seen.get(p.fp).name && p.name)) seen.set(p.fp, p);
  const base = (p) => (p.name ? `${p.symbol} ${p.name}` : `UPlanet ${p.fp.slice(0, 8)}`);
  const count = new Map();
  for (const p of seen.values()) count.set(base(p), (count.get(base(p)) || 0) + 1);
  return new Map([...seen.values()].map((p) => [p.fp, count.get(base(p)) > 1 ? `${base(p)} · ${p.fp.slice(0, 6)}` : base(p)]));
}

/** Stations qui servent l'UPlanet d'empreinte `fp` (toutes si `fp` est vide). */
export const servingPlane = (stations, fp) => (fp ? stations.filter((st) => (st.planes || []).some((p) => p.fp === fp)) : stations);

/** Ajoute des monnaies à une station, sans doublon (par nom). */
export function addCurrencies(st, list) {
  st.currencies ||= [];
  for (const c of list) if (!st.currencies.some((x) => x.name === c.name)) st.currencies.push(c);
}

/** Monnaies lues dans les annuaires des coopératives connues : Map<PeerID, [{ symbol, name, fp }]>. */
export async function loadCoopCurrencies(ms = 8000) {
  const out = new Map();
  await Promise.all(COOP_DIRECTORIES.map(async (c) => {
    try {
      const d = await getJSON(directoryUrl(`https://${c.base}`), ms);
      for (const r of d?.stations || []) if (r?.station) out.set(r.station, [...(out.get(r.station) || []), { symbol: c.symbol, name: c.name, fp: c.fp }]);
    } catch { /* annuaire injoignable : la monnaie n'est pas montrée */ }
  }));
  return out;
}

// Stations astroportd : chaque station sert `GET /api/v1/stations`, l'annuaire de son UPlanet (balises 30850 : places,
// position à ≈ 1 km, matériel, adresse d'inscription), lisible depuis toute origine. On le lit sur le domaine du serveur
// et sur les stations passées dans l'adresse de la carte (`?station=https://ma-station.exemple.org`).
export const directoryUrl = (base) => `${String(base).replace(/\/$/, '')}/api/v1/stations`;
export const extraSeeds = () => {
  try { return new URLSearchParams(location.search).getAll('station').filter((u) => /^https:\/\/[\w.-]+(:\d+)?\/?$/.test(u)).slice(0, 3); } catch { return []; }
};
// Annuaires de secours, lus seulement si aucun relai ORIGIN ne répond : des stations astroportd connues (`/api/v1/stations`).
export const FALLBACK_SEEDS = ['https://qo-op.com'];
const isLocal = (u) => /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(u || '');
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

async function getJSON(url, ms) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const TIERS = [[41, 'brain', 'Brain'], [11, 'standard', 'Standard'], [0, 'light', 'Light']];

/** TIERS : classes de puissance d'une station. */
/** Station normalisée depuis une ligne de l'annuaire astroportd (`GET /api/v1/stations`). null si inutilisable. */
export function fromDirectory(r) {
  if (!r || !r.station) return null;
  const url = /^https:\/\//.test(r.url || '') && !isLocal(r.url) ? r.url : '';
  const tier = TIERS.find(([, key]) => key === r.tier) || TIERS[2];
  const lat = Number.isFinite(r.lat) ? r.lat : null;
  const lon = Number.isFinite(r.lon) ? r.lon : null;
  return {
    id: `station-${r.station}`, source: 'station', astroportd: true,
    title: r.name || r.station, hostname: r.name || '', city: '',
    url, join: /^https:\/\//.test(r.join || '') ? r.join : '', relay: r.relay || '', ipfsnodeid: r.station,
    lat: lat !== null && lon !== null ? lat : null, lon: lat !== null && lon !== null ? lon : null,
    online: url ? null : false,
    powerScore: Math.round(num(r.power)), tier: tier[1], tierLabel: tier[2],
    gpuName: '', gpuVram: num(r.gpu_gb), cpuCores: parseInt(r.cpu_cores, 10) || 0, ramGb: num(r.ram_gb), diskGb: num(r.storage_free_gb),
    nostrSlots: r.total || 0, zcSlots: 0, used: r.used || 0, open: r.open !== false,
    paf: r.paf_cents ? Math.round(r.paf_cents) / 100 : 0,
    present: r.present !== false, mode: r.mode || null, uplanet: r.uplanet || null, coop: /^[0-9a-f]{64}$/.test(r.coop || '') ? r.coop : null, charterVersion: r.charter_version || null, price: r.price != null && Number.isFinite(parseFloat(r.price)) ? parseFloat(r.price) : null, // en Ẑ, deux décimales (« 1.00 »)
    multipass: 0, uptime: '', version: '', enriched: true,
    // Station sans adresse web : elle n'est joignable que par le maillage P2P de son UPlanet (aucun DNS). Sa balise récente dit
    // qu'elle vit ; ce n'est pas une station « injoignable ».
    p2pOnly: !url,
    seenAt: Number.isFinite(r.at) ? r.at : 0,
    silent: isSilent({ seenAt: Number.isFinite(r.at) ? r.at : 0 }),
    software: typeof r.software === 'string' ? r.software.slice(0, 40) : '',
    currencies: currenciesOf(r.currencies),
    planes: planesOf(r.planes),
    health: typeof r.health === 'string' && r.health !== 'unknown' ? r.health.slice(0, 20) : '',
  };
}

// ---- MULTIPASS ----
// Profils Nostr (kind 0, tag « g1pub: ») lus sur le relais. Ils n'ont PAS de position : leur champ « city » est la ville
// de la station d'accueil, pas celle de la personne. Ils sont rattachés à leur station (nombre et identifiants dans sa fiche)
// et jamais placés sur la carte. On n'en garde que l'identifiant Nostr : ni courriel, ni solde, ni nom de profil.

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function bech32Polymod(values) {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0;
}

/** Clé publique Nostr (hexadécimale, 64 caractères) -> npub (bech32). null si la clé est invalide. */
export function npubFromHex(hex) {
  if (!/^[0-9a-f]{64}$/i.test(hex || '')) return null;
  const bytes = hex.match(/../g).map((h) => parseInt(h, 16));
  const data = [];
  let acc = 0; let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; data.push((acc >> bits) & 31); }
  }
  if (bits > 0) data.push((acc << (5 - bits)) & 31);
  const hrp = 'npub';
  const expand = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
  const mod = bech32Polymod([...expand, ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >> (5 * (5 - i))) & 31);
  return `${hrp}1${[...data, ...checksum].map((d) => BECH32[d]).join('')}`;
}

const round2 = (v) => Math.round(parseFloat(v) * 100) / 100;
const located = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0);
const shortNpub = (npub) => `${npub.slice(0, 9)}…${npub.slice(-4)}`;

/** Interroge un relais Nostr (WebSocket) et rend les événements reçus avant EOSE ou le délai. */
function relayQuery(relayUrl, filter, ms = 10000) {
  return new Promise((resolve) => {
    const events = [];
    let ws;
    const done = () => { try { ws?.close(); } catch { /* déjà fermé */ } resolve(events); };
    const timer = setTimeout(done, ms);
    try { ws = new WebSocket(relayUrl); } catch { clearTimeout(timer); resolve(events); return; }
    ws.onopen = () => ws.send(JSON.stringify(['REQ', 'g1map', filter]));
    ws.onmessage = (m) => {
      let d; try { d = JSON.parse(m.data); } catch { return; }
      if (d[0] === 'EVENT') events.push(d[2]);
      else if (d[0] === 'EOSE') { clearTimeout(timer); done(); }
    };
    ws.onerror = () => { clearTimeout(timer); done(); };
  });
}

const NOT_A_PERSON = /^(UMAP|SECTOR|REGION)_/i; // identités de cellules géographiques, pas des personnes

/** Identifiants des MULTIPASS d'un relais, rattachés aux stations par leur nœud IPFS (champ home_station). */
export async function loadMultipass(relayUrl) {
  const events = await relayQuery(relayUrl, { kinds: [0], limit: 2000 });
  const out = new Map();
  for (const ev of events) {
    if (!(ev.tags || []).some((t) => t[0] === 'i' && String(t[1]).startsWith('g1pub:'))) continue; // pas un MULTIPASS
    let prof = {};
    try { prof = JSON.parse(ev.content); } catch { /* profil illisible : l'identifiant suffit */ }
    if (NOT_A_PERSON.test(String(prof.name || '')) || prof.bot === true || prof.bot === 'true') continue;
    const npub = npubFromHex(ev.pubkey);
    if (!npub) continue;
    // home_station vaut « <identifiant du nœud IPFS>:<empreinte> » : seul le nœud sert à rattacher la station
    const node = String(prof.home_station || '').split(':')[0];
    out.set(ev.pubkey, { npub, node });
  }
  return [...out.values()];
}

/** Rattache les MULTIPASS à leur station ; retourne le nombre de MULTIPASS sans station connue. */
export function attachMultipass(stations, multipass) {
  const byNode = new Map(stations.map((st) => [st.ipfsnodeid, st]));
  for (const st of stations) st.multipassNpubs = [];
  let orphans = 0;
  for (const m of multipass) {
    const st = byNode.get(m.node);
    if (st) st.multipassNpubs.push(m.npub); else orphans++;
  }
  return orphans;
}

/** Liste des stations d'un serveur : { stations, hidden: { local, noPosition }, swarms }. Lance si aucun annuaire ne répond. */
export async function loadStations(server, { timeoutMs = 10000 } = {}) {
  const bases = [`https://${server.base}`, ...extraSeeds()];
  const dirR = await Promise.allSettled(bases.map((b) => getJSON(directoryUrl(b), timeoutMs)));
  const dirs = dirR.filter((r) => r.status === 'fulfilled' && Array.isArray(r.value?.stations));
  if (!dirs.length) throw dirR[0].reason;
  const list = [];
  const add = (s) => { if (s && !list.some((x) => x.id === s.id)) list.push(s); };
  // Les modes de station (Forteresse, Village, Place) n'existent plus ; une vieille balise « forteresse » reste cachée.
  for (const d of dirs) for (const row of d.value.stations) if (row?.mode !== 'forteresse') add(fromDirectory(row));
  const noPosition = list.filter((s) => s.lat == null || s.lon == null).length;
  const swarms = dirs.map((d) => d.value.swarm_id).filter(Boolean);
  return { stations: list, hidden: { local: 0, noPosition }, swarms };
}

/** Une station répond-elle ? Requête « no-cors » : aboutit si le serveur est joignable, quelle que soit sa politique CORS. */
export async function isReachable(station, ms = 7000) {
  try {
    await fetch(station.url, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(ms) });
    return true;
  } catch {
    return false;
  }
}

// ---- Toutes les UPlanet : balises lues sur le relai ORIGIN ----
// ORIGIN « réunit toutes les UPlanet » : chaque station d'une UPlanet ẐEN y annonce
// aussi sa balise (kind 30850), avec le nom de son UPlanet, la version de sa charte et la clé de sa coopérative. Une
// La carte regroupe ces balises par constellation (`swarm_id`).
export const ORIGIN_RELAY = 'wss://relay.qo-op.com';
/** Les deux gîtes de l'hôtel ORIGIN : leurs relais relaient l'hôtel s'il tombe (mêmes balises, mêmes carnets). */
export const ORIGIN_GITES = ['wss://astroport.guenoel.fr', 'wss://sagittarius.astroport.one'];
export const DEFAULT_CHARTER_URL = 'https://papiche.github.io/astroportd/CHARTE_UPLANET.html';
const BEACON_MAX_AGE = 8 * 86400; // balises lues sur 8 jours : une station silencieuse depuis plus de 12 h reste montrée, marquée

/** Balise 30850 → ligne d'annuaire (même forme que `GET /api/v1/stations`) ; null si ce n'est pas une balise de station. */
export function beaconRow(ev) {
  const g = {};
  for (const t of ev?.tags || []) if (Array.isArray(t) && typeof t[1] === 'string' && !(t[0] in g)) g[t[0]] = t[1];
  if (ev?.kind !== 30850 || g.d !== 'economic-health' || !/^12D3KooW[1-9A-HJ-NP-Za-km-z]{20,60}$/.test(g.station || '') || !/^[\w]{1,64}$/.test(g.swarm_id || '')) return null;
  const n = (k) => { const v = parseFloat(g[k]); return Number.isFinite(v) ? v : null; };
  const rawUrl = g.url || g['station:url'] || '';
  const url = /^https:\/\/[\w.-]+(:\d+)?\/?$/.test(rawUrl) ? rawUrl.replace(/\/$/, '') : '';
  const astroportd = g['register:open'] != null;
  const used = parseInt(g['capacity:multipass_used'], 10) || 0;
  const total = parseInt(g['capacity:multipass_total'], 10) || 0;
  let lat = n('geo:lat'); let lon = n('geo:lon');
  if (lat === 0 && lon === 0) { lat = null; lon = null; } // 0/0 : position inconnue
  return {
    station: g.station, name: g['station:name'] || `…${g.station.slice(-8)}`, url, join: url ? `${url}/register` : '',
    relay: /^wss:\/\/[\w.-]+(:\d+)?\/?$/.test(g.relay || '') ? g.relay : '', lat, lon, used, total,
    open: astroportd ? g['register:open'] === 'true' : total === 0 || used < total, astroportd,
    tier: (g['hw:tier'] || 'light').toLowerCase(), power: n('hw:power_score') || 0, gpu_gb: n('hw:gpu_vram_gb') || 0,
    price: g['price:multipass'] ?? null, paf_cents: parseInt(g['paf:machine'], 10) || 0,
    present: g['geo:present'] !== 'false', mode: g['station:mode'] || null, uplanet: g['uplanet:name'] || null, charter_version: g['charter:version'] || null, coop: g.coop || null,
    cpu_cores: parseInt(g['hw:cpu_cores'], 10) || null, ram_gb: n('hw:ram_gb'), storage_free_gb: parseInt(g['storage:free_gb'], 10) || null,
    software: g.software || null, health: g['health:status'] || 'unknown', week: g.week || null,
    swarm: g.swarm_id, at: ev.created_at || 0, currencies: currenciesOf(g['uplanet:currencies'] || ''),
    planes: pairOld(planesOf(g['uplanet:planes'] || '', g['uplanet:serves'] || '', g['uplanet:coops'] || ''), currenciesOf(g['uplanet:currencies'] || '')),
  };
}

/** Relais ORIGIN lus : l'hôtel et ses deux gîtes, plus ceux passés dans l'adresse de la carte (`?relay=wss://…`, comme le réglage
 * `ORIGIN_RELAY` d'une coopérative), 4 au plus : les trois par défaut, donc un seul `?relay=` en plus. */
export const originRelays = () => {
  let extra = [];
  try { extra = new URLSearchParams(location.search).getAll('relay').filter((u) => /^wss:\/\/[\w.-]+(:\d+)?\/?$/.test(u)); } catch { /* hors navigateur */ }
  return [...new Set([ORIGIN_RELAY, ...ORIGIN_GITES, ...extra])].slice(0, 4);
};

// `swarm_id` de l'UPlanet ORIGIN : adresse ss58 du portefeuille de UPLANETNAME = 64 zéros, la même sur toutes les stations
// ORIGIN. Les stations d'avant astroportd 2.2 n'annoncent pas `uplanet:name` : c'est ce qui permet de la nommer quand même.
export const ORIGIN_SWARM = 'g1LBF94vApBWxJExucfEQyTRkAN1eFEnD5EFA2ZN8J1PpcdZ5';

/** Regroupe des lignes d'annuaire (la plus récente par station) en UPlanet : [{ swarm, name, coop, charterVersion, rows }],
 * les plus peuplées d'abord, ORIGIN en premier à égalité. Une Forteresse n'apparaît jamais. */
export function groupConstellations(rows) {
  const latest = new Map();
  for (const r of rows) if (r && (!latest.has(r.station) || latest.get(r.station).at < r.at)) latest.set(r.station, r);
  const groups = new Map();
  for (const r of latest.values()) {
    if (r.mode === 'forteresse') continue;
    const g = groups.get(r.swarm) || { swarm: r.swarm, name: r.swarm === ORIGIN_SWARM ? 'ORIGIN' : null, coop: null, charterVersion: null, rows: [] };
    g.rows.push(r);
    g.name ||= r.uplanet; g.coop ||= r.coop; g.charterVersion ||= r.charter_version;
    groups.set(r.swarm, g);
  }
  return [...groups.values()].sort((a, b) => b.rows.length - a.rows.length || (b.swarm === ORIGIN_SWARM) - (a.swarm === ORIGIN_SWARM));
}

/** UPlanet annoncées : balises 30850 des relais ORIGIN (chaque station qui n'est pas une Forteresse, de toute UPlanet, y
 * annonce la sienne), plus les annuaires des stations passées dans l'adresse (`?station=`). Si aucun relai ne répond, les
 * annuaires de secours ([`FALLBACK_SEEDS`]) prennent le relais. */
export async function loadConstellations(relays = originRelays(), ms = 10000) {
  const since = Math.floor(Date.now() / 1000) - BEACON_MAX_AGE;
  const fromDirectories = async (seeds) => {
    const got = await Promise.allSettled(seeds.map((b) => getJSON(directoryUrl(b), ms)));
    return got.filter((r) => r.status === 'fulfilled' && Array.isArray(r.value?.stations) && /^\w{1,64}$/.test(r.value.swarm_id || ''))
      .flatMap((r) => r.value.stations.filter((row) => row?.station && (row.at || 0) >= since).map((row) => ({ ...row, swarm: r.value.swarm_id })));
  };
  const [events, seeded] = await Promise.all([
    Promise.all(relays.map((r) => relayQuery(r, { kinds: [30850], '#d': ['economic-health'], since, limit: 2000 }, ms))).then((all) => all.flat()),
    fromDirectories(extraSeeds()),
  ]);
  let rows = [...events.map(beaconRow).filter(Boolean), ...seeded];
  if (!rows.length) rows = await fromDirectories(FALLBACK_SEEDS);
  return groupConstellations(rows);
}

/** Données d'affichage d'une UPlanet découverte (même forme que `loadStations`). */
export function constellationData(group) {
  const stations = group.rows.map(fromDirectory).filter(Boolean);
  return { stations, hidden: { local: 0, noPosition: stations.filter((s) => s.lat == null).length }, swarms: [group.swarm] };
}

/** Relai Nostr d'une station : celui de sa coopérative, sinon la station elle-même (le relai d'astroportd est sur son port web). */
export const stationRelays = (st) => [st.relay, /^https:\/\//.test(st.url || '') ? st.url.replace(/^https/, 'wss').replace(/\/$/, '') : ''].filter(Boolean);

/** Charte d'une UPlanet : la configuration coopérative (kind 30800 `d=cooperative-config`) signée par sa clé `coop`, lue sur
 * le relai d'une de ses stations. { name, version, text } ; text null = charte type ; null = introuvable. */
/** Charte d'une UPlanet, signée par sa coopérative `coop` : configuration publiée (`cooperative-config`, UPlanet de la
 * station), ou charte publique d'une UPlanet Ẑen qu'elle sert (`uplanet-charter`). `{ private: true }` si la coopérative l'a
 * rendue privée ; null si introuvable. */
export async function loadCharter(coop, relays, ms = 8000, d = 'cooperative-config') {
  if (!/^[0-9a-f]{64}$/.test(coop || '')) return null;
  for (const relay of relays) {
    const evs = await relayQuery(relay, { kinds: [30800], authors: [coop], '#d': [d], limit: 1 }, ms);
    const ev = evs.filter((e) => e.pubkey === coop).sort((a, b) => b.created_at - a.created_at)[0];
    if (!ev) continue;
    let c = {};
    try { c = JSON.parse(ev.content); } catch { continue; }
    if (c?.private === true) return { private: true };
    const text = typeof c.CHARTER_TEXT === 'string' && c.CHARTER_TEXT.trim() ? c.CHARTER_TEXT.slice(0, 6000) : null;
    return { name: typeof c.UPLANET_NAME === 'string' ? c.UPLANET_NAME.slice(0, 48) : null, version: typeof c.CHARTER_VERSION === 'string' ? c.CHARTER_VERSION.slice(0, 12) : '1.0', text };
  }
  return null;
}
