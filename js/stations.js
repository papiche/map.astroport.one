// Stations Astroport.ONE en ligne, lues sur un serveur d'exploration (même méthode que earth/g1.html).
//
// La racine d'un UPassport (https://u.<domaine>/) renvoie les données de la station et la liste SWARM des
// stations qu'elle connaît (leur 12345.json). On filtre les stations locales (non routables), on garde les
// champs publics utiles à la carte et on laisse de côté les données personnelles du capitaine
// (courriel, clés) que ces fichiers contiennent.

export const SERVERS = [
  // Les stations ORIGIN (UPassport historique ou astroportd) : si `u.copylaradio.com` ne répond plus, l'entrée est remplie par
  // les balises de l'UPlanet ORIGIN lues sur le relai ORIGIN (voir `ORIGIN_SWARM`).
  { id: 'origin', base: 'copylaradio.com', label: 'ORIGIN', role: 'bac à sable ouvert',
    blurb: 'Réseau ouvert : le bac à sable pour découvrir UPlanet.' },
  { id: 'zen', base: 'astroport.one', label: 'astroport.one', role: 'UPlanet ẐEN[0]',
    blurb: 'Constellation certifiée, en monnaie réelle. Pas encore ouverte : ouverture quand le collectif aura embarqué assez de membres.' },
];

export const rootUrl = (server) => `https://u.${server.base}/`;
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

/** Station normalisée depuis un 12345.json (racine ou entrée SWARM). null si inutilisable. */
export function toStation(m, { primary = false } = {}) {
  const uspot = m.uSPOT || '';
  if (!uspot) return null;
  if (!primary && isLocal(uspot)) return { local: true };
  const cap = m.capacities || {};
  const stor = (cap.storage_details || {}).root || {};
  const eco = m.economy || {};
  const center = m.CENTER || {};
  const lat = num(m.STATION_LAT) || num(center.LAT);
  const lon = num(m.STATION_LON) || num(center.LON);
  const hasPosition = lat !== 0 || lon !== 0; // 0/0 = position inconnue
  const score = parseInt(cap.power_score, 10) || parseInt(m.power_score, 10) || 0;
  const tier = TIERS.find(([min]) => score >= min);
  const id = m.ipfsnodeid || m.IPFSNODEID || uspot;
  const hostname = m.hostname || '';
  const city = m.IPCity || '';
  return {
    id: `station-${id}`, source: 'station',
    title: hostname || uspot, hostname, city: city.replace(/,\s*France$/, ''),
    uspot, myIpfs: m.myIPFS || '', relay: m.myRELAY || '', g1station: m.g1station || '', ipfsnodeid: id,
    lat: hasPosition ? lat : null, lon: hasPosition ? lon : null,
    online: primary ? true : null,
    powerScore: score, tier: tier[1], tierLabel: tier[2],
    gpuName: (cap.gpu || {}).name || '', gpuVram: num((cap.gpu || {}).vram_gb),
    cpuCores: parseInt(cap.cpu_cores, 10) || 0, ramGb: num(cap.ram_gb),
    diskGb: num(stor.available_gb || cap.available_space_gb),
    nostrSlots: parseInt(cap.nostr_slots, 10) || 0, zcSlots: parseInt(cap.zencard_slots, 10) || 0,
    paf: parseInt(m.PAF, 10) || Math.round((parseInt(eco.captain_remuneration, 10) || 0) / 2),
    multipass: parseInt(eco.multipass_count, 10) || 0, zencards: parseInt(eco.zencard_count, 10) || 0,
    uptime: m.uptime || '', version: m.version || '',
    enriched: Boolean(cap.storage_details),
  };
}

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
    uspot: url, join: /^https:\/\//.test(r.join || '') ? r.join : '', myIpfs: '', relay: r.relay || '', g1station: '', ipfsnodeid: r.station,
    lat: lat !== null && lon !== null ? lat : null, lon: lat !== null && lon !== null ? lon : null,
    online: url ? null : false,
    powerScore: Math.round(num(r.power)), tier: tier[1], tierLabel: tier[2],
    gpuName: '', gpuVram: num(r.gpu_gb), cpuCores: parseInt(r.cpu_cores, 10) || 0, ramGb: num(r.ram_gb), diskGb: num(r.storage_free_gb),
    nostrSlots: r.total || 0, zcSlots: 0, used: r.used || 0, open: r.open !== false,
    paf: r.paf_cents ? Math.round(r.paf_cents) / 100 : 0,
    present: r.present !== false, mode: r.mode || null, uplanet: r.uplanet || null, coop: /^[0-9a-f]{64}$/.test(r.coop || '') ? r.coop : null, charterVersion: r.charter_version || null, price: r.price != null && Number.isFinite(parseFloat(r.price)) ? parseFloat(r.price) : null, // en Ẑ, deux décimales (« 1.00 »)
    multipass: 0, zencards: 0, uptime: '', version: '', enriched: true,
    // Station sans adresse web : elle n'est joignable que par le maillage P2P de son UPlanet (aucun DNS). Sa balise récente dit
    // qu'elle vit ; ce n'est pas une station « injoignable ».
    p2pOnly: !url,
    seenAt: Number.isFinite(r.at) ? r.at : 0,
    software: typeof r.software === 'string' ? r.software.slice(0, 40) : '',
    health: typeof r.health === 'string' && r.health !== 'unknown' ? r.health.slice(0, 20) : '',
  };
}

// ---- ZEN Cards et MULTIPASS ----
// Deux populations, deux sources publiques, deux traitements :
//  - ZEN Card (ẐEN CAPEX) : champ PLAYERs de la racine de chaque station, avec une position à 0,01° près.
//    Ce sont des marqueurs de la carte.
//  - MULTIPASS : profils Nostr (kind 0, tag « g1pub: ») lus sur le relais. Ils n'ont PAS de position : leur
//    champ « city » est la ville IP de la station d'accueil, pas celle de la personne. Ils sont donc rattachés
//    à leur station (nombre et identifiants dans sa fiche) et jamais placés sur la carte.
// Minimisation : ces sources contiennent des courriels, des adresses Ğ1, des soldes, des images, des liens, et
// des noms de profil dérivés du courriel. On n'en garde que l'identifiant Nostr (et la station d'accueil).
// Aucun de ces champs sensibles n'est conservé, affiché ni transmis, y compris le nom de profil.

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

/** ZEN Card minimale depuis une entrée PLAYERs ; null si l'identifiant est absent. */
export function toZenCard(p, station) {
  const npub = npubFromHex(p?.HEX);
  if (!npub) return null;
  const lat = round2(p.LAT); const lon = round2(p.LON);
  const ok = located(lat, lon);
  return {
    id: `zencard-${p.HEX.toLowerCase()}`, source: 'zencard', npub, title: `ZEN Card ${shortNpub(npub)}`,
    stationId: station.id, stationName: station.hostname || station.title,
    lat: ok ? lat : null, lon: ok ? lon : null,
  };
}

/** ZEN Cards publiées par une liste de stations : leur racine est lue en parallèle (celles qui l'interdisent sont ignorées). */
export async function loadZenCards(stations, { rootPlayers = [], ms = 9000 } = {}) {
  const out = new Map();
  const primary = stations[0];
  if (primary) for (const p of rootPlayers) { const z = toZenCard(p, primary); if (z) out.set(z.id, z); }
  const others = stations.slice(1).filter((st) => st.uspot && !st.astroportd);
  const settled = await Promise.allSettled(others.map(async (st) => ({ st, root: await getJSON(`${st.uspot.replace(/\/$/, '')}/`, ms) })));
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    for (const p of r.value.root.PLAYERs || []) { const z = toZenCard(p, r.value.st); if (z) out.set(z.id, z); }
  }
  return [...out.values()];
}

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

/** Liste des stations d'un serveur : { stations, hidden: { local, noPosition }, generated }. Lance si injoignable. */
export async function loadStations(server, { timeoutMs = 10000 } = {}) {
  // Deux sources, lues ensemble : le UPassport historique (12345.json) et l'annuaire des stations astroportd.
  const bases = [`https://${server.base}`, ...extraSeeds()];
  const [rootR, ...dirR] = await Promise.allSettled([getJSON(rootUrl(server), timeoutMs), ...bases.map((b) => getJSON(directoryUrl(b), timeoutMs))]);
  const dirs = dirR.filter((r) => r.status === 'fulfilled' && Array.isArray(r.value?.stations));
  if (rootR.status !== 'fulfilled' && !dirs.length) throw rootR.reason;
  const root = rootR.status === 'fulfilled' ? rootR.value : {};
  const list = [];
  let local = 0;
  const add = (s) => { if (s && !s.local && !list.some((x) => x.id === s.id)) list.push(s); else if (s?.local) local++; };
  if (rootR.status === 'fulfilled') add(toStation(root, { primary: true }));
  for (const raw of root.SWARM || []) if (raw && typeof raw === 'object') add(toStation(raw));
  // Les modes de station (Forteresse, Village, Place) n'existent plus ; une vieille balise « forteresse » reste cachée.
  for (const d of dirs) for (const row of d.value.stations) if (row?.mode !== 'forteresse') add(fromDirectory(row));
  const noPosition = list.filter((s) => s.lat == null || s.lon == null).length;
  const swarms = dirs.map((d) => d.value.swarm_id).filter(Boolean);
  return { stations: list, hidden: { local, noPosition }, generated: root.DATE || '', rootPlayers: root.PLAYERs || [], swarms };
}

/** Une station répond-elle ? Requête « no-cors » : aboutit si le serveur est joignable, quelle que soit sa politique CORS. */
export async function isReachable(station, ms = 7000) {
  try {
    await fetch(station.uspot, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(ms) });
    return true;
  } catch {
    return false;
  }
}

/** Complète une station avec son 12345.json publié sur IPNS (capacités détaillées). Silencieux en cas d'échec. */
export async function enrichStation(station, ms = 12000) {
  if (station.enriched || station.astroportd || !station.g1station) return station;
  try {
    const data = await getJSON(`${station.g1station.replace(/\/$/, '')}/12345.json`, ms);
    const full = toStation({ ...data, uSPOT: data.uSPOT || station.uspot }, { primary: true });
    if (full) Object.assign(station, { ...full, id: station.id, online: station.online, lat: full.lat ?? station.lat, lon: full.lon ?? station.lon, enriched: true });
  } catch { /* on garde ce qu'on a */ }
  return station;
}

// ---- Toutes les UPlanet : balises lues sur le relai ORIGIN ----
// ORIGIN « réunit toutes les UPlanet » : chaque station d'une UPlanet ẐEN y annonce
// aussi sa balise (kind 30850), avec le nom de son UPlanet, la version de sa charte et la clé de sa coopérative. Une
// La carte regroupe ces balises par constellation (`swarm_id`).
export const ORIGIN_RELAY = 'wss://relay.copylaradio.com';
export const DEFAULT_CHARTER_URL = 'https://papiche.github.io/astroportd/CHARTE_UPLANET.html';
const BEACON_MAX_AGE = 8 * 86400; // comme l'annuaire d'astroportd : une station muette depuis 8 jours disparaît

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
    station: g.station, name: g['station:name'] || `…${g.station.slice(-8)}`, url, join: url ? `${url}${astroportd ? '/register' : '/g1'}` : '',
    relay: /^wss:\/\/[\w.-]+(:\d+)?\/?$/.test(g.relay || '') ? g.relay : '', lat, lon, used, total,
    open: astroportd ? g['register:open'] === 'true' : total === 0 || used < total, astroportd,
    tier: (g['hw:tier'] || 'light').toLowerCase(), power: n('hw:power_score') || 0, gpu_gb: n('hw:gpu_vram_gb') || 0,
    price: g['price:multipass'] ?? null, paf_cents: parseInt(g['paf:machine'], 10) || 0,
    present: g['geo:present'] !== 'false', mode: g['station:mode'] || null, uplanet: g['uplanet:name'] || null, charter_version: g['charter:version'] || null, coop: g.coop || null,
    cpu_cores: parseInt(g['hw:cpu_cores'], 10) || null, ram_gb: n('hw:ram_gb'), storage_free_gb: parseInt(g['storage:free_gb'], 10) || null,
    software: g.software || null, health: g['health:status'] || 'unknown', week: g.week || null,
    swarm: g.swarm_id, at: ev.created_at || 0,
  };
}

/** Relais ORIGIN lus : celui par défaut, plus ceux passés dans l'adresse de la carte (`?relay=wss://…`, comme le réglage
 * `ORIGIN_RELAY` d'une coopérative), 4 au plus. */
export const originRelays = () => {
  let extra = [];
  try { extra = new URLSearchParams(location.search).getAll('relay').filter((u) => /^wss:\/\/[\w.-]+(:\d+)?\/?$/.test(u)); } catch { /* hors navigateur */ }
  return [...new Set([ORIGIN_RELAY, ...extra])].slice(0, 4);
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
  return { stations, hidden: { local: 0, noPosition: stations.filter((s) => s.lat == null).length }, generated: '', rootPlayers: [], swarms: [group.swarm] };
}

/** Relai Nostr d'une station : celui de sa coopérative, sinon la station elle-même (le relai d'astroportd est sur son port web). */
export const stationRelays = (st) => [st.relay, /^https:\/\//.test(st.uspot || '') ? st.uspot.replace(/^https/, 'wss').replace(/\/$/, '') : ''].filter(Boolean);

/** Charte d'une UPlanet : la configuration coopérative (kind 30800 `d=cooperative-config`) signée par sa clé `coop`, lue sur
 * le relai d'une de ses stations. { name, version, text } ; text null = charte type ; null = introuvable. */
export async function loadCharter(coop, relays, ms = 8000) {
  if (!/^[0-9a-f]{64}$/.test(coop || '')) return null;
  for (const relay of relays) {
    const evs = await relayQuery(relay, { kinds: [30800], authors: [coop], '#d': ['cooperative-config'], limit: 1 }, ms);
    const ev = evs.filter((e) => e.pubkey === coop).sort((a, b) => b.created_at - a.created_at)[0];
    if (!ev) continue;
    let c = {};
    try { c = JSON.parse(ev.content); } catch { continue; }
    const text = typeof c.CHARTER_TEXT === 'string' && c.CHARTER_TEXT.trim() ? c.CHARTER_TEXT.slice(0, 6000) : null;
    return { name: typeof c.UPLANET_NAME === 'string' ? c.UPLANET_NAME.slice(0, 48) : null, version: typeof c.CHARTER_VERSION === 'string' ? c.CHARTER_VERSION.slice(0, 12) : '1.0', text };
  }
  return null;
}
