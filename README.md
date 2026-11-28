# Carte Ğ1 (G1v1map)

La carte des membres de la monnaie libre Ğ1 et des stations Astroport.ONE, publiée par le **Ğ1FabLab**.
C'est une application web **100 % statique** (aucun serveur applicatif) : le navigateur fait tout, et le
site est publié sur **IPFS** avec un nom DNS (`map.astroport.one`).

> **État : chantier ouvert.** Les données évoluent vite, certaines fonctions sont jeunes (voir
> [Limites connues](#limites-connues)). Le Ğ1FabLab prépare en parallèle un réseau social auto-hébergé
> chez ses membres : [coracle.copylaradio.com](https://coracle.copylaradio.com) (en préparation).

Liens : [g1sms.fr](https://g1sms.fr) (le Ğ1FabLab) · [Open Collective](https://opencollective.com/monnaie-libre)
(rejoindre le collectif) · page [`activites.html`](activites.html) (les activités du Ğ1FabLab).

---

## Parcours du visiteur et conversion

La page est faite pour être partagée : un nouveau visiteur doit comprendre en cinq secondes de quoi il s'agit et savoir
quoi faire.

- **Carte de lancement** (`#welcome`) : affichée à la première visite, avant même l'arrivée des données. Un titre
  (« Possédons et utilisons en commun »), trois piliers (**Ẑen · opex** ce que nous utilisons en commun, **ẐEN · capex**
  ce que nous possédons en commun, **AGPL-3.0** un bien commun numérique), le compteur de places restantes, un appel à
  l'action principal (**Embarquer · tous les dons comptent**) et un secondaire (**Comprendre UPlanet ẐEN**), puis Partager et
  Explorer la carte. Elle se ferme (croix, bouton, Échap), la fermeture est mémorisée, et le bouton « Le projet » la
  rouvre. Le texte est versionné (`WELCOME_VERSION`) : changer la version la réaffiche à tous.
- **Signet** : ruban en haut de la carte, toujours visible, avec les places restantes.
- **Commutateur** : « Membres Ğ1 » / « CoeurBox Astroport.ONE », un vrai commutateur à curseur animé
  (turquoise, puis rose), utilisable au clavier (flèches gauche et droite).
- **Mobile** : bouton « Chercher » étiqueté qui ouvre le tiroir des filtres, croix de fermeture, légende compacte,
  zoom au pincement ; choisir une fiche referme le tiroir.
- **Filtres** : l'essentiel est visible (recherche, sources, membres actuels), le reste est replié sous « Plus de
  filtres » avec un badge du nombre de filtres actifs. Un état vide explique quoi faire et propose de réinitialiser.
- **Partage** : bouton Partager (menu natif sur mobile, sinon copie du texte et du lien officiel
  `https://map.astroport.one/`, jamais une passerelle IPFS), balises Open Graph et Twitter avec une image
  (`assets/share.png`, 1200 × 630), adresse canonique. Les liens vers Open Collective portent `utm_source=map.astroport.one`
  pour que le collectif voie d'où viennent les contributions.
- **Fiche CoeurBox** : un seul appel à l'action, **MULTIPASS**, vers la page d'inscription de la station
  (`/register` pour une station astroportd, `/g1` pour un UPassport historique), avec le rappel que le courriel n'est que
  le marqueur de la clé publique. Une station sans place libre l'annonce au lieu de proposer l'inscription.
- **Près de moi** : le bouton « 📍 Près de moi » du mode CoeurBox demande la position du navigateur, classe les stations par
  distance (en km) et cadre les trois plus proches. La position reste dans le navigateur : elle n'est ni envoyée ni mémorisée.
- **Page des activités** (`activites.html`) : page d'atterrissage complète : économie Ẑen et ẐEN, règles du jeu
  (AGPL, clé publique d'abord, réseau N² fractal), activités, parcours, façons de rejoindre.

### Performance

Le serveur qui publie la carte **ne compresse pas** : 13 Mo à télécharger avant de pouvoir utiliser la page (13,6 s en
4G, 67 s en 3G). Trois corrections :

1. Les gros JSON sont publiés avec une copie `.gz` (`deploy_ipfs.sh`), décompressée dans le navigateur
   (`js/fetchjson.js`, `DecompressionStream`) ; sans cette copie ou sans cette API, le JSON brut est utilisé.
2. Chargement des membres avec une progression visible, la carte étant déjà là.
3. Attente non bloquante : une pastille de progression au-dessus d'une carte déjà utilisable, au lieu d'un écran plein.

Résultat mesuré (réseau mobile simulé) : **5,4 s en 4G et 22 s en 3G**, pour 4,1 Mo transférés. Activer gzip ou brotli sur
le proxy ferait gagner encore (g1.json : 8,6 Mo, 3,0 Mo en gzip).

### Accessibilité

Aucune violation WCAG A et AA détectée par axe-core sur la carte (bureau et mobile) : repères de page, panneau de détail
inerte tant qu'il est fermé, cibles tactiles de 44 px, `prefers-reduced-motion` respecté, focus visible.

---

## Ce que fait la carte

| Fonction | Où | Comment ça marche |
|---|---|---|
| **Carte et regroupements** | `js/map.js` | Leaflet + markercluster. Fond OpenStreetMap assombri par un filtre CSS. Les marqueurs se regroupent quand ils sont proches. |
| **Couleurs et légende** | `js/map.js`, `index.html` | Deux familles de membres : **violet** = membre actuel de la toile de confiance Duniter v2 (`member_v2`), **turquoise** = autre profil Ğ1. Un regroupement prend la couleur de la famille majoritaire. Une légende est affichée en bas de la carte. |
| **Mode CoeurBox Astroport.ONE (stations)** | `js/stations.js`, `js/app.js` | Le commutateur « Membres Ğ1 / ♥BOX Astroport.ONE » change le contenu de la carte : stations de chaque **UPlanet** (découvertes par leurs balises sur le relai ORIGIN), y compris celles sans adresse web (maillage P2P), **ZEN Cards** géolocalisées, **MULTIPASS** rattachés à leur station. Voir [Stations Astroport.ONE](#stations-astroportone). |
| **Compteur du collectif** | `js/collective.js`, `tool/build_collective.mjs` | Nombre de membres (contributeurs, tous dons) qui restent à embarquer pour ouvrir le serveur de production : sur le signet, dans le panneau des serveurs et sur la page des activités. Voir [Compteur du collectif](#compteur-du-collectif). |
| **Mode play : frise chronologique** | `js/timeline.js`, `tool/build_timeline.mjs` | Le bouton Play rejoue **l'histoire des comptes** : un compte s'allume (brille un instant) à la date où il entre dans la toile de confiance et s'éteint (s'estompe) quand il en sort. Frise de mars 2017 à aujourd'hui, curseur manuel, vitesse réglable, pause, retour à la carte normale avec ✕. Voir [Frise chronologique](#frise-chronologique). |
| **Recherche par mots** | `js/search.js` | Texte normalisé (minuscules, sans accents), plusieurs mots = ET logique, sur nom, ville, adresse, description, catégorie, tags et contacts. |
| **Recherche par le sens** | `js/semantic.js`, `tool/build_vectors.mjs` | Modèle `multilingual-e5-small` exécuté **dans le navigateur**. « cours de guitare » ou « apiculteur » trouvent des profils sans ces mots. Voir [Recherche sémantique](#recherche-sémantique). |
| **Filtre « membres Duniter v2 actuels »** | `tool/refresh_data.mjs`, champ `member_v2` | Le statut est lu sur l'indexeur Squid **au déploiement** et stocké dans `g1.json`. Le navigateur n'a rien à interroger. |
| **Filtre « Joignable par »** | `js/channels.js`, `js/app.js` | Une case par type de contact réellement présent (email, téléphone, Telegram, Signal, Matrix, WhatsApp, forums, réseaux, web…) avec son effectif. Le type est normalisé et **déduit de la valeur** quand il manque. |
| **Boutons de contact** | `js/channels.js` | Dans la fiche : message Cesium+, canaux de messagerie déclarés (lien `mailto:`, `tel:`, `t.me`, `wa.me`, `matrix.to`, message privé sur les forums Discourse…), carte postale. Seuls les liens `http(s)`, `mailto`, `tel`, `xmpp` sont cliquables. |
| **Messagerie Cesium+** | `js/messaging.js`, `js/messages-ui.js` | Envoi et lecture de messages privés chiffrés, compatibles Cesium v1 / jaklis / Ğecko. Voir [Messagerie](#messagerie-cesium). |
| **Recherche dans les messages** | `js/messages-ui.js` | Même modèle que la recherche de profils, appliqué aux messages **déjà déchiffrés dans la page**. |
| **Carte postale à imprimer** | `js/postcard.js` | Une feuille A4 à plier en deux : photo dessus, adresse validée au dos, QR code. Voir [Carte postale](#carte-postale). |
| **Synchronisation en direct** | `js/live.js` | Au chargement puis toutes les 5 minutes, lit sur Cesium+ les profils modifiés depuis la date de `g1.json` (en pratique très peu après un déploiement). |
| **Page des activités** | `activites.html` | Présente le Ğ1FabLab et invite à rejoindre le collectif. S'imprime en 2 pages. |

---

## Arborescence

```
index.html            la carte
activites.html        page de présentation du Ğ1FabLab (autonome, imprimable)
g1.json               membres Ğ1 (profils Cesium+, statut de membre v2)   ← généré
vectors.bin           vecteurs int8 des entrées (recherche sémantique)    ← généré
vectors.ids.txt       identifiant + empreinte du texte de chaque vecteur  ← généré
vectors.meta.json     modèle, dimension, échelle, date                    ← généré
timeline.json         périodes d'adhésion de chaque compte (mode play)    ← généré
collective.json       progression du collectif Open Collective            ← généré
assets/share.png      image de partage (Open Graph, Twitter)
LICENSE               GNU Affero GPL v3
source/               code des outils et du script de publication (AGPL, article 13) ← copié au déploiement
models/               modèle multilingual-e5-small (ONNX 8 bits, ~130 Mo, téléchargé au 1er build)
css/style.css         styles de la carte
js/
  app.js              assemblage : état, filtres, fiche détail, synchronisation
  data.js             chargement et normalisation des JSON vers un schéma commun
  search.js           recherche par mots et filtres
  semantic.js         recherche par le sens (modèle et vecteurs, côté navigateur)
  embedtext.js        texte envoyé au modèle (partagé avec l'outil de build)
  map.js              Leaflet, marqueurs, mise au point sur une entrée
  channels.js         types de contact : normalisation, déduction, liens
  live.js             lecture en direct de Cesium+
  members.js          repli : statut de membre lu sur Squid si g1.json n'a pas member_v2
  timeline.js         frise chronologique : chargement de timeline.json, lecteur Play/Pause/curseur
  stations.js         UPlanet et stations (balises du relai ORIGIN, annuaires astroportd, UPassport historique), ZEN Cards, MULTIPASS
  collective.js       progression du collectif (nombre de contributeurs), valeur du fichier puis chiffre en direct
  fetchjson.js        chargement des gros JSON : copie .gz décompressée dans le navigateur, repli sur le brut
  messaging.js        cryptographie et protocole des messages Cesium+
  mnemonic.js         clés d'un compte Ğecko depuis sa phrase secrète (dérivation Substrate), branché à la messagerie
  messages-ui.js      fenêtre de messagerie et recherche dans les messages
  postcard.js         carte postale : formulaire, validation d'adresse, QR, impression
tool/
  refresh_data.mjs    met g1.json à jour en ligne et fusionne les doublons
  build_vectors.mjs   construit l'index vectoriel (incrémental)
  build_timeline.mjs  construit la chronologie du mode play depuis l'indexeur Squid
  test_mnemonic.mjs   test : dérivation d'un coffre Ğecko, échange de messages, destinataire
  build_collective.mjs  progression du collectif sur Open Collective
  audit_data.mjs      audit de conformité : ce que la carte affiche, comparé aux JSON
  package.json        dépendance de build (transformers.js), non publiée
deploy_ipfs.sh        publication : données, vecteurs, IPFS, propagation, DNS
vendor/               bibliothèques embarquées (Leaflet, nacl, scrypt, transformers.js, qrcode, polices)
```

`g1.prev.json` (copie de la version précédente) et `deploy_ipfs.log` sont créés localement et **ne sont pas publiés**.

---

## Les données

### Sources

| Fichier | Contenu | Origine |
|---|---|---|
| `g1.json` | Membres et portefeuilles Ğ1 avec leur profil Cesium+ (nom, ville, adresse, description, tags, contacts, position) | Profils : index Cesium+ des pods (`g1.data.e-is.pro`). Statut de membre : indexeur Squid de Duniter v2. |

### Schéma de `g1.json` (après `refresh_data.mjs`)

```jsonc
{
  "metadata": { "updated_date": "2026-…Z", "total_members": 18465, "members_v2_now": 5266, "source": "…" },
  "members": [{
    "pubkey": "g1…",            // adresse Duniter v2 (SS58)
    "pubkey_v1": "…",           // clé v1 du profil le plus récent (celle qu'on contacte)
    "pubkey_v1_old": ["…"],     // anciennes clés v1 d'une même identité (après fusion)
    "uid": "pseudo",
    "member_v2": true,          // membre de la toile de confiance v2 à la date de mise à jour
    "added_date": "…", "source": "g1_wot",
    "profile": { "found": true, "_source": { "title", "city", "address", "description", "tags", "socials", "geoPoint", "time" } }
  }]
}
```

Le fichier est **allégé** (JSON compact, sans signatures ni métadonnées d'index que la carte n'utilise pas) :
environ 8 Mo pour plus de 18 000 entrées, contre 15 Mo auparavant.

### Rafraîchissement : `node tool/refresh_data.mjs`

1. Lit les profils Cesium+ modifiés depuis l'instantané (avec un jour de recouvrement), par fenêtres
   successives, donc sans limite de pagination.
2. Lit les membres actuels sur un indexeur Squid (quatre indexeurs de repli).
3. Met à jour les profils connus, ajoute les nouveaux (leur adresse v2 est calculée à partir de la clé v1 :
   encodage SS58, préfixe 4450). L'encodeur est **vérifié à chaque exécution** sur les paires déjà connues
   (environ 94 % de concordance ; le reste correspond à des identités qui ont changé de clé).
4. **Fusionne les doublons** : une même adresse v2 peut avoir deux profils Cesium+ (ancienne et nouvelle clé).
   Règle : le profil le plus récent l'emporte champ par champ, ses champs vides sont complétés par les
   anciens profils, tags et contacts sont réunis, les clés v1 sont conservées.
5. Écrit le fichier (l'ancien devient `g1.prev.json`). `--dry-run` affiche le bilan sans écrire.

---

## Recherche sémantique

- **Modèle** : `Xenova/multilingual-e5-small` (ONNX quantifié 8 bits, 384 dimensions). Il est hébergé **avec
  le site** (`models/`) : aucune requête vers Hugging Face au moment de l'usage.
- **Vecteurs des entrées** : calculés une fois par `tool/build_vectors.mjs` au déploiement (environ 2 minutes
  la première fois, quelques secondes ensuite : un vecteur n'est recalculé que si le texte a changé).
  Stockés en int8 (`vectors.bin`, environ 6 Mo pour 16 500 entrées).
- **Dans le navigateur** : le modèle (≈ 135 Mo, une seule fois, ensuite en cache) ne sert qu'à vectoriser la
  **requête** (≈ 0,1 s). La similarité est un simple produit scalaire sur toutes les entrées filtrées : pas
  besoin de base vectorielle à cette échelle.
- **Hybride** : les entrées qui contiennent aussi les mots de la requête reçoivent un bonus de score.
- **Messagerie** : les messages déchiffrés sont vectorisés dans la page, gardés en mémoire seulement, et
  oubliés à la déconnexion.
- Les profils ajoutés en direct entre deux déploiements n'ont pas encore de vecteur : ils ne sortent que par
  les mots-clés.
- Particularité technique : le chargeur de transformers.js vérifie les fichiers du tokenizer comme s'il
  interrogeait un Hub. On désigne donc le site lui-même comme « hôte distant » des modèles
  (`env.remoteHost`), voir `js/semantic.js`.

---

## Stations Astroport.ONE

Le commutateur du haut de la barre latérale bascule la carte entre **Membres Ğ1** et **♥BOX Astroport.ONE** (les stations).
La méthode est celle de `earth/g1.html` (UPlanet).

**D'où viennent les stations (état au 28 novembre 2026).** La source principale est le **relai ORIGIN**
(`wss://relay.copylaradio.com`) : chaque station astroportd **quelle que soit son UPlanet**
(ORIGIN ou ẐEN), y publie sa balise (kind 30850, `d = economic-health`, signée par son NODE). Les anciennes stations
Astroport.ONE y publient la même balise. La carte lit ces balises (`loadConstellations`), garde la plus récente de chaque
station (vue depuis moins de 8 jours) et les regroupe par UPlanet (`swarm_id`). Le relai demande une authentification (défi
`AUTH`) mais livre les balises sans elle.

| Entrée de la liste | Ce qu'elle montre | Source |
|---|---|---|
| **ORIGIN** (bac à sable ouvert) | les stations de l'UPlanet ORIGIN | UPassport historique `https://u.copylaradio.com/` s'il répond, sinon les balises dont le `swarm_id` est celui d'ORIGIN (`ORIGIN_SWARM`, `g1LBF94…PcdZ5`, le même sur toutes les stations ORIGIN) |
| **astroport.one** (UPlanet ẐEN[0]) | la constellation de production | `https://u.astroport.one/` : **pas encore ouverte**, l'entrée affiche le [compteur du collectif](#compteur-du-collectif) |
| une entrée par autre UPlanet | ses stations ouvertes | balises de son `swarm_id`, nommée par `uplanet:name` |

Le nom d'ORIGIN ne dépend pas de `uplanet:name` : avant astroportd 2.2, les stations ne l'annoncent pas. Le choix est mémorisé
dans le navigateur (`g1map.server`).

**Sources complémentaires**, lues ensemble (une source qui tombe n'empêche pas les autres) :

- d'**autres relais ORIGIN**, passés dans l'adresse de la carte : `?relay=wss://relai.exemple.org` (comme le réglage
  `ORIGIN_RELAY` d'une coopérative ; quatre relais au plus) ;
- l'**annuaire d'une station astroportd**, `GET /api/v1/stations` (CORS ouvert : places `used/total`, inscriptions ouvertes,
  position à ≈ 1 km, Power-Score, GPU, processeur, mémoire, disque libre, logiciel, santé, loyer en Ẑen (`1.00`), PAF en
  centimes de Ẑen, adresse d'inscription `join`), pour toute station donnée dans l'adresse de la carte :
  `https://map.astroport.one/?station=https://ma-station.exemple.org` (trois au plus, en HTTPS) ;
- en **secours**, si aucun relai ORIGIN ne répond : l'annuaire de `https://qo-op.com` (`FALLBACK_SEEDS`) ;
- l'**UPassport historique** : la racine `https://u.<domaine>/` et sa liste `SWARM` (les `12345.json`), décrite ci-dessous.

Les modes Forteresse, Village et Place ont disparu des stations astroportd ; une ancienne balise « forteresse » reste écartée. Une station `geo:present=false` (hébergée ailleurs, comme chez un hôtel) s’affiche à sa case, avec la mention « Inscrite ici, hébergée ailleurs ».

**Stations sans adresse web.** Une station astroportd peut vivre sans nom de domaine : les autres stations de son UPlanet
la joignent par leur maillage P2P (cartes de station `/astroport/station/1`, relai par tunnel). Sa balise n'a pas d'`url`.
La carte ne la dit pas « injoignable » : marqueur **bleu**, mention « maillage P2P seulement, vue il y a … » (date de sa
dernière balise), badge « Maillage P2P » dans la fiche. On ne peut pas s'y inscrire depuis la carte : la fiche le dit et
renvoie vers une station qui a une adresse. Le compteur du panneau donne leur nombre (« 2 par le maillage seulement »).

**Fiche d'une station astroportd** : UPlanet, hébergement (présente ou hébergée ailleurs), dernière annonce, santé économique
(`health:status`), logiciel (`software`, par exemple `astroportd/2.2.0`), puissance, processeur, mémoire, disque libre,
places, inscriptions, loyer, PAF, et sa **charte**, dépliable : le texte est lu à la demande dans la configuration
coopérative (kind 30800 `d = cooperative-config`, signée par la clé `coop` de la balise) sur le relai de la station ; à
défaut, lien vers la charte type.

**Stations** (`stations.js`) : la racine d'un UPassport renvoie la station et sa liste `SWARM` (leurs `12345.json`).
Les stations locales (`localhost`, `127.0.0.1`) sont écartées, les autres sont placées d'après `STATION_LAT/LON`.
« En ligne » = la station répond à une requête (mode `no-cors`, qui aboutit quelle que soit sa politique CORS).
Les capacités détaillées sont lues en arrière-plan dans le `12345.json` publié sur IPNS. Un marqueur rose `♥` est une
station en ligne, gris une station injoignable, bleu une station joignable seulement par le maillage P2P. La fiche donne puissance (Light, Standard, Brain), GPU, disque libre,
places MULTIPASS et ZenCard, PAF (en Ẑen par semaine), adresses publiques.

**ZEN Cards** (ẐEN CAPEX, le capital que l'on possède en commun) : champ `PLAYERs` de la racine de chaque station,
avec une position à 0,01° près (≈ 1 km). Marqueurs dorés `Ẑ`, couche que l'on peut masquer. Pour les **MULTIPASS**
(Ẑen, ce que l'on utilise en commun), voir ci-dessous : ils n'ont pas de position.

**MULTIPASS** : ce sont des profils Nostr (kind 0 avec balise `g1pub:`) lus sur le relais de la station. Ils
**ne sont pas placés sur la carte** : leur champ `city` est la ville de l'adresse IP de la station d'accueil, pas celle
de la personne (les MULTIPASS de `libra.copylaradio.com` annoncent « Portsmouth, United Kingdom » alors que la station
est déclarée sur la côte atlantique française). Ils sont rattachés à leur station par le nœud IPFS du champ
`home_station` : la fiche de la station donne leur nombre et leurs identifiants.

**Données personnelles** : les sources publiques contiennent des courriels (`ASTROMAIL`, balise `email:`), des adresses
Ğ1, des soldes, des images, et des **noms de profil dérivés du courriel** (« fred.qwantic.com »). La carte n'en garde
que l'identifiant Nostr et la station d'accueil ; ni le courriel, ni le nom de profil, ni l'adresse Ğ1, ni le solde
ne sont conservés ni affichés. Les profils `UMAP_`, `SECTOR_` et `REGION_` (cellules géographiques) sont écartés.

**Écarts constatés dans les sources** : la ville IP de `libra` ne correspond pas à sa position déclarée ; le CPU et la
RAM ne sont jamais renseignés (`capacities` n'a pas ces champs) ; une station annonce 5 MULTIPASS dans `economy` alors
que le relais n'en porte que 4 (la fiche affiche les deux).

---

## Compteur du collectif

L'ouverture du serveur UPlanet ẐEN[0] dépend de l'arrivée de nouveaux membres du collectif Ğ1FabLab sur Open
Collective. La carte affiche **combien de membres restent à embarquer**.

- **Un membre, un contributeur** : tous les dons comptent, quel que soit leur montant et leur rythme. Reste =
  objectif − contributeurs. Ces 300 adresses serviront de clés « amis par défaut » du prochain
  `coracle.astroport.one`. Le montant récurrent engagé est affiché à titre d'information.
- **Objectif** : 300 membres, valeur de travail réglable à la construction : `OC_GOAL=300 node tool/build_collective.mjs`.
- **Chiffres** : `collective.json` est écrit au déploiement (`--no-collective` pour sauter l'étape) ; le navigateur
  tente ensuite un rafraîchissement anonyme auprès de l'API publique d'Open Collective, comme `g1sms.fr` (cache d'une
  heure par session) et garde la valeur du fichier en cas d'échec. « Contributeurs » est le chiffre affiché par g1sms.fr.
- **Où** : le signet (« 245 places »), le panneau des serveurs quand le serveur de production est inactif, la carte
  de lancement et la page des activités.

---

## Frise chronologique

Le mode **Play** rejoue l'histoire des comptes de la toile de confiance sur la carte.

- **Données** (`timeline.json`, construit par `tool/build_timeline.mjs` depuis l'indexeur Squid) : pour chaque
  compte géolocalisé qui a une identité Duniter, la liste de ses périodes d'adhésion en secondes Unix
  (`[début1, fin1, début2, …]`, un nombre impair d'éléments = période encore ouverte). Environ 3 500 comptes.
- **Apparition** : date du bloc de création de l'identité. L'indexeur remonte jusqu'au 8 mars 2017 (les blocs de
  la Ğ1 v1 y ont des numéros négatifs), la couverture est complète.
- **Sortie et retour** : événements d'adhésion (Creation, Renewal, Removal) **depuis le passage en v2**
  (7 mars 2026). Avant cette date il n'existe pas d'événement de sortie : un compte qui n'était plus membre au
  passage en v2 est daté de cette date. La frise le signale à l'écran.
- **Contrôle** : à la date d'aujourd'hui, les comptes actifs de la frise sont exactement les membres actuels de
  `g1.json` (aucune incohérence).
- **Lecture** : 3 images par seconde, la vitesse (lent, normal, rapide) règle le nombre de mois franchis par
  image (1, 2 ou 4). Chaque image ne touche qu'aux marqueurs qui apparaissent ou disparaissent
  (`MapView.syncEntries`). Pas de boucle d'animation : en pause, le coût est nul. En lecture, environ 5 % d'un
  cœur mesuré dans Chromium sans carte graphique.
- Les comptes sans identité (profils de simples portefeuilles) n'ont pas de date : ils n'apparaissent pas dans
  la frise, mais restent sur la carte normale.

---

## Messagerie Cesium

Protocole identique à celui de Cesium v1, jaklis et Ğecko (le code de référence est `lib/services/messaging/`
dans le dépôt de Ğecko).

- **Identité** : identifiant et mot de passe Cesium v1 → scrypt (N=4096, r=16, p=1) → graine Ed25519.
  La clé est calculée **dans le navigateur**, reste en mémoire dans `messaging.js`, n'est ni stockée ni
  envoyée. Se déconnecter l'oublie.
- **Chiffrement** : NaCl `crypto_box` (Curve25519, XSalsa20, Poly1305). Les clés Curve25519 sont dérivées des
  clés Ed25519 (graine → secret ; clé publique → coordonnée de Montgomery), donc n'importe quelle clé
  publique est un destinataire joignable.
- **Format** : titre et contenu partagent un nonce dans le format Cesium. Un titre non vide chiffré avec le
  même nonce serait dangereux : **tout le texte va dans le contenu, le titre reste vide**.
- **Envoi** : document JSON signé (hash SHA-256 en majuscules, signature Ed25519 du hash), posté deux fois sur
  le pod : boîte de réception du destinataire et copie dans votre boîte d'envoi.
- **Lecture** : recherche sur le pod par `recipient` / `issuer`, déchiffrement local, regroupement par
  correspondant.
- **Destinataire** : clé extraite de l'adresse v2 (SS58) de la fiche, c'est celle que lit Ğecko ; à défaut, clé v1 du profil. Les deux sont identiques pour 99 % des comptes ; pour les autres (identités ayant changé de clé), écrire à l'ancienne clé v1 ne serait pas lu dans Ğecko.
- Nécessite un **contexte sécurisé** (`https` ou `localhost`) pour `crypto.subtle`.

### Compatibilité avec les comptes Ğecko

`js/mnemonic.js` sait retrouver les clés d'un coffre Ğecko à partir de sa phrase secrète : mini-clé Substrate
(PBKDF2 de l'entropie de la phrase), dérivations dures `phrase//N`, Ed25519, adresse au préfixe 4450. La phrase
est reconnue en anglais, français, espagnol, italien, portugais et tchèque. `node tool/test_mnemonic.mjs`
vérifie que les clés et adresses de la racine et des portefeuilles `//0` à `//2` d'une phrase de test sont
identiques à celles de la bibliothèque de référence, qu'un compte dérivé échange des messages avec un compte
Cesium v1 dans les deux sens, et que le destinataire est bien celui de l'adresse v2.

**Connexion par phrase secrète** : l'écran de connexion de la messagerie a deux onglets, « Compte Cesium » et
« Compte Ğecko ». Pour Ğecko, on saisit les 12 mots (champ masqué, rien n'est stocké ni envoyé, le champ est vidé
aussitôt), puis la carte calcule la racine du coffre et les portefeuilles 0 à 2 et **affiche leurs adresses** : on
les compare à celles de Ğecko avant de choisir celle qui servira. Les graines ne vivent que le temps de la session
de messagerie. Garde-fou affiché : cette phrase ouvre tout le coffre, fonds compris ; préférez un coffre dédié à la
messagerie, sans fonds, et jamais depuis un appareil qui n'est pas le vôtre.

---

## Carte postale

Une **seule feuille A4 portrait**, imprimée d'un seul côté, à plier en deux (A5 paysage, partie imprimée vers
l'extérieur) :

- **moitié haute** : votre photo (choisie sur votre appareil, réduite dans le navigateur, jamais envoyée) et
  une légende facultative ;
- **moitié basse (dos)** : texte d'invitation facultatif, lignes d'écriture, cadre « Timbre » en haut à
  droite, adresse du destinataire, expéditeur facultatif (retenu dans votre navigateur seulement), **QR code**
  vers `g1sms.fr` ;
- l'intérieur reste blanc, pour écrire à la main.

**Adresse validée** : recherche sur la Géoplateforme (`data.geopf.fr/geocodage`, Base Adresse Nationale),
gratuite et sans clé, **France uniquement**. L'impression reste bloquée tant qu'une proposition n'est pas
choisie (ou qu'une adresse hors France n'est pas saisie à la main, alors marquée « non validée »). Les lignes
sont mises au format postal : majuscules, sans accents ni ponctuation.

**QR code** : généré à la volée dans le navigateur (`vendor/qrcode`, SVG), son adresse est modifiable dans le
formulaire (vide : pas de QR). Rien n'est envoyé à La Poste : le portail développeur de La Poste ne propose pas
d'API de carte postale.

---

## Audit de conformité des données

`node tool/audit_data.mjs [--online]` compare ce que la carte affiche au contenu des JSON, entrée par entrée :

- **Fidélité** : titre, ville, adresse, description, tags, contacts et position affichés sont identiques au JSON
  (les profils g1), avec les mêmes règles de repli ; les 2 308 entrées sans profil
  Cesium+ sont volontairement absentes.
- **Cohérence** : identifiants uniques, coordonnées dans les bornes, aucune position « 0,0 », **somme de contrôle SS58
  valide pour toutes les adresses v2**, clés v1 de 32 octets, statut de membre égal à celui de l'indexeur en direct
  (`--online` : 0 membre marqué à tort, 0 oublié).
- **Pièges d'affichage** : positions partagées par beaucoup de profils (centres de communes), contacts de type
  indéterminé ou sans lien cliquable, profils sans aucun texte, balisage HTML (toujours échappé).

Un contrôle dans le navigateur (460 fiches ouvertes puis comparées au JSON : membres, membres actuels) a
donné 100 % de concordance. Défauts trouvés et corrigés grâce à cet audit :

1. **6 803 entrées avaient une clé v1 dans le champ « adresse v2 »** : elles ne correspondaient jamais à l'indexeur
   (statut de membre, frise). `refresh_data.mjs` les résout maintenant (6 529 par l'encodage de la clé, 207 par le nom
   d'identité pour les identités qui ont changé de clé, 67 par simple encodage) et fusionne **219 identités** qui
   existaient en double.
2. **« Ajouté le » affichait la date d'import** (36 % des fiches avaient la même) : la fiche donne désormais la
   date de mise à jour du profil.

---

## Ce qui sort du navigateur

| Destination | Pour quoi | Quand |
|---|---|---|
| `tile.openstreetmap.org` | tuiles du fond de carte | toujours |
| `g1.data.e-is.pro` | profils Cesium+ récents, messages privés (chiffrés) | au chargement ; en messagerie |
| `data.geopf.fr` | validation d'adresse (le texte tapé est envoyé) | seulement dans le formulaire de carte postale |
| Indexeurs Squid | statut de membre | seulement si `g1.json` n'a pas le champ `member_v2` |
| `api.opencollective.com` | progression du collectif (anonyme, comme g1sms.fr) | au chargement et à l'ouverture de la page des activités |
| `u.copylaradio.com`, `u.astroport.one`, stations du swarm, `relay.<domaine>` | racines UPassport, 12345.json, profils MULTIPASS du relais | seulement en mode stations (`u.astroport.one` est inactif : le navigateur journalise l'échec de connexion) |
| `njump.me` | simple lien « Profil Nostr » d'une ZEN Card | seulement si l'on clique |
| Passerelle IPFS du site | `g1.json`, vecteurs, modèle | toujours |

Aucun traceur, aucune statistique. Les requêtes de recherche (mots ou sens), le contenu des messages, la photo
et l'adresse de l'expéditeur restent dans la page.

---

## Compresser côté serveur (Nginx Proxy Manager)

Le serveur ne compresse pas ses réponses. La carte contourne le problème avec des copies `.gz` des gros JSON,
mais le reste (HTML, JS, CSS) gagnerait à être compressé. Dans Nginx Proxy Manager : *Proxy Hosts* → modifier
`map.astroport.one` → onglet **Advanced** → **Custom Nginx Configuration** :

```nginx
gzip on;
gzip_vary on;
gzip_proxied any;          # nécessaire derrière un proxy
gzip_comp_level 6;
gzip_min_length 1024;
gzip_types text/plain text/css text/markdown text/javascript application/javascript application/json image/svg+xml;
```

Enregistrer, puis vérifier : `curl -sI -H 'Accept-Encoding: gzip' https://map.astroport.one/js/app.js | grep -i content-encoding`.
Brotli demande le module `ngx_brotli`, absent de l'image Nginx Proxy Manager standard : le gzip suffit.

---

## Version publiée (CID IPFS)

Version précédente : <!--cid-->`QmdG9sq3txHbZakjpi2hxdR36DfjbKdRa219GwH98CLV8e`<!--/cid-->

Un fichier ne peut pas contenir le CID du dossier qui le contient : ce README cite donc le CID de la
version publiée **avant** celle que vous lisez (le script de publication le renseigne à chaque
déploiement). Le CID de la version affichée est dans le pied de la carte et dans l'en-tête `ETag` de la
page :

```bash
curl -sI https://map.astroport.one/ | grep -i etag
ipfs ls /ipfs/<CID>        # sur une station de la constellation
```

---

## Publier : `./deploy_ipfs.sh`

```bash
./deploy_ipfs.sh              # tout : données, vecteurs, IPFS, propagation, DNS
./deploy_ipfs.sh --help       # toutes les options
./deploy_ipfs.sh --no-dns     # sans toucher au DNS (essai)
```

Étapes, toutes journalisées dans `deploy_ipfs.log` :

1. **Données** : `tool/refresh_data.mjs` (désactivable : `--no-refresh`).
2. **Collectif** : `tool/build_collective.mjs` (`--no-collective`).
3. **Chronologie** : `tool/build_timeline.mjs` (`--no-timeline`).
4. **Vecteurs** : `tool/build_vectors.mjs`, qui télécharge le modèle au premier passage (`--no-vectors`).
5. **Copie propre** des seuls fichiers publiés, avec les copies `.gz` des gros JSON et le dossier `source/`, puis `ipfs add` épinglé (`--stage DIR` écrit cette copie dans DIR et s'arrête : aperçu local de ce qui sera publié).
6. **Propagation** : le CID n'est pas joignable depuis les passerelles publiques (ipfs.io), seules les
   stations de la constellation le servent. Le script lit `~/.zen/tmp/swarm/*/12345.json`, relève la
   passerelle de chaque station (`myIPFS`) et demande chaque fichier à travers elle ; chaque passerelle va
   alors chercher les blocs sur ce nœud. Délais stricts, une station en échec est abandonnée sans bloquer
   les autres (`--no-propagate` pour sauter).
7. **Garde-fou** : si aucune station ne sert le nouveau CID, le DNS n'est **pas** modifié et le script
   s'arrête en erreur (`--force-dns` pour passer outre).
8. **DNSLink** : `_dnslink.map.astroport.one` est mis à jour via `ovh.me.sh`. Les identifiants OVH sont lus
   dans **Nostr (Kind 30800)** ; rien n'est stocké dans le dépôt.
9. **CNAME** : un enregistrement `_dnslink.map` rend le nom `map` « existant » et le joker `*.astroport.one`
   ne le couvre plus. Le script crée alors un CNAME `map` → `astroport.one.` s'il manque (`--no-host`).

Prérequis : `ipfs` (démon lancé), `node` ≥ 20, `curl`, `dig`, `ovh.me.sh` et `cooperative_config.sh`
d'Astroport.ONE. Le premier `build_vectors.mjs` fait un `npm install` dans `tool/`.

**Reste à faire côté serveur web** : `map.astroport.one` doit avoir un hôte et un certificat sur le serveur
qui sert les sous-domaines (comme `vite.astroport.one`). Sans cela, le site reste joignable par les passerelles
des stations (`https://<passerelle>/ipfs/<CID>/`) mais pas par ce nom en HTTPS.

---

## Développer en local

```bash
cd G1v1map
python3 -m http.server 8000     # puis http://localhost:8000
node tool/refresh_data.mjs --dry-run
node tool/build_vectors.mjs
```

Pas d'étape de compilation : les modules ES sont servis tels quels. Pour tester la messagerie sans compte
réel, on peut simuler le pod (requêtes `…/message/inbox/_search` et `outbox/_search`) avec des messages
chiffrés produits par `js/messaging.js` entre deux comptes de test.

---

## Limites connues

- **Messagerie** : comptes Cesium **v1** (identifiant + mot de passe) et comptes Ğecko (phrase secrète). Un coffre Ğecko qui a un mot de passe de phrase (« passphrase » BIP39) n'est pas géré.
  Un seul pod Cesium+ (`g1.data.e-is.pro`), sans repli.
- **Validation d'adresse** : France uniquement.
- **Statut de membre** : les profils vus seulement par leur clé v1 (ajoutés en direct) n'ont pas d'adresse v2,
  leur statut est inconnu et le filtre « membres » les écarte jusqu'au prochain déploiement. Environ 6 % des
  identités ont changé de clé : leur adresse v2 ne se déduit pas de la clé v1.
- **Recherche sémantique** : le premier usage télécharge environ 135 Mo ; les profils réduits à un nom et une
  ville sont peu discriminants.
- **Fusion des doublons** : un champ vide du profil récent est complété par un ancien profil de la même
  identité (par exemple une position publiée avec l'ancienne clé).

---

## Bibliothèques et crédits

Leaflet et Leaflet.markercluster (cartographie), © contributeurs OpenStreetMap (fond de carte), TweetNaCl
(`nacl-fast`) et scrypt-js (cryptographie du navigateur), transformers.js et ONNX Runtime Web (inférence),
modèle `intfloat/multilingual-e5-small`, converti en ONNX par `Xenova/multilingual-e5-small`, qrcode-generator
(Kazuhiko Arase, MIT), polices Inter, Space Grotesk et IBM Plex Mono, Base Adresse Nationale
(Géoplateforme), Cesium+ et les indexeurs Squid de la communauté Duniter. Chaque bibliothèque embarquée dans `vendor/`
reste sous la licence de son projet d'origine.

## Licence : AGPL-3.0, un bien commun numérique

Le code de la carte est un logiciel libre sous licence **GNU Affero GPL v3** (texte complet dans [`LICENSE`](LICENSE)).
L'article 13 de l'AGPL impose d'offrir les sources aux utilisateurs d'un service en ligne : tout le code qui tourne
dans le navigateur (`index.html`, `js/`, `css/`) est publié non minifié avec le site, et les outils de construction
(`tool/*.mjs`) ainsi que le script de publication (`deploy_ipfs.sh`) sont publiés dans `source/`, avec ce README.
Le pied de la barre latérale renvoie vers la licence et vers ce fichier. Les bibliothèques de `vendor/` gardent la
licence de leur projet d'origine.
# map.astroport.one
