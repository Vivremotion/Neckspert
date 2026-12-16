# Corpus synthétique — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** la prise « matrice de notes seules » enregistrable depuis l'app (port du module du spike vers `main` + script `noter`), et le synthétiseur hors-ligne qui superpose ces notes pour produire les jumelles des prises réelles et mesurer l'écart.

**Architecture:** côté app, le module d'enregistrement du spike (`$lib/spike/triads/`, branche `spike/triades-detection`) est porté en module durable `src/lib/corpus/` (format de prise v1 **inchangé**), avec une page `/dev/corpus` et un nouveau script `noter` (toutes les cordes, cases 0–15, une note par barre). Côté harnais, `scripts/corpus/` gagne le découpage des notes de la matrice, la superposition (strum décalé + jitter à graine fixe, vélocité tirée de la distribution mesurée, variante étouffée), la génération des jumelles et le rapport d'écart TAR réel vs synth.

**Tech Stack:** TypeScript, Svelte 5 (runes) pour la page, Vitest, scripts Node hors-ligne (`--experimental-transform-types`), WAV 16 bits PCM mono.

**Spec:** `docs/superpowers/specs/2026-12-16-corpus-synthetique-design.md` (le plan argumente depuis la spec ; les exécutants lisent les deux). Protocole : `docs/protocole-corpus-multi-instruments.md` (branche `plan/40-piste-b` — la section « matrice de notes » de la tâche 3 s'y ajoutera à la fusion).

## Global Constraints

- Le format de prise `neckspert-triads-corpus` version 1 ne change pas : `loadTake` (`scripts/corpus/loadTake.ts`) charge les prises synthétiques **sans modification**.
- WAV : 16 bits PCM mono, mêmes conventions que `encodeWav` du spike.
- La synthèse est **déterministe** : RNG à graine (`mulberry32`), graine dérivée de l'id de la prise — rejouer la synthèse produit le même WAV.
- Les prises synthétiques sont étiquetées à part : champ `style` suffixé `-synth` (ex. `plaque-synth`) — jamais comptées dans le dénominateur des 95 %.
- Les niveaux restent naturels : aucun gain « qui arrange la détection », clamp seul en sortie de mixage.
- Copie UI en français ; TDD, `*.spec.ts` colocalisés ; les fichiers `.svelte` s'écrivent avec le skill `svelte-code-writer`.
- Tests : `npx vitest run <chemin>` ; scripts harnais : `node --experimental-transform-types`.

## Review Focus

- **Note de la matrice perdue silencieusement** (attaque ratée, niveau trop bas) : `notes.ts` découpe toutes les events `ok` de la prise `noter` et rapporte celles qu'il écarte — une note manquante doit se voir, pas se taire. Test dans la tâche 4.
- **Jitter qui empiète sur l'événement suivant** : l'attaque décalée reste avant le temps de l'événement suivant moins une garde ; sinon la fenêtre de décision lit deux accords. Test dans la tâche 5.
- **Mixage qui clippe** (accord plaqué à fort niveau) : sortie dans [−1, 1] par clamp, jamais de wrap 16 bits. Test dans la tâche 5.
- **Fréquences d'échantillonnage différentes** (matrice à 48 kHz, prise cible à 16 kHz) : les notes sont rééchantillonnées au taux de la prise cible ; une prise à taux mélangés est une prise fausse. Test dans la tâche 5.
- **Combinaison sans sa matrice** (prise réelle dont aucun `noter` ne porte le même `guitar` + `input.kind`) : `jumelles.ts` échoue en listant les combinaisons manquantes, ne produit pas de jumelle partielle en silence. Test dans la tâche 6.

---

### Task 1: Le module corpus sur `main` — port du format et des plans de prises

**Files:**
- Create: `src/lib/corpus/takes.ts`
- Create: `src/lib/corpus/triads.ts`
- Test: `src/lib/corpus/takes.spec.ts`
- Test: `src/lib/corpus/triads.spec.ts` (porté de `src/lib/spike/triads/voicings.spec.ts` du spike)

**Interfaces:**
- Consumes: rien de nouveau ; le code source à porter est `git show spike/triades-detection:src/lib/spike/triads/corpus.ts` et `…:src/lib/spike/triads/voicings.ts`.
- Produces: `planTake(script: 'ancrer' | 'relier', subject: { triad: Triad }): Plan`, `corpusEvents(plan, firstBeatSec, secondsPerBeat): CorpusEvent[]`, `takeKey(script, subject, style, input): string`, `encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer`, `CORPUS_FORMAT`, `CORPUS_VERSION`, `BEATS_PER_BAR`, `COUNT_IN_BEATS`, `SCRIPTS`, `STYLES`, `SCRIPT_LABEL`, `STYLE_LABEL`, types `Script`, `Style`, `InputKind`, `Plan`, `PlannedEvent`, `CorpusEvent`, `TakeFile`, `Voicing`, `Triad`, `voicingRecord`.

- [ ] **Step 1: Écrire le test qui prouve le port** — `takes.spec.ts` : `planTake('ancrer', { triad: A majeur })` rend, par forme, un événement `root` (beat pair, `ringing` selon la forme précédente) puis un `chord` 2 beats plus loin ; `planTake('relier', …)` rend `linkedShapes` (montée puis redescente sans répéter le sommet), un `chord` par barre, `previous` = l'accord d'avant, `ringing: 'none'` seulement au premier ; `corpusEvents` calcule `timeSec = firstBeatSec + (COUNT_IN_BEATS + event.beat) * secondsPerBeat` et `ok: true` ; `takeKey('ancrer', 'A', 'plaque', 'di')` vaut `'ancrer_A_plaque_di'` ; `encodeWav` écrit un en-tête RIFF 16 bits PCM mono dont la longueur vaut `44 + 2 * samples.length` (réutilise `readWav` de `src/lib/infrastructure/audio/chords/testing/wav.ts` pour relire).

- [ ] **Step 2: Vérifier que le test échoue** — Run: `npx vitest run src/lib/corpus/takes.spec.ts` — Expected: FAIL (module absent).

- [ ] **Step 3: Porter les fichiers** — Extraire le contenu du spike (`git show spike/triades-detection:src/lib/spike/triads/corpus.ts > src/lib/corpus/takes.ts`, idem `voicings.ts` → `triads.ts`) puis adapter : imports relatifs `'./triads.ts'` ; `Script` réduit à `'ancrer' | 'relier'` et `Style` à `'plaque' | 'arpege'` (le protocole a abandonné `mélangé`, et `isole`/`grilles` ne sont pas au protocole — supprimer leurs planners et labels) ; en-tête de fichier qui dit « porté du spike, module durable » au lieu de « throwaway ».

- [ ] **Step 4: Vérifier que les tests passent** — Run: `npx vitest run src/lib/corpus/` — Expected: PASS.

- [ ] **Step 5: Commit** — `feat: port the corpus take format and triad plans from the spike`

### Task 2: Le script `noter` — la matrice de notes seules

**Files:**
- Modify: `src/lib/corpus/takes.ts`
- Test: `src/lib/corpus/takes.spec.ts`

**Interfaces:**
- Consumes: `planTake`, `corpusEvents`, types de la tâche 1.
- Produces: `planTake` accepte `script: 'noter'` avec `subject: { string: StringNumber }` (nombre 1–6, 1 = corde aiguë, importé de `$lib/domain/music`) ; `Script` inclut `'noter'`, `Style` inclut `'seule'` (style réservé à `noter`, label « notes seules ») ; les événements produits sont `kind: 'root'`, un par barre, `note.string` = numéro de corde, `note.fret` croissant de 0 à 15, `voicing` mono-note (`chord` = nom de la note, `root` = idem, `quality: 'major'`, `rootString` = numéro de corde, `frets: [fret]`, `midi: [midi]`) ; `takeKey('noter', 'G', 'seule', 'di')` vaut `'noter_G_seule_di'` (`subject` de `noter` rend le label de corde : `'E'`, `'A'`, `'D'`, `'G'`, `'B'`, `'e'` — la corde 6 est `'E'` grave, la corde 1 `'e'` aiguë, conventions guitare).

- [ ] **Step 1: Écrire le test qui décide la matrice** — `takes.spec.ts` ajoute : `planTake('noter', { string: 3 })` rend 16 événements (cases 0–15), `kind: 'root'` chacun, beats consécutifs d'une barre (`i * BEATS_PER_BAR`), `midi` = midi de la corde G à vide (55) + fret, `note = { string: 3, fret, midi }`, `voicing.frets` = `[fret]`, `voicing.midi` = `[midi]`, `voicing.chord` = nom anglais de la note ; `subjectKey('noter', { string: 3 })` vaut `'G'` et pour `string: 1` vaut `'e'` ; les cases 0–15 de la corde 6 (mi grave, midi 40 + fret) restent dans le range du juge (35–84).

- [ ] **Step 2: Vérifier que le test échoue** — Run: `npx vitest run src/lib/corpus/takes.spec.ts` — Expected: FAIL (`noter` inconnu).

- [ ] **Step 3: Implémenter le planner `noter`** — dans `takes.ts` : constante `MATRIX_FRETS = 16` (cases 0–15, toute la plage utile du juge), midi à vide par numéro de corde `[40, 45, 50, 55, 59, 64]` (corde 1 → 64), nom de note par `parseSpelledNote`/nom anglais depuis `$lib/domain/music`, `Subject` = `{ triad?: Triad; string?: StringNumber }` avec validation (un script exige son sujet).

- [ ] **Step 4: Vérifier que les tests passent** — Run: `npx vitest run src/lib/corpus/` — Expected: PASS.

- [ ] **Step 5: Commit** — `feat: plan the lone-note matrix take, every string and fret the judge hears`

### Task 3: Le recorder et la page `/dev/corpus`

**Files:**
- Create: `src/lib/corpus/recorder.ts`
- Create: `src/routes/dev/corpus/+page.svelte`
- Test: `src/routes/dev/corpus/page.svelte.spec.ts` (au minimum : la page rend le choix de script et la saisie `guitar` ; les phases s'enchaînent sur une fausse recorder — modèle : `src/routes/page.svelte.spec.ts` et `src/lib/ui/screens/calibration/fakeServices.ts`)
- Modify: `docs/protocole-corpus-multi-instruments.md` — seulement si la branche `plan/40-piste-b` est déjà fusionnée ; sinon noter la section à ajouter dans le message de commit.

**Interfaces:**
- Consumes: `planTake`, `corpusEvents`, `takeKey`, `encodeWav`, `TakeFile` (tâches 1–2) ; `CorpusRecorder` porté tel quel du spike (`git show spike/triades-detection:src/lib/spike/triads/recorder.ts`), la page adaptée de `git show spike/triades-detection:src/routes/dev/corpus/+page.svelte`.
- Produces: des prises sur disque au format v1 (json + wav + `,ok` remis à `false` depuis la revue), nommées `<takeKey>_<date-heure>` — la matière des tâches 4–6.

- [ ] **Step 1: Porter la recorder** — `src/lib/corpus/recorder.ts` depuis le spike, imports `$lib` intacts, en-tête « porté du spike, module durable ». Aucun changement de comportement ; la classe est testée par la page (elle exige `AudioContext` — pas de test unitaire direct, comme au spike).

- [ ] **Step 2: Porter et étendre la page** — `src/routes/dev/corpus/+page.svelte` depuis le spike, puis : champs de combinaison en tête de formulaire (`guitar` texte libre obligatoire — jamais vide ni « — » —, `input.kind` `di`/`micro`) ; scripts proposés `ancrer`, `relier`, `noter` ; pour `noter`, un choix de corde (1–6) remplace le choix de triade et le label d'avancement affiche `noter_<corde>_<style>_<entrée>` ; le reste (décompte, métronome, phases `idle/recording/review/saving`, revue case par case, écriture dans un répertoire choisi via `showDirectoryPicker`) reste le comportement du spike. En-tête du fichier : page dev d'enregistrement du corpus, protocole en référence.

- [ ] **Step 3: Test de la page** — `page.svelte.spec.ts` : la page rend les trois scripts et refuse d'enregistrer tant que `guitar` est vide ; sur une fausse recorder (mêmes seams que le spike : la page reçoit sa recorder par prop ou factory injectable — si le spike l'instancie en dur, introduire la factory, c'est le seul écart au port), le cycle enregistrer → revue → sauver écrit un JSON parsable dont `script`, `style`, `guitar` et `events.length` correspondent au plan.

- [ ] **Step 4: Vérifier** — Run: `npx vitest run src/routes/dev/corpus/ src/lib/corpus/` — Expected: PASS. Puis `npm run build` (ou `npx vite build`) passe — la page est dans le bundle dev.

- [ ] **Step 5: Commit** — `feat: record corpus takes, including the lone-note matrix, from /dev/corpus`

### Task 4: `scripts/corpus/notes.ts` — découpe et niveaux des notes de la matrice

**Files:**
- Create: `scripts/corpus/notes.ts`
- Test: `scripts/corpus/notes.spec.ts`

**Interfaces:**
- Consumes: `loadTake`, `readWav` (`src/lib/infrastructure/audio/chords/testing/wav.ts`), les prises `noter` de la tâche 3.
- Produces: `sliceNotes(dir: string, jsonName: string): { notes: NoteSample[]; skipped: { index: number; reason: string }[] }` où `NoteSample = { midi: number; string: StringNumber; fret: number; startSec: number; samples: Float32Array; sampleRate: number; rms: number }` ; `skipped` porte les events `ok: false` ou sans attaque audible (rms de la fenêtre sous un plancher fixé, ex. 1e-3) — jamais écartés silencieusement.

- [ ] **Step 1: Écrire le test de découpe** — `notes.spec.ts` monte une prise `noter` de test dans un dossier temporaire : synthèse de deux notes (générateur sinusoïdal 440 Hz puis 554 Hz, 0,5 s chacune, attaque à `timeSec` de l'event, silence entre les deux) écrites en WAV 16 bits + json v1 (`script: 'noter'`, events `kind: 'root'` avec `note`, `timeSec`, `ok: true`) ; assertions : deux `NoteSample`, `startSec` à ± 50 ms des attaques, `rms` > 0 pour les deux, `samples.length` couvre la note jusqu'à l'event suivant (moins une garde de 200 ms) ; une troisième event `ok: false` revient dans `skipped` avec sa raison, pas dans les notes ; un plancher de niveau (note de 1e-5) revient dans `skipped` avec `reason: 'level'`.

- [ ] **Step 2: Vérifier que le test échoue** — Run: `npx vitest run scripts/corpus/notes.spec.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter `sliceNotes`** — fenêtre d'une note : de `timeSec − 50 ms` à `timeSec` de l'event suivant − 200 ms (la dernière note va jusqu'à `durationSec − 100 ms`) ; détection d'attaque à l'intérieur : premier échantillon au-dessus de 10 % du max local de la fenêtre ; `rms` mesuré sur 200 ms après l'attaque ; `string`/`fret`/`midi` recopiés de `note`.

- [ ] **Step 4: Vérifier que le test passe** — Run: `npx vitest run scripts/corpus/notes.spec.ts` — Expected: PASS.

- [ ] **Step 5: Commit** — `feat: slice the matrix take into labelled lone-note samples`

### Task 5: `scripts/corpus/synthetize.ts` — la superposition

**Files:**
- Create: `scripts/corpus/synthetize.ts`
- Create: `scripts/corpus/wavWrite.ts`
- Test: `scripts/corpus/synthetize.spec.ts`

**Interfaces:**
- Consumes: `sliceNotes` (tâche 4), `loadTake` + `readWav`, les planners de `src/lib/corpus/takes.ts` (importés comme le fait `evaluate.ts`), `mulberry32` (à écrire ici, 10 lignes, testée par déterminisme).
- Produces: `synthetizeTake(realTake: LoadedTake, notes: NoteSample[], options: { seed: number }): TakeFile` + `writeTake(dir: string, take: TakeFile, samples: Float32Array): void` (json indenté + wav 16 bits) ; le champ `style` de la prise produite vaut `${style}-synth` ; `id` vaut `${realTake.meta.id}_synth`.

- [ ] **Step 1: Écrire les tests qui pincent la physique** — `synthetize.spec.ts`, avec une prise réelle factice (events `chord` plaqué, events `chord` arpégé) et des `NoteSample` factices (sinusoïdes distinctes par midi) : (a) **plaqué** — chaque note du voicing commence à `timeSec + jitter` avec |jitter| ≤ 20 ms, toutes dans la même fenêtre de 50 ms ; (b) **arpégé** — la note k commence à `timeSec + k * secondsPerBeat` ± 20 ms ; (c) **jitter borné** — aucune attaque après `timeSec` de l'event suivant − 250 ms ; (d) **déterminisme** — deux appels avec la même graine rendent des échantillons identiques, deux graines différentes non ; (e) **clip** — des notes à forte amplitude additionnées restent dans [−1, 1] ; (f) **étouffé** — option `mute: true` : l'enveloppe de chaque note décroît de ≥ 20 dB sur les 300 ms après l'attaque ; (g) **rééchantillonnage** — des notes à 48 kHz sur une prise cible à 16 kHz sont rééchantillonnées (le WAV produit porte le taux de la prise cible et les notes sonnent au bon midi, vérifié par zéro-crossing) ; (h) **format** — le json écrit est chargé par `loadTake` sans erreur, `style` suffixé, `events` recopiés à l'identique (y compris `ok: false`).

- [ ] **Step 2: Vérifier que les tests échouent** — Run: `npx vitest run scripts/corpus/synthetize.spec.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter** — pour chaque event `ok` : notes du voicing retrouvées par `midi` dans les `NoteSample` (choix : la note de même `midi` et même `string` si elle existe, sinon même `midi` seule ; une note manquante lève une erreur nommant midi et prise) ; gains de vélocité tirés de la distribution empirique des `rms` des notes de la matrice (échantillonnage uniforme dans les rms observés, un gain par note) ; superposition par addition sur un buffer de la durée de la prise réelle ; `wavWrite.ts` porte l'encodeur 16 bits (port de `encodeWav` en version Node) ; constants de physique en tête de fichier (`JITTER_MS = 20`, `GUARD_MS = 250`, `MUTE_DB = −20`, `MUTE_MS = 300`) — un seul endroit à régler.

- [ ] **Step 4: Vérifier que les tests passent** — Run: `npx vitest run scripts/corpus/` — Expected: PASS.

- [ ] **Step 5: Commit** — `feat: superpose matrix notes into synthesized takes with seeded jitter`

### Task 6: `scripts/corpus/jumelles.ts` — les jumelles et le rapport d'écart

**Files:**
- Create: `scripts/corpus/jumelles.ts`
- Test: `scripts/corpus/jumelles.spec.ts`

**Interfaces:**
- Consumes: `synthetizeTake`, `writeTake` (tâche 5), `sliceNotes` (tâche 4), `loadTake` ; la sortie `scores.csv` de `evaluate.ts` (`takeId,eventIndex,condition,windowMs,threshold,margin,relation,…`) pour la mesure.
- Produces: CLI `node --experimental-transform-types scripts/corpus/jumelles.ts <corpusDir> <matrixDir> <outDir>` qui : (1) pour chaque prise réelle, trouve les prises `noter` de même `guitar` + `input.kind` — échec explicite listant les combinaisons manquantes sinon ; (2) écrit la jumelle de chaque prise réelle dans `outDir` ; (3) sous-commande `--gap <scoresCsv>` : lit le CSV de `evaluate` et imprime la table TAR par relation et condition, réelle vs synth (clés appariées en retirant le suffixe `_synth`), avec l'écart en points et le verdict de la spec (< 2 : instrument de mesure ; 2–5 : barre d'erreur à rapporter ; > 5 : diagnostic seulement).

- [ ] **Step 1: Écrire les tests** — `jumelles.spec.ts`, dossier temporaire : une prise réelle factice + une prise `noter` factice de même `guitar`/`input.kind` → la jumelle existe dans `outDir`, `style` suffixé, événements identiques ; une prise réelle dont la combinaison n'a pas de matrice → la commande échoue (code ≠ 0) en listant la combinaison, et aucune jumelle partielle n'est écrite ; `--gap` sur un CSV de deux lignes factices (même prise, relation `unison`, décisions 1/2 réelle vs 0/2 synth) imprime l'écart 50 points et le verdict `diagnostic`.

- [ ] **Step 2: Vérifier que les tests échouent** — Run: `npx vitest run scripts/corpus/jumelles.spec.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter** — appariement par `guitar` (chaîne exacte — le protocole fait du nom lisible la clé de combinaison) + `input.kind` ; si plusieurs matrices (une par corde), toutes sont chargées ; la jumelle recopie `latencyMs`, `firstBeatSec`, `tempoBpm` de la prise réelle ; le WAV est synthétisé à la durée de la prise réelle ; `--gap` parse le CSV, agrège TAR par (condition, relation, fenêtre) pour les clés réelles et `_synth`, imprime la table markdown et l'écart.

- [ ] **Step 4: Vérifier que les tests passent** — Run: `npx vitest run scripts/corpus/` — Expected: PASS.

- [ ] **Step 5: Commit** — `feat: generate twin takes from the note matrix and report the real-vs-synth gap`

### Task 7: Le fil — protocole, et mesure d'essai sur le corpus existant

**Files:**
- Modify: `docs/protocole-corpus-multi-instruments.md` (si fusionnée ; sinon `docs/superpowers/specs/2026-12-16-corpus-synthetique-design.md`, section « Ce qui reste au builder » — cocher)

**Interfaces:**
- Consumes: tout ce qui précède ; le corpus réel `corpus/triades` (local, hors git).

- [ ] **Step 1: La section du protocole** — en français, dans le ton du document : la prise `noter` (une par corde, cases 0–15, style `seule`) s'ajoute aux 3 prises par combinaison, **même session**, mêmes réglages, gain réel ; elle sert deux fois (profil complet + matière des jumelles) ; la page est `/dev/corpus` ; le tableau § 4 gagne une colonne « matrice ☐ 6 prises ».

- [ ] **Step 2: Essai réel** — sur le corpus local de l'auteur (`corpus/triades`, condition chevalet-DI seule à avoir sa matière) : si la matrice n'existe pas encore, le documenter comme restant à faire à la prochaine session ; si une matrice existe (les fondamentales d'`ancrer` ne suffisent pas — ne pas improviser de matrice), lancer `jumelles.ts` sur 2–3 prises et consigner l'écart dans `corpus/harnais-report/`.

- [ ] **Step 3: Commit** — `docs: add the note-matrix take to the recording protocol`
