// Affiche le CID IPFS de la version servie, lu dans l'en-tête ETag de la page (aucun fichier ne peut
// contenir le CID du dossier qui le contient). Sans ETag exploitable, rien n'est affiché.

export async function showVersion(el) {
  if (!el) return;
  try {
    const res = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' });
    const cid = (res.headers.get('etag') || '').replace(/^W\//, '').replace(/"/g, '');
    if (!/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|baf[a-z2-7]{50,})$/.test(cid)) return;
    el.textContent = `Version IPFS ${cid.slice(0, 8)}…${cid.slice(-6)}`;
    el.title = `${cid} (cliquer pour copier)`;
    el.hidden = false;
    el.addEventListener('click', () => { navigator.clipboard?.writeText(cid).then(() => { el.textContent = 'CID copié'; }).catch(() => {}); });
  } catch { /* hors ligne ou HEAD refusé */ }
}
