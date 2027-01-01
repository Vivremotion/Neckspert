# Protocole de prise réelle — placement d'une phrase

Ce document décrit comment enregistrer et annoter une prise de phrase pour le banc hors ligne
(`scripts/corpus/phraseBench.ts`). Les données restent privées : elles vivent dans un répertoire
hors git (voir `.gitignore`, entrée `/phrase-takes/`).

## Matériel

- Guitare, jack ou micro selon la condition à tester.
- Métronome audible dans le casque (jamais dans le micro pendant la prise).
- Logiciel d'enregistrement capable d'exporter un WAV mono 16 bits.
- Un éditeur audio avec affichage de la forme d'onde (Audacity, par exemple).

## Déroulement de la prise

1. **Choisir une grille simple.** Une mesure 4/4, deux accords (par exemple Dm7 sur le temps 1,
   G7 sur le temps 2). Noter le tempo exact.
2. **Enregistrer le clic seul.** Une mesure de métronome sans jouer. Ce fichier sert à vérifier
   la latence de la chaîne d'enregistrement.
3. **Jouer la phrase.** Improviser sur la grille au clic, en laissant des silences, des notes
   tenues et des syncopes. Jouer plusieurs passages si possible.
4. **Exporter le WAV.** Mono, 16 bits, sans normalisation ni effet.

## Annotation

Créer un fichier `annotations.json` à côté du WAV, au format décrit dans
`scripts/corpus/phraseAnnotations.ts`. Pour chaque attaque jouée :

- **`timeSec`** : l'instant de l'attaque audible dans le WAV, lu sur la forme d'onde (le début
  du transitoire, pas le pic). Précision visée : 5 ms.
- **`midi`** : la hauteur jouée si elle est connue avec certitude, `null` sinon. Ne pas deviner.
- **`rangeIndex`** : l'index de l'accord sous lequel la note a été jouée (0 pour le premier
  accord, 1 pour le second, etc.).
- **`ambiguous`** : `true` si l'attaque est ambiguë (double attaque indiscernable, bruit confondu
  avec une note, etc.). Les cas ambigus sont exclus des dénominateurs.

Renseigner aussi :

- **`tempoBpm`** : le tempo du métronome pendant la prise.
- **`grid`** : la grille jouée (mesures, temps, symboles).
- **`latencyMs`** : la latence de la chaîne, mesurée sur le fichier clic seul (décalage entre le
  clic attendu et le clic entendu). Mettre 0 si inconnue et le signaler dans `origin`.
- **`origin`** : une chaîne libre décrivant la provenance (par exemple
  `"author-guitar-di-2027-01-02"`).
- **`clicks`** : les instants des clics du métronome dans le WAV, pour distinguer le clic prévu
  de l'attaque jouée.

## Commande

```sh
node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs \
  scripts/corpus/phraseBench.ts /chemin/prive/annotations.json /chemin/prive/sortie \
  --divisions=1,2,3,4 --window=30 --match-threshold=150
```

Le rapport JSON et le résumé Markdown sont écrits dans le répertoire de sortie. Recommencer avec
`--window=20` pour comparer les deux demi-fenêtres provisoires.

## Ce qui manque à ce jour

Aucune prise de phrase annotée indépendamment n'est disponible. Les 43 prises de `corpus/raw`
sont des exercices noter, ancrer et forme : leurs événements prescrits ne prouvent pas les
instants joués et ne sont pas transformés en vérité terrain. La calibration du placement reste
ouverte. Aucune conclusion acoustique ne peut être tirée des cas synthétiques des tests.
