# Lot 4 — Choisir son niveau, suivre la grille et relire sa phrase

Refs #23. Base du lot 3 fusionné. Branche locale dédiée. Voir la spec du 30 décembre sur les ensembles et le test phraseSession.spec.ts. Les décisions produit du volet E restent la référence.

Le joueur ouvre la bibliothèque, choisit la difficulté, improvise au clic sur les notes des triades successives et comprend au bilan quelles attaques étaient dans la triade et dans le temps. Le jeu reste libre, silences et répétitions compris.

## 1. Choix dans la bibliothèque

- Entrer par LibraryScreen, la route session et son analyse des paramètres. Exposer un choix accessible, numéroté à partir de 1, seulement pour une entrée jouable à niveaux manuels. Choisir le premier par défaut. Conserver la difficulté au démarrage et pendant la séance. Ne rien écrire dans les préférences.
- Transmettre le niveau à startExercise. Préserver les anciens liens, les routines, les exercices automatiques et les lancements sans choix. Tester navigation clavier, retour et paramètre invalide sans démarrage silencieux à un niveau différent. Les entrées importées suivent le même chemin que le catalogue.

## 2. Lecture de la grille

- Suivre un passage continu depuis son présentateur jusqu’à la vue. Réutiliser la représentation de grille et les instants du transport. Montrer la consigne et la progression harmonique dès le décompte, distinguer la case courante et rendre le prochain changement lisible. Jamais de seconde horloge. Les plages consécutives du même symbole restent distinctes.
- Tests au décompte, sur une frontière dans la mesure et à la reprise. Vérifier deux passages et l’arrêt. Garder les autres vues inchangées. Respecter DESIGN.md, les consignes UI, la langue active et la taille minimale du texte.

## 3. Bilan détaillé

- Repartir des tentatives et du relevé versionné. Ajouter au bilan un détail lisible par passage et par attaque, avec la hauteur réellement lue, l’appartenance et le placement distincts. Afficher l’écart signé en ms lorsqu’il existe. Rattacher l’attaque au bon changement avec les données conservées. Aucune invention si une ancienne donnée manque.
- Distinguer silence, illisible, hors fenêtre et placement non évalué. Tester le bilan relu après fermeture, un exercice inconnu du catalogue et les anciens bilans. Pas de note globale ni de carte. Limiter le coût d’affichage des longues séances.
- Conserver les vues communes et le contrôleur indépendants des identifiants concrets. Si un champ manque, étendre au minimum le contrat de lecture, compatible avec les anciennes données. Aucun changement de capteur ou de jugement.

## 4. Premier exercice et preuve de bout en bout

- Écrire le premier exercice dans les données du catalogue, sur une grille existante en 4/4 dont les triades changent. Réutiliser grid-reading, change-triad, le jugement phrase et les divisions [1,2,3,4]. À défaut de valeur produit déjà fixée, prendre provisoirement le tempo 100 et les demi-fenêtres 30 et 20 ms de la preuve du lot 3. Expliciter ces hypothèses. Pas de nouvelle routine imposée, ni de modification des parcours existants.
- Exécuter un parcours réel depuis la bibliothèque jusqu’au bilan via le test fonctionnel Chrome avec micro simulé. Exercer le niveau 2, au moins deux changements et le bilan. Vérifier affichage étroit, textes français et anglais et absence d’erreurs. Compléter les tests ciblés au besoin. Documenter le protocole de jeu manuel. La validation acoustique reste au lot 5.

## Livraison locale

Tests de comportement avant correction. Commits locaux cohérents par étape. Avant passation, exécuter npm test, npm run check, npm run build, Prettier sur les fichiers modifiés et git diff --check. Faire tourner scripts/functional-ui.mjs seul, hors build, avec les quatre ports locaux indiqués, sans toucher aux serveurs existants. N’arrêter que ses propres processus. Standard de preuve du lot 3. Signaler toute vérification non exécutée. Ne pas publier ni fusionner le lot 4.
