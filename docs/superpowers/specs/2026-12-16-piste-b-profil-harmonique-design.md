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
- Le juge reste **strict et inchangé dans sa règle** : meilleur candidat ≥ seuil ET devant le suivant d'au moins la marge, sinon « rien ». Pas de crédit partiel, pas de tolérance de renversement ni d'octave.

## Approches considérées

1. **Calibration en app qui ajuste la forme sur des accords joués** (le « scores-in-windows » littéral). Rejetée : ajuster la forme exige des accords étiquetés ; la poignée d'accords d'un run de calibration est le régime petit-n où l'ajustement est du bruit, la calibration s'allonge, et l'arbitrage fenêtres courtes / fenêtre finale serait décidé par la variance d'un run. C'est l'indulgence par un autre chemin : décider sur du bruit.
2. **Le spec tel qu'écrit** (mesure notes seules, point de fonctionnement global, gap déclaré). Rejeté comme voie principale : le tableau ci-dessus montre que le profil mesuré seul ne délivre pas aux fenêtres de production — on livrerait une calibration sans bénéfice démontré, contraire à la décision d'auteur.
3. **Dérivation offline d'abord, calibration conditionnelle, travail du juge en parallèle** (choisi). La forme se dérive là où les données sont ; la calibration ne se construit que si la composante par instrument prouve qu'elle porte quelque chose ; le juge attaque son propre plafond.

## Conception

Deux volets : **B1** (offline, harnais) livre des constantes pour la production ; **B2** (calibration en app) n'est construit que si la porte de B1 passe. Le travail du juge traverse les deux.

### B1 — Dérivation offline (la forme et le pool, dans le harnais)

Tout se joue dans le harnais de la piste A (`scripts/corpus/`, sur main), rejouant le juge de production sur `corpus/triades`. Les cibles restent celles du spec parent : **TAR ≥ 95 %, FAR ≤ 2 % par relation, par condition, aux fenêtres de décision** (250–2000 ms). La « fenêtre finale » du harnais se rapporte à part, comme un coût mesuré, jamais comme une cible.

- **Forme** : dériver la correction qui fait délivrer le gabarit aux fenêtres de décision, sous trois décompositions comparées à preuves égales : (a) profil constant — **le meilleur profil sans calibration que B1 sait dériver** (graine 1/h, graines d'ascension, tout ce qui ne dépend d'aucune mesure par instrument), pas le 1/h brut : la porte de B2 doit être un vrai test, pas passée d'avance ; (b) profil mesuré × transformée fixe commune ; (c) profil mesuré seul (référence du harnais actuel). Méthode : ascension coordonnée, plusieurs graines (1/h et mesuré), plus de passes que le spike, et un garde-fou surajustement (validation par prises tenues à l'écart, rapportées). Les scripts du spike servent de point de départ et sont repris proprement (commités, nettoyés) dans le plan. *(Appel du concepteur, du 2026-12-16, sur question du builder check.)*
- **Cible mesurée comme la production décide** : la production finalise une lecture dès qu'elle décide l'accord attendu, ou après 3 décisions stables consécutives (~350–450 ms), ou « rien » à 1000 ms (`NnlsChordVerifier.ts:224-227`) — la lecture de 2000 ms n'arrive presque jamais. La cible TAR ≥ 95 % et l'objectif de dérivation se mesurent donc sur la **première décision finale de production** par événement (le harnais l'ajoute comme résultat, avec sa fenêtre) ; la grille 250/500/1000/2000 ms reste en colonne de diagnostic. *(Appel du concepteur, vérifié dans le code, sur question du builder check.)*
- **Méthodologie de comparaison** : les écarts entre décompositions se lisent sur des tirages bootstrap par prise (intervalle à 95 %), pas sur des points bruts — à 36–64 événements par condition, 5 points de TAR valent 2–3 accords. Et quand la porte de B2 se lit, elle se lit **sous le régime de mesure en app** : le profil (b) est re-mesuré sur des sous-ensembles aléatoires de 4–8 notes passés dans le même `measureProfile`, pas seulement sur le profil médian des 37 notes — la porte teste ce que l'app peut mesurer. *(Appel du concepteur, sur questions du builder check.)*
- **Arbitrage court/long — choisi à la lecture, armé d'une expérience** : la dérivation rend plusieurs formes candidates ; le rapport présente pour chacune la frontière complète — TAR « première décision finale » par condition (la métrique de production), la grille 250/500/1000/2000 ms, la stabilité (part des événements figés par la règle des 3 lectures, part des décisions fausses stables), et la fenêtre finale (rapportée pour mémoire, jamais contraignante). Une ligne de repère à −5 points face à 1/h aide la lecture — c'est un repère, pas une contrainte. L'auteur choisit la forme livrée à ce point de décision ; toute re-dérivation (après un changement de pool) y retourne. *(Décision d'auteur du 2026-12-16 : le plancher dur proposé d'abord est rétrogradé en repère, sa valeur arbitraire.)*
- **Frontière court/long — l'hypothèse d'auteur à confronter** : intuition à tester — une forme ajustée sur les premières lectures (le régime transitoire) perd en stabilité quand le peak-hold laisse le tenue reprendre des bins (une lecture longue est le spectre cumulé de 250 ms ⊕ les maxima ultérieurs, jamais « le son devenu stable »), et un plancher long dégraderait plus l'avantage court qu'il ne rapporte. La dérivation produit donc des formes ajustées sur (i) la première décision finale seule, (ii) la lecture 250 ms seule, (iii) la moyenne de la grille — chacune avec et sans plancher long. L'oracle du spike n'a pas observé ce trade (ses formes, ajustées sur la moyenne, amélioraient toutes les fenêtres de la grille) ; si l'expérience le révèle, la conclusion honnête du rapport est que la dérivation de forme ne rapporte pas assez.
- **Interaction juge/forme** : toute politique de pool nouvelle change la forme optimale. Ordre : dérivation sur le pool actuel, puis re-dérivation après tout changement de pool ; le harnais rend les deux passes bon marché. Le rapport final donne la forme au pool retenu.
- **Seuils et marges** : le point de fonctionnement reste calé hors ligne (balayage de A), jamais relâché à l'exécution. Les lectures de production vont de 250 à 2000 ms et le balayage montre des points différents par fenêtre — comment des constantes par fenêtre atteignent le juge de production (constantes par `windowMs`, interpolation, ou point global contraint) est au builder, contrainte posée : des constantes dérivées offline, aucune décision de seuil prise au vol.
- **Honnêteté** : les devoirs du rapport (conclusions générées des données, « sait et se tait », exclus, lectures absentes) s'appliquent aux nouvelles passes.

### Le travail du juge (src/, TDD) — jeter le bruit de l'attaque, pas le noyer

Décision d'auteur (conversation du 2026-12-16) : l'objectif n'est pas un compromis qui noie le bruit de l'attaque dans l'information utile, mais **le rejet du bruit pour ne garder que l'information de hauteur la plus pure**. Deux mécanismes actuels s'y opposent : le peak-hold retient définitivement les bins que l'attaque a fait culminer (un max cumulatif ne lâche jamais), et le blanchiment, calculé sur ce spectre pollué, remonte les bins de bruit au niveau des partielles. Le « sait et se tait » est le symptôme attendu : l'énergie du transitoire gonfle le dénominateur du score absolu, le peigne n'explique que les partielles, le score plafonne sous le seuil.

Le rejet doit se faire **avant le cumul**, là où le bruit est identifiable. Candidats, du plus local au plus pur, mesurés dans le harnais avant tout changement de production :

- **Médiane des trames** au lieu du max : l'attaque tient dans ~2–3 trames sur les 12 d'une fenêtre de 250 ms (hop 21 ms) ; la médiane rejette une minorité sans détecteur.
- **Poids par harmonicité** : chaque trame pondérée selon sa platitude spectrale (ou son résidu de fit) — les trames de transitoire sortent. Raffinement possible : des trames plus courtes autour de l'attaque localiseraient le transitoire plus finement.
- **Fit par trame, agrégation en poids** — le plus pur : ajuster le NNLS trame par trame et agréger les *poids des notes* (médiane, ou moyenne pondérée par résidu) au lieu de pooler les spectres avant d'ajuster. Le bruit n'entre jamais dans un cumul ; le résidu par trame fournit gratuitement le critère de rejet. Plus de calcul, changement plus profond — mais la règle de décision (seuil, marge, « rien ») reste intouchée.

Écartés : modéliser ou soustraire le transitoire (fragile), un modèle appris (on perd le juge déterministe que le harnais rejoue note pour note). Une honnêteté : rejeter des trames perd aussi l'énergie d'attaque des partielles — le tenue porte les mêmes, la perte est négligeable pour la hauteur ; le harnais mesure si la statistique courte y perd.

**Hypothèse bonus à mesurer** : une fois le pool nettoyé, la première lecture pourrait venir plus tôt que 250 ms (`FIRST_READING_MS` : « avant, la fenêtre tient surtout du bruit de l'attaque ») — des décisions plus précoces servent la pédagogie (un plaqué jugé en ≤ 500 ms). Le harnais mesure une grille à première lecture avancée comme variante.

**Sélection — ce qui décide de ce qui part en production** (décision d'auteur du 2026-12-16) : les candidats (max actuel en référence, médiane, poids par harmonicité, fit par trame) sont tous mesurés dans le harnais, chacun avec sa forme re-dérivée, chacun à son point de fonctionnement, FAR ≤ 2 % par relation, sur la métrique de production et les colonnes de diagnostic. Un candidat ne remplace le plus simple que si son avantage tient sur bootstrap par prise (IC 95 %) — un écart non signifiant ne qualifie rien. À égalité dans le bruit, le plus simple gagne : le fit par trame doit prouver qu'il vaut sa profondeur de changement. Les combinaisons (poids × médiane) ne se mesurent que si les deux singletons apportent chacun quelque chose ; le fit par trame, domaine d'agrégation différent, se compare tel quel. Le harnais recommande, l'auteur tranche au point de décision (les fixtures peuvent y changer de verdict).

Interaction avec la forme : toute politique de rejet nouvelle change la forme optimale — re-dérivation systématique (voir B1). Un changement retenu entre en production avec ses constantes de forme et de seuil re-dérivées. Les fixtures gelées peuvent changer de verdict — c'est même attendu si le travail gagne — mais chaque verdict renversé est re-béni avec la signature explicite de l'auteur, à un point de décision prévu du plan, et listé dans le rapport. *(Précisé sur question du builder check.)*

### B2 — La calibration en app (conditionnelle, révocable, hors du présent plan)

**Porte d'entrée** : B1 montre, sur le corpus multi-instruments de C, que (b) profil mesuré × transformée bat (a) le meilleur profil constant **par condition** — sous le régime de mesure en app (4–8 notes). Sur le corpus actuel (2 conditions sur 7 portent un profil mesuré), la porte ne peut se lire que provisoirement ; elle ne construit rien. *(Appel du concepteur : B2 est différé hors du plan de la piste B — la porte n'est pas démontrable avant les prises de C ; veto possible.)*

**Critère de suppression** (écrit dès maintenant) : si, aux prises de C, le meilleur profil constant égale le profil mesuré × transformée par condition, la calibration est supprimée — la mesure par instrument ne porte rien au-delà du constant.

Si la porte passe : la calibration de latence devient aussi calibration de timbre, sur le modèle éprouvé — quelques notes seules (4–8, cordes sol/si/mi), courtes ou tenues (la mesure sature, peu importe), donnent le profil brut ; le juge l'utilise multiplié par la transformée commune. Stockage : un profil par entrée (`Settings`, même esprit que `latency` par capteur), avec date et libellé ; migration Dexie, ports et adaptateurs dans les conventions du dépôt (TDD, `*.spec.ts` colocalisés). Le banc `/diagnostic` journalise le profil utilisé avec chaque prise, pour que C rejoue exactement. Décision stricte inchangée : la calibration ne touche jamais au seuil ni à la marge à l'exécution.

## Non-objectifs et anti-objectifs

- Hérités du spec parent, inchangés : pas de crédit partiel, pas de jugement indulgent, pas de contenu simplifié pour arranger le détecteur ; range grave du juge (issue #13), septièmes et au-delà des triades, accords libres hors candidats, bibliothèque de guitares nommées.
- Ajoutés : pas d'ajustement de forme en app ; la « fenêtre finale » du harnais n'est pas une cible de production ; B2 sans la porte de B1.
- Optimiser les cibles en relâchant le jugement reste l'anti-objectif.

## Ce qui reste au builder

- La paramétrisation exacte de la transformée (diagonale de 10 multiplicateurs ou forme générale) et la méthode d'ascension (grille, passes, graines), avec le garde-fou surajustement.
- Les candidats de politique de pool et leur critère d'acceptation ; la manière dont des constantes de seuil par fenêtre atteignent le juge de production.
- La reprise propre des scripts du spike (commités, nettoyés) et l'extension du rapport du harnais aux nouvelles passes.
- La forme exacte du stockage du profil et de sa journalisation (migration Dexie, ports), dans les conventions du dépôt — au moment où la porte de B2 passe, pas dans le présent plan.
