import { loadSource, snapshotMeta } from './data.js';
import { fetchUpdatedProfiles, applyProfiles } from './live.js';
import { SearchIndex } from './search.js';
import { MapView, kindOf } from './map.js';
import { TimelinePlayer, loadTimeline, attachTimeline, isActive } from './timeline.js';
import { SERVERS, loadStations, isReachable, enrichStation, loadZenCards, loadMultipass, attachMultipass, loadConstellations, constellationData, loadCharter, stationRelays, DEFAULT_CHARTER_URL, ORIGIN_SWARM } from './stations.js';
import { loadCollective } from './collective.js';
import { describeChannel, canonicalType, channelLabel, CHANNEL_GROUPS } from './channels.js';
import { openCard } from './postcard.js';
import { ensureModel, embedQuery, loadVectorIndex, rankEntries, isModelReady } from './semantic.js';
import { fetchCurrentMembers, applyMembership } from './members.js';

const els = {
  loading: document.getElementById('loading'),
  loadingBar: document.getElementById('loading-bar'),
  loadingLabel: document.getElementById('loading-label'),
  searchInput: document.getElementById('search-input'),
  results: document.getElementById('results'),
  stats: document.getElementById('stats'),
  geoOnly: document.getElementById('geo-only'),
  memberOnly: document.getElementById('member-only'),
  semanticOn: document.getElementById('semantic-on'),
  semanticLabel: document.getElementById('semantic-label'),
  memberLabel: document.getElementById('member-label'),
  memberToggle: document.getElementById('member-toggle'),
  contactFilters: document.getElementById('contact-filters-list'),
  peopleControls: document.getElementById('people-controls'),
  subtitle: document.getElementById('subtitle'),
  stationsPanel: document.getElementById('stations-panel'),
  stationsList: document.getElementById('stations-list'),
  stationsStatus: document.getElementById('stations-status'),
  sidebar: document.getElementById('sidebar'),
  sidebarToggle: document.getElementById('sidebar-toggle'),
  detailPanel: document.getElementById('detail-panel'),
  detailContent: document.getElementById('detail-content'),
  detailClose: document.getElementById('detail-close'),
};

const state = {
  sources: new Set(['g1']),
  geoOnly: true,
  memberOnly: false,
  semantic: false,
  contactTypes: new Set(),
  query: '',
  selectedId: null,
};

let mapView = null;

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function formatDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function entryMetaLine(entry) {
  const bits = [];
  if (entry.city) bits.push(entry.city);
  if (entry.category) bits.push(entry.category);
  if (entry.price != null) bits.push(`${entry.price} ${entry.currency || ''}`.trim());
  return bits.join(' · ');
}

function renderResults(entries, note = '') {
  const MAX_RENDERED = 300;
  const shown = entries.slice(0, MAX_RENDERED);

  els.results.innerHTML = '';
  if (!entries.length) {
    els.results.innerHTML = `<div class="empty-state">
      <p><b>Aucun résultat.</b></p>
      <p>Essayez moins de mots, activez la recherche par le sens, ou retirez un filtre.</p>
      <button type="button" class="msg-btn" id="reset-filters">Réinitialiser la recherche</button>
    </div>`;
    $('reset-filters').addEventListener('click', () => resetFilters());
    els.stats.textContent = 'Aucun résultat';
    return;
  }
  const frag = document.createDocumentFragment();

  for (const entry of shown) {
    const card = document.createElement('button');
    card.type = 'button';
    const kind = kindOf(entry);
    card.className = `result-card result-card--${kind}`;
    if (entry.id === state.selectedId) card.classList.add('is-selected');
    card.innerHTML = `
      <span class="result-badge">Ğ1</span>
      <span class="result-body">
        <span class="result-title">${escapeHTML(entry.title)}</span>
        <span class="result-meta">${escapeHTML(entryMetaLine(entry)) || (entry.lat == null ? 'Non localisé' : '')}</span>
      </span>`;
    card.addEventListener('click', () => selectEntry(entry));
    frag.appendChild(card);
  }
  els.results.appendChild(frag);

  els.stats.textContent = entries.length === 0
    ? 'Aucun résultat'
    : `${entries.length} résultat${entries.length > 1 ? 's' : ''}` +
      (entries.length > MAX_RENDERED ? ` (liste limitée à ${MAX_RENDERED}, carte complète)` : '') + note;
}

function detailRow(label, valueHTML) {
  return `<div class="detail-row"><span class="detail-label">${label}</span><span class="detail-value">${valueHTML}</span></div>`;
}

function copyableRow(label, rawValue) {
  const id = `copy-${Math.random().toString(36).slice(2, 9)}`;
  return `<div class="detail-row">
    <span class="detail-label">${label}</span>
    <span class="detail-value detail-value--mono">
      ${escapeHTML(rawValue)}
      <button type="button" class="copy-btn" data-copy="${escapeHTML(rawValue)}" id="${id}">Copier</button>
    </span>
  </div>`;
}

function renderDetail(entry) {
  if (entry.source === 'station') return renderStationDetail(entry);
  if (entry.source === 'zencard') return renderZenCardDetail(entry);
  const parts = [];

  parts.push(`<span class="detail-badge detail-badge--${entry.source}">Membre Ğ1</span>`);
  if (entry.isMemberV2 === true) parts.push('<span class="detail-badge detail-badge--member">Membre Duniter v2 actuel</span>');
  else if (entry.isMemberV2 === false) parts.push('<span class="detail-badge detail-badge--former">Non membre actuellement</span>');
  parts.push(`<h2 class="detail-title">${escapeHTML(entry.title)}</h2>`);

  if (entry.category || entry.adType || entry.price != null) {
    const bits = [];
    if (entry.category) bits.push(escapeHTML(entry.category));
    if (entry.adType) bits.push(entry.adType === 'offer' ? 'Offre' : entry.adType === 'request' ? 'Demande' : escapeHTML(entry.adType));
    if (entry.price != null) bits.push(`${entry.price} ${escapeHTML(entry.currency || '')}`.trim());
    parts.push(`<p class="detail-tagline">${bits.join(' · ')}</p>`);
  }

  const locationRows = [];
  if (entry.address) locationRows.push(detailRow('Adresse', escapeHTML(entry.address)));
  if (entry.city && entry.city !== entry.address) locationRows.push(detailRow('Ville', escapeHTML(entry.city)));
  if (locationRows.length) parts.push(`<div class="detail-section">${locationRows.join('')}</div>`);

  const channels = (entry.socials || []).map(describeChannel).filter(Boolean);

  // Contacter : canaux de messagerie déclarés par le membre, puis carte postale.
  const reach = channels.filter((c) => c.messaging && c.href);
  const buttons = [];
  for (const c of reach) {
    buttons.push(`<a class="msg-btn" href="${escapeHTML(c.href)}" target="_blank" rel="noopener noreferrer">${escapeHTML(c.label)}</a>`);
  }
  buttons.push('<button type="button" class="msg-btn" id="write-card">📮 Carte postale</button>');
  parts.push(`<div class="detail-section"><div class="channel-list">${buttons.join('')}</div></div>`);

  const contactRows = channels
    .filter((c) => !(c.messaging && c.href))
    .map((c) => detailRow(
      c.label,
      c.href
        ? `<a href="${escapeHTML(c.href)}" target="_blank" rel="noopener noreferrer">${escapeHTML(c.value)}</a>`
        : escapeHTML(c.value),
    ));
  if (contactRows.length) parts.push(`<div class="detail-section">${contactRows.join('')}</div>`);

  if (entry.description) {
    parts.push(`<p class="detail-desc">${escapeHTML(entry.description)}</p>`);
  }

  if (entry.tags && entry.tags.length) {
    parts.push(`<div class="detail-tags">${entry.tags.map((t) => `<span class="detail-tag">${escapeHTML(t)}</span>`).join('')}</div>`);
  }

  const techRows = [];
  if (entry.uid) techRows.push(detailRow('Identifiant', escapeHTML(entry.uid)));
  if (entry.pubkey) techRows.push(copyableRow('Clé publique', entry.pubkey));
  if (entry.lat != null && entry.lon != null) {
    techRows.push(copyableRow('Coordonnées', `${entry.lat}, ${entry.lon}`));
  }
  const dateText = formatDate(entry.dateMs);
  if (dateText) techRows.push(detailRow(entry.dateLabel || 'Mis à jour le', dateText));
  if (techRows.length) parts.push(`<div class="detail-section detail-section--tech">${techRows.join('')}</div>`);

  els.detailContent.innerHTML = parts.join('');
  wireCopyButtons();

  els.detailContent.querySelector('#write-card')?.addEventListener('click', () => openCard(entry));

  setDetailOpen(true);
}

const fmtInt = (n) => Number(n).toLocaleString('fr-FR');
const $ = (id) => document.getElementById(id);

const SHARE = {
  title: 'UPlanet ẐEN démarre',
  text: 'UPlanet ẐEN démarre : possédons et utilisons en commun. La carte des membres de la monnaie libre Ğ1 et des CoeurBox Astroport.ONE. Embarquez !',
  url: 'https://map.astroport.one/',
};
const OC_UTM = '?utm_source=map.astroport.one&utm_medium=cta&utm_campaign=uplanet-zen';

let toastTimer = null;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/** Partage natif sur mobile (Web Share), sinon copie du texte et du lien. Toujours l'adresse officielle, jamais une passerelle IPFS. */
async function shareSite() {
  if (navigator.share) {
    try { await navigator.share(SHARE); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(`${SHARE.text} ${SHARE.url}`);
    toast('Lien copié : collez-le où vous voulez');
  } catch {
    window.prompt('Copiez ce lien pour le partager', SHARE.url); // copie refusée : on laisse l'utilisateur la faire
  }
}

let resetFilters = () => {};
let closeSidebar = () => {};

/** « il y a 3 h » depuis une date UNIX (secondes) ; '' si inconnue. */
function ago(at) {
  if (!at) return '';
  const s = Math.max(0, Date.now() / 1000 - at);
  if (s < 3600) return `il y a ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400);
  return `il y a ${d} jour${d > 1 ? 's' : ''}`;
}

const HEALTH = { healthy: 'saine', warning: 'à surveiller', critical: 'en difficulté' };

/** Fiche d'une station Astroport.ONE : capacités et adresses publiques, sans donnée personnelle. */
function renderStationDetail(entry) {
  const parts = [];
  const status = entry.p2pOnly ? ['mesh', 'Maillage P2P'] : entry.online === false ? ['offline', 'Injoignable'] : entry.online ? ['online', 'En ligne'] : ['offline', 'État inconnu'];
  parts.push('<span class="detail-badge detail-badge--station">CoeurBox Astroport.ONE</span>');
  parts.push(`<span class="detail-badge detail-badge--${status[0]}">${status[1]}</span>`);
  parts.push(`<h2 class="detail-title">${escapeHTML(entry.title)}</h2>`);

  const rows = [];
  if (entry.uplanet) rows.push(detailRow('UPlanet', escapeHTML(entry.uplanet)));
  if (entry.present === false) rows.push(detailRow('Hébergement', 'Inscrite ici, hébergée ailleurs : la machine n\'est pas dans cette case'));
  if (entry.seenAt) rows.push(detailRow('Dernière annonce', ago(entry.seenAt)));
  if (entry.health) rows.push(detailRow('Santé économique', escapeHTML(HEALTH[entry.health] || entry.health)));
  if (entry.software) rows.push(detailRow('Logiciel', escapeHTML(entry.software)));
  if (entry.city) rows.push(detailRow('Ville (d\'après l\'IP)', escapeHTML(entry.city)));
  rows.push(detailRow('Puissance', `${escapeHTML(entry.tierLabel)} · score ${entry.powerScore}`));
  if (entry.gpuName) rows.push(detailRow('GPU', `${escapeHTML(entry.gpuName)}${entry.gpuVram ? ` · ${entry.gpuVram} Go` : ''}`));
  if (entry.cpuCores) rows.push(detailRow('Processeur', `${entry.cpuCores} cœurs`));
  if (entry.ramGb) rows.push(detailRow('Mémoire', `${fmtInt(Math.round(entry.ramGb))} Go`));
  if (entry.diskGb) rows.push(detailRow('Disque libre', `${fmtInt(Math.round(entry.diskGb))} Go`));
  if (entry.astroportd) {
    rows.push(detailRow('Places MULTIPASS', entry.nostrSlots ? `${fmtInt(entry.used)} prises sur ${fmtInt(entry.nostrSlots)}` : `${fmtInt(entry.used)} prises, sans limite annoncée`));
    rows.push(detailRow('Inscriptions', entry.open ? 'ouvertes' : 'complètes pour le moment'));
    if (entry.price != null) rows.push(detailRow('Loyer MULTIPASS', entry.price > 0 ? `${String(entry.price).replace('.', ',')} Ẑen par semaine` : 'gratuit'));
  } else {
    rows.push(detailRow('Places MULTIPASS', fmtInt(entry.nostrSlots)));
    rows.push(detailRow('Places ZenCard', fmtInt(entry.zcSlots)));
  }
  if (entry.paf) rows.push(detailRow('PAF', `${fmtInt(entry.paf)} Ẑen par semaine`));
  const mpOnRelay = entry.multipassNpubs?.length || 0;
  if (mpOnRelay || entry.multipass) {
    const shown = mpOnRelay || entry.multipass;
    const note = mpOnRelay && entry.multipass && mpOnRelay !== entry.multipass ? ` (la station en annonce ${fmtInt(entry.multipass)})` : '';
    rows.push(detailRow('MULTIPASS hébergés', `${fmtInt(shown)}${note}`));
  }
  if (entry.zencards) rows.push(detailRow('ZenCards hébergées', fmtInt(entry.zencards)));
  if (entry.uptime) rows.push(detailRow('Disponibilité', escapeHTML(entry.uptime)));
  parts.push(`<div class="detail-section">${rows.join('')}</div>`);
  if (entry.multipassNpubs?.length) {
    const chips = entry.multipassNpubs.slice(0, 12).map((n) => `<li>${escapeHTML(n.slice(0, 9))}…${escapeHTML(n.slice(-4))}</li>`).join('');
    const more = entry.multipassNpubs.length > 12 ? `<li>+${entry.multipassNpubs.length - 12}</li>` : '';
    parts.push(`<ul class="station-multipass" aria-label="MULTIPASS hébergés">${chips}${more}</ul>`);
    parts.push('<p class="detail-note">Les MULTIPASS sont rattachés à leur station, pas à un lieu : leur ville publiée est celle de l\'adresse IP de la station.</p>');
  }

  // Un seul appel à l'action : créer son MULTIPASS sur cette station (/register pour astroportd, /g1 pour un UPassport historique)
  const safeUrl = (u) => (/^https:\/\//.test(u) ? u.replace(/\/$/, '') : null);
  const base = safeUrl(entry.uspot);
  const joinUrl = entry.astroportd ? safeUrl(entry.join) : base && `${base}/g1`;
  if (joinUrl && !(entry.astroportd && !entry.open)) {
    parts.push(`<div class="detail-section detail-cta">
      <a class="msg-btn msg-btn--primary msg-btn--wide" href="${escapeHTML(joinUrl)}" target="_blank" rel="noopener noreferrer">MULTIPASS</a>
      <p class="detail-note">Créez votre identité sur cette CoeurBox. Votre courriel n'est que le marqueur de votre clé publique.</p>
    </div>`);
  } else if (entry.p2pOnly) {
    parts.push('<div class="detail-section detail-cta"><p class="detail-note">Cette station n\'a pas d\'adresse web : les autres stations de son UPlanet la joignent par leur maillage P2P. On ne peut pas s\'y inscrire depuis la carte ; choisissez une station qui a une adresse.</p></div>');
  } else if (entry.astroportd && !entry.open) {
    parts.push('<div class="detail-section detail-cta"><p class="detail-note">Cette station n\'a plus de place pour le moment. Choisissez-en une autre sur la carte, ou revenez plus tard.</p></div>');
  }

  // Charte de l'UPlanet : lue à la demande dans la configuration publiée par sa coopérative.
  if (entry.coop || entry.charterVersion) {
    parts.push(`<details class="detail-section charter" id="charter"><summary>Charte de l'UPlanet${entry.charterVersion ? ` (version ${escapeHTML(entry.charterVersion)})` : ''}</summary><div class="charter-text" id="charter-text">Ouvrez pour la lire.</div></details>`);
  }

  const tech = [];
  if (entry.relay) tech.push(copyableRow('Relais Nostr', entry.relay));
  if (entry.ipfsnodeid && !entry.ipfsnodeid.startsWith('http')) tech.push(copyableRow(entry.astroportd ? 'Identifiant de la station' : 'Nœud IPFS', entry.ipfsnodeid));
  if (entry.lat != null && entry.lon != null) tech.push(copyableRow(entry.astroportd ? 'Coordonnées (à ≈ 1 km)' : 'Coordonnées', `${entry.lat}, ${entry.lon}`));
  if (tech.length) parts.push(`<div class="detail-section detail-section--tech">${tech.join('')}</div>`);
  openDetail(parts);
  const charter = document.getElementById('charter');
  charter?.addEventListener('toggle', async () => {
    const box = document.getElementById('charter-text');
    if (!charter.open || charter.dataset.loaded) return;
    charter.dataset.loaded = '1';
    box.textContent = 'Lecture de la charte…';
    const c = await loadCharter(entry.coop, stationRelays(entry)).catch(() => null);
    if (c?.text) { box.textContent = c.text; return; }
    box.textContent = c ? 'Cette UPlanet suit la charte type : ' : 'Charte introuvable pour le moment. Charte type : ';
    const a = document.createElement('a'); a.href = DEFAULT_CHARTER_URL; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'lire la charte UPlanet';
    box.append(a);
  });
}

/** Fiche d'une ZEN Card (ẐEN CAPEX) : identifiant Nostr, station d'accueil, position approximative. Rien de personnel. */
function renderZenCardDetail(entry) {
  const parts = [];
  parts.push('<span class="detail-badge detail-badge--zencard">ZEN Card · ẐEN CAPEX</span>');
  parts.push(`<h2 class="detail-title">${escapeHTML(entry.title)}</h2>`);
  const rows = [];
  if (entry.stationName) rows.push(detailRow('Station d\'accueil', escapeHTML(entry.stationName)));
  if (entry.lat != null) rows.push(detailRow('Position', 'approximative, à 0,01° près (≈ 1 km)'));
  parts.push(`<div class="detail-section">${rows.join('')}</div>`);
  parts.push(`<div class="detail-section"><div class="channel-list"><a class="msg-btn msg-btn--primary" href="https://njump.me/${escapeHTML(entry.npub)}" target="_blank" rel="noopener noreferrer">Profil Nostr</a></div></div>`);
  const tech = [copyableRow('Identifiant Nostr', entry.npub)];
  if (entry.lat != null) tech.push(copyableRow('Coordonnées', `${entry.lat}, ${entry.lon}`));
  parts.push(`<div class="detail-section detail-section--tech">${tech.join('')}</div>`);
  openDetail(parts);
}

function openDetail(parts) {
  els.detailContent.innerHTML = parts.join('');
  wireCopyButtons();
  setDetailOpen(true);
}

function wireCopyButtons() {
  els.detailContent.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        const original = btn.textContent;
        btn.textContent = 'Copié !';
        setTimeout(() => { btn.textContent = original; }, 1400);
      } catch {
        // Presse-papiers indisponible (contexte non sécurisé) : on ignore silencieusement.
      }
    });
  });
}

/** Un panneau fermé reste hors de portée du clavier et des lecteurs d'écran (inert), pas seulement invisible. */
function setDetailOpen(open) {
  els.detailPanel.classList.toggle('is-open', open);
  els.detailPanel.setAttribute('aria-hidden', String(!open));
  els.detailPanel.inert = !open;
}

function closeDetail() {
  setDetailOpen(false);
  state.selectedId = null;
  els.results.querySelectorAll('.result-card.is-selected').forEach((c) => c.classList.remove('is-selected'));
}

function selectEntry(entry) {
  state.selectedId = entry.id;
  document.querySelectorAll('#results .result-card, #stations-list .result-card').forEach((c) => c.classList.remove('is-selected'));
  // Le panneau de détails (≈ 380 px) couvre la droite de la carte sur grand écran : on décale la vue
  mapView.focus(entry, { rightInset: window.innerWidth > 900 ? 380 : 0 });
  if (window.innerWidth <= 760) closeSidebar(); // sur mobile, la fiche s'ouvre sur la carte, pas sous le tiroir
  renderDetail(entry);
}

async function main() {
  // Premier écran : le message de lancement s'affiche avant les données (voir la pastille de chargement)
  const WELCOME_KEY = 'g1map.welcome';
  const WELCOME_VERSION = '2026-10-uplanet-zen';
  const welcome = $('welcome');
  const closeWelcome = () => {
    welcome.hidden = true;
    try { localStorage.setItem(WELCOME_KEY, WELCOME_VERSION); } catch { /* stockage indisponible */ }
  };
  let seen = null;
  try { seen = localStorage.getItem(WELCOME_KEY); } catch { /* stockage indisponible */ }
  welcome.hidden = seen === WELCOME_VERSION;
  $('welcome-close').addEventListener('click', closeWelcome);
  $('welcome-explore').addEventListener('click', closeWelcome);
  $('welcome-open').addEventListener('click', () => { welcome.hidden = !welcome.hidden; if (welcome.hidden) closeWelcome(); });
  $('welcome-share').addEventListener('click', shareSite);
  $('share-site').addEventListener('click', shareSite);
  loadCollective().then((c) => renderCounter(c)).catch(() => {});

  // La carte et l'interface existent avant les données : le visiteur voit tout de suite le message, le fond de
  // carte et une progression, au lieu d'un écran d'attente. 
  mapView = new MapView('map', { onSelect: selectEntry });
  const entries = await loadSource('g1', ({ label, fraction }) => {
    els.loadingLabel.textContent = `Chargement — ${label}… ${Math.round(fraction * 100)} %`;
    els.loadingBar.style.width = `${Math.round(fraction * 100)}%`;
  });

  let index = new SearchIndex(entries);

  const currentFilters = () => ({
    sources: state.sources,
    geoOnly: state.geoOnly,
    memberOnly: state.memberOnly,
    contactTypes: state.contactTypes,
  });

  // Frise : quand elle est ouverte, la carte n'affiche que les comptes membres à la date courante.
  const tl = { on: false, t: 0 };
  let mode = 'people'; // 'people' (membres Ğ1) ou 'stations' (stations Astroport.ONE)
  let lastResults = [];
  const mapList = (results) => {
    const list = state.geoOnly ? results : results.filter((e) => e.lat != null);
    return tl.on ? list.filter((e) => isActive(e, tl.t)) : list;
  };

  function showResults(results, note = '') {
    renderResults(results, note);
    lastResults = results;
    if (mode === 'stations') return; // la carte montre les stations : on ne la touche pas
    if (tl.on) mapView.syncEntries(mapList(results), { kind: 'member' });
    else mapView.setEntries(mapList(results));
  }

  // Recherche par le sens : classe les entrées filtrées par proximité avec la requête.
  // Le jeton écarte les réponses périmées si l'utilisateur continue à taper.
  let semanticToken = 0;
  async function semanticRefresh() {
    const token = ++semanticToken;
    const filters = currentFilters();
    const pool = index.search('', filters);
    const bonus = new Set(index.search(state.query, filters));
    try {
      if (!isModelReady()) els.stats.textContent = 'Chargement de l\'IA locale (une seule fois)…';
      await Promise.all([
        loadVectorIndex(),
        ensureModel((f) => { if (token === semanticToken) els.stats.textContent = `Chargement de l'IA locale… ${Math.round(f * 100)} %`; }),
      ]);
      const qvec = await embedQuery(state.query);
      if (token !== semanticToken) return;
      const ranked = rankEntries(qvec, pool, bonus).slice(0, 300).map((r) => r.entry);
      showResults(ranked, ' — classés par proximité de sens');
    } catch (err) {
      if (token !== semanticToken) return;
      console.warn('Recherche sémantique indisponible :', err.message);
      els.semanticLabel.textContent = 'Recherche par le sens indisponible';
      els.semanticOn.checked = false;
      state.semantic = false;
      showResults(index.search(state.query, filters));
    }
  }

  const updateFiltersBadge = () => {
    const n = state.contactTypes.size + (state.geoOnly ? 0 : 1);
    $('filters-badge').textContent = n ? `(${n} actif${n > 1 ? 's' : ''})` : '';
  };

  resetFilters = () => {
    state.query = ''; els.searchInput.value = '';
    state.contactTypes.clear(); state.memberOnly = false; els.memberOnly.checked = false;
    state.geoOnly = true; els.geoOnly.checked = true;
    buildContactFilters();
    refresh();
  };

  function refresh() {
    updateFiltersBadge();
    if (state.semantic && state.query.trim().length >= 2) { semanticRefresh(); return; }
    semanticToken++;
    showResults(index.search(state.query, currentFilters()));
  }

  els.searchInput.addEventListener('input', debounce((e) => {
    state.query = e.target.value;
    refresh();
  }, 120));

  els.semanticOn.addEventListener('change', (e) => {
    state.semantic = e.target.checked;
    refresh();
  });

  els.memberOnly.addEventListener('change', (e) => {
    state.memberOnly = e.target.checked;
    refresh();
  });

  els.geoOnly.addEventListener('change', (e) => {
    state.geoOnly = e.target.checked;
    refresh();
  });

  // Filtre « Joignable par » : une case par type de contact réellement présent, avec son effectif.
  // Les types cochés se cumulent (au moins l'un d'eux). Reconstruit après la synchro en direct.
  function buildContactFilters() {
    const counts = new Map();
    for (const e of entries) {
      for (const t of new Set((e.socials || []).map(canonicalType).filter(Boolean))) counts.set(t, (counts.get(t) || 0) + 1);
    }
    const groupHTML = (group) => {
      const items = group.types.filter((t) => counts.has(t)).map((t) => `
        <label class="contact-toggle">
          <input type="checkbox" data-contact-type="${t}"${state.contactTypes.has(t) ? ' checked' : ''} />
          ${escapeHTML(channelLabel(t))} <span class="contact-count">${counts.get(t)}</span>
        </label>`);
      return items.length ? { title: group.title, html: items.join('') } : null;
    };
    const known = new Set(CHANNEL_GROUPS.flatMap((g) => g.types));
    const extra = [...counts.keys()].filter((t) => !known.has(t)).sort();
    const groups = [...CHANNEL_GROUPS, { title: 'Autres', types: extra }].map(groupHTML).filter(Boolean);
    els.contactFilters.innerHTML = groups.map((g, i) => (i === 0
      ? `<div class="contact-group">${g.html}</div>`
      : `<details class="contact-group"><summary>${escapeHTML(g.title)}</summary>${g.html}</details>`)).join('');
  }

  els.contactFilters.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-contact-type]');
    if (!cb) return;
    if (cb.checked) state.contactTypes.add(cb.dataset.contactType);
    else state.contactTypes.delete(cb.dataset.contactType);
    refresh();
  });
  buildContactFilters();

  // Mobile : la barre latérale se déplie en tiroir ; « Chercher » l'ouvre, la croix ou le choix d'une fiche la referment
  const setSidebar = (open) => {
    els.sidebar.classList.toggle('is-open', open);
    document.getElementById('app').classList.toggle('sidebar-open', open);
    els.sidebarToggle.setAttribute('aria-expanded', String(open));
  };
  els.sidebarToggle.addEventListener('click', () => setSidebar(true));
  $('sidebar-close').addEventListener('click', () => setSidebar(false));
  closeSidebar = () => setSidebar(false);

  // Mode play : la frise rejoue l'histoire des comptes (apparition et sortie de la toile de confiance).
  const player = new TimelinePlayer({
    button: document.getElementById('play-toggle'),
    bar: document.getElementById('timeline-bar'),
    prepare: async () => {
      const data = await loadTimeline();
      if (data) attachTimeline(entries, data);
      return data;
    },
    onEnter: () => { tl.on = true; tl.t = 0; mapView.setEntries([], { kind: 'member' }); },
    onFrame: (t, flash) => {
      tl.t = t;
      const list = mapList(lastResults);
      mapView.syncEntries(list, { kind: 'member', flash });
      return list.length;
    },
    onExit: () => { tl.on = false; mapView.setEntries(mapList(lastResults)); },
  });

  // ---- Mode « stations » : stations Astroport.ONE, ZEN Cards, et MULTIPASS rattachés aux stations ----
  const byId = (id) => document.getElementById(id);
  const serverState = new Map(); // id -> { status: 'checking' | 'ok' | 'ko', data, error, at }
  let serverId = 'origin';
  try { serverId = localStorage.getItem('g1map.server') || 'origin'; } catch { /* stockage indisponible */ }
  let viewToken = 0;

  function renderCounter(c) {
    if (!c) return;
    const cta = `${c.url}/contribute${OC_UTM}`;
    // Panneau du serveur Ẑen (mode CoeurBox)
    $('oc-remaining').textContent = fmtInt(c.remaining);
    $('oc-label').textContent = `membres à embarquer pour ouvrir le serveur Ẑen (tous les dons comptent)`;
    $('oc-fill').style.width = `${c.percent}%`;
    $('oc-bar').setAttribute('aria-valuenow', String(Math.round(c.percent)));
    $('oc-detail').textContent = `${fmtInt(c.contributors)} membres sur ${fmtInt(c.goal)} · ${fmtInt(Math.round(c.recurringMonthEur))} € par mois engagés`;
    $('oc-cta').href = cta;
    // Carte de lancement : le compteur est la preuve sociale et l'urgence honnête
    $('welcome-remaining').textContent = fmtInt(c.remaining);
    $('welcome-goal-label').textContent = `places avant l'ouverture de ẐEN, quel que soit votre don`;
    $('welcome-fill').style.width = `${c.percent}%`;
    $('welcome-bar').setAttribute('aria-valuenow', String(Math.round(c.percent)));
    $('welcome-goal').hidden = false;
    $('welcome-cta').href = cta;
    $('welcome-cta').textContent = 'Embarquer · tous les dons comptent';
    // Le signet affiche les places restantes
    const sig = $('signet-count');
    if (sig && c.remaining > 0) {
      sig.textContent = `${fmtInt(c.remaining)} places`;
      $('signet').setAttribute('aria-label', `Rejoindre le collectif Ğ1FabLab sur Open Collective : ${fmtInt(c.remaining)} places restantes`);
    }
  }

  // UPlanet découvertes sur le relai ORIGIN (stations ouvertes seulement), en plus des serveurs historiques.
  const discovered = [];
  const allServers = () => [...SERVERS, ...discovered];
  function serverLabel(srv) {
    let label = byId(`server-${srv.id}`);
    if (label) return label;
    label = document.createElement('label'); label.className = 'server'; label.id = `server-${srv.id}`;
    const input = document.createElement('input'); input.type = 'radio'; input.name = 'server'; input.value = srv.id;
    const main = document.createElement('span'); main.className = 'server-main';
    const b = document.createElement('b'); b.textContent = srv.label; const em = document.createElement('em'); em.textContent = srv.role;
    const state = document.createElement('span'); state.className = 'server-state'; state.id = `server-state-${srv.id}`;
    main.append(b, em); label.append(input, main, state);
    document.querySelector('.server-list').append(label);
    return label;
  }
  async function discoverConstellations() {
    let groups = [];
    try { groups = await loadConstellations(); } catch { return; }
    for (const g of groups) {
      // Une UPlanet déjà servie par un serveur historique (même swarm_id) y ajoute ses stations ouvertes.
      const host = SERVERS.find((srv) => serverState.get(srv.id)?.data?.swarms?.includes(g.swarm));
      // ORIGIN dont le serveur historique (`u.copylaradio.com`) ne répond pas : ses balises remplissent l'entrée ORIGIN.
      if (!host && g.swarm === ORIGIN_SWARM && serverState.get('origin')?.status !== 'ok') {
        serverState.set('origin', { status: 'ok', data: constellationData(g), at: Date.now() });
        continue;
      }
      if (host) {
        const data = serverState.get(host.id).data;
        for (const st of constellationData(g).stations) if (!data.stations.some((x) => x.id === st.id)) data.stations.push(st);
        continue;
      }
      const id = `up-${g.swarm.slice(-10)}`;
      const n = g.rows.length;
      const srv = discovered.find((d) => d.id === id) || { id, base: '' };
      Object.assign(srv, { label: g.name || `UPlanet …${g.swarm.slice(-6)}`, role: `${n} station${n > 1 ? 's' : ''} ouverte${n > 1 ? 's' : ''}` });
      if (!discovered.includes(srv)) discovered.push(srv);
      serverState.set(id, { status: 'ok', data: constellationData(g), at: Date.now() });
    }
  }

  function renderServerStates() {
    for (const srv of allServers()) {
      const st = serverState.get(srv.id);
      const label = serverLabel(srv);
      const state = byId(`server-state-${srv.id}`);
      const radio = label.querySelector('input');
      const ok = st?.status === 'ok';
      radio.disabled = !ok;
      radio.checked = srv.id === serverId && ok;
      label.classList.toggle('is-disabled', !ok);
      label.classList.toggle('is-selected', srv.id === serverId && ok);
      if (!st || st.status === 'checking') { state.textContent = 'vérification…'; state.className = 'server-state'; }
      else if (ok) { state.textContent = `${st.data.stations.length} station${st.data.stations.length > 1 ? 's' : ''}`; state.className = 'server-state ok'; }
      else { state.textContent = srv.id === 'zen' ? 'pas encore actif' : 'indisponible'; state.className = 'server-state ko'; }
    }
    byId('zen-lock').hidden = serverState.get('zen')?.status !== 'ko';
  }

  async function probeServers(force = false) {
    await Promise.all(SERVERS.map(async (srv) => {
      const prev = serverState.get(srv.id);
      if (!force && prev && Date.now() - prev.at < 120000) return;
      serverState.set(srv.id, { status: 'checking', at: Date.now() });
      renderServerStates();
      try {
        serverState.set(srv.id, { status: 'ok', data: await loadStations(srv, { timeoutMs: 8000 }), at: Date.now() });
      } catch (err) {
        serverState.set(srv.id, { status: 'ko', error: err.message, at: Date.now() });
      }
      renderServerStates();
    }));
    if (force || !discovered.length) { await discoverConstellations(); renderServerStates(); }
  }

  const stationEntries = (data) => [
    ...data.stations.filter((st) => st.lat != null),
    ...(byId('layer-zencard').checked ? (data.zencards || []).filter((z) => z.lat != null) : []),
  ];

  // Position du visiteur (gardée dans le navigateur, jamais envoyée) : sert seulement à classer les stations par distance.
  let userPos = null;
  const km = (a, b) => {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  };
  const distOf = (st) => (userPos && st.lat != null ? km(userPos, st) : null);

  function renderStationList(data) {
    els.stationsList.innerHTML = '';
    const sorted = [...data.stations].sort((a, b) => {
      const da = distOf(a); const db = distOf(b);
      if (da !== null || db !== null) return (da ?? Infinity) - (db ?? Infinity);
      return (b.online === true) - (a.online === true) || (a.p2pOnly === true) - (b.p2pOnly === true) || b.powerScore - a.powerScore;
    });
    for (const st of sorted) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `result-card result-card--${kindOf(st)}`;
      const mp = st.multipassNpubs?.length || st.multipass || 0;
      const d = distOf(st);
      const meta = [d !== null ? `à ${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} km` : '', st.city, st.tierLabel, st.astroportd && st.open === false ? 'complète' : '', st.p2pOnly ? `maillage P2P seulement${st.seenAt ? `, vue ${ago(st.seenAt)}` : ''}` : st.online === false ? 'injoignable' : st.online ? 'en ligne' : 'vérification…', mp ? `${mp} MULTIPASS` : '', st.lat == null ? 'position inconnue' : '']
        .filter(Boolean).join(' · ');
      card.innerHTML = `<span class="result-badge">♥</span><span class="result-body"><span class="result-title">${escapeHTML(st.title)}</span><span class="result-meta">${escapeHTML(meta)}</span></span>`;
      card.addEventListener('click', () => selectEntry(st));
      els.stationsList.appendChild(card);
    }
  }

  function renderStationsView(data, { fit = false } = {}) {
    const entries = stationEntries(data);
    mapView.setEntries(entries);
    if (fit) mapView.fitEntries(data.stations.filter((st) => st.lat != null));
    renderStationList(data);
    const online = data.stations.filter((st) => st.online === true).length;
    const zc = data.zencards || [];
    const notes = [];
    if (data.hidden.local) notes.push(`${data.hidden.local} locale${data.hidden.local > 1 ? 's' : ''} non affichée${data.hidden.local > 1 ? 's' : ''}`);
    const mesh = data.stations.filter((st) => st.p2pOnly).length;
    if (mesh) notes.push(`${mesh} par le maillage seulement`);
    if (data.hidden.noPosition) notes.push(`${data.hidden.noPosition} sans position`);
    els.stationsStatus.textContent = `${data.stations.length} stations · ${online} en ligne${notes.length ? ` · ${notes.join(' · ')}` : ''}`;
    byId('layer-zencard-count').textContent = data.zencards ? `(${zc.filter((z) => z.lat != null).length} sur la carte${zc.length > zc.filter((z) => z.lat != null).length ? `, ${zc.length - zc.filter((z) => z.lat != null).length} sans position` : ''})` : '(chargement…)';
  }

  byId('stations-near').addEventListener('click', () => {
    const data = serverState.get(serverId)?.data;
    if (!data) return;
    if (!navigator.geolocation) { els.stationsStatus.textContent = 'Votre navigateur ne sait pas donner votre position.'; return; }
    els.stationsStatus.textContent = 'Recherche de votre position…';
    navigator.geolocation.getCurrentPosition((p) => {
      userPos = { lat: p.coords.latitude, lon: p.coords.longitude };
      renderStationsView(data);
      const nearest = data.stations.filter((st) => st.lat != null).sort((a, b) => distOf(a) - distOf(b)).slice(0, 3);
      if (nearest.length) mapView.fitEntries(nearest);
    }, () => { els.stationsStatus.textContent = 'Position refusée : la liste reste classée par puissance. Vous pouvez aussi zoomer sur la carte.'; }, { timeout: 10000, maximumAge: 600000 });
  });

  async function showServer(id) {
    const token = ++viewToken;
    const st = serverState.get(id);
    if (!st || st.status !== 'ok') { mapView.setEntries([]); els.stationsList.innerHTML = ''; els.stationsStatus.textContent = 'Ce serveur n\'est pas joignable pour le moment.'; return; }
    serverId = id;
    try { localStorage.setItem('g1map.server', id); } catch { /* ignoré */ }
    renderServerStates();
    const data = st.data;
    renderStationsView(data, { fit: true });
    closeDetail();

    // En arrière-plan : joignabilité et capacités des stations, ZEN Cards, MULTIPASS. Chaque étape rafraîchit la vue.
    const refreshView = () => { if (token === viewToken && mode === 'stations') renderStationsView(data); };
    await Promise.all(data.stations.map(async (s) => { if (s.online === null) s.online = await isReachable(s); }));
    refreshView();
    await Promise.all(data.stations.map((s) => enrichStation(s)));
    refreshView();
    if (!data.zencards) { data.zencards = await loadZenCards(data.stations, { rootPlayers: data.rootPlayers }); refreshView(); }
    if (!data.multipassDone) {
      const relay = data.stations[0]?.relay;
      if (relay) { data.orphans = attachMultipass(data.stations, await loadMultipass(relay)); }
      data.multipassDone = true;
      refreshView();
    }
  }

  async function setMode(next) {
    if (next === mode) return;
    mode = next;
    const stations = next === 'stations';
    byId('mode-people').parentElement.dataset.mode = next;
    byId('mode-people').classList.toggle('is-active', !stations);
    byId('mode-people').setAttribute('aria-selected', String(!stations));
    byId('mode-stations').classList.toggle('is-active', stations);
    byId('mode-stations').setAttribute('aria-selected', String(stations));
    els.peopleControls.hidden = stations;
    els.results.hidden = stations;
    els.stationsPanel.hidden = !stations;
    byId('play-toggle').hidden = stations;
    byId('legend-people').hidden = stations;
    byId('legend-stations').hidden = !stations;
    els.subtitle.textContent = stations ? 'CoeurBox Astroport.ONE et ZEN Cards' : 'Membres Ğ1, géolocalisés';
    closeDetail();
    if (stations) {
      player.exit();
      await probeServers();
      const ok = (id) => serverState.get(id)?.status === 'ok';
      const target = ok(serverId) ? serverId : allServers().find((s) => ok(s.id))?.id;
      if (mode !== 'stations') return; // l'utilisateur est déjà reparti
      if (target) await showServer(target); else { renderServerStates(); els.stationsStatus.textContent = 'Aucun serveur d\'exploration joignable.'; }
    } else {
      viewToken++;
      refresh();
    }
  }

  byId('mode-people').addEventListener('click', () => setMode('people'));
  // Clavier : flèches gauche et droite passent d'un côté à l'autre du commutateur
  byId('mode-people').parentElement.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = e.key === 'ArrowRight' ? 'stations' : 'people';
    byId(`mode-${next}`).focus();
    setMode(next);
  });
  byId('mode-stations').addEventListener('click', () => setMode('stations'));
  // Délégation : les UPlanet découvertes ajoutent leurs propres boutons au groupe.
  document.querySelector('.server-list').addEventListener('change', (e) => { if (e.target.name === 'server') showServer(e.target.value); });
  byId('stations-refresh').addEventListener('click', async () => {
    await probeServers(true);
    const data = serverState.get(serverId)?.data;
    if (data) { for (const k of ['zencards', 'multipassDone']) delete data[k]; }
    await showServer(serverId);
  });
  byId('layer-zencard').addEventListener('change', () => {
    const data = serverState.get(serverId)?.data;
    if (data && mode === 'stations') renderStationsView(data);
  });

  els.detailClose.addEventListener('click', closeDetail);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && els.detailPanel.classList.contains('is-open')) closeDetail();
    else if (e.key === 'Escape' && !$('welcome').hidden) closeWelcome();
  });

  els.loading.classList.add('is-hidden');
  refresh();

  // Statut de membre actuel : déjà dans g1.json (champ member_v2, calculé au déploiement).
  // Seul un ancien fichier sans ce champ déclenche la lecture de l'indexeur Squid par le navigateur.
  let currentMembers = null;
  const fileHasMembership = entries.some((e) => e.source === 'g1' && typeof e.isMemberV2 === 'boolean');
  function applyMembers() {
    if (!currentMembers) return;
    const n = applyMembership(entries, currentMembers);
    els.memberOnly.disabled = false;
    els.memberToggle.title = `${n} membres actuels trouvés sur la carte (${currentMembers.size} au total)`;
  }
  if (fileHasMembership) {
    els.memberOnly.disabled = false;
    const n = entries.filter((e) => e.isMemberV2 === true).length;
    els.memberToggle.title = `${n} membres actuels sur la carte, état du ${new Date(snapshotMeta.g1Epoch * 1000).toLocaleDateString('fr-FR')}`;
  } else {
    fetchCurrentMembers()
      .then((m) => { currentMembers = m; applyMembers(); refresh(); })
      .catch((err) => {
        els.memberLabel.textContent = 'Statut de membre indisponible';
        console.warn('Statut de membre indisponible :', err.message);
      });
  }

  // Lecture en direct de Cesium+ : d'abord le delta depuis g1.json, puis toutes les 5 min.
  let since = snapshotMeta.g1Epoch;
  async function syncLive() {
    try {
      const hits = await fetchUpdatedProfiles(since);
      if (!hits.length) return;
      const { updated, added, latest } = applyProfiles(entries, hits);
      if (latest > since) since = latest;
      index = new SearchIndex(entries);
      buildContactFilters();
      applyMembers();
      refresh();
      console.info(`Cesium+ en direct : ${updated} mis à jour, ${added} ajoutés`);
    } catch (err) {
      console.warn('Lecture Cesium+ indisponible, instantané conservé :', err.message);
    }
  }
  syncLive();
  setInterval(syncLive, 5 * 60 * 1000);
}

main().catch((err) => {
  console.error(err);
  els.loadingLabel.textContent = `Erreur de chargement : ${err.message}`;
});
