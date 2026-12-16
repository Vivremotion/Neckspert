import type {
	ChordCandidate,
	ChordReport
} from '../../src/lib/application/ports/ChordVerifierPort.ts';
import {
	NOTHING_FINAL_MS,
	STABLE_READINGS
} from '../../src/lib/infrastructure/audio/chords/constants.ts';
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

/** The ids of the expected candidates: any of them decided is the right chord. */
function expectedIdsOf(candidates: readonly ChordCandidate[]): string[] {
	return candidates
		.filter((candidate) => candidate.kind === 'expected')
		.map((candidate) => candidate.id);
}

/** Whether the expected chord held the best score (production tie-break included). */
function expectedBestOf(
	scores: Readonly<Record<string, number>>,
	isExpected: ReadonlySet<string>
): boolean {
	// The production ranking: by score, ties to the expected candidate.
	const ranked = Object.entries(scores).sort(
		([aId, aScore], [bId, bScore]) =>
			bScore - aScore || Number(isExpected.has(bId)) - Number(isExpected.has(aId))
	);
	return ranked.length > 0 && isExpected.has(ranked[0][0]);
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
	const expected = expectedIdsOf(candidates);
	const isExpected = new Set(expected);
	const outcomes: Outcome[] = [];
	for (const window of WINDOWS_MS) {
		const reading = readingOf(reports, window);
		const scores = reading.variants[0]?.scores ?? {};
		const expectedBest = expectedBestOf(scores, isExpected);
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

/** One reading of an attack, as the first-final metric consumes it. */
export interface Reading {
	windowMs: number;
	scores: Readonly<Record<string, number>>;
}

/**
 * The readings of one round in chronological order (the replay emits them in order), each scored
 * by its first variant's scores — the harness runs a single variant, as `outcomesOf` reads them.
 * The grid is production's: a first reading at FIRST_READING_MS, then every multiple of
 * JUDGE_EVERY_MS up to LAST_READING_MS (250, 300, 400 … 2000 — a 350 ms reading never exists).
 */
export function readingsOf(reports: readonly ChordReport[]): Reading[] {
	return reports.map((report) => ({
		windowMs: report.windowMs,
		scores: report.variants[0]?.scores ?? {}
	}));
}

/**
 * The production first-final decision, replayed at every point of the sweep: production finalizes
 * a window as soon as no better reading can come (`NnlsChordVerifier.report`) — the decided
 * candidate is expected, or the same non-null decision held STABLE_READINGS readings in a row, or
 * nothing was decided for NOTHING_FINAL_MS, or the readings ran out (the grid's last reading at
 * LAST_READING_MS, or the window closed early by a new attack or the take's end). The harness
 * replays `decideAt` per grid pair on each reading — production decides through the active
 * variant's own threshold; here the thresholds are the derived points being measured — and
 * rebuilds `sameCount` exactly as `NnlsChordVerifier.report` does. Each pair yields one outcome,
 * at the window that finalized it, carrying the cause that finalized it: `expected`, `stable` or
 * `nothing` when one of those rules fired (in production's order — so a `stable` cause is always
 * a wrong candidate, the expected one having won the earlier rule), else `last` when only the
 * last-reading rule did.
 */
export function firstFinalOutcomesOf(
	readings: readonly Reading[],
	event: TakeEvent,
	candidates: readonly ChordCandidate[],
	takeId: string,
	condition: string
): Outcome[] {
	if (readings.length === 0) throw new Error('firstFinalOutcomesOf: no reading to sweep');
	const expected = expectedIdsOf(candidates);
	const isExpected = new Set(expected);
	const outcomes: Outcome[] = [];
	for (const threshold of THRESHOLDS) {
		for (const margin of MARGINS) {
			let previous: string | undefined;
			let sameCount = 0;
			for (let i = 0; i < readings.length; i++) {
				const reading = readings[i];
				const decided = decideAt(reading.scores, expected, { threshold, margin });
				// The same counter NnlsChordVerifier.report keeps: consecutive equal non-null
				// decisions accumulate, anything else restarts at one.
				sameCount = decided !== null && decided === previous ? sameCount + 1 : 1;
				previous = decided;
				const isLast = i === readings.length - 1;
				const finalized =
					isLast ||
					(decided !== null && isExpected.has(decided)) ||
					(decided !== null && sameCount >= STABLE_READINGS) ||
					(decided === null && reading.windowMs >= NOTHING_FINAL_MS);
				if (!finalized) continue;
				const cause: Outcome['cause'] =
					decided !== null && isExpected.has(decided)
						? 'expected'
						: decided !== null && sameCount >= STABLE_READINGS
							? 'stable'
							: decided === null && reading.windowMs >= NOTHING_FINAL_MS
								? 'nothing'
								: 'last';
				outcomes.push({
					condition,
					relation: classify(decided, event, candidates),
					windowMs: reading.windowMs,
					takeId,
					eventIndex: event.index,
					threshold,
					margin,
					expectedBest: expectedBestOf(reading.scores, isExpected),
					cause
				});
				break;
			}
		}
	}
	return outcomes;
}
