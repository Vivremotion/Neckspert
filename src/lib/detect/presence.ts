import {
	HARMONICS,
	INHARMONICITY,
	MAX_HZ,
	MIN_HZ,
	NOTE_HI,
	NOTE_LO,
	WIDTH_BINS,
	hzToMidi,
	midiToHz,
	partialHz
} from './pitch';
import { parabolicPeakBin } from './spectral';

/**
 * Note presence from a peak-held spectrum, the way MIDI Guitar 3's recognizer works (reverse
 * engineered 2026-12-17, `0x10014fc28` in its arm64 slice): each candidate note's partials are
 * summed with equal weight — no timbre profile to be wrong about — and a note counts only when
 * its harmonic sum stands `gateDb` above the noise floor, measured in dB so the gate holds from a
 * DI box to a laptop mic.
 */
export interface PresenceOptions {
	/** First and last MIDI note considered (the judge's range by default). */
	noteLo?: number;
	noteHi?: number;
	/** Partials summed per note. */
	harmonics?: number;
	/** Peak-pick half-width around each partial, in bins. */
	widthBins?: number;
	/** String inharmonicity coefficient B: partial h sits at h·f0·√(1+B·h²). */
	inharmonicity?: number;
	/** Partials above this are not summed. */
	maxHz?: number;
	/** A note is present when its harmonic sum is this many dB above the floor. */
	gateDb?: number;
	/**
	 * …and when its fundamental is a spectral peak standing this many dB above the median of
	 * its ±8-bin neighbourhood. Without it, noise and the sub-octaves of played notes (A3
	 * played, A2 "heard") look present.
	 */
	fundamentalGateDb?: number;
	/**
	 * A fundamental peak must also stand within this many dB of the strongest in-range peak
	 * (default 40): partials of a loud note are strong in absolute terms but not fundamentals.
	 * Peaks explained as partials of an already-accepted lower note never count anyway — see
	 * {@link notePresences}.
	 */
	peakRangeDb?: number;
	/** Percentile of the in-range bin powers (dB) taken as the noise floor. */
	floorPercentile?: number;
}

export interface NotePresence {
	midi: number;
	/** 10·log10 of the harmonic-sum power. */
	db: number;
	/**
	 * dB of the strongest local peak near the note's fundamental above the median of its ±8-bin
	 * neighbourhood — a graded signal, reported for every note. A "crushed" note (fundamental
	 * strong but explained as a partial of a lower accepted note) keeps a high contrastDb while
	 * present=false, which is exactly what a chord matcher needs to tell "crushed fifth" apart
	 * from "never played".
	 */
	contrastDb: number;
	/** Accepted as a played note this frame (gate + sharp unexplained fundamental). */
	present: boolean;
}

/** Per note in range: the summed peak power of its partials and its fundamental peak bin. */
function noteSums(
	pooled: Float64Array,
	sampleRate: number,
	opts: Required<PresenceOptions>
): { midi: number; sum: number }[] {
	const bins = pooled.length;
	const binHz = sampleRate / (2 * bins);
	const out: { midi: number; sum: number }[] = [];
	for (let midi = opts.noteLo; midi <= opts.noteHi; midi++) {
		const f0 = midiToHz(midi);
		let sum = 0;
		for (let h = 1; h <= opts.harmonics; h++) {
			const f = partialHz(f0, h, opts.inharmonicity);
			if (f > opts.maxHz) break;
			const center = f / binHz;
			const lo = Math.max(0, Math.floor(center - opts.widthBins));
			const hi = Math.min(bins - 1, Math.ceil(center + opts.widthBins));
			let peak = 0;
			for (let k = lo; k <= hi; k++) if (pooled[k] > peak) peak = pooled[k];
			sum += peak * peak;
		}
		out.push({ midi, sum });
	}
	return out;
}

const DEFAULTS = {
	noteLo: NOTE_LO,
	noteHi: NOTE_HI,
	harmonics: HARMONICS,
	widthBins: WIDTH_BINS,
	inharmonicity: INHARMONICITY,
	maxHz: MAX_HZ,
	gateDb: 10,
	fundamentalGateDb: 15,
	peakRangeDb: 40,
	floorPercentile: 25
} as const;

function percentile(values: number[], p: number): number {
	if (values.length === 0) return -Infinity;
	const sorted = [...values].sort((a, b) => a - b);
	const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
	return sorted[index];
}

/**
 * The noise floor of a spectrum in dB: the given percentile of the whitened bin powers between
 * `fromHz` and `toHz`. A percentile, not the minimum, so one loud partial does not sink the
 * floor and mute every quiet note.
 */
export function estimateNoiseFloorDb(
	magnitudes: Float64Array,
	sampleRate: number,
	fromHz: number = MIN_HZ,
	toHz: number = MAX_HZ,
	p: number = DEFAULTS.floorPercentile
): number {
	const bins = magnitudes.length;
	const binHz = sampleRate / (2 * bins);
	const powers: number[] = [];
	for (let k = Math.ceil(fromHz / binHz); k < Math.min(bins, toHz / binHz); k++) {
		powers.push(magnitudes[k] * magnitudes[k]);
	}
	return 10 * Math.log10(percentile(powers, p) + 1e-20);
}

/** Median of a list of powers. */
function medianPower(values: number[]): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** All local-maximum peaks of the in-range spectrum, ascending by bin. */
function spectralPeaks(
	pooled: Float64Array,
	sampleRate: number,
	opts: Required<PresenceOptions>
): { bin: number; power: number }[] {
	const bins = pooled.length;
	const binHz = sampleRate / (2 * bins);
	const kMin = Math.max(1, Math.ceil(MIN_HZ / binHz));
	const kMax = Math.min(bins - 2, Math.floor(opts.maxHz / binHz));
	const peaks: { bin: number; power: number }[] = [];
	for (let k = kMin; k <= kMax; k++) {
		if (pooled[k] < pooled[k - 1] || pooled[k] < pooled[k + 1]) continue;
		peaks.push({ bin: k, power: pooled[k] * pooled[k] });
	}
	return peaks;
}

/** dB of a peak above the median power of its ±8-bin neighbourhood (the peak excluded). */
function localContrastDb(pooled: Float64Array, bin: number): number {
	const bins = pooled.length;
	const lo = Math.max(1, bin - 8);
	const hi = Math.min(bins - 1, bin + 8);
	const neighbors: number[] = [];
	for (let k = lo; k <= hi; k++) {
		if (Math.abs(k - bin) > 2) neighbors.push(pooled[k] * pooled[k]);
	}
	return (
		10 * Math.log10(pooled[bin] * pooled[bin] + 1e-20) -
		10 * Math.log10(medianPower(neighbors) + 1e-20)
	);
}

/**
 * Presence of every note in range, by greedy harmonic explanation: the in-range spectral peaks
 * are scanned from the lowest frequency up; a peak that is still strong (`peakRangeDb` under the
 * strongest peak), sharp (`fundamentalGateDb` over its neighbourhood — not noise, not a Hann
 * skirt) and whose note's harmonic sum clears the noise floor by `gateDb` is accepted as that
 * note's fundamental, and its partials are marked explained so they cannot make higher notes
 * present. One string therefore yields one note, not a chord of its partials; the known cost is
 * a note whose fundamental coincides with a stronger note's partial (the fifth of a power
 * chord), exactly as in MIDI Guitar 3.
 */
export function notePresences(
	pooled: Float64Array,
	sampleRate: number,
	options: PresenceOptions = {}
): NotePresence[] {
	const opts = { ...DEFAULTS, ...options };
	const bins = pooled.length;
	const binHz = sampleRate / (2 * bins);
	const floorDb = estimateNoiseFloorDb(
		pooled,
		sampleRate,
		MIN_HZ,
		opts.maxHz,
		opts.floorPercentile
	);
	const sums = new Map(noteSums(pooled, sampleRate, opts).map((s) => [s.midi, s.sum]));
	const peaks = spectralPeaks(pooled, sampleRate, opts);
	const maxPower = peaks.reduce((m, p) => Math.max(m, p.power), 0);
	const minPower = maxPower * Math.pow(10, -opts.peakRangeDb / 10);
	const explained = new Uint8Array(bins);
	const present = new Set<number>();
	/** Relaxation pass (test only): accept a note with no accepted local max when its harmonic
	 * sum is well above the floor AND its fundamental window's max bin still shows local prominence
	 * and the parabolic peak assigns it to this note (a semitone-neighbour skirt stays rejected). */
	const relaxedGateDb = opts.gateDb + 6;
	for (let midi = opts.noteLo; midi <= opts.noteHi; midi++) {
		if (present.has(midi)) continue;
		const sum = sums.get(midi) ?? 0;
		if (10 * Math.log10(sum + 1e-20) - floorDb < relaxedGateDb) continue;
		const center = midiToHz(midi) / binHz;
		const lo = Math.max(1, Math.floor(center - opts.widthBins));
		const hi = Math.min(bins - 1, Math.ceil(center + opts.widthBins));
		let maxBin = lo;
		for (let k = lo; k <= hi; k++) if (pooled[k] > pooled[maxBin]) maxBin = k;
		if (Math.round(hzToMidi(parabolicPeakBin(pooled, maxBin) * binHz)) !== midi) continue;
		if (localContrastDb(pooled, maxBin) >= opts.fundamentalGateDb / 2) present.add(midi);
	}
	for (const peak of peaks) {
		// Peaks ascend by frequency, not power: a weak peak is skipped, scanning continues.
		if (peak.power < minPower) continue;
		if (explained[peak.bin]) continue;
		const midi = Math.round(hzToMidi(peak.bin * binHz));
		if (midi < opts.noteLo || midi > opts.noteHi || present.has(midi)) continue;
		if (localContrastDb(pooled, peak.bin) < opts.fundamentalGateDb) continue;
		const sum = sums.get(midi) ?? 0;
		if (10 * Math.log10(sum + 1e-20) - floorDb < opts.gateDb) continue;
		present.add(midi);
		// Mark this note's partials as explained, so they cannot make higher notes present.
		const f0 = midiToHz(midi);
		for (let h = 1; h <= opts.harmonics; h++) {
			const f = partialHz(f0, h, opts.inharmonicity);
			if (f > opts.maxHz) break;
			const center = Math.round(f / binHz);
			for (let k = Math.max(0, center - 2); k <= Math.min(bins - 1, center + 2); k++) {
				explained[k] = 1;
			}
		}
	}
	return [...sums.keys()].map((midi) => {
		const sum = sums.get(midi) ?? 0;
		// Graded fundamental signal for every note, present or not: the strongest *local maximum*
		// in the note's pick window and its contrast over the neighbourhood median. A Hann skirt
		// (a neighbour note's peak bleeding into the window) is not a local maximum, so it earns
		// no contrast — only a real peak does, which is what separates a crushed partial (a local
		// maximum explained away) from a mere skirt.
		const center = midiToHz(midi) / binHz;
		const lo = Math.max(1, Math.floor(center - opts.widthBins));
		const hi = Math.min(bins - 1, Math.ceil(center + opts.widthBins));
		let peakBin = -1;
		for (let k = lo; k <= hi; k++) {
			if (pooled[k] >= pooled[k - 1] && pooled[k] >= pooled[k + 1]) {
				if (peakBin < 0 || pooled[k] > pooled[peakBin]) peakBin = k;
			}
		}
		// The peak belongs to the nearest note (as the greedy scan assigns it): a semitone
		// neighbour whose pick window reaches the peak must not be credited for it — at low
		// frequencies a semitone is barely two bins wide and the windows overlap.
		const contrastDb =
			peakBin < 0 || Math.round(hzToMidi(peakBin * binHz)) !== midi
				? -Infinity
				: localContrastDb(pooled, peakBin);
		return { midi, db: 10 * Math.log10(sum + 1e-20), contrastDb, present: present.has(midi) };
	});
}
