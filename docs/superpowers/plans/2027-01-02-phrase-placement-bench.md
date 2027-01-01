# Lot 5 — Banc hors ligne d'éprouvette du placement d'une phrase

Refs #23. Base du lot 4 fusionné (`d52f2669`). Branche locale dédiée `plan/23-calibration`. Voir la spec du 30 décembre sur les ensembles et formes pleines, section « Comment éprouver le placement ».

Le lot 4 a livré `grid-phrase` : le joueur improvise sur une grille, le moteur attribue chaque attaque à une plage et à une position. Le lot 5 ne change rien au produit. Il construit un banc hors ligne qui compare, sur des prises annotées indépendamment, ce que la chaîne audio de production détecte à ce que le guitariste a réellement joué : combien d'attaques sont retrouvées, combien sont attribuées à la bonne plage, avec quelle erreur temporelle. Le tempo 100 et les demi-fenêtres 30 et 20 ms restent provisoires.

## Ce que le banc mesure

Deux chemins distincts, sans score global trompeur :

- **Horloge idéale injectée** : les instants de vérité terrain, corrigés de la latence une seule fois, sont injectés directement dans le calcul de placement de production (`subdivisionTimes` puis `placeAttacks`). Ce chemin isole le moteur du temps de toute la chaîne audio.
- **Chaîne audio** : le WAV est rejoué à travers le détecteur d'attaques de production (`WebAudioAttackDetector`) et le détecteur de notes (`PresenceNoteDetector`), puis les attaques détectées passent par le même calcul de placement. Ce chemin mesure la chaîne complète.

Pour chaque chemin, le rapport distingue : pertes (attaques jouées non retrouvées), doublons (attaques détectées en trop), illisibles (hauteur non lue), erreurs de hauteur (hauteur lue différente de l'annotée), décalages signés et absolus (détecté moins vérité terrain), attribution de plage (plage attribuée vs plage attendue) et placement (dans ou hors fenêtre, par tempo et tolérance). Chaque effectif a son dénominateur explicite.

## Annotations minimales

Le format d'annotations est indépendant de la prédiction. Il décrit ce qui a été joué, pas ce que le moteur devrait trouver. Voir `scripts/corpus/phraseAnnotations.ts` pour le contrat exact et `docs/protocole-prise-phrase.md` pour comment annoter une prise.

Distinguer quatre instants : le clic prévu (métronome), l'attaque jouée (vérité terrain, référencée dans le WAV), l'attaque détectée (sortie du capteur) et l'arrivée du résultat (quand le détecteur de notes produit sa lecture). La latence est appliquée une seule fois, à l'entrée.

## Appariement

L'appariement entre attaques détectées et vérité terrain est reproductible, biunivoque, et n'utilise ni la justesse de la hauteur ni les fenêtres de placement comme critère. Seul compte l'écart temporel, avec un seuil explicite et documenté. Les cas ambigus annotés sont écartés du calcul.

## Ce qui manque

Les 43 prises existantes de `corpus/raw` sont des exercices noter, ancrer et forme. Leurs événements prescrits ne prouvent pas les instants joués : elles ne sont pas transformées en vérité terrain. Aucune prise de phrase annotée indépendamment n'est disponible à ce jour. Le banc est livré avec un protocole court de prise réelle (`docs/protocole-prise-phrase.md`) ; la calibration reste ouverte. Aucune conclusion acoustique ne peut être tirée des cas synthétiques.

## Hors périmètre

Aucun changement au produit, aux capteurs, au calibrage, à la grille anticipée des accords ou à la politique des cartes. Pas d'extension aux tickets #14–16, #40 ou #47. Pas de publication.
