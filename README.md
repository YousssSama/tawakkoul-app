# Mes restos halal

Carte des restos halal en France, avec le label de chacun et la preuve qui va avec. L'appli tourne en local, sur son propre ordinateur.

## Lancer l'appli

Il faut [Node.js](https://nodejs.org) 22 ou plus récent. Aucune dépendance à installer.

```
node server.mjs
```

Puis ouvrir http://localhost:4180. Sous Windows, on peut aussi double-cliquer sur `lancer.cmd`.

## Chercher

Le même champ accepte une ville, une adresse ou le nom d’un resto. Pour un resto, l’appli liste toutes ses adresses en France, de la plus proche à la plus lointaine, même avec une faute de frappe. On peut préciser la ville : « quick nancy ».

Achahada et la Mosquée de Lyon ne permettent pas de chercher par nom. L’appli vérifie leurs listes autour des cinq premières adresses, de chaque fiche ouverte, et des fiches visibles à l’écran dont le site annonce un de ces deux labels. Un resto présent seulement chez eux, loin de la zone affichée, peut donc manquer.

## Ce que veulent dire les catégories

| Catégorie | Sens |
|---|---|
| AVS, Achahada, Mosquée de Lyon, Assalam Tomblaine | Le resto figure sur la liste officielle de l'organisme |
| Viande certifiée | Le resto annonce une viande certifiée, sans être lui-même agréé |
| Déclaré halal | Indiqué halal sur une base ouverte, sans certificat vérifié |
| À vérifier | Cuisine souvent halal, mais personne ne l'a précisé |

Une catégorie sans resto dans la zone n'est pas affichée. « Déclaré halal » et « À vérifier » sont décochés par défaut.

## D'où viennent les données

- **AVS, Achahada, ARGML (Mosquée de Lyon), Mosquée de Tomblaine** : lues en direct sur leurs sites. Rien n'est copié dans ce dépôt.
- **OpenStreetMap** (`donnees/osm-france.json`) : © les contributeurs d'OpenStreetMap, licence [ODbL](https://www.openstreetmap.org/copyright).
- **Overture Maps** (`donnees/overture-halal.json`) : [Overture Maps Foundation](https://docs.overturemaps.org/attribution/).
- **Sites des restos** (`donnees/viande-certifiee.json`) : la phrase qui cite le label, avec le lien.
- **Adresses** : Géoplateforme (IGN).

Une certification peut changer : vérifier sur place ou auprès de l'organisme.

## Mettre à jour

```
node outils/maj-osm.mjs        # OpenStreetMap, aussi fait tout seul chaque semaine
node outils/maj-viande.mjs     # relit les sites des restos
python outils/maj-overture.py  # Overture Maps, demande le module duckdb
```

## Tests

```
node --test
```

## Certifications

L’onglet Certifications décrit chaque organisme. Les textes sont dans `public/certifs.js`, relevés sur le site de chacun le 31/12/2026.

- **Avec leur liste de restos** : AVS, Achahada, Mosquée de Lyon, Assalam (mosquée de Tomblaine, autour de Nancy).
- **Reconnus quand un resto les annonce** : Halal Services, Alajna, Altakwa, EHT, HMC, et HAC, Khalis, Halal Verif, Deeni dont les critères n’ont pas été trouvés.
- **Écartés** : Mosquée de Paris, SFCVH, Mosquée d’Évry.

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
