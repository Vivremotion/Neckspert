import { describe, expect, it } from 'vitest';
import { placeAttacks, type PlacementStrategy } from './optionalPlacement';

/**
 * An independent exhaustive reference for the exclusive strategy: every monotone partial
 * matching whose pairs are within the tolerance, ranked by cardinality, then total distance, then
 * the anterior position and the anterior attack (pairs compared as (slot, attack), in order).
 */
function bruteForceExclusive(
	attacksS: readonly number[],
	slotsS: readonly number[],
	toleranceMs: number
): (number | null)[] {
	const tol = toleranceMs / 1000 + 1e-9;
	const eps = 1e-9;
	let best: { count: number; cost: number; key: number[]; assignment: (number | null)[] } | null =
		null;
	const consider = (pairs: [number, number][]) => {
		const count = pairs.length;
		const cost = pairs.reduce((sum, [a, s]) => sum + Math.abs(attacksS[a] - slotsS[s]), 0);
		const assignment: (number | null)[] = attacksS.map(() => null);
		for (const [a, s] of pairs) assignment[a] = s;
		const key = [...pairs].sort((x, y) => x[1] - y[1] || x[0] - y[0]).flatMap(([a, s]) => [s, a]);
		if (
			!best ||
			count > best.count ||
			(count === best.count && cost < best.cost - eps) ||
			(count === best.count &&
				Math.abs(cost - best.cost) <= eps &&
				key.join(',') < best.key.join(','))
		) {
			best = { count, cost, key, assignment };
		}
	};
	const walk = (i: number, j: number, pairs: [number, number][]) => {
		consider(pairs);
		if (i >= attacksS.length || j >= slotsS.length) return;
		if (Math.abs(attacksS[i] - slotsS[j]) <= tol) walk(i + 1, j + 1, [...pairs, [i, j]]);
		walk(i + 1, j, pairs);
		walk(i, j + 1, pairs);
	};
	walk(0, 0, []);
	return best!.assignment;
}

describe('placeAttacks', () => {
	it('keeps silences free and never shifts the beat', () => {
		expect(placeAttacks([], [1], 30, 'exclusive')).toEqual([]);
		// An attack far from every slot stays unplaced; the slots are never moved to fit it.
		expect(placeAttacks([5], [1], 30, 'nearest')).toEqual([null]);
		expect(placeAttacks([0.5], [1], 30, 'exclusive')).toEqual([null]);
	});

	it('resolves collisions by cardinality then distance', () => {
		expect(placeAttacks([1.028, 1.048], [1, 1.05], 30, 'exclusive')).toEqual([0, 1]);
		// One slot, two attacks in tolerance: the closer one takes it.
		expect(placeAttacks([0.98, 1.002], [1], 30, 'exclusive')).toEqual([null, 0]);
	});

	it('includes both edges', () => {
		expect(placeAttacks([0.97, 1.03], [1], 30, 'nearest')).toEqual([0, 0]);
		expect(placeAttacks([0.969, 1.031], [1], 30, 'nearest')).toEqual([null, null]);
	});

	it('takes the nearest slot within the tolerance, the window not halved to the neighbour', () => {
		expect(placeAttacks([1.028, 1.048], [1, 1.05], 30, 'nearest')).toEqual([1, 1]);
		// Exactly between two slots: both edges are in, the earlier slot wins the tie.
		expect(placeAttacks([1.025], [1, 1.05], 30, 'nearest')).toEqual([0]);
	});

	it('prefers the anterior position then the anterior attack on a tie', () => {
		expect(placeAttacks([0.98, 1.02], [1], 30, 'exclusive')).toEqual([0, null]);
	});

	it('keeps the tie result when an unreachable slot is added', () => {
		// Two attacks exactly 20 ms either side of a pulse: the anterior attack takes it,
		// whatever other slots exist out of reach.
		expect(placeAttacks([0.98, 1.02], [1.0], 20, 'exclusive')).toEqual([0, null]);
		for (const slots of [
			[0.4, 1.0],
			[1.0, 1.6],
			[0.4, 1.0, 1.6]
		]) {
			const placement = placeAttacks([0.98, 1.02], slots, 20, 'exclusive');
			expect(placement[0]).toBe(slots.indexOf(1.0));
			expect(placement[1]).toBeNull();
		}
	});

	it('matches the exhaustive enumeration on small tables', () => {
		const cases: [number[], number[], number][] = [
			[[0.97, 1.03], [1], 30],
			[[0.969, 1.031], [1], 30],
			[[1.028, 1.048], [1, 1.05], 30],
			[[0.98, 1.002], [1], 30],
			[[0.98, 1.02], [1], 30],
			[[1.0, 1.02, 1.04], [1.01, 1.03], 30],
			[[0.99, 1.01, 1.03], [1.0, 1.02], 30],
			[[0.5, 1.0, 1.5], [1.0], 30],
			[[1.0, 1.01], [0.99, 1.02], 20],
			[[1.02, 1.04, 1.06], [1.0, 1.05, 1.1], 40],
			[[1.0], [0.97, 1.0, 1.03], 30],
			[[0.98, 1.02], [1.0], 30],
			[[0.98, 1.02], [0.4, 1.0], 20],
			[[0.98, 1.02], [1.0, 1.6], 20],
			[[0.98, 1.0, 1.02], [1.0], 30]
		];
		for (const [attacks, slots, tolerance] of cases) {
			expect(placeAttacks(attacks, slots, tolerance, 'exclusive')).toEqual(
				bruteForceExclusive(attacks, slots, tolerance)
			);
		}
	});

	it('finds the nearest slot like a linear scan does', () => {
		const linear = (attack: number, slots: number[], toleranceMs: number) => {
			let best: number | null = null;
			let bestDistance = Infinity;
			for (const [index, slot] of slots.entries()) {
				const distance = Math.abs(attack - slot);
				if (distance <= toleranceMs / 1000 + 1e-9 && distance < bestDistance - 1e-9) {
					best = index;
					bestDistance = distance;
				}
			}
			return best;
		};
		const cases: [number[], number[]][] = [
			[
				[0.97, 1.03, 1.025],
				[1, 1.05]
			],
			[[0.5, 1.0, 1.4], [1.0]],
			[
				[1.028, 1.048],
				[1, 1.05]
			],
			[[0.969, 1.031], [1]],
			[[1.0], [0.97, 1.0, 1.03]]
		];
		for (const [attacks, slots] of cases) {
			for (const attack of attacks) {
				expect(placeAttacks([attack], slots, 30, 'nearest')[0]).toBe(linear(attack, slots, 30));
			}
		}
	});

	it('refuses non-finite entries and negative tolerances', () => {
		expect(() => placeAttacks([NaN], [1], 30, 'nearest')).toThrow(RangeError);
		expect(() => placeAttacks([1], [Infinity], 30, 'exclusive')).toThrow(RangeError);
		expect(() => placeAttacks([1], [1], -1, 'nearest')).toThrow(RangeError);
		expect(() => placeAttacks([1], [1], NaN, 'exclusive')).toThrow(RangeError);
	});

	it('bounds the exclusive computation before any quadratic allocation', () => {
		const big = Array.from({ length: 1500 }, (_, i) => i);
		expect(() => placeAttacks(big, big, 30, 'exclusive')).toThrow(RangeError);
		// The nearest strategy allocates no quadratic table (a dichotomy per attack).
		expect(placeAttacks(big, big, 30, 'nearest')).toHaveLength(1500);
	});

	it('accepts both strategies by name', () => {
		const strategies: PlacementStrategy[] = ['nearest', 'exclusive'];
		for (const strategy of strategies) {
			expect(placeAttacks([1], [1], 30, strategy)).toEqual([0]);
		}
	});
});
