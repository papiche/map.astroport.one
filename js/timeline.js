// Frise chronologique (mode « play ») : rejoue l'histoire des comptes sur la carte.
// Un compte s'allume à la date où il entre dans la toile de confiance et s'éteint quand il en sort
// (timeline.json, construit par tool/build_timeline.mjs). Aucune boucle d'animation : 3 images par
// seconde, chacune ne modifie que les marqueurs qui apparaissent ou disparaissent. La vitesse règle
// le nombre de mois franchis par image (1, 2 ou 4), jamais la cadence : le coût CPU reste constant.

import { fetchJSON } from './fetchjson.js';

const MONTH = 2629800; // un mois moyen, en secondes
const FRAME_MS = 333;  // 3 images par seconde
const fmtDate = (t) => new Date(t * 1000).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

let cached = null;

/** Charge timeline.json une seule fois (null s'il n'est pas publié). */
export async function loadTimeline() {
  if (cached !== null) return cached || null;
  try {
    cached = await fetchJSON(new URL('../timeline.json', import.meta.url).href);
  } catch (err) {
    console.warn('Frise indisponible :', err.message);
    cached = false;
  }
  return cached || null;
}

/** Associe à chaque entrée Ğ1 ses périodes d'adhésion (propriété `tl`). Retourne le nombre d'entrées datées. */
export function attachTimeline(entries, data) {
  let n = 0;
  for (const e of entries) {
    const iv = e.source === 'g1' && e.pubkey ? data.accounts[e.pubkey] : null;
    e.tl = iv || null;
    if (iv) n++;
  }
  return n;
}

/** Le compte est-il membre à la date t (secondes Unix) ? Les entrées non datées ne sont jamais actives. */
export function isActive(entry, t) {
  const iv = entry.tl;
  if (!iv) return false;
  for (let k = 0; k < iv.length; k += 2) {
    if (iv[k] <= t && (k + 1 >= iv.length || t < iv[k + 1])) return true;
  }
  return false;
}

export class TimelinePlayer {
  /**
   * @param {object} o
   * @param {HTMLElement} o.button   bouton Play/Pause
   * @param {HTMLElement} o.bar      barre de la frise (cachée tant qu'elle n'est pas ouverte)
   * @param {() => Promise<void>} o.prepare  charge les données ; retourne la frise ({start, end, …})
   * @param {() => void} o.onEnter   avant la première image
   * @param {(t: number, flash: boolean) => number} o.onFrame  affiche l'état à la date t, retourne le nombre de comptes
   * @param {() => void} o.onExit    à la fermeture de la frise
   */
  constructor(o) {
    Object.assign(this, o);
    this.range = o.bar.querySelector('#timeline-range');
    this.dateEl = o.bar.querySelector('#timeline-date');
    this.countEl = o.bar.querySelector('#timeline-count');
    this.speedEl = o.bar.querySelector('#timeline-speed');
    this.closeEl = o.bar.querySelector('#timeline-close');
    this.data = null;
    this.entered = false;
    this.playing = false;
    this.t = 0;
    this.timer = null;
    this.raf = 0;

    o.button.addEventListener('click', () => this.toggle());
    this.closeEl.addEventListener('click', () => this.exit());
    this.range.addEventListener('input', () => {
      this._pause();
      this.t = Number(this.range.value);
      if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this._frame(false); });
    });
    document.addEventListener('visibilitychange', () => {
      clearTimeout(this.timer);
      if (this.playing && !document.hidden) this.timer = setTimeout(() => this._tick(), 300);
    });
  }

  async toggle() {
    if (!this.entered) {
      this.button.disabled = true;
      this.button.querySelector('#play-label').textContent = 'Chargement…';
      try { this.data = await this.prepare(); } finally { this.button.disabled = false; }
      if (!this.data) { this._label(false); this.button.title = 'Chronologie indisponible'; return; }
      this.entered = true;
      this.range.min = this.data.start;
      this.range.max = this.data.end;
      this.range.step = 86400;
      this.bar.hidden = false;
      this.onEnter();
      this.t = this.data.start;
      this._frame(false);
      this._play();
      return;
    }
    if (this.playing) this._pause(); else this._play();
  }

  exit() {
    if (!this.entered) return;
    this._pause();
    this.entered = false;
    this.bar.hidden = true;
    this.onExit();
  }

  _label(playing) {
    this.button.setAttribute('aria-pressed', String(playing));
    this.button.querySelector('.play-ico').textContent = playing ? '❚❚' : '▶';
    this.button.querySelector('#play-label').textContent = playing ? 'Pause' : 'Play';
  }

  _play() {
    if (this.t >= this.data.end) { this.t = this.data.start; this._frame(false); }
    this.playing = true;
    this._label(true);
    if (!document.hidden) this.timer = setTimeout(() => this._tick(), 120);
  }

  _pause() {
    this.playing = false;
    clearTimeout(this.timer);
    this._label(false);
  }

  _tick() {
    if (!this.playing) return;
    // L'option « mois par seconde » (3, 6 ou 12) donne 1, 2 ou 4 mois par image
    this.t = Math.min(this.t + MONTH * (Number(this.speedEl.value) / 3), this.data.end);
    this._frame(true);
    if (this.t >= this.data.end) { this._pause(); return; }
    this.timer = setTimeout(() => this._tick(), FRAME_MS);
  }

  _frame(flash) {
    const n = this.onFrame(this.t, flash);
    this.range.value = this.t;
    this.dateEl.textContent = fmtDate(this.t);
    this.countEl.textContent = `${n.toLocaleString('fr-FR')} compte${n > 1 ? 's' : ''}`;
  }
}
