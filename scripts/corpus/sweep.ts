import type {
	ChordCandidate,
	ChordReport
} from '../../src/lib/application/ports/ChordVerifierPort.ts';
import type { TakeEvent } from './loadTake.ts';
import { classify, decideAt, type Outcome } from './score.ts';

/** The window lengths each attack is read at, plus its last reading (`'final'`). */
export const WINDOWS_MS: readonly (number | 'final')[] = [250, 500, 1000, 2000, 'final'];

/** The acceptance thresholds the decision rule is replayed at. */
export const THRESHOLDS: readonly number[] = [
	0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9
];

/** The leads the best candidate must hold over the runner-up. */
export const MARGINS: readonly number[] = [0, 0.01, 0.02, 0.05, 0.1];

/**
 * The reading of an attack a window stands for: the one whose `windowMs` sits closest to W, and
 * the last reading in array order for `'final'` (a report stream may mix final and non-final
 * readings). Ties keep the earliest reading.
 */
function readingOf(reports: readonly ChordReport[], window: number | 'final'): ChordReport {
	if (window === 'final') {
		const last = reports.at(-1);
		if (!last) throw new Error('outcomesOf: no reading to sweep');
		return last;
	}
	let closest: ChordReport | undefined;
	for (const report of reports) {
		const distance = Math.abs(report.windowMs - window);
		if (!closest || distance < Math.abs(closest.windowMs - window)) closest = report;
	}
	if (!closest) throw new Error('outcomesOf: no reading to sweep');
	return closest;
}

/**
 * The whole threshold × margin sweep of one judged event, over one replay's readings: scores do
 * not depend on the decision rule, so this is pure post-processing. Each window contributes one
 * outcome per grid pair, decided by `decideAt` on the reading's first variant's scores (the
 * harness runs a single variant) and classified by `classify` — out-of-range events flow through
 * and come out excluded. Each outcome also carries whether the expected chord held the best
 * score of its reading (production tie-break included), the « sait et se tait » signature the
 * report's conclusions read when the target is missed.
 */
export function outcomesOf(
	reports: readonly ChordReport[],
	event: TakeEvent,
	candidates: readonly ChordCandidate[],
	takeId: string,
	condition: string
): Outcome[] {
	const expected = candidates
		.filter((candidate) => candidate.kind === 'expected')
		.map((candidate) => candidate.id);
	const isExpected = new Set(expected);
	const outcomes: Outcome[] = [];
	for (const window of WINDOWS_MS) {
		const reading = readingOf(reports, window);
		const scores = reading.variants[0]?.scores ?? {};
		// The production ranking: by score, ties to the expected candidate.
		const ranked = Object.entries(scores).sort(
			([aId, aScore], [bId, bScore]) =>
				bScore - aScore || Number(isExpected.has(bId)) - Number(isExpected.has(aId))
		);
		const expectedBest = ranked.length > 0 && isExpected.has(ranked[0][0]);
		for (const threshold of THRESHOLDS) {
			for (const margin of MARGINS) {
				const decided = decideAt(scores, expected, { threshold, margin });
				outcomes.push({
					condition,
					relation: classify(decided, event, candidates),
					windowMs: reading.windowMs,
					takeId,
					eventIndex: event.index,
					threshold,
					margin,
					expectedBest
				});
			}
		}
	}
	return outcomes;
}
