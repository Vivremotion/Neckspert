import type { Midi, StringNumber } from '$lib/domain/music';

/** A chord the player may have played: a voicing at one position, chosen by the presenter. */
export interface ChordCandidate {
	/** Chosen by the presenter: voicing key and position. */
	id: string;
	/** From the domain ('expected', 'other-inversion'…), never read by the sensor. */
	kind: string;
	notes: readonly { string: StringNumber; fret: number; midi: Midi }[];
}

/**
 * Optional detection settings for this round (the chord matcher's poolMs/threshold/margin/
 * contrastScaleDb, from the exercise's `detection` field); absent: the verifier's defaults.
 * Read only by the verifier adapter.
 */
export interface ChordDetectionOptions {
	poolMs?: number;
	threshold?: number;
	margin?: number;
	contrastScaleDb?: number;
}

/** What a round listens for: the expected candidate among the known ones. */
export interface ChordExpectation {
	/** Audio time (s) the round opens at. */
	opensAt: number;
	/** Ids of the expected candidates: any of them is the right chord. */
	expected: readonly string[];
	candidates: readonly ChordCandidate[];
	style: 'strummed' | 'arpeggiated' | 'mixed' | 'unknown';
	/** Optional per-round detection settings; absent: the verifier's defaults. */
	detection?: ChordDetectionOptions;
}

/** One judge variant's view of a window. */
export interface ChordVariantReport {
	id: string;
	/** Candidate retained, or null. */
	decided: string | null;
	/** Score of each candidate, by id. */
	scores: Readonly<Record<string, number>>;
}

export interface ChordReport {
	/** Audio time (s) of the attack, latency not removed. */
	time: number;
	/** Span covered since the attack. */
	windowMs: number;
	/** The active variant's decision. */
	decided: string | null;
	/**
	 * No better reading of this attack will follow, and none comes after it: the decision is an
	 * expected candidate, or the same shape held long enough, or nothing recognized for long
	 * enough, or this is the attack's last reading (last one, cut short, or closed by a new attack).
	 */
	final: boolean;
	variants: readonly ChordVariantReport[];
}

/**
 * Says which known candidate a played chord matches. Knows no set of items; the technique behind it
 * (spectral fit, hexaphonic pickup…) is the adapter's business.
 */
export interface ChordVerifierPort {
	/** Sets the expectation of the round that opens; null: nothing to listen for. */
	expect(expectation: ChordExpectation | null): void;
	/** Returns the unsubscribe function. */
	onReport(callback: (report: ChordReport) => void): () => void;
}
