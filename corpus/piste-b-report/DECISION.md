# Décision de la piste B — porte T8 (décision de l'auteur, 2026-12-16)

Fait suite à : `report.md` (frontière T4, sélection du juge T7, run complémentaire T8), règle de
sélection du spec (marge prouvée par bootstrap par prise, puis parcimonie).

## Décision

- **Politique de rejet** : `per-frame` (jugement trame à trame, **agrégation médiane** des scores
  par accord), **première lecture 200 ms**. Élue avec la forme (b) mesurée : Δ 58,6 % [51,5 ; 65,5]
  vs la référence max@250 ; la variante avec porte d'harmonicité (58,8 %) est une égalité
  statistique — parcimonie → per-frame simple. L'agrégation `max` des scores de trames
  (proposition de l'auteur, mesurée) est **écartée** : régulièrement légèrement moins bonne que la
  médiane (35,1 vs 39,3 @250 ; 57,4 vs 58,8 @200), sans jamais dégénérer.
- **Forme de profil embarquée maintenant** : **(a) — profil constant dérivé**
  `1.410, 0.500, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035` (dérivation T4, objectif
  71,2 % moitié dérivation). Aucune entrée par instrument.
- **Constantes de seuil/marge** : celles du point global dérivé de la candidate retenue en
  configuration livrée — **per-frame@200 · (a) : seuil 0.4 / marge 0.1** (TAR 19,1 % au point
  global sur le corpus ; la valeur de (a) est aussi dans ses points par condition, cf. frontière
  T4 — melange 98,4 % etc.).
- **Cible quand la calibration (B2) existera** : per-frame@200 · **(b)**, transformée
  `[1.000, 1.001, 0.500, 1.988, 1.000, 0.500, 1.000, 1.000, 1.000, 1.000]` (T7), point global
  **0.25 / 0.1** (TAR 58,6 %). B2 reste à construire ; porte B2 actuelle (profils re-mesurés
  4–8 notes) : médiane 71 % vs (b) 86,1 % — la calibration devra faire mieux que ça.
- **Politiques conservées dans le code** : toutes les politiques mesurées restent des options du
  vérificateur (défaut de construction inchangé) — `median`, `flatness`, `flatness-median`,
  `per-frame` + `aggregation: 'median' | 'max'`, `flatness-per-frame`. L'industrialisation des
  tests sur vrai son (prévue par l'auteur) les réévaluera sur plus de données.
- **Alignement mesure ↔ app** : option `nothingFinalMs` à ajouter au vérificateur (additive,
  défaut = comportement actuel) — approuvée par l'auteur pour T9.

## Fixtures attendus à re-bénir (T9)

Le passage à `per-frame@200 · (a) · 0.4/0.1` change des verdicts figés. T9 liste empiriquement les
fixtures à verdict inversé (suite de tests rouges sur les fixtures gelées) et obtient le
**sign-off de l'auteur par verdict inversé** avant re-bénédiction. Les candidats attendus : les
fixtures de verdict du `NnlsChordVerifier` et de `replay` dont l'accord attendu se décide
différemment sous per-frame@200 — les constantes de production (`FIRST_READING_MS` → 200 ms,
profil (a), seuil/marge 0.4/0.1) changent la première lecture et le pool.

## Ce qui n'est pas adopté

- La transformée (b) en production (attend B2).
- L'agrégation `max` des scores de trames.
- La porte d'harmonicité en configuration livrée (égalité statistique avec per-frame simple ;
  conservée en option).
- `max@250` comme configuration de production.
