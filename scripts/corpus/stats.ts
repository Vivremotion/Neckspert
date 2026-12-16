import type { Outcome } from './score';

/**
 * TAR of one set of outcomes: the share of expected decisions among the judged ones, with
 * `excluded` outcomes outside the denominator. A set with no judged outcome (all excluded,
 * or empty) reads as TAR 0 — the caller's sets come from real takes, which decide something.
 */
function tar(outcomes: readonly Outcome[]): number {
	const judged = outcomes.filter((outcome) => outcome.relation !== 'excluded');
	if (judged.length === 0) return 0;
	return judged.filter((outcome) => outcome.relation === 'expected').length / judged.length;
}

/** The outcomes of one set, grouped by take: one bucket per takeId, the resampling unit. */
function byTake(outcomes: readonly Outcome[]): Outcome[][] {
	const takes = new Map<string, Outcome[]>();
	for (const outcome of outcomes) {
		const group = takes.get(outcome.takeId) ?? [];
		group.push(outcome);
		takes.set(outcome.takeId, group);
	}
	return [...takes.values()];
}

/** One bootstrap draw over one side: the takes drawn with replacement, pooled. */
function resample(takes: readonly Outcome[][], rng: () => number): Outcome[] {
	const pool: Outcome[] = [];
	for (let i = 0; i < takes.length; i++) {
		pool.push(...takes[Math.floor(rng() * takes.length)]);
	}
	return pool;
}

/** The q-quantile of a sorted sample, interpolated between the neighbouring order statistics. */
function percentile(sorted: readonly number[], q: number): number {
	const pos = q * (sorted.length - 1);
	const base = Math.floor(pos);
	const next = Math.min(base + 1, sorted.length - 1);
	return sorted[base]! + (pos - base) * (sorted[next]! - sorted[base]!);
}

/**
 * The take-level bootstrap of the TAR delta between two outcome sets, for the harness's small
 * corpus: draws `draws` (default 1000) resamples of each side's `takeId`s with replacement,
 * pools the drawn takes' outcomes, and reads TAR per side — expected share among the judged,
 * `excluded` outside every denominator — with `delta = tarA − tarB` per draw. `delta` is the
 * observed delta on the full sets; `lo` and `hi` are its CI at the 2.5th and 97.5th percentiles
 * of the bootstrap deltas. The rng is injectable (`Math.random` by default) so reports are
 * reproducible with a seeded one.
 */
export function bootstrapTarDelta(
	a: readonly Outcome[],
	b: readonly Outcome[],
	opts: { draws?: number; rng?: () => number } = {}
): { delta: number; lo: number; hi: number } {
	const draws = opts.draws ?? 1000;
	const rng = opts.rng ?? Math.random;
	const takesA = byTake(a);
	const takesB = byTake(b);
	const deltas: number[] = [];
	for (let i = 0; i < draws; i++) {
		deltas.push(tar(resample(takesA, rng)) - tar(resample(takesB, rng)));
	}
	deltas.sort((x, y) => x - y);
	return {
		delta: tar(a) - tar(b),
		lo: percentile(deltas, 0.025),
		hi: percentile(deltas, 0.975)
	};
}
