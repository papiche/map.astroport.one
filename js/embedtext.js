// Texte envoyé au modèle d'embedding pour une entrée de la carte. Partagé entre le script de
// construction des vecteurs (Node) et le navigateur : les deux doivent produire le même texte.
// multilingual-e5 attend le préfixe « passage: » côté documents et « query: » côté requêtes.

export const PASSAGE_PREFIX = 'passage: ';
export const QUERY_PREFIX = 'query: ';
const MAX_CHARS = 1200; // ~300 tokens, au-delà le modèle tronque de toute façon

export function entryText(e) {
  const bits = [e.title, e.city, e.category, e.description, ...(e.tags || [])]
    .map((v) => (v == null ? '' : String(v).trim()))
    .filter(Boolean);
  // Le même mot (titre = ville) ne doit pas compter deux fois
  const uniq = bits.filter((v, i) => bits.indexOf(v) === i);
  return uniq.join('. ').slice(0, MAX_CHARS);
}
