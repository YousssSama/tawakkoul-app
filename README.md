# Mes restos halal

Carte des restos halal en France, en Belgique et au Luxembourg, avec le label de chacun et la preuve qui va avec. L'appli tourne en local, sur son propre ordinateur.

## Lancer l'appli

Il faut [Node.js](https://nodejs.org) 22 ou plus récent. Aucune dépendance à installer.

```
node server.mjs
```

Puis ouvrir http://localhost:4180. Sous Windows, on peut aussi double-cliquer sur `lancer.cmd`.

## Y accéder depuis son téléphone, avec Vercel

L’adresse Vercel est ouverte : toute personne qui la connaît voit la carte. Les moteurs de recherche ont pour consigne de ne pas la référencer.

1. Dans Vercel, importer ce dépôt et laisser le préréglage « Other ».
2. Cliquer sur Deploy, puis ouvrir l’adresse sur le téléphone.
3. Pour l’avoir comme une appli : sur iPhone, dans Safari, Partager puis « Sur l’écran d’accueil » ; sur Android, dans Chrome, le menu ⋮ puis « Ajouter à l’écran d’accueil ».

Après un changement de variable, il faut redéployer.

En ligne, deux choses changent :

- Les ajouts restent sur l’appareil où ils sont faits, car Vercel n’enregistre pas de fichier.
- OpenStreetMap se met à jour seulement quand on republie l’appli avec un nouveau `donnees/osm.json`.

Pour Google, mettre la clé dans la variable `CLE_GOOGLE` et ajouter l’adresse Vercel aux sites autorisés de la clé.

## Chercher

Le même champ accepte une ville, une adresse ou le nom d’un resto. Pour un resto, l’appli liste toutes ses adresses en France, en Belgique et au Luxembourg, de la plus proche à la plus lointaine, même avec une faute de frappe. On peut préciser la ville : « quick nancy ».

Achahada et la Mosquée de Lyon ne permettent pas de chercher par nom. L’appli vérifie leurs listes autour des cinq premières adresses, de chaque fiche ouverte, et des fiches visibles à l’écran dont le site annonce un de ces deux labels. Un resto présent seulement chez eux, loin de la zone affichée, peut donc manquer.

## Ce que veulent dire les catégories

| Catégorie | Sens |
|---|---|
| AVS, Achahada, Mosquée de Lyon, Assalam Tomblaine | Le resto figure sur la liste officielle de l'organisme |
| Viande certifiée | Le resto annonce une viande certifiée, sans être lui-même agréé |
| Déclaré halal | Indiqué halal sur une base ouverte, sans certificat vérifié |
| À vérifier | Cuisine souvent halal, mais personne ne l'a précisé |

Une catégorie sans resto dans la zone n'est pas affichée. « Déclaré halal » et « À vérifier » sont décochés par défaut. Dans une zone sans resto certifié, fourni en viande certifiée ni ajouté, « Déclaré halal » se coche de lui-même, sans changer le choix enregistré. Si on le décoche, il le reste jusqu'à la recherche suivante.

## D'où viennent les données

- **AVS, Achahada, ARGML (Mosquée de Lyon), Mosquée de Tomblaine** : lues en direct sur leurs sites. Rien n'est copié dans ce dépôt.
- **OpenStreetMap** (`donnees/osm.json`) : © les contributeurs d'OpenStreetMap, licence [ODbL](https://www.openstreetmap.org/copyright).
- **Overture Maps** (`donnees/overture-halal.json`) : [Overture Maps Foundation](https://docs.overturemaps.org/attribution/).
- **Sites des restos** (`donnees/viande-certifiee.json`) : la phrase qui cite le label, avec le lien.
- **Corrections** (`donnees/corrections.json`) : restos notés halal ailleurs alors que leur propre site dit que ce n’est vrai que d’une partie de la carte, ou montre le certificat d’un organisme écarté (`body`). Ils passent en « À vérifier », avec l’explication et le lien.
- **Annonces sans organisme** (`donnees/annonces.json`) : restos qui se disent halal ou certifiés sur leur site, sans nommer par qui. Trouvés avec `outils/chercher-annonces.mjs`, relus un par un, classés « Déclaré halal ». Un resto qui a seulement « des options halal », ou qui sert du porc, n’y entre pas. Pareil si sa page nomme un organisme écarté (Mosquée de Paris, Mosquée d’Évry, HQC…).
- **Adresses** : Géoplateforme (IGN) pour la France, UrbIS (Paradigm) pour Bruxelles, BeSt Address et Geolocation (Flandre) pour le reste de la Belgique, [geoportail.lu](https://www.geoportail.lu/) pour le Luxembourg.
- **Communes voisines** (`donnees/communes-belges.json`, `donnees/communes-luxembourg.json`) : [GeoNames](https://www.geonames.org/) (CC BY 4.0) et OpenStreetMap.

Une certification peut changer : vérifier sur place ou auprès de l'organisme.

## Mettre à jour

```
node outils/maj-osm.mjs        # OpenStreetMap, aussi fait tout seul chaque semaine
node outils/maj-viande.mjs     # relit les sites des restos
node outils/maj-viande.mjs --enseigne=quick.fr   # une seule enseigne
python outils/maj-overture.py  # Overture Maps, demande le module duckdb
```

`node outils/chercher-annonces.mjs --pays=BE` (ou `LU`, ou `FR --region=GES` pour une région française) lit les sites des restos et sort ceux qui contiennent le mot « halal », à relire avant de compléter `donnees/annonces.json`.

Pour ne relire qu’un pays voisin, ajouter `--pays=BE` ou `--pays=LU` à l’une de ces commandes.

## Belgique et Luxembourg

Un fichier par pays, `belgique.mjs` et `luxembourg.mjs`, contient ses communes, sa recherche d’adresses et la mise en forme de ses fiches. `pays.mjs` les réunit. Un resto étranger porte `"country": "BE"` ou `"LU"` dans les données.

- Les noms de villes se cherchent dans toutes les langues du pays. La liste vient de `outils/maj-communes.py`, à relancer seulement si des communes fusionnent.
- Au 31/12/2026, AVS, Achahada et la Mosquée de Lyon n’y ont aucun resto agréé, et presque aucun site de resto ne nomme son certificateur. Presque tout y est donc « Déclaré halal » ou « À vérifier ».
- Au Luxembourg, la [loi du 27 juin 2018](https://data.legilux.public.lu/file/eli-etat-leg-loi-2018-06-27-a537-jo-fr-pdf.pdf) (article 9) impose l’étourdissement avant toute mise à mort.

## Tests

```
node --test
```

## Certifications

L’onglet Certifications décrit chaque organisme. Les textes sont dans `public/certifs.js`, relevés sur le site de chacun le 31/12/2026.

- **Avec leur liste de restos** : AVS, Achahada, Mosquée de Lyon, Assalam (mosquée de Tomblaine, autour de Nancy).
- **Reconnus quand un resto les annonce** : Halal Services, Alajna, Altakwa, EHT, HMC, Halal Verif, et HAC, Khalis, Deeni dont les critères n’ont pas été trouvés.
- **Écartés** : Mosquée de Paris, SFCVH, Mosquée d’Évry, HQC, Halal Correct.

Les critères d’Alajna viennent seulement de la grille de Tawakkoul : aucun site officiel trouvé.

## Photos

Quand on ouvre une fiche, l’appli cherche dans l’ordre : l’image publiée par le certificateur, puis les photos du site du resto. Elles s’affichent depuis leur site, rien n’est copié. Le lien « Voir la rue » ouvre une vue libre de Panoramax, qui montre parfois le voisin.

Pour avoir les photos, la note et les horaires de Google dans la fiche, il faut une clé personnelle :

1. Sur https://console.cloud.google.com, crée un projet et active la facturation. Au 31/12/2026, Google offre 10 000 fiches par mois, puis facture 1 $ les 1 000.
2. Active « Maps JavaScript API », « Places API (New) » et « Places UI Kit ».
3. Crée une clé, limite-la à ces trois services et au site `http://localhost:4180/*`, puis fixe un quota de 300 demandes par jour pour ne jamais payer.
4. Colle la clé dans `donnees/cle-google.txt`. Ce fichier n’est jamais envoyé sur GitHub.

La clé de démo gratuite de Google ne suffit pas : elle n’inclut pas les photos.

## Police

Archivo, sous licence libre SIL OFL (texte dans `public/lib/archivo-OFL.txt`), est hébergée dans l’appli : rien n’est demandé à Google.
