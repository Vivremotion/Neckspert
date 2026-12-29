import { magnitudeSpectrum } from '$lib/infrastructure/audio/spectral/fft';

/** Symmetric Hann window of length n. */
export function hannWindow(n: number): Float64Array {
	const window = new Float64Array(n);
	for (let i = 0; i < n; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
	return window;
}

/** The power of two nearest to `ms` milliseconds at `sampleRate`. */
export function fftSizeForMs(ms: number, sampleRate: number): number {
	return 2 ** Math.round(Math.log2((ms / 1000) * sampleRate));
}

/**
 * Slices a pushed sample stream into overlapping Hann-windowed frames and returns each frame's
 * magnitude spectrum. This file is the single import point to the repo's FFT: extracting the
 * detect lib for another project means replacing this one module.
 */
export class FrameSlicer {
	private readonly buffer: number[] = [];
	private readonly window: Float64Array;
	readonly fftSize: number;
	readonly hop: number;

	constructor(sampleRate: number, windowMs: number, hopMs: number) {
		this.fftSize = fftSizeForMs(windowMs, sampleRate);
		this.hop = Math.max(1, Math.round((hopMs / 1000) * sampleRate));
		this.window = hannWindow(this.fftSize);
	}

	/** Appends samples; returns the spectra of every complete frame they close, oldest first. */
	push(samples: Float32Array): Float64Array[] {
		for (let i = 0; i < samples.length; i++) this.buffer.push(samples[i]);
		const out: Float64Array[] = [];
		while (this.buffer.length >= this.fftSize) {
			// The frame is taken from the front of the buffer: successive frames advance by one
			// hop and come out oldest first.
			const frame = new Float64Array(this.fftSize);
			for (let i = 0; i < this.fftSize; i++) frame[i] = this.buffer[i] * this.window[i];
			out.push(magnitudeSpectrum(frame));
			this.buffer.splice(0, this.hop);
		}
		return out;
	}

	reset(): void {
		this.buffer.length = 0;
	}
}

/**
 * Fractional bin of a spectral peak by parabolic interpolation of its three bins: at low
 * frequencies a semitone is narrower than one bin, so the integer peak bin alone misassigns the
 * note. Returns the bin position as a float (bin + delta, |delta| <= 0.5).
 */
export function parabolicPeakBin(spectrum: Float64Array, bin: number): number {
	if (bin <= 0 || bin >= spectrum.length - 1) return bin;
	const a = spectrum[bin - 1],
		b = spectrum[bin],
		c = spectrum[bin + 1];
	const denom = a - 2 * b + c;
	if (denom === 0) return bin;
	const delta = (0.5 * (a - c)) / denom;
	return bin + Math.max(-0.5, Math.min(0.5, delta));
}
