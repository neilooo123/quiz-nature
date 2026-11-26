# Quiz Nature

Application web de quiz naturalistes (oiseaux, mammifères, papillons…), en HTML, CSS et JavaScript,
sans installation ni outil de compilation. Elle est hébergée sur GitHub Pages.

**Site en ligne :** https://neilooo123.github.io/quiz-nature/

## Parcours

1. Choisir un taxon (Ornithologie, Mammifères, Lépidoptères).
2. Choisir un quiz (Cris oiseaux, Vocabulaire nature, chiroptères : répartition, noms latins, familles, envergure).
3. Cocher les espèces sur lesquelles portera le quiz (et le type de questions, s'il y en a plusieurs).
4. Répondre (liste, propositions ou réponse à écrire) : vert si c'est juste, rouge sinon.
5. « Mettre fin au quiz » affiche le résumé des questions et le score.

Depuis l'écran de sélection, « Réviser » ouvre des cartes de révision sur les espèces cochées : on retourne
la carte pour voir la réponse, puis « Je connais » (la carte est retirée, mémorisé dans le navigateur) ou
« Encore en révision » (elle revient en fin de paquet).

## Tester sur son ordinateur

Double-cliquer sur `index.html` suffit. Avec Python, on peut aussi lancer un petit serveur :

```bash
python -m http.server 8000
```

puis ouvrir http://localhost:8000.

## Ajouter ou modifier des chants d'oiseaux

1. Déposer les MP3 dans `sources audio oiseaux/` (nom de fichier : `NN Nom de l'oiseau.mp3`, par ex. `12 Fauvette des jardins.mp3`).
   Chaque sous-dossier de `sources audio oiseaux/` devient une section de l'écran de sélection (ex. « Oiseaux d'eau et limicoles ») ;
   les MP3 posés directement dans ce dossier vont dans « Passereaux et autres ».
   Ce dossier n'est pas envoyé sur GitHub.
2. Si besoin, corriger un nom, ignorer un fichier ou renommer une section dans `tools/corrections-noms.json`.
3. Lancer le script, qui copie les sons dans `media/` et met à jour `data/oiseaux-chants.js` :

   ```bash
   python tools/generer-chants.py
   ```

4. Publier :

   ```bash
   git add -A
   git commit -m "Ajout de nouveaux chants"
   git push
   ```

   Le site se met à jour en une à deux minutes.

## Ajouter du vocabulaire

1. Ouvrir `data/vocabulaire.tsv` et coller les lignes du tableur à la suite : 4 colonnes séparées par des
   tabulations, **Nom**, **Définition**, **Thème** (plusieurs thèmes séparés par « ; »), **Sources**.
2. Lancer le script, qui met à jour `data/vocabulaire.js` :

   ```bash
   python tools/generer-vocabulaire.py
   ```

3. Publier comme pour les chants (`git add -A`, `git commit`, `git push`).

## Ajouter des cartes de répartition de chiroptères

1. Déposer les images dans `sources chiroptère/Chiroptère répartition/`, une par espèce, nommée par le nom de
   l'espèce (ex. `Grand rhinolophe.png`). Ce dossier n'est pas envoyé sur GitHub.
2. Lancer le script (il faut Pillow, à installer une seule fois avec `python -m pip install pillow`) :

   ```bash
   python tools/generer-cartes-chiros.py
   ```

   Il retire le titre de chaque carte (qui donnerait la réponse), enregistre l'image sous un nom neutre dans
   `media/chiropteres/repartition/` et met à jour `data/chiropteres-repartition.js`.
3. Publier comme pour les chants.

## Modifier les fiches des chiroptères (noms latins, familles, envergures)

1. Modifier le tableau `sources chiroptère/Leschirosformes.ods` (une ligne par espèce). Le script lit les
   colonnes « Nom Vernaculaire », « Nom latin », « Famille » et « Taille Envergure(mm) ».
2. Lancer le script, qui corrige l'orthographe connue (dans le script) et met à jour `data/chiropteres-fiches.js` :

   ```bash
   python tools/generer-fiches-chiros.py
   ```

3. Publier comme pour les chants.

## Photos des espèces (iNaturalist)

Chaque oiseau et chaque chiroptère a 2 photos venues d'[iNaturalist](https://www.inaturalist.org/), sous licence
CC0, CC BY ou CC BY-NC. L'auteur et la licence sont affichés sous chaque photo (obligatoire).

1. Lancer le script, qui retrouve chaque espèce sur iNaturalist, choisit les photos et les réduit dans `media/photos/` :

   ```bash
   python tools/generer-photos.py
   ```

   Il ne traite que ce qui manque (nouvelles espèces) ; `--refaire` re-télécharge tout.
2. Pour corriger une espèce mal reconnue ou écarter une photo, modifier `tools/photos-taxons.json`
   (« taxon » : numéro de l'espèce sur iNaturalist ; « photos_exclues » : numéro de la photo, à la fin de son lien),
   puis relancer le script.
3. Publier comme pour les chants.

## Ajouter un quiz

- Décrire le quiz dans `js/catalogue.js` (taxon, nom, type, fichier de données).
- Charger son fichier de données dans `index.html` (`<script src="data/…js">`).

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `index.html` | Page unique de l'application |
| `css/style.css` | Apparence (clair/sombre, mobile) |
| `js/catalogue.js` | Liste des taxons et des quiz |
| `js/app.js` | Navigation et affichage des écrans |
| `js/quiz.js` | Moteur de quiz : tirage des questions, score |
| `js/combobox.js` | Liste déroulante avec recherche (style shadcn/ui) |
| `js/outils.js` | Fonctions partagées (icônes, recherche sans accents…) |
| `tools/generer-chants.py` | Préparation des sons et des données |
| `tools/generer-cartes-chiros.py` | Recadrage des cartes de répartition des chiroptères |
| `tools/generer-fiches-chiros.py` | Fiches des chiroptères (`Leschirosformes.ods` → `data/chiropteres-fiches.js`) |
| `tools/generer-photos.py` | Photos des espèces depuis iNaturalist (`data/photos-especes.js`) |
| `tools/generer-vocabulaire.py` | Préparation du vocabulaire (`data/vocabulaire.tsv` → `data/vocabulaire.js`) |
