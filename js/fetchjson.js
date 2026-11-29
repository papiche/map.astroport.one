// Chargement d'un JSON volumineux, avec progression et compression faite par nous.
//
// Le serveur qui publie la carte ne compresse pas les réponses (8,6 Mo pour g1.json, 3,0 Mo en gzip). On
// publie donc une copie « .gz » de chaque gros JSON (tool de déploiement) et on la décompresse dans le
// navigateur avec DecompressionStream. Si la copie compressée est absente ou illisible, ou si le navigateur ne
// sait pas décompresser, on retombe sur le JSON brut : rien ne casse, la page est juste plus lente.

const canGunzip = typeof DecompressionStream === 'function';

async function readWithProgress(res, onProgress, decode) {
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) {
    onProgress?.(1);
    return decode ? new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json() : res.json();
  }
  let received = 0;
  const counter = new TransformStream({
    transform(chunk, controller) {
      received += chunk.length;
      onProgress?.(Math.min(received / total, 1));
      controller.enqueue(chunk);
    },
  });
  const stream = res.body.pipeThrough(counter);
  return new Response(decode ? stream.pipeThrough(new DecompressionStream('gzip')) : stream).json();
}

/** JSON de `url` (ex. « ./g1.json »). onProgress(fraction 0..1) pendant le téléchargement. */
export async function fetchJSON(url, onProgress) {
  if (canGunzip) {
    try {
      const res = await fetch(`${url}.gz`);
      if (res.ok) {
        // Un serveur qui annonce déjà « Content-Encoding » a décompressé pour nous : on lit le JSON tel quel.
        const alreadyDecoded = Boolean(res.headers.get('content-encoding'));
        return await readWithProgress(res, onProgress, !alreadyDecoded);
      }
    } catch { /* copie compressée absente ou illisible : JSON brut ci-dessous */ }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Échec du chargement de ${url} (${res.status})`);
  return readWithProgress(res, onProgress, false);
}
