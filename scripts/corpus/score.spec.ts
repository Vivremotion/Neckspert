import { describe, expect, it } from 'vitest';
import { NOTE_HI, NOTE_LO } from '../../src/lib/infrastructure/audio/chords/constants.ts';
import type { ChordCandidate } from '../../src/lib/application/ports/ChordVerifierPort.ts';
import type { TakeEvent } from './loadTake';
import {
	aggregate,
	causeShares,
	classify,
	decideAt,
	inJudgeRange,
	operatingPoint,
	pointVerdict
} from './score';
import type { Outcome, Verdict } from './score';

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

function outcomeOf(
	relation: Verdict,
	point: { threshold: number; margin: number },
	condition = 'di_plaque',
	windowMs = 1000
): Outcome {
	return {
		condition,
		relation,
		windowMs,
		takeId: 'take-1',
		eventIndex: 0,
		threshold: point.threshold,
		margin: point.margin,
		expectedBest: false
	};
}

describe('inJudgeRange', () => {
	it('rejects a voicing whose lowest midi is under the production range', () => {
		expect(inJudgeRange(eventOf([34, 41, 46]))).toBe(false);
	});

	it('accepts a voicing entirely inside the judge range, bounds inclusive', () => {
		expect(inJudgeRange(eventOf([NOTE_LO, 43, 48]))).toBe(true);
		expect(inJudgeRange(eventOf([52, 67, NOTE_HI]))).toBe(true);
	});

	it('rejects a voicing whose highest midi is over the production range', () => {
		expect(inJudgeRange(eventOf([57, 64, 85]))).toBe(false);
	});
});

describe('classify', () => {
	const CANDIDATES = [
		candidateOf('0,1,2', 'expected'),
		candidateOf('3,4,5', 'other-inversion'),
		candidateOf('6,7,8', 'other-octave'),
		candidateOf('9,10,11', 'other-quality'),
		candidateOf('12,13,14', 'previous'),
		candidateOf('15,16,17', 'other')
	];

	it('maps a decided candidate to its relation by kind', () => {
		expect(classify('0,1,2', eventOf([57, 60, 64]), CANDIDATES)).toBe('expected');
		expect(classify('3,4,5', eventOf([57, 60, 64]), CANDIDATES)).toBe('inversion');
		expect(classify('6,7,8', eventOf([57, 60, 64]), CANDIDATES)).toBe('octave');
		expect(classify('9,10,11', eventOf([57, 60, 64]), CANDIDATES)).toBe('quality');
	});

	it('maps a wide-only decided candidate to previous or other by kind', () => {
		expect(classify('12,13,14', eventOf([57, 60, 64]), CANDIDATES)).toBe('previous');
		expect(classify('15,16,17', eventOf([57, 60, 64]), CANDIDATES)).toBe('other');
	});

	it('renders a null decision as none', () => {
		expect(classify(null, eventOf([57, 60, 64]), CANDIDATES)).toBe('none');
	});

	it('excludes an event whose voicing sits out of the judge range', () => {
		expect(classify('0,1,2', eventOf([34, 41, 46]), CANDIDATES)).toBe('excluded');
		expect(classify('0,1,2', eventOf([57, 64, 85]), CANDIDATES)).toBe('excluded');
	});

	it('throws on a decided id absent from the candidates', () => {
		expect(() => classify('99,99,99', eventOf([57, 60, 64]), CANDIDATES)).toThrow(/99,99,99/);
	});
});

describe('decideAt', () => {
	const SCORES = { best: 0.32, second: 0.1 };

	it('decides the best candidate over the threshold with the margin', () => {
		expect(decideAt(SCORES, ['best'], { threshold: 0.25, margin: 0.22 })).toBe('best');
	});

	it('rejects the best candidate under the threshold', () => {
		expect(decideAt(SCORES, ['best'], { threshold: 0.33, margin: 0 })).toBeNull();
	});

	it('rejects the best candidate lacking the margin over the runner-up', () => {
		expect(decideAt(SCORES, ['best'], { threshold: 0.25, margin: 0.23 })).toBeNull();
	});

	it('breaks score ties in favor of the expected candidate', () => {
		expect(decideAt({ other: 0.3, hit: 0.3 }, ['hit'], { threshold: 0.25, margin: 0 })).toBe('hit');
	});
});

describe('operatingPoint', () => {
	const P1 = { threshold: 0.2, margin: 0 };
	const P2 = { threshold: 0.3, margin: 0 };
	const P3 = { threshold: 0.4, margin: 0 };
	const P4 = { threshold: 0.5, margin: 0 };

	/** One expected decision per line, plus the given extra relations. */
	function lot(relation: Verdict, point: { threshold: number; margin: number }): Outcome[] {
		return Array.from({ length: 10 }, () => outcomeOf(relation, point));
	}

	it('picks the threshold maximizing TAR with FAR ≤ 2 % in every relation', () => {
		const outcomes = [
			// 0.2: a high TAR but one false accept of relation other (1/11 ≈ 9 %) — infeasible.
			...lot('expected', P1),
			outcomeOf('other', P1),
			// 0.3: an even higher TAR but one false accept of relation quality (1/12 ≈ 8 %) — infeasible.
			...lot('expected', P2),
			outcomeOf('expected', P2),
			outcomeOf('quality', P2),
			// 0.4: TAR 10/11 ≈ 91 %, no false accept — the best feasible point.
			...lot('expected', P3),
			outcomeOf('none', P3),
			outcomeOf('excluded', P3),
			// 0.5: feasible but a lower TAR (9/11 ≈ 82 %).
			...Array.from({ length: 9 }, () => outcomeOf('expected', P4)),
			outcomeOf('none', P4),
			outcomeOf('none', P4),
			outcomeOf('excluded', P4)
		];
		expect(operatingPoint(outcomes)).toEqual(P3);
	});

	it('breaks TAR ties toward the stricter threshold', () => {
		const outcomes = [
			...lot('expected', P3),
			outcomeOf('none', P3),
			outcomeOf('excluded', P3),
			...lot('expected', { threshold: 0.6, margin: 0 }),
			outcomeOf('none', { threshold: 0.6, margin: 0 }),
			outcomeOf('excluded', { threshold: 0.6, margin: 0 })
		];
		expect(operatingPoint(outcomes)).toEqual({ threshold: 0.6, margin: 0 });
	});
});

describe('pointVerdict', () => {
	it('reads as a recommendation only when the point is feasible and decides above chance', () => {
		expect(pointVerdict(0.5, true)).toBe('yes');
		expect(pointVerdict(0.05, true)).toBe('yes');
		// A point whose TAR is 0 % or near-0 must not read as one: labelled explicitly.
		expect(pointVerdict(0.049, true)).toBe('**rien ne décide**');
		expect(pointVerdict(0, true)).toBe('**rien ne décide**');
		// An infeasible point already says so, whatever its TAR.
		expect(pointVerdict(0, false)).toBe('**INFEASIBLE**');
	});
});

describe('aggregate', () => {
	it('renders one markdown row per condition, excluded events left out of TAR', () => {
		const outcomes = [
			// cond-a: one right, one excluded — TAR 100 %, not 50 %.
			outcomeOf('expected', { threshold: 0.4, margin: 0 }, 'cond-a'),
			outcomeOf('excluded', { threshold: 0.4, margin: 0 }, 'cond-a'),
			// cond-b: one right, one missed, one false accept of quality — TAR 1/3.
			outcomeOf('expected', { threshold: 0.4, margin: 0 }, 'cond-b'),
			outcomeOf('none', { threshold: 0.4, margin: 0 }, 'cond-b'),
			outcomeOf('quality', { threshold: 0.4, margin: 0 }, 'cond-b')
		];
		const report = aggregate(outcomes);
		const rows = report.split('\n').filter((line) => line.startsWith('|'));
		// Header, separator, one row per condition.
		expect(rows).toHaveLength(4);
		const header = rows[0];
		for (const relation of ['inversion', 'octave', 'quality', 'previous', 'other']) {
			expect(header).toContain(relation);
		}
		const rowA = rows.find((row) => row.includes('cond-a'));
		expect(rowA).toContain('100%');
		expect(rowA).toContain('1'); // the excluded event, counted but out of TAR
		const rowB = rows.find((row) => row.includes('cond-b'));
		expect(rowB).toContain('33.3%');
		expect(rowB).toContain('33.3%'); // TAR and the quality FAR, one third each
	});
});

describe('causeShares', () => {
	/** One first-final outcome of the given cause, in the given condition. */
	function outcomeWithCause(cause: NonNullable<Outcome['cause']>, condition = 'cond-a'): Outcome {
		return { ...outcomeOf('expected', { threshold: 0.4, margin: 0 }, condition), cause };
	}

	it('renders one row per condition with the share of each finalizing cause', () => {
		// cond-a: ten first-final outcomes — 5 finalized on the expected chord, 2 on a wrong
		// shape frozen by the stable rule, 2 on nothing, 1 on the last reading. cond-b: half
		// expected, half nothing, never stable nor last.
		const outcomes = [
			...Array.from({ length: 5 }, () => outcomeWithCause('expected', 'cond-a')),
			...Array.from({ length: 2 }, () => outcomeWithCause('stable', 'cond-a')),
			...Array.from({ length: 2 }, () => outcomeWithCause('nothing', 'cond-a')),
			outcomeWithCause('last', 'cond-a'),
			outcomeWithCause('expected', 'cond-b'),
			outcomeWithCause('nothing', 'cond-b')
		];
		const table = causeShares(outcomes);
		const rows = table.split('\n').filter((line) => line.startsWith('|'));
		// Header, separator, one row per condition.
		expect(rows).toHaveLength(4);
		const rowA = rows.find((row) => row.includes('cond-a'))!;
		expect(rowA).toContain('50%'); // attendues
		expect(rowA).toContain('20%'); // fausses stables
		expect(rowA).toContain('20%'); // rien
		expect(rowA).toContain('10%'); // dernière
		const rowB = rows.find((row) => row.includes('cond-b'))!;
		expect(rowB).toContain('50%');
		expect(rowB).toContain('0%');
	});

	it('renders a dash for a condition whose outcomes carry no cause', () => {
		// The fixed-window sweep's outcomes have no cause (the field is optional): no share
		// can be read from them, and the table says so instead of dividing by zero.
		const table = causeShares([outcomeOf('expected', { threshold: 0.4, margin: 0 }, 'cond-a')]);
		const row = table.split('\n').find((line) => line.includes('cond-a'))!;
		expect(row).toContain('—');
	});
});
