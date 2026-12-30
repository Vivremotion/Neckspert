/** How two time-only placements are compared: per attack, or one slot per attack at most. */
export type PlacementStrategy = 'nearest' | 'exclusive';

/**
 * The most attack-by-slot cells the exclusive strategy may allocate: a computation asked for
 * more is refused before any quadratic allocation.
 */
export const MAX_PLACEMENT_CELLS = 1 << 20;

/** Float tolerance on seconds and costs: ties are decided by rule, not by rounding noise. */
const EPSILON = 1e-9;

/**
 * One slot index (into `slotsS`) or null per attack, for attacks and slots already sorted. The
 * window is the tolerance in ms around each slot, both edges included; it is never halved to the
 * mid-distance of a neighbour, and the slots are never moved (a silence stays free, the beat never
 * shifts).
 *
 * `nearest`: each attack takes the closest slot within the tolerance, the earlier slot on a tie;
 * several attacks may share a slot. `exclusive`: no slot takes two attacks; the associations are
 * chronological, and among them the placement maximizes their number, then minimizes the sum of
 * the absolute offsets, then prefers the anterior position and the anterior attack. Unplaced
 * attacks keep their null in the result.
 */
export function placeAttacks(
	attacksS: readonly number[],
	slotsS: readonly number[],
	toleranceMs: number,
	strategy: PlacementStrategy
): (number | null)[] {
	if (!Number.isFinite(toleranceMs) || toleranceMs < 0) {
		throw new RangeError(`tolerance must be a non-negative finite ms, got ${toleranceMs}`);
	}
	for (const t of attacksS) {
		if (!Number.isFinite(t)) throw new RangeError(`attack time must be finite, got ${t}`);
	}
	for (const s of slotsS) {
		if (!Number.isFinite(s)) throw new RangeError(`slot time must be finite, got ${s}`);
	}
	const toleranceS = toleranceMs / 1000 + EPSILON;
	if (strategy === 'nearest') {
		return attacksS.map((attack) => nearestSlot(attack, slotsS, toleranceS));
	}
	if (strategy !== 'exclusive') {
		throw new RangeError(`unknown placement strategy: ${strategy}`);
	}
	if (attacksS.length * slotsS.length > MAX_PLACEMENT_CELLS) {
		throw new RangeError(
			`${attacksS.length} attacks by ${slotsS.length} slots ask more than ${MAX_PLACEMENT_CELLS} cells`
		);
	}
	return exclusivePlacement(attacksS, slotsS, toleranceS);
}

/**
 * The closest slot within the tolerance, the earlier slot on a tie; null when none holds it.
 * The slots are sorted, so the closest one stands at the insertion point of the attack: a
 * dichotomy, not a scan of every slot.
 */
function nearestSlot(
	attack: number,
	slotsS: readonly number[],
	toleranceS: number
): number | null {
	let lo = 0;
	let hi = slotsS.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (slotsS[mid] < attack) lo = mid + 1;
		else hi = mid;
	}
	let best: number | null = null;
	let bestDistance = Infinity;
	for (const index of [lo - 1, lo]) {
		if (index < 0 || index >= slotsS.length) continue;
		const distance = Math.abs(attack - slotsS[index]);
		if (distance <= toleranceS && distance < bestDistance - EPSILON) {
			best = index;
			bestDistance = distance;
		}
	}
	return best;
}

interface Placement {
	count: number;
	cost: number;
}

const better = (a: Placement, b: Placement): boolean =>
	a.count > b.count || (a.count === b.count && a.cost < b.cost - EPSILON);

const same = (a: Placement, b: Placement): boolean =>
	a.count === b.count && Math.abs(a.cost - b.cost) <= EPSILON;

/**
 * The exclusive placement by dynamic programming over the sorted attacks and slots: from state
 * (i, j), match attack i with slot j when the tolerance holds, skip the attack, or skip the
 * slot. Rebuilt slot by slot: each slot goes to the earliest attack that still reaches the
 * optimum, which gives the anterior position to the anterior attack on a tie, whatever other
 * slots exist out of reach.
 */
function exclusivePlacement(
	attacksS: readonly number[],
	slotsS: readonly number[],
	toleranceS: number
): (number | null)[] {
	const n = attacksS.length;
	const m = slotsS.length;
	// best[i][j]: the optimum of attacks[i..] against slots[j..], filled from the bottom right.
	const best: Placement[][] = Array.from({ length: n + 1 }, () =>
		Array.from({ length: m + 1 }, () => ({ count: 0, cost: 0 }))
	);
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			const skipAttack = best[i + 1][j];
			const skipSlot = best[i][j + 1];
			let chosen = better(skipAttack, skipSlot) ? skipAttack : skipSlot;
			const distance = Math.abs(attacksS[i] - slotsS[j]);
			if (distance <= toleranceS) {
				const matched = {
					count: best[i + 1][j + 1].count + 1,
					cost: best[i + 1][j + 1].cost + distance
				};
				if (better(matched, chosen)) chosen = matched;
			}
			best[i][j] = chosen;
		}
	}
	const result: (number | null)[] = attacksS.map(() => null);
	let i = 0;
	for (let j = 0; j < m && i < n; j++) {
		// Give slot j to the earliest attack whose match still reaches the optimum of (i, j);
		// the attacks before it stay unplaced. No attack fits: the slot stays free.
		for (let candidate = i; candidate < n; candidate++) {
			const distance = Math.abs(attacksS[candidate] - slotsS[j]);
			if (distance > toleranceS) continue;
			const matched = {
				count: best[candidate + 1][j + 1].count + 1,
				cost: best[candidate + 1][j + 1].cost + distance
			};
			if (same(matched, best[i][j])) {
				result[candidate] = j;
				i = candidate + 1;
				break;
			}
		}
	}
	return result;
}
