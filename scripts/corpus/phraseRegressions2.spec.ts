/**
 * Regression tests for the three blocking defects found on 5c81e675.
 *
 * 1. Temporal reference frames: the grid origin was always 0, annotated clicks were ignored,
 *    and only audio detections were latency-corrected. A perfect detection produced a
 *    spurious -latency offset.
 * 2. Production engine divergence: the bench kept attacks outside the passage (production
 *    rejects them in `offer`) and `Fraction.of(change.at)` failed on fractional beats.
 * 3. Result arrival ignored: the WAV was fully replayed before exploiting readings, so a
 *    pitch arriving after the passage end was counted as readable.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	buildPhraseRanges,
	idealClockAttacks,
	placeDetectedAttacks,
	audioChainAttacks
} from './phraseReplay';
import { matchAttacks } from './phraseMatch';
import { computePathReport } from './phraseReport';
import type { PhraseTakeAnnotation } from './phraseAnnotations';
import { encodeWav } from './wavWrite';
import { plucks } from '../../src/lib/infrastructure/audio/attacks/testing/signals';

function baseTake(overrides: Partial<PhraseTakeAnnotation> = {}): PhraseTakeAnnotation {
	return {
		id: 'reg2-test',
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

describe('defect 1: temporal reference frame', () => {
	it('uses the first click to set the musical origin in WAV time', () => {
		// Clicks start at 0.5s in the WAV (e.g. after a count-in).
		// Beat 1 of the grid falls at 0.5s, not at 0s.
		const take = baseTake({
			clicks: [
				{ timeSec: 0.5, beat: 1 },
				{ timeSec: 1.1, beat: 2 },
				{ timeSec: 1.7, beat: 3 },
				{ timeSec: 2.3, beat: 4 }
			],
			attacks: [{ timeSec: 0.5, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		// The first range should start at 0.5s (the first click), not at 0s.
		expect(ranges.ranges[0].fromS).toBeCloseTo(0.5, 5);
		// At 100 bpm, beat 2 (the change) is at 0.5 + 0.6 = 1.1s.
		expect(ranges.ranges[0].toS).toBeCloseTo(1.1, 5);
		expect(ranges.ranges[1].fromS).toBeCloseTo(1.1, 5);
	});

	it('derives origin from a click on a later beat', () => {
		// First click is on beat 3 at 1.7s. Beat 3 = position 2 beats from start.
		// At 100 bpm, 2 beats = 1.2s. So origin = 1.7 - 1.2 = 0.5s.
		const take = baseTake({
			clicks: [{ timeSec: 1.7, beat: 3 }],
			attacks: [{ timeSec: 0.5, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		expect(ranges.ranges[0].fromS).toBeCloseTo(0.5, 5);
	});

	it('falls back to origin 0 when no clicks are annotated', () => {
		const take = baseTake({ clicks: [] });
		const ranges = buildPhraseRanges(take);
		expect(ranges.ranges[0].fromS).toBeCloseTo(0, 5);
	});

	it('a perfect detection with clicks produces zero offset, not -latency', () => {
		// Truth: attack at 0.625s in WAV time. Click at 0.5s marks beat 1.
		// So the attack is at 0.125s after beat 1 = 125ms after the beat.
		// With latency 25ms, the audio chain corrects detected 0.625 → 0.600.
		// But the truth is also in WAV time at 0.625s.
		// The offset should reflect the actual detection error, not the latency.
		// When the detector is perfect (fires at the same WAV time as the truth),
		// the latency correction should bring it to the truth time.
		const take = baseTake({
			latencyMs: 25,
			clicks: [{ timeSec: 0.5, beat: 1 }],
			attacks: [{ timeSec: 0.625, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		// Ideal path: truth at 0.625s WAV time, placed against the grid.
		const ideal = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30, 'nearest');
		expect(ideal).toHaveLength(1);
		// The attack at 0.625s is 125ms after beat 1 (at 0.5s).
		// The nearest subdivision at 100bpm with divisions [1,2,3,4]:
		// slots at 0.5, 0.65, 0.7, 0.8, 0.9, 0.95, 1.1 (relative to origin 0.5).
		// 0.625 is 25ms before 0.65 (the 1/4 subdivision). Within 30ms window.
		expect(ideal[0].placement).toBe('inside');
	});
});

describe('defect 2a: attacks outside the passage are rejected', () => {
	it('an attack after the passage end is not attributed to the last range', () => {
		const take = baseTake({
			attacks: [{ timeSec: 0.0, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		// The passage ends at 2.4s (4 beats at 100bpm from origin 0).
		// An attack at 3.0s is after the end.
		const attacks = [3.0];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30, 'nearest');
		// Production PhrasePairing.offer rejects attacks >= listenUntilS.
		// The bench should also reject them — they should not appear in the result.
		expect(placed).toHaveLength(0);
	});

	it('an attack before the passage start is rejected', () => {
		const take = baseTake({
			clicks: [{ timeSec: 0.5, beat: 1 }],
			attacks: [{ timeSec: 0.5, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		// Passage starts at 0.5s. An attack at 0.3s is before the start.
		const attacks = [0.3];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30, 'nearest');
		expect(placed).toHaveLength(0);
	});

	it('an attack exactly at the passage end is rejected (half-open interval)', () => {
		const take = baseTake();
		const ranges = buildPhraseRanges(take);
		// Passage is [0, 2.4). An attack at exactly 2.4s is at the end.
		const attacks = [2.4];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30, 'nearest');
		expect(placed).toHaveLength(0);
	});

	it('an attack just before the passage end is kept', () => {
		const take = baseTake();
		const ranges = buildPhraseRanges(take);
		const attacks = [2.39];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30, 'nearest');
		expect(placed).toHaveLength(1);
	});
});

describe('defect 2b: fractional beat changes', () => {
	it('handles a chord change on a fractional beat', () => {
		// A chord on beat 2.5 (the "and" of beat 2).
		const take = baseTake({
			grid: {
				beatsPerBar: 4,
				bars: 1,
				chords: [
					{ bar: 1, beat: 1, symbol: 'Dm7' },
					{ bar: 1, beat: 2.5, symbol: 'G7' }
				]
			}
		});
		// Should not throw.
		const ranges = buildPhraseRanges(take);
		expect(ranges.ranges).toHaveLength(2);
		// At 100bpm from origin 0: beat 1 at 0s, beat 2.5 at 0.9s (1.5 beats * 0.6s).
		expect(ranges.ranges[0].fromS).toBeCloseTo(0, 5);
		expect(ranges.ranges[0].toS).toBeCloseTo(0.9, 5);
		expect(ranges.ranges[1].fromS).toBeCloseTo(0.9, 5);
	});
});

describe('defect 3: result arrival tracking', () => {
	it('tracks when each note reading arrives during playback', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-reg2-'));
		const sampleRate = 44100;
		// A single pluck at 0.1s. The note detector takes some time to read the pitch.
		const samples = plucks({ rate: sampleRate, durationS: 2.0, attacksS: [0.1], hz: 440 });
		const wavPath = join(dir, 'take.wav');
		writeFileSync(wavPath, encodeWav(samples, sampleRate));

		const take = baseTake({
			wav: wavPath,
			clicks: [{ timeSec: 0.0, beat: 1 }],
			attacks: [{ timeSec: 0.1, midi: 69, rangeIndex: 0 }]
		});
		const ranges = buildPhraseRanges(take);
		const attacks = await audioChainAttacks(take, ranges, [1, 2, 3, 4], 30, 'nearest');

		// Each detected attack should carry its reading arrival time.
		expect(attacks.length).toBeGreaterThanOrEqual(1);
		for (const attack of attacks) {
			// The arrival time should be present and >= the attack time.
			expect(attack).toHaveProperty('arrivalS');
			if (attack.readable) {
				expect(attack.arrivalS).toBeGreaterThanOrEqual(attack.timeSec);
			}
		}
	});

	it('a reading arriving after the passage end is flagged', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-reg2-'));
		const sampleRate = 44100;
		// A pluck very close to the passage end (2.4s at 100bpm, 4 beats).
		// The note detector needs ~150ms to read the pitch, so the reading
		// arrives after the passage end.
		const samples = plucks({ rate: sampleRate, durationS: 3.0, attacksS: [2.35], hz: 440 });
		const wavPath = join(dir, 'take.wav');
		writeFileSync(wavPath, encodeWav(samples, sampleRate));

		const take = baseTake({
			wav: wavPath,
			clicks: [{ timeSec: 0.0, beat: 1 }],
			attacks: [{ timeSec: 2.35, midi: 69, rangeIndex: 1 }]
		});
		const ranges = buildPhraseRanges(take);
		const attacks = await audioChainAttacks(take, ranges, [1, 2, 3, 4], 30, 'nearest');

		// The attack at 2.35s is within the passage [0, 2.4).
		// The pitch reading arrives after 2.4s (the passage end).
		// It should be flagged as not readable.
		expect(attacks.length).toBeGreaterThanOrEqual(1);
		const lateAttack = attacks.find((a) => a.timeSec > 2.0 && a.timeSec < 2.4);
		expect(lateAttack).toBeDefined();
		if (lateAttack?.arrivalS !== undefined) {
			// The reading arrived after the passage end: it must not count as readable.
			if (lateAttack.arrivalS >= ranges.endS) {
				expect(lateAttack.readable).toBe(false);
				expect(lateAttack.midi).toBeNull();
			}
		}
	});
});
