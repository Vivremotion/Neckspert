# Chantier 3 — Ensembles admis et formes pleines (#23)

## Contrat du lot 3 — séance

Le service lance un exercice seul avec `startExercise(id, { level: 2 })` pour choisir le deuxième niveau manuel. Ce choix vaut pour la séance entière. Le mode automatique conserve le comportement antérieur. Un passage descriptif sans niveaux n'a pas de progression. Une figure à résultat booléen accepte aussi le choix manuel.

Le changement entendu et sa triade ou son matériau écrit déterminent l'appartenance. En rythme contraint, une attaque dans la tolérance d'une position est attribuée à sa plage, indépendamment de la hauteur. Sinon, sa plage reste celle de l'instant corrigé. Sans divisions, le placement est inconnu. Le relevé par attaque est conservé sans décision globale. Le [guide des fichiers](../../fichiers-de-definitions.md#une-phrase-sur-une-grille) décrit les limites et l'exemple Dm7 → G7.

Le lot 4 expose le choix et la lecture du bilan au joueur. Les essais synthétiques du lot 3 ne valident pas la perception du placement sur guitare. Au lot 5, comparer sur prises annotées la tolérance à différents tempos, les chevauchements, les syncopes tenues, les réattaques proches et les erreurs de détection. Mesurer séparément la résolution des attaques et leur attribution temporelle.

Proposition du 30 décembre 2026, à discuter avant tout plan d’implémentation. Elle remplace le brouillon qui imposait une note sur chaque premier temps. Cette contrainte changerait l’exercice d’improvisation. Le corpus, les supports et les définitions qui en seraient tirées restent privés. Les exemples ci-dessous sont des cas de test inventés.

## Conclusion de l’étude

Le besoin commun est de déterminer **quelles hauteurs sont admises pendant un passage musical**. La façon de les jouer et le critère de réussite relèvent de l’exercice. À harmonie égale, jouer une note au choix, faire entendre plusieurs notes successives et plaquer une forme sont trois tâches distinctes.

La lecture des 43 fiches Markdown fait ressortir huit usages possibles d’un ensemble de notes et sept des formes simultanées. Six autres fiches peuvent réutiliser les degrés, les symboles ou les positions. Pour 21 fiches, le besoin principal est ailleurs. Une fiche demande de consulter sa partition. Ce classement par usage principal inclut des variantes. Il ne démontre ni que les 15 exercices sont livrables avec #23 seul, ni que les pièces jointes confirment tous les doigtés.

Deux cas guident la conception du volet E. Dans le premier, le matériau découle de la triade du symbole courant. Dans le second, l’auteur choisit une gamme différente selon le contexte harmonique. Il faut pouvoir changer de matériau en gardant la même grille et la même règle temporelle. Inversement, sur un même matériau, on doit pouvoir changer de règle temporelle sans réécrire l’harmonie.

| Besoin                                           | Deux usages réels au minimum                                                 | Conséquence                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Appartenance à un ensemble de hauteurs           | Improvisation sur triades et improvisation modale                            | Réutiliser la sélection et le jugement de membre                             |
| Choix du matériau par changement                 | Triade de substitution et pentatonique décalée                               | Distinguer harmonie affichée et matériau demandé                             |
| Plusieurs événements sans rythme écrit           | Phrasé sur triades et exploration d’une gamme                                | Observer toutes les attaques dans un intervalle, indépendamment du placement |
| Réalisations simultanées sur quatre à six cordes | Accords ouverts et accords mobiles                                           | Séparer la construction des formes de leur reconnaissance                    |
| Choix de famille                                 | Travail de plusieurs formes d’un accord et cadence dans différents registres | Générateur sélectionné par les données, puis filtres existants               |
| Degrés composés                                  | Empilement de tierces et accompagnement enrichi                              | Garder orthographe et registre avant toute réduction à une classe            |

L’étude ne suffit pas à justifier une syntaxe d’approches, un détecteur de résolution, une notation de l’intention ou un langage de règles arbitraires. Une partition manquante ne vaut pas un deuxième cas. Les variantes drop 2, drop 3 et shells de #14 restent à éprouver sur des formes de référence.

## Contrat musical à préserver

Exemple de contrôle sur Fa majeur septième, sans imposer de rythme ni de registre au corpus.

| Demande définie par l’auteur                  | La  | Mi  | Fa  |
| --------------------------------------------- | --- | --- | --- |
| Une note de la triade de base                 | oui | non | oui |
| Une note de l’accord complet                  | oui | oui | oui |
| Une note de la triade de La mineur superposée | oui | oui | non |

Une seule hauteur commune ne prouve pas quelle triade le joueur avait en tête. L’union des trois lignes détruirait la distinction travaillée. Pour une tétrade simultanée, aucune de ces notes isolées ne suffit. Pour une suite écrite, l’ordre, l’octave et les instants restent prescrits.

L’appartenance décrit une attaque lisible. Elle ne dit rien à elle seule sur le silence, la couverture de tous les degrés, la qualité du phrasé, la tension ou la résolution. Un accompagnement synchronisé relève du chantier 4. Une grille muette au clic permet de vérifier le moteur, sans valider le travail d’écoute avec accompagnement.

## Audit et frontières

| Existant vérifié dans le dépôt                                               | Limite pour #23                                                                                                                                                    | Décision proposée                                                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `domain/grid/grid.ts`, `gridChanges`, passages et transport                  | Deux symboles identiques contigus fusionnent. La transition du jeu d’accords peut précéder le temps écrit.                                                         | Garder la grille et l’horloge. Distinguer changement harmonique et cible rythmique. Tester la frontière d’écoute avant de réutiliser une transition anticipée.     |
| `domain/grid/symbols.ts`, `domain/music/chord.ts`                            | Le lecteur reconnaît certains symboles sans en produire tous les degrés. `triadOf` réduit volontairement.                                                          | Conserver la projection triade. Ajouter une résolution complète distincte pour #16 et #15.                                                                         |
| `domain/families/core`, `domain/judges/member.ts`                            | Le juge sait déjà tester plusieurs membres. `note-places` part d’une seule classe et décrit une position de guitare.                                               | Ajouter une famille musicale de hauteurs et ses dérivations au registre. Réutiliser `memberJudge`.                                                                 |
| `domain/exercise/round/compile.ts`                                           | Une attente simple accepte une sélection. Une entrée de figure lit ses hauteurs ou déroule une liste dérivée.                                                      | Commencer par une attente simple de test. Ne pas inventer une figure pour une improvisation.                                                                       |
| `domain/time/modes`                                                          | Première réponse et alignement sur cibles écrites ne décrivent pas une quantité libre de notes.                                                                    | Séparer l’appartenance du choix des attaques évaluées. Voir la règle retenue ci-dessous.                                                                           |
| `application/sets/chordGrid.ts`, `seriesSensors.ts`, `domain/sets/change.ts` | Le présentateur de changement déclare uniquement le capteur d’accords. La tentative suppose une lecture d’accord.                                                  | Sélectionner la présentation et les capteurs à partir du contrat des attentes. Conserver une réponse de hauteur typée, sans la convertir en forme.                 |
| `application/session/series/recordResponse.ts`                               | Hors cycle, le code lit une `ResponseValue`. `RoundOutcome.success` est obligatoire.                                                                               | Avant un troisième verdict, isoler la projection vers la tentative, le bilan et la progression. Ne jamais fabriquer une réussite pour une observation descriptive. |
| `domain/music/voicing.ts`, `families/guitar/chordShapes.ts`                  | Le voicing accepte déjà doublures et omissions. L’énumération impose des écarts strictement positifs inférieurs à l’octave. La famille génère des triades serrées. | Conserver les identités et les contraintes des triades. Rendre les règles d’espacement propres au générateur.                                                      |
| `application/sets/changeExpectation.ts`, `domain/music/candidates.ts`        | Les voisins de grille passent par la triade et le couple majeur/mineur. Les autres candidats comparent des listes de même taille.                                  | Construire les contre-exemples de chaque famille, dont omissions et altérations. Distinguer candidats entendus et réponses admises.                                |

### Du symbole à la réponse

1. **Musique.** Partir du changement et des paramètres résolus de l’exercice. Produire des degrés orthographiés depuis le symbole ou un matériau explicitement associé par l’auteur. La grille garde son symbole. La projection ne dépend ni du manche ni du micro. Garder la basse écrite séparément. N’ajouter aucune convention implicite sur les omissions.
2. **Hauteur seule.** Dans `families/music`, dériver l’index de la famille depuis le changement. Enregistrer les dérivations musicales à côté de celles de guitare. Pour une réponse à octave libre, comparer des classes de hauteur, en conservant le MIDI effectivement joué. Pour un registre imposé, conserver les hauteurs absolues. Éviter de parcourir les cases pour définir un ensemble musical. Une restriction de position passe par le module instrumental et n’autorise aucune déduction sur la corde entendue.
3. **Forme simultanée.** Dans le module guitare, générer des distributions de degrés puis des réalisations. Appliquer les filtres de sélection existants. Un groupe de notes identiques à l’écoute peut correspondre à plusieurs positions. Si toutes sont admises, accepter le son sans attribuer un doigté. Si la consigne exige de les distinguer, signaler la limite avant le jeu. Le barré physique ne se déduit pas de l’accord.
4. **Application.** Vérifier au chargement la compatibilité entre contenu, capteur, présentation et mode de jugement. La présence du capteur dans `SESSION_SENSORS` ne suffit pas. S’appuyer sur les registres et les contrôles de définitions. Aucun identifiant d’exercice, de famille concrète, de capteur ou de grille dans le contrôleur, le compilateur générique ou les vues communes.

Conserver le format actuel de sélection et les paramètres quand ils suffisent. Pour une association écrite par l’auteur, éprouver d’abord une table de données limitée aux contextes du passage, avec erreur localisée si une entrée nécessaire manque. Une même harmonie peut revenir dans deux contextes différents. Ne pas indexer définitivement cette table par le seul symbole avant d’avoir testé ce cas. Aucune nouvelle syntaxe publique arrêtée ici.

### Exercice directeur — décision de l’auteur

**Toutes les notes jouées doivent appartenir à la triade de l’accord courant.** La répétition d’un seul degré est permise. Aucune obligation de couvrir les trois degrés ni d’attaquer à l’arrivée de l’accord. Une bonne note ne rachète pas une note étrangère. La qualité esthétique, la conduite des voix et le contrepoint restent hors du jugement.

**Le joueur invente son rythme.** Pour cet exercice en 4/4, il peut mêler noires, croches, triolets de croches et doubles croches, avec des silences et des syncopes. Seul le placement des attaques est contraint. Aucune durée de note, fin de son, densité ou suite rythmique n’est prescrite. Une note tenue ne crée pas une nouvelle attaque au changement d’accord. La précision des départs ne mesure pas la netteté des fins de notes.

### Deux dimensions de jugement indépendantes

- **Écoute.** L’ancrage actuel (`catalog/chords.json`) demande une fondamentale à un instant donné puis laisse une plage pour la première réponse d’accord, avec correction possible. Garder ce comportement. Pour observer une phrase, maintenir la plage ouverte jusqu’à sa fin et évaluer chaque attaque distincte. Une révision de lecture de la même attaque remplace la lecture provisoire, sans créer de note supplémentaire.
- **Contenu.** Réutiliser le jugement de membre sur chaque hauteur lisible. Une attaque mal placée reste examinée pour sa hauteur. Une hauteur illisible reste inconnue. Conserver l’instant si l’attaque est fiable.
- **Placement.** Le moteur doit accepter une plage sans contrainte de subdivision. Lorsqu’un exercice en donne, comparer les instants corrigés de la latence aux positions autorisées du transport. Une fausse note peut être bien placée. Garder séparément les écarts signés et les effectifs de chaque mesure. Une position inoccupée n’est jamais une cible manquée. Une plage silencieuse n’apporte aucune preuve de réussite.
- **Intégration proposée.** Éprouver un mode d’appariement enregistré dans `ROUND_MODES` qui autorise plusieurs réponses pour une attente de durée finie. Vérifier les consommateurs supposant une paire par attente. Composer le contrôle de placement avec le contenu sans faire connaître la triade au moteur du temps. Le jeu libre sans contrôle de placement doit fonctionner avec le même contenu. Les exercices sur figure conservent leurs cibles obligatoires.

### Une même tolérance pour le placement et le changement d’accord

**Décision de l’auteur.** Pour cet exercice, la fenêtre de placement suffit aussi à accepter une attaque légèrement en avance ou en retard au changement. L’exercice écrit sa demi-largeur en millisecondes dans `params.windows.perfectMs`. Un niveau peut la resserrer en surchargeant `windows.perfectMs` indépendamment du tempo. Résoudre cette valeur une fois pour la cible. Aucun paramètre supplémentaire d’anticipation. Les 80 ms de `DEFAULT_RESPONSE_WINDOWS` sont la valeur de repli du moteur. La valeur de départ et les paliers de cet exercice restent à éprouver.

Après correction de latence, associer l’attaque à une position musicale selon le temps seul. Si cette position marque le début de l’accord suivant, juger la hauteur sur la nouvelle triade dès lors que la valeur absolue de l’écart est inférieure ou égale à la tolérance. Conserver l’écart signé. Ne pas essayer successivement les deux triades pour retenir celle qui accepte la note. Une attaque hors fenêtre ne bénéficie d’aucune anticipation supplémentaire.

La transition technique des exercices de grille existants (`gridEarlyMs`, `gridEarlyMaxBeats`) ne définit pas la justesse musicale. Vérifier que la transmission entre tours permet de juger les deux côtés de la fenêtre sans perdre ni compter deux fois une attaque. Conserver les règles des exercices existants.

**Cas de contrôle.** Sur Dm7 → G7, pour une tolérance de test T, un Si à −T comme à +T autour du changement est accepté sur Sol majeur lorsque la position associée est celle du changement. Un Si juste avant l’ouverture de cette fenêtre ne peut pas être validé au titre de G7. Rejouer la même trace avec une tolérance plus étroite et vérifier que les deux décisions suivent le niveau. Un Si joué un temps entier avant et tenu sur G7 reste jugé à son attaque sur Ré mineur. Cette anticipation expressive pourra faire l’objet d’un autre exercice.

### Comment éprouver le placement

En 4/4, les positions possibles dans un temps exprimées en fractions de noire sont **0, 1/4, 1/3, 1/2, 2/3, 3/4**. Le temps suivant recommence à zéro. Un dénominateur commun de 12 sert au calcul, il n’autorise pas les douze positions. Utiliser les fractions du moteur puis la carte de tempo. Comparer aussi au temps voisin, sans remettre le compteur à zéro à chaque attaque.

Le point le plus proche suffit pour décrire un écart. Une tolérance absolue copiée du rappel de notes peut faire disparaître tout pouvoir discriminant. À 100 bpm, le temps dure 600 ms. Sur ces six positions, le plus grand intervalle vaut 150 ms. Toute attaque tombe donc à 75 ms ou moins d’une position. Avec une fenêtre de ±80 ms, même des attaques uniformément aléatoires passent toutes ce contrôle individuel.

**Proposition à tester.** Comparer une association indépendante au point le plus proche et une association chronologique où chaque position facultative accueille au plus une attaque distincte. Dans la seconde, maximiser d’abord le nombre d’associations dans la tolérance, puis minimiser l’écart total. Les attaques excédentaires restent visibles. Ne pas imposer une subdivision unique par temps. Ne pas déplacer la pulsation pour mieux épouser le jeu. Conserver les instants bruts et décider de l’harmonie indépendamment du choix qui rendrait la note juste.

Pour calibrer, comparer plusieurs tempos et plusieurs valeurs de `windows.perfectMs` sur des traces synthétiques puis annotées. Inclure une syncope tenue, un triolet suivi de doubles croches, des attaques isolées, un décalage systématique, une dérive, des attaques groupées autour d’une seule position et un témoin aléatoire. Mesurer les faux rejets et fausses acceptations. Une attaque isolée proche de deux subdivisions ne révèle pas l’intention du joueur. Aucun seuil de publication n’est fixé par cet exemple.

## Ordre de travail proposé

Une seule branche touche le cœur à la fois. Les étapes suivantes sont des preuves à obtenir avant de considérer un lot comme jouable.

1. **E, appartenance.** Deux définitions de test synthétiques, même grille, l’une avec triade dérivée, l’autre avec matériau différent choisi par les données. Réutiliser les degrés existants. Faire varier le matériau sans changement de code ni de grille. Aucun besoin d’attendre la grammaire complète pour cette preuve.
2. **E, séance.** Après essais de placement, vérifier import, décompte, plusieurs changements, tentatives et bilan. Une variante supplémentaire doit s’écrire uniquement en données. Distinguer l’essai au clic de la validation de la séance accompagnée. Comparer la même phrase avec et sans contrôle du placement.
3. **#16, du symbole aux notes, avec #15.** Remplacer l’énumération des suffixes par une grammaire composable, avec tests d’alias, basse, degrés 9, 11 et 13 et altérations. Conserver les identifiants historiques et la lecture des clés de voicings. Les extensions d’un accord ne changent aucune ancienne consigne de triade.
4. **#16, des notes aux cordes, puis #14.** Générer les formes ouvertes et mobiles avant de spécialiser les familles. Borner le calcul avant l’expansion, y compris les candidats voisins. Vérifier concrètement les doigtés de référence. Une faible amplitude de cases ne garantit pas la jouabilité.
5. **#40 et #47, en parallèle côté capteurs.** Vérifier les vrais positifs et les fausses acceptations sur prises annotées tenues à part, par relation, guitare et entrée. Distinguer un verdict musical erroné d’une observation incorrecte. Les tests de domaine ne valent pas validation acoustique.

## Contrôles de non-régression à écrire avant la logique

- **Généricité.** Étendre les tests de frontières existants. Une famille musicale s’exécute sans importer le manche. Une définition de test inconnue du catalogue s’importe et se joue. Aucune extension du cœur pour passer d’une triade à une gamme.
- **Contenu.** Vérifier les trois lignes du tableau sur Fa, deux octaves et une hauteur étrangère. Refuser un ensemble vide, une dérivation incompatible et une combinaison de capteur et contenu inexécutable en nommant l’exercice et le champ.
- **Temps.** Injecter les attaques avant, exactement sur et après une transition, après correction de latence. Chaque attaque appartient au plus à un intervalle. Tester un symbole répété, une lecture provisoire révisée, une pause et une fin anticipée. Conserver les verdicts historiques de première réponse et d’alignement.
- **Persistance.** Relire une ancienne tentative de grille, vérifier les clés des cartes, le plan résolu, les observations, les effectifs et le bilan. Une observation libre ne crée ni carte ni progression implicite.
- **Formes.** Contrôler une corde omise, une doublure, une mauvaise basse, une septième absente, une note déplacée d’une case, des positions acoustiquement équivalentes et l’ordre des candidats. Mesurer le coût sur les cas limites avant de fixer les bornes.
- **Livraison.** TDD, revue indépendante, `npm test && npm run check`, puis test fonctionnel et essai réel pour les changements visibles. Les supports privés ne figurent ni dans les tests publics ni dans les tickets.

## Points à valider en jeu

- Comparer les deux associations sur des phrases enregistrées. Vérifier que la tolérance distingue un jeu précis d’un jeu décalé à plusieurs tempos sans pénaliser les mélanges autorisés.
- Tester les recouvrements entre fenêtres de subdivisions voisines et les égalités de distance. Vérifier que changer uniquement la hauteur ne change jamais la position attribuée.
- Décider sur quelle durée présenter les résultats et comment faire progresser un passage sans observations suffisantes. Ne convertir ni le silence ni une lecture incertaine en succès ou en échec automatique. Le contrat booléen actuel de progression reste à traiter.
