import { describe, expect, it } from 'vitest';
import { computePathReport, type DetectedAttack, type PathReportInput } from './phraseReport';
import type { GroundTruthAttack } from './phraseAnnotations';
import { matchAttacks } from './phraseMatch';

function truthAttacks(): GroundTruthAttack[] {
	return [
		{ timeSec: 0.1, midi: 65, rangeIndex: 0 },
		{ timeSec: 0.7, midi: 71, rangeIndex: 1 },
		{ timeSec: 1.3, midi: 67, rangeIndex: 1 }
	];
}

function input(overrides: Partial<PathReportInput> = {}): PathReportInput {
	const truth = truthAttacks();
	const detected: DetectedAttack[] = [
		{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 },
		{ timeSec: 0.7, midi: 71, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 },
		{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 }
	];
	const match = matchAttacks(truth, detected, 150);
	return { truth, detected, match, ...overrides };
}

describe('computePathReport', () => {
	it('reports a perfect match with all metrics at their best', () => {
		const report = computePathReport(input());
		expect(report.truthAttacks).toBe(3);
		expect(report.detectedAttacks).toBe(3);
		expect(report.matched).toBe(3);
		expect(report.losses).toBe(0);
		expect(report.extras).toBe(0);
		expect(report.unreadable).toBe(0);
		expect(report.pitchErrors).toBe(0);
		expect(report.pitchKnown).toBe(3);
		expect(report.rangeCorrect).toBe(3);
		expect(report.rangeTotal).toBe(3);
		expect(report.placed).toBe(3);
		expect(report.placementTotal).toBe(3);
		expect(report.meanAbsoluteOffsetMs).toBeCloseTo(0, 5);
		expect(report.maxAbsoluteOffsetMs).toBeCloseTo(0, 5);
	});

	it('counts losses when truth attacks have no detected match', () => {
		const truth = truthAttacks();
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 }
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.losses).toBe(2);
		expect(report.matched).toBe(1);
	});

	it('counts extras when detected attacks have no truth match', () => {
		const truth = truthAttacks();
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 },
			{ timeSec: 0.7, midi: 71, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 },
			{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 },
			{
				timeSec: 2.0,
				midi: 60,
				readable: true,
				rangeIndex: 1,
				placement: 'outside',
				offsetMs: null
			}
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.extras).toBe(1);
		expect(report.detectedAttacks).toBe(4);
	});

	it('counts unreadable detected attacks', () => {
		const truth = truthAttacks();
		const detected: DetectedAttack[] = [
			{
				timeSec: 0.1,
				midi: null,
				readable: false,
				rangeIndex: 0,
				placement: 'inside',
				offsetMs: 0
			},
			{ timeSec: 0.7, midi: 71, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 },
			{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 }
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.unreadable).toBe(1);
	});

	it('counts pitch errors only when both sides know the pitch', () => {
		const truth = truthAttacks();
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 64, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 }, // wrong pitch
			{
				timeSec: 0.7,
				midi: null,
				readable: false,
				rangeIndex: 1,
				placement: 'inside',
				offsetMs: 0
			}, // unreadable
			{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 } // correct
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.pitchErrors).toBe(1);
		// pitchKnown counts matched pairs where both truth and detected have a pitch
		expect(report.pitchKnown).toBe(2); // attacks 0 and 2 (attack 1 is unreadable)
	});

	it('does not count a pitch error when truth pitch is unknown', () => {
		const truth: GroundTruthAttack[] = [{ timeSec: 0.1, midi: null, rangeIndex: 0 }];
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 }
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.pitchErrors).toBe(0);
		expect(report.pitchKnown).toBe(0);
	});

	it('computes signed and absolute offsets over matched pairs', () => {
		const truth: GroundTruthAttack[] = [
			{ timeSec: 0.1, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.5, midi: 71, rangeIndex: 1 }
		];
		const detected: DetectedAttack[] = [
			{ timeSec: 0.12, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 20 },
			{ timeSec: 0.48, midi: 71, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: -20 }
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.meanAbsoluteOffsetMs).toBeCloseTo(20, 5);
		expect(report.maxAbsoluteOffsetMs).toBeCloseTo(20, 5);
	});

	it('counts range attribution correctness over matched pairs', () => {
		const truth = truthAttacks();
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 }, // correct
			{ timeSec: 0.7, midi: 71, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 }, // wrong range
			{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 } // correct
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.rangeCorrect).toBe(2);
		expect(report.rangeTotal).toBe(3);
	});

	it('counts placement inside window over matched pairs with divisions', () => {
		const truth = truthAttacks();
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 },
			{
				timeSec: 0.7,
				midi: 71,
				readable: true,
				rangeIndex: 1,
				placement: 'outside',
				offsetMs: null
			},
			{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 5 }
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.placed).toBe(2);
		expect(report.placementTotal).toBe(3);
	});

	it('counts all truth attacks when the caller pre-filters ambiguous ones', () => {
		// The caller filters ambiguous attacks before matching and reporting.
		// computePathReport receives only scored attacks and counts them all.
		const truth: GroundTruthAttack[] = [
			{ timeSec: 0.1, midi: 65, rangeIndex: 0 },
			{ timeSec: 1.3, midi: 67, rangeIndex: 1 }
		];
		const detected: DetectedAttack[] = [
			{ timeSec: 0.1, midi: 65, readable: true, rangeIndex: 0, placement: 'inside', offsetMs: 0 },
			{ timeSec: 1.3, midi: 67, readable: true, rangeIndex: 1, placement: 'inside', offsetMs: 0 }
		];
		const match = matchAttacks(truth, detected, 150);
		const report = computePathReport({ truth, detected, match });
		expect(report.truthAttacks).toBe(2);
		expect(report.detectedAttacks).toBe(2);
		expect(report.matched).toBe(2);
		expect(report.losses).toBe(0);
	});

	it('handles empty inputs', () => {
		const report = computePathReport({ truth: [], detected: [], match: matchAttacks([], [], 150) });
		expect(report.truthAttacks).toBe(0);
		expect(report.detectedAttacks).toBe(0);
		expect(report.matched).toBe(0);
		expect(report.meanAbsoluteOffsetMs).toBeNull();
		expect(report.maxAbsoluteOffsetMs).toBeNull();
	});

	it('reports null offsets when no pairs are matched', () => {
		const truth = truthAttacks();
		const report = computePathReport({ truth, detected: [], match: matchAttacks(truth, [], 150) });
		expect(report.meanAbsoluteOffsetMs).toBeNull();
		expect(report.maxAbsoluteOffsetMs).toBeNull();
	});
});
