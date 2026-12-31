import { isGraded, type Attempt } from '$lib/domain/types';
import type { CycleFailure, MeasureId, Measures } from '$lib/domain/time';
import type { Segment, SeriesEnd } from './trace';

export interface RunSummary {
	/** The run's segment id: its take is kept under it. */
	id: number;
	/** The exercise the run played: its own, else its series'. */
	exerciseId: string;
	level: number;
	ended: 'done' | 'interrupted';
	/** Rounds judged (a round cut short is not). */
	rounds: number;
	/** Rounds graded globally; a descriptive round is played but not graded. */
	graded: number;
	successes: number;
	/** Mean of each measure over the run's rounds that have it. */
	measures: Measures;
	/** Its failed rounds, with the reasons a cycle gives (none for a response round). */
	failed: { attemptId: number; reasons: CycleFailure[] }[];
}

export interface SeriesSummary {
	/** The series' exercise; for a series of several, which names none, its first run's. */
	exerciseId: string;
	ended: SeriesEnd | 'quit';
	/** Level of each run in order, repeats merged: [0, 1, 0] = up, then down again. */
	levels: number[];
	rounds: number;
	/** Rounds graded globally; a descriptive round is played but not graded. */
	graded: number;
	successes: number;
	listens: number;
	/** Time in rounds over the series' time, 0..1. */
	playedShare: number;
	runs: RunSummary[];
}

function descendants(segment: Segment): Segment[] {
	return segment.children.flatMap((child) => [child, ...descendants(child)]);
}

function reasonsOf(attempt: Attempt | undefined): CycleFailure[] {
	const value = attempt?.verdict?.value as { passed?: boolean; reasons?: CycleFailure[] } | null;
	return value && value.passed === false && Array.isArray(value.reasons) ? value.reasons : [];
}

function meanMeasures(attempts: readonly Attempt[]): Measures {
	const sums = new Map<MeasureId, { total: number; count: number; unit: string }>();
	for (const attempt of attempts) {
		for (const [id, measure] of Object.entries(attempt.measures) as [
			MeasureId,
			{ value: number; unit: string }
		][]) {
			const sum = sums.get(id) ?? { total: 0, count: 0, unit: measure.unit };
			sum.total += measure.value;
			sum.count += 1;
			sums.set(id, sum);
		}
	}
	return Object.fromEntries(
		[...sums].map(([id, { total, count, unit }]) => [id, { value: total / count, unit }])
	) as Measures;
}

/**
 * A series as its trace and its attempts tell it: by run, with what changed. Any
 * series: a round is a cycle or a response round alike, its measures and reasons as it has them.
 */
export function summarizeSeries(input: {
	series: Segment;
	attempts: readonly Attempt[];
}): SeriesSummary {
	const { series } = input;
	const byId = new Map(input.attempts.map((attempt) => [attempt.id, attempt]));
	const all = descendants(series);
	const rounds = all.filter((segment) => segment.role === 'round');
	const attemptOf = (round: Segment) =>
		round.attemptId === undefined ? undefined : byId.get(round.attemptId);
	const played = rounds.map(attemptOf).filter((a): a is Attempt => a !== undefined);

	const runs: RunSummary[] = all
		.filter((segment) => segment.role === 'run')
		.map((run) => {
			const own = descendants(run).filter((segment) => segment.role === 'round');
			const attempts = own.map(attemptOf).filter((a): a is Attempt => a !== undefined);
			return {
				id: run.id,
				exerciseId: run.exerciseId ?? series.exerciseId ?? '',
				level: run.level ?? 0,
				ended: run.ended,
				// Judged rounds only: a round cut by a pause or a quit has no attempt.
				rounds: attempts.length,
				graded: attempts.filter(isGraded).length,
				successes: attempts.filter((attempt) => attempt.success === true).length,
				measures: meanMeasures(attempts),
				failed: attempts
					.filter((attempt) => attempt.success === false && attempt.id !== undefined)
					.map((attempt) => ({ attemptId: attempt.id as number, reasons: reasonsOf(attempt) }))
			};
		});

	const levels: number[] = [];
	for (const run of runs) if (levels.at(-1) !== run.level) levels.push(run.level);
	const length = series.endS - series.startS;
	const inRounds = rounds.reduce((sum, round) => sum + (round.endS - round.startS), 0);

	return {
		exerciseId: series.exerciseId ?? runs[0]?.exerciseId ?? '',
		ended: series.reason ?? 'quit',
		levels,
		rounds: played.length,
		graded: played.filter(isGraded).length,
		successes: played.filter((attempt) => attempt.success === true).length,
		listens: all.filter((segment) => segment.role === 'listen').length,
		playedShare: length > 0 ? inRounds / length : 0,
		runs
	};
}
