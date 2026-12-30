# Validation de Soneme dans Neckspert

Branche locale `feat/soneme-10`. En attente de validation en jeu réel avant toute fusion. Le premier commit `4392be40` reprend les modifications audio du répertoire de travail qui avaient été testées en jeu. Il sert de référence pour la comparaison. Le moteur historique du dernier commit public de Neckspert est différent.

## Essai dans le navigateur

Lancer `npm run dev -- --host localhost --port 5174 --strictPort` depuis ce worktree. L’origine du port 5174 possède ses propres réglages et sa propre progression. Pour comparer à réglages identiques, arrêter ce serveur puis le relancer sur le même port avec `VITE_DETECTION_ENGINE=local npm run dev -- --host localhost --port 5174 --strictPort`. Recharger la page après chaque changement. Sans cette variable, Soneme est actif. Aucun changement de schéma de stockage.

1. Choisir la même entrée et le même gain que d’habitude. Refaire la calibration, vérifier sa provenance, son décalage et la stabilité des mesures. Si une interface est utilisée, vérifier aussi la comparaison avec le micro de référence.
2. Essayer [Trouver une note sur une corde](http://localhost:5174/session?exercise=locate-note-string), puis [Ancrer un accord sur sa fondamentale](http://localhost:5174/session?exercise=chord-anchor). Vérifier les notes graves, les répétitions rapides, les aigus et les transitions note seule vers accord.
3. Vérifier pause, reprise et redémarrage. En cas d’écart, conserver le diagnostic avec l’entrée, le gain et le moteur utilisés.

## Paquet privé

Soneme `0.1.0-alpha.0`, commit `5abea939080c2807cf5a21431bef3089c8aaacc5`. Le paquet compilé est local et ignoré par Git. Son intégrité figure dans le lockfile. Une installation directe de cette révision via Git ne fournissait pas le dossier dist. Sur une copie neuve, utiliser Node 22.23.3 et construire l’archive depuis un clone privé contenant ce commit avant npm ci.

```sh
sh scripts/pack-soneme.sh /chemin/absolu/vers/soneme
npm ci
npm test && npm run check && npm run build
```

Le dépôt de Neckspert est public. La CI publique ne dispose pas de cette archive. Avant une éventuelle publication, résoudre la distribution privée et la visibilité du code dans le bundle navigateur. Ne pas ajouter l’archive au dépôt. Conserver les implémentations locales jusqu’à validation. Le sélecteur local est un retour fonctionnel avec le paquet installé. Pour se passer du paquet, la référence autonome reste le premier commit de la branche.

## Périmètre

Soneme fournit AttackTracker, AttackPitchReader, createNoteTracker et createChordMatcher. Le capteur d’attaque reste partagé entre la calibration, les notes et les accords. Neckspert conserve la capture, le gain, les règles de rejet, les candidats, le jugement et le journal. Le lecteur de note continue de dater chaque réponse à l’attaque. La plage reste 35–84 inclus. Les tests à 44,1 et 48 kHz acceptent 83 et 84 et rejettent 85 et 88. Le profil guitare étendu de Soneme et les sorties MIDI restent désactivés.

Un premier rejeu a montré des rapports d’accord différents. Soneme date la fin de fenêtre FFT à l’échantillon près. Le moteur local date la dernière analyse à la fin du bloc reçu et espace les précédentes d’un pas de 21 ms arrondi en échantillons. Le vérificateur conserve cette convention pour le calcul de la médiane glissante. Test aux fréquences 16, 44,1 et 48 kHz.

## Rejeu comparatif

```sh
replay() {
  node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs scripts/corpus/evaluateNotes.ts --compare "$@"
}
replay /chemin/corpus/raw --input=di
replay /chemin/corpus/raw --input=di --fast
replay /chemin/corpus/raw --input=micro
replay /chemin/corpus/raw --input=micro --app-gain
replay /chemin/export-decompresse
```

Le harnais rejoue les mêmes blocs de 512 échantillons et échoue au premier écart entre moteurs sur les attaques, notes, rejets, dates de livraison des notes et rapports d’accord. Les cibles sont des consignes. La première réponse dans la zone enregistrée est retenue. La conformité entre moteurs ne garantit pas la justesse du jeu.

| Entrée | Premières réponses conformes avec chaque moteur | Observations |
| --- | ---: | --- |
| DI, 24 prises | 380/384 | 4 hauteurs différentes de la consigne, 7 notes en plus |
| Micro, 6 prises | 94/94 | 8 notes en plus sans gain, 9 avec le gain mémorisé |
| Montage DI à 100 ms | 381/384 | 3 absences, aucune note en plus |
| 4 exports DI du 29 décembre | 89/98 | 38/38 essais contestés conformes |
| Extrait micro du 30 décembre | 2/4 | 1 mauvaise hauteur et 1 absence |

Les 1 166 rapports d’accord, dont 352 finaux, coïncident sur les quatre exports comportant les attentes d’accord. Un export DI sans ces attentes contribue uniquement aux notes. Le nombre de rapports ne mesure pas un taux de réussite des accords. Le test de décalage simulé retrouve 30 ms et les tests des clics enregistrés passent. Chrome avec micro simulé atteint la deuxième consigne des deux exercices. La boucle matérielle et le jeu réel restent à valider.
