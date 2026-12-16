# Piste B — profil harmonique et juge : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dériver offline la forme du gabarit harmonique et la politique de rejet du bruit d'attaque du juge, mesurées sur la première décision finale de production, puis adopter en production ce que la mesure prouve.

**Architecture:** Tout se mesure dans le harnais de la piste A (`scripts/corpus/`) qui rejoue le juge de production sur `corpus/triades`. Nouveautés harnais : métrique « première décision finale » (T1), bootstrap par prise (T2), moteur de dérivation de forme à partir d'un cache de spectres (T3), runner de la frontière court/long (T4). Côté `src/`, les candidats de rejet (médiane, platitude, fit par trame) et la première lecture avancée entrent comme **options à défaut inchangé** (T5–T6), sont mesurés (T7), puis l'auteur tranche (T8) et ce qu'il retient est adopté (T9). La calibration en app (B2) est hors périmètre.

**Tech Stack:** TypeScript, vitest, Node (`--experimental-transform-types`), harnais existant (`replay`, `outcomesOf`, `judgeWindow`, `measureProfile`).

**Spec:** `docs/superpowers/specs/2026-12-16-piste-b-profil-harmonique-design.md` (+ spec parent `2026-12-15-detection-tout-terrain-design.md`). Les scripts jetables du spike (`scripts/corpus/spike-window/`, non commités) sont le point de départ à reprendre proprement (T3, T4).

## Global Constraints

- Branche `plan/40-piste-b`, worktree `/Users/cyril/Development/neckspert-play/.worktrees/plan-40-harnais` (base main 67301ff).
- La **règle de décision du juge est intouchée** : `decideAt` (meilleur ≥ seuil ET devant le suivant d'au moins la marge, égalités à l'attendu) ne change pas ; pas de crédit partiel, pas de tolérance renversement/octave.
- **Comportement par défaut bit-identique** jusqu'à l'adoption (T9) : toute option nouvelle vaut par défaut le comportement actuel ; la suite existante doit rester verte sans modifier les fixtures gelés avant T9.
- FAR ≤ 2 % **par relation** (`MAX_FAR = 0.02`) ; cible TAR ≥ 95 % **par condition**, mesurée sur la première décision finale de production.
- Les fixtures gelés (`realChords.spec.ts`, `realAttacks.spec.ts`) ne changent de verdict qu'à T9, chaque verdict renversé listé et signé par l'auteur.
- Aucun WAV/JSON du corpus dans git ; les scripts et rapports se committent, les CSV de scores restent non commités.
- TDD : `*.spec.ts` colocalisés ; `npm test` vert avant chaque commit ; les tests de harnais utilisent les WAV synthétiques des specs existantes comme modèles.
- B2 (calibration en app : UI, stockage Dexie, ports, journalisation) **hors périmètre** — sa porte se lit dans le rapport de T4, rien ne se construit.

## Review Focus

1. **Dérive de la simulation de finalité** — si la simulation oublie une règle de production (attendu décidé → final immédiat ; 3 lectures stables ; « rien » à 1000 ms ; dernière à 2000 ms ; grille 250, 300, 400… sans 350), le TAR première-finale est faussé en silence. Test : T1 épingle chaque règle contre les constantes importées de `src/` (`FIRST_READING_MS`, `JUDGE_EVERY_MS`, `LAST_READING_MS`, `NOTHING_FINAL_MS`, `STABLE_READINGS`).
2. **Scores recalculés ≠ scores rejoués** — si le cache de spectres recalcule les scores avec un `sampleRate`, des candidats ou des trames périmés, toute dérivation est fausse. Test : T3 épingle l'égalité entre résultats issus du cache et `outcomesOf` sur un replay frais.
3. **Surajustement de l'ascension** — le point de fonctionnement re-choisi par candidat sur les mêmes événements est le piège connu du spike. Test : T4 épingle que le rapport montre les chiffres de la moitié tenue à l'écart.
4. **Une option qui change le défaut** — une faute de frappe dans le défaut ou une fuite de la médiane dans le chemin du max change la production sans le dire. Test : T5 épigne l'identité du chemin par défaut ; la suite existante doit rester verte sans retouche.
5. **Trames dégénérées dans le fit par trame** — silence, DC ou fenêtre sans lecture ne doivent produire ni NaN ni crash. Test : T6 épingle trame muette et agrégation sur trame unique.

---

### Task 1: La métrique « première décision finale » dans le harnais

**Files:**
- Modify: `scripts/corpus/sweep.ts`
- Modify: `scripts/corpus/score.ts` (champ `cause` sur `Outcome`)
- Modify: `scripts/corpus/evaluate.ts` (section de rapport)
- Test: `scripts/corpus/sweep.spec.ts`, `scripts/corpus/score.spec.ts`

**Interfaces:**
- Consumes: `ChordReport` (port `ChordVerifierPort`, champs `windowMs`, `decided`, `final`, `variants[].scores`), `outcomesOf`/`decideAt`/`classify` existants.
- Produces: `interface Reading { windowMs: number; scores: Readonly<Record<string, number>> }`, `readingsOf(reports: readonly ChordReport[]): Reading[]` (ordre chronologique), `firstFinalOutcomesOf(readings, event, candidates, takeId, condition): Outcome[]` (un `Outcome` par paire du gril, `windowMs` = celle de la lecture finalisante, `cause: 'expected' | 'stable' | 'nothing' | 'last'`), `causeShares(outcomes): string` (table markdown des parts de causes par condition). T3 consomme `Reading`/`firstFinalOutcomesOf` ; T7/T4 consomment `causeShares`.

- [ ] **Step 1: Write the failing test** — dans `sweep.spec.ts` : « la première décision finale rejoue la finalité de production ». Construire des `ChordReport` synthétiques (scores en dents de scie sur les candidats) et épinger les quatre règles, constantes importées de `src/.../chords/constants.ts` : (a) décidé ∈ attendu à 250 ms → final, cause `expected` ; (b) 3 décisions consécutives égales refusées → final à la 3e, cause `stable` ; (c) tout `null` à `NOTHING_FINAL_MS` → cause `nothing` ; (d) sans décision jusqu'à `LAST_READING_MS` → cause `last`. Épingler aussi la grille (une lecture à 350 ms n'existe pas : `JUDGE_EVERY_MS` produit 250, 300, 400…) et qu'un `Outcome` par paire du gril sort, chacun à la fenêtre finalisante.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run scripts/corpus/sweep.spec.ts` → FAIL (`firstFinalOutcomesOf` n'existe pas).
- [ ] **Step 3: Implement** — `readingsOf` + `firstFinalOutcomesOf` dans `sweep.ts` : marche chronologique sur toutes les lectures, `decideAt` par paire, `sameCount` reconstruit comme `NnlsChordVerifier.report` le fait (importer `STABLE_READINGS`, `NOTHING_FINAL_MS`, `LAST_READING_MS` — aucune valeur re-tapée). `Outcome.cause` ajouté (optionnel) dans `score.ts`.
- [ ] **Step 4: Run test to verify it passes** — `npx vitest run scripts/corpus/sweep.spec.ts` → PASS.
- [ ] **Step 5: Rapport** — test de `causeShares` (une condition, parts figées attendues/stables/fausses stables/rien/dernière) ; implémentation dans `score.ts` ; `evaluate.ts` ajoute à chaque passe une section `## Première décision finale (production)` (grille `aggregate` sur les résultats première-finale au point de fonctionnement + table des causes). `npx vitest run scripts/corpus/evaluate.spec.ts` → PASS (le spec existant épingle les sections générées ; la nouvelle section y est assertée).
- [ ] **Step 6: Commit** — `feat: replay the production first-final decision in the harness`.

### Task 2: Bootstrap par prise

**Files:**
- Create: `scripts/corpus/stats.ts`
- Test: `scripts/corpus/stats.spec.ts`

**Interfaces:**
- Produces: `bootstrapTarDelta(a: readonly Outcome[], b: readonly Outcome[], opts?: { draws?: number; rng?: () => number }): { delta: number; lo: number; hi: number }` — TAR = part des `relation === 'expected'` hors `excluded` ; rééchantillonne les `takeId` avec remise ; `delta = tarA − tarB` par tirage ; CI aux percentiles 2,5/97,5. T4 et T7 consomment.

- [ ] **Step 1: Write the failing test** — `stats.spec.ts` : rng injecté déterministe (mulberry32 local) ; deux jeux de résultats dont les TAR diffèrent d'une quantité connue → `delta` exact ; tirages dégénérés (un seul take) → CI réduit à ce take ; `excluded` hors dénominateur.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** dans `stats.ts`. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat: take-level bootstrap for harness deltas`.

### Task 3: Le moteur de dérivation (cache de spectres, évaluation, ascension)

**Files:**
- Create: `scripts/corpus/derive.ts` (port nettoyé et commité de `spike-window/spike-lib.ts` + `q2-oracle*.ts`)
- Test: `scripts/corpus/derive.spec.ts`

**Interfaces:**
- Consumes: `Reading`/`firstFinalOutcomesOf` (T1), `loadTake`/`click`/`candidates.productionCandidates`/`measureProfile` existants ; la colle privée d'`evaluate.ts` (`preparedTake`, `profileSegmentsOf`, `groupByRound`) recopiée et paramétrée comme le spike l'a fait.
- Produces: `interface CachedEvent { takeId: string; eventIndex: number; condition: string; sampleRate: number; readings: Reading[]; candidates: ChordCandidate[]; event: TakeEvent }`, `buildCache(corpusDir: string, options: EvaluateOptions, takeFilter?: (take: LoadedTake) => boolean): Promise<CachedEvent[]>` (un replay par prise, spectres poolés gardés — reprendre la technique de cache du spike), `evalOutcomes(cache: CachedEvent[], variant: JudgeVariant): Outcome[]` (première-finale, via `judgeWindow(pooled, sampleRate, candidates, variant).scores` par lecture), `derive(opts: { seeds: readonly number[][]; scales: readonly number[]; passes: number; objective: (profile: readonly number[]) => number }): { profile: number[]; value: number; history: number[] }` (ascension coordonnée multiplicative par harmonique), `globalOperatingPoint(outcomes: readonly Outcome[], windowMs: number): { threshold: number; margin: number }` — dans `score.ts` : par fenêtre, le point réalisable (FAR ≤ 2 % dans chaque relation **dans chaque condition**) maximisant le TAR minimal. T4/T7 consomment tout.

- [ ] **Step 1: Write the failing test** — `derive.spec.ts`, WAV synthétiques sur le modèle d'`evaluate.spec.ts` : (a) « les scores issus du cache égalent un replay frais » — `evalOutcomes(cache, variant)` === `outcomesOf(replay(...), …)` sur la même prise (égalité stricte des relations et fenêtres finalisantes) ; (b) « l'ascension améliore un objectif jouet » — objectif unimodal artificiel → `value(history.at(-1)) ≥ value(history.at(0))` et le pic est atteint ; (c) « le point global exige la faisabilité partout » — une condition avec FAR > 2 % à un point le disqualifie même si les autres y sont excellentes.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** — porter `spike-lib.ts`/`q2-oracle-worker.ts` (cache + réévaluation), écrire `derive` et `globalOperatingPoint`. **Step 4: Run** → PASS, plus `npx vitest run scripts/corpus/evaluate.spec.ts` (rien de régressé).
- [ ] **Step 5: Commit** — `feat: profile derivation engine on a spectrum cache`.

### Task 4: La dérivation réelle et la frontière court/long

**Files:**
- Create: `scripts/corpus/derive-run.ts`
- Create (généré): `corpus/piste-b-report/report.md`
- Test: `scripts/corpus/derive-run.spec.ts` (sections générées, sur mini-corpus synthétique)

**Interfaces:**
- Consumes: T1–T3.
- Produces: `runDerivation(corpusDir: string, outDir: string, options: EvaluateOptions): DerivationSummary` ; CLI `node --experimental-transform-types scripts/corpus/derive-run.ts <corpusDir> <outDir> [--click=subtract]`.

- [ ] **Step 1: Write the failing test** — sur mini-corpus : le rapport contient, générés des données : les trois décompositions — (a) profil constant (graines 1/h et uniforme, **aucune** entrée par instrument), (b) transformée sur profil mesuré (graines identité et `[0.71, 1, 1, 0.71, 1, 1, 1, 1, 1, 1]`), (c) profil mesuré seul ; la moitié dérivation / moitié tenue à l'écart (tirage semé par prise) ; pour chaque forme candidate : TAR première-finale par condition, grille 250/500/1000/2000, parts de stabilité, finale pour mémoire, repère « −5 pts vs 1/h » ; les CI bootstrap des deltas (a) vs (b) ; les colonnes de porte B2 : 20 tirages de 4–8 segments dans `measureProfile` → TAR min/médiane de (b) sous ces profils.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** — runner = T3 + boucle de dérivation + sections markdown ; (a) et (b) dérivés sur les conditions chevalet-DI, (a) évalué sur les 7 conditions. **Step 4: Run** → PASS.
- [ ] **Step 5: Passe réelle** — `node --experimental-transform-types scripts/corpus/derive-run.ts ../../corpus/triades ../corpus/piste-b-report` (depuis `scripts/corpus/`) ; sortie 0 ; relire `report.md` : la frontière est cohérente avec `corpus/harnais-report/report.md` (les points de référence (c) et 1/h reproduisent les TAR connus aux fenêtres du gril).
- [ ] **Step 6: Commit** — rapport + runner : `feat: derive the shape offline and report the short/long frontier`.

### Task 5: Rejet avant cumul — médiane, platitude, première lecture avancée (src)

**Files:**
- Modify: `src/lib/infrastructure/audio/chords/NnlsChordVerifier.ts` (options, `pool`)
- Modify: `src/lib/infrastructure/audio/chords/spectrum.ts` (`spectralFlatness`)
- Modify: `src/lib/infrastructure/audio/chords/constants.ts` (`FLATNESS_GATE = 0.5`)
- Modify: `scripts/corpus/replay.ts` (plombier les options)
- Test: `src/lib/infrastructure/audio/chords/NnlsChordVerifier.spec.ts`, `scripts/corpus/replay.spec.ts`

**Interfaces:**
- Produces: `NnlsChordVerifier` options `pooling?: 'max' | 'median' | 'flatness'` (défaut `'max'`) et `firstReadingMs?: number` (défaut `FIRST_READING_MS`) ; `replay(samples, sampleRate, expectations, variants, options?: { pooling?: …; firstReadingMs?: … })`. T6–T7 consomment.

- [ ] **Step 1: Write the failing test** — signal synthétique : trames de transitoire à énergie large-bande dominant chaque bin, puis trames de tenue propres. (a) `pooling: 'median'` → le spectre poolé vaut la médiane par bin (le transitoire, minoritaire, sort) ; (b) `pooling: 'flatness'` → les trames de platitude > `FLATNESS_GATE` sont exclues puis max ; (c) défaut `'max'` → sorties **identiques** au comportement actuel (les verdicts du spec existant passent sans retouche) ; (d) `firstReadingMs: 150` → la première lecture tombe à 150 ms.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** — `pool` branche par politique (médiane par bin sur les trames gardées ; porte de platitude puis max) ; `spectralFlatness` = moyenne géométrique / moyenne arithmétique sur les bins gardés par le juge ; `nextMs` initialisé à l'option. **Step 4: Run** — suite complète `npm test` verte **sans toucher aucun fixture**.
- [ ] **Step 5: Commit** — `feat: pre-cumulation noise rejection policies behind verifier options`.

### Task 6: Fit par trame, agrégation en poids (src)

**Files:**
- Modify: `src/lib/infrastructure/audio/chords/NnlsChordVerifier.ts` (`pooling: 'per-frame'`)
- Test: `src/lib/infrastructure/audio/chords/NnlsChordVerifier.spec.ts`

**Interfaces:**
- Produces: option `pooling: 'per-frame'` — à chaque lecture, `judgeWindow` tourne par trame de la fenêtre et le score de chaque candidat est la **médiane de ses scores de trames** ; une trame muette (énergie nulle sous le plancher du juge) ne compte pas dans la médiane. T7 consomme.

- [ ] **Step 1: Write the failing test** — trames synthétiques : transitoire large-bande + tenues propres → la lecture décide l'attendu là où `'max'` échoue, et la médiane des scores par trame est exacte sur un cas calculable à la main ; trame muette au milieu → la médiane l'ignore ; fenêtre à une seule trame → la médiane est cette trame, aucun NaN.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** — la fenêtre garde ses trames (pas seulement le pool) quand la politique est `'per-frame'` ; agrégation médiane par candidat avant `decideAt`. **Step 4: Run** — `npm test` verte, défaut inchangé.
- [ ] **Step 5: Commit** — `feat: per-frame fitting with median score aggregation`.

### Task 7: Mesure des candidats juge sur le corpus réel

**Files:**
- Modify: `scripts/corpus/evaluate.ts` (CLI `--pooling=…`, `--first-reading=ms`), `scripts/corpus/derive-run.ts` (dérivation par politique)
- Create (généré): sections de `corpus/piste-b-report/report.md`
- Test: `scripts/corpus/evaluate.spec.ts` (nouvelles options plombées)

**Interfaces:**
- Consumes: T3–T6.
- Produces: la table de sélection — par politique {max (référence), median, flatness, per-frame} × première lecture {250, 150} : forme re-dérivée ((a) graines 1/h/uniforme ; (b) transformée, grilles du T4), TAR première-finale par condition au point **global** (T3), deltas vs max avec CI bootstrap (T2), recommandation lue par la règle de sélection du spec (marge prouvée, parcimonie, combinaisons seulement si singletons portent).

- [ ] **Step 1: Write the failing test** — `evaluate.spec.ts` : `--pooling` et `--first-reading` atteignent `replay` (une prise synthétique dont la lecture change avec l'option) ; la section « Sélection du juge » du rapport liste les politiques et leurs deltas.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** le plombier et les sections. **Step 4: Run** → PASS.
- [ ] **Step 5: Passe réelle** — dérivation par politique puis évaluation complète (`--profile=both` inchangé) ; grilles bornées comme au T4 (échelle {0.5, 0.71, 1, 1.41, 2}, 2 passes) pour tenir le temps de calcul ; relire la table : les deltas portent leur CI, la recommandation suit la règle (parcimonie en cas d'égalité dans le bruit).
- [ ] **Step 6: Commit** — `feat: measure the judge rejection policies on the real corpus`.

### Task 8: Point de décision de l'auteur (porte, pas de code)

- [ ] **Step 1: Présenter** la table de sélection et la frontière de T4 à l'auteur : politique de rejet retenue (ou `'max'`), décomposition de forme retenue — **(b) ne peut pas partir en production sans B2** : sans calibration, la production ne peut embarquer qu'un profil constant (a) ; une transformée (b) attendrait la calibration.
- [ ] **Step 2: Enregistrer** la décision dans `corpus/piste-b-report/DECISION.md` (politique, forme, constantes de seuil/marge par fenêtre, liste des fixtures attendus à re-bénir), committée : `docs: record the track B selection decision`.

### Task 9: Adoption en production (conditionnelle à T8)

**Files:**
- Modify: `src/lib/infrastructure/audio/chords/NnlsChordVerifier.ts` (défaut de politique, si ≠ `'max'`)
- Modify: `src/lib/infrastructure/audio/chords/judge.ts` (`judgeWindow(pooled, sampleRate, candidates, variant, windowMs)`), `variants.ts` (`threshold: number | ((windowMs: number) => number)`), `constants.ts` (profil et constantes de seuil/marge par fenêtre issus du run retenu)
- Modify: `scripts/corpus/replay.ts` (signature de `judgeWindow` suivie)
- Modify: fixtures gelés si verdicts renversés, avec signature

**Interfaces:**
- Consumes: la décision de T8 (politique, profil constant, seuils par fenêtre).

- [ ] **Step 1: Écrire le test d'adoption** — le juge de production décide avec les constantes du run retenu : un cas par fenêtre du gril où le seuil diffère (`judgeWindow` reçoit `windowMs` et résout `variant.threshold`) ; le profil embarqué vaut le profil constant de la décision (égalité exacte du tableau).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** — constantes dans `constants.ts`, défaut de politique, `windowMs` à travers `report()`. **Step 4: Run `npm test`** — lister chaque fixture gelé dont le verdict a changé ; **signature de l'auteur pour chacun** (reportée dans `DECISION.md`) avant de les mettre à jour ; relancer → verte.
- [ ] **Step 5: Passe de contrôle** — re-jouer le harnais complet sur le corpus (`evaluate.ts`) et vérifier que le TAR première-finale de production reproduit la table de sélection (les constantes embarquées sont bien celles du run) ; committer le rapport régénéré.
- [ ] **Step 6: Commit** — `feat: adopt the retained rejection policy and derived constants in production`.

## Self-Review

- **Spec coverage** : B1 forme (T3–T4), frontière et arbitrage à la lecture (T4, T8), cible première-décision-finale (T1), bootstrap et régime en app (T2, T4), re-dérivation après changement de pool (T7), candidats de rejet et sélection (T5–T7), première lecture avancée (T5, T7), adoption et re-bénédiction (T8–T9), B2 hors périmètre (contrainte globale, colonnes de porte au T4). ✔
- **Step scan** : chaque step fait écrire une chose ; les corps ne sont donnés que pour les algorithmes non déterminés (simulation de finalité, ascension, agrégation médiane). ✔
- **Type consistency** : `Reading` (T1) consommé par T3/T7 ; `bootstrapTarDelta` (T2) par T4/T7 ; `globalOperatingPoint` (T3) par T4/T7 ; options du vérificateur (T5) par T6/T7. ✔
- **Review Focus** : chaque ligne porte son test (T1, T3, T4, T5, T6). ✔
- **Proportion** : le plan décide les interfaces, valeurs et tests ; les corps restent au builder. ✔
