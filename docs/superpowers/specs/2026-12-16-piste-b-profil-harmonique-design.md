# Piste B refondue : dérivation offline de la forme, calibration révocable, travail du juge

Date : 2026-12-16. Issue : #40 (« Détection : reconnaître ce qui est joué, quelle que soit la guitare et l'interface »). Amend la piste B du spec [2026-12-15-detection-tout-terrain-design](2026-12-15-detection-tout-terrain-design.md) — l'intention, le juge strict et les anti-objectifs du spec parent restent intacts ; ce document remplace sa section « Piste B » et y ajoute le travail du juge.

## Intention et pourquoi

Le harnais de la piste A (fusionné dans main, `corpus/harnais-report/report.md`) a montré que le profil mesuré **déplace le point de fonctionnement sans délivrer dans les fenêtres de décision** : à la « fenêtre finale » du harnais, `di/melange/relier/chevalet sec` passe de 71,9 % à 89,1 % TAR — mais la fenêtre finale est la lecture d'une prise entière, **pas une décision que la production prend jamais** (le juge lit de 250 ms à 2000 ms après l'attaque). Aux fenêtres de production, le profil mesuré gagne une lecture (250 ms, melange : 28 → 47 %) et perd ailleurs (melange 500 ms : 44 → 13 % ; ancrer 500–2000 ms : 33 → 0 %). Le tableau honnête, à point de fonctionnement par fenêtre, FAR ≤ 2 % :

| condition | passe | 250 ms | 500 ms | 1000 ms | 2000 ms | finale (hors production) |
|---|---|---:|---:|---:|---:|---:|
| melange | 1/h | 28,1 % | 43,8 % | 18,8 % | 18,8 % | 71,9 % |
| melange | mesuré | 46,9 % | 12,5 % | 7,8 % | 7,8 % | 89,1 % |
| ancrer | 1/h | 50 % | 33,3 % | 33,3 % | 33,3 % | 8,3 % |
| ancrer | mesuré | 47,2 % | 0 % | 0 % | 0 % | 16,7 % |

Le spike de faisabilité (scripts jetables non commités, `.worktrees/plan-40-harnais/scripts/corpus/spike-window/`, réplique du harnais validée contre le rapport) a tranché trois questions :

1. **La fenêtre de mesure ne compte pas.** Les profils mesurés sur attaque+250 ms, attaque+500 ms et attaque+0,3 s sont identiques à 0,005 : le spectre à pic retenu sature dans les 250 premières ms d'une note seule. Toute mesure en app plausible donne le même profil.
2. **La forme a une marge réelle — hors ligne.** Une ascension coordonnée sur h1…h10 atteint ~44 % de TAR moyen 250–2000 ms (contre 27–37 % en 1/h, 15–12 % en mesuré), FAR ≤ 2 %. Les deux points de départ convergent vers le même diagnostic : **le profil mesuré porte trop de fondamentale pour les fenêtres courtes** (h1 ×0,71, h4 ×0,71 depuis le mesuré ; h2 ×2, h9 ×2 depuis 1/h). Mais ils convergent vers des formes finales *différentes* à scores proches : la forme exacte n'est pas épinglée.
3. **La forme optimale pour les fenêtres de décision sacrifie la fenêtre finale** (ancrer : 89 → 5,6 %) et l'ajustement porte sur ~100 événements avec 158 candidats essayés : borne surajustée, pas un livrable.

Décisions d'auteur (conversation du 2026-12-16) :

- **La calibration n'existe que si elle gagne des résultats.** « Exister parce que c'est l'objet de la piste » n'est pas une raison. La dérivation de forme est offline ; la calibration en app est conditionnelle et révocable, avec un critère de suppression écrit (voir B2).
- **Le travail du juge est nécessaire et complémentaire** de la forme : le peak-hold fige les bins de l'attaque dans toutes les lectures (`pool`/`maxPool`, `NnlsChordVerifier.ts:245-252`) — l'oreille pondère l'attaque, le juge la fige. Les deux plafonds sont distincts, les deux chantiers se valident dans le même harnais.
- Un compresseur en amont est écarté : il déplacerait le problème en créant une distorsion nouvelle que le peigne doit absorber, et rendrait le profil dépendant d'un réglage de plus.
- Le juge reste **strict et inchangé dans sa règle** : meilleur candidat ≥ seuil ET devant le suivant d'au moins la marge, sinon « rien ». Pas de crédit partiel, pas de tolérance de renversement ni d'octave.

## Approches considérées

1. **Calibration en app qui ajuste la forme sur des accords joués** (le « scores-in-windows » littéral). Rejetée : ajuster la forme exige des accords étiquetés ; la poignée d'accords d'un run de calibration est le régime petit-n où l'ajustement est du bruit, la calibration s'allonge, et l'arbitrage fenêtres courtes / fenêtre finale serait décidé par la variance d'un run. C'est l'indulgence par un autre chemin : décider sur du bruit.
2. **Le spec tel qu'écrit** (mesure notes seules, point de fonctionnement global, gap déclaré). Rejeté comme voie principale : le tableau ci-dessus montre que le profil mesuré seul ne délivre pas aux fenêtres de production — on livrerait une calibration sans bénéfice démontré, contraire à la décision d'auteur.
3. **Dérivation offline d'abord, calibration conditionnelle, travail du juge en parallèle** (choisi). La forme se dérive là où les données sont ; la calibration ne se construit que si la composante par instrument prouve qu'elle porte quelque chose ; le juge attaque son propre plafond.

## Conception

Deux volets : **B1** (offline, harnais) livre des constantes pour la production ; **B2** (calibration en app) n'est construit que si la porte de B1 passe. Le travail du juge traverse les deux.

### B1 — Dérivation offline (la forme et le pool, dans le harnais)

Tout se joue dans le harnais de la piste A (`scripts/corpus/`, sur main), rejouant le juge de production sur `corpus/triades`. Les cibles restent celles du spec parent : **TAR ≥ 95 %, FAR ≤ 2 % par relation, par condition, aux fenêtres de décision** (250–2000 ms). La « fenêtre finale » du harnais se rapporte à part, comme un coût mesuré, jamais comme une cible.

- **Forme** : dériver la correction qui fait délivrer le gabarit aux fenêtres de décision, sous trois décompositions comparées à preuves égales : (a) profil constant (aucune calibration), (b) profil mesuré × transformée fixe commune, (c) profil mesuré seul (référence du harnais actuel). Méthode : ascension coordonnée, plusieurs graines (1/h et mesuré), plus de passes que le spike, et un garde-fou surajustement (validation par prises tenues à l'écart, rapportées). Les scripts du spike servent de point de départ et sont repris proprement (commités, nettoyés) dans le plan.
- **Arbitrage écrit** : la forme optimale aux fenêtres courtes coûte à la fenêtre longue (ancrer : 89 → 5,6 % chez l'oracle). Le rapport doit chiffrer l'arbitrage fenêtre par fenêtre et le dire ; le choix final favorise les fenêtres de décision (la pédagogie juge en ≤ 500 ms un plaqué, un temps à 120 bpm) mais un profil qui annule les lectures longues est un échec, pas une victoire.
- **Interaction juge/forme** : toute politique de pool nouvelle change la forme optimale. Ordre : dérivation sur le pool actuel, puis re-dérivation après tout changement de pool ; le harnais rend les deux passes bon marché. Le rapport final donne la forme au pool retenu.
- **Seuils et marges** : le point de fonctionnement reste calé hors ligne (balayage de A), jamais relâché à l'exécution. Les lectures de production vont de 250 à 2000 ms et le balayage montre des points différents par fenêtre — comment des constantes par fenêtre atteignent le juge de production (constantes par `windowMs`, interpolation, ou point global contraint) est au builder, contrainte posée : des constantes dérivées offline, aucune décision de seuil prise au vol.
- **Honnêteté** : les devoirs du rapport (conclusions générées des données, « sait et se tait », exclus, lectures absentes) s'appliquent aux nouvelles passes.

### Le travail du juge (src/, TDD)

Le second plafond est dans la politique de lecture : le peak-hold retient le plus brillant de l'attaque et du tenue, jamais leur compromis. Candidats à mesurer dans le harnais avant tout changement de production : moyenne pondérée des trames, décroissance ou exclusion des premières trames après l'attaque, max restreint. Le changement ne touche que la fabrication du spectre poolé (`pool` et ses entrées), pas la règle de décision. Un changement retenu entre en production avec ses constantes de forme et de seuil re-dérivées (voir interaction ci-dessus), les fixtures gelées (`realChords.spec.ts`, `realAttacks.spec.ts`) ne changent pas de verdict sans décision explicite.

### B2 — La calibration en app (conditionnelle, révocable)

**Porte d'entrée** : B1 montre, sur le corpus multi-instruments de C (ou, à défaut, sur le corpus actuel avec un argument de stabilité que le rapport assume), que (b) profil mesuré × transformée bat (a) profil constant **par condition**. Sinon B2 n'est pas construit.

**Critère de suppression** (écrit dès maintenant) : si, aux prises de C, le profil constant égale le profil mesuré × transformée par condition, la calibration est supprimée — la mesure par instrument ne porte rien au-delà du constant.

Si la porte passe : la calibration de latence devient aussi calibration de timbre, sur le modèle éprouvé — quelques notes seules (4–8, cordes sol/si/mi), courtes ou tenues (la mesure sature, peu importe), donnent le profil brut ; le juge l'utilise multiplié par la transformée commune. Stockage : un profil par entrée (`Settings`, même esprit que `latency` par capteur), avec date et libellé ; migration Dexie, ports et adaptateurs dans les conventions du dépôt (TDD, `*.spec.ts` colocalisés). Le banc `/diagnostic` journalise le profil utilisé avec chaque prise, pour que C rejoue exactement. Décision stricte inchangée : la calibration ne touche jamais au seuil ni à la marge à l'exécution.

## Non-objectifs et anti-objectifs

- Hérités du spec parent, inchangés : pas de crédit partiel, pas de jugement indulgent, pas de contenu simplifié pour arranger le détecteur ; range grave du juge (issue #13), septièmes et au-delà des triades, accords libres hors candidats, bibliothèque de guitares nommées.
- Ajoutés : pas d'ajustement de forme en app ; la « fenêtre finale » du harnais n'est pas une cible de production ; B2 sans la porte de B1.
- Optimiser les cibles en relâchant le jugement reste l'anti-objectif.

## Ce qui reste au builder

- La paramétrisation exacte de la transformée (diagonale de 10 multiplicateurs ou forme générale) et la méthode d'ascension (grille, passes, graines), avec le garde-fou surajustement.
- Les candidats de politique de pool et leur critère d'acceptation ; la manière dont des constantes de seuil par fenêtre atteignent le juge de production.
- La reprise propre des scripts du spike (commités, nettoyés) et l'extension du rapport du harnais aux nouvelles passes.
- La forme exacte du stockage du profil et de sa journalisation (migration Dexie, ports), dans les conventions du dépôt — seulement si la porte de B2 passe.
