# Ensembles de hauteurs sur une grille — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prouver que deux définitions sur la même grille peuvent juger des notes différentes à toute octave, avec le compilateur et le juge de membres existants.

**Architecture:** Une famille musicale représente les classes de hauteur, deux dérivations déterminent leur ensemble. La composition reste locale aux tests tant que le présentateur de changement écoute uniquement les accords. Ce lot ne change aucune séance.

**Tech Stack:** Node 22.23.3, TypeScript, Vitest (projet server), sans dépendance supplémentaire.

**Spec:** [Chantier 3, § E, appartenance](../specs/2026-12-30-ensembles-et-formes-pleines-design.md), validée par l’auteur.

## Global Constraints

- Domaine pur. Aucune corde, case ou position dans le calcul musical. Aucun identifiant concret dans le contrôleur, le compilateur ou les vues communes.
- Exemples synthétiques exclusivement. Code, commentaires et tests en anglais. Documentation en français.
- Une branche de la piste Cœur dans un worktree. Suivre [le flux du projet](../../flux-de-travail.md) et le TDD. Aucun changement de Soneme, du catalogue, des cartes ou du stockage.
- La règle de la séance reste celle de la spec. Une attente ponctuelle sert uniquement à tester l’appartenance. Elle ne modélise pas la phrase.
- Conserver les fenêtres actuelles. Le lot temporel réutilisera `windows.perfectMs` pour le placement et le changement harmonique.

## Review Focus

1. Deux octaves d’une même note donnent la même appartenance et deux réponses MIDI distinctes (tâche 1).
2. Une observation sans MIDI exploitable ne fabrique aucune note (tâche 1).
3. Deux graphies enharmoniques dans une sélection ne doublent pas les membres (tâche 2).
4. Une harmonie qui revient après une autre peut porter un matériau différent (tâche 2).
5. La nouvelle famille reste inaccessible aux imports ordinaires jusqu’au raccordement des capteurs (tâche 3).

---

## Tâche 1 — Reconnaître une hauteur sans instrument

**Fichiers à créer** — `src/lib/domain/families/music/pitchClasses.ts` et `pitchClasses.spec.ts` dans le même dossier.

**Interfaces** — Consommer `Family`, `Member` de `../core/types`, `PitchName`, `CHROMATIC_NOTES` et `pitchOfMidi` de `../../music/types`. Exporter `PitchClassIndex = { pitches: readonly PitchName[] }`, `PitchClassMember = Member & { id: PitchName }` et `pitchClasses: Family<PitchClassIndex, PitchClassMember>`.

- [x] Écrire les tests « recognises the class and preserves the played octave » et « refuses an empty or malformed index and unreadable payloads ». Avec `const f = pitchClasses` et `const members = f.members({ pitches: ['F', 'A', 'C'] })`, vérifier les assertions suivantes.

```ts
for (const midi of [57, 69]) {
	expect(f.recognise(members, { midi })?.id).toBe('A');
	expect(f.answer({ midi })).toEqual({ midi });
}
expect(f.recognise(members, { midi: 64 })).toBeNull();
expect(f.indexProblem({ pitches: [] })).not.toBeNull();
expect(f.indexProblem({ pitches: ['H'] })).not.toBeNull();
for (const payload of [null, {}, { midi: NaN }, { midi: 60.5 }, { midi: -1 }, { midi: 128 }]) {
	expect(f.answer(payload)).toBeNull();
	expect(f.recognise(members, payload)).toBeNull();
}
```

- [x] Lancer `npx vitest run --project server src/lib/domain/families/music/pitchClasses.spec.ts`. Constater l’absence de la famille.
- [x] Implémenter `pitchClasses` d’identifiant `pitch-classes`. Utiliser des classes canoniques uniques en ordre de première apparition, sans attribut instrumental. `member` retrouve une classe par son id, `named` la classe entendue sans filtre, `heard` la classe dans l’index complet, `recognise` dans les membres admis. Valider le MIDI entier de 0 à 127. Ne déduire aucune confusion de doigté. Conserver le contrat d’observation illisible en amont du juge.
- [x] Relancer la commande et vérifier que tous les tests passent. Vérifier aussi `expect(f.named({ midi: 64 })?.id).toBe('E')` et `expect(f.heard({ pitches: ['F'] }, { midi: 64 })).toBeNull()`.
- [x] Commit `feat: recognise pitch classes independently of octave`.

## Tâche 2 — Dériver le matériau d’un changement

**Fichiers à créer** — `src/lib/domain/families/music/derivations.ts` et `derivations.spec.ts` dans le même dossier.

**Interfaces** — Exporter `MUSIC_DERIVATIONS` conforme à `Record<string, IndexDerivation>` de `../index` (import de type). Chaque `index(item: unknown, context: IndexContext): PitchClassIndex` lit un `ChangeItem`. Utiliser `gridById`, `gridChanges`, `triadOf`, `chordTones`, `parseSpelledNote` et `pitchOfSpelled`.

- [x] Enregistrer dans le test une grille 4/4 de trois mesures, un changement par premier temps, Fmaj7 → G7 → Fmaj7. Utiliser un identifiant réservé au fichier de test, sans vider le registre du catalogue. Écrire « resolves the triad or the material of this occurrence » et « rejects missing material without falling back to the triad ». Le raccourci de test `read(name, index, params)` appelle la dérivation avec `{ grid: id, index }` et `{ of: {}, params }`.

```ts
const params = {
	materials: {
		[id]: [
			['A', 'C', 'E'],
			['Bb', 'A#', 'D'],
			['F', 'G', 'A', 'C', 'D']
		]
	}
};
expect(read('change-triad', 0, params).pitches).toEqual(['F', 'A', 'C']);
expect(read('change-material', 0, params).pitches).toEqual(['A', 'C', 'E']);
expect(read('change-material', 1, params).pitches).toEqual(['A#', 'D']);
expect(read('change-material', 2, params).pitches).toEqual(['F', 'G', 'A', 'C', 'D']);
expect(() => read('change-material', 0, {})).toThrow(/materials/);
expect(() => read('change-triad', 3, params)).toThrow(/3/);
```

- [x] Lancer `npx vitest run --project server src/lib/domain/families/music/derivations.spec.ts` et constater l’absence des dérivations.
- [x] Déclarer les deux dérivations pour `family: 'pitch-classes'`, `reads: ['change']`. La première projette la triade existante. La seconde lit une liste de noms de notes par grille et rang de changement après fusion des symboles contigus. Cette forme de données est expérimentale et privée au lot. Valider le rang, la présence de la clé propre, la liste non vide et les graphies avant de dédupliquer. Lever une erreur nommant le chemin fautif. Ne jamais modifier les paramètres.
- [x] Ajouter « rejects an empty or misspelled row » avec `expect(() => read('change-material', 0, { materials: { [id]: [row] } })).toThrow(/materials/)` pour `row` valant `[]` puis `['H']`. Relancer les deux suites par `npx vitest run --project server src/lib/domain/families/music`. Vérifier leur succès.
- [x] Commit `feat: derive pitch classes from a grid change or its assigned material`.

## Tâche 3 — Compiler deux définitions et vérifier la frontière publique

**Fichiers** — Ajouter des tests dans `src/lib/domain/exercise/round/compile.spec.ts` et `src/lib/domain/families/index.spec.ts`. Créer `src/lib/domain/families/music/boundaries.spec.ts`. Aucun changement dans les registres de production.

**Interfaces** — Utiliser les aides locales `definition`, `planned`, `GRID_ROUND`, `compileRound` et le vrai `memberJudge` de `../../judges/member` depuis le test du compilateur.

- [x] Écrire « judges different material on the same change from data alone ». Reprendre la grille synthétique de la tâche 2. Construire deux définitions avec `definition('change', round, params)`. Dans une copie de l’attente simple de `GRID_ROUND`, utiliser `sensor: 'note'` et `content: { family: 'pitch-classes', of }`. Faire varier seulement `of` entre les deux dérivations. Compiler le premier changement avec les mêmes arguments que le test de grille existant. Le raccourci `accepts(of, midi)` lit `memberJudge.judge(plan.expectations[0].content!.value, { midi }).correct`.

```ts
expect([65, 69, 64].map((m) => accepts('change-triad', m))).toEqual([true, true, false]);
expect([65, 69, 64].map((m) => accepts('change-material', m))).toEqual([false, true, true]);
```

- [x] Lancer `npx vitest run --project server src/lib/domain/exercise/round/compile.spec.ts`. Vérifier le refus de la famille inconnue.
- [x] Dans ce seul test synchrone, installer les entrées réelles avec `Object.assign` sur `FAMILIES` et `INDEX_DERIVATIONS` après vérification de leur absence. Nettoyer les seules clés ajoutées avec `Reflect.deleteProperty` dans `finally`. Ne remplacer ni le compilateur ni le juge. Ne pas modifier le type public des registres.
- [x] Dans `index.spec.ts`, vérifier hors de cette composition `expect(familyNamed('pitch-classes')).toBeNull()` et `expect(indexDerivation('pitch-classes', 'change', 'change-triad')).toBeNull()`. Ces assertions seront inversées au raccordement public.
- [x] Suivre le modèle de `families/core/boundaries.spec.ts` pour contrôler les imports directs des deux nouveaux modules. Refuser les modules guitare, manche, voicings et les imports de valeurs depuis le registre agrégateur. Vérifier le détecteur sur `expect(offendersIn({ 'x.ts': "import { notePlaces } from '../guitar/notePlaces';" })).toEqual(['x.ts'])` et sur les fichiers réels avec `expect(offendersIn(sources)).toEqual([])`.
- [x] Relancer `npx vitest run --project server src/lib/domain/families src/lib/domain/exercise/round/compile.spec.ts src/lib/domain/judges`. Vérifier tous les tests, puis `npm test && npm run check`. Exiger zéro échec et zéro erreur de type.
- [x] Commit `test: verify pitch selections through the round compiler`.
- [x] Demander la revue indépendante avant intégration.

## Suite du chantier

Le lot est terminé lorsque les deux définitions produisent les verdicts attendus et que les imports publics sont inchangés. Le plan suivant couvre l’écoute de plusieurs attaques, les subdivisions facultatives et les changements avec une fenêtre unique. Le raccordement au présentateur, le traitement des silences dans la progression, la validation d’import et le bilan précèdent toute ouverture publique. La grammaire des accords, les formes pleines et la validation acoustique restent des lots distincts.
