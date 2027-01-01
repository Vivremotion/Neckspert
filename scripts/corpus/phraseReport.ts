/**
 * The per-path report of a phrase placement bench take. One pure reduction over the matched
 * pairs, the ground-truth annotations and the detected attacks (with their phrase-computation
 * results). Every count carries its denominator explicitly; no global score is computed.
 *
 * Ambiguous ground-truth attacks are excluded from every denominator but still appear in the
 * detected count when the chain heard them.
 */
import type { GroundTruthAttack } from './phraseAnnotations.ts';
import type { MatchResult } from './phraseMatch.ts';

export interface DetectedAttack {
	/** Detected attack time in seconds, latency already removed. */
	timeSec: number;
	/** Detected MIDI pitch, null when unreadable. */
	midi: number | null;
	/** Whether the pitch was read. */
	readable: boolean;
	/** Range index attributed by the phrase computation. */
	rangeIndex: number;
	/** Placement result: 'inside' the window, 'outside' it, null without divisions. */
	placement: 'inside' | 'outside' | null;
	/** Signed placement offset in ms, null when no position is associated. */
	offsetMs: number | null;
}

export interface PathReportInput {
	truth: readonly GroundTruthAttack[];
	detected: readonly DetectedAttack[];
	match: MatchResult;
}

export interface PathReport {
	/** Non-ambiguous ground-truth attacks (denominator for losses). */
	truthAttacks: number;
	/** All detected attacks, including those matching ambiguous truth. */
	detectedAttacks: number;
	/** Bijective matched pairs. */
	matched: number;
	/** Non-ambiguous truth attacks with no detected match. */
	losses: number;
	/** Detected attacks with no truth match. */
	extras: number;
	/** Detected attacks whose pitch was not read. */
	unreadable: number;
	/** Matched pairs where both sides know the pitch and they differ. */
	pitchErrors: number;
	/** Matched pairs where both sides know the pitch (denominator for pitchErrors). */
	pitchKnown: number;
	/** Matched pairs where the attributed range equals the expected range. */
	rangeCorrect: number;
	/** Matched pairs (denominator for rangeCorrect). */
	rangeTotal: number;
	/** Matched pairs placed inside the window. */
	placed: number;
	/** Matched pairs with a placement result (denominator for placed). */
	placementTotal: number;
	/** Mean absolute timing offset over matched pairs, null when none. */
	meanAbsoluteOffsetMs: number | null;
	/** Maximum absolute timing offset over matched pairs, null when none. */
	maxAbsoluteOffsetMs: number | null;
	/** All signed offsets in ms over matched pairs (detected minus truth). */
	signedOffsetsMs: number[];
}

/**
 * Reduces one path's inputs to its report. Ambiguous truth attacks are excluded from the truth
 * denominator and from loss counting; a detected attack matched to an ambiguous truth attack
 * still counts as detected and as matched.
 */
export function computePathReport(input: PathReportInput): PathReport {
	const { truth, detected, match } = input;
	const ambiguous = new Set<number>();
	for (const [i, attack] of truth.entries()) {
		if (attack.ambiguous) ambiguous.add(i);
	}

	const scoredTruth = truth.filter((_, i) => !ambiguous.has(i));
	const scoredTruthIndices = new Set<number>();
	for (const [i] of truth.entries()) {
		if (!ambiguous.has(i)) scoredTruthIndices.add(i);
	}

	let unreadable = 0;
	for (const attack of detected) {
		if (!attack.readable) unreadable++;
	}

	let pitchErrors = 0;
	let pitchKnown = 0;
	let rangeCorrect = 0;
	let placed = 0;
	let placementTotal = 0;
	const absoluteOffsets: number[] = [];
	const signedOffsets: number[] = [];

	for (const pair of match.pairs) {
		const truthAttack = truth[pair.truthIndex];
		const detectedAttack = detected[pair.detectedIndex];
		signedOffsets.push(pair.offsetMs);
		absoluteOffsets.push(Math.abs(pair.offsetMs));

		// Pitch: only when both sides know it.
		if (truthAttack.midi !== null && detectedAttack.readable && detectedAttack.midi !== null) {
			pitchKnown++;
			if (truthAttack.midi !== detectedAttack.midi) pitchErrors++;
		}

		// Range attribution: compare attributed range to expected range.
		if (detectedAttack.rangeIndex === truthAttack.rangeIndex) rangeCorrect++;

		// Placement: only when the phrase computation produced a result.
		if (detectedAttack.placement !== null) {
			placementTotal++;
			if (detectedAttack.placement === 'inside') placed++;
		}
	}

	// Losses: non-ambiguous truth attacks with no match.
	let losses = 0;
	for (const index of match.unmatchedTruth) {
		if (!ambiguous.has(index)) losses++;
	}

	const meanAbsolute =
		absoluteOffsets.length > 0
			? absoluteOffsets.reduce((sum, v) => sum + v, 0) / absoluteOffsets.length
			: null;
	const maxAbsolute = absoluteOffsets.length > 0 ? Math.max(...absoluteOffsets) : null;

	return {
		truthAttacks: scoredTruth.length,
		detectedAttacks: detected.length,
		matched: match.pairs.length,
		losses,
		extras: match.unmatchedDetected.length,
		unreadable,
		pitchErrors,
		pitchKnown,
		rangeCorrect,
		rangeTotal: match.pairs.length,
		placed,
		placementTotal,
		meanAbsoluteOffsetMs: meanAbsolute,
		maxAbsoluteOffsetMs: maxAbsolute,
		signedOffsetsMs: signedOffsets
	};
}
