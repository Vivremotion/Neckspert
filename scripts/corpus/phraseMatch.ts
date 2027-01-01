/**
 * Bijective, reproducible matching between detected attacks and ground-truth attacks.
 *
 * The matching uses only temporal proximity — never pitch correctness, never placement windows.
 * Both lists are sorted by time; the algorithm is a deterministic greedy nearest-neighbour:
 * for each truth attack in order, the closest unmatched detected attack within the threshold is
 * paired with it (the earlier detected attack wins on an exact tie). Each side is used at most
 * once, so the matching is bijective by construction.
 *
 * The threshold must cover the detection chain's delay (the note detector answers some 150 ms
 * after its attack at most) without bridging two distinct played attacks. The default of 150 ms
 * matches that documented upper bound; a take whose shortest inter-attack interval is shorter
 * should pass a smaller threshold explicitly.
 */

export const DEFAULT_MATCH_THRESHOLD_MS = 150;

export interface TimedAttack {
	timeSec: number;
}

export interface MatchedPair {
	truthIndex: number;
	detectedIndex: number;
	/** Signed offset in ms: detected minus truth. Positive means detected late. */
	offsetMs: number;
}

export interface MatchResult {
	pairs: MatchedPair[];
	/** Indices into the truth list with no detected match (losses). */
	unmatchedTruth: number[];
	/** Indices into the detected list with no truth match (extras / duplicates). */
	unmatchedDetected: number[];
}

/**
 * Matches detected attacks to ground-truth attacks bijectively by temporal proximity alone.
 * Both input lists must be sorted by `timeSec` in strictly increasing order. The result is
 * deterministic: same inputs, same outputs.
 */
export function matchAttacks(
	truth: readonly TimedAttack[],
	detected: readonly TimedAttack[],
	thresholdMs: number
): MatchResult {
	if (!Number.isFinite(thresholdMs) || thresholdMs < 0) {
		throw new RangeError(`match threshold must be a non-negative finite ms, got ${thresholdMs}`);
	}
	const thresholdS = thresholdMs / 1000;
	const usedDetected = new Set<number>();
	const pairs: MatchedPair[] = [];
	const unmatchedTruth: number[] = [];

	for (let t = 0; t < truth.length; t++) {
		const truthTime = truth[t].timeSec;
		let bestIndex = -1;
		let bestDistance = Infinity;
		for (let d = 0; d < detected.length; d++) {
			if (usedDetected.has(d)) continue;
			const distance = Math.abs(detected[d].timeSec - truthTime);
			if (distance > thresholdS) continue;
			// Strictly closer wins; on an exact tie the earlier detected index wins (deterministic).
			if (distance < bestDistance) {
				bestDistance = distance;
				bestIndex = d;
			}
		}
		if (bestIndex === -1) {
			unmatchedTruth.push(t);
		} else {
			usedDetected.add(bestIndex);
			pairs.push({
				truthIndex: t,
				detectedIndex: bestIndex,
				offsetMs: (detected[bestIndex].timeSec - truthTime) * 1000
			});
		}
	}

	const unmatchedDetected: number[] = [];
	for (let d = 0; d < detected.length; d++) {
		if (!usedDetected.has(d)) unmatchedDetected.push(d);
	}

	return { pairs, unmatchedTruth, unmatchedDetected };
}
