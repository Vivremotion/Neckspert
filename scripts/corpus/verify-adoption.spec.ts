import { describe, expect, it } from 'vitest';
import type { Outcome } from './score';
import { atPoint, readAt, tarOf } from './verify-adoption';

/** An outcome of the given relation at the 0.4/0.1 point, the rest filled in. */
function outcome(relation: Outcome['relation'], over: Partial<Outcome> = {}): Outcome {
	return {
		condition: 'di/plaque/ancrer',
		relation,
		windowMs: 300,
		takeId: 'take-1',
		eventIndex: 0,
		threshold: 0.4,
		margin: 0.1,
		expectedBest: relation === 'expected',
		...over
	};
}

describe('verify-adoption (the committed T9 control pass)', () => {
	it('tarOf reads the judged-only share of expected chords, 0 on an empty judged set', () => {
		// 2 expected of 3 judged: the excluded event is out of every denominator.
		expect(tarOf([outcome('expected'), outcome('expected'), outcome('inversion')])).toBeCloseTo(
			2 / 3
		);
		expect(tarOf([outcome('excluded'), outcome('excluded')])).toBe(0);
		expect(tarOf([])).toBe(0);
	});

	it('atPoint keeps only the outcomes of the exact threshold × margin pair', () => {
		const outcomes = [
			outcome('expected'),
			outcome('previous', { threshold: 0.35 }),
			outcome('other', { margin: 0.05 })
		];
		expect(atPoint(outcomes, { threshold: 0.4, margin: 0.1 })).toHaveLength(1);
		expect(atPoint(outcomes, { threshold: 0.35, margin: 0.1 })).toHaveLength(1);
		expect(atPoint(outcomes, { threshold: 0.3, margin: 0.3 })).toHaveLength(0);
	});

	it('readAt states the TAR tout and the per-condition TAR with its worst FAR and judged count', () => {
		const outcomes = [
			outcome('expected', { takeId: 'take-1' }),
			outcome('expected', { takeId: 'take-2' }),
			outcome('inversion', { takeId: 'take-3' }),
			outcome('expected', { condition: 'mic/arpege/ancrer', takeId: 'take-4' }),
			outcome('excluded', { condition: 'mic/arpege/ancrer', takeId: 'take-5' })
		];
		const lines = readAt('read', outcomes, { threshold: 0.4, margin: 0.1 });
		expect(lines).toHaveLength(3);
		expect(lines[0]).toContain('point 0.4/0.1');
		expect(lines[0]).toContain('événements 5');
		expect(lines[0]).toContain('TAR tout 75%');
		// The judged-only counts and the feasibility bar are in each condition line.
		expect(lines[1]).toContain('di/plaque/ancrer');
		expect(lines[1]).toContain('TAR 66.7%');
		expect(lines[1]).toContain('pire FAR 33.3% — INFEASIBLE');
		expect(lines[1]).toContain('(3 jugés)');
		expect(lines[2]).toContain('mic/arpege/ancrer');
		expect(lines[2]).toContain('TAR 100%');
		expect(lines[2]).toContain('(1 jugés)');
	});
});
