import { describe, expect, it } from 'vitest';
import { matchAttacks, DEFAULT_MATCH_THRESHOLD_MS } from './phraseMatch';

describe('matchAttacks', () => {
	it('matches identical time lists one-to-one', () => {
		const truth = [{ timeSec: 0.1 }, { timeSec: 0.5 }, { timeSec: 0.9 }];
		const detected = [{ timeSec: 0.1 }, { timeSec: 0.5 }, { timeSec: 0.9 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(3);
		expect(result.unmatchedTruth).toHaveLength(0);
		expect(result.unmatchedDetected).toHaveLength(0);
		expect(result.pairs[0].offsetMs).toBeCloseTo(0, 5);
	});

	it('matches within the threshold and reports the signed offset', () => {
		const truth = [{ timeSec: 0.1 }];
		const detected = [{ timeSec: 0.12 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(1);
		expect(result.pairs[0].offsetMs).toBeCloseTo(20, 5);
	});

	it('reports a negative offset when detected is early', () => {
		const truth = [{ timeSec: 0.1 }];
		const detected = [{ timeSec: 0.08 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(1);
		expect(result.pairs[0].offsetMs).toBeCloseTo(-20, 5);
	});

	it('leaves truth unmatched when no detected attack is within threshold (loss)', () => {
		const truth = [{ timeSec: 0.1 }, { timeSec: 0.5 }];
		const detected = [{ timeSec: 0.1 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(1);
		expect(result.unmatchedTruth).toEqual([1]);
		expect(result.unmatchedDetected).toHaveLength(0);
	});

	it('leaves detected unmatched when no truth attack is within threshold (extra)', () => {
		const truth = [{ timeSec: 0.1 }];
		const detected = [{ timeSec: 0.1 }, { timeSec: 0.9 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(1);
		expect(result.unmatchedTruth).toHaveLength(0);
		expect(result.unmatchedDetected).toEqual([1]);
	});

	it('is bijective: each detected attack matches at most one truth attack', () => {
		const truth = [{ timeSec: 0.1 }];
		const detected = [{ timeSec: 0.1 }, { timeSec: 0.11 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(1);
		expect(result.unmatchedDetected).toHaveLength(1);
	});

	it('is bijective: each truth attack matches at most one detected attack', () => {
		const truth = [{ timeSec: 0.1 }, { timeSec: 0.11 }];
		const detected = [{ timeSec: 0.1 }];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(1);
		expect(result.unmatchedTruth).toHaveLength(1);
	});

	it('prefers the closest detected attack when several are within threshold', () => {
		// Use exactly-representable values: 0.125 is 1/8, distances are exact in binary FP.
		const truth = [{ timeSec: 0.25 }];
		const detected = [{ timeSec: 0.125 }, { timeSec: 0.375 }];
		const result = matchAttacks(truth, detected, 200);
		expect(result.pairs).toHaveLength(1);
		// Both are exactly 0.125 away; the earlier one wins on tie (deterministic).
		expect(result.pairs[0].detectedIndex).toBe(0);
	});

	it('is reproducible: same inputs give same outputs', () => {
		const truth = [{ timeSec: 0.1 }, { timeSec: 0.3 }, { timeSec: 0.5 }];
		const detected = [{ timeSec: 0.12 }, { timeSec: 0.28 }, { timeSec: 0.55 }];
		const a = matchAttacks(truth, detected, 50);
		const b = matchAttacks(truth, detected, 50);
		expect(a).toEqual(b);
	});

	it('handles empty truth list', () => {
		const result = matchAttacks([], [{ timeSec: 0.1 }], 50);
		expect(result.pairs).toHaveLength(0);
		expect(result.unmatchedTruth).toHaveLength(0);
		expect(result.unmatchedDetected).toEqual([0]);
	});

	it('handles empty detected list', () => {
		const result = matchAttacks([{ timeSec: 0.1 }], [], 50);
		expect(result.pairs).toHaveLength(0);
		expect(result.unmatchedTruth).toEqual([0]);
		expect(result.unmatchedDetected).toHaveLength(0);
	});

	it('handles both empty', () => {
		const result = matchAttacks([], [], 50);
		expect(result.pairs).toHaveLength(0);
		expect(result.unmatchedTruth).toHaveLength(0);
		expect(result.unmatchedDetected).toHaveLength(0);
	});

	it('rejects a negative threshold', () => {
		expect(() => matchAttacks([], [], -1)).toThrow(/threshold/);
	});

	it('rejects a non-finite threshold', () => {
		expect(() => matchAttacks([], [], Infinity)).toThrow(/threshold/);
	});

	it('matches across a chord change without using pitch or placement windows', () => {
		// Two truth attacks on either side of a change at 0.6s, detected slightly off.
		// Pitch and placement are irrelevant to matching: only time proximity counts.
		const truth = [
			{ timeSec: 0.55, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.65, midi: 71, rangeIndex: 1 }
		];
		const detected = [
			{ timeSec: 0.56, midi: 999, rangeIndex: 99 },
			{ timeSec: 0.64, midi: 0, rangeIndex: 0 }
		];
		const result = matchAttacks(truth, detected, 50);
		expect(result.pairs).toHaveLength(2);
		expect(result.pairs[0].truthIndex).toBe(0);
		expect(result.pairs[0].detectedIndex).toBe(0);
		expect(result.pairs[1].truthIndex).toBe(1);
		expect(result.pairs[1].detectedIndex).toBe(1);
	});

	it('exposes a documented default threshold', () => {
		expect(DEFAULT_MATCH_THRESHOLD_MS).toBeGreaterThan(0);
		expect(DEFAULT_MATCH_THRESHOLD_MS).toBeLessThanOrEqual(200);
	});
});
