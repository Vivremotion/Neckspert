# Corpus synthétique : la matrice de notes seules, les accords superposés, les prises jumelles

Date : 2026-12-16. Décision d'auteur (conversation du 2026-12-16). Prépare le chantier 3
(#23, #16, #15, #14) ; s'appuie sur #40 (harnais et protocole,
`docs/superpowers/specs/2026-12-15-detection-tout-terrain-design.md`,
`docs/protocole-corpus-multi-instruments.md`).

## Intention et pourquoi

Le critère des 95 % de #40 se mesure sur des prises réelles : rien ne change pour #40. Mais
le chantier 3 étend l'espace des accords — tétrades, 9/11/13, altérations, drop 2 et drop 3,
accords ouverts et barrés — et la matrice des prises réelles explose avec lui :
famille × voicing × instrument × entrée × réglage de son. Personne ne l'enregistre, pas même
les produits étudiés dans la spec #40. Enregistrer toute cette matrice sur plusieurs guitares
est irréaliste par principe, et l'auteur n'a pas toujours tous ses instruments sous la main.

Décision : l'**actif durable** est la **matrice de notes seules** — toutes les cordes, toutes
les cases utiles — enregistrée par combinaison instrument × entrée × réglage de son, en
quelques minutes. Les accords de #23 se **synthétisent** par superposition de ces notes. Les
prises réelles restent **l'étalon** : elles calibrent les seuils et portent le critère des
95 %. Et l'**expérience jumelle** mesure le prix de l'approximation, pour que « bonne
approximation » soit un chiffre, pas une affirmation.

Le modèle, assumé, est celui de la bibliothèque de samples en MAO : on n'a pas l'orchestre
sous la main, alors on enregistre ce qui se compose, et on compose le reste.

## Pourquoi la superposition tient

- **DI électrique** : le capteur magnétique est linéaire, il n'y a ni pièce ni corps. L'accord
  *est* la somme des cordes, à l'attaque près. Des notes seules prises note par note en DI se
  superposent presque exactement.
- **Folk et micro** : le corps de l'instrument et la pièce sont linéaires eux aussi, et ils
  sont captés dans chaque note seule — la superposition les conserve. Ce qui se perd, ce sont
  les interactions de main (quelle corde est étouffée par quel doigt pendant que l'autre
  sonne) : c'est le rôle de la variante étouffée, en bornes.
- **Ce qui ne se modélise pas tout seul** : un plaqué superposé donne N attaques simultanées
  et propres, régime qui n'existe pas en jeu. Le synthétiseur le corrige : strum décalé,
  jitter de timing, vélocité variable — les bruits d'attaque sont dans les samples mêmes.

## Conception

### La matrice de notes seules

- Par **combinaison** du protocole (§ 4), dans la **même session** que les 3 prises, mêmes
  réglages, gain réel : toutes les cordes, toutes les cases utiles, jouées seules. Quelques
  minutes par combinaison.
- Une pierre deux coups : le **profil harmonique complet** (au-delà des fondamentales seules
  d'`ancrer`, qui ne couvrent que sol, si, mi) et la **matière première** des accords
  synthétiques de #23.
- Les notes de la matrice partagent la session des prises pour une raison ferme : le profil
  ne se transfère pas d'un réglage de son à l'autre, et les conditions micro (pièce, gain,
  position) font partie du signal. Une matrice enregistrée ailleurs n'est celle d'aucune
  combinaison.

### Le synthétiseur

- **Superposition de formes d'onde** : les prises sont prises séparément, leurs phases sont
  indépendantes — c'est fidèle à ce que font des cordes pincées ensemble. Le juge décompose
  des spectres de puissance, linéaires dans ce régime.
- **Strum décalé** : attaques étalées comme un jeu réel, avec **jitter aléatoire** de timing
  (ordre de ± 10–20 ms) et **vélocité variable** dont la distribution est **mesurée sur les
  prises réelles**, pas inventée. Sans ça, le corpus synthétique est trop propre et un seuil
  calibré dessus ne transfère pas.
- **Variantes de style** : plaqué, arpégé, étouffé — les mêmes styles que le protocole, pour
  que les conditions se comparent.
- **Sortie au format corpus** (json + wav, conventions de nommage du protocole), avec la
  condition étiquetée synthétique (`style` suffixé `synth`, par ex. `plaque-synth`). Le
  harnais la relit sans changement : le synthétiseur produit des prises, pas un chemin à part.

### L'expérience jumelle

- Quelques prises réelles du protocole gagnent une **jumelle synthétisée** : mêmes voicings,
  mêmes événements attendus, même combinaison, accords reconstruits depuis la matrice de
  notes de la même session.
- Le harnais mesure l'écart TAR/FAR entre prise et jumelle. Lecture :

  | Écart jumeaux | Conclusion |
  | --- | --- |
  | < 2 points | La synthèse est validée comme instrument de mesure ; #23 s'étend dessus avec confiance |
  | 2–5 points | Utilisable ; chaque résultat synthétique se rapporte avec sa barre d'erreur |
  | > 5 points | La synthèse sert au diagnostic (exploration de l'espace des confusions), pas au verdict — et l'écart dit où le modèle physique manque |

- L'expérience se rejoue à chaque nouvelle combinaison : c'est le ticket d'entrée de la
  synthèse pour cet instrument, pas un contrôle unique.

### Les règles d'honnêteté (reprises de la spec #40)

- Les résultats `synth` sont **étiquetés à part** dans le rapport, **jamais comptés dans le
  dénominateur** des 95 %. Même règle que pour les exclusions de range.
- Les **seuils et points de fonctionnement se calibrent sur les prises réelles** ; la
  synthèse étend la couverture, jamais l'étalon. Le retour arrière du protocole (une
  condition qui rate sa cible gagne une vraie prise qui isole l'axe manquant) reste la voie
  du verdict — la synthèse sert d'abord à *trouver* l'axe manquant sans session d'enregistrement.
- **Pas de bibliothèque commerciale de samples** : une bibliothèque MAO est studio, micro
  serré, traitée — exactement la mauvaise distribution pour une app dont la mission inclut le
  micro de téléphone et le folk à la maison. Les samples viennent des instruments de
  l'auteur, pris par lui, par combinaison.

## Non-objectifs et anti-objectifs

- Ne remplace **aucune** prise du protocole #40 ; les 3 prises par combinaison et la règle de
  retour arrière restent inchangées.
- Pas de modélisation des non-linéarités de la chaîne d'enregistrement (compression, clipping)
  : le régime de jeu normal en est loin, et l'expérience jumelle dira si on a eu tort.
- Hors périmètre : accords libres (hors candidats), capteur hexaphonique, range grave (#13).

## Ce qui reste au builder

- Le jitter exact, la distribution de vélocité (mesurée sur les prises réelles), le
  découpage des notes de la matrice (détection d'attaque ? bornes manuelles ?), la forme du
  json de la matrice — validés par l'expérience jumelle.
- Le synthétiseur vit dans `scripts/corpus/` à côté du harnais, dont il importe le format et
  le chargement de prises. Il s'écrit **après la fusion des pistes A et B** : il en dépend
  pour lire les prises et mesurer les jumelles.
- Le protocole (`docs/protocole-corpus-multi-instruments.md`) gagnera une section : la prise
  « matrice de notes » s'ajoute aux 3 prises par combinaison, même session, même tableau.
