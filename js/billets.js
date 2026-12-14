// Carnets de route des Ğ1Billets traçants : une couche superposable de la carte. Chaque étape est un événement Nostr public
// (kind 30856, signé par la coopérative de l'UPlanet) lu sur le relai ORIGIN, sans compte. La position y est **arrondie** (≈ 1 km) :
// la position exacte n'est lisible que de l'émetteur du billet (événement chiffré pour lui, que cette page ne voit jamais).
// Tout ce qui vient du relai est de la donnée non fiable : types vérifiés, aucune insertion de HTML, liens https seulement.

export const KIND = 30856;
export const RELAYS = ['wss://relay.qo-op.com'];
const G1 = /^[1-9A-HJ-NP-Za-km-z]{40,60}$/;
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{20,90000}$/;
const clip = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, n) : '');

/** Événement Nostr → étape `{ billet, id, at, lat, lon, note, blog, photo }`, ou `null` s'il n'est pas une étape bien formée. */
export function parseStep(ev) {
  try {
    if (!ev || ev.kind !== KIND || !Array.isArray(ev.tags) || typeof ev.content !== 'string' || ev.content.length > 120000) return null;
    const tag = (n) => ev.tags.find((t) => Array.isArray(t) && t[0] === n)?.[1];
    const d = tag('d');
    const [billet, id] = typeof d === 'string' ? d.split(':') : [];
    if (!G1.test(billet || '') || !/^\d{9,12}$/.test(id || '')) return null;
    if (!ev.tags.some((t) => t[0] === 't' && t[1] === 'g1billet')) return null;
    const c = JSON.parse(ev.content);
    const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : null);
    const lat = num(c.lat, 90), lon = num(c.lon, 180);
    const blog = typeof c.blog === 'string' && /^https:\/\/[^\s]{1,290}$/.test(c.blog) ? c.blog : '';
    return {
      billet, id, at: Number.isInteger(ev.created_at) ? ev.created_at : Number(id), pubkey: String(ev.pubkey || ''),
      lat: lat !== null && lon !== null ? lat : null, lon: lat !== null && lon !== null ? lon : null,
      note: clip(c.note, 280), blog, photo: typeof c.photo === 'string' && PHOTO.test(c.photo) ? c.photo : '',
    };
  } catch { return null; }
}

/** Étapes → carnets : `Map<billet, étapes triées par date>`. Un même `d` n'est gardé qu'une fois (le plus récent). */
export function groupTrails(events) {
  const seen = new Map();
  for (const ev of events) {
    const s = parseStep(ev);
    if (!s) continue;
    const key = `${s.pubkey}|${s.billet}:${s.id}`;
    if (!seen.has(key) || seen.get(key).at < s.at) seen.set(key, s);
  }
  const out = new Map();
  for (const s of seen.values()) { if (!out.has(s.billet)) out.set(s.billet, []); out.get(s.billet).push(s); }
  for (const list of out.values()) list.sort((a, b) => a.at - b.at);
  return out;
}

/** Lit les étapes publiques d'un relai (REQ jusqu'à EOSE, ou `ms` au plus). */
export function fetchSteps(url, ms = 8000, limit = 1000) {
  return new Promise((resolve) => {
    const out = [];
    let ws, done = false;
    const end = () => { if (done) return; done = true; clearTimeout(timer); try { ws?.close(); } catch { /* déjà fermé */ } resolve(out); };
    const timer = setTimeout(end, ms);
    try {
      ws = new WebSocket(url);
      ws.onopen = () => ws.send(JSON.stringify(['REQ', 'trails', { kinds: [KIND], '#t': ['g1billet'], limit }]));
      ws.onmessage = (m) => {
        try {
          const [type, , ev] = JSON.parse(m.data);
          if (type === 'EVENT') out.push(ev); else if (type === 'EOSE' || type === 'CLOSED') end();
        } catch { /* message illisible : ignoré */ }
      };
      ws.onerror = end; ws.onclose = end;
    } catch { end(); }
  });
}

const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids.filter((k) => k != null)); return e; };
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Fenêtre d'une étape : date, note, lien, photo. Construite en DOM : rien du relai n'est interprété comme du HTML. */
export function stepPopup(s, index, total, locale = 'fr-FR') {
  const box = el('div', { class: 'trail-pop' }, el('strong', {}, `🧭 ${short(s.billet)} · ${index}/${total}`), el('br'),
    el('small', {}, new Date(s.at * 1000).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }), s.lat !== null ? ' · position arrondie à ≈ 1 km' : ''));
  if (s.note) box.append(el('p', {}, s.note));
  if (s.blog) box.append(el('p', {}, el('a', { href: s.blog, target: '_blank', rel: 'noopener noreferrer nofollow' }, '🔗 ', s.blog.replace(/^https:\/\//, '').slice(0, 50))));
  if (s.photo) box.append(el('img', { src: s.photo, alt: '', class: 'trail-img' }));
  return box;
}

/** La couche : un tracé en pointillés par billet, une épingle par étape géolocalisée, la dernière en valeur. */
export class TrailsLayer {
  constructor(map, { relays = RELAYS, locale = 'fr-FR' } = {}) { this.map = map; this.relays = relays; this.locale = locale; this.group = L.layerGroup(); this.on = false; }

  async show(onState = () => {}) {
    this.on = true; this.map.addLayer(this.group); onState('Lecture des carnets…');
    const lists = await Promise.all(this.relays.map((u) => fetchSteps(u)));
    if (!this.on) return;
    const trails = groupTrails(lists.flat());
    this.group.clearLayers();
    let steps = 0;
    for (const list of trails.values()) {
      const pts = list.filter((s) => s.lat !== null);
      if (pts.length > 1) L.polyline(pts.map((s) => [s.lat, s.lon]), { color: '#e11d74', weight: 2, opacity: 0.8, dashArray: '6 6' }).addTo(this.group);
      pts.forEach((s, i) => {
        const last = i === pts.length - 1;
        const icon = L.divIcon({ className: `trail-pin${last ? ' is-last' : ''}`, html: last ? '🧭' : '•', iconSize: [22, 22] });
        L.marker([s.lat, s.lon], { icon }).bindPopup(() => stepPopup(s, i + 1, pts.length, this.locale), { maxWidth: 280 }).addTo(this.group);
        steps++;
      });
    }
    onState(trails.size ? `${trails.size} billet(s) traçant(s), ${steps} étape(s) sur la carte` : 'Aucun billet traçant pour l’instant');
  }

  hide() { this.on = false; this.map.removeLayer(this.group); }
}
