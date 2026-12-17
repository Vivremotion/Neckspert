/**
 * Chord verification by fitting harmonic combs (the `nnls-abs` judge of the triad detection
 * spike, docs/superpowers/specs/2026-10-06-triades-detection-spike.md). Every value is a
 * starting point, to calibrate.
 */

/** Analysis window length the transform size is fitted to (8192 points at 48 kHz). */
export const TARGET_WINDOW_S = 0.17;

/** A spectrum every FFT_SIZE / HOP_DIVISOR samples (1024 at 48 kHz, about 21 ms). */
export const HOP_DIVISOR = 8;

/**
 * First reading of an attack: before it, the window holds mostly the attack's noise. 200 ms is
 * the adopted production value (DECISION.md, piste B): measured first reading of the retained
 * rejection policy, `per-frame` at median aggregation.
 */
export const FIRST_READING_MS = 200;
/** Readings follow every JUDGE_EVERY_MS, until LAST_READING_MS, the last one. */
export const JUDGE_EVERY_MS = 100;
export const LAST_READING_MS = 2000;
/** The same wrong shape decided this many readings in a row is final. */
export const STABLE_READINGS = 3;
/** A reading that still recognizes nothing at this length is final. */
export const NOTHING_FINAL_MS = 1000;
/**
 * A new attack closes the window of an earlier one older than this: the notes of an arpeggio come
 * within it, a chord played again comes later (sooner, it is read with the first one)…
 */
export const ARPEGGIO_SPAN_MS = 500;
/**
 * …unless the new attack is weaker than STRUM_STRENGTH: then it is taken for one more note of an
 * arpeggio, up to this age of the earlier window. On the triad corpus (DI, 2026-11-02), the first
 * attack of a strum has a strength of 0.44 to 0.65 (10th to 90th percentile), the notes of an
 * arpeggio after its first 0.16 to 0.35; the arpeggios in eighths at 80 bpm play their third note
 * 580 to 750 ms after the first.
 */
export const ARPEGGIO_NOTES_SPAN_MS = 1000;
export const STRUM_STRENGTH = 0.4;
/**
 * The attack sensor tells an attack this long after it at the latest (66 to 150 ms on the 1 603
 * attacks of the triad corpus): a window is read only once no attack can still be told inside it,
 * so a chord struck next is never read with the one before.
 */
export const ATTACK_NOTICE_S = 0.16;
/** Readings journaled with their spectrum, besides the final one. */
export const SPECTRUM_POINTS_MS: readonly number[] = [250, 500, 1000, 2000];

/**
 * The `flatness` pooling policy excludes a frame whose spectral flatness is above this: a
 * transient's broadband noise is flat, a tenue's partials are peaky. Measured to separate the
 * two; to calibrate.
 */
export const FLATNESS_GATE = 0.5;

/**
 * MIDI notes a comb is built for: B1, the seventh string, to C6. Beyond them a candidate scores 0
 * (the verifier journals it, `chord.out-of-range`).
 */
export const NOTE_LO = 35;
export const NOTE_HI = 84;

/**
 * Spectrum range the fit explains. The floor keeps the mains hum (50 or 60 Hz) out and cuts only
 * the fundamental of B1 (61.7 Hz), whose nine other partials decide it: measured on the corpus
 * read an octave down (#13), a floor of 55 Hz recognized not one chord more and lost one on the
 * built-in mic.
 */
export const MIN_HZ = 70;
export const COMB_MAX_HZ = 5000;

/**
 * Spectrum range sent to the diagnostic journal with each report: wide enough for the whitening
 * bands, so variants can be replayed exactly later.
 */
export const SPECTRUM_KEEP_MIN_HZ = 20;
export const SPECTRUM_KEEP_MAX_HZ = 6300;

export const COMB_HARMONICS = 10;
/** Gaussian width of each partial, in bins. */
export const COMB_WIDTH_BINS = 1.6;
/** String inharmonicity coefficient B. */
export const COMB_INHARMONICITY = 1e-4;

/** Klapuri's whitening exponent. */
export const WHITENING_NU = 0.33;

/** Below this ratio (weakest / strongest note energy), the score is scaled down. */
export const PRESENCE_RATIO = 0.15;

/**
 * The timbre profile the production judge is built with: the constant derived shape (a) of the
 * retained run (DECISION.md, piste B — derivation of the T4 frontier, objective 71.2 % half
 * derivation), harmonics 1..10 relative to the fundamental. No per-instrument entry: the
 * measured-profiles calibration (B2) is still to be built.
 */
export const JUDGE_PROFILE: readonly number[] = [
	1.41, 0.5, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035
];

/**
 * The decision bar the production judge reads at: the global operating point of the retained
 * candidate in its delivered configuration — `per-frame` @ 200 ms · (a) — threshold 0.4 and
 * margin 0.1 (DECISION.md, piste B; with the embedded T4-derived (a), first-final TAR 29.9 %
 * at this point on the corpus — 27.5 % through the T7 cache machinery; the selection row's
 * 19.1 % rode a per-policy re-derived (a)). One point for every window of the grid; a variant
 * may still refine it per window by making its threshold a function of the reading's length.
 */
export const JUDGE_THRESHOLD = 0.4;
export const JUDGE_MARGIN = 0.1;

/** The power of two nearest to TARGET_WINDOW_S at this sample rate. */
export function fftSizeFor(sampleRate: number): number {
	return 2 ** Math.round(Math.log2(TARGET_WINDOW_S * sampleRate));
}

export function hopSizeFor(sampleRate: number): number {
	return fftSizeFor(sampleRate) / HOP_DIVISOR;
}
