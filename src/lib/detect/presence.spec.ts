import { describe, expect, it } from 'vitest';
import { magnitudeSpectrum } from '$lib/infrastructure/audio/spectral/fft';
import { hannWindow } from './spectral';
import { MAX_HZ, MIN_HZ, NOTE_HI, NOTE_LO } from './pitch';
import { estimateNoiseFloorDb, notePresences } from './presence';
import { synthChordSpectrum } from '$lib/infrastructure/audio/chords/testing/synthChord';

const RATE = 48000;
const A3 = 57;
const D4 = 62;
const FS4 = 66;

describe('estimateNoiseFloorDb', () => {
	it('reads the noise floor of a bare-noise spectrum within a few dB of its mean power', () => {
		const spectrum = synthChordSpectrum([], RATE); // only the 0.0005 noise floor
		const binHz = RATE / (2 * spectrum.length);
		let meanDb = 0;
		let count = 0;
		for (let k = Math.ceil(MIN_HZ / binHz); k < Math.min(spectrum.length, MAX_HZ / binHz); k++) {
			meanDb += 10 * Math.log10(spectrum[k] * spectrum[k] + 1e-20);
			count++;
		}
		meanDb /= count;
		const floor = estimateNoiseFloorDb(spectrum, RATE);
		expect(Math.abs(floor - meanDb)).toBeLessThan(6);
	});

	it('stays low when a loud chord dominates the spectrum', () => {
		const loud = synthChordSpectrum([A3, D4, FS4], RATE);
		const noiseOnly = synthChordSpectrum([], RATE);
		expect(estimateNoiseFloorDb(loud, RATE)).toBeLessThan(
			estimateNoiseFloorDb(noiseOnly, RATE) + 6
		);
	});
});

describe('notePresences', () => {
	it('marks the played notes present', () => {
		const spectrum = synthChordSpectrum([A3, D4, FS4], RATE);
		const presence = new Map(notePresences(spectrum, RATE).map((p) => [p.midi, p]));
		for (const midi of [A3, D4, FS4]) {
			expect(presence.get(midi)?.present).toBe(true);
		}
		// And ranks them above a note that is not played at all.
		expect(presence.get(A3)!.db).toBeGreaterThan(presence.get(61)!.db);
	});

	it('covers the whole judge range', () => {
		const all = notePresences(synthChordSpectrum([A3], RATE), RATE);
		expect(all[0].midi).toBe(NOTE_LO);
		expect(all.at(-1)?.midi).toBe(NOTE_HI);
	});

	it('ranks the fundamental octave above the octave-above partial overlap', () => {
		// A3's even partials coincide with A4's partials: A4 must score below A3.
		const spectrum = synthChordSpectrum([A3], RATE);
		const presence = new Map(notePresences(spectrum, RATE).map((p) => [p.midi, p]));
		expect(presence.get(A3)!.db).toBeGreaterThan(presence.get(A3 + 12)!.db);
	});

	it('assigns a slightly detuned note to its own midi (parabolic peak), not the neighbour', () => {
		// +30 cents: below one bin at low frequency, so the integer peak bin can round to the
		// neighbour; the parabolic peak must keep it on the played note.
		const rate = 48000;
		const f0 = 220 * Math.pow(2, 30 / 1200); // A3 +30 cents
		const n = 8192;
		const signal = new Float32Array(rate); // 1 s of the detuned note
		for (let i = 0; i < rate; i++) {
			let v = 0;
			for (let h = 1; h <= 10; h++) v += (1 / h) * Math.sin(2 * Math.PI * h * f0 * (i / rate));
			signal[i] = v * 0.1;
		}
		const window = hannWindow(n);
		const frame = new Float64Array(n);
		for (let i = 0; i < n; i++) frame[i] = signal[i] * window[i];
		const spectrum = magnitudeSpectrum(frame);
		const present = notePresences(spectrum, rate)
			.filter((p) => p.present)
			.map((p) => p.midi);
		expect(present).toContain(57); // A3, not 58
		expect(present).not.toContain(58);
	});

	it('finds nothing present in pure noise at the default gate', () => {
		const spectrum = synthChordSpectrum([], RATE);
		const all = notePresences(spectrum, RATE);
		expect(all.every((p) => !p.present)).toBe(true);
	});

	it('gates by dB above the floor: a quiet note under the gate is absent, a loud one present', () => {
		const loud = synthChordSpectrum([A3], RATE);
		const floor = estimateNoiseFloorDb(loud, RATE);
		const p = new Map(notePresences(loud, RATE).map((x) => [x.midi, x]));
		const db = p.get(A3)!.db;
		// Just above the measured level: present. Far below it: absent.
		expect(
			notePresences(loud, RATE, { gateDb: db - floor - 1 }).find((x) => x.midi === A3)?.present
		).toBe(true);
		expect(
			notePresences(loud, RATE, { gateDb: db - floor + 1 }).find((x) => x.midi === A3)?.present
		).toBe(false);
	});
});
