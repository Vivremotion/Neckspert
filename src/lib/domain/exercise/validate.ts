import { exerciseItemSet } from '../sets';
import { hasSkill, skillById } from '../skill/registry';
import { SHAPE_ITEM_SEPARATOR } from '../sets/placedShape';
import { itemEntryKey, itemOfEntry } from './itemEntries';
import { fretOf } from '../music/fretboard';
import { MAX_PLAYABLE_FRET } from '../music/types';
import { attackNotes, validateFigure } from '../time/figure';
import { isBeatCount, METER_4_4, validateMeter } from '../time/meter';
import type { PlannedItem } from '../types';
import { levelConditionsProblem, validateLadder } from './ladder';
import { retiredProblem } from './retired';
import {
	exerciseLevelsOf,
	exerciseParamsOf,
	isPresentationPath,
	overrideParams,
	progressionOf,
	type LevelOverrides
} from './levels';
import {
	compileRound,
	figureItemsAt,
	RoundCheckExceeded,
	RoundCompileError,
	type ResolutionCache
} from './round/compile';
import { isFigureEntry } from './round/types';
import { MAX_PASSAGE_ROUND_CHECKS, passagesProblem } from './passage/validate';
import { passageIndices, passageMembers } from './passage/indices';
import { compilePassageRound, firstEach, isUnplayable, passageRound } from './passage/round';
import { compileContinuousPassage, continuousProblem, continuousRound } from './passage/continuous';
import type { PassageIndex } from './passage/types';
import { passageDerivation, type Member } from '../families';
import type { LevelSweep } from './selection/validate';
import { roundProblem, type RoundCheckOptions } from './round/validate';
import {
	CheckBudget,
	CheckBudgetExceeded,
	compiledExtra,
	levelsCheckCost,
	roundCheckCost
} from './checkCost';
import { BRIEFINGS, LEVEL_CHANGES, type ExerciseDefinition, type Ladder } from './types';
import { ROUND_MODES, wholePassageMode } from '../time/modes';

const finite = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown) => finite(value) && value > 0;
const naturalNumber = (value: unknown) =>
	typeof value === 'number' && Number.isInteger(value) && value >= 0;

const SCENES = ['guitar', 'screen'];

/**
 * What checking an exercise may cost, so that a small file cannot hold the application at its
 * start: each is checked before the work it bounds.
 */
export const MAX_EXERCISE_LEVELS = 100;
/** Levels of one ladder (`params.ladder`). */
export const MAX_LADDER_LEVELS = 100;
/** Entries of one level's `params`, an exercise level's or a ladder level's. */
export const MAX_LEVEL_PARAMS = 200;
export const MAX_EXERCISE_ITEMS = 2000;
/** Rounds compiled to check the items: one per item at each exercise level. */
export const MAX_ROUND_CHECKS = 20_000;

/** The number of entries of a level's params; 0 when it writes no object (refused later). */
const paramCount = (level: unknown): number =>
	isObject(level) && isObject(level.params) ? Object.keys(level.params).length : 0;

/** Why checking the exercise would cost more than the limits allow; null when it would not. */
function limitsProblem(definition: ExerciseDefinition): string | null {
	const { levels, items, round } = definition;
	if (Array.isArray(levels)) {
		if (levels.length > MAX_EXERCISE_LEVELS) {
			return `levels has ${levels.length} entries, more than ${MAX_EXERCISE_LEVELS}`;
		}
		for (const [index, level] of levels.entries()) {
			const count = paramCount(level);
			if (count > MAX_LEVEL_PARAMS) {
				return `levels[${index}].params has ${count} entries, more than ${MAX_LEVEL_PARAMS}`;
			}
		}
	}
	const ladder = isObject(definition.params) ? definition.params.ladder : undefined;
	if (Array.isArray(ladder)) {
		if (ladder.length > MAX_LADDER_LEVELS) {
			return `params.ladder has ${ladder.length} levels, more than ${MAX_LADDER_LEVELS}`;
		}
		for (const [index, level] of ladder.entries()) {
			const count = paramCount(level);
			if (count > MAX_LEVEL_PARAMS) {
				return `params.ladder[${index}].params has ${count} entries, more than ${MAX_LEVEL_PARAMS}`;
			}
		}
	}
	if (Array.isArray(items)) {
		if (items.length > MAX_EXERCISE_ITEMS) {
			return `items has ${items.length} entries, more than ${MAX_EXERCISE_ITEMS}`;
		}
		// `itemsProblem` compiles the round of each item at each exercise level.
		const exerciseLevels = Array.isArray(levels) && levels.length > 0 ? levels.length : 1;
		const checks = items.length * exerciseLevels;
		if (round !== undefined && checks > MAX_ROUND_CHECKS) {
			return `items × levels asks ${checks} round checks, more than ${MAX_ROUND_CHECKS}`;
		}
	} else if (servesFigures(definition)) {
		// `servedFiguresProblem` compiles the round of each figure at each exercise level.
		const exerciseLevels = Array.isArray(levels) && levels.length > 0 ? levels.length : 1;
		const figures = Array.isArray(definition.figures) ? definition.figures.length : 0;
		const checks = figures * exerciseLevels;
		if (checks > MAX_ROUND_CHECKS) {
			return `figures × levels asks ${checks} round checks, more than ${MAX_ROUND_CHECKS}`;
		}
	}
	return null;
}

function ladderProblem(params: ExerciseDefinition['params']): string | null {
	if (params.ladder !== undefined) {
		const invalid = validateLadder(params.ladder as Ladder, 'params.ladder');
		if (invalid !== null) return invalid;
	}
	return null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Why the values of params cannot be run, named by their path: the params an exercise writes
 * (with its `tempo`, `read` `'params'`), and alike the params resolved at each of its levels
 * (`read` `'level'`), so that a value is checked the same wherever it is written. At a level only
 * what the engine reads from the resolved params is checked (tempo, windows, pacing); the
 * learning settings are read from the exercise's params alone. A value
 * left out passes: its default is runnable.
 */
function valuesProblem(
	values: Readonly<Record<string, unknown>>,
	read: 'params' | 'level'
): string | null {
	const { tempo } = values;
	if (tempo !== undefined && !positive(tempo)) {
		return `tempo must be a positive number, got ${tempo}`;
	}
	if (values.windows !== undefined) {
		if (!isObject(values.windows)) return 'params.windows must map windows to numbers';
		for (const [field, value] of Object.entries(values.windows)) {
			if (!finite(value) || value < 0) {
				return `params.windows.${field} must be a non-negative number, got ${value}`;
			}
		}
		// Placed on the beat: an exact fraction of one.
		const anchor = values.windows.anchorChordFromBeats;
		if (anchor !== undefined && !isBeatCount(anchor)) {
			return `params.windows.anchorChordFromBeats must be an exact fraction of a beat, got ${anchor}`;
		}
	}
	if (values.pacing !== undefined) {
		if (!isObject(values.pacing)) return `params.pacing must be an object, got ${values.pacing}`;
		const pacing = values.pacing;
		// A round on the beat lasts its breath: 0 bars would make it last nothing.
		const bars = pacing.respirationBars;
		if (bars !== undefined && !(naturalNumber(bars) && (bars as number) >= 1)) {
			return `params.pacing.respirationBars must be a positive integer, got ${bars}`;
		}
		const rounds = pacing.roundsPerBreath;
		if (rounds !== undefined && !(naturalNumber(rounds) && (rounds as number) >= 1)) {
			return `params.pacing.roundsPerBreath must be a positive integer, got ${rounds}`;
		}
		const breathMs = pacing.breathMinMs;
		if (breathMs !== undefined && !(finite(breathMs) && breathMs >= 0)) {
			return `params.pacing.breathMinMs must be a non-negative number, got ${breathMs}`;
		}
		const listenIn = pacing.listenInBars;
		if (listenIn !== undefined && !naturalNumber(listenIn)) {
			return `params.pacing.listenInBars must be a non-negative integer, got ${listenIn}`;
		}
		const countIn = pacing.countIn;
		if (countIn !== undefined && typeof countIn !== 'boolean') {
			return `params.pacing.countIn must be true or false, got ${countIn}`;
		}
	}
	// Read from the exercise's own params only (`itemLearningOf`): what a level writes there is
	// without effect.
	if (read === 'level') return null;
	if (values.learning !== undefined) {
		if (!isObject(values.learning)) return 'params.learning must be an object';
		const gaps = values.learning.retestGaps;
		if (
			gaps !== undefined &&
			!(Array.isArray(gaps) && gaps.length === 2 && gaps.every(naturalNumber))
		) {
			return `params.learning.retestGaps must be two non-negative integers, got ${JSON.stringify(gaps)}`;
		}
	}
	return null;
}

/** Why the params hold what is read elsewhere: a `presentation`, read at the exercise's root. */
function unreadParamsProblem(params: ExerciseDefinition['params']): string | null {
	return Object.hasOwn(params, 'presentation')
		? 'params.presentation is not read: write presentation at the exercise\'s root, or "presentation.<slot>" in a level'
		: null;
}

function paramsProblem(definition: ExerciseDefinition): string | null {
	return (
		unreadParamsProblem(definition.params) ??
		valuesProblem({ ...definition.params, tempo: definition.tempo }, 'params') ??
		ladderProblem(definition.params)
	);
}

/**
 * Why a level rewrites a presentation there is not: a `presentation.*` path (`isPresentationPath`)
 * at an exercise level or an item level of an exercise that writes no presentation, naming the
 * level (`levels[i]`, `params.ladder[i]`) and the path. What the presentation a level resolves
 * says is checked with the application's words (`presentationProblem`).
 */
function presentationPathsProblem(definition: ExerciseDefinition): string | null {
	if (definition.presentation !== undefined) return null;
	const written: [string, unknown][] = [
		...(definition.levels ?? []).map((level, i): [string, unknown] => [`levels[${i}]`, level]),
		...laddersOf(definition.params).flatMap(([field, ladder]) =>
			ladder.map((level, i): [string, unknown] => [`${field}[${i}]`, level])
		)
	];
	for (const [field, level] of written) {
		const params = isObject(level) && isObject(level.params) ? level.params : {};
		const path = Object.keys(params).find(isPresentationPath);
		if (path !== undefined) {
			return `${field} writes "${path}", and the exercise writes no presentation`;
		}
	}
	return null;
}

/**
 * Why the skill an exercise practises cannot be learned by its round: a memory skill (its items
 * kept as cards, each attempt one answer) with a round judged by cycle.
 */
function memoryProblem(definition: ExerciseDefinition): string | null {
	const memory = hasSkill(definition.practices) && skillById(definition.practices).memory;
	return memory && definition.round?.policy?.unit === 'cycle'
		? 'practices a memory skill with a round judged by cycle'
		: null;
}

/**
 * Why the progression of the exercise's levels cannot be run: a mode unknown or written without
 * levels, a `pass` or a `drop` on a manual level (its level never moves), a `flow.levelChange`
 * written on a manual exercise. The ladder keeps its own rules, whatever the progression.
 */
function progressionProblem(definition: ExerciseDefinition): string | null {
	const { progression, levels, flow } = definition;
	if (progression === undefined) return null;
	if (progression !== 'automatic' && progression !== 'manual') {
		return `progression must be "automatic" or "manual", got ${JSON.stringify(progression)}`;
	}
	if (levels === undefined || levels.length === 0) {
		return `progression is "${progression}" but the exercise writes no levels`;
	}
	if (progression !== 'manual') return null;
	for (const [index, level] of levels.entries()) {
		if (!isObject(level)) continue; // named by levelsProblem
		if (level.pass !== undefined) {
			return `levels[${index}] writes "pass", refused while progression is manual`;
		}
		if (level.drop !== undefined) {
			return `levels[${index}] writes "drop", refused while progression is manual`;
		}
	}
	if (flow?.levelChange !== undefined) {
		return 'flow.levelChange is refused while progression is manual';
	}
	return null;
}

/**
 * Why a run could not start or end at a level's resolved params, once their values are known to
 * be runnable: neither a listen-in nor a counted bar (`checkStart` at run start; the listen-in is
 * 0 by default, the counted bar on by default), or a round judged by cycle with no
 * `pacing.roundsPerBreath`, whose run would never breathe.
 */
function runProblem(
	definition: ExerciseDefinition,
	atLevel: Readonly<Record<string, unknown>>
): string | null {
	const pacing = atLevel.pacing as Record<string, unknown>;
	const listenIn = pacing.listenInBars ?? 0;
	const countIn = pacing.countIn ?? true;
	if (!countIn && listenIn === 0) {
		return 'resolves params.pacing.countIn false with no listen-in bar: a run needs one or the other';
	}
	if (definition.round?.policy?.unit === 'cycle' && pacing.roundsPerBreath === undefined) {
		return 'resolves no rounds per breath: params.pacing.roundsPerBreath is required for a round judged by cycle';
	}
	return null;
}

/** The ladder an exercise writes, by the field that holds it; none when it writes none. */
function laddersOf(params: ExerciseDefinition['params']): [string, Ladder][] {
	return params.ladder === undefined ? [] : [['params.ladder', params.ladder as Ladder]];
}

/**
 * Why the levels cannot be run: exercise levels out of order or with conditions it cannot run, an
 * exercise or item level whose paths cannot be applied (`overrideParams`) or whose resolved params
 * hold a tempo, windows or pacing the engine could not run (`valuesProblem` at a level), named by
 * its level in `levels` or on its ladder, a run a level could not start or end (`runProblem`), a
 * presentation path on an exercise without one (`presentationPathsProblem`). A path no piece reads
 * at a level passes, the learning settings among them: it is without effect.
 */
function levelsProblem(definition: ExerciseDefinition): string | null {
	const { levels } = definition;
	if (levels !== undefined) {
		if (!Array.isArray(levels)) return 'levels is not a list of levels';
		for (const [index, level] of levels.entries()) {
			if (!isObject(level)) return `levels[${index}] must be an object`;
			if (!isObject(level.params)) return `levels[${index}].params must be an object`;
		}
		for (const [index, level] of levels.entries()) {
			const conditions = levelConditionsProblem(level);
			if (conditions !== null) return `levels[${index}]: ${conditions}`;
		}
	}
	const presentation = presentationPathsProblem(definition);
	if (presentation !== null) return presentation;
	const params = exerciseParamsOf(definition);
	const resolved: Readonly<Record<string, unknown>>[] = [];
	for (const [index, level] of exerciseLevelsOf(definition).entries()) {
		const field = levels === undefined ? 'params' : `levels[${index}]`;
		let atLevel: Readonly<Record<string, unknown>>;
		try {
			atLevel = overrideParams(params, level.params);
		} catch (error) {
			return `${field} ${(error as Error).message}`;
		}
		const values = valuesProblem(atLevel, 'level');
		if (values !== null) return `${field}: ${values}`;
		const run = runProblem(definition, atLevel);
		if (run !== null) return `${field} ${run}`;
		resolved.push(atLevel);
	}
	for (const [field, ladder] of laddersOf(definition.params)) {
		for (const [index, level] of ladder.entries()) {
			for (const atLevel of resolved) {
				let atItemLevel: Readonly<Record<string, unknown>>;
				try {
					atItemLevel = overrideParams(atLevel, level.params as LevelOverrides);
				} catch (error) {
					return `${field}[${index}]: ${(error as Error).message}`;
				}
				const values = valuesProblem(atItemLevel, 'level');
				if (values !== null) return `${field}[${index}]: ${values}`;
			}
		}
	}
	return null;
}

/**
 * Why a figure the exercise writes cannot be played: a note written on a string where no fret
 * (0 to `MAX_PLAYABLE_FRET`) gives its pitch.
 */
function figuresProblem(definition: ExerciseDefinition): string | null {
	for (const [index, { id, figure }] of (definition.figures ?? []).entries()) {
		const invalid = validateFigure(figure);
		if (invalid !== null) return `figures[${index}] (${id}) is invalid: ${invalid}`;
		for (const voice of figure.voices) {
			for (const [k, { note }] of attackNotes(figure, voice.id).entries()) {
				if (note.pitch === undefined || note.string === undefined) continue;
				if ('problem' in fretOf(note.pitch, note.string)) {
					return `figures[${index}] (${id}) note ${k} has pitch ${note.pitch}, not on string ${note.string} (frets 0 to ${MAX_PLAYABLE_FRET})`;
				}
			}
		}
	}
	return null;
}

/**
 * Why a shape the exercise writes cannot be played: an id already taken or that no item key could
 * name, no note, or a note written on a string where no fret gives its pitch.
 */
function shapesProblem(definition: ExerciseDefinition): string | null {
	const shapes = definition.shapes ?? [];
	for (const [index, { id, notes }] of shapes.entries()) {
		const field = `shapes[${index}] (${id})`;
		const same = shapes.findIndex((shape) => shape.id === id);
		if (same !== index) return `${field} has the id of shapes[${same}]`;
		if (id.includes(SHAPE_ITEM_SEPARATOR)) {
			return `${field} has an id with "${SHAPE_ITEM_SEPARATOR}", which separates the parts of an item key`;
		}
		if (notes.length === 0) return `${field} has no note`;
		for (const [k, { midi, string }] of notes.entries()) {
			const place = fretOf(midi, string);
			if ('problem' in place) return `${field} note ${k} ${place.problem}`;
		}
	}
	return null;
}

/**
 * Why an item the exercise lists cannot be played: an empty list, an entry that is neither a key
 * nor `{ item, beats }` with a positive length, a key its set cannot read (`parseItem`), or an
 * item its round cannot compile at one of its exercise levels (a shape moved off the neck, a
 * pattern note beyond its notes, a length the round reads and the entry does not give…), naming
 * the item and the level. What the round does not derive it does not need. Checked once the round
 * is known to be valid.
 */
function itemsProblem(definition: ExerciseDefinition, budget: CheckBudget): string | null {
	const { items, round } = definition;
	if (items === undefined) return null;
	if (!Array.isArray(items)) return 'items must be a list';
	if (items.length === 0) return 'items lists no item';
	const set = exerciseItemSet(definition);
	const meter = definition.meter ?? METER_4_4;
	const highest = exerciseLevelsOf(definition).length - 1;
	// An exercise that writes a ladder plays each item from the ladder's first level, which gives
	// the lead its round reads: its rounds are compiled there.
	const ladder = isObject(definition.params) ? definition.params.ladder : undefined;
	const itemLevels: { level?: number; leadBeats: number | null }[] = [{ leadBeats: null }];
	if (Array.isArray(ladder) && ladder.length > 0) {
		const written = (ladder as Ladder)[0];
		const lead = isObject(written?.params) ? written.params.leadBeats : null;
		itemLevels[0] = {
			level: 0,
			leadBeats: typeof lead === 'number' ? lead : null
		};
	}
	// What depends on a level alone is resolved once for all the items.
	const cache: ResolutionCache = new Map();
	const weight = roundCheckCost(definition);
	for (const [i, entry] of items.entries()) {
		let item: unknown;
		try {
			item = itemOfEntry((key) => set.parseItem(key), entry, i);
		} catch (error) {
			return (error as Error).message;
		}
		const field = `items[${i}] (${JSON.stringify(itemEntryKey(entry))})`;
		const unplayable = set.itemProblem?.(item);
		if (unplayable) return `${field}: ${unplayable}`;
		if (round === undefined) continue;
		for (let level = 0; level <= highest; level++) {
			for (const at of itemLevels) {
				const planned: PlannedItem = {
					exerciseId: definition.id,
					skill: definition.practices,
					exerciseLevel: level,
					...(at.level !== undefined && { level: at.level }),
					item,
					phase: 'free',
					temperature: 'hot',
					leadBeats: at.leadBeats
				};
				budget.charge(weight);
				let compiled: number;
				try {
					compiled = compileRound(definition, planned, meter, {
						previewBeats: definition.flow?.previewBeats ?? 0,
						fromRunStart: null,
						cache,
						maxExpectations: budget.left
					}).expectations.length;
				} catch (error) {
					// What the check could not afford: the file's budget says so.
					if (error instanceof RoundCheckExceeded) budget.charge(error.cost);
					// The compiler names the exercise too: it is named once.
					const problem = (error as Error).message.replace(`${definition.id}: `, '');
					return `${field} does not compile at exercise level ${level + 1}: ${problem}`;
				}
				budget.charge(compiledExtra(round, compiled));
			}
		}
	}
	return null;
}

/** Whether the round's first figure entry reads its figure on the item: an exercise session serves its figures. */
function servesFigures(definition: ExerciseDefinition): boolean {
	const expectations: unknown = definition.round?.expectations;
	if (!Array.isArray(expectations)) return false;
	const first = expectations.find((e) => isObject(e) && isFigureEntry(e as never));
	return isObject(first) && isObject(first.figure) && 'item' in first.figure;
}

/**
 * Why a figure an exercise session serves cannot be played, for an exercise that lists no items
 * and whose round reads its figure on the item (`figureItemsAt`, what the session serves): at an
 * exercise level, no figure that fits its round, or a figure's round that does not compile there
 * (a round that would expand past `MAX_FIGURE_ROUND_NOTES` among them), naming the figure and the
 * level. Each round charged to the file's budget before it is compiled.
 */
function servedFiguresProblem(definition: ExerciseDefinition, budget: CheckBudget): string | null {
	if (definition.items !== undefined || definition.passages !== undefined) return null;
	if (definition.round === undefined || !servesFigures(definition)) return null;
	const meter = definition.meter ?? METER_4_4;
	const highest = exerciseLevelsOf(definition).length - 1;
	const cache: ResolutionCache = new Map();
	const weight = roundCheckCost(definition);
	const named = (error: unknown) => (error as Error).message.replace(`${definition.id}: `, '');
	for (let level = 0; level <= highest; level++) {
		let served: ReturnType<typeof figureItemsAt>;
		try {
			served = figureItemsAt(definition, level, meter);
		} catch (error) {
			if (!(error instanceof RoundCompileError)) throw error;
			return `the round does not compile at exercise level ${level + 1}: ${named(error)}`;
		}
		if (served === null) return null;
		if (served.length === 0) return `no figure fits the round at exercise level ${level + 1}`;
		for (const { id, item } of served) {
			const planned: PlannedItem = {
				exerciseId: definition.id,
				skill: definition.practices,
				exerciseLevel: level,
				item,
				phase: 'free',
				temperature: 'hot',
				leadBeats: null
			};
			budget.charge(weight);
			let compiled: number;
			try {
				compiled = compileRound(definition, planned, meter, {
					previewBeats: definition.flow?.previewBeats ?? 0,
					fromRunStart: null,
					cache,
					maxExpectations: budget.left
				}).expectations.length;
			} catch (error) {
				if (error instanceof RoundCheckExceeded) budget.charge(error.cost);
				if (!(error instanceof RoundCompileError)) throw error;
				return `figures (${JSON.stringify(id)}) does not compile at exercise level ${level + 1}: ${named(error)}`;
			}
			budget.charge(compiledExtra(definition.round, compiled));
		}
	}
	return null;
}

/**
 * Why a passage's member cannot be played: the round of a member of an index's first passage
 * (first parameters for ordinary rounds, every variant and level for continuous passages) does not compile, naming the
 * member, its rank and the index. More rounds than `MAX_PASSAGE_ROUND_CHECKS` are refused, counted once
 * the first passages' members are read and before any round is compiled. An index whose first
 * passage has no member, or that cannot be read (`isUnplayable`), is left to the source, which
 * skips it at play. Checked once the round and the passages are known to be valid.
 */
function passageRoundsProblem(definition: ExerciseDefinition, budget: CheckBudget): string | null {
	const { passages, round } = definition;
	if (passages === undefined || round === undefined) return null;
	const derivation = passageDerivation(passages.members.family);
	if (!derivation) return null;
	// A mode that plays a whole passage as one round checks the composition, not each member.
	const whole = wholePassageMode(round.policy.pairing.mode);
	if (whole) {
		const problem = continuousProblem(definition);
		if (problem) return problem;
	}
	const indices = passageIndices(definition);
	const levelCount = whole ? exerciseLevelsOf(definition).length : 1;
	// A saved cursor can resume at a different value in each list. Bound all
	// variants before expanding them, including empty or unplayable selections.
	const lists = Object.entries(passages.each ?? {});
	let variants = 1;
	if (whole)
		for (const [, values] of lists) {
			variants *= values.length;
			if (variants * indices.length * levelCount > MAX_PASSAGE_ROUND_CHECKS)
				return `passages.each gives more than ${MAX_PASSAGE_ROUND_CHECKS} index and level combinations`;
		}
	const firsts: { index: PassageIndex; members: Member[]; each: Record<string, unknown> }[] = [];
	let count = 0;
	for (let variant = 0; variant < variants; variant++) {
		let cursor = variant;
		const each =
			variant === 0
				? firstEach(definition)
				: Object.fromEntries(
						lists.map(([name, values]) => {
							const value = values[cursor % values.length];
							cursor = Math.floor(cursor / values.length);
							return [name, value];
						})
					);
		for (const index of indices) {
			let members: Member[];
			try {
				members = passageMembers(definition, index, each);
			} catch (error) {
				if (isUnplayable(error)) continue;
				throw error;
			}
			count += members.length * levelCount;
			if (whole && count > MAX_PASSAGE_ROUND_CHECKS)
				return `passages gives more than ${MAX_PASSAGE_ROUND_CHECKS} continuous member checks`;
			if (members.length > 0) firsts.push({ index, members, each });
		}
	}
	if (count > MAX_PASSAGE_ROUND_CHECKS)
		return `passages gives ${count} rounds to check in the first passage of each index, more than ${MAX_PASSAGE_ROUND_CHECKS}`;
	// What depends on a level alone is resolved once for all the members.
	const cache: ResolutionCache = new Map();
	const weight = roundCheckCost(definition);
	for (const { index, members, each } of firsts) {
		if (whole) {
			// A level may override the material, length or window of any member.
			const items = members.map((member) => derivation.itemOf(member));
			budget.charge(weight * members.length * levelCount);
			for (let level = 0; level < levelCount; level++) {
				try {
					compileContinuousPassage(
						definition,
						continuousRound(definition, index, each, items, level),
						definition.meter ?? METER_4_4,
						{
							previewBeats: definition.flow?.previewBeats ?? 0,
							fromRunStart: null,
							cache,
							maxExpectations: budget.left
						}
					);
				} catch (error) {
					if (error instanceof RoundCheckExceeded) budget.charge(error.cost);
					if (!isUnplayable(error)) throw error;
					const problem = (error as Error).message.replace(`${definition.id}: `, '');
					return `passages of index ${index.key} does not compile whole at level ${level + 1}: ${problem}`;
				}
			}
			continue;
		}
		for (const [rank, member] of members.entries()) {
			budget.charge(weight);
			let compiled: number;
			try {
				const item = derivation.itemOf(member);
				compiled = compilePassageRound(
					definition,
					passageRound(definition, index, each, item, rank, members.length),
					cache,
					budget.left
				).expectations.length;
			} catch (error) {
				if (error instanceof RoundCheckExceeded) budget.charge(error.cost);
				if (!isUnplayable(error)) throw error;
				// The compiler names the exercise too: it is named once.
				const problem = (error as Error).message.replace(`${definition.id}: `, '');
				return `passages.members[${rank}] (${JSON.stringify(member.id)}) of index ${index.key} does not compile: ${problem}`;
			}
			budget.charge(compiledExtra(round, compiled));
		}
	}
	return null;
}

/** How an exercise is checked: the sensors the session has, and the budget of its file. */
export interface ExerciseCheckOptions extends RoundCheckOptions {
	/**
	 * What checking its file may still cost, charged before each round compiled; absent: a budget
	 * of its own. Once spent, the exercise is refused in its words.
	 */
	budget?: CheckBudget;
}

/**
 * Null when the engine can run the exercise, else what it cannot run, naming the exercise and the
 * field: more to check than the limits allow (`limitsProblem`, before any other check), a tempo not positive, a ladder it cannot climb, a figure or form note impossible on its
 * string, shapes with one id or no note (`shapesProblem`), levels it cannot resolve (`levelsProblem`),
 * windows or settings that are no counts, a malformed meter, a preview before nothing, a round
 * template (`roundProblem`; `options.sensors`: the sensors the session has), the passages it
 * writes (`passagesProblem`), an item it lists (`itemsProblem`), a figure its session serves
 * (`servedFiguresProblem`), the round of a member of an
 * index's first passage (`passageRoundsProblem`), more rounds compiled than its file's check
 * budget leaves (`options.budget`, `MAX_FILE_CHECK_COST`). It never
 * judges what an exercise is worth: anything runnable passes.
 */
export function validateExercise(
	definition: ExerciseDefinition,
	options: ExerciseCheckOptions = {}
): string | null {
	const budget = options.budget ?? new CheckBudget();
	const checked = (): string | null => {
		const retired = retiredProblem(definition);
		if (retired !== null) return retired;
		const limits = limitsProblem(definition);
		if (limits !== null) return limits;
		if (definition.meter !== undefined) {
			const meter = validateMeter(definition.meter);
			if (meter !== null) return `meter ${meter}`;
		}
		const flow = definition.flow;
		// Beats are counted whole on the transport.
		if (flow?.previewBeats !== undefined && !naturalNumber(flow.previewBeats)) {
			return `flow.previewBeats must be a non-negative integer, got ${flow.previewBeats}`;
		}
		if (flow?.scene !== undefined && !SCENES.includes(flow.scene)) {
			return `flow.scene must be one of ${SCENES.join(', ')}, got ${flow.scene}`;
		}
		if (flow?.briefing !== undefined && !BRIEFINGS.includes(flow.briefing)) {
			return `flow.briefing must be one of ${BRIEFINGS.join(', ')}, got ${String(flow.briefing)}`;
		}
		if (flow?.levelChange !== undefined && !LEVEL_CHANGES.includes(flow.levelChange)) {
			return `flow.levelChange must be one of ${LEVEL_CHANGES.join(', ')}, got ${String(flow.levelChange)}`;
		}
		if (flow?.demonstration !== undefined && typeof flow.demonstration !== 'boolean') {
			return `flow.demonstration must be true or false, got ${String(flow.demonstration)}`;
		}
		const progression = progressionProblem(definition);
		if (progression !== null) return progression;
		// A descriptive verdict decides nothing globally: no automatic progression, no pass
		// threshold, no repetition is read on its observations.
		const verdictId = definition.round?.policy.verdict;
		if (verdictId !== undefined && ROUND_MODES.verdicts[verdictId]?.descriptive === true) {
			if (hasSkill(definition.practices) && skillById(definition.practices).memory)
				return 'round.policy.verdict is descriptive on a skill with cards';
			if (progressionOf(definition) === 'automatic') {
				return 'progression is automatic on a descriptive verdict, which decides nothing';
			}
			if (definition.passages?.passes !== undefined || definition.passages?.again !== undefined) {
				return 'passes and again are refused on a descriptive verdict';
			}
		}
		const memory = memoryProblem(definition);
		if (memory !== null) return memory;
		const params = paramsProblem(definition);
		if (params !== null) return params;
		// Every level resolved, here and in the sweeps of the selections: charged before.
		budget.charge(levelsCheckCost(definition));
		const levels = levelsProblem(definition);
		if (levels !== null) return levels;
		const figures = figuresProblem(definition);
		if (figures !== null) return figures;
		const shapes = shapesProblem(definition);
		if (shapes !== null) return shapes;
		// Before the round, whose selections read the passage params; the levels swept for the
		// members' selection serve the round's.
		const sweep: LevelSweep = new Map();
		const passages = passagesProblem(definition, sweep);
		if (passages !== null) return passages;
		return (
			roundProblem(definition, options, sweep) ??
			itemsProblem(definition, budget) ??
			servedFiguresProblem(definition, budget) ??
			passageRoundsProblem(definition, budget)
		);
	};
	let problem: string | null;
	try {
		problem = budget.refusal ?? checked();
	} catch (error) {
		if (!(error instanceof CheckBudgetExceeded)) throw error;
		problem = error.message;
	}
	return problem === null ? null : `${definition.id}: ${problem}`;
}
