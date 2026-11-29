// Clés d'un compte Ğecko (Duniter v2) à partir de sa phrase secrète, dans le navigateur.
//
// Ğecko (durt2) dérive ses portefeuilles à la façon de Substrate, en Ed25519 :
//   - la phrase BIP39 donne une « mini-clé » : PBKDF2-HMAC-SHA512 de l'ENTROPIE de la phrase (et non de
//     la phrase elle-même, différence avec le BIP39 classique), sel « mnemonic » + mot de passe,
//     2048 itérations, 32 premiers octets ;
//   - un chemin `phrase//N` applique une dérivation « dure » : graine' = blake2b-256(SCALE("Ed25519HDKD",
//     graine, code de chaîne)), où le code de chaîne est N en entier 64 bits petit-boutiste ;
//   - la racine du coffre est la phrase sans chemin.
// La phrase est reconnue dans plusieurs langues (en, fr, es, it, pt, cs) : l'entropie est la même.
// Ce module ne stocke rien ; l'appelant décide quoi faire de la graine (voir messaging.loginWithSeed).

import {
  mnemonicToEntropy, validateMnemonic, english, french, spanish, italian, portuguese, czech,
  blake2b, sha512, pbkdf2,
} from '../vendor/mnemonic/mnemonic-bundle.js';
import { b58encode } from './messaging.js';

const LISTS = { english, french, spanish, italian, portuguese, czech };
const enc = new TextEncoder();
const SS58_PREFIX_BYTES = [0x58, 0x91]; // préfixe 4450 (Ğ1)

/** Entropie de la phrase, langue détectée. Lance une erreur si la phrase est invalide. */
export function entropyOf(phrase) {
  const words = String(phrase).normalize('NFKD').trim().toLowerCase().split(/\s+/).join(' ');
  for (const [language, list] of Object.entries(LISTS)) {
    if (validateMnemonic(words, list)) return { entropy: mnemonicToEntropy(words, list), language };
  }
  throw new Error('Phrase secrète invalide : mot inconnu ou somme de contrôle incorrecte');
}

function miniSecret(entropy, password = '') {
  return pbkdf2(sha512, entropy, enc.encode(`mnemonic${password}`), { c: 2048, dkLen: 64 }).slice(0, 32);
}

function hardDerive(seed, index) {
  const chainCode = new Uint8Array(32);
  new DataView(chainCode.buffer).setBigUint64(0, BigInt(index), true);
  const label = enc.encode('Ed25519HDKD');
  const msg = new Uint8Array(1 + label.length + 32 + 32);
  msg[0] = label.length << 2; // longueur compacte SCALE (< 64)
  msg.set(label, 1);
  msg.set(seed, 1 + label.length);
  msg.set(chainCode, 1 + label.length + 32);
  return blake2b(msg, { dkLen: 32 });
}

/**
 * Graine Ed25519 (32 octets) du portefeuille `derivation` du coffre (null = racine, 0, 1, 2… = `//N`).
 * Retourne { seed, language }.
 */
export function seedFromMnemonic(phrase, derivation = null, password = '') {
  const { entropy, language } = entropyOf(phrase);
  let seed = miniSecret(entropy, password);
  if (derivation !== null && derivation !== undefined) {
    if (!Number.isInteger(derivation) || derivation < 0) throw new Error('Dérivation invalide');
    seed = hardDerive(seed, derivation);
  }
  return { seed, language };
}

/** Adresse Ğ1 v2 (SS58, préfixe 4450) d'une clé publique de 32 octets. */
export function addressFromPublicKey(publicKey) {
  const body = new Uint8Array(34);
  body.set(SS58_PREFIX_BYTES, 0);
  body.set(publicKey, 2);
  const sum = blake2b(new Uint8Array([...enc.encode('SS58PRE'), ...body]), { dkLen: 64 }).slice(0, 2);
  return b58encode(new Uint8Array([...body, ...sum]));
}

/** Clé publique Ed25519 (32 octets) d'une graine ; nécessite la globale nacl (vendor/nacl-fast.min.js). */
export function publicKeyFromSeed(seed) {
  return nacl.sign.keyPair.fromSeed(Uint8Array.from(seed)).publicKey;
}
