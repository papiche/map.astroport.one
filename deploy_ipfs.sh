#!/bin/bash
## deploy_ipfs.sh : publie G1v1map sur IPFS puis met à jour le DNSLink map.astroport.one
set -euo pipefail

cd "$(dirname "$0")"
HERE="$(pwd)"

OVH_ZONE="${OVH_ZONE:-astroport.one}"
DNSLINK_SUB="${DNSLINK_SUB:-map}"
# DNSLink : le plugin astroportd « dnslink » (commande ovh-me) publie le TXT _dnslink et crée le CNAME du nom.
OVH_ME="${OVH_ME:-$(command -v ovh-me 2>/dev/null || true)}"
LOG_FILE="${LOG_FILE:-$HERE/deploy_ipfs.log}"
SITE_FILES=(index.html activites.html assets LICENSE README.md g1.json timeline.json collective.json css js vendor models vectors.bin vectors.ids.txt vectors.meta.json)
# Annuaires de stations astroportd (GET /api/v1/stations), séparés par des espaces
STATION_SEEDS="${STATION_SEEDS:-https://qo-op.com https://relay.qo-op.com}"
# Passerelles Kubo (chemins /ipfs/<CID>/<fichier>) à remplir en plus des stations de l'annuaire, séparées par des espaces.
# Une station astroportd ne sert que /ipfs/<cid> (un blob seul) : ses sous-chemins passent par un Kubo derrière un nginx.
IPFS_GATEWAYS="${IPFS_GATEWAYS-https://u.guenoel.fr https://relay.guenoel.fr https://alien.copylaradio.com}"
CONNECT_TIMEOUT="${CONNECT_TIMEOUT:-8}"
PROPAGATE_TIMEOUT="${PROPAGATE_TIMEOUT:-180}"
STATION_TIMEOUT="${STATION_TIMEOUT:-900}"
DNS=true
PROPAGATE=true
HOST=true
FORCE_DNS=false
REFRESH=true
VECTORS=true
TIMELINE=true
COLLECTIVE=true
STAGE_DIR=
SERVED=-1
VERBOSE=false

usage() {
    cat <<EOF
Usage: $0 [OPTIONS]

Publie G1v1map : copie propre des fichiers du site, ipfs add (épinglé), puis
mise à jour de _dnslink.${DNSLINK_SUB}.${OVH_ZONE} avec le nouveau CID.
Sans option, le déploiement complet est lancé.

Options:
  --no-dns       ipfs add seulement, sans toucher au DNS (essai / aperçu local)
  --dry-run      alias de --no-dns
  --no-host      ne pas vérifier/créer le CNAME du sous-domaine (voir ci-dessous)
  --no-refresh   ne pas mettre à jour g1.json avec les données en ligne avant la publication
  --stage DIR    écrit la copie propre (celle qui serait publiée) dans DIR puis s'arrête : aperçu local, sans ipfs
  --no-collective ne pas relire la progression du collectif sur Open Collective (collective.json)
  --no-timeline  ne pas reconstruire la chronologie du mode play (timeline.json)
  --no-vectors   ne pas reconstruire l'index vectoriel de la recherche sémantique
  --force-dns    met à jour le DNSLink même si aucune station ne sert le nouveau CID
  --no-propagate ne pas demander le CID aux passerelles des stations de la constellation
  -v, --verbose  affiche aussi le détail des sorties de ipfs et d'OVH
  -h, --help     affiche cette aide
  --deploy       accepté pour compatibilité (c'est déjà le comportement par défaut)

Variables d'environnement:
  OVH_ZONE       zone DNS               (défaut: astroport.one, actuel: ${OVH_ZONE})
  DNSLINK_SUB    sous-domaine DNSLink   (défaut: map, actuel: ${DNSLINK_SUB})
  OVH_ME         commande ovh-me du plugin dnslink (actuel: ${OVH_ME:-absente})
  OVH_COOP       coopérative dont on utilise la clé OVH (si la station en a plusieurs)
  LOG_FILE       fichier de journal     (actuel: ${LOG_FILE})
  STATION_SEEDS  stations dont on lit l'annuaire /api/v1/stations (actuel: ${STATION_SEEDS})
  IPFS_GATEWAYS  passerelles Kubo remplies en plus (actuel: ${IPFS_GATEWAYS:-aucune})
  CONNECT_TIMEOUT    délai de connexion curl, en s            (actuel: ${CONNECT_TIMEOUT})
  PROPAGATE_TIMEOUT  délai max d'une requête curl, en s       (actuel: ${PROPAGATE_TIMEOUT})
  STATION_TIMEOUT    délai max total par station, en s        (actuel: ${STATION_TIMEOUT})

Fichiers publiés: ${SITE_FILES[*]}

Données: avant la copie, tool/refresh_data.mjs met g1.json à jour avec les données en ligne
(profils Cesium+ modifiés, statut de membre v2 actuel lu sur l'indexeur Squid, adresse v2 des
nouveaux profils) et écrit un fichier allégé. Le navigateur n'a plus à le faire. En cas
d'échec réseau, l'ancien fichier est conservé (avertissement). --no-refresh saute l'étape.

Collectif: tool/build_collective.mjs lit sur Open Collective les contributions récurrentes actives et en
déduit combien de membres « à 5 €/mois » manquent pour ouvrir le serveur Ẑen (collective.json, objectif et
montant réglables : OC_GOAL, OC_PER_MEMBER). En cas d'échec, l'ancien fichier est conservé. --no-collective
saute l'étape.

Chronologie: tool/build_timeline.mjs lit sur l'indexeur Squid la date de création de chaque compte
et ses périodes d'adhésion, et écrit timeline.json pour le mode play de la carte. En cas d'échec,
l'ancien fichier est conservé. --no-timeline saute l'étape.

Recherche sémantique: ensuite tool/build_vectors.mjs calcule un vecteur par entrée avec
multilingual-e5-small (incrémental : seuls les textes modifiés sont recalculés) et publie
vectors.bin, vectors.ids.txt, vectors.meta.json ainsi que le modèle (models/, ~135 Mo,
identique d'un déploiement à l'autre donc non retransféré). Le navigateur ne charge le
modèle qu'à la première recherche sémantique. --no-vectors saute l'étape.

Propagation: le CID n'est pas joignable depuis les passerelles publiques (ipfs.io),
seules les stations de la constellation le servent. Après l'ipfs add, le script lit
l'annuaire /api/v1/stations de \$STATION_SEEDS, relève l'adresse de chaque station astroportd et
demande chaque fichier du site à travers sa passerelle /ipfs/, ainsi qu'aux passerelles Kubo de
\$IPFS_GATEWAYS (une station astroportd seule ne sert pas les sous-chemins /ipfs/<CID>/<fichier> :
elle est alors signalée « sans passerelle » et ignorée). Chaque passerelle va alors chercher
les blocs sur ce nœud, la nouvelle version est donc disponible sur toute la
constellation. Les stations sont interrogées en parallèle, un échec n'arrête pas
le déploiement (avertissement dans le journal). Si aucune station ne sert le nouveau
CID, le DNSLink n'est pas modifié (l'ancienne version reste en ligne) et le script
s'arrête en erreur, sauf avec --force-dns. Une station qui ne répond pas ou répond
par une erreur 5xx à une requête est abandonnée sans tester les autres
fichiers. URL interrogées: <station>/ipfs/<CID>/<fichier>, un par fichier du site.

Identifiants OVH: lus dans Nostr (Kind 30800) par le plugin dnslink (commande ovh-me ;
installation : ~/.zen/astroportd-plugins/install-plugins.sh dnslink). Rien n'est stocké dans ce dépôt, rien n'est journalisé.

CNAME: un TXT explicite _dnslink.<sub> fait de <sub> un nom existant, le joker
*.<zone> ne le couvre plus et <sub>.<zone> cesse de résoudre. Après la mise à jour
du DNSLink, le script appelle « ovh-me host <sub> » : le plugin crée un CNAME <sub> -> <zone>
sauf s'il existe déjà un enregistrement A, AAAA ou CNAME de ce nom. Idempotent.
--no-host désactive l'étape.

TTL: le plugin écrit le TXT avec un TTL de 0 : une nouvelle version est visible tout de suite.

Journal: chaque exécution est ajoutée à ${LOG_FILE}.
Codes de sortie: 0 succès, 1 erreur (voir le journal).

Exemples:
  $0                 # publie sur https://${DNSLINK_SUB}.${OVH_ZONE}
  $0 --no-dns        # CID seulement
  DNSLINK_SUB=carte $0
EOF
}

while [ $# -gt 0 ]; do
    arg=$1
    case $arg in
        --no-dns|--dry-run) DNS=false ;;
        -v|--verbose) VERBOSE=true ;;
        --no-host) HOST=false ;;
        --no-refresh) REFRESH=false ;;
        --no-vectors) VECTORS=false ;;
        --no-timeline) TIMELINE=false ;;
        --no-collective) COLLECTIVE=false ;;
        --stage) STAGE_DIR="${2:?--stage demande un dossier}"; shift ;;
        --force-dns) FORCE_DNS=true ;;
        --no-propagate) PROPAGATE=false ;;
        --deploy) ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Option inconnue: $arg" >&2; echo >&2; usage >&2; exit 1 ;;
    esac
    shift
done

log() { # niveau message
    local line
    line="$(date '+%Y-%m-%d %H:%M:%S') [$1] $2"
    echo "$line"
    echo "$line" >> "$LOG_FILE"
}
die() { log ERROR "$1"; log ERROR "Déploiement interrompu (journal: $LOG_FILE)"; exit 1; }
# Sortie d'une commande : toujours dans le journal, à l'écran seulement avec -v
detail() { while IFS= read -r l; do echo "    $l" >> "$LOG_FILE"; $VERBOSE && echo "    $l"; done; return 0; }

trap 'die "Erreur à la ligne $LINENO"' ERR
STAGE=""
trap '[ -n "$STAGE" ] && rm -rf "$STAGE"' EXIT

# Demande chaque fichier du CID à la passerelle /ipfs/ de chaque station astroportd : la station
# récupère les blocs sur ce nœud et les garde en cache. Les stations viennent de l'annuaire
# `GET /api/v1/stations` (balises 30850) lu sur STATION_SEEDS. Parallèle par station.
propagate() {
    local cid="$1" files gws=() names=() seed rows url host
    command -v curl >/dev/null || { log WARN "Propagation ignorée: curl introuvable"; return 0; }
    files=$(cd "$STAGE" && find . -type f | sed 's|^\./||' | sort)

    rows=""
    for seed in $STATION_SEEDS; do
        rows+=$(curl -sfL --connect-timeout "$CONNECT_TIMEOUT" --max-time 20 "${seed%/}/api/v1/stations" 2>/dev/null \
            | python3 -I -c '
import json, re, sys
try: d = json.load(sys.stdin)
except Exception: sys.exit(0)
for s in d.get("stations", []):
    u = s.get("url") or ""
    if re.match(r"^https://[\w.-]+(:\d+)?/?$", u) and not re.search(r"localhost|127\.0\.0\.1|0\.0\.0\.0", u):
        print(u.rstrip("/") + "\x1f" + (s.get("name") or s.get("station") or u))
' 2>/dev/null || true)$'\n'
    done
    while IFS=$'\x1f' read -r url host; do
        [ -n "$url" ] || continue
        case " ${gws[*]} " in *" $url "*) continue ;; esac
        gws+=("$url"); names+=("$host")
    done < <(printf '%s' "$rows" | sort -u)
    for url in $IPFS_GATEWAYS; do
        url="${url%/}"
        case " ${gws[*]} " in *" $url "*) continue ;; esac
        gws+=("$url"); names+=("${url#https://} (Kubo)")
    done
    [ "${#gws[@]}" -gt 0 ] || { log WARN "Propagation: aucune station dans l'annuaire de: $STATION_SEEDS"; return 0; }
    log INFO "Propagation vers ${#gws[@]} station(s) (connexion ${CONNECT_TIMEOUT} s, requête ${PROPAGATE_TIMEOUT} s, station ${STATION_TIMEOUT} s):"
    for i in "${!gws[@]}"; do log INFO "  ${names[$i]}: ${gws[$i]}/ipfs/$cid/<fichier> ($(printf '%s\n' "$files" | wc -l) fichiers)"; done

    local tmp i total
    tmp=$(mktemp -d); total=$(printf '%s\n' "$files" | wc -l)
    for i in "${!gws[@]}"; do
        (
            ok=0; t0=$SECONDS; fail=""
            while IFS= read -r path; do
                if [ $((SECONDS - t0)) -ge "$STATION_TIMEOUT" ]; then fail="$fail délai-station-dépassé"; break; fi
                code=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout "$CONNECT_TIMEOUT" \
                    --max-time "$PROPAGATE_TIMEOUT" "${gws[$i]}/ipfs/$cid/$path" || true)
                if [ "$code" = "200" ]; then
                    ok=$((ok + 1))
                elif [ "$code" = "404" ] && [ "$ok" -eq 0 ] && [ "$path" = "$(printf '%s\n' "$files" | head -1)" ]; then
                    # Dès le premier fichier : cette adresse n'a pas de passerelle /ipfs/<CID>/<chemin> (astroportd seul, sans Kubo devant).
                    fail="sans-passerelle"; break
                else
                    fail="$fail $path($code)"
                    # 000 (pas de réponse) ou 5xx (passerelle en erreur) : inutile d'insister sur les autres fichiers
                    case "$code" in 000|5??) fail="$fail station-en-échec"; break ;; esac
                fi
            done <<< "$files"
            echo "$ok|$((SECONDS - t0))|$fail" > "$tmp/$i"
        ) &
    done
    wait

    local good=0 res okn secs bad
    for i in "${!gws[@]}"; do
        IFS='|' read -r okn secs bad < "$tmp/$i"
        if [ "$okn" -eq "$total" ]; then
            log INFO "  ${names[$i]} (${gws[$i]}): $okn/$total fichiers servis en ${secs} s"; good=$((good + 1))
        elif [ "$bad" = "sans-passerelle" ]; then
            log INFO "  ${names[$i]} (${gws[$i]}): pas de passerelle /ipfs/<CID>/<fichier> ici (astroportd sans Kubo devant), ignorée"
        else
            log WARN "  ${names[$i]} (${gws[$i]}): $okn/$total fichiers, manquants:${bad:- ?}"
        fi
    done
    rm -rf "$tmp"
    SERVED=$good
    log INFO "Propagation: $good/${#gws[@]} passerelle(s) sert la nouvelle version"
}

# Crée le CNAME <sub>.<zone> -> <zone> s'il manque (plugin dnslink : ovh-me host). Le TTL est celui d'ovh-me (0 : visible tout de suite).
ensure_host() {
    local ME_ARGS=(); [ -z "${OVH_COOP:-}" ] || ME_ARGS=(--coop "$OVH_COOP")
    "$OVH_ME" ${ME_ARGS[@]+"${ME_ARGS[@]}"} host "$DNSLINK_SUB" 2>&1 | tee >(detail) | while IFS= read -r l; do log INFO "ovh-me: $l"; done
    [ "${PIPESTATUS[0]}" -eq 0 ] || log WARN "CNAME $DNSLINK_SUB.$OVH_ZONE non vérifié (voir $LOG_FILE, -v)"
}

START=$SECONDS
log INFO "=== Déploiement G1v1map (dns=$DNS, zone=$OVH_ZONE, sub=$DNSLINK_SUB) ==="

command -v ipfs >/dev/null || die "ipfs introuvable dans le PATH"
ipfs id >/dev/null 2>&1 || die "le démon ipfs ne répond pas (ipfs daemon lancé ?)"
for f in index.html g1.json css js vendor; do [ -e "$f" ] || die "fichier manquant: $f"; done
log INFO "Contrôles préalables OK (ipfs $(ipfs --version | awk '{print $3}'))"

if [ "$REFRESH" = true ]; then
    T=$SECONDS
    if command -v node >/dev/null && [ -f tool/refresh_data.mjs ]; then
        if node tool/refresh_data.mjs 2>&1 | tee >(detail) | grep -E "Profils mis à jour|Taille|ERREUR" | while IFS= read -r l; do log INFO "données: $l"; done \
            && [ "${PIPESTATUS[0]}" -eq 0 ]; then
            log INFO "Données rafraîchies en $((SECONDS - T)) s"
        else
            log WARN "Rafraîchissement des données échoué : g1.json inchangé (voir $LOG_FILE, -v)"
        fi
    else
        log WARN "Rafraîchissement ignoré (node ou tool/refresh_data.mjs introuvable)"
    fi
else
    log WARN "Données non rafraîchies (--no-refresh)"
fi

if [ "$COLLECTIVE" = true ]; then
    if command -v node >/dev/null && [ -f tool/build_collective.mjs ]; then
        if node tool/build_collective.mjs 2>&1 | tee >(detail) | grep -E "contributeurs|ERREUR" | while IFS= read -r l; do log INFO "collectif: $l"; done \
            && [ "${PIPESTATUS[0]}" -eq 0 ]; then :; else
            log WARN "Progression du collectif non mise à jour : collective.json inchangé (voir $LOG_FILE, -v)"
        fi
    else
        log WARN "Collectif ignoré (node ou tool/build_collective.mjs introuvable)"
    fi
else
    log WARN "Progression du collectif non relue (--no-collective)"
fi

if [ "$TIMELINE" = true ]; then
    T=$SECONDS
    if command -v node >/dev/null && [ -f tool/build_timeline.mjs ]; then
        if node tool/build_timeline.mjs 2>&1 | tee >(detail) | grep -E "comptes datés|Écrit|ERREUR" | while IFS= read -r l; do log INFO "chronologie: $l"; done \
            && [ "${PIPESTATUS[0]}" -eq 0 ]; then
            log INFO "Chronologie prête en $((SECONDS - T)) s"
        else
            log WARN "Chronologie échouée : timeline.json inchangé (voir $LOG_FILE, -v)"
        fi
    else
        log WARN "Chronologie ignorée (node ou tool/build_timeline.mjs introuvable)"
    fi
else
    log WARN "Chronologie non reconstruite (--no-timeline)"
fi

if [ "$VECTORS" = true ]; then
    T=$SECONDS
    if command -v node >/dev/null && [ -f tool/build_vectors.mjs ]; then
        if [ ! -d tool/node_modules/@huggingface ]; then
            log INFO "Installation des dépendances de tool/ (npm install)"
            (cd tool && npm install --silent 2>&1 | detail) || log WARN "npm install a échoué"
        fi
        if node tool/build_vectors.mjs 2>&1 | tee >(detail) | grep -E "réutilisés|Écrit vectors|ERREUR|en double" | while IFS= read -r l; do log INFO "vecteurs: $l"; done \
            && [ "${PIPESTATUS[0]}" -eq 0 ]; then
            log INFO "Index vectoriel prêt en $((SECONDS - T)) s"
        else
            log WARN "Construction des vecteurs échouée : la recherche sémantique peut être incomplète (voir $LOG_FILE, -v)"
        fi
    else
        log WARN "Vecteurs ignorés (node ou tool/build_vectors.mjs introuvable)"
    fi
else
    log WARN "Index vectoriel non reconstruit (--no-vectors)"
fi

STAGE="$(mktemp -d)"
for f in "${SITE_FILES[@]}"; do [ -e "$f" ] && cp -r "$f" "$STAGE/" || log WARN "absent, non publié: $f"; done
# Copies compressées des gros JSON : le serveur ne compresse pas, le navigateur décompresse (js/fetchjson.js).
# -n : pas de nom ni d'horodatage dans l'en-tête gzip, donc un CID identique tant que le contenu l'est.
for f in g1.json timeline.json; do
    [ -f "$STAGE/$f" ] || continue
    gzip -9 -n -c "$STAGE/$f" > "$STAGE/$f.gz"
    log INFO "Compression de $f : $(stat -c%s "$STAGE/$f") -> $(stat -c%s "$STAGE/$f.gz") octets"
done

# Le README publié cite le CID de la version précédente : un fichier ne peut pas contenir le CID du dossier
# qui le contient. La version courante se lit dans l'en-tête ETag de la page (pied de page de la carte).
prev_cid=$(grep -o 'CID: Qm[A-Za-z0-9]*' "$LOG_FILE" 2>/dev/null | tail -1 | cut -d' ' -f2)
if [ -n "$prev_cid" ] && [ -f "$STAGE/README.md" ]; then
    sed -i "s|<!--cid-->.*<!--/cid-->|<!--cid-->\`$prev_cid\`<!--/cid-->|" "$STAGE/README.md"
    log INFO "README: CID de la version précédente: $prev_cid"
fi

# Code source complet publié avec le site (AGPL-3.0, article 13) : outils de construction et script de publication
mkdir -p "$STAGE/source/tool"
cp tool/*.mjs tool/package.json "$STAGE/source/tool/" 2>/dev/null || true
cp deploy_ipfs.sh "$STAGE/source/" 2>/dev/null || true

log INFO "Copie propre: $(find "$STAGE" -type f | wc -l) fichiers, $(du -sh "$STAGE" | cut -f1)"

if [ -n "$STAGE_DIR" ]; then
    rm -rf "$STAGE_DIR"; mkdir -p "$STAGE_DIR"; cp -r "$STAGE"/. "$STAGE_DIR"/
    log INFO "Copie propre écrite dans $STAGE_DIR (--stage) : ipfs add et DNS non exécutés"
    exit 0
fi

T=$SECONDS
CID=$(ipfs add -r -q --pin "$STAGE" | tee >(detail) | tail -1)
[ -n "$CID" ] || die "ipfs add n'a retourné aucun CID"
log INFO "ipfs add OK en $((SECONDS - T)) s, CID: $CID"
log INFO "Aperçu local: http://127.0.0.1:8080/ipfs/$CID/"

if [ "$PROPAGATE" = true ]; then propagate "$CID"; else log WARN "Propagation désactivée (--no-propagate)"; fi

if [ "$SERVED" -eq 0 ] && [ "$DNS" = true ] && [ "$FORCE_DNS" = false ]; then
    die "Aucune station ne sert le CID $CID : DNSLink inchangé (relancer plus tard, ou --force-dns)"
fi

if [ "$DNS" = false ]; then
    log WARN "DNS non modifié (--no-dns). Pour publier: $0"
    log INFO "=== Terminé en $((SECONDS - START)) s ==="
    exit 0
fi

[ -n "$OVH_ME" ] || die "ovh-me introuvable : installez le plugin (~/.zen/astroportd-plugins/install-plugins.sh dnslink), puis relancez (à la main : ovh-me upsert $DNSLINK_SUB $CID)"
log INFO "DNSLink: _dnslink.$DNSLINK_SUB.$OVH_ZONE -> /ipfs/$CID (plugin dnslink : ovh-me)"
T=$SECONDS
ME_ARGS=(); [ -z "${OVH_COOP:-}" ] || ME_ARGS=(--coop "$OVH_COOP")
"$OVH_ME" ${ME_ARGS[@]+"${ME_ARGS[@]}"} upsert "$DNSLINK_SUB" "$CID" 2>&1 | tee >(detail) | while IFS= read -r l; do log INFO "ovh-me: $l"; done
[ "${PIPESTATUS[0]}" -eq 0 ] || die "ovh-me a échoué (voir $LOG_FILE, relancer avec -v ; plusieurs coopératives : OVH_COOP=NOM)"
log INFO "Mise à jour OVH en $((SECONDS - T)) s"
if [ "$HOST" = true ]; then ensure_host; else log WARN "CNAME non vérifié (--no-host)"; fi

NS=$(dig +short NS "$OVH_ZONE" | head -1 || true)
if [ -n "$NS" ]; then
    SEEN=$(dig +short TXT "_dnslink.$DNSLINK_SUB.$OVH_ZONE" "@$NS" | tr -d '"' || true)
    if [ "$SEEN" = "dnslink=/ipfs/$CID" ]; then
        log INFO "Serveur de noms $NS: enregistrement confirmé"
    else
        log WARN "Serveur de noms $NS: réponse '$SEEN' (propagation en cours ?)"
    fi
else
    log WARN "Vérification DNS ignorée (dig ou NS indisponible)"
fi

log INFO "Accessible: https://$DNSLINK_SUB.$OVH_ZONE (après expiration des caches DNS)"
log INFO "Le CID n'est servi que par les passerelles des stations de la constellation (pas ipfs.io)"
log INFO "=== Terminé en $((SECONDS - START)) s ==="
