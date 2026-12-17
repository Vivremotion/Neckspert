import { describe, expect, it } from 'vitest';
import {
	FIRST_READING_MS,
	JUDGE_EVERY_MS,
	LAST_READING_MS,
	NOTHING_FINAL_MS,
	STABLE_READINGS
} from '../../src/lib/infrastructure/audio/chords/constants.ts';
import type {
	ChordCandidate,
	ChordReport
} from '../../src/lib/application/ports/ChordVerifierPort.ts';
import type { TakeEvent } from './loadTake';
import {
	MARGINS,
	THRESHOLDS,
	WINDOWS_MS,
	firstFinalOutcomesOf,
	outcomesOf,
	readingsOf
} from './sweep';

/** A minimal take event carrying only what scoring reads: the expected voicing's midi notes. */
function eventOf(midi: number[], index = 0): TakeEvent {
	return {
		index,
		kind: 'chord',
		voicing: {
			chord: 'Am',
			root: 'A',
			quality: 'minor',
			rootString: 5,
			frets: midi.map((m) => m - 40),
			midi
		},
		note: null,
		previous: null,
		ringing: '—',
		beat: index + 1,
		timeSec: index + 1,
		ok: true
	};
}

function candidateOf(id: string, kind: string): ChordCandidate {
	return { id, kind, notes: [] };
}

const CANDIDATES = [
	candidateOf('exp', 'expected'),
	candidateOf('other', 'other'),
	candidateOf('other2', 'other')
];
const EVENT = eventOf([57, 60, 64]);

/** The brief's fabricated scores: the expected candidate best at 0.32, the runner-up at 0.10. */
const SCORES = { exp: 0.32, other: 0.1 };

function reportOf(windowMs: number, final: boolean, scores: Record<string, number>): ChordReport {
	return {
		time: 1,
		windowMs,
		decided: null,
		final,
		variants: [{ id: 'v', decided: null, scores }]
	};
}

/** The two readings of one attack: an early one at 300 ms and the final one at 1200 ms. */
function reports(): ChordReport[] {
	return [reportOf(300, false, { ...SCORES }), reportOf(1200, true, { ...SCORES })];
}

/** The single outcome decided at the given window reading and sweep point. */
function outcomeAt(
	outcomes: ReturnType<typeof outcomesOf>,
	windowMs: number,
	threshold: number,
	margin: number
): ReturnType<typeof outcomesOf>[number] {
	const found = outcomes.find(
		(outcome) =>
			outcome.windowMs === windowMs && outcome.threshold === threshold && outcome.margin === margin
	);
	expect(
		found,
		`no outcome at window ${windowMs}, threshold ${threshold}, margin ${margin}`
	).toBeDefined();
	return found!;
}

describe('sweep grid', () => {
	it('exposes the brief’s windows, thresholds and margins verbatim', () => {
		expect([...WINDOWS_MS]).toEqual([250, 500, 1000, 2000, 'final']);
		expect([...THRESHOLDS]).toEqual([
			0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9
		]);
		expect([...MARGINS]).toEqual([0, 0.01, 0.02, 0.05, 0.1]);
	});
});

describe('outcomesOf', () => {
	it('yields one outcome per threshold × margin pair of the grid', () => {
		const outcomes = outcomesOf(reports(), EVENT, CANDIDATES, 'take-1', 'di_plaque');
		expect(outcomes).toHaveLength(THRESHOLDS.length * MARGINS.length * WINDOWS_MS.length);
		const pairs = new Set(outcomes.map((outcome) => `${outcome.threshold}|${outcome.margin}`));
		expect(pairs.size).toBe(THRESHOLDS.length * MARGINS.length);
		for (const threshold of THRESHOLDS) {
			for (const margin of MARGINS) {
				expect(pairs.has(`${threshold}|${margin}`)).toBe(true);
			}
		}
		expect(
			outcomes.every(
				(outcome) =>
					outcome.condition === 'di_plaque' &&
					outcome.takeId === 'take-1' &&
					outcome.eventIndex === 0
			)
		).toBe(true);
	});

	it('reads each window at its closest reading, and the final window at the last reading', () => {
		const outcomes = outcomesOf(reports(), EVENT, CANDIDATES, 'take-1', 'di_plaque');
		// The 300 ms reading is the closest to 250 and 500; the 1200 ms one to 1000 and 2000 —
		// and the final window takes the last reading in array order, the 1200 ms one.
		expect(outcomes.filter((outcome) => outcome.windowMs === 300)).toHaveLength(
			2 * THRESHOLDS.length * MARGINS.length
		);
		expect(outcomes.filter((outcome) => outcome.windowMs === 1200)).toHaveLength(
			3 * THRESHOLDS.length * MARGINS.length
		);
	});

	it('decides the expected chord at threshold 0.25 while the margin stays under the score gap', () => {
		const outcomes = outcomesOf(reports(), EVENT, CANDIDATES, 'take-1', 'di_plaque');
		// Best 0.32, runner-up 0.10: the 0.22 gap clears every margin the grid sweeps (≤ 0.1),
		// so all of them decide expected; the margin-driven 'none' starts past 0.22.
		for (const margin of MARGINS) {
			expect(outcomeAt(outcomes, 300, 0.25, margin).relation).toBe('expected');
		}
	});

	it('decides nothing once the threshold passes the best score', () => {
		const outcomes = outcomesOf(reports(), EVENT, CANDIDATES, 'take-1', 'di_plaque');
		for (const margin of MARGINS) {
			expect(outcomeAt(outcomes, 300, 0.35, margin).relation).toBe('none');
		}
	});

	it('scores each reading with its first variant', () => {
		const report: ChordReport = {
			time: 1,
			windowMs: 300,
			decided: null,
			final: false,
			variants: [
				{ id: 'a', decided: null, scores: { ...SCORES } },
				{ id: 'b', decided: null, scores: { exp: 0.05, other: 0.4 } }
			]
		};
		const outcomes = outcomesOf([report], EVENT, CANDIDATES, 'take-1', 'di_plaque');
		// The first variant decides expected; the second would decide 'other'.
		expect(outcomeAt(outcomes, 300, 0.25, 0).relation).toBe('expected');
	});

	it('lets an out-of-judge-range event flow through as excluded outcomes', () => {
		const outcomes = outcomesOf(
			reports(),
			eventOf([34, 41, 46]),
			CANDIDATES,
			'take-1',
			'di_plaque'
		);
		expect(outcomes).toHaveLength(THRESHOLDS.length * MARGINS.length * WINDOWS_MS.length);
		expect(outcomes.every((outcome) => outcome.relation === 'excluded')).toBe(true);
	});
});

/**
 * The production reading grid (`NnlsChordVerifier`'s scheduler): the first reading at
 * FIRST_READING_MS, then every multiple of JUDGE_EVERY_MS up to LAST_READING_MS — 200, 300,
 * 400 … 2000 (the adopted first reading, DECISION.md). A reading at 350 never occurs (300
 * steps to 400).
 */
const GRID: readonly number[] = [
	200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800,
	1900, 2000
];

/** The outcome decided at the given sweep point of a first-final sweep. */
function firstFinalAt(
	outcomes: ReturnType<typeof firstFinalOutcomesOf>,
	threshold: number,
	margin: number
): ReturnType<typeof firstFinalOutcomesOf>[number] {
	const found = outcomes.find(
		(outcome) => outcome.threshold === threshold && outcome.margin === margin
	);
	expect(found, `no first-final outcome at threshold ${threshold}, margin ${margin}`).toBeDefined();
	return found!;
}

describe('readingsOf', () => {
	it('keeps every reading of the production grid, in order — a 350 ms reading never exists', () => {
		const reports = GRID.map((ms) => reportOf(ms, false, { exp: 0.3, other: 0.1 }));
		const readings = readingsOf(reports);
		expect(readings.map((reading) => reading.windowMs)).toEqual([...GRID]);
		expect(readings[0].scores).toEqual({ exp: 0.3, other: 0.1 });
		// The grid pinned against the constants the production scheduler derives it from.
		expect(GRID[0]).toBe(FIRST_READING_MS);
		expect(GRID.at(-1)).toBe(LAST_READING_MS);
		expect(GRID).not.toContain(350);
		for (let i = 2; i < GRID.length; i++) {
			expect(GRID[i] - GRID[i - 1]).toBe(JUDGE_EVERY_MS);
		}
	});
});

describe('firstFinalOutcomesOf', () => {
	it('replays production finality: decided expected at the first reading is final, cause expected', () => {
		// The expected chord decided at the very first reading (200 ms, the adopted first
		// reading): production finalizes at once.
		const readings = readingsOf(GRID.map((ms) => reportOf(ms, false, { exp: 0.32, other: 0.1 })));
		const outcome = firstFinalOutcomesOf(readings, EVENT, CANDIDATES, 'take-1', 'di_plaque');
		const at = firstFinalAt(outcome, 0.25, 0);
		expect(at.windowMs).toBe(FIRST_READING_MS);
		expect(at.cause).toBe('expected');
		expect(at.relation).toBe('expected');
		expect(at.expectedBest).toBe(true);
	});

	it('replays the stable rule: three consecutive equal rejections finalize at the third, cause stable', () => {
		// 'other' decided at 250, 300 and 400 — the grid's third reading (STABLE_READINGS),
		// not a 350 ms one that the grid never produces.
		const readings = readingsOf(GRID.map((ms) => reportOf(ms, false, { exp: 0.1, other: 0.32 })));
		const outcome = firstFinalOutcomesOf(readings, EVENT, CANDIDATES, 'take-1', 'di_plaque');
		const at = firstFinalAt(outcome, 0.25, 0);
		expect(at.windowMs).toBe(GRID[STABLE_READINGS - 1]);
		expect(at.windowMs).toBe(400);
		expect(at.cause).toBe('stable');
		expect(at.relation).toBe('other');
	});

	it('counts only consecutive equal decisions toward the stable rule', () => {
		// 'other' at 250 and 300, then nothing at 400, then 'other' again at 500, 600, 700:
		// the null reading resets the count, so the third consecutive rejection lands at 700.
		const scores = (other: number) => ({ exp: 0.05, other });
		const reports = [
			reportOf(250, false, scores(0.32)),
			reportOf(300, false, scores(0.32)),
			reportOf(400, false, {}),
			reportOf(500, false, scores(0.32)),
			reportOf(600, false, scores(0.32)),
			reportOf(700, false, scores(0.32))
		];
		const outcome = firstFinalOutcomesOf(
			readingsOf(reports),
			EVENT,
			CANDIDATES,
			'take-1',
			'di_plaque'
		);
		const at = firstFinalAt(outcome, 0.25, 0);
		expect(at.windowMs).toBe(700);
		expect(at.cause).toBe('stable');
	});

	it('replays the nothing rule: null decisions finalize at NOTHING_FINAL_MS, cause nothing', () => {
		// Scores empty: every reading decides null. Nothing finalizes before NOTHING_FINAL_MS
		// (the outcome's window pins it to exactly that reading of the grid), then it does.
		const readings = readingsOf(GRID.map((ms) => reportOf(ms, false, {})));
		const outcome = firstFinalOutcomesOf(readings, EVENT, CANDIDATES, 'take-1', 'di_plaque');
		const at = firstFinalAt(outcome, 0.35, 0);
		expect(at.windowMs).toBe(NOTHING_FINAL_MS);
		expect(at.cause).toBe('nothing');
		expect(at.relation).toBe('none');
	});

	it('replays the last rule: a window no rule ever finalized closes at LAST_READING_MS, cause last', () => {
		// The judge keeps deciding, but never the expected chord and never the same wrong shape
		// three readings in a row: no rule fires until the grid's last reading.
		const alternate = (flip: boolean) =>
			flip ? { other: 0.32, other2: 0.1, exp: 0.05 } : { other: 0.1, other2: 0.32, exp: 0.05 };
		const readings = readingsOf(GRID.map((ms, i) => reportOf(ms, false, alternate(i % 2 === 0))));
		const outcome = firstFinalOutcomesOf(readings, EVENT, CANDIDATES, 'take-1', 'di_plaque');
		const at = firstFinalAt(outcome, 0.25, 0);
		expect(at.windowMs).toBe(LAST_READING_MS);
		expect(at.cause).toBe('last');
	});

	it('replays the last rule on a window cut short before NOTHING_FINAL_MS, cause last', () => {
		// Production closes a window early when a new attack comes or the take ends: the
		// readings stop, and the last one is final because no reading follows. Null decisions
		// throughout, stream cut at 400 ms — before NOTHING_FINAL_MS.
		const readings = readingsOf([250, 300, 400].map((ms) => reportOf(ms, false, {})));
		const outcome = firstFinalOutcomesOf(readings, EVENT, CANDIDATES, 'take-1', 'di_plaque');
		const at = firstFinalAt(outcome, 0.35, 0);
		expect(at.windowMs).toBe(400);
		expect(at.cause).toBe('last');
		expect(at.relation).toBe('none');
	});

	it('yields one outcome per grid pair, each at the window that finalized it', () => {
		const readings = readingsOf(GRID.map((ms) => reportOf(ms, false, { exp: 0.32, other: 0.1 })));
		const outcomes = firstFinalOutcomesOf(readings, EVENT, CANDIDATES, 'take-1', 'di_plaque');
		expect(outcomes).toHaveLength(THRESHOLDS.length * MARGINS.length);
		const pairs = new Set(outcomes.map((outcome) => `${outcome.threshold}|${outcome.margin}`));
		expect(pairs.size).toBe(THRESHOLDS.length * MARGINS.length);
		const windows = new Set(readings.map((reading) => reading.windowMs));
		expect(outcomes.every((outcome) => windows.has(outcome.windowMs))).toBe(true);
		expect(
			outcomes.every(
				(outcome) =>
					outcome.condition === 'di_plaque' &&
					outcome.takeId === 'take-1' &&
					outcome.eventIndex === 0
			)
		).toBe(true);
	});
});
