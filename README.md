# map.astroport.one — la carte de la monnaie libre et de ses stations

**Qui est autour de moi dans la monnaie libre Ğ1 ? Où se trouvent les stations Astroport.ONE qui hébergent des comptes ?**
Cette carte répond en une page, sans compte et sans rien installer.

Elle est publiée par le **Ğ1FabLab** pour deux publics :

- **les curieux et les membres de la Ğ1** : trouver des personnes, des activités et des services près de chez eux, et les
  contacter par le moyen qu'ils ont eux-mêmes choisi de publier ;
- **les futurs hôtes et utilisateurs d'une station** : voir où elles sont, combien de places il reste, et s'inscrire.

C'est une page **100 % statique** : aucun serveur applicatif, aucun traceur. Votre navigateur fait tout, et le site est
publié sur **IPFS** sous le nom `map.astroport.one`.

> **Chantier ouvert.** Les données évoluent vite et certaines fonctions sont jeunes (voir [Limites](#limites-connues)).

---

## Ce que vous pouvez faire

| Je veux… | Comment |
|---|---|
| **Trouver quelqu'un ou quelque chose** | Tapez quelques mots dans la recherche : nom, ville, métier, passion. Plusieurs mots se cumulent. |
| **Chercher « par le sens »** | Cochez *Recherche par le sens* : « cours de guitare » ou « apiculteur » trouvent des profils qui n'emploient pas ces mots. Un modèle d'IA tourne **dans votre navigateur** (≈ 135 Mo la première fois, puis en cache) ; votre requête ne part nulle part. |
| **Voir ce qui est près de moi** | Mode *CoeurBox*, bouton **📍 Près de moi** : la carte classe les stations par distance. Votre position reste dans le navigateur. |
| **Contacter un membre** | Ouvrez sa fiche : elle propose les moyens qu'il a **lui-même** déclarés (courriel, téléphone, Telegram, Signal, Matrix, forums…), et une **carte postale** à imprimer. |
| **Ne voir que les membres joignables** | *Plus de filtres › Joignable par* : une case par moyen de contact réellement présent, avec son effectif. |
| **Rejoindre une station** | Mode *CoeurBox*, choisissez une station, bouton **MULTIPASS** : vous arrivez sur sa page d'inscription. |
| **Revivre l'histoire de la Ğ1** | Bouton **Play** : les comptes s'allument à leur entrée dans la toile de confiance et s'éteignent à leur sortie, de mars 2017 à aujourd'hui. |
| **Faire connaître la carte** | Bouton **Partager** : le lien officiel `https://map.astroport.one/` est copié, jamais une adresse de passerelle. |
| **Soutenir** | **Embarquer** mène à l'Open Collective de la monnaie libre ; chaque contributeur, quel que soit son don, fait baisser le compteur de places. |

### Deux couleurs, deux mondes

- **Mode Membres Ğ1** : **violet** = membre actuel de la toile de confiance Duniter v2 ; **turquoise** = autre profil Ğ1.
- **Mode CoeurBox Astroport.ONE** : cœur **rose** = station en ligne ; **gris** = injoignable ; **bleu** = joignable seulement par
  le maillage P2P (pas d'adresse web) ; **doré Ẑ** = ZEN Card géolocalisée.

### Pourquoi plus de messagerie intégrée

Les versions précédentes permettaient d'écrire à un membre depuis la page (« Message Cesium+ », « Mes messages »). **Ce bouton
a été retiré**, pour trois raisons :

1. **Il demandait de saisir dans une page web la phrase secrète du coffre Ğecko** (ou l'identifiant Cesium). Or cette phrase
   ouvre tout le coffre, fonds compris. Une carte publique n'est pas le bon endroit pour taper un secret, même quand le
   code reste dans le navigateur.
2. **Il dépendait d'un seul pod Cesium+** (`g1.data.e-is.pro`), sans repli : le jour où il s'arrête, la fonction casse.
3. **Il ne correspond plus au projet** : le Ğ1FabLab prépare un réseau social auto-hébergé chez ses membres
   ([coracle.copylaradio.com](https://coracle.copylaradio.com)), où l'on écrit avec une clé Nostr qui ne donne jamais accès
   à des fonds.

Pour contacter quelqu'un, la fiche garde les liens qu'il a lui-même publiés ; ils s'ouvrent dans votre application habituelle.

---

## Ce que la carte sait des stations

La carte lit les **balises** que chaque station astroportd publie sur le relai ORIGIN (`wss://relay.copylaradio.com`,
kind 30850), garde la plus récente de chacune (vue depuis moins de 8 jours) et les regroupe par **UPlanet**.

| Entrée de la liste | Ce qu'elle montre |
|---|---|
| **ORIGIN** | le bac à sable ouvert : les stations de l'UPlanet ORIGIN |
| **astroport.one** (ẐEN[0]) | la constellation de production, **pas encore ouverte** : la carte affiche le compteur de places restantes |
| une entrée par autre UPlanet | ses stations ouvertes |

Une **fiche de station** donne : UPlanet, hébergement (« présente », ou « **Inscrite ici, hébergée ailleurs** » quand la
machine est chez un hôte), dernière annonce, santé économique, logiciel, puissance, mémoire, disque libre, places, inscriptions
ouvertes, loyer, PAF (en Ẑen) et **charte** dépliable. Une station sans adresse web (maillage P2P) est dite telle quelle,
sans être déclarée en panne.

**Autres sources**, lues ensemble (l'une qui tombe n'arrête pas les autres) : d'autres relais ORIGIN
(`?relay=wss://relai.exemple.org`, quatre au plus), l'annuaire d'une station donnée
(`?station=https://ma-station.exemple.org`, trois au plus, en HTTPS, via `GET /api/v1/stations`), l'annuaire de
`qo-op.com` en secours, et l'UPassport historique.

**Les MULTIPASS** (comptes Ẑen) sont rattachés à leur station mais **jamais placés sur la carte** : la ville qu'ils
annoncent est celle de l'adresse IP de l'hôte, pas celle de la personne.

### Données personnelles

Les sources publiques contiennent des courriels, des adresses Ğ1, des soldes et des noms dérivés du courriel. La carte n'en
garde que l'identifiant Nostr et la station d'accueil : ni courriel, ni nom de profil, ni adresse Ğ1, ni solde n'est conservé
ni affiché. Les cellules géographiques (`UMAP_`, `SECTOR_`, `REGION_`) sont écartées.

### Ce qui sort de votre navigateur

| Vers | Pour quoi | Quand |
|---|---|---|
| `tile.openstreetmap.org` | fond de carte | toujours |
| `g1.data.e-is.pro` | profils Cesium+ récents | au chargement |
| `api.opencollective.com` | compteur du collectif (anonyme) | au chargement |
| `data.geopf.fr` | validation d'adresse (le texte tapé est envoyé) | seulement dans la carte postale |
| Indexeurs Squid | statut de membre | seulement si `g1.json` n'a pas `member_v2` |
| `relay.copylaradio.com`, stations, annuaires | balises et fiches de stations | seulement en mode CoeurBox |
| `njump.me` | lien « Profil Nostr » d'une ZEN Card | seulement si l'on clique |
| passerelle IPFS du site | `g1.json`, vecteurs, modèle | toujours |

Vos recherches, votre position, la photo et l'adresse de la carte postale **restent dans la page**.

---

## Les données

| Fichier | Contenu | Origine |
|---|---|---|
| `g1.json` | ≈ 18 000 membres et portefeuilles Ğ1 avec leur profil (nom, ville, description, tags, contacts, position) | profils Cesium+ ; statut de membre : indexeur Squid de Duniter v2 |
| `timeline.json` | périodes d'adhésion de chaque compte (≈ 3 500 géolocalisés) | indexeur Squid |
| `vectors.bin`, `vectors.ids.txt`, `vectors.meta.json` | vecteurs int8 de chaque entrée (recherche par le sens) | calculés au déploiement, incrémental |
| `collective.json` | progression du collectif Open Collective (objectif : 300 contributeurs) | API publique Open Collective |

Ces fichiers sont **générés au déploiement** ; ils ne s'éditent pas à la main. Pour comprendre leur schéma, lisez les outils de
`tool/` : `refresh_data.mjs` (profils, fusion des doublons, adresses v2 vérifiées), `build_timeline.mjs`, `build_vectors.mjs`,
`build_collective.mjs`, et `audit_data.mjs` qui compare ce que la carte affiche aux JSON (`node tool/audit_data.mjs [--online]`).

Le serveur ne compressant pas, les gros JSON sont publiés avec une copie `.gz`, décompressée par le navigateur : ≈ 4 Mo
transférés au lieu de 13, soit 5 s en 4G et 22 s en 3G. L'interface passe l'audit axe-core (WCAG A et AA).

---

## Publier : `./deploy_ipfs.sh`

```bash
./deploy_ipfs.sh            # tout : données, vecteurs, IPFS, propagation, DNS
./deploy_ipfs.sh --help     # toutes les options
./deploy_ipfs.sh --no-dns   # sans toucher au DNS (essai)
```

Chaque étape est journalisée dans `deploy_ipfs.log` : rafraîchir les données → collectif → chronologie → vecteurs → copie propre
et `ipfs add` → **propagation** vers les stations → **DNSLink** → **CNAME**.

**Garde-fou** : le DNS n'est modifié que si au moins une station sert le nouveau CID (`--force-dns` pour passer outre). Sinon
l'ancienne version reste en ligne.

### Le DNSLink passe par le plugin `dnslink`

Le nom `map.astroport.one` est mis à jour par la commande **`ovh-me`** du plugin
[`dnslink`](https://papiche.github.io/astroportd-plugins/dnslink.html) d'astroportd. Les identifiants OVH sont chiffrés dans
la configuration de la coopérative (Nostr, kind 30800) : **rien n'est stocké dans ce dépôt**.

```bash
~/.zen/astroportd-plugins/install-plugins.sh dnslink    # une fois
ovh-me coops                                            # vérifier : « zone astroport.one »
OVH_COOP=nom-de-la-coop ./deploy_ipfs.sh                # si la station a plusieurs coopératives
```

À défaut du plugin, le script retombe sur l'ancien `ovh.me.sh` d'Astroport.ONE (`OVH_SH=…`). Sans l'un ni l'autre, il s'arrête
en disant quoi installer ; la commande à la main est `ovh-me upsert map <CID>`.

Le contrôle de **CNAME** (`map` → `astroport.one.`, nécessaire parce qu'un TXT `_dnslink.map` fait de `map` un nom « existant »
que le joker `*.astroport.one` ne couvre plus) et le réglage du TTL utilisent encore `ovh.me.sh` ; sans lui, le script le dit et
continue (`--no-host` pour sauter). Le plugin écrit un TTL de 0 : un changement se voit tout de suite.

**Prérequis** : `ipfs` (démon lancé), `node` ≥ 20, `curl`, `dig`, et le plugin `dnslink`. **Côté serveur web**, `map.astroport.one`
doit avoir un hôte et un certificat ; sinon le site reste joignable par les passerelles des stations
(`https://<passerelle>/ipfs/<CID>/`) mais pas par ce nom en HTTPS.

**Compression (Nginx Proxy Manager)** : *Proxy Hosts › map.astroport.one › Advanced › Custom Nginx Configuration* :

```nginx
gzip on; gzip_vary on; gzip_proxied any; gzip_comp_level 6; gzip_min_length 1024;
gzip_types text/plain text/css text/markdown text/javascript application/javascript application/json image/svg+xml;
```

### Version publiée

Version précédente : <!--cid-->`QmdG9sq3txHbZakjpi2hxdR36DfjbKdRa219GwH98CLV8e`<!--/cid-->

Un fichier ne peut pas contenir le CID du dossier qui le contient : ce README cite donc le CID de la version publiée **avant**
celle que vous lisez (le script le renseigne à chaque déploiement). Le CID affiché est dans le pied de la carte et dans l'en-tête
`ETag` : `curl -sI https://map.astroport.one/ | grep -i etag`.

---

## Développer en local

```bash
python3 -m http.server 8000          # puis http://localhost:8000
node tool/refresh_data.mjs --dry-run # bilan sans écrire
node tool/build_vectors.mjs          # premier passage : télécharge le modèle (npm install dans tool/)
```

Pas d'étape de compilation : les modules ES sont servis tels quels.

### Fichiers volumineux absents du dépôt Git

Trois éléments sont exclus de Git (`.gitignore`) : `tool/node_modules/`, `models/` et `vendor/transformers/transformers.min.js`
(trop gros pour GitHub, ou signalé à tort comme secret par la protection anti-secrets). Après un `git clone`, la recherche
sémantique ne marche pas tant qu'on ne les a pas recréés :

```bash
cd tool && npm install && cd ..                  # installe @huggingface/transformers 4.3.1 (verrouillé)
cp tool/node_modules/@huggingface/transformers/dist/transformers.min.js vendor/transformers/transformers.min.js
node tool/build_vectors.mjs                      # télécharge models/Xenova/multilingual-e5-small si absent
```

`deploy_ipfs.sh` publie ces fichiers depuis le disque : ils doivent donc exister avant de publier.

```
index.html · activites.html     la carte et la page de présentation (autonome, imprimable)
css/style.css                   styles
js/app.js                       assemblage : état, filtres, fiche détail, synchronisation en direct
js/map.js · search.js · semantic.js · channels.js · stations.js · timeline.js · collective.js · postcard.js · live.js · data.js
tool/                           construction des données et audit
deploy_ipfs.sh                  publication
vendor/ · models/               bibliothèques et modèle multilingual-e5-small (ONNX 8 bits), embarqués
```

`g1.prev.json` et `deploy_ipfs.log` sont locaux et **non publiés**. Le dossier `source/` (outils et script de publication) est
copié au déploiement.

---

## Limites connues

- **Contact** : la carte n'envoie aucun message ; elle ouvre vos applications, ou imprime une carte postale (adresses
  **françaises** seulement : validation par la Base Adresse Nationale).
- **Statut de membre** : un profil vu seulement par sa clé v1 (ajouté en direct) n'a pas d'adresse v2 ; son statut est inconnu
  jusqu'au prochain déploiement. Environ 6 % des identités ont changé de clé.
- **Recherche par le sens** : le premier usage télécharge ≈ 135 Mo ; les profils réduits à un nom et une ville sont peu
  discriminants, et ceux ajoutés entre deux déploiements ne sortent que par les mots.
- **Frise** : avant le passage en v2 (7 mars 2026), il n'existe pas d'événement de sortie ; un compte alors déjà sorti est
  daté de ce jour, et la frise le signale.
- **Stations** : `u.astroport.one` n'est pas encore ouvert (le navigateur journalise l'échec de connexion).

---

## Crédits et licence

Leaflet et Leaflet.markercluster, fond © contributeurs OpenStreetMap, transformers.js et ONNX Runtime Web, modèle
`intfloat/multilingual-e5-small` (converti par `Xenova`), qrcode-generator (Kazuhiko Arase, MIT), polices Inter, Space Grotesk
et IBM Plex Mono, Base Adresse Nationale (Géoplateforme), Cesium+ et les indexeurs Squid de la communauté Duniter. Chaque
bibliothèque de `vendor/` garde la licence de son projet.

Le code est un logiciel libre sous **GNU Affero GPL v3** ([`LICENSE`](LICENSE)). L'article 13 impose d'offrir les sources aux
utilisateurs d'un service en ligne : le code du navigateur est publié non minifié avec le site, et les outils et le script de
publication sont dans `source/`.

Liens : [g1sms.fr](https://g1sms.fr) (le Ğ1FabLab) · [Open Collective](https://opencollective.com/monnaie-libre) ·
[Astroport.ONE](https://astroport.one) (le logiciel des stations).
