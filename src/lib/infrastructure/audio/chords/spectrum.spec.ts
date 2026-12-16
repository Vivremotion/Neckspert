import { describe, expect, it } from 'vitest';
import { COMB_MAX_HZ, MIN_HZ } from './constants';
import { binHz, hannWindow, maxPool, medianPool, spectralFlatness } from './spectrum';

/** Deterministic magnitudes in [0, 1), so the tests do not depend on Math.random. */
function seeded(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
}

describe('hannWindow', () => {
	it('is symmetric and zero at both ends', () => {
		expect(Array.from(hannWindow(4)).map((v) => Number(v.toFixed(6)))).toEqual([0, 0.75, 0.75, 0]);
	});
});

describe('maxPool', () => {
	it('keeps a peak that only the later spectrum holds', () => {
		const pooled = new Float64Array([1, 0, 2]);
		maxPool(pooled, new Float64Array([0, 5, 1]));
		expect(Array.from(pooled)).toEqual([1, 5, 2]);
	});
});

describe('binHz', () => {
	it('is the sample rate over the transform size', () => {
		expect(binHz(48000, 8192)).toBeCloseTo(5.859375, 9);
	});
});

describe('medianPool', () => {
	it('is the per-bin median: a minority transient frame drops out', () => {
		// The first frame is a broadband transient, louder than the tenue in every bin — and
		// minority: the four tenue frames decide each bin.
		const frames = [
			new Float64Array([9, 9, 9]),
			new Float64Array([1, 2, 1]),
			new Float64Array([2, 3, 2]),
			new Float64Array([3, 4, 3]),
			new Float64Array([4, 5, 4])
		];
		expect(Array.from(medianPool(frames))).toEqual([3, 4, 3]);
		// However loud the transient, it never wins a bin: the tenue's level is kept.
		const tenue = [
			new Float64Array([9, 9, 9]),
			new Float64Array([1, 2, 1]),
			new Float64Array([1, 2, 1]),
			new Float64Array([1, 2, 1]),
			new Float64Array([1, 2, 1])
		];
		expect(Array.from(medianPool(tenue))).toEqual([1, 2, 1]);
	});

	it('of a single frame is that frame', () => {
		expect(Array.from(medianPool([new Float64Array([7, 8, 9])]))).toEqual([7, 8, 9]);
	});
});

describe('spectralFlatness', () => {
	const RATE = 48000;
	const BINS = 4096;

	it('is near 1 for broadband noise and low for a harmonic tenue', () => {
		const random = seeded(7);
		const noise = new Float64Array(BINS);
		for (let k = 0; k < BINS; k++) noise[k] = 0.01 + random();
		expect(spectralFlatness(noise, RATE)).toBeGreaterThan(0.6);

		// A tenue: a few strong partials over a much weaker floor everywhere else.
		const tenue = new Float64Array(BINS);
		for (let k = 0; k < BINS; k++) tenue[k] = 0.001 * (1 + random());
		for (const hz of [146.83, 220, 293.66, 440, 587.33]) {
			const peak = Math.round(hz / binHz(RATE, 2 * BINS));
			tenue[peak] = 100;
		}
		expect(spectralFlatness(tenue, RATE)).toBeLessThan(0.2);
	});

	it('reads only the bins the judge keeps, between MIN_HZ and COMB_MAX_HZ', () => {
		// Uniform magnitudes are perfectly flat; bins outside the judge's range, were they read,
		// would drag the geometric mean to nearly zero and the flatness with it.
		const flat = new Float64Array(BINS).fill(0.5);
		const width = binHz(RATE, 2 * BINS);
		const k0 = Math.ceil(MIN_HZ / width);
		const k1 = Math.floor(COMB_MAX_HZ / width);
		expect(k0).toBeGreaterThan(0);
		expect(k1).toBeLessThan(BINS);
		flat[0] = 1e-12;
		flat[BINS - 1] = 1e-12;
		expect(spectralFlatness(flat, RATE)).toBeCloseTo(1, 12);
	});

	it('is 0 when a kept bin is silent: such a frame is never read as flat', () => {
		const spectrum = new Float64Array(BINS).fill(0.5);
		spectrum[100] = 0;
		expect(spectralFlatness(spectrum, RATE)).toBe(0);
	});
});
