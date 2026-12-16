import { COMB_MAX_HZ, MIN_HZ } from './constants';

/** Symmetric Hann window of length n. */
export function hannWindow(n: number): Float64Array {
	const window = new Float64Array(n);
	for (let i = 0; i < n; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
	return window;
}

/** Keeps each bin's peak: a note counts once it has sounded, even late in the window. */
export function maxPool(into: Float64Array, spectrum: Float64Array): void {
	for (let k = 0; k < into.length; k++) if (spectrum[k] > into[k]) into[k] = spectrum[k];
}

/**
 * Pools frames by the median of each bin: a transient louder than the tenue in every bin is
 * minority (it spans a few frames of a long window) and drops out of the pool.
 */
export function medianPool(frames: readonly Float64Array[]): Float64Array {
	const pooled = new Float64Array(frames[0].length);
	const column = new Float64Array(frames.length);
	for (let k = 0; k < pooled.length; k++) {
		for (let f = 0; f < frames.length; f++) column[f] = frames[f][k];
		const sorted = Array.from(column).sort((a, b) => a - b);
		const mid = sorted.length >> 1;
		pooled[k] =
			sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
	}
	return pooled;
}

/**
 * How flat a spectrum is, over the bins the judge keeps ([MIN_HZ, COMB_MAX_HZ]): the geometric
 * mean of the magnitudes over their arithmetic mean. Near 1 the energy is spread evenly — a
 * transient's broadband noise; well below, a few partials carry it — a tenue. A silent bin
 * makes the geometric mean 0: such a frame is never read as flat.
 */
export function spectralFlatness(spectrum: Float64Array, sampleRate: number): number {
	const bins = spectrum.length;
	const width = sampleRate / (2 * bins);
	const k0 = Math.ceil(MIN_HZ / width);
	const k1 = Math.min(bins, Math.floor(COMB_MAX_HZ / width));
	let logSum = 0;
	let sum = 0;
	let count = 0;
	for (let k = k0; k < k1; k++) {
		const magnitude = spectrum[k];
		if (magnitude <= 0) return 0;
		logSum += Math.log(magnitude);
		sum += magnitude;
		count++;
	}
	if (count === 0 || sum <= 0) return 0;
	return Math.exp(logSum / count) / (sum / count);
}

/** Width of one bin of an FFT of `fftSize` points. */
export function binHz(sampleRate: number, fftSize: number): number {
	return sampleRate / fftSize;
}
