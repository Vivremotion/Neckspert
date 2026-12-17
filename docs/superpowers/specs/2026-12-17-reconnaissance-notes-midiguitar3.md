# Reconnaissance note-accord inspirée de MIDI Guitar 3 (RE) — note de design et mesure

Date : 2026-12-17. Issue : #40. Contexte : reverse engineering de l'app macOS « MIDI Guitar 3 »
(Jam Origin, 3.0.62, Mach-O arm64 strippé, LuaJIT embarqué) — voir `/tmp/mg3/dec_ghidra/` pour le
corpus decompilé. Objectif : tirer de son reconnaisseur des idées mesurables pour le nôtre.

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

## Ce que nous en avons repris, et ce que la mesure a dit

### Retenu : `presence.ts` + variante `+presence`

- `notePresences(pooled, sampleRate)` : somme harmonique par note MIDI (partiels inharmoniques
  `h·f0·√(1+B·h²)`, peak-pick ±1.6 bins), présence = somme ≥ `gateDb` (10 dB) au-dessus du
  bruit de fond **et** fondamentale ≥ `fundamentalGateDb` (6 dB) — la fondamentale seule tue les
  sous-octaves (A3 joué, A2 « entendu » par les partiels pairs).
- `estimateNoiseFloorDb` : percentile 25 des puissances de bins dans [MIN_HZ, COMB_MAX_HZ].
- `JudgeVariant.presence` : une candidate dont une note n'est pas présente score 0 avant
  l'ajustement NNLS. Décision inchangée et stricte (seuil + marge).

### Mesuré sur `corpus/triades` (105 prises, 426 accords, `--profile=both --presence`)

- Passe `presence` = passe `default` à l'identique sur les 7 conditions (TAR 85.9/71.9/8.3/
  19.7/61.9/85.7/31.3 %) : la porte ne change aucune décision ici, les notes de l'accord attendu
  sont toujours présentes. C'est un filet de sécurité pour le corpus multi-instruments (micro
  faible niveau), pas un levier de TAR.
- Une variante « share harmonique » (score = part de la puissance spectrale expliquée, sans
  profil) a été essayée puis **retirée** : les scores se regroupent près de 1, rien ne décide
  sous la contrainte FAR ≤ 2 % (TAR 3–22 %). Le NNLS profilé reste meilleur.
- La piste qui monte vraiment reste le **profil mesuré** (passe `measured` : 89.1 % vs 71.9 %
  en chevalet sec relayer, 16.7 % vs 8.3 % en ancrer) — conforme à la décision du 2026-12-15.

## Fichiers

- `src/lib/infrastructure/audio/chords/presence.ts` (+ `presence.spec.ts`)
- `src/lib/infrastructure/audio/chords/judge.ts` (porte présence), `variants.ts`
  (`presenceVariant`), `index.ts`
- `scripts/corpus/evaluate.ts` : option `--presence` (passe `presence`)
