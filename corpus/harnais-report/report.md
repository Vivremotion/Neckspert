# Recalibration du juge d'accords — harnais hors-ligne

- corpus : `/Users/cyril/Development/neckspert-play/corpus/triades` (105 prises, 426 accords jugés)
- arguments : `--click=subtract --profile=both` --pooling=per-frame --first-reading=200 --aggregation=median
- point de fonctionnement : TAR maximal avec FAR ≤ 2 % dans chaque relation (règle du spike) ;
  les événements hors du range du juge sont exclus de chaque dénominateur et comptés à part.
- preuves complètes par lecture : `scores.csv` (une ligne par prise × événement × fenêtre × paire du gril, par passe, colonne `pass`) — généré par le harnais, non committé.

## Profil mesuré

Un profil par réglage de son : mesuré sur les notes seules des prises `ancrer` de chaque guitare, et appliqué aux prises de la même guitare en chevalet DI seulement ; toutes les autres restent à la variante embarquée (voir `DEFAULT_VARIANT`).

- guitare `chevalet sec` — mesuré sur 37 notes seules, h1..h10 :

  `1.000, 0.835, 0.358, 0.314, 0.198, 0.116, 0.075, 0.032, 0.016, 0.017`


## Passe `default` — univers de production, la variante embarquée (production — voir `DEFAULT_VARIANT`)

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 39.1% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 28.1% | 1.6% | 1.6% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 50% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 46.5% | 1.4% | 0% | 1.4% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 68.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 11.1% | 1.6% | 1.6% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 82.8% | 1.6% | 0% | 1.6% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.2 | 0 | yes |
| di/melange/relier/chevalet sec | 0.25 | 0.01 | yes |
| di/plaque/ancrer/chevalet sec | 0.1 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.25 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 21.9% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 89.1% | 1.6% | 1.6% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 69% | 0% | 0% | 1.4% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 77.8% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 1.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 98.4% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0.01 | yes |
| di/melange/relier/chevalet sec | 0 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.1 | 0.02 | yes |
| di/plaque/relier/manche | 0.25 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0.05 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.1 | 0 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 50% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 81.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 63.4% | 0% | 0% | 1.4% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 79.4% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 25.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 75% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0.02 | yes |
| di/melange/relier/chevalet sec | 0.05 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0 | 0.02 | yes |
| di/plaque/relier/manche | 0.05 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.05 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0 | yes |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 59.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 82.8% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 57.7% | 1.4% | 0% | 1.4% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 77.8% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 42.9% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 75% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0.02 | yes |
| di/melange/relier/chevalet sec | 0.05 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.01 | yes |
| di/plaque/relier/manche | 0.05 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0 | yes |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 90.6% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 67.2% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 8.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 22.5% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 58.7% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 93.7% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 18.8% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.1 | 0 | yes |
| di/melange/relier/chevalet sec | 0.2 | 0.01 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.05 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.1 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.01 | yes |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Passe `measured` — univers de production, variante à profil mesuré — prises de la condition chevalet DI seulement

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 64 | 37.5% | 1.6% | 1.6% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 58.3% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.3 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.1 | 0.05 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 64 | 65.6% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 19.4% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.2 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.05 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 64 | 59.4% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 19.4% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.25 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 64 | 60.9% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.2 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | **rien ne décide** |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 64 | 89.1% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.1 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | **rien ne décide** |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Passe `wide` — univers élargi du spike (accord précédent + triades voisines), variante embarquée — colonnes de comparaison seulement, hors `scores.csv`

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 14.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 26.6% | 1.6% | 1.6% | 0% | 0% | 1.6% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 50% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 33.8% | 0% | 0% | 0% | 0% | 1.4% | 0 |
| di/plaque/relier/manche | 63 | 58.7% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 4.8% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 62.5% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/chevalet sec | 0.3 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.1 | 0.1 | yes |
| di/plaque/banc | 0.2 | 0.02 | yes |
| di/plaque/relier/manche | 0.3 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.02 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.01 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 6.3% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 65.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 73.2% | 0% | 0% | 1.4% | 0% | 1.4% | 0 |
| di/plaque/relier/manche | 63 | 69.8% | 1.6% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 89.1% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.3 | 0 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0 | 0.01 | yes |
| di/plaque/relier/manche | 0.3 | 0 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.1 | 0.02 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 28.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 73.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 59.2% | 0% | 0% | 0% | 0% | 1.4% | 0 |
| di/plaque/relier/manche | 63 | 77.8% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 23.8% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 65.6% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.25 | 0 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0 | 0.01 | yes |
| di/plaque/relier/manche | 0.2 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.05 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.1 | 0.02 | yes |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 46.9% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 75% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 39.4% | 0% | 0% | 0% | 0% | 1.4% | 0 |
| di/plaque/relier/manche | 63 | 77.8% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 42.9% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 65.6% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.2 | 0.02 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.02 | yes |
| di/plaque/relier/manche | 0.2 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.1 | 0.02 | yes |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 82.8% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 67.2% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 8.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 5.6% | 0% | 0% | 0% | 0% | 1.4% | 0 |
| di/plaque/relier/manche | 63 | 47.6% | 0% | 0% | 0% | 0% | 1.6% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 85.7% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 15.6% | 0% | 0% | 0% | 1.6% | 1.6% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0 | yes |
| di/melange/relier/chevalet sec | 0.2 | 0.01 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.15 | 0.05 | yes |
| di/plaque/relier/manche | 0.1 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0.02 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Première décision finale (production)

La production finalise une fenêtre dès qu'aucune meilleure lecture ne peut venir : le candidat décidé est attendu, ou la même décision tient trois lectures de suite, ou rien n'est décidé à 1000 ms, ou les lectures sont épuisées. Les tables ci-dessous agrègent les résultats première-finale au point de fonctionnement de chaque condition ; la table des causes dit pourquoi chaque fenêtre s'est finalisée — « fausses stables » est la part des fenêtres figées par la règle des trois lectures sur un mauvais candidat.

### Passe `default`

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 89.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 95.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 87.3% | 0% | 0% | 1.4% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 98.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 85.7% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 100% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0.01 | yes |
| di/melange/relier/chevalet sec | 0.15 | 0.1 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0 | 0.02 | yes |
| di/plaque/relier/manche | 0.1 | 0.01 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

| condition | attendues | fausses stables | rien | dernière |
| --- | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 89.1% | 0% | 10.9% | 0% |
| di/melange/relier/chevalet sec | 95.3% | 0% | 3.1% | 1.6% |
| di/plaque/ancrer/chevalet sec | 11.1% | 0% | 72.2% | 16.7% |
| di/plaque/banc | 87.3% | 1.4% | 11.3% | 0% |
| di/plaque/relier/manche | 98.4% | 1.6% | 0% | 0% |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 85.7% | 1.6% | 12.7% | 0% |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 100% | 0% | 0% | 0% |

### Passe `measured`

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 64 | 98.4% | 0% | 1.6% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.15 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.6 | 0.1 | yes |

| condition | attendues | fausses stables | rien | dernière |
| --- | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 98.4% | 1.6% | 0% | 0% |
| di/plaque/ancrer/chevalet sec | 11.1% | 0% | 61.1% | 27.8% |

### Passe `wide`

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 68.8% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/chevalet sec | 64 | 95.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 11.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 71 | 77.5% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/relier/manche | 63 | 90.5% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 77.8% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 95.3% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.35 | 0.02 | yes |
| di/melange/relier/chevalet sec | 0.15 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.02 | yes |
| di/plaque/relier/manche | 0.3 | 0.01 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.25 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.25 | 0 | yes |

| condition | attendues | fausses stables | rien | dernière |
| --- | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 68.8% | 1.6% | 25% | 4.7% |
| di/melange/relier/chevalet sec | 95.3% | 0% | 3.1% | 1.6% |
| di/plaque/ancrer/chevalet sec | 11.1% | 0% | 72.2% | 16.7% |
| di/plaque/banc | 77.5% | 0% | 22.5% | 0% |
| di/plaque/relier/manche | 90.5% | 1.6% | 7.9% | 0% |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 77.8% | 0% | 22.2% | 0% |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 95.3% | 1.6% | 1.6% | 1.6% |

## Conclusions

Cible par condition (fenêtre finale, au point de fonctionnement) : TAR ≥ 95 % et FAR ≤ 2 % par relation. Si la cible n'est pas atteinte, ce qui plafonne est lu dans les données : la part des non-décisions où l'accord attendu garde le meilleur score sous le seuil est le « sait et se tait » du corpus.

### Passe `default`

- **di/arpege/relier/manche** — cible manquée : TAR 90.6% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.1/0.
  « sait et se tait » : sur les 5 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 20% des cas — le profil plafonne, pas le candidat.
- **di/melange/relier/chevalet sec** — cible manquée : TAR 67.2% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.2/0.01.
  « sait et se tait » : sur les 20 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 80% des cas — le profil plafonne, pas le candidat.
- **di/plaque/ancrer/chevalet sec** — cible manquée : TAR 8.3% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.5/0.1.
  « sait et se tait » : sur les 33 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 69.7% des cas — le profil plafonne, pas le candidat.
- **di/plaque/banc** — cible manquée : TAR 22.5% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.05/0.05.
  « sait et se tait » : sur les 55 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 45.5% des cas — le profil plafonne, pas le candidat.
- **di/plaque/relier/manche** — cible manquée : TAR 58.7% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.05/0.05.
  « sait et se tait » : sur les 26 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 61.5% des cas — le profil plafonne, pas le candidat.
- **micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant** — cible manquée : TAR 93.7% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.1/0.01.
  « sait et se tait » : sur les 4 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 25% des cas — le profil plafonne, pas le candidat.
- **micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant** — cible manquée : TAR 18.8% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.2/0.01.
  « sait et se tait » : sur les 51 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 52.9% des cas — le profil plafonne, pas le candidat.

### Passe `measured`

- **di/melange/relier/chevalet sec** — cible manquée : TAR 89.1% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.1/0.05.
  « sait et se tait » : sur les 6 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 66.7% des cas — le profil plafonne, pas le candidat.
- **di/plaque/ancrer/chevalet sec** — cible manquée : TAR 0% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.9/0.1 — **rien ne décide**.
  « sait et se tait » : sur les 36 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 75% des cas — le profil plafonne, pas le candidat.

FAR structurellement nul pour les événements à repli direct — univers de production à candidat unique, l'axe de la marge y est sans objet, seul le TAR est informatif : di/plaque/banc (8 événements).

## Résumé

| passe | condition | accords | exclus | TAR (finale) | point |
| --- | --- | ---: | ---: | ---: | --- |
| default | di/arpege/relier/manche | 64 | 0 | 90.6% | 0.1/0 |
| default | di/melange/relier/chevalet sec | 64 | 0 | 67.2% | 0.2/0.01 |
| default | di/plaque/ancrer/chevalet sec | 36 | 0 | 8.3% | 0.5/0.1 |
| default | di/plaque/banc | 71 | 0 | 22.5% | 0.05/0.05 |
| default | di/plaque/relier/manche | 63 | 0 | 58.7% | 0.05/0.05 |
| default | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0 | 93.7% | 0.1/0.01 |
| default | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 0 | 18.8% | 0.2/0.01 |
| measured | di/melange/relier/chevalet sec | 64 | 0 | 89.1% | 0.1/0.05 |
| measured | di/plaque/ancrer/chevalet sec | 36 | 0 | — | 0.9/0.1 — **rien ne décide** |
| wide | di/arpege/relier/manche | 64 | 0 | 82.8% | 0.15/0 |
| wide | di/melange/relier/chevalet sec | 64 | 0 | 67.2% | 0.2/0.01 |
| wide | di/plaque/ancrer/chevalet sec | 36 | 0 | 8.3% | 0.5/0.1 |
| wide | di/plaque/banc | 71 | 0 | 5.6% | 0.15/0.05 |
| wide | di/plaque/relier/manche | 63 | 0 | 47.6% | 0.1/0.05 |
| wide | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0 | 85.7% | 0.15/0.02 |
| wide | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 0 | 15.6% | 0.2/0.02 |

## Comptage des exclus et des lectures absentes

- 426 accords jugés au total (événements `ok` de kind `chord` ; les tours sont délimités à chaque événement enregistré).
- passe `default` : 425 accords jugés au point de fonctionnement de la fenêtre finale, 0 exclus du dénominateur (hors du range 35–84 du juge), 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.
- passe `measured` : 100 accords jugés au point de fonctionnement de la fenêtre finale, 0 exclus du dénominateur (hors du range 35–84 du juge), 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.
- passe `wide` : 425 accords jugés au point de fonctionnement de la fenêtre finale, 0 exclus du dénominateur (hors du range 35–84 du juge), 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.