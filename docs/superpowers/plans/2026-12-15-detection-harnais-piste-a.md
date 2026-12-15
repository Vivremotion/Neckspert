# Harnais d'évaluation du juge d'accords (chantier #40, piste A) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un harnais hors-ligne qui rejoue le juge d'accords de production sur `corpus/triades`, mesure TAR/FAR par relation et par condition, et produit le rapport de recalibration (profil mesuré, balayage seuil/marge) + le protocole d'enregistrement multi-instruments.

**Architecture:** scripts Node hors-ligne (`scripts/corpus/`) qui importent le code de production par chemins relatifs (les imports `$lib` de production ne sont que des types, effacés par `--experimental-transform-types`), rejouent chaque événement attendu à travers le détecteur d'attaques et le `NnlsChordVerifier` réels alimentés par un `FakeFrameSource`, puis classent les décisions par relation et agrègent par condition. Le balayage seuil/marge est un post-traitement des scores de lecture (ils n'en dépendent pas) : une seule relecture par profil.

**Tech Stack:** Node 22.23.3 (`--experimental-transform-types`), Vitest projet `server` (*.spec.ts), import relatif du code de production, WAV 16 bits mono.

**Spec:** `docs/superpowers/specs/2026-12-15-detection-tout-terrain-design.md` (piste A ; les pistes B et C auront leurs propres plans).

## Global Constraints

- Node 22.23.3 (`.nvmrc`, `engine-strict=true`).
- Vitest : les specs du harnais tournent dans le projet `server` (node) : noms `*.spec.ts`, `expect.requireAssertions` actif — chaque test asserte.
- TDD pour toute logique ; Conventional Commits bas de casse, impératif, centré comportement.
- Code, identifiants et commentaires en anglais ; ce plan, les documents et le rapport en français.
- Le harnais importe la production **par chemin relatif uniquement** (`../../src/lib/...`) ; aucun import `$lib` à l'exécution.
- **Aucune modification de `src/` dans ce plan** : piste A hors-ligne ; les fixtures gelées (`realChords.spec.ts`, `realAttacks.spec.ts`) gardent leurs verdicts.
- Brancher le travail sur `plan/40-harnais` (jamais `main`) ; le harnais et le rapport sont committés, les WAV non.
- Cible de mesure (spec) : par condition, TAR ≥ 95 %, FAR ≤ 2 % par relation ; les événements hors du range du juge (midi < 52 ou > 84) sont exclus du dénominateur et comptés à part.

## Review Focus

- **Événements hors range** (32 des 71 accords `banc`, midi < 52) : un développeur raisonnable s'attend à les voir exclus du TAR, pas comptés comme échecs — test tâche 4.
- **WAV partagé de 2 110 s à 16 kHz** (`prise_202612071457.wav`, `firstBeatSec` absolu, ~277 s et plus) : s'attend à entendre le bon segment, pas le début du fichier — test tâche 1.
- **Dérives de format** : `rootString` numérique (banc) vs chaîne (ancrer/relier), `latencyMs: null` — s'attend à une normalisation unique au chargement — test tâche 1.
- **Clic du métronome dans les prises micro** : un seuil calé sur des spectres contaminés est faux ; soustraction par défaut, `gate` en variante rapportée à part — test tâche 3.
- **L'accord précédent jamais candidat en production** : l'univers élargi l'ajoute dans une passe séparée, jamais dans la passe de production — test tâche 4.

---

### Task 1: Chargement d'une prise (JSON + WAV, dérives de format)

**Files:**
- Create: `scripts/corpus/loadTake.ts`
- Test: `scripts/corpus/loadTake.spec.ts`

**Interfaces:**
- Consumes: `readWav` de `src/lib/infrastructure/audio/chords/testing/wav.ts` (`(bytes: Uint8Array) => { sampleRate: number; samples: Float32Array }`).
- Produces:
```ts
export interface WavFile { sampleRate: number; samples: Float32Array }
export interface TakeMeta { id: string; script: string; style: string; guitar: string;
  input: { kind: string; deviceLabel: string; sampleRate: number };
  tempoBpm: number; countInBeats: number; latencyMs: number | null; firstBeatSec: number; wav: string }
export interface TakeEvent { index: number; kind: 'root' | 'chord';
  voicing: { chord: string; root: string; quality: 'major' | 'minor'; rootString: string | number; frets: number[]; midi: number[] };
  note: { string: string; fret: number; midi: number } | null; previous: number[] | null;
  ringing: string; beat: number; timeSec: number; ok: boolean }
export interface LoadedTake { meta: TakeMeta; events: TakeEvent[] }
export function loadTake(dir: string, jsonName: string): LoadedTake
export function readWavFile(path: string): WavFile            // lit le fichier, délègue à readWav
export function segmentOf(wav: WavFile, fromSec: number, toSec: number): Float32Array
```

- [ ] **Step 1: Write the failing test** — un fixture banc synthétique dans le scratch du spec : JSON avec `rootString: 5` (nombre), `latencyMs: null`, `firstBeatSec: 277`, `wav` partagé ; WAV 16 kHz de 2 110 s généré en mémoire avec un marqueur (une sinusoïde d'amplitude 1 de 0,5 s posée à t = 279 s) ; assertions : `meta.latencyMs === null`, `typeof meta.events[0].voicing.rootString === 'number'`, et `segmentOf(wav, 279, 279.5)` contient le marqueur (max d'amplitude > 0,9) tandis que `segmentOf(wav, 0, 0.5)` ne le contient pas (< 0,1).
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run scripts/corpus/loadTake.spec.ts` → FAIL (module absent).
- [ ] **Step 3: Implement** — `loadTake` lit le JSON, normalise : `latencyMs` absent → `null`, `rootString` laissé tel quel (le consommateur décide), chemins WAV résolus relativement à `dir`. `readWavFile` lit les octets (`readFileSync`) et délègue à `readWav`.
- [ ] **Step 4: Run test to verify it passes** — même commande → PASS.
- [ ] **Step 5: Commit** — `feat: load a triad-corpus take with its drifts of format`

### Task 2: La relecture d'une prise par la production (attaques + juge)

**Files:**
- Create: `scripts/corpus/replay.ts`, `scripts/corpus/candidates.ts`
- Test: `scripts/corpus/replay.spec.ts`

**Interfaces:**
- Consumes: `WebAudioAttackDetector` (`../attacks`), `NnlsChordVerifier`, `FakeFrameSource` (`testing/frames.ts`), `judgeWindow` non — le vérificateur seul ; domain : `closeTriadVoicings`, `parseSpelledNote`, `qualityById`, `voicingCandidates`, `voicingOccurrences` (`$lib/domain/music` via chemin relatif `../../src/lib/domain/music`). Câblage calqué sur `realChords.spec.ts` (`candidatesOf`, `decisionOf`, `OPENS_BEFORE_BEAT_S = 0.2`).
- Produces:
```ts
export type Relation = 'expected' | 'inversion' | 'octave' | 'quality' | 'previous' | 'other' | 'none'
export function productionCandidates(event: TakeEvent, previousVoicing: TakeEvent['voicing'] | null): ChordCandidate[]
export function wideCandidates(event: TakeEvent, previous: TakeEvent | null): ChordCandidate[]
// wide = production + les voicings de l'accord précédent (kind 'previous') + les triades voisines
// à ± 3 cases (kind 'other'), définition reprise de git show spike/triades-detection:spikes/triades/judge.ts (UNIVERSE)
export interface ReplayExpectation { opensAt: number; expected: readonly string[]; candidates: readonly ChordCandidate[]; style: 'strummed' | 'arpeggiated' | 'unknown' }
export function replay(samples: Float32Array, sampleRate: number, expectations: readonly ReplayExpectation[], variants: readonly JudgeVariant[]): ChordReport[]
```

- [ ] **Step 1: Write the failing test** — sur le fixture gelé `01-relier_D_plaque_di-2-3-2.wav` (chargé par `readWavFile`) : une expectation (attendu D 2-3-2, candidats de production, opensAt = temps de l'événement − 0,2 s), variantes `[DEFAULT_VARIANT]` ; assertions : au moins un `ChordReport.final`, la décision finale de l'active variant est l'id du candidat expected, et la fenêtre finale est ≥ 500 ms. Second test : `wideCandidates` contient un candidat de kind `'previous'` quand `previous` est fourni, et `productionCandidates` jamais.
- [ ] **Step 2: Run test to verify it fails** — FAIL (modules absents).
- [ ] **Step 3: Implement** — `replay` câble `FakeFrameSource` → `WebAudioAttackDetector` → `NnlsChordVerifier`, pose chaque expectation à son `opensAt` (et `expect(null)` à la suivante), collecte tous les `ChordReport` via `onReport` (finale ou non — le balayage en a besoin). `candidates.ts` transpose `candidatesOf` de `realChords.spec.ts` (rootString normalisé : nombre banc → corde de A par `StringNumber`, chaîne → tel quel) et ajoute l'univers élargi du spike.
- [ ] **Step 4: Run test to verify it passes** — PASS, et `npx vitest run src/lib/infrastructure/audio/chords/realChords.spec.ts` reste PASS (fixtures gelées intactes).
- [ ] **Step 5: Commit** — `feat: replay a corpus take through the production chord judge`

### Task 3: Le clic du métronome (soustraction, gate)

**Files:**
- Create: `scripts/corpus/click.ts`
- Test: `scripts/corpus/click.spec.ts`

**Interfaces:**
- Consumes: rien de production ; signal et temps du clic viennent de la prise (le clic sonne à chaque temps, template mesuré sur le décompte — le spike le faisait : un buffer de bruit rejoué à l'identique).
- Produces:
```ts
export function clickTemplate(samples: Float32Array, sampleRate: number,
  countIn: { firstBeatSec: number; beats: number; bpm: number }): Float32Array | null
// ~0,12 s (10 ms avant l'attaque, 60 ms après), médiane des clics du décompte ; null si aucun décompte audible
export function removeClicks(samples: Float32Array, sampleRate: number, template: Float32Array | null,
  clickTimesSec: readonly number[], mode: 'subtract' | 'gate'): Float32Array
// subtract: samples[t-10ms .. t+60ms] -= template ; gate: la même plage mise à zéro
```

- [ ] **Step 1: Write the failing test** — signal synthétique : sinusoïde continue d'amplitude 0,1 + clics (crête d'amplitude 0,9) posés aux temps du décompte et des événements ; assertions : `clickTemplate` rend un template dont le max est > 0,5 ; après `removeClicks` en `subtract`, l'énergie max dans une fenêtre de clic est < 0,3 × l'énergie avant ; en `gate`, la plage du clic est nulle et le reste du signal inchangé (égalité stricte hors plages) ; template `null` → signal rendu identique.
- [ ] **Step 2: Run test to verify it fails** — FAIL.
- [ ] **Step 3: Implement** — alignement du template par corrélation grossière autour de chaque temps de clic attendu (± 20 ms), puis soustraction ou mise à zéro échantillon par échantillon.
- [ ] **Step 4: Run test to verify it passes** — PASS.
- [ ] **Step 5: Commit** — `feat: remove the metronome click from corpus takes`

### Task 4: Classification par relation et agrégation par condition

**Files:**
- Create: `scripts/corpus/score.ts`
- Test: `scripts/corpus/score.spec.ts`

**Interfaces:**
- Consumes: `ChordCandidate`, `ChordReport` (ports) ; `Relation`, candidats de la tâche 2.
- Produces:
```ts
export type Verdict = Relation | 'excluded'
export function inJudgeRange(event: TakeEvent): boolean   // tous les midi de la voicing attendue dans [52, 84]
export function classify(decided: string | null, event: TakeEvent,
  candidates: readonly ChordCandidate[]): Verdict          // par kind du candidat décidé ; null → 'none'
export function decideAt(scores: Readonly<Record<string, number>>, expected: readonly string[],
  point: { threshold: number; margin: number }): string | null
export interface Outcome { condition: string; relation: Verdict; windowMs: number; takeId: string; eventIndex: number }
export function operatingPoint(outcomes: readonly Outcome[]): { threshold: number; margin: number }
// le point de fonctionnement : TAR maximal avec FAR ≤ 0,02 dans chaque relation (règle du spike)
export function aggregate(outcomes: readonly Outcome[]): string   // tableaux markdown du rapport
```

- [ ] **Step 1: Write the failing test** — lectures synthétiques (aucun audio) : un événement dont la voicing porte un midi 50 → `inJudgeRange` faux, verdict `'excluded'`, **exclu du TAR** (l'agrégat d'un lot d'un juste et d'un exclu rend TAR 100 %, pas 50 %) ; un décidé de kind `'other-inversion'` → `'inversion'` ; un décidé id présent seulement chez les wide → `'previous'` ou `'other'` selon son kind ; `decideAt` rejette le meilleur sous le seuil et le meilleur sans la marge ; `operatingPoint` sur un lot fabriqué choisit le seuil qui laisse FAR ≤ 2 % par relation ; `aggregate` rend une table avec une ligne par condition.
- [ ] **Step 2: Run test to verify it fails** — FAIL.
- [ ] **Step 3: Implement** — fonctions pures ; la condition est la clé `input.kind × script × style` (la guitare entre dans la clé quand le champ n'est pas `—`).
- [ ] **Step 4: Run test to verify it passes** — PASS.
- [ ] **Step 5: Commit** — `feat: classify chord decisions by relation and aggregate by condition`

### Task 5: Le profil harmonique mesuré sur les notes seules

**Files:**
- Create: `scripts/corpus/profile.ts`
- Test: `scripts/corpus/profile.spec.ts`

**Interfaces:**
- Consumes: `magnitudeSpectrum` (`src/lib/infrastructure/audio/attacks/../spectral/fft`), `synthChord` (`chords/testing/synthChord.ts`) pour le test ; les placements partiels suivent `noteComb` (`COMB_INHARMONICITY = 1e-4`, `COMB_WIDTH_BINS = 1.6`).
- Produces:
```ts
export function measureProfile(segments: readonly { samples: Float32Array; sampleRate: number; midi: number }[],
  harmonics?: number): number[]   // h1..h10, h1 = 1 ; médiane des amplitudes relatives sur les notes
export function measuredVariant(profile: readonly number[], threshold: number, margin: number): JudgeVariant
```

- [ ] **Step 1: Write the failing test** — `synthChord` génère une note seule (MIDI 57) avec un profil connu (h2 à 0,5, h3 à 0,25) ; assertions : `measureProfile` rend h2 ∈ [0,45, 0,55] et h3 ∈ [0,20, 0,30] ; plusieurs notes avec des profils qui divergent → la médiane tranche ; une note hors range (midi 50) est ignorée par l'appelant (test : `measureProfile` sur midi 50 rend le profil neutre 1/h plutôt qu'un profil parasite).
- [ ] **Step 2: Run test to verify it fails** — FAIL.
- [ ] **Step 3: Implement** — spectre de magnitude du segment (0,3 s après l'attaque), amplitude de crête dans une bande d'un demi-ton autour de chaque partiel, normalisation par h1, médiane par harmonique.
- [ ] **Step 4: Run test to verify it passes** — PASS.
- [ ] **Step 5: Commit** — `feat: measure a harmonic profile from lone root notes`

### Task 6: Le balayage seuil/marge (post-traitement des lectures)

**Files:**
- Create: `scripts/corpus/sweep.ts`
- Test: `scripts/corpus/sweep.spec.ts`

**Interfaces:**
- Consumes: `ChordReport` (tâche 2 : `windowMs`, `variants[].scores`), `decideAt`, `classify`, `inJudgeRange` (tâche 4).
- Produces:
```ts
export const WINDOWS_MS: readonly (number | 'final')[] = [250, 500, 1000, 2000, 'final']
export const THRESHOLDS: readonly number[] = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
export const MARGINS: readonly number[] = [0, 0.01, 0.02, 0.05, 0.1]
export function outcomesOf(reports: readonly ChordReport[], event: TakeEvent,
  candidates: readonly ChordCandidate[], takeId: string, condition: string): Outcome[]
// une Outcome par fenêtre : la lecture la plus proche de W (la finale pour 'final'),
// croisée par le gril threshold × margin via decideAt
```

- [ ] **Step 1: Write the failing test** — rapports synthétiques (deux lectures, scores fabriqués : le meilleur attendu à 0,32, le second à 0,10) ; assertions : à la fenêtre 500 ms, `outcomesOf` rend une Outcome par paire (seuil, marge) du gril ; pour le seuil 0,25 la décision est `'expected'` quand la marge ≤ 0,02 et `'none'` quand la marge > 0,22 ; la fenêtre `'final'` prend la dernière lecture.
- [ ] **Step 2: Run test to verify it fails** — FAIL.
- [ ] **Step 3: Implement** — pure function ; la lecture « la plus proche de W » est celle de `windowMs` minimal |windowMs − W| parmi les lectures de la même attaque.
- [ ] **Step 4: Run test to verify it passes** — PASS.
- [ ] **Step 5: Commit** — `feat: sweep threshold and margin over recorded judge readings`

### Task 7: Le point d'entrée et le rapport

**Files:**
- Create: `scripts/corpus/evaluate.ts`
- Test: `scripts/corpus/evaluate.spec.ts`

**Interfaces:**
- Consumes: tout ce qui précède ; `DEFAULT_VARIANT` (`chords/variants.ts`).
- Produces: CLI `node --experimental-transform-types scripts/corpus/evaluate.ts <corpusDir> <outDir> [--click=subtract|gate] [--profile=measured|default|both]` ; écrit `<outDir>/report.md` (tables de `aggregate`, TAR/FAR par relation × condition × fenêtre, point de fonctionnement, exclusions comptées) et `<outDir>/scores.csv` (`takeId,eventIndex,condition,windowMs,threshold,margin,relation`).

- [ ] **Step 1: Write the failing test** — un mini-corpus de test monté dans un dossier temporaire : les 12 fixtures `chords/fixtures/*.wav` + `index.json` transposés en prises JSON du format corpus ; assertions : `evaluate` écrit `report.md` et `scores.csv`, le rapport mentionne la condition `di`, le CSV a une ligne par prise × événement × fenêtre × paire du gril, et le TAR de la condition plaquée à la fenêtre 1000 ms au point de fonctionnement vaut 100 % (les fixtures gelés passent tous au point du spike).
- [ ] **Step 2: Run test to verify it fails** — FAIL.
- [ ] **Step 3: Implement** — boucle : charge les prises (cache WAV par chemin), traite les clics, mesure le profil sur les `kind: 'root'` des prises `ancrer` (toutes de la condition chevalet DI), relit chaque événement `ok` — **le profil mesuré ne s'applique qu'aux prises de sa condition** (micro chevalet DI) ; les autres restent au profil 1/h, rapportées comme référence (a), jusqu'aux prises de C. `--profile=both` enchaîne les deux passes ; `--profile=measured` ne change donc que la condition chevalet. Sorties écrites.
- [ ] **Step 4: Run test to verify it passes** — PASS.
- [ ] **Step 5: Run on the real corpus** — `node --experimental-transform-types scripts/corpus/evaluate.ts corpus/triades corpus/harnais-report --profile=both` (long : heures d'audio, ~105 prises ; lancer en tâche de fond, surveiller). Consigner le TAR/FAR réel par condition dans le rapport commité.
- [ ] **Step 6: Commit** — `feat: evaluate the chord judge over the triad corpus` (+ le rapport : `docs: report the recalibration of the chord judge`)

### Task 8: Le protocole d'enregistrement multi-instruments

**Files:**
- Create: `docs/protocole-corpus-multi-instruments.md`
- Test: aucun (document).

**Interfaces:**
- Consumes: spec piste C ; les conditions réellement présentes dans `corpus/triades` (pour l'exemple de nommage).
- Produces: le protocole que l'auteur suit pour les prises, et que la piste C rejouera dans le harnais.

- [ ] **Step 1: Write the document** — en français, reprenant la spec : matrice élaguée (**3 prises par combinaison instrument × entrée × réglage de son** : `ancrer` plaqué — profil + accords isolés ; `relier` plaqué — précédent qui sonne ; `relier` arpégé — fenêtre ouverte) ; règle de retour arrière (une condition qui rate sa cible gagne la prise qui isole l'axe manquant, ex. `ancrer` arpégé) ; casque aux prises micro ; micro intégré au gain réel de la machine ; prise et export par la page `/diagnostic` ; nommage des fichiers (même clé que le corpus : `<script>_<triade>_<style>_<entrée>_<date-heure>`) ; tableau des combinaisons à remplir par l'auteur (2 électriques × positions de micro × potard, 1 folk, micro ordinateur, micro téléphone si possible) avec la cible 95 %/2 % **par condition**.
- [ ] **Step 2: Commit** — `docs: write the multi-instrument recording protocol`
