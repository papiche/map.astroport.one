// Fenêtre de messagerie Cesium+ : connexion, conversations, envoi.
import * as msg from './messaging.js';
import { pubkeyFromAddress } from './messaging.js';
import { seedFromMnemonic, publicKeyFromSeed, addressFromPublicKey } from './mnemonic.js';
import { ensureModel, embedQuery, embedPassages, cosine, isModelReady } from './semantic.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const short = (k) => `${k.slice(0, 6)}…${k.slice(-4)}`;
const fmtTime = (t) => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const dlg = document.getElementById('msg-dialog');
const body = document.getElementById('msg-body');
const titleEl = document.getElementById('msg-title');
let names = new Map(); // clé v1 -> nom affiché
let conversations = [];
const msgVectors = new Map(); // id de message -> vecteur (en mémoire seulement, vidé à la déconnexion)
let pending = null; // destinataire demandé avant connexion { pubkey, name }

document.getElementById('msg-close').addEventListener('click', () => dlg.close());

const nameOf = (k) => names.get(k) || short(k);

export function setDirectory(entries) {
  names = new Map();
  for (const e of entries) {
    // Un contact peut écrire depuis la clé de son adresse v2 (Ğecko) ou depuis sa clé v1 (Cesium)
    const v2 = pubkeyFromAddress(e.pubkey);
    if (v2) names.set(v2, e.title);
    if (e.pubkeyV1) names.set(e.pubkeyV1, e.title);
  }
}

/** Ouvre la messagerie ; avec `target` ({pubkey, name}) on arrive directement sur la conversation. */
export function openMessages(target = null) {
  pending = target;
  if (target) names.set(target.pubkey, target.name);
  if (!dlg.open) dlg.showModal();
  if (msg.isLoggedIn()) showConversations(target?.pubkey);
  else showLogin();
}

function showLogin(error = '', method = 'cesium') {
  titleEl.textContent = 'Messagerie Cesium+';
  const tab = (id, label) => `<button type="button" role="tab" class="msg-tab" data-method="${id}" aria-selected="${method === id}">${label}</button>`;
  const cesium = `
      <p class="msg-hint">Identifiants Cesium v1. La clé est calculée ici, dans votre navigateur : elle n'est ni stockée ni envoyée.</p>
      <input id="msg-id" type="password" placeholder="Identifiant secret" required autocomplete="off" />
      <input id="msg-pwd" type="password" placeholder="Mot de passe" required autocomplete="off" />`;
  const gecko = `
      <p class="msg-hint">Phrase secrète de 12 mots d'un compte Ğecko. Elle est transformée en clé ici, dans votre navigateur, puis effacée : elle n'est ni stockée ni envoyée.</p>
      <p class="msg-warn"><b>Prudence.</b> Cette phrase ouvre tout le coffre, fonds compris. Préférez un coffre Ğecko dédié à la messagerie, sans fonds, et jamais depuis un appareil qui n'est pas le vôtre.</p>
      <input id="msg-phrase" type="password" placeholder="Phrase secrète (12 mots)" required autocomplete="off" autocapitalize="off" spellcheck="false" />`;
  body.innerHTML = `
    <div class="msg-tabs" role="tablist" aria-label="Type de compte">${tab('cesium', 'Compte Cesium')}${tab('gecko', 'Compte Ğecko')}</div>
    <form id="msg-login" class="msg-form" autocomplete="off">
      ${method === 'gecko' ? gecko : cesium}
      ${error ? `<p class="msg-error" role="alert">${esc(error)}</p>` : ''}
      <button type="submit" class="msg-btn msg-btn--primary">${method === 'gecko' ? 'Voir mes portefeuilles' : 'Se connecter'}</button>
    </form>`;
  body.querySelectorAll('.msg-tab').forEach((b) => b.addEventListener('click', () => showLogin('', b.dataset.method)));
  body.querySelector('#msg-login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = body.querySelector('button[type=submit]');
    btn.disabled = true;
    if (method === 'gecko') {
      btn.textContent = 'Calcul des clés…';
      await new Promise((r) => setTimeout(r, 30)); // laisse le bouton se repeindre avant le calcul
      try {
        const input = body.querySelector('#msg-phrase');
        const wallets = deriveWallets(input.value);
        input.value = '';
        showWalletChoice(wallets);
      } catch (err) {
        showLogin(err.message, 'gecko');
      }
      return;
    }
    btn.textContent = 'Calcul de la clé…';
    const id = body.querySelector('#msg-id').value;
    const pwd = body.querySelector('#msg-pwd').value;
    try {
      await msg.login(id, pwd);
      await showConversations(pending?.pubkey);
    } catch (err) {
      showLogin(err.message);
    }
  });
}

/** Racine et portefeuilles //0 à //2 du coffre : les adresses se comparent à celles affichées par Ğecko. */
function deriveWallets(phrase) {
  return [['Racine du coffre', null], ['Portefeuille 0', 0], ['Portefeuille 1', 1], ['Portefeuille 2', 2]].map(([label, index]) => {
    const { seed } = seedFromMnemonic(phrase, index);
    return { label, seed, address: addressFromPublicKey(publicKeyFromSeed(seed)) };
  });
}

function showWalletChoice(wallets) {
  titleEl.textContent = 'Choisir le portefeuille';
  body.innerHTML = `
    <p class="msg-hint">Les messages sont attachés à une seule clé. Comparez l'adresse avec celle de votre portefeuille dans Ğecko, puis choisissez-la.</p>
    <div id="msg-wallets">${wallets.map((w, i) => `
      <button type="button" class="msg-conv" data-i="${i}">
        <span class="msg-conv-name">${esc(w.label)}</span>
        <span class="msg-conv-preview">${esc(w.address)}</span>
      </button>`).join('')}</div>
    <div class="msg-actions"><button type="button" class="msg-btn" id="msg-wallet-cancel">Annuler</button></div>`;
  body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', async () => {
    const w = wallets[Number(b.dataset.i)];
    try {
      msg.loginWithSeed(w.seed);
    } catch (err) {
      return showLogin(err.message, 'gecko');
    }
    wallets.length = 0; // les graines ne restent que dans la session de messagerie
    await showConversations(pending?.pubkey);
  }));
  body.querySelector('#msg-wallet-cancel').addEventListener('click', () => { wallets.length = 0; showLogin('', 'gecko'); });
}

async function showConversations(openKey = null) {
  titleEl.textContent = 'Messages';
  body.innerHTML = '<p class="msg-hint">Chargement des messages…</p>';
  try {
    conversations = await msg.fetchConversations();
  } catch (err) {
    body.innerHTML = `<p class="msg-error">${esc(err.message)}</p><button class="msg-btn" id="msg-retry">Réessayer</button>`;
    body.querySelector('#msg-retry').addEventListener('click', () => showConversations(openKey));
    return;
  }
  if (openKey) return showThread(openKey);
  renderList();
}

function renderList() {
  titleEl.textContent = `Messages · ${short(msg.myPubkey())}`;
  const rows = conversations.map((c) => {
    const last = c.messages[c.messages.length - 1];
    const preview = last.failed ? '(illisible)' : last.text.replace(/\s+/g, ' ').slice(0, 70);
    return `<button type="button" class="msg-conv" data-key="${esc(c.other)}">
      <span class="msg-conv-name">${esc(nameOf(c.other))}</span>
      <span class="msg-conv-time">${fmtTime(c.last)}</span>
      <span class="msg-conv-preview">${last.outgoing ? 'Vous : ' : ''}${esc(preview)}</span>
    </button>`;
  });
  body.innerHTML = `
    <input id="msg-search" type="search" class="msg-search" placeholder="Rechercher dans mes messages (par le sens)…" autocomplete="off" />
    <p id="msg-search-status" class="msg-hint" hidden></p>
    <div id="msg-hits"></div>
    <div id="msg-list">${rows.join('') || '<p class="msg-hint">Aucun message pour le moment.</p>'}</div>
    <div class="msg-actions"><button type="button" class="msg-btn" id="msg-refresh">Actualiser</button>
    <button type="button" class="msg-btn" id="msg-logout">Se déconnecter</button></div>`;
  wireMessageSearch();
  body.querySelectorAll('.msg-conv').forEach((b) => b.addEventListener('click', () => showThread(b.dataset.key)));
  body.querySelector('#msg-refresh').addEventListener('click', () => showConversations());
  body.querySelector('#msg-logout').addEventListener('click', () => { msg.logout(); conversations = []; msgVectors.clear(); showLogin(); });
}

let searchToken = 0;

/** Recherche par le sens dans les messages déjà déchiffrés : tout se calcule dans cette page. */
function wireMessageSearch() {
  const input = body.querySelector('#msg-search');
  const status = body.querySelector('#msg-search-status');
  const hits = body.querySelector('#msg-hits');
  const list = body.querySelector('#msg-list');

  async function run() {
    const q = input.value.trim();
    const token = ++searchToken;
    if (q.length < 2) { hits.innerHTML = ''; list.hidden = false; status.hidden = true; return; }
    list.hidden = true;
    status.hidden = false;
    try {
      const all = conversations.flatMap((c) => c.messages.filter((m) => !m.failed && m.text).map((m) => ({ m, other: c.other })));
      if (!isModelReady()) status.textContent = 'Chargement de l\'IA locale (une seule fois)…';
      await ensureModel((f) => { if (token === searchToken) status.textContent = `Chargement de l'IA locale… ${Math.round(f * 100)} %`; });
      const need = all.filter((x) => !msgVectors.has(x.m.id));
      if (need.length) {
        status.textContent = `Analyse de ${need.length} message${need.length > 1 ? 's' : ''}…`;
        const vecs = await embedPassages(need.map((x) => x.m.text.slice(0, 800)));
        need.forEach((x, i) => msgVectors.set(x.m.id, vecs[i]));
      }
      const qv = await embedQuery(q);
      if (token !== searchToken) return;
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const ranked = all.map((x) => {
        const text = x.m.text.toLowerCase();
        const kw = words.length && words.every((w) => text.includes(w));
        return { ...x, score: cosine(qv, msgVectors.get(x.m.id)) + (kw ? 0.08 : 0) };
      }).sort((a, b) => b.score - a.score).slice(0, 12);
      status.textContent = ranked.length ? 'Messages les plus proches de votre recherche :' : 'Aucun message.';
      hits.innerHTML = ranked.map((x) => `<button type="button" class="msg-conv" data-key="${esc(x.other)}">
        <span class="msg-conv-name">${esc(nameOf(x.other))}</span>
        <span class="msg-conv-time">${fmtTime(x.m.time)}</span>
        <span class="msg-conv-preview">${x.m.outgoing ? 'Vous : ' : ''}${esc(x.m.text.replace(/\s+/g, ' ').slice(0, 110))}</span>
      </button>`).join('');
      hits.querySelectorAll('.msg-conv').forEach((b) => b.addEventListener('click', () => showThread(b.dataset.key)));
    } catch (err) {
      if (token !== searchToken) return;
      // Repli sur la recherche par mots si le modèle ne peut pas se charger
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const found = conversations.flatMap((c) => c.messages.filter((m) => m.text && words.every((w) => m.text.toLowerCase().includes(w))).map((m) => ({ m, other: c.other })));
      status.textContent = `IA locale indisponible (${err.message}) : recherche par mots.`;
      hits.innerHTML = found.slice(0, 12).map((x) => `<button type="button" class="msg-conv" data-key="${esc(x.other)}">
        <span class="msg-conv-name">${esc(nameOf(x.other))}</span><span class="msg-conv-time">${fmtTime(x.m.time)}</span>
        <span class="msg-conv-preview">${esc(x.m.text.replace(/\s+/g, ' ').slice(0, 110))}</span></button>`).join('');
      hits.querySelectorAll('.msg-conv').forEach((b) => b.addEventListener('click', () => showThread(b.dataset.key)));
    }
  }
  let t;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 400); });
}

function showThread(key) {
  titleEl.textContent = nameOf(key);
  const conv = conversations.find((c) => c.other === key);
  const bubbles = (conv?.messages || []).map((m) => `
    <div class="msg-bubble ${m.outgoing ? 'msg-bubble--out' : 'msg-bubble--in'}">
      ${m.failed ? '<em>Message illisible</em>' : esc(m.text).replace(/\n/g, '<br>')}
      <time>${fmtTime(m.time)}</time>
    </div>`).join('');
  body.innerHTML = `
    <button type="button" class="msg-back" id="msg-back">‹ Conversations</button>
    <div class="msg-thread" id="msg-thread">${bubbles || '<p class="msg-hint">Nouvelle conversation.</p>'}</div>
    <form id="msg-send" class="msg-compose">
      <textarea id="msg-text" rows="2" placeholder="Votre message…" required></textarea>
      <button type="submit" class="msg-btn msg-btn--primary">Envoyer</button>
    </form>
    <p id="msg-status" class="msg-error" hidden></p>`;
  const thread = body.querySelector('#msg-thread');
  thread.scrollTop = thread.scrollHeight;
  pending = null;
  body.querySelector('#msg-back').addEventListener('click', renderList);
  const form = body.querySelector('#msg-send');
  const status = body.querySelector('#msg-status');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    status.hidden = true;
    try {
      await msg.sendMessage(key, form.querySelector('#msg-text').value);
      conversations = await msg.fetchConversations();
      showThread(key);
    } catch (err) {
      status.textContent = err.message;
      status.hidden = false;
      btn.disabled = false;
    }
  });
}
