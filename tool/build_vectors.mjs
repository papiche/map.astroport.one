#!/usr/bin/env node
// Construit l'index vectoriel de la recherche sémantique : un vecteur par entrée de la carte,
// calculé avec multilingual-e5-small (le même modèle tourne dans le navigateur pour la requête).
//
// Usage : node tool/build_vectors.mjs [--help]
// Entrées : g1.json, models/Xenova/multilingual-e5-small (téléchargé si absent)
// Sorties : vectors.bin (int8, N x 384), vectors.ids.txt (id<TAB>empreinte du texte), vectors.meta.json
// Incrémental : un vecteur est réutilisé si l'empreinte de son texte n'a pas changé.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline as streamPipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 8).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

const MODEL = 'Xenova/multilingual-e5-small';
const DIM = 384;
const MODEL_DIR = join(ROOT, 'models', MODEL);
const FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json', 'onnx/model_quantized.onnx'];
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

async function ensureModel() {
  for (const f of FILES) {
    const dest = join(MODEL_DIR, f);
    if (existsSync(dest)) continue;
    mkdirSync(dirname(dest), { recursive: true });
    log(`Téléchargement ${MODEL}/${f}…`);
    const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/${f}`, { redirect: 'follow' });
    if (!res.ok) throw new Error(`${f} : HTTP ${res.status}`);
    await streamPipeline(Readable.fromWeb(res.body), createWriteStream(dest));
  }
}

const { normalizeG1 } = await import('../js/data.js');
const { entryText, PASSAGE_PREFIX } = await import('../js/embedtext.js');

function loadEntries() {
  const g1 = JSON.parse(readFileSync(join(ROOT, 'g1.json'), 'utf8'));
  return normalizeG1(g1);
}

const hash8 = (t) => createHash('sha1').update(t).digest('hex').slice(0, 8);

function loadPrevious() {
  const idsFile = join(ROOT, 'vectors.ids.txt');
  const binFile = join(ROOT, 'vectors.bin');
  const prev = new Map(); // id -> { hash, row }
  if (!existsSync(idsFile) || !existsSync(binFile)) return prev;
  const bin = readFileSync(binFile);
  const lines = readFileSync(idsFile, 'utf8').split('\n').filter(Boolean);
  if (bin.length !== lines.length * DIM) return prev;
  lines.forEach((l, i) => {
    const [id, h] = l.split('\t');
    prev.set(id, { hash: h, row: new Int8Array(bin.buffer, bin.byteOffset + i * DIM, DIM) });
  });
  return prev;
}

async function main() {
  await ensureModel();
  const seen = new Set();
  const all = loadEntries().map((e) => ({ id: e.id, text: entryText(e) })).filter((e) => e.text.length >= 2);
  // Quelques identifiants existent en double dans les sources : on garde la première occurrence
  // (les entrées en double partagent alors son vecteur côté navigateur).
  const entries = all.filter((e) => (seen.has(e.id) ? false : seen.add(e.id)));
  if (entries.length !== all.length) log(`${all.length - entries.length} identifiants en double ignorés`);
  const prev = loadPrevious();
  const todo = [];
  const rows = new Array(entries.length);
  entries.forEach((e, i) => {
    const h = hash8(e.text);
    const p = prev.get(e.id);
    if (p && p.hash === h) rows[i] = p.row; else todo.push({ i, text: e.text });
    e.hash = h;
  });
  log(`${entries.length} entrées indexables, ${entries.length - todo.length} vecteurs réutilisés, ${todo.length} à calculer`);

  if (todo.length) {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.localModelPath = join(ROOT, 'models');
    env.allowRemoteModels = false;
    log('Chargement du modèle…');
    const extractor = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
    // Tri par longueur : des lots homogènes évitent beaucoup de remplissage inutile
    todo.sort((a, b) => a.text.length - b.text.length);
    const BATCH = 32;
    const t0 = Date.now();
    for (let k = 0; k < todo.length; k += BATCH) {
      const batch = todo.slice(k, k + BATCH);
      const out = await extractor(batch.map((b) => PASSAGE_PREFIX + b.text), { pooling: 'mean', normalize: true });
      const data = out.data; // Float32Array [n * DIM]
      batch.forEach((b, j) => {
        const row = new Int8Array(DIM);
        for (let d = 0; d < DIM; d++) row[d] = Math.max(-127, Math.min(127, Math.round(data[j * DIM + d] * 127)));
        rows[b.i] = row;
      });
      if ((k / BATCH) % 20 === 0) log(`  ${Math.min(k + BATCH, todo.length)}/${todo.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    log(`Calcul terminé en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }

  const bin = Buffer.alloc(entries.length * DIM);
  rows.forEach((r, i) => bin.set(r, i * DIM));
  writeFileSync(join(ROOT, 'vectors.bin'), bin);
  writeFileSync(join(ROOT, 'vectors.ids.txt'), `${entries.map((e) => `${e.id}\t${e.hash}`).join('\n')}\n`);
  writeFileSync(join(ROOT, 'vectors.meta.json'), JSON.stringify({
    model: MODEL, dim: DIM, dtype: 'int8', scale: 127, count: entries.length,
    built: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  }));
  log(`Écrit vectors.bin (${(bin.length / 1e6).toFixed(1)} Mo), vectors.ids.txt, vectors.meta.json`);
}

main().catch((e) => { console.error(`ERREUR: ${e.message}`); process.exit(1); });
