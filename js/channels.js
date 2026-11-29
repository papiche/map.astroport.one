// Canaux de contact déclarés dans le profil Cesium+ (`socials`: [{type, url}]).
// Retourne le libellé et le lien à ouvrir, ou null si la valeur n'est pas exploitable.

const isHttp = (v) => /^https?:\/\//i.test(v);
const digits = (v) => String(v).replace(/[^\d]/g, '');
const handle = (v) => String(v).trim().replace(/^@/, '');

const BUILDERS = {
  email: { label: 'Email', href: (v) => `mailto:${v}`, messaging: true },
  phone: { label: 'Téléphone', href: (v) => `tel:${String(v).replace(/\s/g, '')}`, messaging: true },
  whatsapp: { label: 'WhatsApp', href: (v) => (isHttp(v) ? v : `https://wa.me/${digits(v)}`), messaging: true },
  telegram: { label: 'Telegram', href: (v) => (isHttp(v) ? v : `https://t.me/${handle(v)}`), messaging: true },
  signal: { label: 'Signal', href: (v) => (isHttp(v) ? v : null), messaging: true },
  matrix: { label: 'Matrix', href: (v) => (isHttp(v) ? v : `https://matrix.to/#/${v.startsWith('@') ? v : `@${v}`}`), messaging: true },
  xmpp: { label: 'XMPP', href: (v) => `xmpp:${v}`, messaging: true },
  messenger: { label: 'Messenger', href: (v) => (isHttp(v) ? v : `https://m.me/${handle(v)}`), messaging: true },
  forum_monnaie_libre: {
    label: 'Forum Monnaie Libre',
    href: (v) => `https://forum.monnaie-libre.fr/new-message?username=${encodeURIComponent(handle(v))}`,
    messaging: true,
  },
  forum_duniter: {
    label: 'Forum Duniter',
    href: (v) => `https://forum.duniter.org/new-message?username=${encodeURIComponent(handle(v))}`,
    messaging: true,
  },
  web: { label: 'Site web' },
  facebook: { label: 'Facebook' },
  twitter: { label: 'Twitter / X' },
  x: { label: 'Twitter / X' },
  instagram: { label: 'Instagram' },
  github: { label: 'GitHub' },
  gitlab: { label: 'GitLab' },
  youtube: { label: 'YouTube' },
  diaspora: { label: 'Diaspora' },
  vimeo: { label: 'Vimeo' },
  linkedin: { label: 'LinkedIn' },
  mastodon: { label: 'Mastodon' },
  peertube: { label: 'PeerTube' },
  pixelfed: { label: 'Pixelfed' },
  tiktok: { label: 'TikTok' },
};

const ALIASES = { x: 'twitter', courriel: 'email', mail: 'email', tel: 'phone', telephone: 'phone', site: 'web', website: 'web', other: null };

// Sans type déclaré (ou « other »), on le déduit de la valeur : adresse email, numéro, site connu.
const HOSTS = [
  [/(^|\.)t\.me$|telegram\./, 'telegram'], [/signal\.(me|group|art)/, 'signal'], [/matrix\.(to|org)|^@[^:]+:/, 'matrix'],
  [/wa\.me|whatsapp\./, 'whatsapp'], [/m\.me$|messenger\./, 'messenger'], [/facebook\.|fb\.com/, 'facebook'],
  [/instagram\./, 'instagram'], [/(^|\.)x\.com$|twitter\./, 'twitter'], [/linkedin\./, 'linkedin'],
  [/youtube\.|youtu\.be/, 'youtube'], [/github\./, 'github'], [/gitlab\./, 'gitlab'], [/tiktok\./, 'tiktok'],
  [/vimeo\./, 'vimeo'], [/mastodon|piaille|framapiaf|mamot|toot\./, 'mastodon'], [/diaspora|framasphere/, 'diaspora'],
  [/peertube|tube\./, 'peertube'], [/pixelfed/, 'pixelfed'],
  [/forum\.monnaie-libre\.fr/, 'forum_monnaie_libre'], [/forum\.duniter\.org/, 'forum_duniter'],
];

function inferType(value) {
  const v = String(value).trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(v)) return 'email';
  if (/^\+?[\d][\d .()-]{7,}$/.test(v)) return 'phone';
  let host = '';
  try { host = new URL(/^https?:\/\//.test(v) ? v : `https://${v}`).hostname; } catch { /* valeur libre */ }
  for (const [re, type] of HOSTS) if (re.test(host) || re.test(v)) return type;
  return /^(https?:\/\/|www\.)/.test(v) || /\.[a-z]{2,}(\/|$)/.test(v) ? 'web' : null;
}

/** Type normalisé (minuscules, alias, déduction) d'un contact `{type, url}`, ou null. */
export function canonicalType(social) {
  const value = String(social?.url || '').trim();
  const raw = String(social?.type ?? '').trim().toLowerCase();
  if (raw && raw in ALIASES) return ALIASES[raw] ?? inferType(value);
  if (raw && BUILDERS[raw]) return raw;
  return inferType(value);
}

/** Canaux de messagerie directe, puis réseaux et sites : ordre d'affichage du filtre « Joignable par ». */
export const CHANNEL_GROUPS = [
  { key: 'messaging', title: 'Messagerie', types: ['email', 'phone', 'telegram', 'signal', 'matrix', 'whatsapp', 'xmpp', 'messenger', 'forum_monnaie_libre', 'forum_duniter'] },
  { key: 'social', title: 'Réseaux et web', types: ['web', 'mastodon', 'diaspora', 'peertube', 'pixelfed', 'facebook', 'instagram', 'twitter', 'linkedin', 'youtube', 'tiktok', 'vimeo', 'github', 'gitlab'] },
];

export function channelLabel(type) {
  return BUILDERS[type]?.label || type;
}

export function describeChannel(social) {
  const type = canonicalType(social);
  const value = String(social?.url || '').trim();
  if (!value) return null;
  const def = (type && BUILDERS[type]) || { label: 'Lien' };
  let href = def.href ? def.href(value) : isHttp(value) ? value : `https://${value}`;
  if (!href) href = null;
  // Un lien http(s) / mailto / tel / xmpp uniquement : jamais javascript: ni data:.
  if (href && !/^(https?:|mailto:|tel:|xmpp:)/i.test(href)) href = null;
  return { type, label: def.label, value, href, messaging: !!def.messaging };
}
