// Carte postale à imprimer : une seule feuille A4 portrait, imprimée d'un seul côté, à plier en deux
// (A5 paysage), partie imprimée vers l'extérieur.
//  - Moitié haute : la photo (face avant), avec une légende facultative.
//  - Moitié basse : le dos. Message à gauche (texte d'invitation facultatif puis lignes d'écriture),
//    timbre en haut à droite, adresse validée au milieu, QR code vers g1sms.fr en bas à droite.
//  - L'intérieur de la carte reste blanc : on y écrit à la main.
// L'adresse est validée par la Géoplateforme (Base Adresse Nationale), sans clé. Elle est mise au
// format postal (majuscules, sans accents ni ponctuation). La photo reste dans le navigateur.
// Rien n'est envoyé à La Poste.

const GEOCODER = 'https://data.geopf.fr/geocodage/search/';
const SENDER_KEY = 'g1map.card.sender';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

/** Norme postale : majuscules, sans accents ni ponctuation. */
export function postalUpper(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'OE').replace(/æ/gi, 'AE')
    .replace(/[.,;:!?"()]/g, ' ').replace(/['’\-/]/g, ' ')
    .replace(/\s+/g, ' ').trim().toUpperCase();
}

async function searchAddress(q) {
  const url = `${GEOCODER}?q=${encodeURIComponent(q)}&limit=5&autocomplete=1&index=address`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Géocodeur : ${res.status}`);
  const json = await res.json();
  return (json.features || []).map((f) => f.properties).filter((p) => p.postcode && p.city);
}

const SHEET_CSS = `
  .sheet { position: relative; width: 210mm; height: 297mm; background: #fff; color: #111;
    font-family: Arial, Helvetica, sans-serif; overflow: hidden; page-break-after: always; break-after: page; }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .panel { position: absolute; left: 0; width: 210mm; height: 148.5mm; }
  .panel--top { top: 0; } .panel--bottom { top: 148.5mm; }
  .tick { position: absolute; top: 148.5mm; height: 0; border-top: 0.3mm solid #999; width: 4mm; }
  .tick--left { left: 2mm; } .tick--right { right: 2mm; }
  .photo { position: absolute; inset: 8mm; background: #e9f5f2 center / cover no-repeat; overflow: hidden;
    display: flex; align-items: center; justify-content: center; }
  .photo .coin { width: 60mm; height: 60mm; border-radius: 50%; border: 1.2mm solid #0f9d8a; color: #0f9d8a;
    display: flex; align-items: center; justify-content: center; font-size: 40pt; font-weight: 700; }
  .caption { position: absolute; left: 8mm; right: 8mm; bottom: 8mm; padding: 3mm 5mm; background: rgba(255,255,255,.85);
    font-size: 12pt; font-weight: 600; text-align: center; }
  .stamp { position: absolute; top: 10mm; right: 10mm; width: 22mm; height: 26mm; border: 0.3mm dashed #888;
    display: flex; align-items: center; justify-content: center; font-size: 7pt; color: #999; text-align: center; }
  .sender { position: absolute; bottom: 8mm; left: 10mm; width: 80mm; font-size: 8pt; line-height: 1.35; color: #444; }
  .sender b { display: block; font-size: 6.5pt; text-transform: uppercase; letter-spacing: .06em; color: #888; }
  .address { position: absolute; left: 112mm; right: 10mm; top: 62mm; font-size: 12pt; line-height: 7mm;
    letter-spacing: .03em; text-transform: uppercase; }
  .rule { position: absolute; border-top: 0.2mm solid #bbb; }
  .invite { position: absolute; left: 10mm; top: 12mm; width: 86mm; font-size: 8.5pt; line-height: 1.4; color: #333; }
  .invite b { color: #0f7f70; }
  .qr { position: absolute; right: 10mm; bottom: 9mm; width: 22mm; height: 22mm; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .qrnote { position: absolute; left: 112mm; right: 36mm; bottom: 9mm; font-size: 7.5pt; line-height: 1.35; color: #444; text-align: right; }
  .qrnote b { font-size: 9pt; color: #0f7f70; }
  .divider { position: absolute; left: 100mm; top: 12mm; height: 100mm; border-left: 0.2mm solid #ccc; }
`;

function rulesHTML(top, bottom, step, left, right) {
  let out = '';
  for (let y = top; y <= bottom + 0.01; y += step) out += `<div class="rule" style="top:${y}mm;left:${left}mm;right:${right}mm"></div>`;
  return out;
}

export const SITE_URL = 'https://g1sms.fr';
const INVITE_HTML = '<b>Toujours intéressé par la monnaie libre ?</b><br>Nous lançons un réseau social auto-hébergé chez nos membres. '
  + 'Venez le construire avec nous.';

/** QR code généré à la volée dans le navigateur (vendor/qrcode), en SVG : net à toute taille. */
export function qrSvg(url) {
  if (typeof qrcode !== 'function' || !url) return '';
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
}

/** La feuille, en HTML. `o` : { recipient, lines, sender, photo, caption, rulesOn, invite } */
export function cardHTML(o) {
  const addr = [o.recipient, ...o.lines].filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join('');
  const sender = o.sender.trim()
    ? `<div class="sender"><b>Expéditeur</b>${esc(o.sender).replace(/\n/g, '<br>')}</div>` : '';
  const photoStyle = o.photo ? ` style="background-image:url('${o.photo}')"` : '';
  const photo = `<div class="photo"${photoStyle}>${o.photo ? '' : '<div class="coin">Ğ1</div>'}</div>`;
  const caption = o.caption.trim() ? `<div class="caption">${esc(o.caption)}</div>` : '';
  const invite = o.invite ? `<div class="invite">${INVITE_HTML}</div>` : '';
  const backLines = o.rulesOn ? rulesHTML(o.invite ? 46 : 24, 118, 9, 10, 112) : '';
  const qr = qrSvg(o.qrUrl);
  const shown = String(o.qrUrl || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const note = shown === 'g1sms.fr'
    ? `<b>Ğ1FabLab</b><br>g1sms.fr<br>${o.invite ? 'un Internet entre amis, chez vous' : 'monnaie libre, cloud chez vous'}`
    : esc(shown);
  const qrBlock = qr ? `<div class="qrnote">${note}</div><div class="qr">${qr}</div>` : '';
  return `
    <section class="sheet">
      <div class="panel panel--top">${photo}${caption}</div>
      <div class="panel panel--bottom">
        <div class="stamp">Timbre</div>${invite}${backLines}${o.rulesOn ? '<div class="divider"></div>' : ''}
        <div class="address">${addr}</div>${qrBlock}${sender}
      </div>
      <div class="tick tick--left"></div><div class="tick tick--right"></div>
    </section>`;
}

function printHTML(o) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Carte postale</title>
    <style>@page { size: A4 portrait; margin: 0 } html, body { margin: 0; background: #fff }
    ${SHEET_CSS}</style></head><body>${cardHTML(o)}</body></html>`;
}

/** Imprime dans un iframe masqué (évite les bloqueurs de fenêtres). */
function printCard(o) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.srcdoc = printHTML(o);
  frame.onload = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
}

// Les styles de la feuille servent aussi à l'aperçu dans la fenêtre.
const previewStyle = document.createElement('style');
previewStyle.textContent = SHEET_CSS;
document.head.appendChild(previewStyle);

const dlg = document.getElementById('card-dialog');
const body = document.getElementById('card-body');
document.getElementById('card-close').addEventListener('click', () => dlg.close());

function readSender() { try { return localStorage.getItem(SENDER_KEY) || ''; } catch { return ''; } }
function saveSender(v) { try { localStorage.setItem(SENDER_KEY, v); } catch { /* stockage indisponible */ } }

/** Photo choisie -> JPEG réduit (1800 px max) en data URL : léger à imprimer, jamais envoyé. */
function loadPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Ce fichier n\'est pas une image.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible.')); };
    img.src = url;
  });
}

const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/** Ouvre le formulaire de carte pour une entrée de la carte. */
export function openCard(entry) {
  const st = {
    recipient: postalUpper(entry.title),
    complement: '',
    validated: null, // { name, postcode, city, type }
    free: false,
    freeText: '',
    sender: readSender(),
    photo: '',
    caption: '',
    rulesOn: true,
    invite: true,
    qrUrl: SITE_URL,
    candidates: [],
    searching: false,
    searchError: '',
  };
  const guess = [entry.address, entry.city].filter(Boolean)
    .filter((v, i, a) => a.findIndex((x) => x.includes(v) || v.includes(x)) === i).join(' ');

  body.innerHTML = `
    <div class="card-grid">
      <div class="card-form">
        <label>Destinataire<input id="cd-name" value="${esc(entry.title)}" autocomplete="off"></label>
        <label>Adresse (France) : tapez, puis choisissez une proposition
          <input id="cd-q" value="${esc(guess)}" placeholder="12 rue de la Paix 75002 Paris" autocomplete="off"></label>
        <div id="cd-cands" class="card-cands"></div>
        <p id="cd-status" class="msg-hint"></p>
        <label>Complément (bâtiment, étage, appartement)<input id="cd-comp" autocomplete="off"></label>
        <button type="button" class="card-link" id="cd-free-toggle">Adresse hors France ou introuvable : saisir à la main</button>
        <label id="cd-free-wrap" hidden>Adresse complète, une ligne par ligne (pays en dernière ligne)
          <textarea id="cd-free" rows="4"></textarea></label>
        <label>Expéditeur (facultatif, retenu sur cet appareil)<textarea id="cd-sender" rows="3">${esc(st.sender)}</textarea></label>
        <label>Photo de la face avant (reste dans votre navigateur)
          <input type="file" id="cd-photo" accept="image/*"></label>
        <button type="button" class="card-link" id="cd-photo-clear" hidden>Retirer la photo</button>
        <label>Légende (facultative)<input id="cd-caption" maxlength="80" autocomplete="off"></label>
        <label>Adresse du QR code (vide : pas de QR code)<input id="cd-qr" value="${esc(SITE_URL)}" autocomplete="off"></label>
        <label class="card-check"><input type="checkbox" id="cd-invite" checked> Ajouter le texte d'invitation « Toujours intéressé par la monnaie libre ? »</label>
        <label class="card-check"><input type="checkbox" id="cd-rules" checked> Lignes d'écriture au dos</label>
      </div>
      <div class="card-side">
        <div id="cd-preview" class="card-preview"></div>
        <p class="msg-hint">Impression : une seule feuille A4 portrait, d'un seul côté, échelle 100 %. Pliez en deux sur les
          repères, partie imprimée vers l'extérieur : photo dessus, adresse au dos (A5 paysage), intérieur
          blanc pour écrire. Le timbre se colle dans le cadre en pointillés, en haut à droite du dos.</p>
        <button type="button" class="msg-btn msg-btn--primary" id="cd-print">Imprimer la carte</button>
      </div>
    </div>`;

  const $ = (id) => body.querySelector(id);

  function options() {
    let lines;
    if (st.free) {
      lines = st.freeText.split('\n').map(postalUpper).filter(Boolean).slice(0, 6);
    } else if (st.validated) {
      lines = [postalUpper(st.complement), postalUpper(st.validated.name),
        `${st.validated.postcode} ${postalUpper(st.validated.city)}`].filter(Boolean);
    } else {
      lines = [postalUpper(st.complement)].filter(Boolean);
    }
    return { recipient: st.recipient, lines, sender: st.sender, photo: st.photo,
      caption: st.caption, rulesOn: st.rulesOn, invite: st.invite, qrUrl: st.qrUrl.trim() };
  }

  function renderStatus() {
    const s = $('#cd-status');
    if (st.free) {
      s.textContent = st.freeText.trim() ? 'Adresse non validée (saisie libre) : relisez-la avant d\'imprimer.' : 'Saisissez l\'adresse complète.';
    } else if (st.validated) {
      const v = st.validated;
      s.textContent = v.type === 'housenumber'
        ? '✓ Adresse validée (Base Adresse Nationale).'
        : '✓ Rue validée, mais sans numéro : ajoutez-le dans le complément ou choisissez une proposition avec numéro.';
    } else if (st.searching) {
      s.textContent = 'Recherche…';
    } else if (st.searchError) {
      s.textContent = `Validation indisponible (${st.searchError}). Vous pouvez saisir l'adresse à la main.`;
    } else {
      s.textContent = st.candidates.length ? 'Choisissez l\'adresse exacte ci-dessous.' : 'Aucune proposition : précisez ou saisissez à la main.';
    }
    $('#cd-print').disabled = !st.free && !st.validated;
  }

  function renderCands() {
    const box = $('#cd-cands');
    box.innerHTML = st.candidates.map((c, i) => `<button type="button" data-i="${i}" class="card-cand${st.validated && st.validated.label === c.label ? ' is-picked' : ''}">${esc(c.label)}</button>`).join('');
    box.querySelectorAll('.card-cand').forEach((b) => b.addEventListener('click', () => {
      const c = st.candidates[Number(b.dataset.i)];
      st.validated = { name: c.name, postcode: c.postcode, city: c.city, type: c.type, label: c.label };
      renderCands(); renderPreview();
    }));
  }

  function renderPreview() {
    const host = $('#cd-preview');
    host.innerHTML = cardHTML(options());
    const w = host.clientWidth || 360;
    const zoom = Math.min(w, 380) / 794; // une feuille ; 210 mm = 794 px
    host.style.setProperty('--card-zoom', zoom);
    host.querySelectorAll('.sheet').forEach((s) => { s.style.zoom = zoom; });
    renderStatus();
  }

  const runSearch = debounce(async () => {
    const q = $('#cd-q').value.trim();
    if (q.length < 4) { st.candidates = []; st.searching = false; renderCands(); renderStatus(); return; }
    st.searching = true; st.searchError = ''; renderStatus();
    try {
      st.candidates = await searchAddress(q);
    } catch (err) {
      st.candidates = []; st.searchError = err.message;
    }
    st.searching = false;
    renderCands(); renderPreview();
  }, 350);

  $('#cd-name').addEventListener('input', (e) => { st.recipient = postalUpper(e.target.value); renderPreview(); });
  $('#cd-q').addEventListener('input', () => { st.validated = null; runSearch(); renderPreview(); });
  $('#cd-comp').addEventListener('input', (e) => { st.complement = e.target.value; renderPreview(); });
  $('#cd-sender').addEventListener('input', (e) => { st.sender = e.target.value; renderPreview(); });
  $('#cd-photo').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      st.photo = await loadPhoto(file);
      $('#cd-photo-clear').hidden = false;
    } catch (err) {
      st.photo = '';
      $('#cd-status').textContent = err.message;
    }
    renderPreview();
  });
  $('#cd-photo-clear').addEventListener('click', () => {
    st.photo = '';
    $('#cd-photo').value = '';
    $('#cd-photo-clear').hidden = true;
    renderPreview();
  });
  $('#cd-caption').addEventListener('input', (e) => { st.caption = e.target.value; renderPreview(); });
  $('#cd-qr').addEventListener('input', (e) => { st.qrUrl = e.target.value; renderPreview(); });
  $('#cd-invite').addEventListener('change', (e) => { st.invite = e.target.checked; renderPreview(); });
  $('#cd-rules').addEventListener('change', (e) => { st.rulesOn = e.target.checked; renderPreview(); });
  $('#cd-free-toggle').addEventListener('click', () => {
    st.free = !st.free;
    $('#cd-free-wrap').hidden = !st.free;
    $('#cd-free-toggle').textContent = st.free
      ? 'Revenir à la validation de l\'adresse (France)'
      : 'Adresse hors France ou introuvable : saisir à la main';
    renderPreview();
  });
  $('#cd-free').addEventListener('input', (e) => { st.freeText = e.target.value; renderPreview(); });
  $('#cd-print').addEventListener('click', () => {
    saveSender(st.sender);
    printCard(options());
  });

  if (!dlg.open) dlg.showModal();
  renderPreview();
  runSearch();
}
