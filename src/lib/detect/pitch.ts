/** MIDI note ↔ frequency: A4 (69) = 440 Hz. */
export function midiToHz(midi: number): number {
	return 440 * 2 ** ((midi - 69) / 12);
}

/** Frequency of a MIDI note (fractional); round at the call site for a note number. */
export function hzToMidi(hz: number): number {
	return 69 + 12 * Math.log2(hz / 440);
}

/**
 * Frequency of partial `h` of a note at `f0` Hz, stretched by the string inharmonicity
 * coefficient `B`: h·f0·√(1+B·h²). The one place the partial series is computed.
 */
export function partialHz(f0: number, h: number, inharmonicity: number): number {
	return h * f0 * Math.sqrt(1 + inharmonicity * h * h);
}

/** Judge's note range: B1 to C6. */
export const NOTE_LO = 35;
export const NOTE_HI = 84;

/** Spectrum range considered: above mains hum, up to the top partial worth summing. */
export const MIN_HZ = 70;
export const MAX_HZ = 5000;

/** Partials summed per candidate note. */
export const HARMONICS = 10;
/** Peak-pick half-width around each partial, in bins. */
export const WIDTH_BINS = 1.6;
/** String inharmonicity coefficient B: partial h sits at h·f0·√(1+B·h²). */
export const INHARMONICITY = 1e-4;
