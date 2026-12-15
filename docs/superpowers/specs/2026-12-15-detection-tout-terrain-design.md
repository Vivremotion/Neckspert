# Détection tout-terrain : profil harmonique par instrument, juge strict, corpus représentatif

Date : 2026-12-15. Issue : #40 (« Détection : reconnaître ce qui est joué, quelle que soit la guitare et l'interface »). Conditionne #23 (#16, #15, #14).

## Intention et pourquoi

La détection n'est fiable que dans les conditions où le corpus a été enregistré : une guitare, une interface. L'application doit tenir ses promesses chez tout le monde — électrique DI, folk, micro d'ordinateur ou de téléphone. Critère d'acceptation : **95 % de reconnaissances justes en changeant de guitare et d'interface**, avec un jugement strict.

Décision d'auteur (conversation du 2026-12-15) : **ni indulgence ni clémence**. Une confusion de renversement ou d'octave est un échec, point. On ne rattrape pas la détection en relâchant le jugement ; on la rattrape en l'améliorant. La pédagogie décide, la technique suit (règle déjà posée au spike du 2026-10-06 : « aucune consigne n'est simplifiée pour arranger le détecteur »).

Ce que l'industrie fait — vérifié par l'auteur (dev diary audio de Rocksmith+, février 2022, et pages d'aide de Yousician) : **personne ne publie de généralisation de seuil ni de profil de timbre ; la réponse documentée à la variabilité, c'est la contrainte et la pondération du jugement.** Rocksmith+ recommande son câble DI sans l'exiger (ASIO/WASAPI, micro USB en bêta) — le dev diary admet que le câble seul aurait été le plus simple, « cela retire une variable à développer autour ». Yousician prend le micro par défaut et contraint autour : casque, effets coupés, accordeur intégré, guitare standard six cordes ; il signale la corde non entendue d'un accord (présence par corde) et calibre la latence. Côté jugement, Rocksmith+ note les accords en pondérant les notes — tierce et fondamentale grave pesées lourd, majeur joué mineur attrapé : de la **pondération, donc du crédit partiel** (la quinte peut manquer). C'est précisément l'indulgence que l'auteur refuse : Neckspert garde la décision stricte, et tire sa fiabilité d'ailleurs — le profil harmonique par réglage de son (que le spike mesure et qu'aucun des deux produits ne documente) et un corpus représentatif. En cas d'échec, ils ralentissent et adaptent la difficulté ; nous demandons au capteur de suivre la pédagogie, pas l'inverse. Confirmation utile des pages d'aide de Yousician : les accords non reconnus au micro de l'appareil sont un vrai mode de retour des utilisateurs — les conseils y mettent le retour de l'accompagnement dans le micro (d'où le casque demandé plus haut), la régularité du plaqué et la distance au micro — et aucun profil de détection par appareil n'existe chez eux, seulement un contrôle de niveau et la calibration de latence.

## État des lieux mesuré

- Issue #40, banc `/diagnostic` : 71 prises réelles, 26 accords reconnus, 44 « rien », 1 confusion. Dans la quasi-totalité des « rien », **l'accord attendu a déjà le meilleur score**, sous le seuil de 0,25 : le juge sait et se tait.
- Corpus `corpus/triades` (60 prises, 355 accords) : TAR de point de fonctionnement 73–92 % selon la condition, sur une seule guitare et interface.
- Spike (branche `spike/triades-detection`, lot 3) : le timbre décide. Au micro chevalet, l'harmonique 2 de la corde de sol rivalise avec la fondamentale (H2 > H1 dans 33 % des notes) quand le juge suppose 1/h. Avec un **profil harmonique mesuré sur quelques notes seules**, les erreurs tombent de 8–9/64 à 1/64 dans la pire condition. Conclusion du spike : *« il faut un profil par réglage de son, mesuré sur quelques notes seules, comme la latence. Les fondamentales jouées seules d'ancrer le fournissent sans étape à part. »*

Le juge actuel (`src/lib/infrastructure/audio/chords/`) a une seule variante, profil 1/h fixe, seuil 0,25, marge 0,01 — jamais calibré sur un instrument réel.

## Approches considérées

1. **Retuner le juge seul** (seuil, marge, fenêtre) sur le corpus existant. Rejeté comme voie principale : le seuil basse traite le symptôme (le silence) sans la cause (le profil faux) ; le corpus d'une seule guitare rend le réglage suspect de surapprentissage, et le spike montre que le plafond vient du profil.
2. **Profil harmonique par instrument, mesuré par l'app** (choisi, avec le corpus en parallèle). C'est le levier démontré par le spike, il suit le modèle déjà éprouvé de la calibration de latence, et il attaque directement le « sait et se tait » : avec le bon profil, les scores montent, et le seuil se cale sur des scores vrais.
3. **Corpus d'abord, tout le reste ensuite.** Nécessaire (on ne peut même pas mesurer les 95 % aujourd'hui) mais seul, il n'améliore rien : les prises tombent dans le même juge. Choisi en piste parallèle : les prises exigent les mains de l'auteur sur plusieurs guitares, c'est le chemin critique — le protocole doit être prêt tôt.

## Conception

Trois pistes, dans cet ordre de dépendance : A et B se nourrissent, C alimente A puis valide B à l'échelle.

### Piste A — Le harnais d'évaluation, puis la recalibration (d'abord)

Un harnais hors-ligne rejoue le juge de production sur les WAV du corpus et mesure TAR/FAR par relation (renversement, octave, qualité, précédent, autre — les relations du spike, gardées telles quelles : octave et renversement comptent comme échecs).

- Le harnais part du code de production (`NnlsChordVerifier` / `judgeWindow`, `attacks/`), pas du juge jetable du spike : ce qu'on calibre, c'est ce qui tourne.
- Il lit `corpus/triades/*.json` (événements attendus, latence calibrée, entrée) et les WAV. Périmètre réel du corpus : 60 prises `ancrer`/`relier` + 45 prises `banc` (Scarlett Solo, 16 kHz, WAV partagé, `latencyMs` absent, `rootString` numérique — dérives de format que le harnais absorbe). Les événements dont l'accord attendu porte une note hors du range du juge (52–84 : 32 des 71 accords `banc`) sont **exclus du dénominateur et comptés à part** — le range grave est le chantier #13, pas celui-ci ; le harnais documente la règle et les compte.
- Profil mesuré : les fondamentales seules d'« ancrer » n'existent que dans la condition « micro chevalet, DI sèche ». L'expérience (b) « profil mesuré » est donc **honnêtement bornée à cette condition** ; les autres conditions restent au profil 1/h (référence (a)) jusqu'aux prises de C, dont le protocole exige `ancrer` par combinaison précisément pour fournir un profil par réglage de son. Deriver un profil du son d'accords eux-mêmes est une exploration possible du builder, pas un résultat revendiqué.
- Clic du métronome : le harnais garde le traitement du spike (soustraction par défaut, `gate` en variante) — les prises micro entendent le clic, et les seuils doivent être calés sur des spectres propres. En production, le démarrage demande déjà le casque quand le clic saigne (`clickBleed.ts`) ; le protocole de C demande le casque aux prises micro, et les prises sans casque sont rapportées à part.
- Univers de candidats : les décisions se mesurent sur l'univers de production (`voicingCandidates`), c'est lui que peut juger l'app ; les relations « précédent » et « autre » du spike se mesurent en plus sur la famille élargie du spike, en colonne de comparaison. Le point de fonctionnement se cale sur l'univers de production.
- Expériences, dans l'ordre : (a) juge actuel, référence ; (b) profil mesuré, condition chevalet only ; (c) balayage seuil/marge par fenêtre (250 ms, 500 ms, 1 s, 2 s, mesure). Rapport : **TAR/FAR par relation et par condition (entrée × style × instrument), cible par condition : TAR ≥ 95 %, FAR ≤ 2 % par relation** — le total groupé ne suffit pas (l'issue le demande « sur chacune ») ; un total masquerait une condition en échec. Si la cible n'est pas atteinte, dire franchement ce qui plafonne.
- Le harnais vit dans `scripts/` (jetable non : il resservira sur le corpus multi-instruments de C). Rapport dans `corpus/…-report/` comme le spike.

### Piste B — La calibration mesure le profil de l'instrument (ensuite)

La calibration de latence devient aussi calibration de timbre, sur le modèle éprouvé : quelques notes seules, jouées par le joueur, donnent le profil harmonique (h1…h10) ; le juge de production l'utilise à la place de 1/h.

- **Quand** : à chaque run de calibration. Le profil coûte quelques secondes (4–8 notes seules couvrant la plage jouée — cordes sol, si, mi), il se refait sans douleur quand on change de micro, de tonalité ou de guitare.
- **Stockage** : un profil par entrée (`Settings`, même esprit que `latency` par capteur), avec date et libellé de l'entrée ; le dernier mesuré gagne. Pas de bibliothèque de guitares nommées maintenant — la re-mesure rapide rend ça inutile.
- **Décision inchangée et stricte** : meilleur candidat ≥ seuil ET devant le suivant d'au moins la marge, sinon « rien ». Pas de crédit partiel, pas de tolérance de renversement ni d'octave. **Seuil et marge, par étapes** : d'abord un point de fonctionnement global, calé hors ligne par le balayage de A ; la calibration du run n'étend son contenu (quelques accords en plus des notes seules) que si A montre que le point de fonctionnement bouge matériellement avec la forme du profil. Dans ce cas c'est la calibration qui le fixe, jamais un relâchement à l'exécution.
- Le banc `/diagnostic` journalise le profil utilisé avec chaque prise, pour que C puisse rejouer exactement.

### Piste C — Le corpus multi-instruments (protocole tôt, prises dès que possible)

Le critère des 95 % ne se mesure pas aujourd'hui : aucun corpus ne couvre 2 électriques (plusieurs positions de micro, potard de tonalité), 1 folk, et le micro de l'ordinateur/téléphone.

- **Protocole** écrit et reproductible, pris sur la page `/diagnostic` qui industrialise déjà prise et export. Matrice élaguée — **3 prises par combinaison instrument × entrée × réglage de son** : (1) `ancrer` plaqué (le profil harmonique se mesure sur ses fondamentales seules — le profil ne se transfère pas d'un réglage de son à l'autre — et des accords isolés), (2) `relier` plaqué (l'accord précédent qui sonne), (3) `relier` arpégé (la fenêtre ouverte sur cette chaîne d'entrée). `mélangé` est abandonné comme condition : aucun signal ni jugement nouveau. **Règle de retour arrière** à la place de la couverture par la peur : une condition qui rate sa cible gagne la prise qui isole l'axe manquant (par exemple `ancrer` arpégé, que le jeu libre permet, si arpégé sur fondamentale seule se comporte autrement qu'arpégé sur accord précédent). Le casque aux prises micro (production le demande déjà quand le clic saigne) ; le micro intégré se prend avec le gain réel de la machine (et sur téléphone si possible).
- Les prises passent le harnais de A : même rapport TAR/FAR par relation, par instrument et par entrée. C'est la mesure du critère d'acceptation de l'issue.
- L'ordre des prises commence par ce qui coûte le moins à l'auteur (sa guitare électrique, plusieurs réglages), puis folk, puis micro intégré.

## Non-objectifs et anti-objectifs

- Pas de crédit partiel, pas de jugement indulgent, pas de contenu simplifié pour arranger le détecteur (anti-objectif : réussir les 95 % en relâchant le jugement).
- Hors périmètre : le range grave du juge (NOTE_LO 52 — mi grave et la exclus ; issue #13), les septièmes et familles au-delà des triades, la reconnaissance d'accords libres (hors candidats), un bibliothèque de profils nommés par guitare.
- Le choix d'interface audio recommandée reste une recommandation, pas une exigence : folk et micro intégré doivent passer le critère.

## Ce qui reste au builder

- Le compte exact de notes de calibration, leur choix, et la robustesse de la mesure (notes parasites, niveau trop bas) — validés par les specs du harnais.
- Le balayage exact seuil/marge et la fenêtre par style (le plaqué doit décider en ≤ 500 ms, un temps à 120 bpm ; l'arpégé peut attendre la fin de l'accord).
- La forme exacte du stockage du profil et de sa journalisation (migration Dexie, ports), dans les conventions du dépôt (TDD, `*.spec.ts` colocalisés, portes et adaptateurs).
- Le harnais : adapter les chemins du spike (les détecteurs ont bougé depuis) ; les fixtures gelées (`realChords.spec.ts`, `realAttacks.spec.ts`) ne changent pas de verdict.
