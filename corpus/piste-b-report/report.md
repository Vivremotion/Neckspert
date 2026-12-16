# Dérivation de la forme — frontière court/long (piste B)

- corpus : `/Users/cyril/Development/neckspert-play/corpus/triades` (105 prises, 426 accords jugés, 425 dans le cache)
- arguments : `--click=subtract` (le runner dérive ses propres candidates ; `--profile` n'intervient pas)
- moitié dérivation / moitié tenue à l'écart : tirage semé par prise (62 / 43 prises, FNV-1a + mulberry32, reproductible) ; l'objectif d'ascension ne voit que la moitié dérivation des conditions chevalet-DI.
- point de fonctionnement : TAR maximal avec FAR ≤ 2 % dans chaque relation (règle du spike) ; les événements hors du range du juge sont exclus de chaque dénominateur TAR et comptés à part.

## Horizon du cache (1000 ms)

Le probe du cache ne finalise que par la règle du « rien » à 1000 ms : une fenêtre encore ouverte à 1000 ms y est coupée, et une variante qui n’y aurait toujours pas décidé lit une séquence tronquée là où un replay frais continuerait (fenêtre finalisante et cause différentes — « dernière » à 1000 ms au lieu de « stable » ou de « dernière » à 2000 ms). Les fenêtres fermées par l’attaque suivante ou par la fin des échantillons ne sont pas concernées.

- 1359 fenêtres sur 425 événements jugés finissent à l'horizon (341 événements concernés) — le TAR première-finale de ces fenêtres peut lire une cause tronquée pour les variantes qui décident faux sans se stabiliser avant 1000 ms.

## Profils mesurés (matière première de (b) et (c))

- guitare `chevalet sec` — mesuré sur 37 notes seules (0,3 s), h1..h10 : `1.000, 0.835, 0.358, 0.314, 0.198, 0.116, 0.075, 0.032, 0.016, 0.017`

## Formes candidates

### 1/h — référence

Appliqué à : toutes les conditions.

`1.000, 0.500, 0.333, 0.250, 0.200, 0.167, 0.143, 0.125, 0.111, 0.100`

Première décision finale (la métrique de production) — point choisi sur l’ensemble des événements de la condition, TAR lu moitié par moitié :

| condition | point (seuil/marge) | TAR tout | TAR dérivation | TAR tenue à l’écart | accords dér./tenue | fausses stables dér./tenue |
| --- | --- | ---: | ---: | ---: | --- | --- |
| di/arpege/relier/manche | 0.25/0.02 | 96.9% | 95.6% | 100% | 45/19 | 0%/0% |
| di/melange/relier/chevalet sec | 0.2/0.02 | 89.1% | 90.5% | 86.4% | 42/22 | 2.4%/4.5% |
| di/plaque/ancrer/chevalet sec | 0.5/0.1 | 13.9% | 14.3% | 13.3% | 21/15 | 0%/0% |
| di/plaque/banc | 0.05/0.05 | 64.8% | 72.3% | 50% | 47/24 | 4.3%/0% |
| di/plaque/relier/manche | 0.15/0.02 | 96.8% | 100% | 94.7% | 25/38 | 0%/2.6% |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.25/0 | 87.3% | 100% | 75% | 31/32 | 0%/0% |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2/0.01 | 100% | 100% | 100% | 29/35 | 0%/0% |

Grille des fenêtres (balayage à fenêtre fixe, lecture à la lecture la plus proche ; points choisis sur l’ensemble des événements de la condition, TAR toutes moitiés confondues) :

| condition | 250 ms | 500 ms | 1000 ms | 2000 ms | finale (mémoire) |
| --- | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 20.3% @ 0.25/0.01 | 12.5% @ 0.3/0.02 | 45.3% @ 0.2/0.01 | 45.3% @ 0.2/0.01 | 85.9% @ 0.15/0 |
| di/melange/relier/chevalet sec | 28.1% @ 0.35/0 | 43.8% @ 0.15/0.05 | 18.8% @ 0.3/0.01 | 18.8% @ 0.3/0.01 | 71.9% @ 0.2/0.01 |
| di/plaque/ancrer/chevalet sec | 50% @ 0.1/0.1 | 33.3% @ 0.25/0.1 | 33.3% @ 0.25/0.1 | 33.3% @ 0.25/0.1 | 8.3% @ 0.5/0.1 |
| di/plaque/banc | 46.5% @ 0.15/0.05 | 50.7% @ 0.05/0.05 | 50.7% @ 0.05/0.05 | 47.9% @ 0.05/0.05 | 19.7% @ 0.1/0.1 |
| di/plaque/relier/manche | 96.8% @ 0.15/0 | 65.1% @ 0.05/0.05 | 65.1% @ 0.1/0.05 | 65.1% @ 0.1/0.05 | 61.9% @ 0.05/0.05 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 25.4% @ 0.3/0.01 | 25.4% @ 0.3/0.01 | 85.7% @ 0.2/0.02 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 98.4% @ 0.15/0 | 40.6% @ 0.2/0.02 | 50% @ 0.2/0.01 | 48.4% @ 0.2/0.01 | 31.3% @ 0.2/0.01 |

### (a) — profil constant dérivé

Appliqué à : toutes les conditions (profil constant, aucune entrée par instrument).

Graines : 1/h et uniforme ; gril `0.5, 0.71, 1, 1.41, 2` ; 4 passes. Profil dérivé (objectif 71.2 % sur la moitié dérivation) :

`1.410, 0.500, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035`

Première décision finale (la métrique de production) — point choisi sur l’ensemble des événements de la condition, TAR lu moitié par moitié :

| condition | point (seuil/marge) | TAR tout | TAR dérivation | TAR tenue à l’écart | accords dér./tenue | fausses stables dér./tenue |
| --- | --- | ---: | ---: | ---: | --- | --- |
| di/arpege/relier/manche | 0.2/0.01 | 96.9% | 95.6% | 100% | 45/19 | 2.2%/0% |
| di/melange/relier/chevalet sec | 0.2/0.1 | 98.4% | 100% | 95.5% | 42/22 | 0%/0% |
| di/plaque/ancrer/chevalet sec | 0.5/0.02 | 16.7% | 19% | 13.3% | 21/15 | 0%/0% |
| di/plaque/banc | 0.15/0.05 | 66.2% | 66% | 66.7% | 47/24 | 2.1%/4.2% |
| di/plaque/relier/manche | 0.15/0.01 | 98.4% | 100% | 97.4% | 25/38 | 0%/0% |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.25/0.01 | 92.1% | 100% | 84.4% | 31/32 | 0%/0% |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15/0.02 | 100% | 100% | 100% | 29/35 | 0%/0% |

Repère −5 pts vs 1/h (moitié tenue à l’écart, TAR première-finale, chacun à son point) : aucune condition au-delà du repère.

Grille des fenêtres (balayage à fenêtre fixe, lecture à la lecture la plus proche ; points choisis sur l’ensemble des événements de la condition, TAR toutes moitiés confondues) :

| condition | 250 ms | 500 ms | 1000 ms | 2000 ms | finale (mémoire) |
| --- | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 25% @ 0.25/0.02 | 26.6% @ 0.25/0.02 | 54.7% @ 0.2/0.02 | 54.7% @ 0.2/0.02 | 93.8% @ 0.1/0 |
| di/melange/relier/chevalet sec | 18.8% @ 0.4/0.02 | 40.6% @ 0.2/0.05 | 43.8% @ 0.2/0.05 | 43.8% @ 0.2/0.05 | 73.4% @ 0.25/0.01 |
| di/plaque/ancrer/chevalet sec | 13.9% @ 0.5/0.1 | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 11.1% @ 0.5/0.1 |
| di/plaque/banc | 59.2% @ 0.15/0.05 | 50.7% @ 0.15/0.05 | 50.7% @ 0.15/0.05 | 49.3% @ 0.15/0.05 | 46.5% @ 0.05/0.05 |
| di/plaque/relier/manche | 95.2% @ 0.15/0.01 | 74.6% @ 0.2/0.01 | 74.6% @ 0.2/0.01 | 74.6% @ 0.2/0.01 | 63.5% @ 0.2/0.01 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 58.7% @ 0.25/0 | 58.7% @ 0.25/0 | 93.7% @ 0.2/0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 95.3% @ 0.2/0.01 | 62.5% @ 0.2/0.01 | 48.4% @ 0.15/0.02 | 48.4% @ 0.15/0.02 | 35.9% @ 0.2/0 |

### (b) — transformée fixe × profil mesuré

Appliqué à : prises chevalet-DI des guitares mesurées (chevalet sec) ; toutes les autres restent à 1/h.

Transformée fixe commune, dérivée sur la guitare `chevalet sec` (graines : identité et `0.71, 1, 1, 0.71, 1, 1, 1, 1, 1, 1` ; gril `0.5, 0.71, 1, 1.41, 2` ; 4 passes) :

`1.000, 1.001, 0.500, 1.988, 1.000, 0.500, 1.000, 1.000, 1.000, 1.000`

- profil (b) de `chevalet sec` (mesuré × transformée) : `1.000, 0.836, 0.179, 0.624, 0.198, 0.058, 0.075, 0.032, 0.016, 0.017`

Première décision finale (la métrique de production) — point choisi sur l’ensemble des événements de la condition, TAR lu moitié par moitié :

| condition | point (seuil/marge) | TAR tout | TAR dérivation | TAR tenue à l’écart | accords dér./tenue | fausses stables dér./tenue |
| --- | --- | ---: | ---: | ---: | --- | --- |
| di/arpege/relier/manche | 0.25/0.02 | 96.9% | 95.6% | 100% | 45/19 | 0%/0% |
| di/melange/relier/chevalet sec | 0.35/0.1 | 100% | 100% | 100% | 42/22 | 0%/0% |
| di/plaque/ancrer/chevalet sec | 0.35/0.05 | 38.9% | 52.4% | 20% | 21/15 | 0%/0% |
| di/plaque/banc | 0.05/0.05 | 64.8% | 72.3% | 50% | 47/24 | 4.3%/0% |
| di/plaque/relier/manche | 0.15/0.02 | 96.8% | 100% | 94.7% | 25/38 | 0%/2.6% |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.25/0 | 87.3% | 100% | 75% | 31/32 | 0%/0% |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2/0.01 | 100% | 100% | 100% | 29/35 | 0%/0% |

Repère −5 pts vs 1/h (moitié tenue à l’écart, TAR première-finale, chacun à son point) : aucune condition au-delà du repère.

Grille des fenêtres (balayage à fenêtre fixe, lecture à la lecture la plus proche ; points choisis sur l’ensemble des événements de la condition, TAR toutes moitiés confondues) :

| condition | 250 ms | 500 ms | 1000 ms | 2000 ms | finale (mémoire) |
| --- | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 20.3% @ 0.25/0.01 | 12.5% @ 0.3/0.02 | 45.3% @ 0.2/0.01 | 45.3% @ 0.2/0.01 | 85.9% @ 0.15/0 |
| di/melange/relier/chevalet sec | 35.9% @ 0.25/0.1 | 23.4% @ 0.3/0.05 | 9.4% @ 0.5/0.1 | 9.4% @ 0.5/0.1 | 65.6% @ 0.15/0.1 |
| di/plaque/ancrer/chevalet sec | 55.6% @ 0.1/0.05 | 27.8% @ 0.4/0.02 | 33.3% @ 0.15/0.1 | 27.8% @ 0.4/0.02 | 38.9% @ 0.3/0.02 |
| di/plaque/banc | 46.5% @ 0.15/0.05 | 50.7% @ 0.05/0.05 | 50.7% @ 0.05/0.05 | 47.9% @ 0.05/0.05 | 19.7% @ 0.1/0.1 |
| di/plaque/relier/manche | 96.8% @ 0.15/0 | 65.1% @ 0.05/0.05 | 65.1% @ 0.1/0.05 | 65.1% @ 0.1/0.05 | 61.9% @ 0.05/0.05 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 25.4% @ 0.3/0.01 | 25.4% @ 0.3/0.01 | 85.7% @ 0.2/0.02 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 98.4% @ 0.15/0 | 40.6% @ 0.2/0.02 | 50% @ 0.2/0.01 | 48.4% @ 0.2/0.01 | 31.3% @ 0.2/0.01 |

### (c) — profil mesuré seul

Appliqué à : prises chevalet-DI des guitares mesurées (chevalet sec) ; toutes les autres restent à 1/h.

- profil (c) de `chevalet sec` : `1.000, 0.835, 0.358, 0.314, 0.198, 0.116, 0.075, 0.032, 0.016, 0.017`

Première décision finale (la métrique de production) — point choisi sur l’ensemble des événements de la condition, TAR lu moitié par moitié :

| condition | point (seuil/marge) | TAR tout | TAR dérivation | TAR tenue à l’écart | accords dér./tenue | fausses stables dér./tenue |
| --- | --- | ---: | ---: | ---: | --- | --- |
| di/arpege/relier/manche | 0.25/0.02 | 96.9% | 95.6% | 100% | 45/19 | 0%/0% |
| di/melange/relier/chevalet sec | 0.3/0.1 | 100% | 100% | 100% | 42/22 | 0%/0% |
| di/plaque/ancrer/chevalet sec | 0.6/0.1 | 11.1% | 19% | 0% | 21/15 | 0%/0% |
| di/plaque/banc | 0.05/0.05 | 64.8% | 72.3% | 50% | 47/24 | 4.3%/0% |
| di/plaque/relier/manche | 0.15/0.02 | 96.8% | 100% | 94.7% | 25/38 | 0%/2.6% |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.25/0 | 87.3% | 100% | 75% | 31/32 | 0%/0% |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2/0.01 | 100% | 100% | 100% | 29/35 | 0%/0% |

Repère −5 pts vs 1/h (moitié tenue à l’écart, TAR première-finale, chacun à son point) : **au-delà du repère** pour di/plaque/ancrer/chevalet sec.

Grille des fenêtres (balayage à fenêtre fixe, lecture à la lecture la plus proche ; points choisis sur l’ensemble des événements de la condition, TAR toutes moitiés confondues) :

| condition | 250 ms | 500 ms | 1000 ms | 2000 ms | finale (mémoire) |
| --- | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 20.3% @ 0.25/0.01 | 12.5% @ 0.3/0.02 | 45.3% @ 0.2/0.01 | 45.3% @ 0.2/0.01 | 85.9% @ 0.15/0 |
| di/melange/relier/chevalet sec | 46.9% @ 0.35/0.01 | 12.5% @ 0.5/0.02 | 7.8% @ 0.6/0.1 | 7.8% @ 0.6/0.1 | 89.1% @ 0.15/0.05 |
| di/plaque/ancrer/chevalet sec | 47.2% @ 0.2/0.1 | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 16.7% @ 0.5/0.1 |
| di/plaque/banc | 46.5% @ 0.15/0.05 | 50.7% @ 0.05/0.05 | 50.7% @ 0.05/0.05 | 47.9% @ 0.05/0.05 | 19.7% @ 0.1/0.1 |
| di/plaque/relier/manche | 96.8% @ 0.15/0 | 65.1% @ 0.05/0.05 | 65.1% @ 0.1/0.05 | 65.1% @ 0.1/0.05 | 61.9% @ 0.05/0.05 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0% @ 0.9/0.1 — **rien ne décide** | 0% @ 0.9/0.1 — **rien ne décide** | 25.4% @ 0.3/0.01 | 25.4% @ 0.3/0.01 | 85.7% @ 0.2/0.02 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 98.4% @ 0.15/0 | 40.6% @ 0.2/0.02 | 50% @ 0.2/0.01 | 48.4% @ 0.2/0.01 | 31.3% @ 0.2/0.01 |

## Deltas bootstrap — (a) vs (b) (moitié tenue à l’écart)

Point de chaque candidate choisi sur la moitié dérivation de la condition, TAR lus sur la moitié tenue à l’écart à ce point ; rééchantillonnage par prise avec remise (1000 tirages), IC aux percentiles 2,5/97,5 ; TAR = part attendue hors exclus.

| condition | point (a) | point (b) | TAR (a) tenue | TAR (b) tenue | delta (a−b) | IC 95 % |
| --- | --- | --- | ---: | ---: | ---: | --- |
| di/plaque/ancrer/chevalet sec | 0.5/0.02 | 0.35/0.05 | 13.3% | 20% | -6.7% | [-42.9%, 32.8%] |
| di/melange/relier/chevalet sec | 0.2/0.1 | 0.35/0.1 | 95.5% | 100% | -4.5% | [-11.5%, 0%] |

## Porte B2 — le profil re-mesuré comme l’app le mesurera

20 tirages de 4–8 segments parmi les 37 notes seules de `chevalet sec`, passés dans le même `measureProfile`, transformée (b) appliquée, évalués sur l’ensemble des événements chevalet-DI mesurés aux points de (b). TAR agrégé sur ces conditions (exclus hors dénominateur) ; min/médiane sur les tirages.

| métrique | min | médiane | (b) lui-même |
| --- | ---: | ---: | ---: |
| TAR première-finale | 37% | 71% | 86.1% |

La porte se lit sous le régime en app : si la médiane des tirages retombe nettement sous (b) lui-même — ou sous la référence 1/h — la calibration par instrument ne porte pas ce que le profil médian des notes seules laisse espérer.

## Comptage des exclus, des lectures absentes et des dénominateurs

- 426 accords jugés au total (événements `ok` de kind `chord`) ; 425 dans le cache, 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.
- dénominateurs : le TAR d’une table lit la part des décisions attendues parmi les outcomes jugés au point (les exclus — hors du range du juge — sortent du dénominateur TAR et sont comptés à part) ; la colonne « fausses stables » lit la part des causes `stable` sur **tous** les outcomes au point de la moitié (exclus compris dans ce dénominateur-là, chaque première-finale portant une cause).
