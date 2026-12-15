import { describe, expect, it } from 'vitest';
import type {
	ChordCandidate,
	ChordReport
} from '../../src/lib/application/ports/ChordVerifierPort.ts';
import type { TakeEvent } from './loadTake';
import { MARGINS, THRESHOLDS, WINDOWS_MS, outcomesOf } from './sweep';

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

const CANDIDATES = [candidateOf('exp', 'expected'), candidateOf('other', 'other')];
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
			eventOf([50, 59, 64]),
			CANDIDATES,
			'take-1',
			'di_plaque'
		);
		expect(outcomes).toHaveLength(THRESHOLDS.length * MARGINS.length * WINDOWS_MS.length);
		expect(outcomes.every((outcome) => outcome.relation === 'excluded')).toBe(true);
	});
});
