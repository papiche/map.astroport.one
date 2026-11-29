// Messagerie privée Cesium+ (compatible Cesium v1 / jaklis / Ğecko), 100 % dans le navigateur.
// La clé secrète est dérivée de l'identifiant + mot de passe Cesium v1 (scrypt N=4096, r=16, p=1),
// reste en mémoire dans ce module et n'est jamais stockée ni transmise.
// Dépend des globales nacl (vendor/nacl-fast.min.js) et scrypt (vendor/scrypt.min.js).

const POD = 'https://g1.data.e-is.pro';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const P25519 = (1n << 255n) - 19n;

export function b58encode(bytes) {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) + BigInt(b);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break; }
  return out;
}

export function b58decode(str) {
  let n = 0n;
  for (const c of str) {
    const i = B58.indexOf(c);
    if (i < 0) throw new Error('Clé publique invalide');
    n = n * 58n + BigInt(i);
  }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n; }
  for (const c of str) { if (c === '1') bytes.unshift(0); else break; }
  return Uint8Array.from(bytes);
}

const b64encode = (u8) => btoa(String.fromCharCode(...u8));
const b64decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function modPow(base, exp, mod) {
  let result = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % mod;
    base = (base * base) % mod;
    exp >>= 1n;
  }
  return result;
}

/** Clé publique Ed25519 (32 octets) -> Curve25519 : u = (1 + y) / (1 - y) mod p. */
function edPublicToCurve(edPub) {
  const bytes = Uint8Array.from(edPub);
  bytes[31] &= 0x7f; // on retire le bit de signe de x
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) + BigInt(bytes[i]);
  const num = (1n + y) % P25519;
  const den = (1n - y + P25519) % P25519;
  if (den === 0n) throw new Error('Clé publique invalide');
  const u = (num * modPow(den, P25519 - 2n, P25519)) % P25519;
  const out = new Uint8Array(32);
  let v = u;
  for (let i = 0; i < 32; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

/** Graine Ed25519 -> clé secrète Curve25519 : SHA-512 puis clamp. */
function edSeedToCurveSecret(seed) {
  const h = nacl.hash(seed).slice(0, 32);
  h[0] &= 248; h[31] &= 127; h[31] |= 64;
  return h;
}

// Adresse Ğ1 v2 (SS58, préfixe 4450 sur 2 octets) : 0x58 0x91, la clé publique (32 octets), 2 octets de somme de contrôle.
/** Clé publique base58 (celle de Cesium+) d'une adresse Ğ1 v2 `g1…`, ou null si ce n'en est pas une. */
export function pubkeyFromAddress(address) {
  try {
    const raw = b58decode(String(address));
    if (raw.length !== 36 || raw[0] !== 0x58 || raw[1] !== 0x91) return null;
    return b58encode(raw.slice(2, 34));
  } catch {
    return null;
  }
}

/**
 * Clé publique base58 d'un destinataire. On préfère la clé de son adresse v2 : c'est celle que lit Ğecko.
 * Elle est identique à la clé v1 du profil pour la grande majorité des comptes ; pour ceux qui ont changé de
 * clé (environ 6 %), la clé v1 du profil est l'ancienne et le message ne serait pas lu dans Ğecko.
 */
export function recipientPubkey(entry) {
  const fromAddress = pubkeyFromAddress(entry.pubkey);
  if (fromAddress) return fromAddress;
  if (entry.pubkeyV1) return entry.pubkeyV1;
  return null;
}

let session = null; // { pubkey, signKey, curveSecret }

export const isLoggedIn = () => session !== null;
export const myPubkey = () => session?.pubkey || null;
export function logout() { session = null; }

/** Ouvre la session à partir d'une graine Ed25519 de 32 octets (la clé n'est jamais stockée). */
export function loginWithSeed(seed) {
  const bytes = Uint8Array.from(seed);
  if (bytes.length !== 32) throw new Error('Graine invalide');
  const kp = nacl.sign.keyPair.fromSeed(bytes);
  session = {
    pubkey: b58encode(kp.publicKey),
    signKey: kp.secretKey,
    curveSecret: edSeedToCurveSecret(bytes),
  };
  return session.pubkey;
}

/** Comptes Cesium v1 : identifiant et mot de passe, graine par scrypt (N=4096, r=16, p=1). */
export async function login(identifier, password) {
  const enc = new TextEncoder();
  const seed = await scrypt.scrypt(enc.encode(password), enc.encode(identifier), 4096, 16, 1, 32);
  return loginWithSeed(seed);
}

function sharedKey(counterpartPubkey) {
  return nacl.box.before(edPublicToCurve(b58decode(counterpartPubkey)), session.curveSecret);
}

function decryptField(field, nonceB58, key) {
  if (!field) return '';
  const clear = nacl.box.open.after(b64decode(field), b58decode(nonceB58), key);
  if (!clear) throw new Error('déchiffrement impossible');
  return new TextDecoder().decode(clear);
}

/** Messages de la boîte 'inbox' (reçus) ou 'outbox' (envoyés), déchiffrés. */
export async function fetchBox(box, size = 100) {
  if (!session) throw new Error('Non connecté');
  const res = await fetch(`${POD}/message/${box}/_search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sort: { time: 'desc' },
      from: 0,
      size,
      _source: ['issuer', 'recipient', 'title', 'content', 'time', 'nonce'],
      query: { bool: { filter: { term: { [box === 'inbox' ? 'recipient' : 'issuer']: session.pubkey } } } },
    }),
  });
  if (!res.ok) throw new Error(`Pod Cesium+ : ${res.status}`);
  const hits = (await res.json()).hits?.hits || [];
  const outgoing = box === 'outbox';
  const keys = new Map();
  return hits.map((hit) => {
    const s = hit._source || {};
    const other = outgoing ? s.recipient : s.issuer;
    const base = { id: hit._id, outgoing, other, time: (s.time || 0) * 1000 };
    try {
      if (!keys.has(other)) keys.set(other, sharedKey(other));
      const key = keys.get(other);
      return { ...base, text: [decryptField(s.title, s.nonce, key), decryptField(s.content, s.nonce, key)].filter(Boolean).join('\n') };
    } catch {
      return { ...base, text: '', failed: true };
    }
  });
}

/** Conversations : inbox + outbox fusionnés, groupés par correspondant, récents en premier. */
export async function fetchConversations() {
  const [inbox, outbox] = await Promise.all([fetchBox('inbox'), fetchBox('outbox')]);
  const byOther = new Map();
  for (const m of [...inbox, ...outbox]) {
    if (!byOther.has(m.other)) byOther.set(m.other, []);
    byOther.get(m.other).push(m);
  }
  const convs = [...byOther.entries()].map(([other, messages]) => {
    messages.sort((a, b) => a.time - b.time);
    return { other, messages, last: messages[messages.length - 1].time };
  });
  return convs.sort((a, b) => b.last - a.last);
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  if (!res.ok) throw new Error(`Envoi refusé par le pod (${res.status})`);
}

/**
 * Chiffre et envoie `text` au destinataire (clé publique base58).
 * Le titre reste vide : titre et contenu partagent un nonce dans le format Cesium,
 * en chiffrer deux non vides sous le même nonce serait cryptographiquement dangereux.
 */
export async function sendMessage(toPubkey, text) {
  if (!session) throw new Error('Non connecté');
  const clean = text.trim();
  if (!clean) throw new Error('Message vide');
  const nonce = nacl.randomBytes(24);
  const key = sharedKey(toPubkey);
  const enc = (clear) => b64encode(nacl.box.after(new TextEncoder().encode(clear), nonce, key));

  const doc = JSON.stringify({
    issuer: session.pubkey,
    recipient: toPubkey,
    title: enc(''),
    content: enc(clean),
    time: Math.floor(Date.now() / 1000),
    nonce: b58encode(nonce),
    version: 2,
  });
  const hash = await sha256Hex(doc);
  const signature = b64encode(nacl.sign.detached(new TextEncoder().encode(hash), session.signKey));
  const signed = JSON.stringify({ hash, signature, ...JSON.parse(doc) });

  await post(`${POD}/message/inbox?pubkey=${toPubkey}`, signed);
  await post(`${POD}/message/outbox?pubkey=${toPubkey}`, signed);
}
