// Recherche sémantique 100 % locale : multilingual-e5-small (ONNX 8 bits, WASM) dans le navigateur.
// Le modèle n'est chargé qu'à la première recherche sémantique (≈ 135 Mo, ensuite en cache du
// navigateur). Les vecteurs des entrées sont précalculés au déploiement (tool/build_vectors.mjs) ;
// le navigateur ne calcule que le vecteur de la requête et, pour la messagerie, ceux des messages
// déchiffrés (qui ne quittent jamais la page).

import { QUERY_PREFIX, PASSAGE_PREFIX } from './embedtext.js';

const MODEL = 'Xenova/multilingual-e5-small';
const DIM = 384;
const BASE = new URL('../', import.meta.url);

let extractor = null;
let loading = null;
let vectorIndex = null; // { rows: Int8Array, byId: Map<string, number> } ou false si absent

/** Charge le modèle (une seule fois). onProgress(fraction 0..1) pendant le téléchargement. */
export function ensureModel(onProgress) {
  if (extractor) return Promise.resolve(extractor);
  if (loading) return loading;
  loading = (async () => {
    const { pipeline, env } = await import('../vendor/transformers/transformers.min.js');
    // Le chargeur du tokenizer vérifie ses fichiers comme s'il interrogeait le Hub : on désigne
    // donc ce site comme « hôte distant » des modèles. Aucune requête ne part vers Hugging Face.
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    env.remoteHost = BASE.href;
    env.remotePathTemplate = 'models/{model}/';
    env.backends.onnx.wasm.wasmPaths = {
      mjs: new URL('vendor/transformers/ort-wasm-simd-threaded.asyncify.mjs', BASE).href,
      wasm: new URL('vendor/transformers/ort-wasm-simd-threaded.asyncify.wasm', BASE).href,
    };
    // Pas d'isolation inter-origines sur une passerelle IPFS : un seul fil WASM.
    env.backends.onnx.wasm.numThreads = 1;
    const files = new Map();
    extractor = await pipeline('feature-extraction', MODEL, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (p) => {
        if (p.status !== 'progress' || !p.total) return;
        files.set(p.file, { loaded: p.loaded, total: p.total });
        let loaded = 0; let total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        onProgress?.(total ? loaded / total : 0);
      },
    });
    return extractor;
  })().catch((err) => { loading = null; throw err; });
  return loading;
}

export const isModelReady = () => extractor !== null;

async function embed(texts, prefix) {
  const model = await ensureModel();
  const out = [];
  const BATCH = 16;
  for (let i = 0; i < texts.length; i += BATCH) {
    const chunk = texts.slice(i, i + BATCH).map((t) => prefix + t);
    const res = await model(chunk, { pooling: 'mean', normalize: true });
    for (let j = 0; j < chunk.length; j++) out.push(Float32Array.from(res.data.subarray(j * DIM, (j + 1) * DIM)));
    await new Promise((r) => setTimeout(r)); // laisse respirer l'interface entre deux lots
  }
  return out;
}

export async function embedQuery(text) {
  return (await embed([text], QUERY_PREFIX))[0];
}

/** Vecteurs de textes à comparer à une requête (documents, messages). */
export function embedPassages(texts) {
  return embed(texts, PASSAGE_PREFIX);
}

export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < DIM; i++) s += a[i] * b[i];
  return s;
}

/** Index vectoriel précalculé (vectors.bin) ; null s'il n'est pas publié. */
export async function loadVectorIndex() {
  if (vectorIndex !== null) return vectorIndex || null;
  try {
    const [meta, ids, bin] = await Promise.all([
      fetch(new URL('vectors.meta.json', BASE)).then((r) => { if (!r.ok) throw new Error('meta'); return r.json(); }),
      fetch(new URL('vectors.ids.txt', BASE)).then((r) => { if (!r.ok) throw new Error('ids'); return r.text(); }),
      fetch(new URL('vectors.bin', BASE)).then((r) => { if (!r.ok) throw new Error('bin'); return r.arrayBuffer(); }),
    ]);
    if (meta.model !== MODEL || meta.dim !== DIM) throw new Error('modèle différent');
    const rows = new Int8Array(bin);
    const byId = new Map();
    ids.split('\n').filter(Boolean).forEach((l, i) => byId.set(l.split('\t')[0], i));
    if (rows.length !== byId.size * DIM) throw new Error('index incohérent');
    vectorIndex = { rows, byId, scale: meta.scale };
  } catch (err) {
    console.warn('Index vectoriel indisponible :', err.message);
    vectorIndex = false;
  }
  return vectorIndex || null;
}

/**
 * Classe `entries` par similarité avec le vecteur de requête. Les entrées sans vecteur reçoivent
 * un score nul (elles ne sortent que par `bonus`, l'ensemble des entrées qui contiennent les mots).
 * Retourne [{ entry, score }] trié par score décroissant.
 */
export function rankEntries(qvec, entries, bonus = null) {
  const idx = vectorIndex;
  const scored = [];
  for (const entry of entries) {
    let score = 0;
    const row = idx ? idx.byId.get(entry.id) : undefined;
    if (row !== undefined) {
      let s = 0;
      const base = row * DIM;
      for (let d = 0; d < DIM; d++) s += idx.rows[base + d] * qvec[d];
      score = s / idx.scale;
    }
    if (bonus && bonus.has(entry)) score += 0.08;
    scored.push({ entry, score });
  }
  return scored.sort((a, b) => b.score - a.score);
}
