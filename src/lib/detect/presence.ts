import {
	HARMONICS,
	INHARMONICITY,
	MAX_HZ,
	MIN_HZ,
	NOTE_HI,
	NOTE_LO,
	WIDTH_BINS,
	midiToHz
} from './pitch';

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
	 * …and when its fundamental peak is a local maximum in the spectrum standing this many dB
	 * above the median of its ±8-bin neighbourhood (the peak excluded). Without it, a played
	 * note's even partials make its sub-octave look present (A3 played, A2 "heard"), and the
	 * Hann skirts of a loud chord make its semitone neighbours look present.
	 */
	fundamentalGateDb?: number;
	/** Percentile of the in-range bin powers (dB) taken as the noise floor. */
	floorPercentile?: number;
}

export interface NotePresence {
	midi: number;
	/** 10·log10 of the harmonic-sum power. */
	db: number;
	/** db − floor ≥ gateDb. */
	present: boolean;
}

/** Per note in range: the summed peak power of its partials and its fundamental peak bin. */
function noteSums(
	pooled: Float64Array,
	sampleRate: number,
	opts: Required<PresenceOptions>
): { midi: number; sum: number; fundamentalBin: number; fundamentalCenter: number }[] {
	const bins = pooled.length;
	const binHz = sampleRate / (2 * bins);
	const out: { midi: number; sum: number; fundamentalBin: number; fundamentalCenter: number }[] =
		[];
	for (let midi = opts.noteLo; midi <= opts.noteHi; midi++) {
		const f0 = midiToHz(midi);
		let sum = 0;
		let fundamentalBin = 0;
		let fundamentalCenter = 0;
		for (let h = 1; h <= opts.harmonics; h++) {
			const f = h * f0 * Math.sqrt(1 + opts.inharmonicity * h * h);
			if (f > opts.maxHz) break;
			const center = f / binHz;
			const lo = Math.max(0, Math.floor(center - opts.widthBins));
			const hi = Math.min(bins - 1, Math.ceil(center + opts.widthBins));
			let peak = 0;
			let peakBin = lo;
			for (let k = lo; k <= hi; k++)
				if (pooled[k] > peak) {
					peak = pooled[k];
					peakBin = k;
				}
			if (h === 1) {
				fundamentalBin = peakBin;
				fundamentalCenter = center;
			}
			sum += peak * peak;
		}
		out.push({ midi, sum, fundamentalBin, fundamentalCenter });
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
	fundamentalGateDb: 20,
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

/**
 * Presence of every note in range: for each MIDI note, the spectrum is peak-picked in
 * `widthBins` around each partial's inharmonic frequency and the partial powers are summed. The
 * note is present when that sum clears the noise floor by `gateDb`, and its fundamental is a
 * sharp local peak (`fundamentalGateDb` above the median of its ±8-bin neighbourhood) — so
 * leakage skirts and sub-octaves of played notes do not pass.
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
	return noteSums(pooled, sampleRate, opts).map(
		({ midi, sum, fundamentalBin, fundamentalCenter }) => {
			const db = 10 * Math.log10(sum + 1e-20);
			// The fundamental peak must sit at the note's own nominal frequency — not on a stronger
			// neighbour's peak that the pick window reaches at low frequencies, where a semitone is
			// only ~2 bins away — and it must be a local maximum, which a Hann skirt is not.
			const nearCenter = Math.abs(fundamentalBin - fundamentalCenter) <= opts.widthBins;
			const localMax =
				fundamentalBin > 0 &&
				fundamentalBin < bins - 1 &&
				pooled[fundamentalBin] >= pooled[fundamentalBin - 1] &&
				pooled[fundamentalBin] >= pooled[fundamentalBin + 1];
			const center = fundamentalBin;
			const lo = Math.max(1, center - 8);
			const hi = Math.min(bins - 1, center + 8);
			const neighbors: number[] = [];
			for (let k = lo; k <= hi; k++) {
				if (Math.abs(k - center) > 2) neighbors.push(pooled[k] * pooled[k]);
			}
			const localDb = 10 * Math.log10(medianPower(neighbors) + 1e-20);
			const fundamentalDb =
				10 * Math.log10(pooled[fundamentalBin] * pooled[fundamentalBin] + 1e-20);
			return {
				midi,
				db,
				present:
					nearCenter &&
					localMax &&
					db - floorDb >= opts.gateDb &&
					fundamentalDb - localDb >= opts.fundamentalGateDb
			};
		}
	);
}
