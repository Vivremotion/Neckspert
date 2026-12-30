# Phrases en rythme libre ou sur subdivisions — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mesurer séparément la hauteur et le placement de toutes les attaques d’une phrase, sans imposer de notes, de durées ou de silences à des instants prédéterminés.

**Architecture:** Un calcul de positions facultatives et un appariement temporel pur alimentent un mode de tour injecté en test. Plusieurs plages contiguës du même tour servent à éprouver les changements harmoniques. Le juge de contenu est appelé après attribution temporelle. Le lot 1 fournit les hauteurs admises.

**Tech Stack:** Node 22.23.3, TypeScript, Vitest server, `Fraction`, `TempoMap`, `PairingMode`, sans dépendance supplémentaire.

**Spec:** [Chantier 3, exercice directeur et placement](../specs/2026-12-30-ensembles-et-formes-pleines-design.md). Base de travail `892c920c` de la [PR 63](https://github.com/Vivremotion/Neckspert/pull/63).

## Global Constraints

- Domaine pur. Le temps ne connaît ni instrument, ni harmonie, ni identifiant de capteur. N’utiliser que des données synthétiques dans le dépôt. Code et tests en anglais.
- Positions en fractions de ronde, horloge audio en secondes, écarts signés en ms. La latence est déjà soustraite. Garder la pulsation du transport.
- L’exercice fournit les divisions du temps. L’absence de divisions désactive le jugement de placement. La seule fenêtre est celle résolue sur l’attente depuis `windows.perfectMs`, bornes incluses. Aucun seuil d’anticipation ajouté.
- Les exemples à 30 ms et 100 bpm sont des tests. Aucune valeur pédagogique par défaut n’en découle.
- Conserver les modes existants. L’alignement de figures exige des cibles, pénalise les hauteurs et recherche un décalage. Ces trois comportements fausseraient la mesure ici.
- Ce lot éprouve le moteur avant le raccordement des séances. Aucun nouveau verdict public, aucun score de progression déduit d’un silence. Une branche active sur le cœur, revue indépendante après chaque tâche.

## Review Focus

1. Un départ en cours de temps ou un changement de tempo ne décale pas la grille (tâche 1).
2. Deux attaques voisines ne peuvent pas occuper une même position dans la variante exclusive (tâche 2).
3. Une lecture révisée ne compte jamais deux fois, même si les messages arrivent en désordre (tâche 3).
4. Changer les hauteurs seules laisse l’attribution temporelle et le choix de l’accord inchangés (tâche 4).
5. Un silence, une syncope tenue et une fermeture anticipée ne créent ni raté ni réussite fictive (tâches 3 et 4).

---

## Tâche 1 — Calculer les positions possibles

**Fichiers à créer** — `src/lib/domain/time/judge/subdivisions.ts` et `subdivisions.spec.ts`.

**Interfaces** — `subdivisionTimes(map: TempoMap, start: Fraction, end: Fraction, divisions: readonly number[]): number[]`. Entrées absolues. Sortie triée et unique en secondes, intervalle semi-ouvert. Utiliser les segments de la carte, chacun ancré à sa position `at` et à son unité de pulsation.

- [x] Écrire « combines only the written divisions » avec `F` et `mapAt` de `modes/testing/plans.ts`. À 100 bpm, origine 0,1 s, une noire dure 600 ms. Convertir en ms depuis l’origine et arrondir uniquement dans cette assertion.

```ts
const map = mapAt(100);
const ms = (start: Fraction, end: Fraction) =>
	subdivisionTimes(map, start, end, [1, 2, 3, 4]).map((t) => Math.round((t - map.origin) * 1000));
expect(ms(F(0), F(1, 4))).toEqual([0, 150, 200, 300, 400, 450]);
expect(ms(F(1, 16), F(5, 16))).toEqual([150, 200, 300, 400, 450, 600]);
```

- [x] Ajouter « changes tempo without duplicating the seam ». Avec `map.withSegment({ at: F(1), unit: F(1,4), bpm: 60 })`, vérifier les croches autour de la jonction par `expect(msAroundSeam).toEqual([1800, 2100, 2400, 2900])` sur `[3/4, 5/4[` (borne de départ incluse). Tester divisions répétées, nulles, fractionnaires et trop grandes.
- [x] Lancer `node_modules/.bin/vitest run --project server src/lib/domain/time/judge/subdivisions.spec.ts` et constater le rouge.
- [x] Générer chaque suite depuis son origine par multiplication exacte, convertir via `map.toSeconds` après déduplication. Refuser les intervalles inversés et listes vides. Borner les divisions entières par `BEAT_RESOLUTION`, plafonner avant expansion le nombre de candidats à traiter par une constante technique nommée. Tester cette borne sur un intervalle excessif.
- [x] Relancer la suite au vert. Commit `feat: derive optional subdivisions from the tempo map`.

## Tâche 2 — Comparer deux associations temporelles

**Fichiers à créer** — `src/lib/domain/time/judge/optionalPlacement.ts` et `optionalPlacement.spec.ts`.

**Interfaces** — `placeAttacks(attacksS: readonly number[], slotsS: readonly number[], toleranceMs: number, strategy: 'nearest' | 'exclusive'): (number | null)[]`. Un index de position ou `null` par attaque, tableaux déjà triés. Les deux stratégies servent à l’étude, sans choix supplémentaire dans les données publiques.

- [x] Écrire « keeps silences free and never shifts the beat », « resolves collisions by cardinality then distance » et « includes both edges ». Le tableau d’indices conserve les attaques non placées.

```ts
expect(placeAttacks([], [1], 30, 'exclusive')).toEqual([]);
expect(placeAttacks([0.97, 1.03], [1], 30, 'nearest')).toEqual([0, 0]);
expect(placeAttacks([0.969, 1.031], [1], 30, 'nearest')).toEqual([null, null]);
expect(placeAttacks([1.028, 1.048], [1, 1.05], 30, 'nearest')).toEqual([1, 1]);
expect(placeAttacks([1.028, 1.048], [1, 1.05], 30, 'exclusive')).toEqual([0, 1]);
expect(placeAttacks([0.98, 1.002], [1], 30, 'exclusive')).toEqual([null, 0]);
```

- [x] Lancer `node_modules/.bin/vitest run --project server src/lib/domain/time/judge/optionalPlacement.spec.ts` et constater l’échec.
- [x] Pour la proximité, retenir la position la plus proche dans la tolérance. Pour l’exclusivité, maximiser le nombre d’associations chronologiques, puis minimiser la somme des écarts absolus. À coût égal, privilégier la position antérieure puis l’attaque antérieure comme convention de test. Utiliser une marge numérique uniquement pour l’arrondi flottant. Ne pas réduire la fenêtre à mi-distance du voisin.
- [x] Tester sur petits tableaux contre une énumération exhaustive indépendante, notamment les égalités, les cas sans position et les fenêtres qui se recouvrent. Borner le coût du calcul avant toute allocation quadratique. Refuser les entrées non finies et les tolérances négatives.
- [x] Relancer la suite au vert. Commit `feat: compare time-only placement on optional pulse positions`.

## Tâche 3 — Écouter chaque attaque de la phrase

**Fichiers à créer** — `src/lib/domain/time/modes/phrase.ts`, `phrase.spec.ts`. Réutiliser `modes/types.ts` et `modes/times.ts` sans modifier les contrats publics.

**Interfaces** — `phrasePairing(strategy: 'nearest' | 'exclusive'): PairingMode`, identifiant expérimental `phrase`. Lire `plan.policy.pairing.divisions` facultatif. Pour ce test de domaine, les attentes sont des plages cibles contiguës d’un même capteur couvrant le tour, avec une même fenêtre en ms. Aucun nom de note dans ce module.

- [x] Écrire « keeps one reading per attack until the phrase closes ». Dans une plage de 0,1 à 0,7 s offrir des attaques à 0,4 puis 0,25 s. Réviser 0,25 avec une lecture finale puis provisoire. Vérifier `expect(pairing.result().attacks).toEqual([0.25, 0.4])`, la conservation de la lecture finale, `expect(pairing.done(0.4)).toBe(false)` et `expect(pairing.done(0.7)).toBe(true)`.
- [x] Écrire « leaves space for silence ». Vérifier `expect(pairing.result()).toMatchObject({ pairs: [], missed: [], dropped: [], extra: [], attacks: [] })`, aucun manque affiché et `expect(pairing.droppable(0.3)).toBe(true)` sans attaque. Refuser les points, ruptures, recouvrements, capteurs multiples, correction et horloge sans carte.
- [x] Lancer `node_modules/.bin/vitest run --project server src/lib/domain/time/modes/phrase.spec.ts` et constater l’échec.
- [x] Implémenter `offer`, `advance`, `done`, `droppable`, `shownMisses`, `result`. Retenir une lecture par instant selon la règle de `alignment.ts`. Trier au bilan. Écouter dans `[startS, listenUntilS[`. Tester les changements intérieurs au tour. L’entrée anticipée du tout premier tour et la transmission entre tours distincts relèvent du raccordement.
- [x] Sans divisions, juger la hauteur à l’instant entendu, avec `timing` et `offsetMs` nuls. Sinon, juger selon la plage contenant la position attribuée. Pour une attaque sans position admise, juger le contenu dans la plage entendue, garder son heure dans `extra` et laisser le décalage nul. Conserver une paire par attaque pour le contenu même hors fenêtre. Les effectifs se calculent sur `attacks`, jamais en additionnant les paires et les excédents. Une association réussie porte `timing: 'on-time'` et l’écart signé en ms.
- [x] Tester une même phrase avec et sans divisions, y compris une note étrangère bien placée et une note admise hors fenêtre. Relancer la suite. Commit `feat: evaluate every distinct attack in a phrase`.

## Tâche 4 — Éprouver le changement harmonique et comparer les mesures

**Fichiers à créer** — `src/lib/domain/judges/phrase.spec.ts` et `src/lib/domain/time/judge/optionalPlacementComparison.spec.ts`. Étendre `src/lib/domain/time/boundaries.spec.ts` pour vérifier que les nouveaux fichiers sont parcourus.

**Interfaces** — Injecter le mode de la tâche 3 dans `PlanRound` via `modes` et capturer son résultat avec un verdict réservé au test. Utiliser le vrai `memberJudge` et la composition locale du lot 1, avec nettoyage dans `finally`. Aucun branchement au registre public, au bilan ou à FSRS.

- [x] Écrire « decides time before content ». Deux plages Dm7 puis G7, transition à 0,7 s, tolérance de test 30 ms. Rejouer chaque attaque isolément. Un Si aux instants 0,67 et 0,73 s relève de la seconde plage. À 0,669 s il relève de la première. À 0,1 s, même tenu, il reste étranger à la première. Avec 20 ms, 0,67 s revient à la première. Répéter avec Fa, vérifier que les indices sont identiques et la justesse inversée.
- [x] Vérifier `expect(result.missed).toEqual([])` pour des silences et une syncope, les réponses avant et après correction d’une lecture, et `expect(round.close(now)).toBeNull()` lors d’une fermeture anticipée sans attaque. Observer les écarts signés avec `toBeCloseTo`.
- [x] Lancer `node_modules/.bin/vitest run --project server src/lib/domain/judges/phrase.spec.ts` avant la composition de test. Vérifier que le mode est inconnu, puis injecter les dépendances et relancer.
- [x] Comparer les stratégies sur traces déterministes à 80, 100 et 120 bpm, avec 20, 30, 50 et 80 ms. Inclure un mélange exact, des attaques groupées, une dérive et un balayage uniforme des phases. Sur un temps périodique à 100 bpm, voisin suivant inclus, vérifier que les 600 positions entières en ms passent individuellement à 80 ms. Distinguer couverture temporelle et performance sur du jeu réel. Consigner les résultats en fin de plan.
- [x] Lancer `npm test && npm run check && npm run build`, vérifier les frontières et obtenir une revue globale. Commit `test: verify phrase timing independently of musical content`.

## Référence analytique pour les essais de placement

Avec les divisions 1, 2, 3 et 4, les six intervalles entre deux positions successives valent deux fois chacun 1/4, 1/6 et 1/12 de temps, retour sur la pulsation suivante compris. Dans chaque intervalle de durée D, deux fenêtres de demi-largeur T couvrent ensemble `min(D, 2T)`. Additionner ces six durées et diviser par la durée du temps.

| Tempo   | ±20 ms | ±30 ms | ±50 ms | ±80 ms |
| ------- | -----: | -----: | -----: | -----: |
| 80 bpm  |   32 % |   48 % |   70 % | 92,7 % |
| 100 bpm |   40 % | 56,7 % | 83,3 % |  100 % |
| 120 bpm |   48 % | 64,7 % |   90 % |  100 % |

Il s’agit de la part de la durée couverte pour une attaque isolée tirée uniformément en temps continu. Une simulation au pas de 1 ms peut compter les deux bornes et différer légèrement. Ces valeurs ne mesurent ni la qualité du détecteur ni les erreurs d’un musicien. L’exclusivité ne peut changer ce résultat pour une seule attaque. Son effet se mesure sur les conflits entre attaques.

## Limite de livraison

Ces essais isolent le calcul du placement. Les cas limites de collision départageront les variantes en relecture de prises annotées. La conservation d’une attaque fiable à hauteur illisible exige de traiter séparément le filtrage actuel de `PlanRound.observe`. La transmission entre vrais tours, l’import, le bilan et la progression sur les passages silencieux restent à raccorder avant une séance publique. Aucun verdict esthétique ni seuil de réussite globale ne découle de ce plan.

## Résultats constatés (2026-12-30, lot livré)

Couverture temporelle mesurée au pas de 1 ms (les 600 positions entières en ms d’un temps à 100 bpm passent individuellement à ±80 ms, les deux stratégies) :

| Tempo   | ±20 ms | ±30 ms | ±50 ms | ±80 ms |
| ------- | -----: | -----: | -----: | -----: |
| 80 bpm  | 32,5 % | 48,5 % | 70,4 % | 92,8 % |
| 100 bpm | 41,0 % | 57,3 % | 83,7 % |  100 % |
| 120 bpm | 48,8 % | 65,2 % | 90,4 % |  100 % |

L’exclusivité ne change rien pour une attaque isolée ; sur les attaques groupées, `nearest` partage la position (toutes placées), `exclusive` en place au plus une par position. Le mode `phrase` n’est pas enregistré dans `ROUND_MODES` : injecté par `modes` dans les tests seulement.
