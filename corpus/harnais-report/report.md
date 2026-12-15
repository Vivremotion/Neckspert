# Recalibration du juge d'accords — harnais hors-ligne

- corpus : `/Users/cyril/Development/neckspert-play/corpus/triades` (105 prises, 426 accords jugés)
- arguments : `--click=subtract --profile=both`
- point de fonctionnement : TAR maximal avec FAR ≤ 2 % dans chaque relation (règle du spike) ;
  les événements hors du range du juge sont exclus de chaque dénominateur et comptés à part.
- preuves complètes par lecture : `scores.csv` (une ligne par prise × événement × fenêtre × paire du gril, par passe, colonne `pass`) — généré par le harnais, non committé.

## Profil mesuré

Un profil par réglage de son : mesuré sur les notes seules des prises `ancrer` de chaque guitare, et appliqué aux prises de la même guitare en chevalet DI seulement ; toutes les autres restent au profil 1/h.

- guitare `chevalet sec` — mesuré sur 37 notes seules, h1..h10 :

  `1.000, 0.835, 0.358, 0.314, 0.198, 0.116, 0.075, 0.032, 0.016, 0.017`


## Passe `default` — univers de production, variante 1/h

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 20.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 42.9% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 28% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 50% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 23.1% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 96.8% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 98.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.25 | 0.01 | yes |
| di/melange/relier/ | 0.25 | 0 | yes |
| di/melange/relier/chevalet sec | 0.35 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.1 | 0.1 | yes |
| di/plaque/banc | 0.15 | 0.1 | yes |
| di/plaque/relier/manche | 0.15 | 0 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 12.5% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 57.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 44% | 2% | 2% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 33.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 20.5% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 65.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 40.6% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.3 | 0.02 | yes |
| di/melange/relier/ | 0.1 | 0.01 | yes |
| di/melange/relier/chevalet sec | 0.15 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
| di/plaque/banc | 0.15 | 0.1 | yes |
| di/plaque/relier/manche | 0.05 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 45.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 22% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 33.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 20.5% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 65.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 25.4% | 0% | 0% | 1.6% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 50% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.2 | 0.01 | yes |
| di/melange/relier/ | 0.9 | 0.1 | **rien ne décide** |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
| di/plaque/banc | 0.15 | 0.1 | yes |
| di/plaque/relier/manche | 0.1 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.01 | yes |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 45.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 22% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 33.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 20.5% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 65.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 25.4% | 0% | 0% | 1.6% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 48.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.2 | 0.01 | yes |
| di/melange/relier/ | 0.9 | 0.1 | **rien ne décide** |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
| di/plaque/banc | 0.15 | 0.1 | yes |
| di/plaque/relier/manche | 0.1 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.01 | yes |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 85.9% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 92% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 8.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 43.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 61.9% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 85.7% | 0% | 1.6% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 31.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | **rien ne décide** |
| di/melange/relier/chevalet sec | 0.1 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.05 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.01 | yes |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Passe `measured` — univers de production, variante à profil mesuré — prises de la condition chevalet DI seulement

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 46% | 2% | 2% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 47.2% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.3 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.2 | 0.1 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 26% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.4 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | **rien ne décide** |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 38% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.35 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | **rien ne décide** |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 38% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.35 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | **rien ne décide** |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 100% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 16.7% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.15 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Passe `wide` — univers élargi du spike (accord précédent + triades voisines), variante 1/h — colonnes de comparaison seulement, hors `scores.csv`

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 6.3% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/ | 14 | 35.7% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 28% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 47.2% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 30.8% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 77.8% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 48.4% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.2 | 0.05 | yes |
| di/melange/relier/chevalet sec | 0.35 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.1 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.35 | 0 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.35 | 0.01 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 9.4% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/ | 14 | 35.7% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 26% | 0% | 0% | 0% | 0% | 2% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 33.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 25.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 55.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 29.7% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.15 | 0.05 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.3 | 0.01 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | **rien ne décide** |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 31.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 26% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 33.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 25.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 55.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 20.6% | 0% | 0% | 1.6% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 26.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | **rien ne décide** |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.3 | 0.01 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0.02 | yes |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 31.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 26% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 33.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 25.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 55.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 20.6% | 0% | 0% | 1.6% | 1.6% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 26.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | **rien ne décide** |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.3 | 0.01 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.01 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0.02 | yes |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 73.4% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 86% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 8.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 33.3% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 50.8% | 1.6% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 54% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 23.4% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.25 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | **rien ne décide** |
| di/melange/relier/chevalet sec | 0.1 | 0.01 | yes |
| di/plaque/ancrer/chevalet sec | 0.5 | 0.1 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.25 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.3 | 0.02 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Conclusions

Cible par condition (fenêtre finale, au point de fonctionnement) : TAR ≥ 95 % et FAR ≤ 2 % par relation. Si la cible n'est pas atteinte, ce qui plafonne est lu dans les données : la part des non-décisions où l'accord attendu garde le meilleur score sous le seuil est le « sait et se tait » du corpus.

### Passe `default`

- **di/arpege/relier/manche** — cible manquée : TAR 85.9% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.15/0.
  « sait et se tait » : sur les 8 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 37.5% des cas — le profil plafonne, pas le candidat.
- **di/melange/relier/** — cible manquée : TAR 0% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.9/0.1 — **rien ne décide**.
  « sait et se tait » : sur les 14 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 57.1% des cas — le profil plafonne, pas le candidat.
  Condition d'artefact de métadonnées (champ guitare vide) : en attente d'investigation, pas une condition sonore.
- **di/melange/relier/chevalet sec** — cible manquée : TAR 92% (cible ≥ 95 %), pire FAR 2% (cible ≤ 2 % par relation), point 0.1/0.
  « sait et se tait » : sur les 3 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 66.7% des cas — le profil plafonne, pas le candidat.
- **di/plaque/ancrer/chevalet sec** — cible manquée : TAR 8.3% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.5/0.1.
  « sait et se tait » : sur les 33 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 78.8% des cas — le profil plafonne, pas le candidat.
- **di/plaque/banc** — cible manquée : TAR 43.6% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.05/0.05.
  « sait et se tait » : sur les 22 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 45.5% des cas — le profil plafonne, pas le candidat.
- **di/plaque/relier/manche** — cible manquée : TAR 61.9% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.05/0.05.
  « sait et se tait » : sur les 24 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 50% des cas — le profil plafonne, pas le candidat.
- **micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant** — cible manquée : TAR 85.7% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.2/0.02.
  « sait et se tait » : sur les 8 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 37.5% des cas — le profil plafonne, pas le candidat.
- **micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant** — cible manquée : TAR 31.3% (cible ≥ 95 %), pire FAR 1.6% (cible ≤ 2 % par relation), point 0.2/0.01.
  « sait et se tait » : sur les 43 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 44.2% des cas — le profil plafonne, pas le candidat.

### Passe `measured`

- **di/melange/relier/chevalet sec** — cible atteinte : TAR 100% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.15/0.02.
- **di/plaque/ancrer/chevalet sec** — cible manquée : TAR 16.7% (cible ≥ 95 %), pire FAR 0% (cible ≤ 2 % par relation), point 0.5/0.1.
  « sait et se tait » : sur les 30 non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans 70% des cas — le profil plafonne, pas le candidat.

FAR structurellement nul pour les événements à repli direct — univers de production à candidat unique, l'axe de la marge y est sans objet, seul le TAR est informatif : di/plaque/banc (8 événements).

## Résumé

| passe | condition | accords | exclus | TAR (finale) | point |
| --- | --- | ---: | ---: | ---: | --- |
| default | di/arpege/relier/manche | 64 | 0 | 85.9% | 0.15/0 |
| default | di/melange/relier/ | 14 | 0 | — | 0.9/0.1 — **rien ne décide** |
| default | di/melange/relier/chevalet sec | 50 | 0 | 92% | 0.1/0 |
| default | di/plaque/ancrer/chevalet sec | 36 | 0 | 8.3% | 0.5/0.1 |
| default | di/plaque/banc | 71 | 32 | 43.6% | 0.05/0.05 |
| default | di/plaque/relier/manche | 63 | 0 | 61.9% | 0.05/0.05 |
| default | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0 | 85.7% | 0.2/0.02 |
| default | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 0 | 31.3% | 0.2/0.01 |
| measured | di/melange/relier/chevalet sec | 50 | 0 | 100% | 0.15/0.02 |
| measured | di/plaque/ancrer/chevalet sec | 36 | 0 | 16.7% | 0.5/0.1 |
| wide | di/arpege/relier/manche | 64 | 0 | 73.4% | 0.25/0 |
| wide | di/melange/relier/ | 14 | 0 | — | 0.9/0.1 — **rien ne décide** |
| wide | di/melange/relier/chevalet sec | 50 | 0 | 86% | 0.1/0.01 |
| wide | di/plaque/ancrer/chevalet sec | 36 | 0 | 8.3% | 0.5/0.1 |
| wide | di/plaque/banc | 71 | 32 | 33.3% | 0.05/0.05 |
| wide | di/plaque/relier/manche | 63 | 0 | 50.8% | 0.25/0.02 |
| wide | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0 | 54% | 0.3/0.02 |
| wide | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 0 | 23.4% | 0.2/0.02 |

## Comptage des exclus et des lectures absentes

- 426 accords jugés au total (événements `ok` de kind `chord` ; les tours sont délimités à chaque événement enregistré).
- passe `default` : 393 accords jugés au point de fonctionnement de la fenêtre finale, 32 exclus du dénominateur (hors du range 52–84 du juge), 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.
- passe `measured` : 86 accords jugés au point de fonctionnement de la fenêtre finale, 0 exclus du dénominateur (hors du range 52–84 du juge), 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.
- passe `wide` : 393 accords jugés au point de fonctionnement de la fenêtre finale, 32 exclus du dénominateur (hors du range 52–84 du juge), 1 sans aucune lecture : ancrer_Em_plaque_di_20261007-144546#7.