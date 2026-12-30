import { Fraction } from '../fraction';
import { BEAT_RESOLUTION } from '../meter';
import type { TempoMap } from '../tempoMap';

/**
 * The most candidate positions an interval may ask for before any is expanded: an interval whose
 * count passes this is refused without allocating.
 */
export const MAX_SUBDIVISION_CANDIDATES = 1 << 20;

/** `ceil(n/d)` for a non-negative exact fraction. */
function ceilFraction(q: Fraction): number {
	const n = BigInt(q.n);
	const d = BigInt(q.d);
	return Number((n + d - 1n) / d);
}

function checkInputs(start: Fraction, end: Fraction, divisions: readonly number[]): void {
	if (end.compare(start) <= 0) {
		throw new RangeError(`subdivision interval is reversed or empty: [${start}, ${end})`);
	}
	if (divisions.length === 0) {
		throw new RangeError('subdivisionTimes needs at least one division');
	}
	for (const d of divisions) {
		if (!Number.isInteger(d) || d <= 0 || d > BEAT_RESOLUTION) {
			throw new RangeError(
				`a division must be a whole number in [1, ${BEAT_RESOLUTION}], got ${d}`
			);
		}
	}
}

/**
 * An upper bound of the positions `subdivisionTimes` would generate for this interval: every
 * segment overlapping `[start, end)` contributes, for each division, its series counted before
 * any position is expanded. Inputs are checked as by `subdivisionTimes`.
 */
export function subdivisionCandidateCount(
	map: TempoMap,
	start: Fraction,
	end: Fraction,
	divisions: readonly number[]
): number {
	checkInputs(start, end, divisions);
	let count = 0;
	const segments = map.segments;
	for (let i = 0; i < segments.length; i++) {
		const segment = segments[i];
		const segmentEnd = i + 1 < segments.length ? segments[i + 1].at : null;
		const from = start.compare(segment.at) > 0 ? start : segment.at;
		const to = segmentEnd !== null && segmentEnd.compare(end) < 0 ? segmentEnd : end;
		if (to.compare(from) <= 0) continue;
		const length = to.sub(from);
		for (const d of divisions) {
			count += ceilFraction(length.div(segment.unit.div(Fraction.of(d)))) + 1;
		}
	}
	return count;
}

/**
 * The positions at which a beat may be divided, in seconds: for each written division `d`, every
 * `unit / d` from its segment's own `at` on, each segment keeping its own tempo, kept inside
 * `[start, end)`. The result is sorted and unique (the seam of two segments appears once), each
 * position converted by `map.toSeconds` after deduplication. A division must be a positive whole
 * number up to `BEAT_RESOLUTION`; the interval must not be reversed, the list not empty. The
 * candidate count is checked against `MAX_SUBDIVISION_CANDIDATES` before any position is
 * generated.
 */
export function subdivisionTimes(
	map: TempoMap,
	start: Fraction,
	end: Fraction,
	divisions: readonly number[]
): number[] {
	const count = subdivisionCandidateCount(map, start, end, divisions);
	if (count > MAX_SUBDIVISION_CANDIDATES) {
		throw new RangeError(
			`subdivision interval [${start}, ${end}) with divisions [${divisions}] asks ${count} candidates, at most ${MAX_SUBDIVISION_CANDIDATES}`
		);
	}
	const unique = new Map<string, Fraction>();
	const segments = map.segments;
	for (let i = 0; i < segments.length; i++) {
		const segment = segments[i];
		const segmentEnd = i + 1 < segments.length ? segments[i + 1].at : null;
		const from = start.compare(segment.at) > 0 ? start : segment.at;
		const to = segmentEnd !== null && segmentEnd.compare(end) < 0 ? segmentEnd : end;
		if (to.compare(from) <= 0) continue;
		for (const d of divisions) {
			const step = segment.unit.div(Fraction.of(d));
			let k = ceilFraction(from.sub(segment.at).div(step));
			for (;;) {
				const position = segment.at.add(step.mul(Fraction.of(k)));
				if (position.compare(to) >= 0) break;
				unique.set(`${position.n}/${position.d}`, position);
				k++;
			}
		}
	}
	const positions = [...unique.values()].sort((a, b) => a.compare(b));
	return positions.map((position) => map.toSeconds(position));
}
