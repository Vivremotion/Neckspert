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

## Sélection du juge

Les politiques de rejet du bruit d’attaque du spec — max (la production actuelle, référence), médiane, poids par harmonicité (platitude), fit par trame — mesurées à première lecture 250 et 200 ms. **150 ms était le point de grille du plan ; il est inatteignable au taux du corpus — un spectre poolé ne peut exister avant l’attaque + ~171 ms à 48 kHz (constat du T5, physique reproduite) — et lui équivaut : la grille se lit {250, 200} ms.** Chaque configuration rejoue le corpus dans son propre cache — les spectres poolés (et, sous fit par trame, les trames jugées une à une) sont ceux de la politique —, y re-dérive ses formes ((a) graines 1/h et uniforme ; (b) transformée, gril du T4 `0.5, 0.71, 1, 1.41, 2`, 2 passes bornées) et se lit au **point de fonctionnement global** (T3) de chaque candidate : un point unique pour toutes les conditions, choisi sur ses propres résultats première-finale plafonnés à 2000 ms — chacune à son point, la comparaison bootstrap reste par prise.

- dénominateurs : le TAR lit la part des décisions attendues parmi les outcomes jugés au point (les exclus — hors du range du juge — sortent du dénominateur) ; chaque politique juge depuis son propre cache, ses événements sans lecture sortent de ses seuls dénominateurs.
- **point global dégénéré de la référence** : le gril compte des points FAR-réalisables pour le profil 1/h (21/70 — la condition `ancrer`, 36 événements, rend une seule erreur rédhibitoire) et l’un d’eux décide (0.5/0.1, TAR poolé 9.2 %), mais aucun n’a un TAR de pire condition positif — dès que le seuil tient `ancrer`, les micro conditions sortent du range et lisent 0 % — : la règle de `globalOperatingPoint` (maximiser le TAR de la pire condition, égalités au point le plus strict) retombe donc sur le point qui ne décide rien (0.9/0.1, réalisable par le silence, marqué « rien ne décide » dans la table). Les TAR de la référence s’y lisent 0 %, les deltas vs max mesurent la sortie du silence — le plancher honnête du Δ de (b) est ~44 % (mesuré contre le meilleur point réalisable qui décide, 0.5/0.1, TAR poolé 9.2 %) — ; la lecture des politiques se fait entre les lignes de même forme, et les TAR de la référence à ses points **par condition** restent dans les tables de la frontière (ci-dessus).
- exposition d’horizon (fenêtres encore ouvertes à 1000 ms, coupées par le cache — voir la section Horizon ci-dessus) par configuration :
  - `max@250 (référence)` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `max@200` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `median@250` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `median@200` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `flatness@250` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `flatness@200` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `per-frame@250` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.
  - `per-frame@200` : 1359 fenêtres à l'horizon, 341 événements concernés, 425 événements dans le cache.

### Formes re-dérivées par configuration

| politique | 1re lecture | (a) profil constant dérivé | (b) transformée dérivée |
| --- | --- | --- | --- |
| max | 250 ms | `1.410, 0.500, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035` | `1.000, 1.001, 0.500, 1.988, 1.000, 0.500, 1.000, 1.000, 1.000, 1.000` |
| max | 200 ms | `1.410, 0.500, 0.333, 0.500, 0.200, 0.118, 0.143, 0.125, 0.111, 0.100` | `1.000, 1.410, 0.710, 2.000, 2.000, 0.500, 0.500, 1.000, 1.000, 1.000` |
| median | 250 ms | `1.000, 0.994, 0.168, 0.177, 0.200, 0.167, 0.143, 0.125, 0.079, 0.100` | `1.000, 1.410, 0.500, 2.000, 1.410, 1.410, 1.000, 1.000, 1.000, 1.000` |
| median | 200 ms | `1.410, 1.000, 0.333, 0.250, 0.400, 0.235, 0.143, 0.125, 0.111, 0.200` | `1.000, 2.000, 1.410, 2.000, 0.710, 1.000, 1.000, 1.000, 2.000, 1.000` |
| flatness | 250 ms | `1.410, 0.500, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035` | `1.000, 1.001, 0.500, 1.988, 1.000, 0.500, 1.000, 1.000, 1.000, 1.000` |
| flatness | 200 ms | `1.410, 0.500, 0.333, 0.500, 0.200, 0.118, 0.143, 0.125, 0.111, 0.100` | `1.000, 1.410, 0.710, 2.000, 2.000, 0.500, 0.500, 1.000, 1.000, 1.000` |
| per-frame | 250 ms | `1.410, 1.000, 0.333, 0.250, 0.200, 0.059, 0.071, 0.125, 0.222, 0.141` | `0.711, 1.001, 1.000, 1.420, 0.500, 0.500, 0.250, 2.000, 1.000, 0.500` |
| per-frame | 200 ms | `1.410, 1.410, 0.333, 0.125, 0.200, 0.167, 0.101, 0.063, 0.157, 0.200` | `1.000, 0.705, 0.710, 2.000, 2.000, 0.500, 0.500, 1.000, 1.000, 1.000` |

### TAR première-finale par condition au point global

| politique | 1re lecture | forme | point | tout | di/arpege/relier/manche | di/melange/relier/chevalet sec | di/plaque/ancrer/chevalet sec | di/plaque/banc | di/plaque/relier/manche | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| max | 250 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| max | 250 ms | a | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| max | 250 ms | b | 0.35/0.1 | 53.2% | 84.4% | 100% | 33.3% | 8.5% | 69.8% | 44.4% | 28.1% |
| max | 200 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| max | 200 ms | a | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| max | 200 ms | b | 0.35/0.1 | 53.4% | 85.9% | 100% | 33.3% | 8.5% | 69.8% | 46% | 26.6% |
| median | 250 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| median | 250 ms | a | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| median | 250 ms | b | 0.35/0.1 | 42.8% | 68.8% | 89.1% | 36.1% | 4.2% | 58.7% | 17.5% | 26.6% |
| median | 200 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| median | 200 ms | a | 0.4/0.1 | 21.6% | 48.4% | 28.1% | 22.2% | 1.4% | 42.9% | 6.3% | 4.7% |
| median | 200 ms | b | 0.4/0.1 | 31.5% | 42.2% | 90.6% | 27.8% | 2.8% | 46% | 9.5% | 3.1% |
| flatness | 250 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| flatness | 250 ms | a | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| flatness | 250 ms | b | 0.35/0.1 | 53.4% | 84.4% | 100% | 33.3% | 8.5% | 69.8% | 44.4% | 29.7% |
| flatness | 200 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| flatness | 200 ms | a | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| flatness | 200 ms | b | 0.35/0.1 | 53.9% | 85.9% | 100% | 33.3% | 8.5% | 71.4% | 46% | 28.1% |
| per-frame | 250 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| per-frame | 250 ms | a | 0.4/0.1 | 16.7% | 32.8% | 17.2% | 25% | 2.8% | 34.9% | 6.3% | 3.1% |
| per-frame | 250 ms | b | 0.35/0.1 | 38.8% | 50% | 85.9% | 36.1% | 4.2% | 60.3% | 12.7% | 25% |
| per-frame | 200 ms | 1/h | 0.9/0.1 — **rien ne décide** | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| per-frame | 200 ms | a | 0.4/0.1 | 19.1% | 35.9% | 18.8% | 27.8% | 5.6% | 33.3% | 12.7% | 4.7% |
| per-frame | 200 ms | b | 0.25/0.1 | 58.6% | 73.4% | 96.9% | 36.1% | 21.1% | 84.1% | 42.9% | 50% |

### Deltas vs max (bootstrap par prise, chacun à son point global)

Δ = TAR (candidate au point global) − TAR (référence `max@250 · 1/h` au sien) ; rééchantillonnage par prise avec remise (1000 tirages), IC aux percentiles 2,5/97,5 ; « tout » agrège les conditions, les colonnes par condition lisent où l'avantage se tient.

| politique | 1re lecture | forme | Δ tout | IC 95 % | di/arpege/relier/manche Δ (IC) | di/melange/relier/chevalet sec Δ (IC) | di/plaque/ancrer/chevalet sec Δ (IC) | di/plaque/banc Δ (IC) | di/plaque/relier/manche Δ (IC) | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant Δ (IC) | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant Δ (IC) |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| max | 250 ms | 1/h | — (référence) | — | — | — | — | — | — | — | — |
| max | 250 ms | a | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| max | 250 ms | b | 53.2% | [44.9%, 60.4%] | 84.4% [68.7%, 94.8%] | 100% [100%, 100%] | 33.3% [11.8%, 57.1%] | 8.5% [2.7%, 15.5%] | 69.8% [60.9%, 77.4%] | 44.4% [32.8%, 55%] | 28.1% [16.7%, 39.4%] |
| max | 200 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| max | 200 ms | a | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| max | 200 ms | b | 53.4% | [45.6%, 61.1%] | 85.9% [69.7%, 96.9%] | 100% [100%, 100%] | 33.3% [9.7%, 59%] | 8.5% [2.8%, 15.3%] | 69.8% [65.2%, 74.6%] | 46% [37.1%, 55.4%] | 26.6% [16.2%, 36.7%] |
| median | 250 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| median | 250 ms | a | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| median | 250 ms | b | 42.8% | [34.9%, 50.8%] | 68.8% [48.4%, 83.8%] | 89.1% [84.8%, 93.8%] | 36.1% [13.9%, 61.1%] | 4.2% [0%, 9.3%] | 58.7% [48.4%, 68.3%] | 17.5% [8.9%, 25.8%] | 26.6% [15.2%, 36.8%] |
| median | 200 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| median | 200 ms | a | 21.6% | [15.7%, 28%] | 48.4% [30.3%, 65.6%] | 28.1% [17.7%, 37.9%] | 22.2% [8.8%, 37.8%] | 1.4% [0%, 4.6%] | 42.9% [28.3%, 59.7%] | 6.3% [0%, 12.9%] | 4.7% [0%, 9.7%] |
| median | 200 ms | b | 31.5% | [23.8%, 39.4%] | 42.2% [25%, 57.6%] | 90.6% [85.9%, 95.5%] | 27.8% [0%, 55.6%] | 2.8% [0%, 7.1%] | 46% [35.9%, 56.3%] | 9.5% [4.7%, 14.5%] | 3.1% [0%, 7.4%] |
| flatness | 250 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| flatness | 250 ms | a | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| flatness | 250 ms | b | 53.4% | [45.3%, 60.7%] | 84.4% [68.8%, 95.3%] | 100% [100%, 100%] | 33.3% [13.5%, 53.9%] | 8.5% [2.7%, 15.7%] | 69.8% [61.3%, 77.4%] | 44.4% [32.2%, 56.7%] | 29.7% [17.7%, 42.2%] |
| flatness | 200 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| flatness | 200 ms | a | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| flatness | 200 ms | b | 53.9% | [46%, 61.6%] | 85.9% [70%, 97%] | 100% [100%, 100%] | 33.3% [8.6%, 60.6%] | 8.5% [2.8%, 15.9%] | 71.4% [65.6%, 77.3%] | 46% [35%, 56.7%] | 28.1% [17.2%, 38.2%] |
| per-frame | 250 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| per-frame | 250 ms | a | 16.7% | [11.7%, 21.8%] | 32.8% [16.7%, 50%] | 17.2% [11.3%, 22.7%] | 25% [8.1%, 42.9%] | 2.8% [0%, 7.4%] | 34.9% [20.3%, 50.8%] | 6.3% [1.6%, 11.3%] | 3.1% [0%, 7.8%] |
| per-frame | 250 ms | b | 38.8% | [31.7%, 45.9%] | 50% [33.3%, 65.2%] | 85.9% [81%, 90.9%] | 36.1% [11.1%, 63.9%] | 4.2% [0%, 9.2%] | 60.3% [50.8%, 69%] | 12.7% [6.5%, 18.3%] | 25% [13.6%, 35.5%] |
| per-frame | 200 ms | 1/h | 0% | [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] | 0% [0%, 0%] |
| per-frame | 200 ms | a | 19.1% | [14.4%, 23.4%] | 35.9% [22.1%, 51.6%] | 18.8% [8.9%, 28.3%] | 27.8% [10.5%, 50%] | 5.6% [1.3%, 11.4%] | 33.3% [16.9%, 49.3%] | 12.7% [6.6%, 18.8%] | 4.7% [1.4%, 9.4%] |
| per-frame | 200 ms | b | 58.6% | [51.5%, 65.5%] | 73.4% [52.9%, 89.1%] | 96.9% [92.4%, 100%] | 36.1% [16.7%, 61.1%] | 21.1% [12.7%, 30.4%] | 84.1% [79.7%, 88.6%] | 42.9% [28.6%, 56.7%] | 50% [41.1%, 58.8%] |

### Recommandation (règle du spec : marge prouvée, puis parcimonie)

- Référence : max@250 · 1/h — la production actuelle (pool max, première lecture 250 ms, profil 1/h).
- — max@250 · (a) : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — max@250 · (b) : Δ tout 53.2% (IC 95 % [44.9%, 60.4%]) — marge prouvée (IC au-dessus de 0).
- — max@200 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — max@200 · (a) : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — max@200 · (b) : Δ tout 53.4% (IC 95 % [45.6%, 61.1%]) — marge prouvée (IC au-dessus de 0).
- — median@250 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — median@250 · (a) : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — median@250 · (b) : Δ tout 42.8% (IC 95 % [34.9%, 50.8%]) — marge prouvée (IC au-dessus de 0).
- — median@200 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — median@200 · (a) : Δ tout 21.6% (IC 95 % [15.7%, 28%]) — marge prouvée (IC au-dessus de 0).
- — median@200 · (b) : Δ tout 31.5% (IC 95 % [23.8%, 39.4%]) — marge prouvée (IC au-dessus de 0).
- — flatness@250 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — flatness@250 · (a) : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — flatness@250 · (b) : Δ tout 53.4% (IC 95 % [45.3%, 60.7%]) — marge prouvée (IC au-dessus de 0).
- — flatness@200 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — flatness@200 · (a) : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — flatness@200 · (b) : Δ tout 53.9% (IC 95 % [46%, 61.6%]) — marge prouvée (IC au-dessus de 0).
- — per-frame@250 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — per-frame@250 · (a) : Δ tout 16.7% (IC 95 % [11.7%, 21.8%]) — marge prouvée (IC au-dessus de 0).
- — per-frame@250 · (b) : Δ tout 38.8% (IC 95 % [31.7%, 45.9%]) — marge prouvée (IC au-dessus de 0).
- — per-frame@200 · 1/h : Δ tout 0% (IC 95 % [0%, 0%]) — marge non prouvée (IC traversant 0).
- — per-frame@200 · (a) : Δ tout 19.1% (IC 95 % [14.4%, 23.4%]) — marge prouvée (IC au-dessus de 0).
- — per-frame@200 · (b) : Δ tout 58.6% (IC 95 % [51.5%, 65.5%]) — marge prouvée (IC au-dessus de 0).
- Candidats qualifiés : max@250 · (b), max@200 · (b), median@250 · (b), median@200 · (a), median@200 · (b), flatness@250 · (b), flatness@200 · (b), per-frame@250 · (a), per-frame@250 · (b), per-frame@200 · (a), per-frame@200 · (b) — la parcimonie retient **max@250 · (b)**, le plus simple des qualifiés (politique d'abord — le fit par trame doit prouver qu'il vaut sa profondeur de changement —, puis première lecture 250 avant 200, puis forme 1/h avant (a) avant (b)).
- Les deux singletons — médiane et poids par harmonicité — portent chacun une marge prouvée : la combinaison (médiane × poids) devient mesurable, au point de décision de l’auteur ; elle n’est pas mesurée ici.

## Comptage des exclus, des lectures absentes et des dénominateurs

- 426 accords jugés au total (événements `ok` de kind `chord`) ; 425 dans le cache, 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.
- dénominateurs : le TAR d’une table lit la part des décisions attendues parmi les outcomes jugés au point (les exclus — hors du range du juge — sortent du dénominateur TAR et sont comptés à part) ; la colonne « fausses stables » lit la part des causes `stable` sur **tous** les outcomes au point de la moitié (exclus compris dans ce dénominateur-là, chaque première-finale portant une cause).

<!-- T8:run-complementaire:start -->
## Run complémentaire de la porte T8

Les configurations que l’auteur a ordonnées à la porte T8 : les deux combinaisons du gate d’harmonicité — **flatness × median** (le gate écarte d’abord les trames bruitées, puis médiane par bin des survivantes) et **flatness × per-frame** (le gate, puis le jugement trame à trame du T6) —, l’**agrégation par max** du per-frame (la proposition de l’auteur : accepter si une seule trame passe la barre) et la même agrégation partagée par flatness-per-frame (le gate siège avant le jugement par trame, l’agrégation après, comme pour le per-frame simple). Huit configurations : ces quatre politiques × première lecture {250, 200} ms. Chacune rejoue le corpus dans **son propre cache**, y re-dérive **la seule forme (b)** (graines identité et `[0.71, 1, 1, 0.71, 1, …]`, gril borné du T4 `0.5, 0.71, 1, 1.41, 2`, 2 passes) et se lit à **son propre point de fonctionnement global** (T3).

- dénominateurs : le TAR lit la part des décisions attendues parmi les outcomes jugés au point (les exclus — hors du range du juge — sortent de chaque dénominateur) ; chaque configuration juge depuis son propre cache, ses événements sans lecture sortent de ses seuls dénominateurs.
- **référence réutilisée, non re-mesurée** : la référence `max@250 · 1/h` et ses lignes du T7 (dont `max@250 · (b)`, Δ 53,2 % [44,9 ; 60,4], et `per-frame@200 · (b)`, Δ 58,6 % [51,5 ; 65,5]) sont celles du T7 ; le cache max@250 est reconstruit une fois pour le bootstrap par prise des deltas et pour le contrôle de cohérence ci-dessous. Le caveat du point global dégénéré de la référence (T7) s’applique tel quel : le plancher honnête d’un Δ de (b) est ~44 %, pas ~53 % — les deltas vs max mesurent la sortie du silence.
- contrôle de cohérence cache/régénération : la transformée (b) de la référence re-dérivée sur ce cache lit `1.000, 1.001, 0.500, 1.988, 1.000, 0.500, 1.000, 1.000, 1.000, 1.000` — **identique** à la transformée commise du T7 —, et son delta relit 53.2% [44.9%, 60.4%] contre 53,2 % [44,9 ; 60,4] commis : cohérent.

### Formes re-dérivées (b) et exposition d’horizon, par configuration

| configuration | (b) transformée dérivée | fenêtres à l’horizon | événements concernés | événements dans le cache |
| --- | --- | ---: | ---: | ---: |
| `flatness-median@250 · (b)` | `1.000, 1.410, 0.500, 2.000, 1.410, 1.410, 1.000, 1.000, 1.000, 1.000` | 1359 | 341 | 425 |
| `flatness-median@200 · (b)` | `1.000, 2.000, 1.410, 2.000, 0.710, 1.000, 1.000, 1.000, 2.000, 1.000` | 1359 | 341 | 425 |
| `flatness-per-frame@250 · (b)` | `0.711, 1.001, 1.000, 1.420, 0.500, 0.500, 0.250, 2.000, 1.000, 0.500` | 1359 | 341 | 425 |
| `flatness-per-frame@200 · (b)` | `1.000, 0.705, 0.710, 2.000, 2.000, 0.500, 0.500, 1.000, 1.000, 1.000` | 1359 | 341 | 425 |
| `flatness-per-frame(max)@250 · (b)` | `0.711, 1.001, 1.000, 1.420, 0.500, 0.500, 0.250, 2.000, 1.000, 0.500` | 1359 | 341 | 425 |
| `flatness-per-frame(max)@200 · (b)` | `1.000, 0.705, 0.710, 2.000, 2.000, 0.500, 0.500, 1.000, 1.000, 1.000` | 1359 | 341 | 425 |
| `per-frame(max)@250 · (b)` | `0.711, 1.001, 1.000, 1.420, 0.500, 0.500, 0.250, 2.000, 1.000, 0.500` | 1359 | 341 | 425 |
| `per-frame(max)@200 · (b)` | `1.000, 0.705, 0.710, 2.000, 2.000, 0.500, 0.500, 1.000, 1.000, 1.000` | 1359 | 341 | 425 |

### TAR première-finale par condition au point global

| configuration | point | tout | di/arpege/relier/manche | di/melange/relier/chevalet sec | di/plaque/ancrer/chevalet sec | di/plaque/banc | di/plaque/relier/manche | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `max@250 · 1/h` (référence T7) | 0.9/0.1 | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| `flatness-median@250 · (b)` | 0.35/0.1 | 42.8% | 70.3% | 89.1% | 36.1% | 4.2% | 60.3% | 15.9% | 25% |
| `flatness-median@200 · (b)` | 0.4/0.1 | 31.5% | 42.2% | 90.6% | 27.8% | 2.8% | 47.6% | 7.9% | 3.1% |
| `flatness-per-frame@250 · (b)` | 0.35/0.1 | 39.3% | 51.6% | 85.9% | 36.1% | 4.2% | 61.9% | 12.7% | 25% |
| `flatness-per-frame@200 · (b)` | 0.25/0.1 | 58.8% | 73.4% | 96.9% | 36.1% | 21.1% | 84.1% | 42.9% | 51.6% |
| `flatness-per-frame(max)@250 · (b)` | 0.4/0.1 | 35.5% | 62.5% | 87.5% | 30.6% | 1.4% | 50.8% | 12.7% | 4.7% |
| `flatness-per-frame(max)@200 · (b)` | 0.3/0.1 | 57.6% | 82.8% | 96.9% | 33.3% | 8.5% | 76.2% | 57.1% | 43.8% |
| `per-frame(max)@250 · (b)` | 0.4/0.1 | 35.1% | 62.5% | 87.5% | 30.6% | 1.4% | 47.6% | 12.7% | 4.7% |
| `per-frame(max)@200 · (b)` | 0.3/0.1 | 57.4% | 82.8% | 96.9% | 33.3% | 8.5% | 74.6% | 57.1% | 43.8% |

### Deltas vs max (bootstrap par prise, chacun à son point global)

Δ = TAR (configuration à son point global) − TAR (référence `max@250 · 1/h` au sien) ; rééchantillonnage par prise avec remise (1000 tirages), IC aux percentiles 2,5/97,5.

| configuration | Δ tout | IC 95 % | di/arpege/relier/manche Δ (IC) | di/melange/relier/chevalet sec Δ (IC) | di/plaque/ancrer/chevalet sec Δ (IC) | di/plaque/banc Δ (IC) | di/plaque/relier/manche Δ (IC) | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant Δ (IC) | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant Δ (IC) |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| `flatness-median@250 · (b)` | 42.8% | [34.7%, 50.5%] | 70.3% [50%, 86.7%] | 89.1% [84.8%, 93.8%] | 36.1% [13.1%, 61.1%] | 4.2% [0%, 9.9%] | 60.3% [51.5%, 68.3%] | 15.9% [7.8%, 23.1%] | 25% [13.6%, 35%] |
| `flatness-median@200 · (b)` | 31.5% | [23.5%, 39.4%] | 42.2% [25%, 56.5%] | 90.6% [85.5%, 95.5%] | 27.8% [0%, 56.4%] | 2.8% [0%, 7.4%] | 47.6% [36.9%, 58.1%] | 7.9% [3.1%, 13.1%] | 3.1% [0%, 7.6%] |
| `flatness-per-frame@250 · (b)` | 39.3% | [31.5%, 46.6%] | 51.6% [34.8%, 70.3%] | 85.9% [81.2%, 90.9%] | 36.1% [11.1%, 64.9%] | 4.2% [0%, 9.4%] | 61.9% [54.5%, 70%] | 12.7% [7.3%, 18%] | 25% [13.2%, 34.4%] |
| `flatness-per-frame@200 · (b)` | 58.8% | [51.7%, 65.3%] | 73.4% [51.6%, 90.3%] | 96.9% [92.4%, 100%] | 36.1% [16.2%, 58.3%] | 21.1% [12.7%, 29.9%] | 84.1% [79.7%, 89.1%] | 42.9% [29.2%, 57.1%] | 51.6% [41.9%, 59.4%] |
| `flatness-per-frame(max)@250 · (b)` | 35.5% | [27%, 43.5%] | 62.5% [46.6%, 78.1%] | 87.5% [81.8%, 93.3%] | 30.6% [5.9%, 57.9%] | 1.4% [0%, 4.4%] | 50.8% [37.3%, 63.1%] | 12.7% [4.5%, 21.5%] | 4.7% [0%, 9.1%] |
| `flatness-per-frame(max)@200 · (b)` | 57.6% | [50.9%, 63.9%] | 82.8% [68.8%, 92.6%] | 96.9% [92.6%, 100%] | 33.3% [11.8%, 57.6%] | 8.5% [2.7%, 15.5%] | 76.2% [70%, 81.8%] | 57.1% [48.4%, 66.1%] | 43.8% [35%, 51.5%] |
| `per-frame(max)@250 · (b)` | 35.1% | [26.9%, 42.4%] | 62.5% [45.7%, 78.8%] | 87.5% [81.8%, 93.6%] | 30.6% [7.9%, 56.8%] | 1.4% [0%, 4.5%] | 47.6% [36.7%, 57.6%] | 12.7% [4.5%, 21.5%] | 4.7% [0%, 9.1%] |
| `per-frame(max)@200 · (b)` | 57.4% | [50.1%, 64%] | 82.8% [67.7%, 92.9%] | 96.9% [92.2%, 100%] | 33.3% [12.5%, 59%] | 8.5% [2.7%, 14.7%] | 74.6% [68.7%, 80%] | 57.1% [47.7%, 67.2%] | 43.8% [35.5%, 52.9%] |

### Analyse de confiance — les marges des décisions absentes ou fausses

Pour chaque configuration (et pour la référence), chaque événement dont la décision première-finale au point global est **absente** (rien de décidé) ou **fausse** (un autre candidat) porte sa **marge** : score du gagnant de la lecture finalisante moins score de l’accord attendu (et gagnant − second). Une marge proche de 0 est une erreur près de la barre ; une marge élevée et constante est un accord structurellement hors de portée du profil — l’attendu perd toujours contre le gagnant d’autant. Les exclus (hors du range du juge) sortent de tous les dénominateurs ; les événements sans lecture (aucune attaque détectée) ne sont pas dans le cache ; les événements des caches qui diffèrent d’un côté à l’autre ne comptent que dans les tables de leur propre côté.

#### Marges par accord (min / médiane / p90 des décisions absentes ou fausses)

| configuration | accord | événements jugés | absentes/fausses | marge min | médiane | p90 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `max@250 · 1/h (référence)` | `0,0,0` | 11 | 11 | 0.000 | 0.000 | 0.009 |
| `max@250 · 1/h (référence)` | `0,1,0` | 12 | 12 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `10,10,10` | 12 | 12 | 0.000 | 0.010 | 0.051 |
| `max@250 · 1/h (référence)` | `10,10,8` | 11 | 11 | 0.000 | 0.000 | 0.011 |
| `max@250 · 1/h (référence)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `10,9,8` | 1 | 1 | 0.022 | 0.022 | 0.022 |
| `max@250 · 1/h (référence)` | `11,10,10` | 11 | 11 | 0.000 | 0.000 | 0.007 |
| `max@250 · 1/h (référence)` | `11,10,8` | 6 | 6 | 0.000 | 0.000 | 0.064 |
| `max@250 · 1/h (référence)` | `11,10,9` | 11 | 11 | 0.000 | 0.000 | 0.021 |
| `max@250 · 1/h (référence)` | `11,11,11` | 6 | 6 | 0.000 | 0.000 | 0.023 |
| `max@250 · 1/h (référence)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `12,12,10` | 6 | 6 | 0.000 | 0.000 | 0.009 |
| `max@250 · 1/h (référence)` | `12,12,11` | 1 | 1 | 0.008 | 0.008 | 0.008 |
| `max@250 · 1/h (référence)` | `12,12,12` | 5 | 5 | 0.000 | 0.000 | 0.010 |
| `max@250 · 1/h (référence)` | `12,13,12` | 7 | 7 | 0.000 | 0.000 | 0.013 |
| `max@250 · 1/h (référence)` | `13,13,11` | 6 | 6 | 0.000 | 0.000 | 0.021 |
| `max@250 · 1/h (référence)` | `14,13,12` | 1 | 1 | 0.029 | 0.029 | 0.029 |
| `max@250 · 1/h (référence)` | `14,13,13` | 6 | 6 | 0.000 | 0.000 | 0.016 |
| `max@250 · 1/h (référence)` | `14,14,12` | 6 | 6 | 0.000 | 0.010 | 0.071 |
| `max@250 · 1/h (référence)` | `14,14,13` | 1 | 1 | 0.080 | 0.080 | 0.080 |
| `max@250 · 1/h (référence)` | `14,14,14` | 6 | 6 | 0.000 | 0.000 | 0.036 |
| `max@250 · 1/h (référence)` | `14,15,13` | 5 | 5 | 0.000 | 0.000 | 0.024 |
| `max@250 · 1/h (référence)` | `14,15,14` | 6 | 6 | 0.000 | 0.000 | 0.065 |
| `max@250 · 1/h (référence)` | `15,13,12` | 5 | 5 | 0.012 | 0.051 | 0.073 |
| `max@250 · 1/h (référence)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `15,15,15` | 1 | 1 | 0.024 | 0.024 | 0.024 |
| `max@250 · 1/h (référence)` | `16,15,13` | 3 | 3 | 0.000 | 0.061 | 0.091 |
| `max@250 · 1/h (référence)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `17,15,14` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `17,15,15` | 1 | 1 | 0.038 | 0.038 | 0.038 |
| `max@250 · 1/h (référence)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `17,17,16` | 3 | 3 | 0.028 | 0.083 | 0.091 |
| `max@250 · 1/h (référence)` | `2,1,0` | 1 | 1 | 0.015 | 0.015 | 0.015 |
| `max@250 · 1/h (référence)` | `2,1,1` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `2,2,0` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `2,2,2` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `2,3,1` | 10 | 10 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `2,3,2` | 11 | 11 | 0.000 | 0.000 | 0.004 |
| `max@250 · 1/h (référence)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `3,4,2` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `4,3,3` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `4,5,3` | 12 | 12 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `5,4,2` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `5,4,4` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `5,5,3` | 11 | 11 | 0.000 | 0.000 | 0.032 |
| `max@250 · 1/h (référence)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.038 |
| `max@250 · 1/h (référence)` | `5,6,5` | 11 | 11 | 0.000 | 0.000 | 0.002 |
| `max@250 · 1/h (référence)` | `6,5,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `6,5,5` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `6,7,5` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `7,6,5` | 11 | 11 | 0.000 | 0.000 | 0.062 |
| `max@250 · 1/h (référence)` | `7,7,5` | 11 | 11 | 0.000 | 0.000 | 0.051 |
| `max@250 · 1/h (référence)` | `7,7,6` | 2 | 2 | 0.000 | 0.003 | 0.005 |
| `max@250 · 1/h (référence)` | `7,8,7` | 11 | 11 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `8,6,5` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `max@250 · 1/h (référence)` | `8,7,6` | 11 | 11 | 0.000 | 0.000 | 0.006 |
| `max@250 · 1/h (référence)` | `8,9,8` | 11 | 11 | 0.000 | 0.000 | 0.062 |
| `max@250 · 1/h (référence)` | `9,10,9` | 11 | 11 | 0.000 | 0.000 | 0.034 |
| `max@250 · 1/h (référence)` | `9,8,7` | 11 | 11 | 0.000 | 0.000 | 0.002 |
| `max@250 · 1/h (référence)` | `9,8,8` | 11 | 11 | 0.000 | 0.000 | 0.002 |
| `max@250 · 1/h (référence)` | `9,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `0,0,0` | 11 | 2 | 0.000 | 0.210 | 0.378 |
| `flatness-median@250 · (b)` | `0,1,0` | 12 | 6 | 0.000 | 0.044 | 0.107 |
| `flatness-median@250 · (b)` | `10,10,10` | 12 | 8 | 0.000 | 0.013 | 0.059 |
| `flatness-median@250 · (b)` | `10,10,8` | 11 | 5 | 0.000 | 0.000 | 0.015 |
| `flatness-median@250 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `11,10,10` | 11 | 5 | 0.000 | 0.038 | 0.092 |
| `flatness-median@250 · (b)` | `11,10,8` | 6 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `11,10,9` | 11 | 6 | 0.000 | 0.000 | 0.018 |
| `flatness-median@250 · (b)` | `11,11,11` | 6 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `12,12,10` | 6 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `12,12,11` | 1 | 1 | 0.017 | 0.017 | 0.017 |
| `flatness-median@250 · (b)` | `12,12,12` | 5 | 5 | 0.000 | 0.042 | 0.050 |
| `flatness-median@250 · (b)` | `12,13,12` | 7 | 4 | 0.000 | 0.007 | 0.075 |
| `flatness-median@250 · (b)` | `13,13,11` | 6 | 4 | 0.000 | 0.002 | 0.019 |
| `flatness-median@250 · (b)` | `14,13,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `14,13,13` | 6 | 3 | 0.000 | 0.052 | 0.080 |
| `flatness-median@250 · (b)` | `14,14,12` | 6 | 5 | 0.000 | 0.000 | 0.058 |
| `flatness-median@250 · (b)` | `14,14,13` | 1 | 1 | 0.021 | 0.021 | 0.021 |
| `flatness-median@250 · (b)` | `14,14,14` | 6 | 4 | 0.000 | 0.061 | 0.075 |
| `flatness-median@250 · (b)` | `14,15,13` | 5 | 4 | 0.000 | 0.000 | 0.032 |
| `flatness-median@250 · (b)` | `14,15,14` | 6 | 4 | 0.000 | 0.000 | 0.011 |
| `flatness-median@250 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.000 | 0.022 |
| `flatness-median@250 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `15,15,15` | 1 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-median@250 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.024 | 0.024 |
| `flatness-median@250 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `17,15,14` | 1 | 1 | 0.012 | 0.012 | 0.012 |
| `flatness-median@250 · (b)` | `17,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.002 | 0.015 |
| `flatness-median@250 · (b)` | `2,1,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `2,1,1` | 11 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `2,2,0` | 11 | 6 | 0.000 | 0.048 | 0.130 |
| `flatness-median@250 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `2,2,2` | 11 | 2 | 0.000 | 0.046 | 0.084 |
| `flatness-median@250 · (b)` | `2,3,1` | 10 | 6 | 0.000 | 0.000 | 0.009 |
| `flatness-median@250 · (b)` | `2,3,2` | 11 | 7 | 0.000 | 0.090 | 0.137 |
| `flatness-median@250 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `3,4,2` | 11 | 5 | 0.000 | 0.000 | 0.084 |
| `flatness-median@250 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `4,3,3` | 11 | 3 | 0.000 | 0.000 | 0.017 |
| `flatness-median@250 · (b)` | `4,5,3` | 12 | 7 | 0.000 | 0.000 | 0.087 |
| `flatness-median@250 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `5,4,2` | 7 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `5,4,4` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.037 | 0.110 |
| `flatness-median@250 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.024 |
| `flatness-median@250 · (b)` | `5,6,5` | 11 | 5 | 0.000 | 0.000 | 0.021 |
| `flatness-median@250 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `6,5,5` | 11 | 5 | 0.000 | 0.000 | 0.029 |
| `flatness-median@250 · (b)` | `6,7,5` | 11 | 4 | 0.000 | 0.006 | 0.041 |
| `flatness-median@250 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `7,6,5` | 11 | 5 | 0.000 | 0.024 | 0.144 |
| `flatness-median@250 · (b)` | `7,7,5` | 11 | 5 | 0.000 | 0.005 | 0.070 |
| `flatness-median@250 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.002 | 0.004 |
| `flatness-median@250 · (b)` | `7,8,7` | 11 | 5 | 0.000 | 0.000 | 0.025 |
| `flatness-median@250 · (b)` | `8,6,5` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@250 · (b)` | `8,7,6` | 11 | 3 | 0.000 | 0.000 | 0.004 |
| `flatness-median@250 · (b)` | `8,9,8` | 11 | 8 | 0.000 | 0.001 | 0.034 |
| `flatness-median@250 · (b)` | `9,10,9` | 11 | 7 | 0.000 | 0.000 | 0.079 |
| `flatness-median@250 · (b)` | `9,8,7` | 11 | 6 | 0.000 | 0.005 | 0.083 |
| `flatness-median@250 · (b)` | `9,8,8` | 11 | 7 | 0.000 | 0.000 | 0.006 |
| `flatness-median@250 · (b)` | `9,9,8` | 1 | 1 | 0.007 | 0.007 | 0.007 |
| `flatness-median@200 · (b)` | `0,0,0` | 11 | 4 | 0.000 | 0.000 | 0.380 |
| `flatness-median@200 · (b)` | `0,1,0` | 12 | 6 | 0.000 | 0.000 | 0.091 |
| `flatness-median@200 · (b)` | `10,10,10` | 12 | 8 | 0.000 | 0.006 | 0.059 |
| `flatness-median@200 · (b)` | `10,10,8` | 11 | 6 | 0.000 | 0.000 | 0.014 |
| `flatness-median@200 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `11,10,10` | 11 | 6 | 0.000 | 0.019 | 0.088 |
| `flatness-median@200 · (b)` | `11,10,8` | 6 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `11,10,9` | 11 | 6 | 0.000 | 0.008 | 0.028 |
| `flatness-median@200 · (b)` | `11,11,11` | 6 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `12,12,10` | 6 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `12,12,11` | 1 | 1 | 0.017 | 0.017 | 0.017 |
| `flatness-median@200 · (b)` | `12,12,12` | 5 | 5 | 0.000 | 0.027 | 0.050 |
| `flatness-median@200 · (b)` | `12,13,12` | 7 | 5 | 0.000 | 0.000 | 0.066 |
| `flatness-median@200 · (b)` | `13,13,11` | 6 | 5 | 0.000 | 0.000 | 0.017 |
| `flatness-median@200 · (b)` | `14,13,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `14,13,13` | 6 | 3 | 0.021 | 0.052 | 0.080 |
| `flatness-median@200 · (b)` | `14,14,12` | 6 | 4 | 0.000 | 0.030 | 0.067 |
| `flatness-median@200 · (b)` | `14,14,13` | 1 | 1 | 0.021 | 0.021 | 0.021 |
| `flatness-median@200 · (b)` | `14,14,14` | 6 | 6 | 0.000 | 0.034 | 0.078 |
| `flatness-median@200 · (b)` | `14,15,13` | 5 | 5 | 0.000 | 0.000 | 0.035 |
| `flatness-median@200 · (b)` | `14,15,14` | 6 | 5 | 0.000 | 0.000 | 0.010 |
| `flatness-median@200 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.000 | 0.022 |
| `flatness-median@200 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `15,15,15` | 1 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-median@200 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.024 | 0.024 |
| `flatness-median@200 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `17,15,14` | 1 | 1 | 0.012 | 0.012 | 0.012 |
| `flatness-median@200 · (b)` | `17,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.002 | 0.015 |
| `flatness-median@200 · (b)` | `2,1,0` | 1 | 1 | 0.013 | 0.013 | 0.013 |
| `flatness-median@200 · (b)` | `2,1,1` | 11 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `2,2,0` | 11 | 8 | 0.000 | 0.000 | 0.126 |
| `flatness-median@200 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `2,2,2` | 11 | 5 | 0.000 | 0.000 | 0.056 |
| `flatness-median@200 · (b)` | `2,3,1` | 10 | 7 | 0.000 | 0.000 | 0.007 |
| `flatness-median@200 · (b)` | `2,3,2` | 11 | 7 | 0.000 | 0.090 | 0.137 |
| `flatness-median@200 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `3,4,2` | 11 | 7 | 0.000 | 0.000 | 0.083 |
| `flatness-median@200 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `4,3,3` | 11 | 4 | 0.000 | 0.000 | 0.015 |
| `flatness-median@200 · (b)` | `4,5,3` | 12 | 9 | 0.000 | 0.000 | 0.047 |
| `flatness-median@200 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `5,4,2` | 7 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `5,4,4` | 11 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `5,5,3` | 11 | 6 | 0.000 | 0.037 | 0.099 |
| `flatness-median@200 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.024 |
| `flatness-median@200 · (b)` | `5,6,5` | 11 | 6 | 0.000 | 0.015 | 0.093 |
| `flatness-median@200 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `6,5,5` | 11 | 6 | 0.000 | 0.000 | 0.029 |
| `flatness-median@200 · (b)` | `6,7,5` | 11 | 6 | 0.000 | 0.004 | 0.033 |
| `flatness-median@200 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `7,6,5` | 11 | 8 | 0.000 | 0.036 | 0.141 |
| `flatness-median@200 · (b)` | `7,7,5` | 11 | 8 | 0.000 | 0.010 | 0.074 |
| `flatness-median@200 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.002 | 0.004 |
| `flatness-median@200 · (b)` | `7,8,7` | 11 | 7 | 0.000 | 0.006 | 0.025 |
| `flatness-median@200 · (b)` | `8,6,5` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-median@200 · (b)` | `8,7,6` | 11 | 5 | 0.000 | 0.000 | 0.021 |
| `flatness-median@200 · (b)` | `8,9,8` | 11 | 9 | 0.000 | 0.000 | 0.032 |
| `flatness-median@200 · (b)` | `9,10,9` | 11 | 7 | 0.000 | 0.000 | 0.079 |
| `flatness-median@200 · (b)` | `9,8,7` | 11 | 8 | 0.000 | 0.000 | 0.150 |
| `flatness-median@200 · (b)` | `9,8,8` | 11 | 8 | 0.000 | 0.000 | 0.021 |
| `flatness-median@200 · (b)` | `9,9,8` | 1 | 1 | 0.007 | 0.007 | 0.007 |
| `flatness-per-frame@250 · (b)` | `0,0,0` | 11 | 3 | 0.000 | 0.000 | 0.383 |
| `flatness-per-frame@250 · (b)` | `0,1,0` | 12 | 6 | 0.000 | 0.035 | 0.101 |
| `flatness-per-frame@250 · (b)` | `10,10,10` | 12 | 8 | 0.000 | 0.009 | 0.100 |
| `flatness-per-frame@250 · (b)` | `10,10,8` | 11 | 5 | 0.000 | 0.000 | 0.016 |
| `flatness-per-frame@250 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `11,10,10` | 11 | 7 | 0.000 | 0.000 | 0.076 |
| `flatness-per-frame@250 · (b)` | `11,10,8` | 6 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `11,10,9` | 11 | 7 | 0.000 | 0.000 | 0.020 |
| `flatness-per-frame@250 · (b)` | `11,11,11` | 6 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `12,12,10` | 6 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `12,12,11` | 1 | 1 | 0.015 | 0.015 | 0.015 |
| `flatness-per-frame@250 · (b)` | `12,12,12` | 5 | 4 | 0.000 | 0.032 | 0.044 |
| `flatness-per-frame@250 · (b)` | `12,13,12` | 7 | 5 | 0.000 | 0.000 | 0.047 |
| `flatness-per-frame@250 · (b)` | `13,13,11` | 6 | 5 | 0.000 | 0.000 | 0.014 |
| `flatness-per-frame@250 · (b)` | `14,13,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `14,13,13` | 6 | 3 | 0.023 | 0.036 | 0.057 |
| `flatness-per-frame@250 · (b)` | `14,14,12` | 6 | 5 | 0.000 | 0.000 | 0.054 |
| `flatness-per-frame@250 · (b)` | `14,14,13` | 1 | 1 | 0.015 | 0.015 | 0.015 |
| `flatness-per-frame@250 · (b)` | `14,14,14` | 6 | 5 | 0.000 | 0.007 | 0.077 |
| `flatness-per-frame@250 · (b)` | `14,15,13` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `14,15,14` | 6 | 5 | 0.000 | 0.000 | 0.029 |
| `flatness-per-frame@250 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.000 | 0.010 |
| `flatness-per-frame@250 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `15,15,15` | 1 | 1 | 0.011 | 0.011 | 0.011 |
| `flatness-per-frame@250 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.007 | 0.046 |
| `flatness-per-frame@250 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `17,15,14` | 1 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-per-frame@250 · (b)` | `17,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.001 | 0.003 |
| `flatness-per-frame@250 · (b)` | `2,1,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `2,1,1` | 11 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `2,2,0` | 11 | 6 | 0.000 | 0.036 | 0.091 |
| `flatness-per-frame@250 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `2,2,2` | 11 | 2 | 0.000 | 0.004 | 0.008 |
| `flatness-per-frame@250 · (b)` | `2,3,1` | 10 | 6 | 0.000 | 0.001 | 0.015 |
| `flatness-per-frame@250 · (b)` | `2,3,2` | 11 | 7 | 0.000 | 0.051 | 0.115 |
| `flatness-per-frame@250 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `3,4,2` | 11 | 5 | 0.000 | 0.000 | 0.069 |
| `flatness-per-frame@250 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `4,3,3` | 11 | 3 | 0.000 | 0.000 | 0.003 |
| `flatness-per-frame@250 · (b)` | `4,5,3` | 12 | 7 | 0.000 | 0.000 | 0.033 |
| `flatness-per-frame@250 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `5,4,2` | 7 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `5,4,4` | 11 | 3 | 0.000 | 0.000 | 0.039 |
| `flatness-per-frame@250 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.044 | 0.086 |
| `flatness-per-frame@250 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.005 | 0.016 |
| `flatness-per-frame@250 · (b)` | `5,6,5` | 11 | 5 | 0.000 | 0.000 | 0.023 |
| `flatness-per-frame@250 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `6,5,5` | 11 | 6 | 0.000 | 0.016 | 0.056 |
| `flatness-per-frame@250 · (b)` | `6,7,5` | 11 | 5 | 0.000 | 0.000 | 0.041 |
| `flatness-per-frame@250 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `7,6,5` | 11 | 5 | 0.000 | 0.017 | 0.069 |
| `flatness-per-frame@250 · (b)` | `7,7,5` | 11 | 6 | 0.000 | 0.000 | 0.061 |
| `flatness-per-frame@250 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.003 | 0.005 |
| `flatness-per-frame@250 · (b)` | `7,8,7` | 11 | 5 | 0.000 | 0.000 | 0.021 |
| `flatness-per-frame@250 · (b)` | `8,6,5` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@250 · (b)` | `8,7,6` | 11 | 3 | 0.000 | 0.000 | 0.003 |
| `flatness-per-frame@250 · (b)` | `8,9,8` | 11 | 9 | 0.000 | 0.000 | 0.018 |
| `flatness-per-frame@250 · (b)` | `9,10,9` | 11 | 8 | 0.000 | 0.015 | 0.083 |
| `flatness-per-frame@250 · (b)` | `9,8,7` | 11 | 6 | 0.000 | 0.007 | 0.077 |
| `flatness-per-frame@250 · (b)` | `9,8,8` | 11 | 7 | 0.000 | 0.000 | 0.004 |
| `flatness-per-frame@250 · (b)` | `9,9,8` | 1 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-per-frame@200 · (b)` | `0,0,0` | 11 | 1 | 0.512 | 0.512 | 0.512 |
| `flatness-per-frame@200 · (b)` | `0,1,0` | 12 | 4 | 0.000 | 0.000 | 0.057 |
| `flatness-per-frame@200 · (b)` | `10,10,10` | 12 | 8 | 0.000 | 0.009 | 0.063 |
| `flatness-per-frame@200 · (b)` | `10,10,8` | 11 | 2 | 0.000 | 0.005 | 0.009 |
| `flatness-per-frame@200 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `11,10,10` | 11 | 5 | 0.000 | 0.021 | 0.052 |
| `flatness-per-frame@200 · (b)` | `11,10,8` | 6 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `11,10,9` | 11 | 3 | 0.000 | 0.018 | 0.032 |
| `flatness-per-frame@200 · (b)` | `11,11,11` | 6 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `12,11,9` | 2 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `12,12,10` | 6 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `12,12,11` | 1 | 1 | 0.015 | 0.015 | 0.015 |
| `flatness-per-frame@200 · (b)` | `12,12,12` | 5 | 4 | 0.000 | 0.025 | 0.039 |
| `flatness-per-frame@200 · (b)` | `12,13,12` | 7 | 2 | 0.000 | 0.004 | 0.008 |
| `flatness-per-frame@200 · (b)` | `13,13,11` | 6 | 3 | 0.000 | 0.006 | 0.017 |
| `flatness-per-frame@200 · (b)` | `14,13,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `14,13,13` | 6 | 1 | 0.003 | 0.003 | 0.003 |
| `flatness-per-frame@200 · (b)` | `14,14,12` | 6 | 3 | 0.000 | 0.019 | 0.065 |
| `flatness-per-frame@200 · (b)` | `14,14,13` | 1 | 1 | 0.015 | 0.015 | 0.015 |
| `flatness-per-frame@200 · (b)` | `14,14,14` | 6 | 3 | 0.032 | 0.065 | 0.096 |
| `flatness-per-frame@200 · (b)` | `14,15,13` | 5 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `14,15,14` | 6 | 2 | 0.000 | 0.015 | 0.027 |
| `flatness-per-frame@200 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.000 | 0.010 |
| `flatness-per-frame@200 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `15,15,15` | 1 | 1 | 0.011 | 0.011 | 0.011 |
| `flatness-per-frame@200 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.007 | 0.046 |
| `flatness-per-frame@200 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `17,15,14` | 1 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-per-frame@200 · (b)` | `17,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.001 | 0.003 |
| `flatness-per-frame@200 · (b)` | `2,1,0` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `2,1,1` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `2,2,0` | 11 | 2 | 0.072 | 0.083 | 0.092 |
| `flatness-per-frame@200 · (b)` | `2,2,1` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `2,2,2` | 11 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-per-frame@200 · (b)` | `2,3,1` | 10 | 6 | 0.000 | 0.001 | 0.015 |
| `flatness-per-frame@200 · (b)` | `2,3,2` | 11 | 7 | 0.000 | 0.051 | 0.115 |
| `flatness-per-frame@200 · (b)` | `3,1,0` | 5 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `3,2,0` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `3,4,2` | 11 | 4 | 0.000 | 0.000 | 0.039 |
| `flatness-per-frame@200 · (b)` | `4,3,1` | 3 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `4,3,3` | 11 | 2 | 0.000 | 0.002 | 0.003 |
| `flatness-per-frame@200 · (b)` | `4,5,3` | 12 | 6 | 0.000 | 0.000 | 0.027 |
| `flatness-per-frame@200 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `5,4,2` | 7 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `5,4,4` | 11 | 1 | 0.048 | 0.048 | 0.048 |
| `flatness-per-frame@200 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.044 | 0.086 |
| `flatness-per-frame@200 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.005 | 0.016 |
| `flatness-per-frame@200 · (b)` | `5,6,5` | 11 | 2 | 0.000 | 0.038 | 0.069 |
| `flatness-per-frame@200 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `6,5,5` | 11 | 4 | 0.000 | 0.007 | 0.059 |
| `flatness-per-frame@200 · (b)` | `6,7,5` | 11 | 3 | 0.000 | 0.000 | 0.045 |
| `flatness-per-frame@200 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `7,6,5` | 11 | 4 | 0.000 | 0.011 | 0.056 |
| `flatness-per-frame@200 · (b)` | `7,7,5` | 11 | 3 | 0.000 | 0.050 | 0.068 |
| `flatness-per-frame@200 · (b)` | `7,7,6` | 2 | 1 | 0.005 | 0.005 | 0.005 |
| `flatness-per-frame@200 · (b)` | `7,8,7` | 11 | 3 | 0.000 | 0.000 | 0.013 |
| `flatness-per-frame@200 · (b)` | `8,6,5` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `8,7,6` | 11 | 3 | 0.000 | 0.000 | 0.003 |
| `flatness-per-frame@200 · (b)` | `8,9,8` | 11 | 6 | 0.000 | 0.005 | 0.026 |
| `flatness-per-frame@200 · (b)` | `9,10,9` | 11 | 6 | 0.000 | 0.015 | 0.063 |
| `flatness-per-frame@200 · (b)` | `9,8,7` | 11 | 3 | 0.002 | 0.061 | 0.095 |
| `flatness-per-frame@200 · (b)` | `9,8,8` | 11 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame@200 · (b)` | `9,9,8` | 1 | 1 | 0.009 | 0.009 | 0.009 |
| `flatness-per-frame(max)@250 · (b)` | `0,0,0` | 11 | 4 | 0.000 | 0.000 | 0.391 |
| `flatness-per-frame(max)@250 · (b)` | `0,1,0` | 12 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `10,10,10` | 12 | 9 | 0.000 | 0.000 | 0.016 |
| `flatness-per-frame(max)@250 · (b)` | `10,10,8` | 11 | 4 | 0.000 | 0.007 | 0.012 |
| `flatness-per-frame(max)@250 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `11,10,10` | 11 | 6 | 0.000 | 0.000 | 0.034 |
| `flatness-per-frame(max)@250 · (b)` | `11,10,8` | 6 | 6 | 0.000 | 0.000 | 0.033 |
| `flatness-per-frame(max)@250 · (b)` | `11,10,9` | 11 | 7 | 0.000 | 0.000 | 0.030 |
| `flatness-per-frame(max)@250 · (b)` | `11,11,11` | 6 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `12,12,10` | 6 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `12,12,11` | 1 | 1 | 0.004 | 0.004 | 0.004 |
| `flatness-per-frame(max)@250 · (b)` | `12,12,12` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `12,13,12` | 7 | 4 | 0.000 | 0.005 | 0.052 |
| `flatness-per-frame(max)@250 · (b)` | `13,13,11` | 6 | 4 | 0.000 | 0.000 | 0.004 |
| `flatness-per-frame(max)@250 · (b)` | `14,13,12` | 1 | 1 | 0.038 | 0.038 | 0.038 |
| `flatness-per-frame(max)@250 · (b)` | `14,13,13` | 6 | 3 | 0.000 | 0.059 | 0.148 |
| `flatness-per-frame(max)@250 · (b)` | `14,14,12` | 6 | 5 | 0.000 | 0.055 | 0.074 |
| `flatness-per-frame(max)@250 · (b)` | `14,14,13` | 1 | 1 | 0.071 | 0.071 | 0.071 |
| `flatness-per-frame(max)@250 · (b)` | `14,14,14` | 6 | 5 | 0.000 | 0.017 | 0.069 |
| `flatness-per-frame(max)@250 · (b)` | `14,15,13` | 5 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `14,15,14` | 6 | 5 | 0.000 | 0.000 | 0.008 |
| `flatness-per-frame(max)@250 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.006 | 0.036 |
| `flatness-per-frame(max)@250 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `15,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.053 | 0.081 |
| `flatness-per-frame(max)@250 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `17,15,14` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `17,15,15` | 1 | 1 | 0.039 | 0.039 | 0.039 |
| `flatness-per-frame(max)@250 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.018 | 0.084 |
| `flatness-per-frame(max)@250 · (b)` | `2,1,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `2,1,1` | 11 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `2,2,0` | 11 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `2,2,2` | 11 | 3 | 0.000 | 0.000 | 0.001 |
| `flatness-per-frame(max)@250 · (b)` | `2,3,1` | 10 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `2,3,2` | 11 | 7 | 0.000 | 0.000 | 0.055 |
| `flatness-per-frame(max)@250 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `3,4,2` | 11 | 6 | 0.000 | 0.000 | 0.019 |
| `flatness-per-frame(max)@250 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `4,3,3` | 11 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `4,5,3` | 12 | 9 | 0.000 | 0.000 | 0.002 |
| `flatness-per-frame(max)@250 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `5,4,2` | 7 | 7 | 0.000 | 0.000 | 0.021 |
| `flatness-per-frame(max)@250 · (b)` | `5,4,4` | 11 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.004 | 0.011 |
| `flatness-per-frame(max)@250 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.030 |
| `flatness-per-frame(max)@250 · (b)` | `5,6,5` | 11 | 5 | 0.000 | 0.000 | 0.002 |
| `flatness-per-frame(max)@250 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `6,5,5` | 11 | 5 | 0.000 | 0.000 | 0.030 |
| `flatness-per-frame(max)@250 · (b)` | `6,7,5` | 11 | 6 | 0.000 | 0.000 | 0.002 |
| `flatness-per-frame(max)@250 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `7,6,5` | 11 | 7 | 0.000 | 0.008 | 0.095 |
| `flatness-per-frame(max)@250 · (b)` | `7,7,5` | 11 | 7 | 0.000 | 0.000 | 0.025 |
| `flatness-per-frame(max)@250 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.005 | 0.009 |
| `flatness-per-frame(max)@250 · (b)` | `7,8,7` | 11 | 6 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `8,6,5` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@250 · (b)` | `8,7,6` | 11 | 4 | 0.000 | 0.003 | 0.014 |
| `flatness-per-frame(max)@250 · (b)` | `8,9,8` | 11 | 8 | 0.000 | 0.000 | 0.015 |
| `flatness-per-frame(max)@250 · (b)` | `9,10,9` | 11 | 8 | 0.000 | 0.000 | 0.015 |
| `flatness-per-frame(max)@250 · (b)` | `9,8,7` | 11 | 8 | 0.000 | 0.000 | 0.068 |
| `flatness-per-frame(max)@250 · (b)` | `9,8,8` | 11 | 7 | 0.000 | 0.000 | 0.011 |
| `flatness-per-frame(max)@250 · (b)` | `9,9,8` | 1 | 1 | 0.006 | 0.006 | 0.006 |
| `flatness-per-frame(max)@200 · (b)` | `0,0,0` | 11 | 1 | 0.505 | 0.505 | 0.505 |
| `flatness-per-frame(max)@200 · (b)` | `0,1,0` | 12 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `10,10,10` | 12 | 8 | 0.000 | 0.002 | 0.065 |
| `flatness-per-frame(max)@200 · (b)` | `10,10,8` | 11 | 4 | 0.000 | 0.007 | 0.012 |
| `flatness-per-frame(max)@200 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `11,10,10` | 11 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `11,10,8` | 6 | 5 | 0.000 | 0.000 | 0.039 |
| `flatness-per-frame(max)@200 · (b)` | `11,10,9` | 11 | 3 | 0.000 | 0.005 | 0.023 |
| `flatness-per-frame(max)@200 · (b)` | `11,11,11` | 6 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `12,12,10` | 6 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `12,12,11` | 1 | 1 | 0.004 | 0.004 | 0.004 |
| `flatness-per-frame(max)@200 · (b)` | `12,12,12` | 5 | 4 | 0.000 | 0.000 | 0.156 |
| `flatness-per-frame(max)@200 · (b)` | `12,13,12` | 7 | 2 | 0.000 | 0.005 | 0.008 |
| `flatness-per-frame(max)@200 · (b)` | `13,13,11` | 6 | 3 | 0.000 | 0.000 | 0.004 |
| `flatness-per-frame(max)@200 · (b)` | `14,13,12` | 1 | 1 | 0.038 | 0.038 | 0.038 |
| `flatness-per-frame(max)@200 · (b)` | `14,13,13` | 6 | 2 | 0.000 | 0.042 | 0.076 |
| `flatness-per-frame(max)@200 · (b)` | `14,14,12` | 6 | 3 | 0.000 | 0.055 | 0.074 |
| `flatness-per-frame(max)@200 · (b)` | `14,14,13` | 1 | 1 | 0.071 | 0.071 | 0.071 |
| `flatness-per-frame(max)@200 · (b)` | `14,14,14` | 6 | 4 | 0.000 | 0.027 | 0.054 |
| `flatness-per-frame(max)@200 · (b)` | `14,15,13` | 5 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `14,15,14` | 6 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.006 | 0.036 |
| `flatness-per-frame(max)@200 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `15,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.053 | 0.081 |
| `flatness-per-frame(max)@200 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `17,15,14` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `17,15,15` | 1 | 1 | 0.039 | 0.039 | 0.039 |
| `flatness-per-frame(max)@200 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.018 | 0.084 |
| `flatness-per-frame(max)@200 · (b)` | `2,1,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `2,1,1` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `2,2,0` | 11 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `2,2,2` | 11 | 1 | 0.001 | 0.001 | 0.001 |
| `flatness-per-frame(max)@200 · (b)` | `2,3,1` | 10 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `2,3,2` | 11 | 5 | 0.000 | 0.000 | 0.082 |
| `flatness-per-frame(max)@200 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `3,4,2` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `4,3,3` | 11 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `4,5,3` | 12 | 7 | 0.000 | 0.000 | 0.072 |
| `flatness-per-frame(max)@200 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `5,4,2` | 7 | 4 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `5,4,4` | 11 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.004 | 0.011 |
| `flatness-per-frame(max)@200 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.030 |
| `flatness-per-frame(max)@200 · (b)` | `5,6,5` | 11 | 2 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `6,5,5` | 11 | 3 | 0.000 | 0.000 | 0.014 |
| `flatness-per-frame(max)@200 · (b)` | `6,7,5` | 11 | 3 | 0.000 | 0.000 | 0.001 |
| `flatness-per-frame(max)@200 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `7,6,5` | 11 | 3 | 0.000 | 0.000 | 0.134 |
| `flatness-per-frame(max)@200 · (b)` | `7,7,5` | 11 | 2 | 0.000 | 0.023 | 0.042 |
| `flatness-per-frame(max)@200 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.005 | 0.009 |
| `flatness-per-frame(max)@200 · (b)` | `7,8,7` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `8,6,5` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `flatness-per-frame(max)@200 · (b)` | `8,7,6` | 11 | 2 | 0.000 | 0.003 | 0.006 |
| `flatness-per-frame(max)@200 · (b)` | `8,9,8` | 11 | 6 | 0.000 | 0.000 | 0.019 |
| `flatness-per-frame(max)@200 · (b)` | `9,10,9` | 11 | 7 | 0.000 | 0.000 | 0.014 |
| `flatness-per-frame(max)@200 · (b)` | `9,8,7` | 11 | 3 | 0.000 | 0.000 | 0.002 |
| `flatness-per-frame(max)@200 · (b)` | `9,8,8` | 11 | 2 | 0.000 | 0.005 | 0.010 |
| `flatness-per-frame(max)@200 · (b)` | `9,9,8` | 1 | 1 | 0.006 | 0.006 | 0.006 |
| `per-frame(max)@250 · (b)` | `0,0,0` | 11 | 4 | 0.000 | 0.000 | 0.391 |
| `per-frame(max)@250 · (b)` | `0,1,0` | 12 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `10,10,10` | 12 | 9 | 0.000 | 0.000 | 0.015 |
| `per-frame(max)@250 · (b)` | `10,10,8` | 11 | 5 | 0.000 | 0.003 | 0.012 |
| `per-frame(max)@250 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `11,10,10` | 11 | 6 | 0.000 | 0.000 | 0.034 |
| `per-frame(max)@250 · (b)` | `11,10,8` | 6 | 6 | 0.000 | 0.000 | 0.033 |
| `per-frame(max)@250 · (b)` | `11,10,9` | 11 | 7 | 0.000 | 0.000 | 0.021 |
| `per-frame(max)@250 · (b)` | `11,11,11` | 6 | 4 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `12,12,10` | 6 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `12,12,11` | 1 | 1 | 0.004 | 0.004 | 0.004 |
| `per-frame(max)@250 · (b)` | `12,12,12` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `12,13,12` | 7 | 4 | 0.000 | 0.005 | 0.041 |
| `per-frame(max)@250 · (b)` | `13,13,11` | 6 | 4 | 0.000 | 0.000 | 0.008 |
| `per-frame(max)@250 · (b)` | `14,13,12` | 1 | 1 | 0.038 | 0.038 | 0.038 |
| `per-frame(max)@250 · (b)` | `14,13,13` | 6 | 3 | 0.000 | 0.048 | 0.146 |
| `per-frame(max)@250 · (b)` | `14,14,12` | 6 | 5 | 0.000 | 0.055 | 0.074 |
| `per-frame(max)@250 · (b)` | `14,14,13` | 1 | 1 | 0.071 | 0.071 | 0.071 |
| `per-frame(max)@250 · (b)` | `14,14,14` | 6 | 5 | 0.000 | 0.017 | 0.069 |
| `per-frame(max)@250 · (b)` | `14,15,13` | 5 | 4 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `14,15,14` | 6 | 5 | 0.000 | 0.000 | 0.008 |
| `per-frame(max)@250 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.006 | 0.036 |
| `per-frame(max)@250 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `15,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.053 | 0.078 |
| `per-frame(max)@250 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `17,15,14` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `17,15,15` | 1 | 1 | 0.039 | 0.039 | 0.039 |
| `per-frame(max)@250 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.018 | 0.084 |
| `per-frame(max)@250 · (b)` | `2,1,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `2,1,1` | 11 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `2,2,0` | 11 | 7 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `2,2,2` | 11 | 3 | 0.000 | 0.000 | 0.001 |
| `per-frame(max)@250 · (b)` | `2,3,1` | 10 | 6 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `2,3,2` | 11 | 7 | 0.000 | 0.000 | 0.055 |
| `per-frame(max)@250 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `3,4,2` | 11 | 6 | 0.000 | 0.000 | 0.019 |
| `per-frame(max)@250 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `4,3,3` | 11 | 4 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `4,5,3` | 12 | 9 | 0.000 | 0.000 | 0.002 |
| `per-frame(max)@250 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `5,4,2` | 7 | 7 | 0.000 | 0.000 | 0.021 |
| `per-frame(max)@250 · (b)` | `5,4,4` | 11 | 7 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.004 | 0.011 |
| `per-frame(max)@250 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.030 |
| `per-frame(max)@250 · (b)` | `5,6,5` | 11 | 5 | 0.000 | 0.000 | 0.002 |
| `per-frame(max)@250 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `6,5,5` | 11 | 5 | 0.000 | 0.000 | 0.030 |
| `per-frame(max)@250 · (b)` | `6,7,5` | 11 | 6 | 0.000 | 0.000 | 0.002 |
| `per-frame(max)@250 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `7,6,5` | 11 | 7 | 0.000 | 0.003 | 0.095 |
| `per-frame(max)@250 · (b)` | `7,7,5` | 11 | 7 | 0.000 | 0.000 | 0.025 |
| `per-frame(max)@250 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.005 | 0.009 |
| `per-frame(max)@250 · (b)` | `7,8,7` | 11 | 6 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `8,6,5` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@250 · (b)` | `8,7,6` | 11 | 4 | 0.000 | 0.000 | 0.005 |
| `per-frame(max)@250 · (b)` | `8,9,8` | 11 | 8 | 0.000 | 0.000 | 0.010 |
| `per-frame(max)@250 · (b)` | `9,10,9` | 11 | 8 | 0.000 | 0.003 | 0.010 |
| `per-frame(max)@250 · (b)` | `9,8,7` | 11 | 8 | 0.000 | 0.000 | 0.063 |
| `per-frame(max)@250 · (b)` | `9,8,8` | 11 | 8 | 0.000 | 0.000 | 0.012 |
| `per-frame(max)@250 · (b)` | `9,9,8` | 1 | 1 | 0.006 | 0.006 | 0.006 |
| `per-frame(max)@200 · (b)` | `0,0,0` | 11 | 1 | 0.505 | 0.505 | 0.505 |
| `per-frame(max)@200 · (b)` | `0,1,0` | 12 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `10,10,10` | 12 | 8 | 0.000 | 0.002 | 0.061 |
| `per-frame(max)@200 · (b)` | `10,10,8` | 11 | 4 | 0.000 | 0.007 | 0.012 |
| `per-frame(max)@200 · (b)` | `10,9,7` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `10,9,8` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `11,10,10` | 11 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `11,10,8` | 6 | 5 | 0.000 | 0.000 | 0.039 |
| `per-frame(max)@200 · (b)` | `11,10,9` | 11 | 3 | 0.000 | 0.000 | 0.013 |
| `per-frame(max)@200 · (b)` | `11,11,11` | 6 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `12,10,10` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `12,11,9` | 2 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `12,12,10` | 6 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `12,12,11` | 1 | 1 | 0.004 | 0.004 | 0.004 |
| `per-frame(max)@200 · (b)` | `12,12,12` | 5 | 4 | 0.000 | 0.000 | 0.156 |
| `per-frame(max)@200 · (b)` | `12,13,12` | 7 | 2 | 0.000 | 0.005 | 0.008 |
| `per-frame(max)@200 · (b)` | `13,13,11` | 6 | 3 | 0.000 | 0.000 | 0.009 |
| `per-frame(max)@200 · (b)` | `14,13,12` | 1 | 1 | 0.038 | 0.038 | 0.038 |
| `per-frame(max)@200 · (b)` | `14,13,13` | 6 | 2 | 0.000 | 0.042 | 0.076 |
| `per-frame(max)@200 · (b)` | `14,14,12` | 6 | 4 | 0.000 | 0.061 | 0.075 |
| `per-frame(max)@200 · (b)` | `14,14,13` | 1 | 1 | 0.071 | 0.071 | 0.071 |
| `per-frame(max)@200 · (b)` | `14,14,14` | 6 | 4 | 0.000 | 0.027 | 0.054 |
| `per-frame(max)@200 · (b)` | `14,15,13` | 5 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `14,15,14` | 6 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `15,13,12` | 5 | 5 | 0.000 | 0.006 | 0.036 |
| `per-frame(max)@200 · (b)` | `15,14,12` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `15,15,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `16,15,13` | 3 | 3 | 0.000 | 0.053 | 0.078 |
| `per-frame(max)@200 · (b)` | `16,17,15` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `17,15,14` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `17,15,15` | 1 | 1 | 0.039 | 0.039 | 0.039 |
| `per-frame(max)@200 · (b)` | `17,16,14` | 7 | 7 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `17,17,16` | 3 | 3 | 0.000 | 0.018 | 0.084 |
| `per-frame(max)@200 · (b)` | `2,1,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `2,1,1` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `2,2,0` | 11 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `2,2,1` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `2,2,2` | 11 | 1 | 0.001 | 0.001 | 0.001 |
| `per-frame(max)@200 · (b)` | `2,3,1` | 10 | 4 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `2,3,2` | 11 | 5 | 0.000 | 0.000 | 0.082 |
| `per-frame(max)@200 · (b)` | `3,1,0` | 5 | 5 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `3,2,0` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `3,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `3,4,2` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `4,3,1` | 3 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `4,3,3` | 11 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `4,5,3` | 12 | 7 | 0.000 | 0.000 | 0.072 |
| `per-frame(max)@200 · (b)` | `5,3,2` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `5,3,3` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `5,4,2` | 7 | 4 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `5,4,4` | 11 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `5,5,3` | 11 | 4 | 0.000 | 0.004 | 0.011 |
| `per-frame(max)@200 · (b)` | `5,5,4` | 3 | 3 | 0.000 | 0.000 | 0.030 |
| `per-frame(max)@200 · (b)` | `5,6,5` | 11 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `6,5,3` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `6,5,5` | 11 | 3 | 0.000 | 0.000 | 0.014 |
| `per-frame(max)@200 · (b)` | `6,7,5` | 11 | 3 | 0.000 | 0.000 | 0.001 |
| `per-frame(max)@200 · (b)` | `7,6,4` | 1 | 1 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `7,6,5` | 11 | 2 | 0.000 | 0.084 | 0.151 |
| `per-frame(max)@200 · (b)` | `7,7,5` | 11 | 2 | 0.000 | 0.023 | 0.042 |
| `per-frame(max)@200 · (b)` | `7,7,6` | 2 | 2 | 0.000 | 0.005 | 0.009 |
| `per-frame(max)@200 · (b)` | `7,8,7` | 11 | 3 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `8,6,5` | 1 | 0 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `8,7,6` | 11 | 2 | 0.000 | 0.000 | 0.000 |
| `per-frame(max)@200 · (b)` | `8,9,8` | 11 | 6 | 0.000 | 0.000 | 0.014 |
| `per-frame(max)@200 · (b)` | `9,10,9` | 11 | 7 | 0.000 | 0.000 | 0.009 |
| `per-frame(max)@200 · (b)` | `9,8,7` | 11 | 3 | 0.000 | 0.000 | 0.002 |
| `per-frame(max)@200 · (b)` | `9,8,8` | 11 | 3 | 0.000 | 0.000 | 0.008 |
| `per-frame(max)@200 · (b)` | `9,9,8` | 1 | 1 | 0.006 | 0.006 | 0.006 |

#### Les marges le long du run (ordre du corpus, deux moitiés)

La comparaison des moitiés brutes est **confondue par la composition** : les noms de fichiers trient le corpus par exercice (`ancrer_*` → `banc_*` → `relier_*`), donc la première moitié des événements est presque exclusivement `ancrer` + `banc` et la seconde presque exclusivement `relier` — les moitiés diffèrent de composition, pas seulement de position dans le temps. Les chiffres ci-dessous mesurent donc l’ordre des conditions, pas une évolution de la confiance au fil des prises ; lire une « amélioration » ou une « fatigue » demanderait un recalcul stratifié par condition (ou par date de prise). La colonne « max » montre les pics de dispersion (la plus grande marge isolée de la moitié).

| configuration | moitié (événements) | événements jugés | absentes/fausses | marge médiane | p90 | max |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `max@250 · 1/h (référence)` | 1–213 | 213 | 213 | 0.000 | 0.046 | 0.474 |
| `max@250 · 1/h (référence)` | 214–425 | 212 | 212 | 0.000 | 0.017 | 0.159 |
| `flatness-median@250 · (b)` | 1–213 | 213 | 147 | 0.000 | 0.083 | 0.420 |
| `flatness-median@250 · (b)` | 214–425 | 212 | 96 | 0.000 | 0.077 | 0.176 |
| `flatness-median@200 · (b)` | 1–213 | 213 | 165 | 0.000 | 0.073 | 0.543 |
| `flatness-median@200 · (b)` | 214–425 | 212 | 126 | 0.000 | 0.072 | 0.176 |
| `flatness-per-frame@250 · (b)` | 1–213 | 213 | 156 | 0.000 | 0.071 | 0.478 |
| `flatness-per-frame@250 · (b)` | 214–425 | 212 | 102 | 0.000 | 0.056 | 0.150 |
| `flatness-per-frame@200 · (b)` | 1–213 | 213 | 114 | 0.000 | 0.056 | 0.512 |
| `flatness-per-frame@200 · (b)` | 214–425 | 212 | 61 | 0.002 | 0.072 | 0.150 |
| `flatness-per-frame(max)@250 · (b)` | 1–213 | 213 | 158 | 0.000 | 0.038 | 0.559 |
| `flatness-per-frame(max)@250 · (b)` | 214–425 | 212 | 116 | 0.000 | 0.015 | 0.170 |
| `flatness-per-frame(max)@200 · (b)` | 1–213 | 213 | 119 | 0.000 | 0.037 | 0.505 |
| `flatness-per-frame(max)@200 · (b)` | 214–425 | 212 | 61 | 0.000 | 0.037 | 0.223 |
| `per-frame(max)@250 · (b)` | 1–213 | 213 | 159 | 0.000 | 0.038 | 0.559 |
| `per-frame(max)@250 · (b)` | 214–425 | 212 | 117 | 0.000 | 0.013 | 0.170 |
| `per-frame(max)@200 · (b)` | 1–213 | 213 | 121 | 0.000 | 0.038 | 0.505 |
| `per-frame(max)@200 · (b)` | 214–425 | 212 | 60 | 0.000 | 0.032 | 0.223 |

#### Ce qu’une politique aide et ce qu’elle abîme (vs la référence, chacune à son point)

Par accord : le TAR de la référence au sien contre celui de la politique au sien, et les retournements d’événements — absent/faux → attendu (aidé) et attendu → absent/faux (abîmé). Caveat : la référence est `max@250 · 1/h` à son point dégénéré (TAR 0 %) — « 0 abîmé » y est donc mécanique (rien ne peut être pire que le silence) et ne dit rien de politique à politique ; la lecture « aide certains, abîme d’autres » **entre politiques candidates** se fait en comparant leurs tables TAR/deltas ci-dessus (p. ex. median vs max du per-frame à 200 ms), pas dans cette colonne.

| `flatness-median@250 · (b)` | `0,0,0` (0% → 81.8% ; 9 aidés, 0 abîmés), `0,1,0` (0% → 50% ; 6 aidés, 0 abîmés), `10,10,10` (0% → 33.3% ; 4 aidés, 0 abîmés), `10,10,8` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,10` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,9` (0% → 45.5% ; 5 aidés, 0 abîmés), `11,11,11` (0% → 50% ; 3 aidés, 0 abîmés), `12,12,10` (0% → 33.3% ; 2 aidés, 0 abîmés), `12,13,12` (0% → 42.9% ; 3 aidés, 0 abîmés), `13,13,11` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,13,13` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,12` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,14,14` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,15,13` (0% → 20% ; 1 aidés, 0 abîmés), `14,15,14` (0% → 33.3% ; 2 aidés, 0 abîmés), `2,1,1` (0% → 63.6% ; 7 aidés, 0 abîmés), `2,2,0` (0% → 45.5% ; 5 aidés, 0 abîmés), `2,2,2` (0% → 81.8% ; 9 aidés, 0 abîmés), `2,3,1` (0% → 40% ; 4 aidés, 0 abîmés), `2,3,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `3,4,2` (0% → 54.5% ; 6 aidés, 0 abîmés), `4,3,3` (0% → 72.7% ; 8 aidés, 0 abîmés), `4,5,3` (0% → 41.7% ; 5 aidés, 0 abîmés), `5,4,2` (0% → 28.6% ; 2 aidés, 0 abîmés), `5,4,4` (0% → 72.7% ; 8 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,7,5` (0% → 63.6% ; 7 aidés, 0 abîmés), `7,6,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `7,7,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `7,8,7` (0% → 54.5% ; 6 aidés, 0 abîmés), `8,7,6` (0% → 72.7% ; 8 aidés, 0 abîmés), `8,9,8` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `9,8,7` (0% → 45.5% ; 5 aidés, 0 abîmés), `9,8,8` (0% → 36.4% ; 4 aidés, 0 abîmés) | — |
| `flatness-median@200 · (b)` | `0,0,0` (0% → 63.6% ; 7 aidés, 0 abîmés), `0,1,0` (0% → 50% ; 6 aidés, 0 abîmés), `10,10,10` (0% → 33.3% ; 4 aidés, 0 abîmés), `10,10,8` (0% → 45.5% ; 5 aidés, 0 abîmés), `11,10,10` (0% → 45.5% ; 5 aidés, 0 abîmés), `11,10,9` (0% → 45.5% ; 5 aidés, 0 abîmés), `11,11,11` (0% → 16.7% ; 1 aidés, 0 abîmés), `12,12,10` (0% → 16.7% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 28.6% ; 2 aidés, 0 abîmés), `13,13,11` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,13,13` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,12` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,15,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `2,1,1` (0% → 54.5% ; 6 aidés, 0 abîmés), `2,2,0` (0% → 27.3% ; 3 aidés, 0 abîmés), `2,2,2` (0% → 54.5% ; 6 aidés, 0 abîmés), `2,3,1` (0% → 30% ; 3 aidés, 0 abîmés), `2,3,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `3,4,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `4,3,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `4,5,3` (0% → 25% ; 3 aidés, 0 abîmés), `5,4,2` (0% → 14.3% ; 1 aidés, 0 abîmés), `5,4,4` (0% → 45.5% ; 5 aidés, 0 abîmés), `5,5,3` (0% → 45.5% ; 5 aidés, 0 abîmés), `5,6,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `6,7,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `7,6,5` (0% → 27.3% ; 3 aidés, 0 abîmés), `7,7,5` (0% → 27.3% ; 3 aidés, 0 abîmés), `7,8,7` (0% → 36.4% ; 4 aidés, 0 abîmés), `8,7,6` (0% → 54.5% ; 6 aidés, 0 abîmés), `8,9,8` (0% → 18.2% ; 2 aidés, 0 abîmés), `9,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `9,8,7` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,8,8` (0% → 27.3% ; 3 aidés, 0 abîmés) | — |
| `flatness-per-frame@250 · (b)` | `0,0,0` (0% → 72.7% ; 8 aidés, 0 abîmés), `0,1,0` (0% → 50% ; 6 aidés, 0 abîmés), `10,10,10` (0% → 33.3% ; 4 aidés, 0 abîmés), `10,10,8` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,10` (0% → 36.4% ; 4 aidés, 0 abîmés), `11,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `11,11,11` (0% → 50% ; 3 aidés, 0 abîmés), `12,12,10` (0% → 16.7% ; 1 aidés, 0 abîmés), `12,12,12` (0% → 20% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 28.6% ; 2 aidés, 0 abîmés), `13,13,11` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,13,13` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,12` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,14,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,15,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `2,1,1` (0% → 54.5% ; 6 aidés, 0 abîmés), `2,2,0` (0% → 45.5% ; 5 aidés, 0 abîmés), `2,2,2` (0% → 81.8% ; 9 aidés, 0 abîmés), `2,3,1` (0% → 40% ; 4 aidés, 0 abîmés), `2,3,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `3,4,2` (0% → 54.5% ; 6 aidés, 0 abîmés), `4,3,3` (0% → 72.7% ; 8 aidés, 0 abîmés), `4,5,3` (0% → 41.7% ; 5 aidés, 0 abîmés), `5,4,2` (0% → 28.6% ; 2 aidés, 0 abîmés), `5,4,4` (0% → 72.7% ; 8 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `6,7,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `7,6,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `7,7,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `7,8,7` (0% → 54.5% ; 6 aidés, 0 abîmés), `8,7,6` (0% → 72.7% ; 8 aidés, 0 abîmés), `8,9,8` (0% → 18.2% ; 2 aidés, 0 abîmés), `9,10,9` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,8,7` (0% → 45.5% ; 5 aidés, 0 abîmés), `9,8,8` (0% → 36.4% ; 4 aidés, 0 abîmés) | — |
| `flatness-per-frame@200 · (b)` | `0,0,0` (0% → 90.9% ; 10 aidés, 0 abîmés), `0,1,0` (0% → 66.7% ; 8 aidés, 0 abîmés), `10,10,10` (0% → 33.3% ; 4 aidés, 0 abîmés), `10,10,8` (0% → 81.8% ; 9 aidés, 0 abîmés), `11,10,10` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,8` (0% → 33.3% ; 2 aidés, 0 abîmés), `11,10,9` (0% → 72.7% ; 8 aidés, 0 abîmés), `11,11,11` (0% → 50% ; 3 aidés, 0 abîmés), `12,11,9` (0% → 50% ; 1 aidés, 0 abîmés), `12,12,10` (0% → 66.7% ; 4 aidés, 0 abîmés), `12,12,12` (0% → 20% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 71.4% ; 5 aidés, 0 abîmés), `13,13,11` (0% → 50% ; 3 aidés, 0 abîmés), `14,13,13` (0% → 83.3% ; 5 aidés, 0 abîmés), `14,14,12` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,14` (0% → 50% ; 3 aidés, 0 abîmés), `14,15,13` (0% → 60% ; 3 aidés, 0 abîmés), `14,15,14` (0% → 66.7% ; 4 aidés, 0 abîmés), `2,1,0` (0% → 100% ; 1 aidés, 0 abîmés), `2,1,1` (0% → 72.7% ; 8 aidés, 0 abîmés), `2,2,0` (0% → 81.8% ; 9 aidés, 0 abîmés), `2,2,1` (0% → 100% ; 1 aidés, 0 abîmés), `2,2,2` (0% → 90.9% ; 10 aidés, 0 abîmés), `2,3,1` (0% → 40% ; 4 aidés, 0 abîmés), `2,3,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `3,1,0` (0% → 40% ; 2 aidés, 0 abîmés), `3,2,0` (0% → 100% ; 1 aidés, 0 abîmés), `3,4,2` (0% → 63.6% ; 7 aidés, 0 abîmés), `4,3,1` (0% → 33.3% ; 1 aidés, 0 abîmés), `4,3,3` (0% → 81.8% ; 9 aidés, 0 abîmés), `4,5,3` (0% → 50% ; 6 aidés, 0 abîmés), `5,4,2` (0% → 42.9% ; 3 aidés, 0 abîmés), `5,4,4` (0% → 90.9% ; 10 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 81.8% ; 9 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 63.6% ; 7 aidés, 0 abîmés), `6,7,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `7,6,5` (0% → 63.6% ; 7 aidés, 0 abîmés), `7,7,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `7,7,6` (0% → 50% ; 1 aidés, 0 abîmés), `7,8,7` (0% → 72.7% ; 8 aidés, 0 abîmés), `8,6,5` (0% → 100% ; 1 aidés, 0 abîmés), `8,7,6` (0% → 72.7% ; 8 aidés, 0 abîmés), `8,9,8` (0% → 45.5% ; 5 aidés, 0 abîmés), `9,10,9` (0% → 45.5% ; 5 aidés, 0 abîmés), `9,8,7` (0% → 72.7% ; 8 aidés, 0 abîmés), `9,8,8` (0% → 81.8% ; 9 aidés, 0 abîmés) | — |
| `flatness-per-frame(max)@250 · (b)` | `0,0,0` (0% → 63.6% ; 7 aidés, 0 abîmés), `0,1,0` (0% → 58.3% ; 7 aidés, 0 abîmés), `10,10,10` (0% → 25% ; 3 aidés, 0 abîmés), `10,10,8` (0% → 63.6% ; 7 aidés, 0 abîmés), `11,10,10` (0% → 45.5% ; 5 aidés, 0 abîmés), `11,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `11,11,11` (0% → 33.3% ; 2 aidés, 0 abîmés), `12,12,10` (0% → 16.7% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 42.9% ; 3 aidés, 0 abîmés), `13,13,11` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,13,13` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,12` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,14,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,15,13` (0% → 20% ; 1 aidés, 0 abîmés), `14,15,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `2,1,1` (0% → 54.5% ; 6 aidés, 0 abîmés), `2,2,0` (0% → 36.4% ; 4 aidés, 0 abîmés), `2,2,2` (0% → 72.7% ; 8 aidés, 0 abîmés), `2,3,1` (0% → 40% ; 4 aidés, 0 abîmés), `2,3,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `3,4,2` (0% → 45.5% ; 5 aidés, 0 abîmés), `4,3,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `4,5,3` (0% → 25% ; 3 aidés, 0 abîmés), `5,4,4` (0% → 36.4% ; 4 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,7,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `7,6,5` (0% → 36.4% ; 4 aidés, 0 abîmés), `7,7,5` (0% → 36.4% ; 4 aidés, 0 abîmés), `7,8,7` (0% → 45.5% ; 5 aidés, 0 abîmés), `8,7,6` (0% → 63.6% ; 7 aidés, 0 abîmés), `8,9,8` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,10,9` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,8,7` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,8,8` (0% → 36.4% ; 4 aidés, 0 abîmés) | — |
| `flatness-per-frame(max)@200 · (b)` | `0,0,0` (0% → 90.9% ; 10 aidés, 0 abîmés), `0,1,0` (0% → 75% ; 9 aidés, 0 abîmés), `10,10,10` (0% → 33.3% ; 4 aidés, 0 abîmés), `10,10,8` (0% → 63.6% ; 7 aidés, 0 abîmés), `11,10,10` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,8` (0% → 16.7% ; 1 aidés, 0 abîmés), `11,10,9` (0% → 72.7% ; 8 aidés, 0 abîmés), `11,11,11` (0% → 50% ; 3 aidés, 0 abîmés), `12,12,10` (0% → 66.7% ; 4 aidés, 0 abîmés), `12,12,12` (0% → 20% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 71.4% ; 5 aidés, 0 abîmés), `13,13,11` (0% → 50% ; 3 aidés, 0 abîmés), `14,13,13` (0% → 66.7% ; 4 aidés, 0 abîmés), `14,14,12` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,14` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,15,13` (0% → 40% ; 2 aidés, 0 abîmés), `14,15,14` (0% → 66.7% ; 4 aidés, 0 abîmés), `2,1,1` (0% → 72.7% ; 8 aidés, 0 abîmés), `2,2,0` (0% → 90.9% ; 10 aidés, 0 abîmés), `2,2,2` (0% → 90.9% ; 10 aidés, 0 abîmés), `2,3,1` (0% → 60% ; 6 aidés, 0 abîmés), `2,3,2` (0% → 54.5% ; 6 aidés, 0 abîmés), `3,4,2` (0% → 72.7% ; 8 aidés, 0 abîmés), `4,3,3` (0% → 81.8% ; 9 aidés, 0 abîmés), `4,5,3` (0% → 41.7% ; 5 aidés, 0 abîmés), `5,4,2` (0% → 42.9% ; 3 aidés, 0 abîmés), `5,4,4` (0% → 90.9% ; 10 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 81.8% ; 9 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `6,7,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `7,6,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `7,7,5` (0% → 81.8% ; 9 aidés, 0 abîmés), `7,8,7` (0% → 72.7% ; 8 aidés, 0 abîmés), `8,6,5` (0% → 100% ; 1 aidés, 0 abîmés), `8,7,6` (0% → 81.8% ; 9 aidés, 0 abîmés), `8,9,8` (0% → 45.5% ; 5 aidés, 0 abîmés), `9,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `9,8,7` (0% → 72.7% ; 8 aidés, 0 abîmés), `9,8,8` (0% → 81.8% ; 9 aidés, 0 abîmés) | — |
| `per-frame(max)@250 · (b)` | `0,0,0` (0% → 63.6% ; 7 aidés, 0 abîmés), `0,1,0` (0% → 58.3% ; 7 aidés, 0 abîmés), `10,10,10` (0% → 25% ; 3 aidés, 0 abîmés), `10,10,8` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,10` (0% → 45.5% ; 5 aidés, 0 abîmés), `11,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `11,11,11` (0% → 33.3% ; 2 aidés, 0 abîmés), `12,12,10` (0% → 16.7% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 42.9% ; 3 aidés, 0 abîmés), `13,13,11` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,13,13` (0% → 50% ; 3 aidés, 0 abîmés), `14,14,12` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,14,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `14,15,13` (0% → 20% ; 1 aidés, 0 abîmés), `14,15,14` (0% → 16.7% ; 1 aidés, 0 abîmés), `2,1,1` (0% → 54.5% ; 6 aidés, 0 abîmés), `2,2,0` (0% → 36.4% ; 4 aidés, 0 abîmés), `2,2,2` (0% → 72.7% ; 8 aidés, 0 abîmés), `2,3,1` (0% → 40% ; 4 aidés, 0 abîmés), `2,3,2` (0% → 36.4% ; 4 aidés, 0 abîmés), `3,4,2` (0% → 45.5% ; 5 aidés, 0 abîmés), `4,3,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `4,5,3` (0% → 25% ; 3 aidés, 0 abîmés), `5,4,4` (0% → 36.4% ; 4 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 54.5% ; 6 aidés, 0 abîmés), `6,7,5` (0% → 45.5% ; 5 aidés, 0 abîmés), `7,6,5` (0% → 36.4% ; 4 aidés, 0 abîmés), `7,7,5` (0% → 36.4% ; 4 aidés, 0 abîmés), `7,8,7` (0% → 45.5% ; 5 aidés, 0 abîmés), `8,7,6` (0% → 63.6% ; 7 aidés, 0 abîmés), `8,9,8` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,10,9` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,8,7` (0% → 27.3% ; 3 aidés, 0 abîmés), `9,8,8` (0% → 27.3% ; 3 aidés, 0 abîmés) | — |
| `per-frame(max)@200 · (b)` | `0,0,0` (0% → 90.9% ; 10 aidés, 0 abîmés), `0,1,0` (0% → 75% ; 9 aidés, 0 abîmés), `10,10,10` (0% → 33.3% ; 4 aidés, 0 abîmés), `10,10,8` (0% → 63.6% ; 7 aidés, 0 abîmés), `11,10,10` (0% → 54.5% ; 6 aidés, 0 abîmés), `11,10,8` (0% → 16.7% ; 1 aidés, 0 abîmés), `11,10,9` (0% → 72.7% ; 8 aidés, 0 abîmés), `11,11,11` (0% → 50% ; 3 aidés, 0 abîmés), `12,12,10` (0% → 66.7% ; 4 aidés, 0 abîmés), `12,12,12` (0% → 20% ; 1 aidés, 0 abîmés), `12,13,12` (0% → 71.4% ; 5 aidés, 0 abîmés), `13,13,11` (0% → 50% ; 3 aidés, 0 abîmés), `14,13,13` (0% → 66.7% ; 4 aidés, 0 abîmés), `14,14,12` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,14,14` (0% → 33.3% ; 2 aidés, 0 abîmés), `14,15,13` (0% → 40% ; 2 aidés, 0 abîmés), `14,15,14` (0% → 66.7% ; 4 aidés, 0 abîmés), `2,1,1` (0% → 72.7% ; 8 aidés, 0 abîmés), `2,2,0` (0% → 90.9% ; 10 aidés, 0 abîmés), `2,2,2` (0% → 90.9% ; 10 aidés, 0 abîmés), `2,3,1` (0% → 60% ; 6 aidés, 0 abîmés), `2,3,2` (0% → 54.5% ; 6 aidés, 0 abîmés), `3,4,2` (0% → 72.7% ; 8 aidés, 0 abîmés), `4,3,3` (0% → 81.8% ; 9 aidés, 0 abîmés), `4,5,3` (0% → 41.7% ; 5 aidés, 0 abîmés), `5,4,2` (0% → 42.9% ; 3 aidés, 0 abîmés), `5,4,4` (0% → 90.9% ; 10 aidés, 0 abîmés), `5,5,3` (0% → 63.6% ; 7 aidés, 0 abîmés), `5,6,5` (0% → 81.8% ; 9 aidés, 0 abîmés), `6,5,3` (0% → 100% ; 1 aidés, 0 abîmés), `6,5,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `6,7,5` (0% → 72.7% ; 8 aidés, 0 abîmés), `7,6,5` (0% → 81.8% ; 9 aidés, 0 abîmés), `7,7,5` (0% → 81.8% ; 9 aidés, 0 abîmés), `7,8,7` (0% → 72.7% ; 8 aidés, 0 abîmés), `8,6,5` (0% → 100% ; 1 aidés, 0 abîmés), `8,7,6` (0% → 81.8% ; 9 aidés, 0 abîmés), `8,9,8` (0% → 45.5% ; 5 aidés, 0 abîmés), `9,10,9` (0% → 36.4% ; 4 aidés, 0 abîmés), `9,8,7` (0% → 72.7% ; 8 aidés, 0 abîmés), `9,8,8` (0% → 72.7% ; 8 aidés, 0 abîmés) | — |
<!-- T8:run-complementaire:end -->
