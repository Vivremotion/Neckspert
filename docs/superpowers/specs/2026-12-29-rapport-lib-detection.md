# Rapport — lib de détection (`src/lib/detect`) sur `main`, 2026-12-29

Issue #40. État à `0751b493`. Sources de vérité : harnais offline (`scripts/corpus/evaluate.ts`)
et exports de diagnostic réels (liens en bas).

## Ce qui est sur main

- **`src/lib/detect`** : `noteTracker` (événements note on/off : midi, pitchHz, vélocité, pressure,
  brightness, confidence, durée ; carte de présence par trame) + `chordMatcher` (candidats
  `{id, midis, group}`, pooling médian, seuil/marge entre groupes) + `presence` (explication
  harmonique gloutonne, `contrastDb` gradué) + `spectral`/`pitch`.
- **Prod par défaut** (`createApp`) : capteur `'note'` → `PresenceNoteDetector` (noteTracker,
  note-on piloté par les attaques, une attaque = une note), capteur `'chord'` →
  `PresenceChordVerifier` (noteTracker + chordMatcher). `noteDetector: 'legacy'` /
  `chordVerifier: 'nnls'` en opt-out.
- Champ `detection` par attente d'exo (`poolMs`/`threshold`/`margin`/`contrastScaleDb`), documenté
  pour les LLM auteurs d'exos dans `docs/fichiers-de-definitions.md`.
- Journal de diagnostic branché sur les deux capteurs (`chord.expectation`/`chord.report`).
- Harnais : passe `--matcher` ; script d'enregistrement `forme` (run de forme montant le manche,
  n'importe quelles cordes, muettes incluses) dans `/dev/corpus` (dev seulement, 404 en prod).

PRs mergées : #49 (lib + gate présence opt-in), #51 (chordMatcher + adapter + detection),
#52 (PresenceNoteDetector), #53 (note-ons pilotés par attaques — ronflette secteur),
#54 (note datée au temps de l'attaque — contrat calibration 30 ms), #55 (reset du pool matcher
à chaque attaque), #56/#57 (script forme), #58 (journal), #59 (une note par attaque).

## Métriques offline (harnais)

- `corpus/raw` notes seules (24 prises, 384 événements, DI) : rappel frame 98,4 %, rappel ON
  96,4 %, latence médiane ON 167 ms. Précision ON 23,6 % (rappel mesuré seul — voir limites).
- `corpus/raw` accords (16 prises `ancrer`) : reconnaissance 84,4 % (majorité fenêtre) /
  87,5 % avec `contrastDb ≥ 40`.
- `corpus/triades` (105 prises, fenêtre finale, point optimal balayé) : matcher vs NNLS —
  moyenne 59,5 % vs 49,3 %, gagne 4/7 conditions, régresse sur `di/melange` (résonance,
  réglable via `detection.poolMs`).
- 5 runs `forme` fraîchement enregistrés (70 accords, DI plaque) : **100 % TAR, 0 % FAR** aux
  deux juges (passe `default` et `matcher`), 250 ms et finale.

## Problèmes constatés en conditions réelles (exports de diagnostic)

Liens locaux :

- `/Users/cyril/Downloads/neckspert-diagnostic-2026-12-29 (1)` — sessions `chord-anchor`
  14:58 et 15:19 (15 contestés).
- `/Users/cyril/Downloads/neckspert-diagnostic-2026-12-29 (2)` — session 15:47 (19 contestés).
- `/Users/cyril/Downloads/neckspert-diagnostic-2026-12-29 (3)` — session 15:59 (4 contestés).

Lecture des contestés (apprentissage.json, champ `contested`) :

| export | session | contestés | erreurs note racine | erreurs accord |
| --- | --- | ---: | ---: | ---: |
| (1) | 12-29 14:58 + 15:19 | 15 | 14 | 1 (aucune décision) |
| (2) | 12-29 15:47 | 19 | 18 | 0 |
| (3) | 12-29 15:59 | 4 | 4 | 0 (accord `correct: true` à chaque fois) |

**Constat** : dans l'app, les « accords refusés » sont en fait la **note racine jouée seule**
(partie « ancrer » de `chord-anchor`) mal détectée ; le capteur d'accords est correct dans tous
les cas contestés de (2) et (3).

Rejeu des prises audio dans le détecteur (avec le code de `main`) :

- transitoires d'attaque allumaient jusqu'à **12 notes simultanées** (partiels) → corrigé par
  #59 (une attaque = une note) : salves 12 → ≤2 ON/attaque ;
- racine détectée à l'attaque de la mesure : **23/29** (prise 15:47) et **9/12** (prise 15:59) ;
- sur les ratés restants, la fondamentale a `contrastDb = -Infinity` à l'attaque : ce n'est pas
  un maximum local (partagée avec un pic voisin/partial à basse fréquence, où un demi-ton <
  1 bin à 48 kHz/8192).

## Limites connues / non résolus

- Notes seules en conditions réelles : ~75–80 % de racine détectée aux attaques de mesure sur
  les prises diagnostiquées ; les cas ratés ont la fondamentale noyée (pas un pic). Pistes
  explorées et **rejetées** : soustraction des partiels de l'accord précédent (les cordes sont
  étouffées avant, et les notes partagées seraient supprimées), assouplissement de la gate
  max-local (branche `feat/40-relax-gate`, fermée : 100 faux ON/10 s de bruit, aucun gain),
  indice d'expectation côté capteur (refusé par l'auteur), interpolation parabolique + ON par
  majorité (branche `feat/40-note-pitch-pool`, PR #61 fermée sans merge : pas d'amélioration
  visible en local).
- Piste restante la plus sûre : fenêtre plus longue (meilleure résolution en fréquence dans le
  grave) — mais latence +~170 ms et moins bonne séparation en jeu rapide (100 ms/note) ; à
  tester comme paramètre, ou fenêtre longue réservée au registre grave.
- Précision ON (23,6 %) : le harnais ne mesurait que le rappel ; la précision ON reste à mesurer
  proprement (les ON parasites de partiels sont filtrés côté adapter, pas dans la métrique).

## Hygiène

- `profile` (profil de timbre) retiré : mesuré sans effet (comb ni présence) sur `corpus/raw`.
- Perf : 0,58 ms/trame vs budget 21 ms (~3 % CPU) — pas de besoin WASM.
- 4111 tests passent, `svelte-check` propre au 2026-12-29.
