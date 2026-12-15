import { describe, expect, it } from 'vitest';
import { COMB_INHARMONICITY } from '../../src/lib/infrastructure/audio/chords/constants.ts';
import { midiToHz } from '../../src/lib/infrastructure/audio/chords/comb.ts';
import { measureProfile, measuredVariant } from './profile.ts';

/**
 * A lone note with an exactly known harmonic profile: partials at the inharmonic frequencies the
 * judge's comb expects (`COMB_INHARMONICITY`, like `noteComb`), each at its profile amplitude,
 * a short attack ramp then a steady sustain. `synthChordSignal` cannot serve here: its amplitudes
 * are fixed at 1/h and decay at a different rate per harmonic, so no preset profile survives.
 */
function synthNote(midi: number, sampleRate: number, profile: readonly number[]): Float32Array {
	const durationS = 0.4;
	const f0 = midiToHz(midi);
	const out = new Float32Array(Math.floor(durationS * sampleRate));
	for (let h = 1; h <= profile.length; h++) {
		const f = h * f0 * Math.sqrt(1 + COMB_INHARMONICITY * h * h);
		const w = 2 * Math.PI * f;
		const phase = h * 0.7;
		for (let i = 0; i < out.length; i++) {
			const t = i / sampleRate;
			out[i] += profile[h - 1] * Math.sin(w * t + phase) * Math.min(1, t / 0.01);
		}
	}
	return out;
}

function segmentOf(midi: number, profile: readonly number[], sampleRate = 48000) {
	return { samples: synthNote(midi, sampleRate, profile), sampleRate, midi };
}

describe('measureProfile', () => {
	it('reads the known profile of a lone note (midi 57, h2 = 0.5, h3 = 0.25)', () => {
		const profile = measureProfile([
			segmentOf(57, [1, 0.5, 0.25, 0.12, 0.06, 0.03, 0.015, 0.008, 0.004, 0.002])
		]);
		expect(profile).toHaveLength(10);
		expect(profile[0]).toBe(1);
		expect(profile[1]).toBeGreaterThanOrEqual(0.45);
		expect(profile[1]).toBeLessThanOrEqual(0.55);
		expect(profile[2]).toBeGreaterThanOrEqual(0.2);
		expect(profile[2]).toBeLessThanOrEqual(0.3);
	});

	it('takes the median across notes with diverging profiles', () => {
		const segments = [
			segmentOf(57, [1, 0.5, 0.25, 0.1, 0.05, 0.03, 0.02, 0.01, 0.01, 0.01]),
			segmentOf(59, [1, 0.6, 0.3, 0.15, 0.07, 0.04, 0.02, 0.01, 0.01, 0.01]),
			segmentOf(62, [1, 0.7, 0.35, 0.18, 0.09, 0.05, 0.03, 0.02, 0.01, 0.01])
		];
		const profile = measureProfile(segments);
		expect(profile[1]).toBeGreaterThanOrEqual(0.57);
		expect(profile[1]).toBeLessThanOrEqual(0.63);
		expect(profile[2]).toBeGreaterThanOrEqual(0.27);
		expect(profile[2]).toBeLessThanOrEqual(0.33);
		expect(profile[0]).toBe(1);
	});

	it('returns the neutral 1/h profile when every segment is out of the judge range (midi 34)', () => {
		const profile = measureProfile([
			segmentOf(34, [1, 0.5, 0.25, 0.1, 0.05, 0.03, 0.02, 0.01, 0.01, 0.01])
		]);
		expect(profile).toEqual(Array.from({ length: 10 }, (_, i) => 1 / (i + 1)));
	});

	it('returns the neutral 1/h profile when no segment is given', () => {
		expect(measureProfile([])).toEqual(Array.from({ length: 10 }, (_, i) => 1 / (i + 1)));
	});
});

describe('measuredVariant', () => {
	it('wraps the profile with the given threshold and margin as a judge variant', () => {
		const profile = [1, 0.5, 0.25];
		const variant = measuredVariant(profile, 0.3, 0.02);
		expect(variant.id).toBe('measured');
		expect(variant.profile).toEqual(profile);
		expect(variant.threshold).toBe(0.3);
		expect(variant.margin).toBe(0.02);
	});

	it('copies the profile, so later edits of the variant never reach the caller array', () => {
		const profile = [1, 0.5];
		const variant = measuredVariant(profile, 0.3, 0.02);
		(variant.profile as number[]).push(9);
		expect(profile).toEqual([1, 0.5]);
	});
});
