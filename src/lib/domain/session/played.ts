import { findExercise } from '$lib/domain/exercise/registry';
import { gridById, gridChanges } from '$lib/domain/grid';
import {
	isGraded,
	type Attempt,
	type Execution,
	type ExerciseId,
	type PhrasePassageDetail,
	type PlayedExercise
} from '$lib/domain/types';
import {
	phraseCounts,
	phraseReportOf,
	type PhraseCounts
} from '$lib/domain/time/modes/phraseVerdict';
import { isChange, passageIdOf } from './misses';

/** An exercise and scope, as a line of the summary is keyed. */
interface Played {
	exerciseId: ExerciseId;
	scope?: string;
}

const keyOf = ({ exerciseId, scope }: Played) => `${exerciseId}\u0000${scope ?? ''}`;

/** The symbol of the change an attack belongs to, when the conserved data still names it. */
function changeSymbol(attempt: Attempt, rank: number): string | null {
	const data = attempt.data as { passage?: { items?: readonly unknown[] } } | null;
	const item = data?.passage?.items?.[rank] as { grid?: unknown; index?: unknown } | undefined;
	if (typeof item?.grid !== 'string' || typeof item.index !== 'number') return null;
	try {
		return gridChanges(gridById(item.grid))[item.index]?.symbol ?? null;
	} catch {
		// The grid is gone: nothing is invented.
		return null;
	}
}

/** The pitch an answer names, as MIDI; null when it names none. */
function midiOf(answer: unknown): number | null {
	if (typeof answer !== 'object' || answer === null) return null;
	const midi = (answer as { midi?: unknown }).midi;
	return typeof midi === 'number' && Number.isInteger(midi) ? midi : null;
}

/**
 * The ranges a conserved plan record knows, as change ranks; null when the plan is absent or
 * unreadable. A phrase round takes one range per member, so a range's rank is its expectation's.
 * Anything but ranges (a point, free time) makes the record unreadable here: no silence invented.
 */
function planRangeCount(attempt: Attempt): number | null {
	const plan = attempt.plan as { expectations?: unknown } | null;
	if (typeof plan !== 'object' || plan === null || !Array.isArray(plan.expectations)) return null;
	for (const expectation of plan.expectations) {
		if (typeof expectation !== 'object' || expectation === null) return null;
		const { at, span } = expectation as { at?: unknown; span?: unknown };
		if (
			typeof at !== 'string' ||
			typeof span !== 'object' ||
			span === null ||
			typeof (span as { until?: unknown }).until !== 'string'
		) {
			return null;
		}
	}
	return plan.expectations.length === 0 ? null : plan.expectations.length;
}

/**
 * Whether a passage passed: the share of its graded changes right and in time of at least
 * `passes`, its exercise's threshold; null when no change was graded (neither passed nor failed).
 */
function passagePassed(passes: number, attempts: readonly Attempt[]): boolean | null {
	const graded = attempts.filter(isGraded);
	if (graded.length === 0) return null;
	return graded.filter((attempt) => attempt.success === true).length / graded.length >= passes;
}

/**
 * A session by exercise and scope (spec 2026-11-18, § 8), whatever its exercises, a file defining
 * them or not: a line per exercise and scope with a round played (and the exercise played alone,
 * `alone`, without one when its level is told), in the order first met (its executions, then its
 * attempts). Each line: its rounds and those passed, its level (`level`, when the caller knows
 * it), the tempo of its first round (its execution's, else its first round's) and of its last,
 * whether its rounds were played in passages (`inPassages`: a round outside a passage of such a
 * line is not counted) and its passages played and passed when a file still defines its
 * exercise's threshold (a change stored before the passages grouped by the passage it kept).
 */
export function summarizePlayed(input: {
	executions: readonly Execution[];
	attempts: readonly Attempt[];
	/** The exercise the session played alone: its line is kept with no round when its level is told. */
	alone?: ExerciseId;
	/** The level a line held at the end; null (the default) when it is not told. */
	level?(played: Played): PlayedExercise['level'];
}): PlayedExercise[] {
	const order = new Map<string, Played>();
	const meet = ({ exerciseId, scope }: Played) => {
		const played = { exerciseId, ...(scope !== undefined && scope !== '' && { scope }) };
		if (!order.has(keyOf(played))) order.set(keyOf(played), played);
	};
	input.executions.forEach(meet);
	input.attempts.forEach(meet);
	if (input.alone !== undefined) meet({ exerciseId: input.alone });

	return [...order.values()].flatMap((played) => {
		const key = keyOf(played);
		const own = input.attempts.filter((attempt) => keyOf(attempt) === key);
		const changes = own.filter(isChange);
		const rounds = changes.length > 0 ? changes : own;
		const level = input.level?.(played) ?? null;
		if (rounds.length === 0 && !(played.exerciseId === input.alone && level !== null)) return [];
		const execution = input.executions.find((each) => keyOf(each) === key);
		const first = execution
			? execution.tempoBpm
			: (rounds.find((attempt) => attempt.tempoBpm !== null)?.tempoBpm ?? null);
		const last = rounds.at(-1)?.tempoBpm ?? first;
		// An exercise no file defines leaves its threshold unknown (an attempt keeps none): its
		// passages are not counted. One a file defines passes at its `passes`, else the format's 1.
		const definition = findExercise(played.exerciseId);
		const passes = definition ? (definition.passages?.passes ?? 1) : undefined;
		let passages: PlayedExercise['passages'] = null;
		if (changes.length > 0 && passes !== undefined) {
			const byPassage = new Map<string, Attempt[]>();
			for (const attempt of changes) {
				const id = passageIdOf(attempt);
				byPassage.set(id, [...(byPassage.get(id) ?? []), attempt]);
			}
			const decided = [...byPassage.values()].map((each) => passagePassed(passes, each));
			passages = {
				played: byPassage.size,
				graded: decided.filter((passed) => passed !== null).length,
				passed: decided.filter((passed) => passed === true).length
			};
		}
		const graded = rounds.filter(isGraded);
		const passed = graded.filter((attempt) => attempt.success === true);
		// The descriptive counts of the line's phrase rounds, summed from their reports; each
		// attack counted once, after its revisions. Each passage also keeps its detail.
		let phrase: PhraseCounts | undefined;
		let phrasePassages: PhrasePassageDetail[] | undefined;
		for (const attempt of rounds) {
			const report = phraseReportOf(attempt.verdict);
			if (!report) continue;
			const counts = phraseCounts(report);
			const sum = phrase ?? { attacks: 0, readable: 0, admitted: 0, placed: 0 };
			phrase = {
				attacks: sum.attacks + counts.attacks,
				readable: sum.readable + counts.readable,
				admitted: sum.admitted + counts.admitted,
				placed: sum.placed + counts.placed
			};
			const data = attempt.data as { passage?: { id?: unknown } } | null;
			const rangeCount = planRangeCount(attempt);
			(phrasePassages ??= []).push({
				passage: typeof data?.passage?.id === 'string' ? data.passage.id : '',
				attacks: report.attacks.map((attack) => ({
					change: attack.expectation,
					symbol: changeSymbol(attempt, attack.expectation),
					readable: attack.readable,
					midi: attack.judged === null ? null : midiOf(attack.judged.answer),
					admitted: attack.judged?.correct ?? null,
					placement: attack.placement,
					offsetMs: attack.offsetMs
				})),
				...(rangeCount !== null && {
					ranges: Array.from({ length: rangeCount }, (_, change) => ({
						change,
						symbol: changeSymbol(attempt, change)
					}))
				})
			});
		}
		return [
			{
				...played,
				rounds: rounds.length,
				graded: graded.length,
				passed: passed.length,
				...(phrase && { phrase }),
				...(phrasePassages && { phrasePassages }),
				level,
				tempo: first === null || last === null ? null : { first, last },
				inPassages: changes.length > 0,
				passages
			}
		];
	});
}
