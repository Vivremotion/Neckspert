# Recalibration du juge d'accords — harnais hors-ligne

- corpus : `/Users/cyril/Development/neckspert-play/corpus/triades` (105 prises, 426 accords jugés)
- arguments : `--click=subtract --profile=both`
- point de fonctionnement : TAR maximal avec FAR ≤ 2 % dans chaque relation (règle du spike) ;
  les événements hors du range du juge sont exclus de chaque dénominateur et comptés à part.
- preuves complètes par lecture : `scores.csv` (une ligne par prise × événement × fenêtre × paire du gril, par passe, colonne `pass`) — généré par le harnais, non committé.

## Profil mesuré

Mesuré sur 37 notes seules des prises `ancrer` (condition chevalet DI, guitare chevalet sec), h1..h10 :

`1.000, 0.835, 0.358, 0.314, 0.198, 0.116, 0.075, 0.032, 0.016, 0.017`

La variante mesurée ne s'applique qu'aux prises de cette même condition ; toutes les autres restent au profil 1/h.

## Passe `default` — univers de production, variante 1/h

### 250 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 20.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 42.9% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 28% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 61.1% | 0% | 0% | 0% | 0% | 0% | 0 |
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
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.15 | 0 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 12.5% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 57.1% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 44% | 2% | 2% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 20.5% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 65.1% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 40.6% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.3 | 0.02 | yes |
| di/melange/relier/ | 0.1 | 0.01 | yes |
| di/melange/relier/chevalet sec | 0.15 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.35 | 0.1 | yes |
| di/plaque/banc | 0.15 | 0.1 | yes |
| di/plaque/relier/manche | 0.05 | 0.05 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 45.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 22% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 20.5% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 65.1% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 25.4% | 0% | 0% | 1.6% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 50% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.2 | 0.01 | yes |
| di/melange/relier/ | 0.9 | 0.1 | yes |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.35 | 0.1 | yes |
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
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 20.5% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 65.1% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 25.4% | 0% | 0% | 1.6% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 48.4% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.2 | 0.01 | yes |
| di/melange/relier/ | 0.9 | 0.1 | yes |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.35 | 0.1 | yes |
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
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 43.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 61.9% | 1.6% | 0% | 0% | 0% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 84.1% | 1.6% | 1.6% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 31.3% | 1.6% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.15 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.1 | yes |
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
| di/plaque/ancrer/chevalet sec | 36 | 50% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.3 | 0.02 | yes |
| di/plaque/ancrer/chevalet sec | 0.1 | 0.1 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 26% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.4 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 38% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.35 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | yes |

### 2000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 38% | 2% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 0.35 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.9 | 0.1 | yes |

### fenêtre finale

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/melange/relier/chevalet sec | 50 | 100% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 2.8% | 0% | 0% | 0% | 0% | 0% | 0 |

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
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.35 | 0.01 | yes |

### 500 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 9.4% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| di/melange/relier/ | 14 | 35.7% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 26% | 0% | 0% | 0% | 0% | 2% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 25.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 55.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 29.7% | 0% | 0% | 0% | 0% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.15 | 0.05 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0.05 | yes |
| di/plaque/ancrer/chevalet sec | 0.35 | 0.05 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.3 | 0.01 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.9 | 0.1 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

### 1000 ms

| condition | judged | TAR | FAR inversion | FAR octave | FAR quality | FAR previous | FAR other | excluded |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| di/arpege/relier/manche | 64 | 31.3% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/ | 14 | 0% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/melange/relier/chevalet sec | 50 | 26% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 25.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 55.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 20.6% | 0% | 0% | 1.6% | 0% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 26.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | yes |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.35 | 0.05 | yes |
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
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 25.6% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 55.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 20.6% | 0% | 0% | 1.6% | 1.6% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 26.6% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.4 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | yes |
| di/melange/relier/chevalet sec | 0.3 | 0 | yes |
| di/plaque/ancrer/chevalet sec | 0.35 | 0.05 | yes |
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
| di/plaque/ancrer/chevalet sec | 36 | 5.6% | 0% | 0% | 0% | 0% | 0% | 0 |
| di/plaque/banc | 39 | 33.3% | 0% | 0% | 0% | 0% | 0% | 32 |
| di/plaque/relier/manche | 63 | 50.8% | 1.6% | 0% | 0% | 1.6% | 0% | 0 |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 71.4% | 1.6% | 1.6% | 0% | 1.6% | 0% | 0 |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 23.4% | 0% | 0% | 0% | 1.6% | 0% | 0 |

| condition | threshold | margin | FAR ≤ 2 % in every relation |
| --- | ---: | ---: | ---: |
| di/arpege/relier/manche | 0.25 | 0 | yes |
| di/melange/relier/ | 0.9 | 0.1 | yes |
| di/melange/relier/chevalet sec | 0.1 | 0.01 | yes |
| di/plaque/ancrer/chevalet sec | 0.25 | 0.05 | yes |
| di/plaque/banc | 0.05 | 0.05 | yes |
| di/plaque/relier/manche | 0.25 | 0.02 | yes |
| micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |
| micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 0.2 | 0.02 | yes |

Lectures absentes (aucune attaque détectée dans le tour) : ancrer_Em_plaque_di_20261007-144546#7

## Résumé

| passe | condition | accords | exclus | TAR (finale) | point |
| --- | --- | ---: | ---: | ---: | --- |
| default | di/arpege/relier/manche | 64 | 0 | 85.9% | 0.15/0 |
| default | di/melange/relier/ | 14 | 0 | 0% | 0.9/0.1 |
| default | di/melange/relier/chevalet sec | 50 | 0 | 92% | 0.1/0 |
| default | di/plaque/ancrer/chevalet sec | 36 | 0 | 5.6% | 0.25/0.1 |
| default | di/plaque/banc | 71 | 32 | 43.6% | 0.05/0.05 |
| default | di/plaque/relier/manche | 63 | 0 | 61.9% | 0.05/0.05 |
| default | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0 | 84.1% | 0.2/0.02 |
| default | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 0 | 31.3% | 0.2/0.01 |
| measured | di/melange/relier/chevalet sec | 50 | 0 | 100% | 0.15/0.02 |
| measured | di/plaque/ancrer/chevalet sec | 36 | 0 | 2.8% | 0.5/0.1 |
| wide | di/arpege/relier/manche | 64 | 0 | 73.4% | 0.25/0 |
| wide | di/melange/relier/ | 14 | 0 | 0% | 0.9/0.1 |
| wide | di/melange/relier/chevalet sec | 50 | 0 | 86% | 0.1/0.01 |
| wide | di/plaque/ancrer/chevalet sec | 36 | 0 | 5.6% | 0.25/0.05 |
| wide | di/plaque/banc | 71 | 32 | 33.3% | 0.05/0.05 |
| wide | di/plaque/relier/manche | 63 | 0 | 50.8% | 0.25/0.02 |
| wide | micro/arpege/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 63 | 0 | 71.4% | 0.2/0.02 |
| wide | micro/plaque/relier/micro chevalet + aucun ampli ni effet + son acoustique ambiant | 64 | 0 | 23.4% | 0.2/0.02 |
