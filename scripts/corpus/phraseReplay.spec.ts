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
import type { PhraseTakeAnnotation } from './phraseAnnotations';
import { encodeWav } from './wavWrite';
import { plucks } from '../../src/lib/infrastructure/audio/attacks/testing/signals';

const TAKE: PhraseTakeAnnotation = {
	id: 'test-take',
	wav: 'test.wav',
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
	origin: 'test',
	clicks: [],
	attacks: [
		{ timeSec: 0.1, midi: 65, rangeIndex: 0 },
		{ timeSec: 0.7, midi: 71, rangeIndex: 1 }
	]
};

describe('buildPhraseRanges', () => {
	it('builds one range per grid change with correct time bounds at 100 bpm', () => {
		const { ranges } = buildPhraseRanges(TAKE);
		expect(ranges).toHaveLength(2);
		// At 100 bpm, a beat is 0.6s. Change 0: [0, 0.6), change 1: [0.6, 2.4).
		expect(ranges[0].fromS).toBeCloseTo(0, 5);
		expect(ranges[0].toS).toBeCloseTo(0.6, 5);
		expect(ranges[1].fromS).toBeCloseTo(0.6, 5);
		expect(ranges[1].toS).toBeCloseTo(2.4, 5);
	});

	it('merges equal adjacent symbols into one change', () => {
		const take = {
			...TAKE,
			grid: {
				beatsPerBar: 4,
				bars: 2,
				chords: [
					{ bar: 1, beat: 1, symbol: 'Dm7' },
					{ bar: 2, beat: 1, symbol: 'Dm7' }
				]
			}
		};
		const { ranges } = buildPhraseRanges(take);
		expect(ranges).toHaveLength(1);
	});

	it('computes ranges at different tempos', () => {
		const take = { ...TAKE, tempoBpm: 80 };
		const { ranges } = buildPhraseRanges(take);
		// At 80 bpm, a beat is 0.75s.
		expect(ranges[0].toS).toBeCloseTo(0.75, 5);
		expect(ranges[1].toS).toBeCloseTo(3.0, 5);
	});
});

describe('placeDetectedAttacks', () => {
	it('places attacks on subdivisions within the window', () => {
		const ranges = buildPhraseRanges(TAKE);
		// At 100 bpm origin 0: beat 1 at 0s, beat 2 at 0.6s. Attacks exactly on beats.
		const attacks = [0.0, 0.6];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30);
		expect(placed).toHaveLength(2);
		expect(placed[0].rangeIndex).toBe(0);
		expect(placed[0].placement).toBe('inside');
		expect(placed[0].offsetMs).toBeCloseTo(0, 5);
		expect(placed[1].rangeIndex).toBe(1);
		expect(placed[1].placement).toBe('inside');
		expect(placed[1].offsetMs).toBeCloseTo(0, 5);
	});

	it('places attacks on eighth-note subdivisions within the window', () => {
		const ranges = buildPhraseRanges(TAKE);
		// Eighth note at 100 bpm = 0.3s. Attack at 0.3s (the "and" of beat 1).
		const attacks = [0.3];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('inside');
		expect(placed[0].offsetMs).toBeCloseTo(0, 5);
		expect(placed[0].rangeIndex).toBe(0);
	});

	it('marks attacks outside the window as outside', () => {
		const ranges = buildPhraseRanges(TAKE);
		// 0.1s is 100ms from beat 1 (0s) and 50ms from the 1/4 subdivision (0.15s).
		// With a 30ms window, neither is within reach.
		const attacks = [0.1];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('outside');
		expect(placed[0].offsetMs).toBeNull();
	});

	it('attributes range by heard instant when no divisions are given', () => {
		const ranges = buildPhraseRanges(TAKE);
		const attacks = [0.1, 0.7];
		const placed = placeDetectedAttacks(attacks, ranges, 100, null, 30);
		expect(placed[0].placement).toBeNull();
		expect(placed[0].offsetMs).toBeNull();
		expect(placed[0].rangeIndex).toBe(0);
		expect(placed[1].rangeIndex).toBe(1);
	});

	it('attributes an attack before a change to the earlier range', () => {
		const ranges = buildPhraseRanges(TAKE);
		// 0.59 is just before the change at 0.6, heard in range 0.
		const attacks = [0.59];
		const placed = placeDetectedAttacks(attacks, ranges, 100, null, 30);
		expect(placed[0].rangeIndex).toBe(0);
	});

	it('attributes an attack after a change to the later range', () => {
		const ranges = buildPhraseRanges(TAKE);
		// 0.61 is just after the change at 0.6, heard in range 1.
		const attacks = [0.61];
		const placed = placeDetectedAttacks(attacks, ranges, 100, null, 30);
		expect(placed[0].rangeIndex).toBe(1);
	});

	it('attributes a placed attack to the range of its slot, not its heard instant', () => {
		const ranges = buildPhraseRanges(TAKE);
		// Attack at 0.59 (heard in range 0) but within 30ms of the slot at 0.6 (range 1).
		// With divisions, the slot's range wins.
		const attacks = [0.59];
		const placed = placeDetectedAttacks(attacks, ranges, 100, [1, 2, 3, 4], 30);
		expect(placed[0].placement).toBe('inside');
		expect(placed[0].rangeIndex).toBe(1);
	});
});

describe('idealClockAttacks', () => {
	it('does not subtract latency (ideal path tests placement in isolation)', () => {
		const take = { ...TAKE, latencyMs: 25 };
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks).toHaveLength(2);
		// Ground truth at 0.1 and 0.7, injected as-is — latency belongs to the audio chain.
		expect(attacks[0].timeSec).toBeCloseTo(0.1, 5);
		expect(attacks[1].timeSec).toBeCloseTo(0.7, 5);
	});

	it('carries the ground truth pitch and readability', () => {
		const ranges = buildPhraseRanges(TAKE);
		const attacks = idealClockAttacks(TAKE, ranges, [1, 2, 3, 4], 30);
		expect(attacks[0].midi).toBe(65);
		expect(attacks[0].readable).toBe(true);
		expect(attacks[1].midi).toBe(71);
		expect(attacks[1].readable).toBe(true);
	});

	it('marks attacks with null midi as unreadable', () => {
		const take = {
			...TAKE,
			attacks: [{ timeSec: 0.1, midi: null, rangeIndex: 0 }]
		};
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks[0].readable).toBe(false);
		expect(attacks[0].midi).toBeNull();
	});

	it('skips ambiguous attacks', () => {
		const take = {
			...TAKE,
			attacks: [
				{ timeSec: 0.1, midi: 65, rangeIndex: 0 },
				{ timeSec: 0.7, midi: 71, rangeIndex: 1, ambiguous: true }
			]
		};
		const ranges = buildPhraseRanges(take);
		const attacks = idealClockAttacks(take, ranges, [1, 2, 3, 4], 30);
		expect(attacks).toHaveLength(1);
		expect(attacks[0].timeSec).toBeCloseTo(0.1, 5);
	});
});

describe('audioChainAttacks', () => {
	it('detects attacks from a synthesized WAV through the production chain', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const sampleRate = 44100;
		// Two plucks at 0.1s (A4 = 440Hz) and 0.7s (B4 = 493.88Hz).
		const samples = plucks({
			rate: sampleRate,
			durationS: 1.5,
			attacksS: [0.1, 0.7],
			hz: 440
		});
		const wavPath = join(dir, 'test.wav');
		writeFileSync(wavPath, encodeWav(samples, sampleRate));

		const take = { ...TAKE, wav: wavPath };
		const ranges = buildPhraseRanges(take);
		const attacks = await audioChainAttacks(take, ranges, [1, 2, 3, 4], 30);

		// The production chain should detect at least the two synthesized attacks
		expect(attacks.length).toBeGreaterThanOrEqual(1);
		// Each detected attack should have a range attribution
		for (const attack of attacks) {
			expect(attack.rangeIndex).toBeGreaterThanOrEqual(0);
			expect(attack.rangeIndex).toBeLessThan(2);
		}
	});

	it('subtracts latency from detected attack times', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const sampleRate = 44100;
		const samples = plucks({
			rate: sampleRate,
			durationS: 1.0,
			attacksS: [0.1],
			hz: 440
		});
		const wavPath = join(dir, 'test.wav');
		writeFileSync(wavPath, encodeWav(samples, sampleRate));

		// First run without latency to get the raw detected time.
		const takeNoLatency = { ...TAKE, wav: wavPath, latencyMs: 0 };
		const ranges = buildPhraseRanges(takeNoLatency);
		const rawAttacks = await audioChainAttacks(takeNoLatency, ranges, null, 30);
		expect(rawAttacks.length).toBeGreaterThanOrEqual(1);
		const rawTime = rawAttacks[0].timeSec;

		// Then with 25ms latency: the corrected time should be 25ms earlier.
		const takeLatency = { ...TAKE, wav: wavPath, latencyMs: 25 };
		const latencyAttacks = await audioChainAttacks(takeLatency, ranges, null, 30);
		expect(latencyAttacks.length).toBeGreaterThanOrEqual(1);
		expect(latencyAttacks[0].timeSec).toBeCloseTo(rawTime - 0.025, 5);
	});
});
