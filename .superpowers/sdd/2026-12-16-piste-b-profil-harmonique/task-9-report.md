# Task 9 Report — Adoption en production (per-frame@200 · (a) · 0.4/0.1)

**Status: SIGNOFF_NEEDED** — the adoption flipped frozen-fixture verdicts; per the dispatch, fixture
updates wait for the author's per-verdict sign-off recorded in `DECISION.md`. Steps 1–3 are done and
green; steps 4–6 are paused mid-way at the STOP the dispatch prescribes.

## What was done (TDD)

1. **Step 1 — failing adoption test** (`src/lib/infrastructure/audio/chords/adoption.spec.ts`, new):
   - the embedded profile equals the decision's constant profile (a), exact array equality
     (`1.410, 0.500, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035`) — `DEFAULT_VARIANT.profile`;
   - the global point: `thresholdAt(DEFAULT_VARIANT, …) === 0.4`, margin `0.1`, `FIRST_READING_MS === 200`;
   - **one case per window of the grid** (200, 300, 400 … 2000 ms): `judgeWindow` receives
     `windowMs` and resolves `variant.threshold` — asserted both with the adopted constant
     threshold (resolves 0.4 at every window) and with window-varying threshold functions
     (release-only-early / release-only-late), whose decisions flip exactly at the 300 ms boundary;
   - the verifier defaults to the retained policy: first reading at 200 ms, per-frame judging,
     final decision on the synthetic chord; the `nothingFinalMs` option shortens the
     nothing-final grid (700 ms case) while the default keeps `NOTHING_FINAL_MS` (1000 ms case).
2. **Step 2 — run → FAIL**: 7/7 adoption tests failed before implementation (grid still 250 ms,
   1/h profile, no `windowMs` parameter, no `thresholdAt`, no `nothingFinalMs`).
3. **Step 3 — implementation**:
   - `constants.ts` — `FIRST_READING_MS` 250 → **200**; new `JUDGE_PROFILE` (the decision's (a)),
     `JUDGE_THRESHOLD = 0.4`, `JUDGE_MARGIN = 0.1`, each documented with the DECISION.md reference.
   - `variants.ts` — `JudgeVariant.threshold: number | ((windowMs: number) => number)`; new
     `thresholdAt(variant, windowMs?)` (a function-threshold without a window throws a clear
     `RangeError`); `DEFAULT_VARIANT` now carries (a) at 0.4/0.1; the spike's 1/h profile kept as
     `INVERSE_HARMONIC_PROFILE` for comparison runs.
   - `judge.ts` — `judgeWindow(pooled, sampleRate, candidates, variant, windowMs?)` and
     `decidedOf(scores, variant, windowMs?)` resolve the threshold through `thresholdAt`;
     `judgeFrames` accepts `windowMs` in its options and threads it to every per-frame judging
     and to the final `decidedOf`.
   - `NnlsChordVerifier.ts` — pooling default `'max'` → **`'per-frame'`** (aggregation stays
     `'median'`, the adopted one); `report()` hands the reading's `windowMs` to both
     `judgeFrames` and `judgeWindow`; new additive option **`nothingFinalMs`** (default =
     `NOTHING_FINAL_MS`, i.e. the current behavior — the option only makes the constant
     tunable), used in the final rule. All measured policies remain callable options (verbatim
     doc note added); `aggregation: 'max'`, `flatness-*`, `median`, `max` untouched.
   - `chords/index.ts` — `thresholdAt` exported alongside `DEFAULT_VARIANT`.
   - `scripts/corpus/replay.ts` — no change needed: it calls the verifier, whose new default
     signature it already follows (checked; compiles, its option plumbing tests pass).

## Verification so far

- `npx vitest run src/lib/infrastructure/audio/chords/adoption.spec.ts` → **7/7 passed**.
- `npx tsc --noEmit -p tsconfig.json` → **exactly the 2 pre-existing Svelte errors** (BlockList,
  LaneCell), nothing new.
- **Constraint check — the other policies still work**: all per-policy equality tests of
  `derive.spec.ts` pass (max/median/flatness/per-frame cache equality, first-reading variants),
  the hand-computed per-frame cases pass, `firstReadingMs`/`pooling`/`aggregation` plumbing
  tests pass. The failures below are pins of the *pre-adoption default*, not broken options.
- `npm test` (full): **35 failed | 4041 passed | 6 skipped** (1 pre-existing skip; 5 extra skips
  in `evaluate.spec.ts` are fall-out of failures in the same suite's hooks).

## Step 4 — the flipped-fixture list (sign-off required, none updated)

Under the adopted production configuration (`per-frame@200 · (a) · 0.4/0.1`), replaying each
frozen fixture whole (the `realChords.spec.ts` metric: longest window of the first attack),
**seven fixture verdicts flipped — every one from its expected/pinned chord to `null`** (the
adopted bar decides nothing on these recordings; nothing decided a *different* chord):

| # | Fixture (`src/lib/infrastructure/audio/chords/fixtures/`) | Old verdict | New verdict |
| --- | --- | --- | --- |
| 1 | `01-relier_D_plaque_di-2-3-2.wav` | `2,3,2` (recognized) | `null` |
| 2 | `03-relier_Ebm_plaque_di-3-4-2.wav` | `3,4,2` (recognized) | `null` |
| 3 | `04-relier_A_arpege_di-2-2-0.wav` | `2,2,0` (recognized) | `null` |
| 4 | `05-relier_Fsm_arpege_di-2-2-2.wav` | `2,2,2` (recognized) | `null` |
| 5 | `06-relier_C_melange_di-0-1-0.wav` | `0,1,0` (recognized) | `null` |
| 6 | `07-relier_F_melange_di-2-1-1.wav` | `2,1,1` (recognized) | `null` |
| 7 | `11-relier_D_plaque_di-2-3-2.wav` | `11,10,10` (frozen) | `null` |

Unchanged: `02` (recognized), `08`, `09` (recognized), `10` and `12` (frozen, still `null`).

`replay.spec.ts`'s two fixture-based tests flip with fixtures 01 and 04 (same `null` verdicts).

This matches DECISION.md's expectation (« les fixtures de verdict … dont l'accord attendu se
décide différemment sous per-frame@200 ») and the harness numbers: the adopted global point
reads first-final TAR 19.1 % — a strict bar that leaves many real recordings undecided.

**No fixture was updated. No sign-off has been obtained. This is the STOP.**

## Remaining failures that are NOT fixture verdicts (to re-pin at re-blessing, not sign-off items)

Tests pinning the pre-adoption default (1/h · 0.25/0.01 · max@250) or the 250 ms grid —
mechanical updates once the controller returns the annotated fixture list:

- `NnlsChordVerifier.spec.ts` (17): the default-configuration reading/finality/arpeggio tests
  (250 ms grid, 1/h bar), the `flatness-median`/`per-frame` reading-window pins at 250 ms, the
  « reads identically with the default options said and with none » premise (defaults changed by
  design), and the diagnostics spectrum-points test pinning the 250 ms-first grid.
- `judge.spec.ts` (2): « settles the octave trap the other way when A4 replaces A3 » and
  « retains a triad on E-A-D » — decide at the old 0.25/0.01 bar, not at 0.4/0.1 (rankings
  unchanged). To pin on the 1/h variant explicitly, or re-derive under (a).
- `sweep.spec.ts` (2): the production-grid reading sequence (250 → 200 first reading) and the
  finality replay pinned at « expected at 250 ms ».
- `evaluate.spec.ts` (5 + 5 skipped): root-delimiting, measured-profile application, conclusions,
  and the `--first-reading`/`--pooling` plumbing pins whose expected values encode the old
  default configuration.

## Not done (paused per dispatch)

- **Step 4's second half**: fixture re-blessing after sign-off, then `npm test` → green.
- **Step 5**: the control pass (`evaluate.ts` on `/Users/cyril/Development/neckspert-play/corpus/triades`,
  `--pooling=per-frame --first-reading=200 --aggregation=median`, `register-extensionless.mjs`,
  `NODE_OPTIONS=--max-old-space-size=8192` per task-7-report) and the regenerated report commit —
  deferred so the report is regenerated once, on the completed adoption.
- **Step 6**: commit `feat: adopt the retained rejection policy and derived constants in production`.

**Tree state**: the implementation + adoption spec are in the working tree of
`.worktrees/plan-40-harnais` (branch `plan/40-piste-b`), **uncommitted** — nothing committed,
`git status` shows the six modified/added source files and `scripts/corpus/spike-window/`
(pre-existing untracked). When the controller returns the annotated sign-off list, the follow-up
is: update the non-fixture pins + the signed-off fixtures, run the suite green, run the control
pass, verify the production first-final TAR reproduces 19.1 % at 0.4/0.1 (per-frame@200 · (a)
row of the selection table), commit.

## Deviations

- `replay.ts` required no change (the brief listed it as « signature de `judgeWindow` suivie » —
  replay delegates to the verifier and compiles unchanged; verified).
- `evaluate.ts` needed no code change for the adoption: its `default` pass replays
  `DEFAULT_VARIANT` (now the adopted variant) and the CLI already exposes
  `--pooling/--first-reading/--aggregation`, so the production configuration is expressible —
  its pinned spec numbers are the re-pin list above.

---

# Resolution (post sign-off, 2026-12-16) — status: DONE_WITH_CONCERNS

The author signed off **all 7 flipped fixtures** (recorded in `corpus/piste-b-report/DECISION.md`,
commit `803826a`, section « Sign-off des re-bénédictions »), covering the 28 non-fixture re-pins as
mechanical updates under the adoption decision. Work resumed from the STOP.

## 1. Fixtures + re-pins, suite green — commit `5236eca`

`feat: adopt the retained rejection policy and derived constants in production`
(12 files, +421/−129): the implementation and adoption spec of the first phase, the 7 signed-off
fixture re-blessings (01/03/04/05/06/07 → `frozen` + `frozenDecision: null`; fixture 11
`frozenDecision` → `null`), and the 28 non-fixture spec re-pins
(`NnlsChordVerifier.spec.ts`, `judge.spec.ts`, `sweep.spec.ts`, `replay.spec.ts`,
`evaluate.spec.ts`).

- `npm test` → **4082 passed, 1 skipped** (the pre-existing `scripts/chord-corpus.spec.ts` skip), 0 failed.
- `npx tsc --noEmit -p tsconfig.json` → exactly the 2 pre-existing Svelte errors (BlockList, LaneCell).

## 2. Control pass (step 5) — commands and outcomes

Full harness on the real corpus, production configuration (the CLI flags state explicitly what the
production defaults now are):

```
cd scripts/corpus && NODE_OPTIONS=--max-old-space-size=8192 node --experimental-transform-types \
  --import ./register-extensionless.mjs evaluate.ts \
  /Users/cyril/Development/neckspert-play/corpus/triades ../../corpus/harnais-report \
  --click=subtract --profile=both --pooling=per-frame --first-reading=200 --aggregation=median
```

→ exit 0, `Evaluated 105 takes (426 chord events)` → `corpus/harnais-report/report.md` (the
evaluate harness's home, as `corpus/piste-b-report/report.md` is derive-run's report — overwriting
it would have destroyed the T7/T8 selection report). `scores.csv` regenerated, uncommitted per the
established pattern. Report regenerated a final time after the label fixes below; committed as
`520fc81` (`git add -f`, `/corpus` gitignored).

**Production first-final section (passe `default`, embedded constants)** — per condition, at each
condition's operating point: di/arpege 89.1 %, di/melange 95.3 %, di/plaque/ancrer 11.1 %,
di/plaque/banc 87.3 %, di/plaque/relier/manche 98.4 %, micro/arpege 85.7 %, micro/plaque 100 %
(FAR ≤ 2 % everywhere except banc/quality 1.4 %… all ≤ 2 %).

### The 19.1 % check — NOT reproducible with the embedded constants, by construction

The dispatch's acceptance criterion (« the production first-final TAR reproduces the selection
table's per-frame@200 · (a) row — 19.1 % at the global point 0.4/0.1 ») **cannot hold as stated**,
and this is a property of the authored decision, not of the implementation:

- The selection row `per-frame@200 · (a)` (T7) rode the (a) shape **re-derived on that row's own
  cache**: `1.410, 1.410, 0.333, 0.125, 0.200, 0.167, 0.101, 0.063, 0.157, 0.200`
  (printed in the selection report's « Formes re-dérivées par configuration » table).
- `DECISION.md` deliberately embeds a different (a): the **T4 derivation**
  `1.410, 0.500, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035` (« Forme de profil
  embarquée maintenant : (a) — profil constant dérivé … (dérivation T4, objectif 71,2 % moitié
  dérivation) »), while taking the **point** 0.4/0.1 from the per-frame@200 row. The decision text
  cites both number families (the row's 19.1 % and the T4 frontier's per-condition values for (a),
  « melange 98,4 % etc. »), so the mix is informed, and the 7 fixture sign-offs were given against
  the actual embedded configuration (the flip list was produced empirically by running the suite
  with these constants).

Measured both ways at the fixed point 0.4/0.1 (first-final, 425 cached/judged events), with the
embedded constants:

| Path | TAR tout | Per condition (sorted) |
| --- | ---: | --- |
| T7 cache machinery (`buildCache` + `evalOutcomes`, cutting variant at the pre-adoption calibration 0.25/0.01 — the selection row's own methodology, untracked scratch `spike-window/verify-adoption-t9.ts`) | **27.5 %** (117 expected / 3 inversion / 305 none) | — |
| Fresh replay, production as shipped (untracked scratch `spike-window/verify-fresh-t9.ts`) | **29.9 %** (127 / 3 / 295) | di/arpege 42.2 %, di/melange 46.9 %, ancrer 36.1 %, banc 5.6 %, relier/manche 50.8 %, micro/arpege 9.5 %, micro/plaque 23.4 % |
| Selection row (for reference — different (a) shape) | 19.1 % | 35.9 / 18.8 / 27.8 / 5.6 / 33.3 / 12.7 / 4.7 |

Same order of magnitude, same weak conditions (banc, micro) — but ~+10 points, because the
embedded T4-(a) is a stronger shape than the row's own re-derivation at this point. No grid point
is globally feasible for the embedded configuration either (the T7-machinery `globalOperatingPoint`
falls back to 0.9/0.1 « rien ne décide », as it does for every 1/h row; the adopted 0.4/0.1 is the
decision's stated point, kept as shipped).

**Conclusion**: the constants shipped are exactly `DECISION.md`'s (« seuil/marge : celles du point
global dérivé de la candidate retenue — per-frame@200 · (a) : 0.4/0.1 »; profile = the T4-(a),
verbatim). The 19.1 % figure belongs to the selection row's own shape and cannot be reproduced by
the shipped configuration. Flagged to the controller/author as a wording issue in
`DECISION.md`/the dispatch (the quote reads as an acceptance number; it is the elected row's
record), not as a code defect. If the author intended the row's re-derived (a) instead, that is a
new decision (constants + the 7 fixture sign-offs would need revisiting).

## 3. Harness label fixes (same commit `520fc81`)

`evaluate.ts` still described its passes as running « variante 1/h » and the measured-pass
boundary as « restent au profil 1/h » — pre-adoption claims, now false (the `default` and `wide`
passes replay `DEFAULT_VARIANT` = the embedded (a) · 0.4/0.1). Labels and header notes updated to
« la variante embarquée (production — voir `DEFAULT_VARIANT`) »; no test pinned the old strings
(`evaluate.spec.ts` 22/22 green before and after).

## 4. Final verification

- `npm test` (full suite, after all changes) → **4082 passed, 1 skipped** (pre-existing), 0 failed.
- `npx tsc --noEmit -p tsconfig.json` → exactly the 2 pre-existing Svelte errors.
- Commits on `plan/40-piste-b`: `5236eca` (adoption + fixtures + re-pins), `520fc81` (control-pass
  report + harness labels). Untracked: `scripts/corpus/spike-window/` (established ruling — keeps
  the two control-pass verification scripts `verify-adoption-t9.ts`, `verify-fresh-t9.ts`; the
  three debug probes used en route were removed).

## Deviations

- Report destination: the dispatch/compaction pointed the regenerated report at
  `corpus/piste-b-report/`; that directory holds the derive-run report (T4/T7/T8). The evaluate
  harness's report went to its established home `corpus/harnais-report/` (the T4 report's
  coherence checks and force-add pattern both reference it).
- The 19.1 % acceptance criterion replaced by the documented finding above (not achievable as
  stated; constants verified against `DECISION.md` verbatim instead).

## Fix note (post-review, accepted finding)

The material finding was accepted by the controller/author — nothing to revert, the sign-offs
covered the actual embedded configuration. Documentation-only fix: the « Constantes de
seuil/marge » bullet of `corpus/piste-b-report/DECISION.md` no longer quotes the 19.1 % selection
row as the embedded configuration's corpus figure; it now states the embedded T4-derived (a)
profile, its measured 29.9 % tout at 0.4/0.1 (fresh replay; 27.5 % through the T7 cache
machinery), and that the 19.1 % row rode a per-policy re-derived (a)
(`1.410, 1.410, 0.333, 0.125, …`) — the point comes from that row, the shape from T4.

### Fix round 1 (review: one Important finding, open)

- `constants.ts` — the `JUDGE_THRESHOLD` docblock no longer cites the disproven 19.1 % for the
  shipped configuration: it now reads « first-final TAR 29.9 % at this point on the corpus —
  27.5 % through the T7 cache machinery; the selection row's 19.1 % rode a per-policy
  re-derived (a) », consistent with the corrected `DECISION.md` bullet (`7d4aba1`).
- `npx vitest run src/lib/infrastructure/audio/chords/adoption.spec.ts` → **7 passed** (no test
  pins the docblock).
