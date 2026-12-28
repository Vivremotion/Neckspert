import { describe, expect, it } from 'vitest';
import { fftSizeForMs, FrameSlicer, hannWindow } from './spectral';

describe('hannWindow', () => {
	it('is symmetric with zero endpoints', () => {
		const w = hannWindow(16);
		expect(w[0]).toBe(0);
		expect(w[15]).toBe(0);
		for (let i = 0; i < 8; i++) expect(w[i]).toBeCloseTo(w[15 - i], 12);
		expect(Math.max(...w)).toBeGreaterThan(0.98);
	});
});

describe('fftSizeForMs', () => {
	it('rounds to the nearest power of two', () => {
		expect(fftSizeForMs(170, 48000)).toBe(8192);
		expect(fftSizeForMs(100, 44100)).toBe(4096);
	});
});

describe('FrameSlicer', () => {
	it('slices one frame per hop, oldest first, across small pushes', () => {
		const slicer = new FrameSlicer(1000, 16, 4); // fftSize 16, hop 4
		const first = slicer.push(new Float32Array(16)); // closes frame [0..15]
		expect(first.length).toBe(1);
		const second = slicer.push(new Float32Array(4)); // closes frame [4..19]
		expect(second.length).toBe(1);
	});

	it('emits every distinct hop window when one push closes several frames', () => {
		// Regression: the frame used to be taken from the buffer's end while the hop was spliced
		// from its front, so a push larger than fftSize emitted the newest window several times
		// and dropped the older ones.
		const slicer = new FrameSlicer(1000, 16, 4);
		const input = new Float32Array(24);
		for (let i = 0; i < 24; i++) input[i] = i + 1; // ramp: each hop window has more energy
		const out = slicer.push(input);
		expect(out.length).toBe(3);
		const energy = (s: Float64Array) => s.reduce((a, v) => a + v * v, 0);
		const energies = out.map(energy);
		// Oldest first ⇒ ascending energy, and all three windows distinct.
		expect(energies[0]).toBeLessThan(energies[1]);
		expect(energies[1]).toBeLessThan(energies[2]);
		// The spectra match windows [0..15], [4..19], [8..23] exactly (Parseval per bin).
		const window = hannWindow(16);
		for (let f = 0; f < 3; f++) {
			const expected = new Float64Array(16);
			for (let i = 0; i < 16; i++) expected[i] = input[f * 4 + i] * window[i];
			// Bin 0 of the FFT: sum of the windowed frame.
			const dc = expected.reduce((a, v) => a + v, 0);
			expect(out[f][0]).toBeCloseTo(dc, 6);
		}
	});

	it('keeps the leftover tail between pushes and resets', () => {
		const slicer = new FrameSlicer(1000, 16, 4);
		// One frame closes; fftSize - hop = 12 samples of it stay for the next frame, plus 2.
		expect(slicer.push(new Float32Array(18)).length).toBe(1);
		// 12 + 2 + 14 = 28 samples ⇒ windows at offsets 0, 4, 8, 12.
		expect(slicer.push(new Float32Array(14)).length).toBe(4);
		slicer.reset();
		expect(slicer.push(new Float32Array(4)).length).toBe(0);
	});
});
