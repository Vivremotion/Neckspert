/**
 * The per-path report of a phrase placement bench take. One pure reduction over the matched
 * pairs, the ground-truth annotations and the detected attacks (with their phrase-computation
 * results). Every count carries its denominator explicitly; no global score is computed.
 *
 * The caller pre-filters ambiguous attacks from the truth list before matching and reporting;
 * this function receives only scored attacks and needs no ambiguous handling of its own.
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
	/** When the reading arrived during playback, in WAV seconds. Absent on the ideal path. */
	arrivalS?: number;
}

export interface PathReportInput {
	truth: readonly GroundTruthAttack[];
	detected: readonly DetectedAttack[];
	match: MatchResult;
}

export interface PathReport {
	/** Ground-truth attacks (denominator for losses). */
	truthAttacks: number;
	/** All detected attacks. */
	detectedAttacks: number;
	/** Bijective matched pairs. */
	matched: number;
	/** Truth attacks with no detected match. */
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
 * Reduces one path's inputs to its report. The truth list is expected to be pre-filtered by the
 * caller (ambiguous attacks removed); every count reads the same index space as the match.
 */
export function computePathReport(input: PathReportInput): PathReport {
	const { truth, detected, match } = input;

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

	const meanAbsolute =
		absoluteOffsets.length > 0
			? absoluteOffsets.reduce((sum, v) => sum + v, 0) / absoluteOffsets.length
			: null;
	const maxAbsolute = absoluteOffsets.length > 0 ? Math.max(...absoluteOffsets) : null;

	return {
		truthAttacks: truth.length,
		detectedAttacks: detected.length,
		matched: match.pairs.length,
		losses: match.unmatchedTruth.length,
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
