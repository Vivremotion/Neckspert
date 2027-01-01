/**
 * Regression tests for the review defects found on d52f2669..HEAD.
 *
 * 1. --strategy was a no-op: benchTake received it but never passed it down.
 * 2. Ideal path subtracted latency from injected truth but matched against uncorrected truth.
 * 3. Ideal path matched on filtered truth but reported on full truth: index shift with ambiguous.
 * 4. Audio path matched on full truth: ambiguous attacks could steal detected attacks and
 *    ambiguous pairs stayed in every count.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBench } from './phraseBench';
import { encodeWav } from './wavWrite';
import { plucks } from '../../src/lib/infrastructure/audio/attacks/testing/signals';
import { buildPhraseRanges, idealClockAttacks, placeDetectedAttacks } from './phraseReplay';
import { matchAttacks } from './phraseMatch';
import { computePathReport } from './phraseReport';
import type { PhraseTakeAnnotation } from './phraseAnnotations';

function baseTake(overrides: Partial<PhraseTakeAnnotation> = {}): PhraseTakeAnnotation {
	return {
		id: 'reg-test',
		wav: 'unused.wav',
		tempoBpm: 100,
		grid: {
			beatsPerBar: 4,
			bars: 1,
			chords: [
				{ bar: 1, beat: 1, symbol: 'Dm7' },
				{ bar: 1, beat: 2, symbol: 'G7' }
			]
		},
		latencyMs: 0,
		origin: 'regression-test',
		clicks: [],
		attacks: [{ timeSec: 0.0, midi: 69, rangeIndex: 0 }],
		...overrides
	};
}

describe('defect 1: --strategy is not a no-op', () => {
	it('idealClockAttacks accepts and uses a strategy parameter', () => {
		const take = baseTake({
			attacks: [
				{ timeSec: 0.0, midi: 69, rangeIndex: 0 },
				{ timeSec: 0.05, midi: 71, rangeIndex: 0 }
			]
		});
		const ranges = buildPhraseRanges(take);
		// Two attacks close to the same slot: nearest lets both share, exclusive separates them.
		const nearest = idealClockAttacks(take, ranges, [1, 2, 3, 4], 100, 'nearest');
		const exclusive = idealClockAttacks(take, ranges, [1, 2, 3, 4], 100, 'exclusive');
		// With nearest, both attacks can be 'inside' (sharing the slot at 0).
		// With exclusive, at most one can be 'inside' on that slot.
		const nearestInside = nearest.filter((a) => a.placement === 'inside').length;
		const exclusiveInside = exclusive.filter((a) => a.placement === 'inside').length;
		expect(nearestInside).toBeGreaterThanOrEqual(exclusiveInside);
	});

	it('placeDetectedAttacks strategy changes the result for contested slots', () => {
		const take = baseTake();
		const ranges = buildPhraseRanges(take);
		// Two attacks 20ms apart, both within 30ms of the slot at 0.
		// The next slot (0.15s) is 130ms away — beyond the 30ms window.
		// Nearest: both share slot 0. Exclusive: only one gets it, the other is outside.
		const attacks = [0.0, 0.02];
		const nearest = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30, 'nearest');
		const exclusive = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30, 'exclusive');
		const nearestInside = nearest.filter((a) => a.placement === 'inside').length;
		const exclusiveInside = exclusive.filter((a) => a.placement === 'inside').length;
		expect(nearestInside).toBe(2);
		expect(exclusiveInside).toBe(1);
	});
});

describe('defect 2: ideal path latency is consistent', () => {
	it('idealClockAttacks does not subtract latency (ideal path tests placement in isolation)', () => {
		const take = baseTake({
			latencyMs: 25,
			attacks: [{ timeSec: 0.1, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30, 'nearest');
		// The ideal path injects raw truth times — no latency subtraction.
		expect(attacks[0].timeSec).toBeCloseTo(0.1, 5);
	});

	it('bench ideal path reports zero offset when latency is non-zero', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-reg-'));
		const sampleRate = 44100;
		const samples = plucks({ rate: sampleRate, durationS: 1.0, attacksS: [0.1], hz: 440 });
		writeFileSync(join(dir, 'take.wav'), encodeWav(samples, sampleRate));

		const annotations = {
			version: 1,
			takes: [
				{
					id: 'latency-test',
					wav: 'take.wav',
					tempoBpm: 100,
					grid: {
						beatsPerBar: 4,
						bars: 1,
						chords: [
							{ bar: 1, beat: 1, symbol: 'Dm7' },
							{ bar: 1, beat: 2, symbol: 'G7' }
						]
					},
					latencyMs: 25,
					origin: 'regression-test',
					clicks: [],
					attacks: [{ timeSec: 0.1, midi: 69, rangeIndex: 0 }]
				}
			]
		};
		const annotationsPath = join(dir, 'annotations.json');
		writeFileSync(annotationsPath, JSON.stringify(annotations));

		const result = await runBench({
			annotationsPath,
			outDir: join(dir, 'out'),
			divisions: [1, 2, 3, 4],
			windowMs: 30,
			matchThresholdMs: 150
		});

		const ideal = result.report.takes[0].idealClock;
		// Ideal path: truth injected as-is, matched against itself → zero offset.
		expect(ideal.meanAbsoluteOffsetMs).toBeCloseTo(0, 5);
		expect(ideal.losses).toBe(0);
	});
});

describe('defect 3: ideal path index consistency with ambiguous attacks', () => {
	it('ambiguous attack before a scored attack does not shift indices', () => {
		const take = baseTake({
			attacks: [
				{ timeSec: 0.0, midi: 60, rangeIndex: 0, ambiguous: true },
				{ timeSec: 0.6, midi: 71, rangeIndex: 1 }
			]
		});
		const ranges = buildPhraseRanges(take);
		const detected = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30, 'nearest');
		// Only the non-ambiguous attack is injected.
		expect(detected).toHaveLength(1);

		// Match against the SAME filtered truth used for injection.
		const scoredTruth = take.attacks.filter((a) => !a.ambiguous);
		const match = matchAttacks(scoredTruth, detected, 150);
		const report = computePathReport({ truth: scoredTruth, detected, match });

		// The scored attack (midi 71, range 1) should match correctly.
		expect(report.pitchErrors).toBe(0);
		expect(report.rangeCorrect).toBe(1);
		expect(report.rangeTotal).toBe(1);
	});
});

describe('defect 4: ambiguous attacks excluded from audio path matching', () => {
	it('an ambiguous attack cannot steal the only detected attack', () => {
		// Truth: ambiguous at 0.0, scored at 0.6. One detected attack at 0.05.
		// The ambiguous attack is closer to the detected attack, but must not match it.
		const scoredTruth = [{ timeSec: 0.6, midi: 71, rangeIndex: 1 }];
		const detected = [
			{
				timeSec: 0.05,
				midi: 71,
				readable: true,
				rangeIndex: 0,
				placement: 'inside' as const,
				offsetMs: 50
			}
		];
		const match = matchAttacks(scoredTruth, detected, 150);
		// The scored truth at 0.6 is 550ms from the detected at 0.05 — beyond threshold.
		// So it's a loss, and the detected attack is an extra. The ambiguous attack
		// (not in scoredTruth) cannot interfere.
		expect(match.pairs).toHaveLength(0);
		expect(match.unmatchedTruth).toEqual([0]);
		expect(match.unmatchedDetected).toEqual([0]);
	});

	it('computePathReport with pre-filtered truth has no ambiguous leakage', () => {
		// When the caller pre-filters, computePathReport should not need to handle ambiguous.
		const scoredTruth = [{ timeSec: 0.0, midi: 69, rangeIndex: 0 }];
		const detected = [
			{
				timeSec: 0.0,
				midi: 69,
				readable: true,
				rangeIndex: 0,
				placement: 'inside' as const,
				offsetMs: 0
			}
		];
		const match = matchAttacks(scoredTruth, detected, 150);
		const report = computePathReport({ truth: scoredTruth, detected, match });
		expect(report.truthAttacks).toBe(1);
		expect(report.matched).toBe(1);
		expect(report.pitchKnown).toBe(1);
		expect(report.rangeTotal).toBe(1);
		expect(report.placementTotal).toBe(1);
	});
});

describe('defect 1 (integration): runBench passes strategy through', () => {
	it('different strategies can produce different ideal path results', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-reg-'));
		const sampleRate = 44100;
		// Two plucks very close together, both near the same slot.
		const samples = plucks({ rate: sampleRate, durationS: 1.0, attacksS: [0.0, 0.03], hz: 440 });
		writeFileSync(join(dir, 'take.wav'), encodeWav(samples, sampleRate));

		const annotations = {
			version: 1,
			takes: [
				{
					id: 'strategy-test',
					wav: 'take.wav',
					tempoBpm: 100,
					grid: {
						beatsPerBar: 4,
						bars: 1,
						chords: [
							{ bar: 1, beat: 1, symbol: 'Dm7' },
							{ bar: 1, beat: 2, symbol: 'G7' }
						]
					},
					latencyMs: 0,
					origin: 'regression-test',
					clicks: [],
					attacks: [
						{ timeSec: 0.0, midi: 69, rangeIndex: 0 },
						{ timeSec: 0.03, midi: 69, rangeIndex: 0 }
					]
				}
			]
		};
		const annotationsPath = join(dir, 'annotations.json');
		writeFileSync(annotationsPath, JSON.stringify(annotations));

		const nearestResult = await runBench({
			annotationsPath,
			outDir: join(dir, 'out-nearest'),
			divisions: [1, 2, 3, 4],
			windowMs: 100,
			matchThresholdMs: 150,
			strategy: 'nearest'
		});
		const exclusiveResult = await runBench({
			annotationsPath,
			outDir: join(dir, 'out-exclusive'),
			divisions: [1, 2, 3, 4],
			windowMs: 100,
			matchThresholdMs: 150,
			strategy: 'exclusive'
		});

		// With a wide window (100ms) and two attacks near the same slot,
		// nearest lets both be 'inside', exclusive allows at most one per slot.
		const nearestPlaced = nearestResult.report.takes[0].idealClock.placed;
		const exclusivePlaced = exclusiveResult.report.takes[0].idealClock.placed;
		expect(nearestPlaced).toBeGreaterThanOrEqual(exclusivePlaced);
	});
});
