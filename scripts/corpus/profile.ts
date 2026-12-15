import {
	COMB_HARMONICS,
	COMB_INHARMONICITY,
	NOTE_HI,
	NOTE_LO,
	fftSizeFor
} from '../../src/lib/infrastructure/audio/chords/constants.ts';
import { midiToHz } from '../../src/lib/infrastructure/audio/chords/comb.ts';
import { binHz, hannWindow, maxPool } from '../../src/lib/infrastructure/audio/chords/spectrum.ts';
import { magnitudeSpectrum } from '../../src/lib/infrastructure/audio/spectral/fft.ts';
import type { JudgeVariant } from '../../src/lib/infrastructure/audio/chords/variants.ts';

/** A segment cut around one lone note: its attack plus about 0.3 s of sustain. */
export interface NoteSegment {
	samples: Float32Array;
	sampleRate: number;
	midi: number;
}

/**
 * The harmonic profile of a sound setting, measured on the lone notes its corpus takes record
 * (`ancrer`): for each segment, the peak amplitude around every partial of `midi` (frequencies
 * placed like `noteComb`, at `COMB_INHARMONICITY`), normalized by the fundamental; the profile is
 * the median of the relative amplitudes across segments. Segments whose note sits out of the
 * judge's range are skipped; when none remains (or none was given) the neutral 1/h profile is
 * returned, the judge's starting point.
 */
export function measureProfile(
	segments: readonly NoteSegment[],
	harmonics: number = COMB_HARMONICS
): number[] {
	const perNote: number[][] = [];
	for (const segment of segments) {
		if (segment.midi < NOTE_LO || segment.midi > NOTE_HI) continue;
		const amplitudes = partialAmplitudes(
			segment.samples,
			segment.sampleRate,
			segment.midi,
			harmonics
		);
		if (!amplitudes || amplitudes[0] <= 0) continue;
		perNote.push(amplitudes.map((a) => a / amplitudes[0]));
	}
	if (perNote.length === 0) {
		return Array.from({ length: harmonics }, (_, i) => 1 / (i + 1));
	}
	return Array.from({ length: harmonics }, (_, h) => median(perNote.map((p) => p[h])));
}

/** A variant that judges with a measured profile instead of the default 1/h one. */
export function measuredVariant(
	profile: readonly number[],
	threshold: number,
	margin: number
): JudgeVariant {
	return { id: 'measured', profile: [...profile], threshold, margin };
}

/**
 * Peak amplitude around each of the first `harmonics` partials of the note, in the segment's
 * peak-held spectrum: the segment is read frame by frame as the judge reads a window (Hann
 * window, the production transform size, hops of an eighth of it), then the highest bin in a band
 * of one semitone around each partial is refined by log-parabolic interpolation — a bare bin peak
 * reads Hann's scalloping loss (up to −1.4 dB, off by 15%), while the interpolated vertex stays
 * within about 4% of the true amplitude whatever the partial's offset inside a bin.
 */
function partialAmplitudes(
	samples: Float32Array,
	sampleRate: number,
	midi: number,
	harmonics: number
): number[] | null {
	let n = fftSizeFor(sampleRate);
	if (samples.length < n) {
		n = 2 ** Math.floor(Math.log2(samples.length));
		if (n < 2) return null;
	}
	const window = hannWindow(n);
	const resolution = binHz(sampleRate, n);
	const pooled = new Float64Array(n / 2);
	const frame = new Float64Array(n);
	for (let start = 0; start + n <= samples.length; start += Math.max(1, Math.floor(n / 8))) {
		for (let i = 0; i < n; i++) frame[i] = samples[start + i] * window[i];
		maxPool(pooled, magnitudeSpectrum(frame));
	}
	const f0 = midiToHz(midi);
	const amplitudes: number[] = [];
	for (let h = 1; h <= harmonics; h++) {
		const f = h * f0 * Math.sqrt(1 + COMB_INHARMONICITY * h * h);
		amplitudes.push(peakInBand(pooled, resolution, f));
	}
	return amplitudes;
}

/** Interpolated spectral peak in a band of one semitone around `f` (0 when it is beyond Nyquist). */
function peakInBand(spectrum: Float64Array, resolution: number, f: number): number {
	const halfSemitone = 2 ** (1 / 24);
	const lo = Math.max(1, Math.ceil(f / halfSemitone / resolution));
	const hi = Math.min(spectrum.length - 2, Math.floor((f * halfSemitone) / resolution));
	let k: number;
	if (lo > hi) {
		k = Math.round(f / resolution);
		if (k < 1 || k >= spectrum.length) return 0;
	} else {
		k = lo;
		for (let j = lo + 1; j <= hi; j++) if (spectrum[j] > spectrum[k]) k = j;
	}
	const a = spectrum[k - 1];
	const b = spectrum[k];
	const c = k < spectrum.length - 1 ? spectrum[k + 1] : 0;
	if (a <= 0 || b <= 0 || c <= 0) return b;
	const la = Math.log(a);
	const lb = Math.log(b);
	const lc = Math.log(c);
	const denom = la - 2 * lb + lc;
	if (denom >= 0) return b;
	const d = (0.5 * (la - lc)) / denom;
	return Math.exp(lb - 0.25 * (la - lc) * d);
}

function median(values: number[]): number {
	const sorted = [...values].sort((x, y) => x - y);
	const mid = sorted.length >> 1;
	return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
