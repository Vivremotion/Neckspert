/**
 * Extended scenario tests for the phrase placement bench: multiple tempos, both windows,
 * notes on both sides of a change, held syncopes, close re-attacks, subdivision overlap,
 * silence, noise, limits and latency. All synthetic — no acoustic conclusion may be drawn.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPhraseRanges, placeDetectedAttacks, idealClockAttacks } from './phraseReplay';
import { matchAttacks, DEFAULT_MATCH_THRESHOLD_MS } from './phraseMatch';
import { computePathReport } from './phraseReport';
import type { PhraseTakeAnnotation } from './phraseAnnotations';

function takeAt(tempoBpm: number, attacks: PhraseTakeAnnotation['attacks']): PhraseTakeAnnotation {
	return {
		id: `take-${tempoBpm}`,
		wav: 'unused.wav',
		tempoBpm,
		grid: {
			beatsPerBar: 4,
			bars: 1,
			chords: [
				{ bar: 1, beat: 1, symbol: 'Dm7' },
				{ bar: 1, beat: 2, symbol: 'G7' }
			]
		},
		latencyMs: 0,
		origin: 'synthetic-test',
		clicks: [],
		attacks
	};
}

describe('multiple tempos', () => {
	it.each([60, 80, 100, 120, 140])('places attacks correctly at %i bpm', (tempoBpm) => {
		const beatS = 60 / tempoBpm;
		const take = takeAt(tempoBpm, [
			{ timeSec: 0, midi: 65, rangeIndex: 0 },
			{ timeSec: beatS, midi: 71, rangeIndex: 1 }
		]);
		const ranges = buildPhraseRanges(take);
		const placed = placeDetectedAttacks([0, beatS], ranges, tempoBpm, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('inside');
		expect(placed[0].rangeIndex).toBe(0);
		expect(placed[1].placement).toBe('inside');
		expect(placed[1].rangeIndex).toBe(1);
	});
});

describe('both window values', () => {
	const beatS = 0.6; // 100 bpm

	it('accepts an attack at +25ms with the 30ms window', () => {
		const take = takeAt(100, [{ timeSec: beatS + 0.025, midi: 71, rangeIndex: 1 }]);
		const ranges = buildPhraseRanges(take);
		const placed = placeDetectedAttacks([beatS + 0.025], ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('inside');
	});

	it('rejects the same attack with the 20ms window', () => {
		const take = takeAt(100, [{ timeSec: beatS + 0.025, midi: 71, rangeIndex: 1 }]);
		const ranges = buildPhraseRanges(take);
		const placed = placeDetectedAttacks([beatS + 0.025], ranges, 100, [1, 2, 3, 4], 20);
		expect(placed[0].placement).toBe('outside');
	});

	it('accepts an attack at +15ms with both windows', () => {
		const take = takeAt(100, [{ timeSec: beatS + 0.015, midi: 71, rangeIndex: 1 }]);
		const ranges = buildPhraseRanges(take);
		for (const windowMs of [30, 20]) {
			const placed = placeDetectedAttacks([beatS + 0.015], ranges, 100, [1, 2, 3, 4], windowMs);
			expect(placed[0].placement).toBe('inside');
		}
	});
});

describe('notes on both sides of a change', () => {
	const beatS = 0.6; // 100 bpm, change at 0.6s

	it('attributes an attack just before the change to the earlier range (no divisions)', () => {
		const take = takeAt(100, [{ timeSec: beatS - 0.01, midi: 65, rangeIndex: 0 }]);
		const ranges = buildPhraseRanges(take);
		const placed = placeDetectedAttacks([beatS - 0.01], ranges, 100, null, 30);
		expect(placed[0].rangeIndex).toBe(0);
	});

	it('attributes an attack just after the change to the later range (no divisions)', () => {
		const take = takeAt(100, [{ timeSec: beatS + 0.01, midi: 71, rangeIndex: 1 }]);
		const ranges = buildPhraseRanges(take);
		const placed = placeDetectedAttacks([beatS + 0.01], ranges, 100, null, 30);
		expect(placed[0].rangeIndex).toBe(1);
	});

	it('with divisions, an attack within the window of the change slot takes the change range', () => {
		const take = takeAt(100, [{ timeSec: beatS - 0.02, midi: 65, rangeIndex: 0 }]);
		const ranges = buildPhraseRanges(take);
		// 20ms before the change, within the 30ms window of the slot at 0.6s.
		const placed = placeDetectedAttacks([beatS - 0.02], ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('inside');
		expect(placed[0].rangeIndex).toBe(1); // slot's range wins
	});

	it('with divisions, an attack beyond the window stays in its heard range', () => {
		const take = takeAt(100, [{ timeSec: beatS - 0.05, midi: 65, rangeIndex: 0 }]);
		const ranges = buildPhraseRanges(take);
		// 50ms before the change, beyond the 30ms window.
		const placed = placeDetectedAttacks([beatS - 0.05], ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('outside');
		expect(placed[0].rangeIndex).toBe(0); // heard range
	});
});

describe('held syncope', () => {
	it('a note held across a change creates no second attack', () => {
		// One attack at 0.3s (the "and" of beat 1), held through the change at 0.6s.
		// The ideal clock path sees only the one attack.
		const take = takeAt(100, [{ timeSec: 0.3, midi: 65, rangeIndex: 0 }]);
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks).toHaveLength(1);
		expect(attacks[0].timeSec).toBeCloseTo(0.3, 5);
	});
});

describe('close re-attacks', () => {
	it('distinguishes two attacks 100ms apart', () => {
		const take = takeAt(100, [
			{ timeSec: 0.3, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.4, midi: 67, rangeIndex: 0 }
		]);
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks).toHaveLength(2);
	});

	it('matching keeps close re-attacks bijective', () => {
		const truth = [{ timeSec: 0.3 }, { timeSec: 0.4 }];
		const detected = [{ timeSec: 0.31 }, { timeSec: 0.39 }];
		const result = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		expect(result.pairs).toHaveLength(2);
		expect(result.unmatchedTruth).toHaveLength(0);
		expect(result.unmatchedDetected).toHaveLength(0);
	});

	it('matching does not bridge two truth attacks with one detected attack', () => {
		const truth = [{ timeSec: 0.3 }, { timeSec: 0.35 }];
		const detected = [{ timeSec: 0.32 }];
		const result = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		expect(result.pairs).toHaveLength(1);
		expect(result.unmatchedTruth).toHaveLength(1);
	});
});

describe('subdivision overlap', () => {
	it('an attack equidistant from two subdivisions picks the earlier (nearest strategy)', () => {
		// At 100 bpm, beat = 0.6s. Subdivisions at 0, 0.15, 0.2, 0.3, 0.4, 0.45, 0.6.
		// An attack at 0.175 is equidistant from 0.15 and 0.2 (25ms each).
		const take = takeAt(100, [{ timeSec: 0.175, midi: 65, rangeIndex: 0 }]);
		const ranges = buildPhraseRanges(take);
		const placed = placeDetectedAttacks([0.175], ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('inside');
		// The earlier slot (0.15) wins on tie.
		expect(placed[0].offsetMs).toBeCloseTo(25, 1);
	});

	it('triplet followed by sixteenths places each attack', () => {
		// At 100 bpm: triplet eighths at 0, 0.2, 0.4; sixteenths at 0.6, 0.75, 0.9, 1.05.
		const take = takeAt(100, [
			{ timeSec: 0.0, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.2, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.4, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.6, midi: 71, rangeIndex: 1 },
			{ timeSec: 0.75, midi: 71, rangeIndex: 1 },
			{ timeSec: 0.9, midi: 71, rangeIndex: 1 },
			{ timeSec: 1.05, midi: 71, rangeIndex: 1 }
		]);
		const ranges = buildPhraseRanges(take);
		const times = [0.0, 0.2, 0.4, 0.6, 0.75, 0.9, 1.05];
		const placed = placeDetectedAttacks(times, ranges, 100, [1, 2, 3, 4], 30);
		for (const p of placed) {
			expect(p.placement).toBe('inside');
		}
	});
});

describe('silence', () => {
	it('a silent take produces no attacks and no losses', () => {
		const take = takeAt(100, []);
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks).toHaveLength(0);
		const report = computePathReport({
			truth: [],
			detected: [],
			match: matchAttacks([], [], DEFAULT_MATCH_THRESHOLD_MS)
		});
		expect(report.truthAttacks).toBe(0);
		expect(report.losses).toBe(0);
		expect(report.meanAbsoluteOffsetMs).toBeNull();
	});

	it('a silent range between played ranges is not a miss', () => {
		// Attack on beat 1, silence on beat 2, attack on beat 3.
		const take = takeAt(100, [
			{ timeSec: 0.0, midi: 65, rangeIndex: 0 },
			{ timeSec: 1.2, midi: 71, rangeIndex: 1 }
		]);
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks).toHaveLength(2);
		const report = computePathReport({
			truth: take.attacks,
			detected: attacks,
			match: matchAttacks(take.attacks, attacks, DEFAULT_MATCH_THRESHOLD_MS)
		});
		expect(report.losses).toBe(0);
	});
});

describe('noise', () => {
	it('the matching threshold rejects a noise burst far from any truth attack', () => {
		const truth = [{ timeSec: 0.0 }, { timeSec: 0.6 }];
		// Noise burst at 1.5s, far from any truth attack.
		const detected = [{ timeSec: 0.0 }, { timeSec: 0.6 }, { timeSec: 1.5 }];
		const result = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		expect(result.pairs).toHaveLength(2);
		expect(result.unmatchedDetected).toEqual([2]); // noise is an extra
	});
});

describe('latency', () => {
	it('is not applied on the ideal clock path (placement tested in isolation)', () => {
		const take = { ...takeAt(100, [{ timeSec: 0.1, midi: 65, rangeIndex: 0 }]), latencyMs: 25 };
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		// The ideal path injects raw truth times; latency belongs to the audio chain.
		expect(attacks[0].timeSec).toBeCloseTo(0.1, 5);
	});

	it('zero latency leaves times unchanged', () => {
		const take = takeAt(100, [{ timeSec: 0.1, midi: 65, rangeIndex: 0 }]);
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks[0].timeSec).toBeCloseTo(0.1, 5);
	});
});

describe('evaluation detects an error', () => {
	it('detects a systematic timing drift', () => {
		// Truth attacks on the beat; detected attacks all 40ms late.
		const truth = [
			{ timeSec: 0.0, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.6, midi: 71, rangeIndex: 1 }
		];
		const detected = [
			{
				timeSec: 0.04,
				midi: 65,
				readable: true,
				rangeIndex: 0,
				placement: 'outside' as const,
				offsetMs: null
			},
			{
				timeSec: 0.64,
				midi: 71,
				readable: true,
				rangeIndex: 1,
				placement: 'outside' as const,
				offsetMs: null
			}
		];
		const match = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		const report = computePathReport({ truth, detected, match });
		expect(report.matched).toBe(2);
		expect(report.meanAbsoluteOffsetMs).toBeCloseTo(40, 1);
		// All signed offsets are positive (late).
		expect(report.signedOffsetsMs.every((o) => o > 0)).toBe(true);
	});

	it('detects a pitch error', () => {
		const truth = [{ timeSec: 0.0, midi: 65, rangeIndex: 0 }];
		const detected = [
			{
				timeSec: 0.0,
				midi: 64,
				readable: true,
				rangeIndex: 0,
				placement: 'inside' as const,
				offsetMs: 0
			}
		];
		const match = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		const report = computePathReport({ truth, detected, match });
		expect(report.pitchErrors).toBe(1);
		expect(report.pitchKnown).toBe(1);
	});

	it('detects a range misattribution', () => {
		const truth = [{ timeSec: 0.0, midi: 65, rangeIndex: 0 }];
		const detected = [
			{
				timeSec: 0.0,
				midi: 65,
				readable: true,
				rangeIndex: 1,
				placement: 'inside' as const,
				offsetMs: 0
			}
		];
		const match = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		const report = computePathReport({ truth, detected, match });
		expect(report.rangeCorrect).toBe(0);
		expect(report.rangeTotal).toBe(1);
	});

	it('detects a loss (played but not detected)', () => {
		const truth = [
			{ timeSec: 0.0, midi: 65, rangeIndex: 0 },
			{ timeSec: 0.6, midi: 71, rangeIndex: 1 }
		];
		const detected = [
			{
				timeSec: 0.0,
				midi: 65,
				readable: true,
				rangeIndex: 0,
				placement: 'inside' as const,
				offsetMs: 0
			}
		];
		const match = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		const report = computePathReport({ truth, detected, match });
		expect(report.losses).toBe(1);
	});

	it('detects an extra (detected but not played)', () => {
		const truth = [{ timeSec: 0.0, midi: 65, rangeIndex: 0 }];
		const detected = [
			{
				timeSec: 0.0,
				midi: 65,
				readable: true,
				rangeIndex: 0,
				placement: 'inside' as const,
				offsetMs: 0
			},
			{
				timeSec: 1.5,
				midi: 60,
				readable: true,
				rangeIndex: 1,
				placement: 'outside' as const,
				offsetMs: null
			}
		];
		const match = matchAttacks(truth, detected, DEFAULT_MATCH_THRESHOLD_MS);
		const report = computePathReport({ truth, detected, match });
		expect(report.extras).toBe(1);
	});
});

describe('limits', () => {
	it('rejects a negative match threshold', () => {
		expect(() => matchAttacks([], [], -1)).toThrow(/threshold/);
	});

	it('rejects a negative placement window', () => {
		const take = takeAt(100, []);
		const ranges = buildPhraseRanges(take);
		expect(() => placeDetectedAttacks([0], ranges, 100, [1, 2, 3, 4], -1)).toThrow();
	});

	it('handles a very long take without error', () => {
		const attacks = Array.from({ length: 64 }, (_, i) => ({
			timeSec: i * 0.15,
			midi: 65,
			rangeIndex: i < 32 ? 0 : 1
		}));
		const take = takeAt(100, attacks);
		const ranges = buildPhraseRanges(take);
		const times = attacks.map((a) => a.timeSec);
		const placed = placeDetectedAttacks(times, ranges, 100, [1, 2, 3, 4], 30);
		// The passage is 2.4s (4 beats at 100bpm). Attacks at i*0.15 for i=0..15
		// fall within [0, 2.4); the rest are outside the passage and rejected,
		// as PhrasePairing.offer rejects them.
		expect(placed).toHaveLength(16);
	});
});
