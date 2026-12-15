# Protocole d'enregistrement du corpus multi-instruments

Ce protocole précise la **Piste C** de la spécification
(`docs/superpowers/specs/2026-12-15-detection-tout-terrain-design.md`) : quelles prises
enregistrer, comment, sous quels noms, et comment elles sont mesurées. Il est écrit pour
être rejoué tel quel par n'importe quel auteur.

## 1. La matrice élaguée — 3 prises par combinaison

Chaque **combinaison instrument × entrée × réglage de son** (une ligne du tableau § 4)
produit exactement **3 prises** :

1. **`ancrer` plaqué** — le profil harmonique se mesure sur les fondamentales seules de
   cette prise, et ses accords isolés nourrissent le juge. Un profil **ne se transfère pas**
   d'un réglage de son à l'autre : chaque combinaison a le sien.
2. **`relier` plaqué** — l'accord précédent qui sonne encore : le cas réel du changement
   d'accord en bloc.
3. **`relier` arpégé** — la fenêtre ouverte sur cette chaîne d'entrée : les notes se
   succèdent, l'accord se construit dans le temps.

`mélangé` est **abandonné** comme condition : aucun signal ni jugement nouveau ne sortait
de ses prises dans le harnais existant.

## 2. La règle de retour arrière

Une condition qui **rate sa cible** (voir § 6) gagne **une prise supplémentaire qui isole
l'axe manquant**. Exemple : si les arpèges ratent sur les fondamentales seules alors qu'ils
passent sur l'accord précédent, on ajoute **`ancrer` arpégé** (que le jeu libre permet) pour
cette combinaison. On ajoute une prise par axe incriminé, pas une couverture par la peur :
le reste de la matrice ne bouge pas.

## 3. Les règles d'enregistrement

- **Prise et export par la page `/diagnostic`**, qui industrialise déjà l'enregistrement,
  la détection à chaud et l'export au format corpus (json + wav ; et notes.csv si la page
  les produit).
- **Casque obligatoire aux prises micro** : l'application demande déjà le casque quand le
  clic saigne dans le micro (`Settings.clickBleed`). Ne jamais forcer ce garde-fou.
- **Micro intégré** (ordinateur, téléphone) : au **gain réel de la machine**, tel que le
  système le règle par défaut — pas de gain poussé à la main pour « arranger » le signal.
- Les niveaux restent ceux du jeu naturel ; aucun réglage destiné à faciliter la détection
  (anti-objectif : réussir les 95 % en relâchant le jugement).

## 4. Tableau des combinaisons

Nommage : **même convention que le corpus existant** —
`<script>_<triade>_<style>_<entrée>_<date-heure>`, ex. `ancrer_A_plaque_di_20261007-143441`
(json, wav ; et notes.csv si la page les produit). La valeur `entrée` vient du tableau
(`di`, `micro`…).

| # | Instrument (nom lisible, champ `guitar` du JSON) | Entrée | Réglage de son | Statut |
| --- | --- | --- | --- | --- |
| 1 | Telecaster — micro chevalet, aucun effet, son sec | di | micro chevalet, tonalité 10 | ☐ 3 prises (exemple rempli) |
| 2 | ‹ guitare électrique 1 — nom lisible › | di | ‹ position de micro ›, tonalité 10 | ☐ à faire |
| 3 | ‹ guitare électrique 1 — nom lisible › | di | ‹ même micro ou autre ›, tonalité ‹ réduite, ex. 5 › | ☐ à faire |
| 4 | ‹ guitare électrique 2 — nom lisible › | di | ‹ position de micro ›, tonalité 10 | ☐ à faire |
| 5 | ‹ guitare électrique 2 — nom lisible › | micro | ‹ amplification ou prise son › | ☐ si possible |
| 6 | ‹ guitare folk — nom lisible › | di | ‹ capteur › | ☐ à faire |
| 7 | ‹ guitare folk — nom lisible › | micro | ‹ micro de pièce › | ☐ si possible |
| 8 | ‹ guitare au choix › | micro | micro intégré de l'ordinateur, gain réel | ☐ à faire |
| 9 | ‹ guitare au choix › | micro | micro intégré du téléphone, gain réel (si possible) | ☐ si possible |

Le nom dans `guitar` décrit la combinaison réelle (instrument + micro + réglage) — il
n'est **jamais vide ni « — »** pour une vraie guitare : c'est la clé qui sépare les
conditions dans le rapport du harnais. L'ordre des prises commence par ce qui coûte le
moins à l'auteur (sa guitare électrique, plusieurs réglages), puis folk, puis micro intégré.

## 5. Ce que le JSON de chaque prise doit porter

Le harnais lit ces champs dans le JSON exporté par `/diagnostic` :

- `input.kind` (`di`, `micro`…) et `input.sampleRate` — l'entrée et sa fréquence
  d'échantillonnage réelle ;
- `guitar` — le nom lisible de la combinaison (§ 4) ; jamais vide ni « — » ;
- `script` (`ancrer`, `relier`…) et `style` (`plaque`, `arpege`…) — ils entrent dans le
  nom de fichier et dans la condition mesurée ;
- `events` — les événements, avec les accords attendus marqués `ok` ; le harnais ne juge
  que les événements `ok` de chaque prise.

## 6. La mesure des prises

Les prises passent le **harnais de la Piste A**, depuis la racine du dépôt :

```
node --experimental-transform-types scripts/corpus/evaluate.ts <corpusDir> <outDir> --profile=both
```

Le critère d'acceptation est **par condition** (entrée × style × script × instrument) :
**TAR ≥ 95 % et FAR ≤ 2 % par relation**. Jamais un total groupé : un total masquerait une
condition en échec. Pour référence, la mesure du corpus actuel atteint 100 % TAR au point de
fonctionnement 0,15/0,02 sur les prises chevalet-DI à profil mesuré
(`corpus/harnais-report/report.md`), mais **à la fenêtre finale seulement** — la lecture
d'une prise entière, pas une décision en conditions de jeu. Aux fenêtres de décision
(250 ms à 2 s), cette même passe plafonne à 26–47 % TAR (0–47 % toutes conditions
chevalet-DI confondues), dans la même bande que le profil 1/h (22–50 %) : le profil mesuré
ne bat pas durablement le 1/h et n'approche pas la cible. Le point de fonctionnement bouge
matériellement avec le profil mesuré — c'est ce que la piste B (calibration) surveille pour
décider de le faire croître — mais sur ces preuves il bouge sans délivrer dans les fenêtres
de décision. Ce sont ces chiffres, fenêtre par fenêtre, que les nouvelles prises doivent
battre. Toute condition en échec déclenche la règle de retour arrière (§ 2), puis une
nouvelle mesure de cette seule condition.
