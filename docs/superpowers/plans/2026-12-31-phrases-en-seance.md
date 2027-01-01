# Des phrases sur une grille, au niveau choisi — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Importer une définition inconnue du catalogue, choisir son niveau au lancement et jouer un passage entier. Retrouver après la séance les attaques entendues, leur appartenance au matériau et leur placement, sans note globale d’improvisation ni progression imposée.

**Architecture:** Les niveaux d’exercice et le verdict sont indépendants. La source sert le passage entier dans un tour à plages contiguës. Le compilateur réutilise le modèle de chaque membre. Le moteur du temps attribue une attaque à une seule plage. Un verdict descriptif conserve les deux dimensions dans la tentative habituelle. Le contrôleur reste ignorant du matériau musical.

**Tech Stack:** Node 22.23.3, TypeScript, Vitest server et client, Svelte 5, Dexie, fakes du projet. Aucune dépendance ajoutée.

**Spec:** [Décisions du chantier 3, volet E](../specs/2026-12-30-ensembles-et-formes-pleines-design.md), [hauteurs](2026-12-30-ensembles-de-hauteurs.md), [placement](2026-12-30-phrases-rythme-libre.md). Lot 3 de [#23](https://github.com/Vivremotion/Neckspert/issues/23), base `52974c6d` après [#64](https://github.com/Vivremotion/Neckspert/pull/64). L’auteur a confirmé qu’un exercice peut se passer de progression automatique et que le joueur peut choisir son niveau.

## Ce que le joueur peut faire

Il choisit une difficulté, joue sur la grille au clic et peut laisser un accord entier silencieux. S’il joue un Si un peu avant G7, la même tolérance décide du placement et du passage sur G7. Il peut aussi travailler sans contrôle de placement. Même avec des notes étrangères ou un passage silencieux, il reste au niveau choisi. Il peut refaire la même grille avec une autre tolérance. Le relevé permet de retrouver ce qui s’est passé.

Ce lot livre le moteur, l’import, le service de lancement et les données du bilan. Le sélecteur visuel, le suivi du symbole à l’écran, la restitution détaillée et la première définition du catalogue relèvent du lot 4. Le lot 5 comparera les placements sur des prises annotées. Aucun jugement de beauté, de diversité, de conduite de voix ou d’expressivité. Aucun seuil de densité, de réussite globale ou de promotion inventé pour l’impro.

### Contrat proposé pour ce lot

| Définition                                            | Au lancement                                         | Après chaque tour                                                                  |
| ----------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Sans `levels`                                         | Paramètres de base, aucun choix                      | Aucun état de niveau d’exercice à charger pour décider ni à écrire                 |
| Avec `levels`, `progression` absente ou `"automatic"` | Comportement existant par exercice et portée         | Règles existantes sur un résultat booléen                                          |
| Avec `levels` et `progression: "manual"`              | Niveau demandé pour cette séance, premier par défaut | Le niveau joué reste fixe, aucune lecture décisionnelle ni écriture de progression |

**Hypothèses réversibles.** Choix à l’ouverture d’un exercice seul, identique pour ses différentes portées. Dans une routine, un exercice manuel commence au premier niveau. Aucun dernier choix mémorisé. Le contrat de lancement compte à partir de 1, le domaine à partir de 0. Aucune modification du niveau d’une carte. Les niveaux peuvent changer un paramètre à la fois, par exemple la tolérance à tempo constant. Les valeurs numériques ci-dessous servent aux tests.

**Primitives.** Le choix manuel marche sur une figure à résultat booléen et sur un passage descriptif. L’écoute continue sert la triade et le matériau écrit par l’auteur. **Données.** Grilles, matériaux, divisions, tempo, tolérances, aides et nombre de niveaux viennent du fichier. **Exceptions.** Aucune branche par exercice, instrument, capteur ou grille dans les couches communes.

## Global Constraints

- Mistral exécute seul, dans l’ordre, une tâche et un commit à la fois. Si le skill est indisponible, appliquer ici le même cycle test rouge, correction minimale, test vert et relecture. Revue indépendante de la branche complète ensuite. Aucune automatisation inter-agents.
- Lire `AGENTS.md`, `docs/flux-de-travail.md`, `PRODUCT.md`, `docs/projet.md`, `docs/superpowers/plans/README.md` et les consignes locales des dossiers modifiés. Vérifier la base, le diff, le statut **En cours** et la piste **Cœur** de #23 dans le projet 1 avant de commencer. Travailler dans le worktree isolé. Ne jamais réécrire les changements d’autrui.
- Vérifier `node -v`, installer dans ce worktree avec `npm ci` si nécessaire. Les chemins abrégés sous une couche partent de `src/lib/`. Les commandes partent de la racine du worktree. Lancer les tests ciblés indiqués au rouge puis au vert. Un rouge de configuration ne prouve rien. Inclure les tests dans chaque commit. Garder la branche intégrable à chaque étape, publier les capacités ensemble à la tâche 9.
- Domaine pur, dépendances vers l’intérieur, composition dans les registres existants. Un seul transport, une source, un chemin d’enregistrement des tentatives. Code et tests en anglais. Documentation en français. Données synthétiques exclusivement. Préserver les sessions, sauvegardes et définitions existantes.
- Positions en fractions de ronde, instants audio en secondes, écarts signés en ms. La latence est retirée une seule fois à l’entrée. Aucun changement de Soneme, du calibrage, de la grille anticipée des accords ni de la politique des cartes.
- Éviter les contournements par cast, les faux succès et les nouveaux chemins de test qui sautent l’import. Si une signature a évolué depuis la base, adapter son point de raccordement et conserver les preuves attendues.

## Review Focus

| Risque                                                         | Preuve exigée                                                                             |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Niveau joué différent de celui demandé ou progression polluée  | Tâches 1–2 et 10, deux lancements, état antérieur et espion sur les écritures             |
| Silence assimilé à un échec ou réussite fictive                | Tâches 3, 5, 8 et 10, résultats mélangés, sauvegarde et bilan relu                        |
| Perte, double comptage ou attribution selon la hauteur         | Tâches 4–7 et 10, traces autour de la frontière et signalements retardés                  |
| Définition acceptée puis injouable, coût non borné             | Tâches 6 et 9, dernier niveau invalide, cumul des plages et véritable import              |
| Fausse preuve par injection ou régression des autres exercices | Tâches 9–11, registres réels, deux matériaux, exercice manuel booléen et catalogue entier |

### Tâche 1 — Décrire les niveaux manuels indépendamment du jugement

**Fichiers.** `domain/exercise/{types,fromJson,levels,validate}.ts` et leurs tests `fromJson.spec.ts`, `levels.spec.ts`, `validate.spec.ts`.

- [ ] **Rouge.** Partir d’un exercice sans cartes à niveaux existant, cloné. Vérifier les trois lignes du tableau et une surcharge de `windows.perfectMs` seule. Refuser un mode inconnu, une valeur non textuelle, un mode explicite sans niveaux, `pass` ou `drop` sur un niveau manuel et un changement automatique `flow.levelChange` en manuel. Ne rien modifier à `params.ladder`.
- [ ] `npx vitest run --project server src/lib/domain/exercise/{fromJson,levels,validate}.spec.ts`
- [ ] **Implémenter.** Ajouter `progression?: 'automatic' | 'manual'` à `ExerciseDefinition` et à la liste des clés lues. Centraliser `progressionOf(definition): 'none' | 'manual' | 'automatic'` dans `levels.ts`. Utiliser les niveaux effectivement écrits avant tout niveau implicite. Garder la résolution des surcharges et les règles historiques de fichiers sans ce champ. Localiser les erreurs au champ fautif.
- [ ] **Vert.** Relancer la commande et `npx vitest run --project server src/lib/domain/exercise/catalog.spec.ts`. Commit `feat: describe manual exercise levels`.

### Tâche 2 — Tenir le niveau choisi du premier tour au dernier

**Fichiers.** `application/app.ts`, `application/definitions/checks.ts`, `application/services/createAppServices.ts`, `application/session/SessionController.svelte.ts`, `application/session/series/exerciseLevels.ts`, `domain/session/policy.ts` si nécessaire. Tests `createAppServices.spec.ts`, `exerciseLevels.spec.ts`, `policy.spec.ts` et `series/rhythmSession.spec.ts`.

- [ ] **Rouge.** Avec une figure manuelle à résultat booléen, démarrer au deuxième niveau. Précharger un état au premier niveau avec des compteurs non nuls. Vérifier le premier tempo, les paramètres résolus, des succès puis des échecs au-delà des seuils habituels, une respiration et une reprise. Le niveau du jeu reste le deuxième, le dépôt reste intact. Relancer sans option, retrouver le premier. Vérifier aussi un exercice automatique avec un état préexistant qui continue sa progression.
- [ ] `npx vitest run --project server createAppServices.spec.ts exerciseLevels.spec.ts policy.spec.ts rhythmSession.spec.ts`
- [ ] **Implémenter.** Étendre `AppServices.startExercise(id, options?: { level?: number })`. Accepter le choix sur les exercices manuels à passages et à cycles. Refuser explicitement avant tout démarrage 0, fraction, NaN, niveau hors liste ou choix sur un exercice sans cette capacité. Refuser une définition manuelle sur une compétence à cartes au contrôle applicatif. Garder `startExercise(id)` compatible. Exposer au lot 4 le nombre de niveaux sélectionnables via l’entrée de bibliothèque, sans relire le registre depuis la vue.
- [ ] Passer le choix validé, converti une fois en index, à travers `playPassages` et `playSession` jusqu’à `ExerciseLevels`. Initialiser `startOf` pour chaque portée, isoler les états manuels de la carte des états chargés, empêcher déplacement, annonce et `put`. Conserver les mécanismes de séries, de respiration et de durée. Contrôler `played`, `reached`, `applyWithinRun` et la préparation du tout premier tour. Distinguer le niveau joué du niveau acquis dans le bilan et la reprise.
- [ ] **Vert.** Relancer les tests, vérifier les deux portées et la routine sans option, puis `npm run check`. Commit `feat: hold the selected exercise level throughout a session`.

### Tâche 3 — Admettre une tentative sans décision globale

**Fichiers.** `domain/time/round.ts`, `domain/types.ts`, `domain/session/{policy,passageSource,played,summary,misses}.ts`, `domain/progress/{stats,success}.ts`, `domain/learning/{procedure,recall}.ts`, `application/session/{AttemptRecorder,SessionController.svelte}.ts`, `application/session/series/exerciseLevels.ts` et `infrastructure/storage/validateBackup.ts`. Tests adjacents et `domain/successBoundary.spec.ts`. Traiter les lecteurs UI du bilan touchés dans `ui/screens/summary/SummaryScreen.svelte` et son test client.

- [ ] **Rouge.** Écrire les tests de réduction suivants sur les fonctions existantes. Une tentative descriptive a `success: null` et `correct: null`. Vérifier aussi `true, null, true` sur un compteur de série et le cas sans tentative.

| Résultats           | Tours joués | Tours évalués globalement | Réussis | Taux   |
| ------------------- | ----------: | ------------------------: | ------: | ------ |
| vrai, inconnu, faux |           3 |                         2 |       1 | 1/2    |
| inconnu             |           1 |                         0 |       0 | absent |

- [ ] `npx vitest run --project server src/lib/domain/session src/lib/domain/progress src/lib/domain/learning exerciseLevels.spec.ts validateBackup.spec.ts`
- [ ] **Implémenter.** Étendre `RoundOutcome.success` et `Attempt.success` à `boolean | null`. Définir une garde commune qui affine les tentatives évaluées. Les verdicts actuels continuent à produire des booléens. Aucun `!!success` ou `success ?? false`. Un tour descriptif est conservé dans l’historique, sans effet sur les compteurs, le niveau, la fatigue, la contestation, le rappel ou FSRS. Ne jamais substituer `correct` à `success`.
- [ ] Recenser les lecteurs avec `rg -n '\.success\b|\.passed\b|\.rounds\b|\.passes\b' src/lib`. Dans `settle` préserver exactement l’état des compteurs sur `null`. Dans `passageSource` distinguer rang non reçu, observation reçue et résultat booléen. Mettre à jour la récence même sans succès. Calculer les parts sur les seuls résultats booléens. Sans dénominateur, aucun passage réussi ou raté, aucune répétition forcée. Conserver les nombres joués séparément des effectifs évalués et masquer tout taux indéfini, y compris au rechargement du bilan.
- [ ] Garder le contrôle de sauvegarde strict. Conserver le refus de `null` sur les relations historiques. L’autorisation limitée à la nouvelle enveloppe validée arrive à la tâche 8, avant toute activation publique. Vérifier les données antérieures.
- [ ] **Vert.** Relancer le ciblage, `npx vitest run --project client SummaryScreen.svelte.spec.ts` et `npm run check`. Commit `feat: keep descriptive attempts outside graded outcomes`.

### Tâche 4 — Transmettre l’instant fiable d’une lecture illisible

**Fichiers.** `application/ports/NoteDetectorPort.ts` à lire, `application/session/{sensors,series/roundRunner}.ts`, `domain/time/{round,modes/types,modes/phrase}.ts`. Tests `sensors.spec.ts`, `series/roundRunner.spec.ts`, `domain/time/modes/phrase.spec.ts` et `domain/judges/phrase.spec.ts`.

- [ ] **Rouge.** Utiliser le faux détecteur de notes avec un vrai `NoteRejection` comportant `time`, `reason`, `attack` et `sustain`. Par exemple 0,695 s brutes et 25 ms de latence donnent 0,670 s. Vérifier ce temps dans la paire, aucune invocation du juge de hauteur, aucune note fabriquée. Vérifier le refus d’un événement illisible sans instant d’attaque fiable et les modes existants inchangés.
- [ ] `npx vitest run --project server sensors.spec.ts roundRunner.spec.ts phrase.spec.ts`
- [ ] **Implémenter.** Le contrat `NoteRejection` donne l’instant d’une attaque. Marquer explicitement cette garantie à sa production dans `sensors.ts`, par exemple `hasOnset?: true` sur l’observation illisible. Garder la correction de latence déjà appliquée. Élargir la donnée d’attaque interne pour transporter la lisibilité. Le mode déclare sa capacité à garder l’instant seul. Respecter ce double filtre dans `RoundRunner.observe`, `offerLate` et `PlanRound.observe`. Aucun nom de capteur dans ces classes.
- [ ] Dans `phrase.ts` garder la lisibilité avec la lecture retenue par instant. Une lecture finale remplace sa provisoire, une provisoire ne dégrade jamais une finale. Préserver une seule attaque. Dans `RoundRunner` désactiver le repli `#judge` sur la première attente quand le jugement est différé. Journaliser les observations brutes et leur lisibilité, sans verdict de hauteur anticipé. Conserver la distinction entre acceptation de l’instant et lecture illisible dans le journal.
- [ ] **Vert.** Prouver le même résultat à réception retardée, une révision lisible au même instant et le rejet d’un autre capteur. Relancer le ciblage. Commit `feat: retain reliable onsets for deferred content judgments`.

### Tâche 5 — Produire un relevé descriptif versionné

**Fichiers.** Créer `domain/time/modes/phraseVerdict.ts` et `phraseVerdict.spec.ts`. Compléter `domain/time/modes/{types,phrase}.ts` et `domain/judges/phrase.spec.ts`. Garder l’injection locale jusqu’à la tâche 9.

- [ ] **Rouge.** Tester le vrai `VerdictMode.outcome` avec le `PlanRound` du lot 2, en remplacement du verdict de capture qui renvoyait toujours vrai. Travailler avec deux plages sur Dm7 puis G7, origine 0,1 s, changement à 0,7 s, 100 bpm, divisions 1, 2, 3 et 4, fenêtre de test 30 ms. Exemple avec la stratégie `nearest`.

| Instant corrigé | Lecture   | Plage | Hauteur   | Placement    |
| --------------- | --------- | ----- | --------- | ------------ |
| 0,100           | Fa 65     | 0     | admise    | 0 ms         |
| 0,400           | Si 71     | 0     | étrangère | 0 ms         |
| 0,625           | Fa 65     | 0     | admise    | hors fenêtre |
| 0,670           | illisible | 1     | inconnue  | −30 ms       |

- [ ] `npx vitest run --project server phraseVerdict.spec.ts src/lib/domain/judges/phrase.spec.ts`. Vérifier `expect(report.attacks).toHaveLength(4)`, deux hauteurs admises sur trois lisibles, trois attaques placées sur quatre. Pour les écarts flottants, employer `toBeCloseTo`. Un son tenu ne crée aucune seconde note.
- [ ] **Implémenter.** Écrire le mode `phrase`, version 1. Contrat indicatif de `verdict.value`, avec le résultat de contenu déjà fourni par le juge. Ne dupliquer ni les sons ni les observations dans `data`.

```ts
type PhraseAttack = {
	expectation: number;
	time: number;
	judged: Judged | null;
	placement: 'inside' | 'outside' | null;
	offsetMs: number | null;
};
type PhraseReport = { attacks: PhraseAttack[] };
```

- [ ] `success` et `correct` globaux valent `null`, même si toutes les attaques sont admises. Garder le MIDI réellement joué dans `judged.answer`, y compris sur une note étrangère. Lecture illisible ou encore provisoire à la clôture, garder l’instant seul pour le placement. En rythme libre, `placement` et `offsetMs` sont nuls. Hors fenêtre, garder `outside` et l’écart nul si aucune position n’est associée. Une attaque comptée dans `extra` possède déjà une paire. Dériver les effectifs du relevé par une seule réduction pure réutilisable par le bilan. Définir un lecteur versionné qui vérifie la forme des données.
- [ ] **Vert.** Rejouer sans divisions, puis sans attaques, avec une seule note répétée et enfin avec un conflit de positions. Vérifier les deux stratégies du lot 2. Le test de hauteur utilise la famille musicale du lot 1. Le module du temps reste indépendant de cette famille. Aucune cible obligatoire ni proportion sur un dénominateur nul. Commit `feat: describe phrase attacks without grading the performance`.

### Tâche 6 — Compiler un passage continu sans perdre l’identité de ses membres

**Fichiers.** `domain/exercise/passage/{round,validate}.ts`, nouveau `domain/exercise/passage/continuous.ts` et son test, `domain/exercise/{validate,checkCost}.ts`, `domain/time/modes/{types,phrase}.ts`, `application/session/series/compilePlan.ts` et son test. Respecter `domain/exercise/passage/boundaries.spec.ts`.

- [ ] **Rouge.** Construire deux membres consécutifs de durées différentes, un temps puis trois en 4/4. À partir du même modèle par membre, obtenir un plan dont les plages sont `[0, 1/4)` et `[1/4, 1)`, la fin et la limite d’écoute à `1`. Le contenu de chaque attente est celui de son propre membre. Vérifier le compteur de mesure sur une grille plus longue et la fusion existante de deux symboles contigus identiques.
- [ ] `npx vitest run --project server src/lib/domain/exercise/passage compilePlan.spec.ts`
- [ ] **Implémenter.** Ajouter une capacité de mode, par exemple `wholePassage?: true` sur `PairingMode`, active sur le mode du lot 2. Résoudre cette capacité depuis le registre, accessible aussi au validateur. Aucune nouvelle clé de grille nécessaire. Dans `continuous.ts` écrire une composition pure de plans déjà compilés. Partir de `passageRound` et `compilePassageRound`, affecter le bon `exerciseLevel` à chaque membre, conserver rang, valeurs et index. Lire la liste ordonnée de `PlannedPassage.items` déjà fournie. Réutiliser le même assemblage depuis l’import et `compilePlan` en jeu. Garder `compileRound` comme compilateur du modèle unitaire, sans récursion.
- [ ] Pour ce premier contrat, exiger une plage par membre du début à sa fin, une même politique, fenêtre et source d’observation. Décaler `at`, `span.until` et recalculer `bar` depuis la somme exacte des longueurs. Conserver un seul prompt, un départ compté et une seule fin d’écoute égale à la longueur totale. Aucune anticipation technique entre les membres. Refuser les dépendances à une réponse précédente, les changements de direction en cours de passage et les formes non prises en charge au chargement.
- [ ] Avant l’expansion, borner la somme des attentes par `MAX_ROUND_EXPECTATIONS`, la longueur par `MAX_ROUND_BARS` et les candidats par `MAX_SUBDIVISION_CANDIDATES`. Réutiliser le calcul du lot 2. Compter aussi le produit des index, membres, niveaux et variantes effectivement vérifiés dans le budget d’import existant. Ne pas construire le produit avant de le borner. Vérifier que le rang final d’un passage trop grand ne provoque aucune génération de positions.
- [ ] **Vert.** Tester une limite atteinte puis dépassée par cumul, un trou, une fin tronquée et une fenêtre différente. Garder un témoin positif et un témoin négatif dans les tests de frontières pour les nouveaux fichiers et les noms de familles ajoutés. Relancer le ciblage. Commit `feat: compose contiguous member plans into one timed passage`.

### Tâche 7 — Servir et fermer le passage une seule fois

**Fichiers.** `domain/session/passageSource.ts`, `application/session/series/{compilePlan,roundRunner}.ts`, `application/session/SessionController.svelte.ts`. Tests `passageSource.spec.ts`, `roundRunner.spec.ts`, `compilePlan.spec.ts`. Conserver les tests de `gestureSession.spec.ts` et `rhythmSession.spec.ts`.

- [ ] **Rouge.** Avec deux membres, un appel à `next` livre un passage complet. Après `record`, le prochain appel ouvre le passage suivant. Vérifier identifiant, rang de départ 0, liste complète, portée, rotation des index, décompte et repos. Une grille historique continue de servir deux tours distincts. Tester également une session silencieuse qui s’arrête à son budget.
- [ ] `npx vitest run --project server passageSource.spec.ts roundRunner.spec.ts compilePlan.spec.ts gestureSession.spec.ts rhythmSession.spec.ts`
- [ ] **Implémenter.** Utiliser la capacité de la tâche 6 dans la source. Pour un passage entier, avancer le curseur une fois jusqu’à la fin, conserver `items` pour le compilateur et les données de passage pour l’historique. Aucun faux membre supplémentaire. Ne pas déduire une réponse précédente de la première note de la phrase. Partager les contrôles de jouabilité et les budgets avec l’import. Tester cette capacité avec le mode fourni explicitement au test avant le raccordement du registre.
- [ ] Traiter séparément la limite musicale `[startS, endS)` et la clôture technique. Réutiliser le délai de réception existant `SETTLE_AFTER_BARS` et le transport. Le tour entier ne chaîne aucun membre. Garantir qu’aucun réveil de `RoundRunner` ne règle le tour à `endS` avant la fin du délai. Découpler au besoin le délai de clôture des mécanismes d’enchaînement et de démonstration propres aux cycles. L’instant corrigé décide de l’admission. Le délai ne prolonge ni l’harmonie ni la tolérance. Ne jamais programmer deux clôtures.
- [ ] **Vert.** À l’horloge simulée, émettre après la fin un rapport d’attaque situé juste avant la fin, puis un autre à la borne exacte. Seul le premier compte. Pause ou abandon avant la fin musicale, abandon du passage incomplet sans résultat. Après la fin, au plus une tentative. Aucun réveil résiduel, aucune boucle de répétition et aucune régression des cycles. Commit `feat: run continuous passages through the existing session transport`.

### Tâche 8 — Enregistrer, relire et résumer le relevé

**Fichiers.** `application/session/series/{recordResponse,compilePlan}.ts`, `application/session/{SessionController.svelte,AttemptRecorder,observationSpan}.ts`, `domain/session/{played,summary,misses}.ts`, `domain/types.ts`, `application/services/createAppServices.ts`, `infrastructure/storage/validateBackup.ts`. Tests `recordResponse.spec.ts`, `AttemptRecorder.spec.ts`, `played.spec.ts`, `summary.spec.ts`, `validateBackup.spec.ts`, `DexieBackup.spec.ts`.

- [ ] **Rouge.** Faire passer un relevé de la tâche 5 dans `roundAttempt` puis dans le dépôt. Espionner `presenter.attemptData` de réponse, qui doit rester inutilisé. Relire la tentative, reconstruire le plan avec `roundPlanFromRecord` et comparer le bilan en mémoire et après réouverture. Recommencer avec un passage silencieux.
- [ ] `npx vitest run --project server recordResponse.spec.ts AttemptRecorder.spec.ts played.spec.ts src/lib/domain/session/summary.spec.ts validateBackup.spec.ts DexieBackup.spec.ts`
- [ ] **Implémenter.** Dans `recordedAttempt` et `SessionController.settle`, éliminer l’hypothèse « tout ce qui reste après cycle est une réponse ». Utiliser les lecteurs de relation et de version. Réserver les effets de réponse, correction et contestation aux relations de réponse. Isoler la projection descriptive dans une fonction testable hors contrôleur. Aucune conversion forcée en `ResponseValue` ou en `CycleReport`.
- [ ] Conserver le plan résolu complet, son origine audio, le tempo, la portée, le niveau joué, l’identifiant et l’index du passage, ses paramètres et la correspondance ordonnée plage → membre. Réutiliser `Attempt.data.passage` lisible par `passageOf`, garder le relevé une seule fois dans le verdict. `reactionMs` et `timingOffsetMs` globaux restent nuls. Écrire une seule tentative chaude, clore son `ObservationSpan` avec toutes les observations nécessaires, sans création de carte. L’heure brute ou les informations nécessaires pour la retrouver et l’instant corrigé doivent rester distinguables.
- [ ] Donner au bilan, par exercice et portée, les effectifs indépendants de la tâche 5 et le nombre de passages joués. Compter une attaque une fois après révisions. Conserver les changements historiques et leurs taux. Aucun classement du passage dans les erreurs ou les propositions de contestation. Pas de pourcentage de réussite pour un passage descriptif.
- [ ] Autoriser `success: null` dans une sauvegarde seulement pour une enveloppe descriptive valide, à version connue et au contenu cohérent. Tester version inconnue, plage hors limites, effectifs ou instants incohérents, ancien verdict booléen et ancien verdict artificiellement changé en `null`. Préserver la lecture des sauvegardes antérieures et le chemin de sauvegarde existant.
- [ ] **Vert.** Relancer les tests et `npm run check`. Commit `feat: persist and summarize descriptive passages`.

### Tâche 9 — Ouvrir les registres et contrôler les fichiers à l’import

**Fichiers.** `domain/families/index.ts`, `domain/time/modes/{index,phrase,phraseVerdict}.ts`, `domain/exercise/{round/validate,passage/validate,validate}.ts`, `application/definitions/checks.ts`, `application/sets/{lookUp,chordGrid}.ts` et `application/presentation/validate.ts` selon les contrôles requis. Tests `domain/families/index.spec.ts`, `domain/exercise/round/compile.spec.ts`, `domain/judges/phrase.spec.ts`, `domain/time/round.spec.ts`, `application/definitions/{checks,service}.spec.ts` et `application/sets/chordGrid.spec.ts`.

- [ ] **Rouge.** Dans un fichier synthétique, déclarer une grille de test `test-ii-v` d’une mesure 4/4, Dm7 au temps 1 puis G7 au temps 2, une compétence sans cartes sur l’ensemble `change` et deux exercices avec identifiants inédits. Reprendre le format du fichier de changements pour l’enveloppe et la présentation textuelle. Fragment de la première définition à intégrer dans cette enveloppe.

```json
{
	"progression": "manual",
	"tempo": 100,
	"levels": [{ "params": { "windows.perfectMs": 30 } }, { "params": { "windows.perfectMs": 20 } }],
	"passages": {
		"of": { "grid": ["test-ii-v"] },
		"members": { "family": "grid-changes" },
		"scope": "grid"
	},
	"round": {
		"prompt": { "lead": 1 },
		"countEndsOn": "target",
		"expectations": [
			{
				"at": { "beats": 0 },
				"until": { "beats": { "item": "change-beats" } },
				"sensor": "note",
				"content": { "family": "pitch-classes", "of": "change-triad" },
				"window": { "ms": { "param": "windows.perfectMs" } }
			}
		],
		"length": { "beats": { "item": "change-beats" } },
		"policy": {
			"unit": "response",
			"verdict": "phrase",
			"correction": false,
			"pairing": { "mode": "phrase", "divisions": [1, 2, 3, 4] }
		}
	},
	"presentation": { "primary": "{title}", "target": "{title}" }
}
```

- [ ] `npx vitest run --project server src/lib/application/definitions src/lib/domain/families/index.spec.ts src/lib/domain/exercise/round src/lib/domain/judges/phrase.spec.ts src/lib/domain/time/round.spec.ts chordGrid.spec.ts`
- [ ] **Implémenter.** Enregistrer `pitchClasses` dans `FAMILIES` et `MUSIC_DERIVATIONS` dans `INDEX_DERIVATIONS`. Garder les dérivations d’index explicites. Enregistrer ensemble l’appariement et le verdict dans `ROUND_MODES`. Utiliser `phrasePairing('nearest')` pour le branchement de référence, en un seul point remplaçable. Conserver `exclusive` dans les essais comparatifs. Aucun choix pédagogique définitif ni réglage public de stratégie avant le lot 5.
- [ ] Supprimer les ajouts et suppressions de ces entrées globales par les tests des lots 1–2. Remplacer les assertions d’absence par les contrats publics, conserver un vrai inconnu comme témoin négatif. Vérifier les frontières existantes, y compris les fichiers ajoutés.
- [ ] `lookUpPresenter` déduit déjà les capteurs des attentes. Le vérifier sur le trajet réel, du présentateur aux sources ouvertes. Garantir qu’une phrase de notes ouvre exclusivement le capteur de notes, sans attente d’accord, lecture de forme ou dessin de doigté. Contrôler la compatibilité dans l’adaptateur ou le registre concerné. Le compilateur commun ne connaît aucun de ces noms. Pendant le lot 3, employer un texte valable pour tout le passage, sans afficher le premier symbole comme s’il restait courant.
- [ ] Accepter `change-material` en remplaçant seulement `content.of` et en fournissant `params.materials["test-ii-v"]` indexé par rang de changement après fusion. Vérifier également l’absence de divisions avec le même matériau, et l’absence de niveaux et de `progression`. Les niveaux manuels d’un exercice booléen continuent de donner un résultat booléen.
- [ ] **Négatifs par mutation isolée.** Refuser dès l’import, avec l’exercice et le champ précis, mauvais couple appariement/verdict dans les deux sens, capteur incompatible, compétence à cartes, contenu inadéquat, correction, anticipation technique, plage ponctuelle ou non couverte, divisions vides ou invalides, seuil négatif, `passes` ou `again` sur observation descriptive, progression automatique sur cette relation, dernier matériau absent, surcharge invalide au dernier niveau, dépassement du budget global. Vérifier que l’échec ne laisse aucune définition partiellement enregistrée. Conserver les exercices de grille historiques.
- [ ] **Vert.** Relancer le ciblage, `npx vitest run --project server boundaries.spec.ts openness.spec.ts` et `npm run check`. Commit `feat: register and validate continuous phrase definitions`.

### Tâche 10 — Prouver la séance depuis un fichier inconnu

**Fichiers.** Créer `application/session/series/phraseSession.spec.ts`, partager la définition synthétique avec `application/definitions/service.spec.ts` dans `src/lib/testing/phraseDefinition.ts`. S’appuyer sur `gestureSession.spec.ts`, `application/services/createAppServices.spec.ts` et `src/lib/testing/fakes.ts`.

- [ ] **Rouge.** Entrer par l’import de définitions, la bibliothèque puis `startExercise(id, { level: 2 })`. Utiliser les vrais registres, le vrai transport avec horloge simulée et les événements du faux détecteur de notes. Aucun montage direct de `PlanRound` dans cette preuve. Observer les écritures, le bilan du service et les abonnements libérés après fermeture.
- [ ] `npx vitest run --project server phraseSession.spec.ts`
- [ ] **Trace de référence.** Relever le premier temps du transport après le décompte. À 100 bpm sur cette grille, le changement Dm7 → G7 arrive exactement 0,600 s après ce premier temps. Calculer les événements de test avec cette référence indépendante du plan compilé. Rejouer chaque ligne séparément. Le rang attendu vient de la position musicale, indépendamment de la hauteur. Pour les deux tolérances, utiliser exactement la même trace d’entrée, avec une latence connue non nulle.

| Si 71, écart au changement | Niveau 1, ±30 ms                | Niveau 2, ±20 ms                |
| -------------------------- | ------------------------------- | ------------------------------- |
| −31 ms                     | Dm7, étrangère, hors fenêtre    | Dm7, étrangère, hors fenêtre    |
| −30 ms                     | G7, admise, placée              | Dm7, étrangère, hors fenêtre    |
| −20 ms                     | G7, admise, placée              | G7, admise, placée              |
| +20 ms                     | G7, admise, placée              | G7, admise, placée              |
| +30 ms                     | G7, admise, placée              | G7, admise, hors fenêtre        |
| −1 temps, tenue sur G7     | Dm7, étrangère, placée une fois | Dm7, étrangère, placée une fois |

- [ ] Remplacer Si par Fa à −30 ms et vérifier l’inversion de la seule décision de hauteur. Sans divisions, le même Si à −30 ms appartient temporellement à Dm7 et le placement reste inconnu. Modifier le matériau seul, vérifier que les instants et les rangs ne bougent pas. Vérifier un seul degré répété, un silence sur un accord puis sur toute la grille, des syncopes, une illisible et un rapport retardé. Aucun passage ne déclenche de montée, de descente ou de carte. Vérifier les effectifs après réouverture.
- [ ] **Vert.** Corriger à la source toute divergence. Si une trace passe d’emblée, prouver sa sensibilité en faisant varier une entrée ou en désactivant localement le raccordement concerné, puis restaurer ce seul changement. Relancer le test avec `gestureSession.spec.ts`, `triadsSession.spec.ts`, `rhythmSession.spec.ts` et `notesSession.spec.ts`. Commit `test: play imported phrases at player-selected levels`.

### Tâche 11 — Documenter et préparer la revue

**Fichiers.** `docs/fichiers-de-definitions.md`, `docs/superpowers/specs/2026-12-30-ensembles-et-formes-pleines-design.md`, `CLAUDE.md` qui est la cible de `AGENTS.md`. Actualiser seulement les contrats touchés.

- [ ] Décrire les trois cas de niveaux, le périmètre du choix, la portée de la tolérance, les deux matériaux et les données du relevé. Reprendre un exemple effectivement importé par les tests. Distinguer une tentative descriptive d’une tentative réussie et documenter les limites techniques. Consigner ce qui reste à éprouver au lot 5.
- [ ] Vérifier les fichiers ajoutés et modifiés depuis la base, leur format avec Prettier et le diff avec `git diff --check`. Exécuter `npm test && npm run check && npm run build`. Si le bilan visible a changé, faire tourner aussi le contrôle fonctionnel indiqué dans `scripts/functional-ui.mjs` avec les serveurs et le faux micro prévus. Vérifier l’exécution des nouveaux tests dans le bon projet Vitest.
- [ ] Commit `docs: explain descriptive passages and manual levels`. Relire `git diff --stat 52974c6d...HEAD`, `git diff --check 52974c6d...HEAD` et `git status --short`. S’il y a eu changement de base, utiliser la base réelle. Donner à la revue les commits, les tests et résultats réellement obtenus, les écarts et les limites encore ouvertes.
- [ ] Suivre `docs/flux-de-travail.md` pour la revue et la passation. À la publication autorisée, écrire `Refs #23` dans la PR du lot, ajouter son lien direct sous « Lots et PR » dans l’issue, vérifier la PR, le lien et le projet. L’epic reste **En cours** sur **Cœur**. Sans publication, signaler explicitement l’état local.

**Critères de fin du lot.** Deux définitions inconnues et une figure à niveau manuel passent par l’application. Le choix du joueur tient jusqu’à la fin. Le relevé survit à la fermeture. Un silence ne change aucune estimation de maîtrise. Le prochain lot peut construire le sélecteur et la lecture du bilan sur ces contrats.
