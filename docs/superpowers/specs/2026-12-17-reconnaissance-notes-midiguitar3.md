# Reconnaissance note-accord inspirée de MIDI Guitar 3 (RE) — note de design et mesure

Date : 2026-12-17, re-mesuré 2026-12-27. Issue : #40. Contexte : reverse engineering de l'app
macOS « MIDI Guitar 3 » (Jam Origin, 3.0.62, Mach-O arm64 strippé, LuaJIT embarqué) — voir
`/tmp/mg3/dec_ghidra/` pour le corpus decompilé. Objectif : tirer de son reconnaisseur des idées
mesurables pour le nôtre.

## Ce que fait MIDI Guitar 3 (constaté dans le binaire, pas documenté par l'auteur)

- Spectre de magnitude par canal : FFT réelle 4096 points via Accelerate (`vDSP_ctoz` →
  `vDSP_fft_zrip` → `vDSP_zvabs`).
- Détection **note d'abord**, sans profil de timbre : balayage d'une fondamentale candidate, somme
  des magnitudes aux partiels (harmoniques 1..5, dont un terme étiré ~5.383), conversion
  bin → note `12·log2(bin/6.875) − 3` (440 Hz ↔ 69). Suivi du pic par note.
- Porte (**gate**) en **dB au-dessus du bruit de fond** (plafond de bruit + gate, clamp
  [−100, −60] dB) : la décision est relative au niveau de bruit, donc indépendante du gain
  d'entrée (DI vs micro d'ordinateur).
- L'accord est nommé à partir de l'ensemble de notes détectées ; MPE en sortie (UMP type 2/3).

## Ce que nous en avons repris

### `src/lib/detect` : la lib de détection standalone

- `presence.ts` — `notePresences(pooled, sampleRate)` : somme harmonique par note MIDI (partiels
  inharmoniques `h·f0·√(1+B·h²)` via `partialHz`, peak-pick ±1,6 bin), puis **explication
  harmonique gloutonne** : les pics spectraux sont scannés du grave vers l'aigu ; un pic net
  (`fundamentalGateDb` = 15 dB au-dessus de son voisinage) dont la somme harmonique dépasse le
  bruit de fond de `gateDb` = 10 dB est accepté comme fondamentale, et ses partiels sont marqués
  expliqués. Une corde ne produit donc qu'une note, pas un accord de ses partiels. Chaque note
  porte en plus un `contrastDb` (pic fondamental vs médiane du voisinage) — signal gradué qui
  distingue une note « écrasée » (octave d'une note jouée : contraste élevé, `present=false`) d'une
  note jamais jouée (contraste bas).
- `noteTracker.ts` — `createNoteTracker` : streaming note on/off (pitch, velocity, pressure,
  brightness, confidence, duration) + carte de présence par frame, sur `FrameSlicer`
  (`spectral.ts`) ; hystérésis, `offFrames` pour le release, `minConfidenceFrames` pour la
  confirmation.
- `pitch.ts` : `midiToHz`/`hzToMidi`/`partialHz` et les constantes (B1..C6, partiels, B=1e-4).

**Coût connu de l'explication gloutonne** : la fondamentale d'une note qui coïncide avec un
partiel d'une note plus basse (l'octave d'une fondamentale doublée, la quinte écrasée) n'est
jamais `present` — mesuré : D3+A3+D4+F#4 synthétique → D4 `present=false`, `contrastDb`≈53 dB,
et le tracker n'entend que D3 sur la paire D3+D4. `contrastDb` existe précisément pour ça.

### Variante `+presence` du judge

- `JudgeVariant.presence` : une candidate dont une note ne passe pas la porte score 0 avant
  l'ajustement NNLS. `presenceVariant(base, presence, presenceRecoveryDb?)` : par défaut la porte
  est stricte ; `presenceRecoveryDb` fait aussi passer les notes non présentes dont le contraste
  dépasse ce seuil — le correctif du faux négatif octave ci-dessus, au coût mesuré ci-dessous.

## Mesures sur `corpus/triades` (105 prises, 426 accords, `--profile=both --presence`)

TAR par condition, à seuil/marge optimaux sous FAR ≤ 2 % (re-mesure 2026-12-27, branche
complète — l'explication gloutonne de `presence.ts` incluse) :

| condition                           |    default | +presence strict | +presence recovery 20 dB | recovery 10 dB |
| ----------------------------------- | ---------: | ---------------: | -----------------------: | -------------: |
| di/arpege/relier/manche             |     20,3 % |       **98,4 %** |                   12,5 % |         15,6 % |
| di/melange/relier/chevalet sec      |     28,1 % |        **100 %** |                   96,9 % |         43,8 % |
| di/plaque/ancrer/chevalet sec       |   **50 %** |              0 % |                   13,9 % |         13,9 % |
| di/plaque/banc                      |     46,5 % |       **98,6 %** |                   21,1 % |         29,6 % |
| di/plaque/relier/manche             |     96,8 % |        **100 %** |                   98,4 % |         98,4 % |
| micro/arpege (chevalet, acoustique) |        0 % |        **100 %** |                **100 %** |         98,4 % |
| micro/plaque (chevalet, acoustique) | **98,4 %** |           56,3 % |               **98,4 %** |         98,4 % |

Lecture :

- La passe `+presence` (stricte) n'est **plus** un filet de sécurité neutre depuis l'explication
  gloutonne : c'est un **levier** — elle double ou mieux le TAR sur quatre conditions (dont
  micro/arpege, où rien ne décidait), et elle détruit `ancrer` (0 %) et micro/plaque (56 %).
  La mesure du 2026-12-17 (« identique à default ») décrivait la porte d'avant l'explication
  gloutonne ; elle ne se reproduit plus.
- Le `presenceRecoveryDb` ne répare pas `ancrer` (les notes écrasées y restent sous le seuil) et
  fait perdre à `arpege` l'essentiel du gain (98 % → 12 % à 20 dB) : les positions de partiel
  des notes jouées offrent un contraste ≥ 20 dB aux candidates rivales. Distributions mesurées
  sur `ancrer_*` : écrasées (jouées, non présentes) médiane 33,3 dB ; absentes médiane 7,3 dB,
  p90 32,4 dB — les distributions se chevauchent, aucun seuil binaire ne sépare proprement.
- Une variante « share harmonique » (score = part de la puissance spectrale expliquée, sans
  profil) a été essayée puis **retirée** : les scores se regroupent près de 1, rien ne décide
  sous la contrainte FAR ≤ 2 % (TAR 3–22 %). Le NNLS profilé reste meilleur ; de même, un
  matcheur par pitch classes sur la seule carte de présence (sans peigne) plafonne à 34 %
  d'argmax — le peigne reste indispensable.
- La piste qui monte vraiment reste le **profil mesuré** (passe `measured`, prises chevalet DI).

Conclusion : la variante `+presence` doit être traitée comme une candidate à part entière dans le
harnais de recalibrage (par condition), pas comme un filet — et le cas `ancrer` montre que la
porte stricte vetoe l'accord joué quand une de ses notes est masquée. Le corpus ne contient
aucun voicing doublé à l'octave : le faux négatif octave n'y est pas mesurable, seulement
démontré (test `judge.spec.ts`).

## Correctifs apportés à la branche (2026-12-27, review)

- `FrameSlicer.push` prenait chaque frame à la fin du buffer en retirant le hop au début : un
  push plus grand que `fftSize` émettait la même fenêtre (la plus récente) en boucle et perdait
  les autres. Corrigé (frame prise au début) + tests multi-frames (`spectral.spec.ts`).
- `presenceRecoveryDb` ajouté à la variante présence (voir ci-dessus), défaut strict.
- `hzToMidi` documenté (fractionnaire), `partialHz` facteur unique des partiels,
  `brightnessOf` aligné sur les constantes et le peak-pick, `confidenceFrames` paramétrable.

## Fichiers

- `src/lib/detect/` : `presence.ts` (+ `presence.spec.ts`), `noteTracker.ts`
  (+ `noteTracker.spec.ts`), `pitch.ts`, `spectral.ts` (+ `spectral.spec.ts`), `index.ts`
- `src/lib/infrastructure/audio/chords/` : `judge.ts` (porte présence + recovery),
  `variants.ts` (`presenceVariant`), `index.ts`
- `scripts/corpus/evaluate.ts` : option `--presence` (passe `presence`)
- Harness locaux non commités : `crushed.local.ts`, `pc-match.local.ts`, `contrast-dist.local.ts`
  (distributions de contraste), `bench.local.ts` (24,6 % du temps réel), `detect-metrics.local.ts`
