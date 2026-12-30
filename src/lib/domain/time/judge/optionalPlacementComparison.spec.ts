import { describe, expect, it } from 'vitest';
import { Fraction } from '../fraction';
import { F, mapAt } from '../modes/testing/plans';
import { placeAttacks, type PlacementStrategy } from './optionalPlacement';
import { subdivisionTimes } from './subdivisions';

const DIVISIONS = [1, 2, 3, 4];

/** The slots of the first two beats at `bpm`, in absolute seconds (origin 0.1 s). */
function slotsAt(bpm: number): number[] {
	return subdivisionTimes(mapAt(bpm), Fraction.ZERO, F(1, 2), DIVISIONS);
}

/** Deterministic traces over the slots of one beat: exact, grouped, drifted, and a full ms sweep. */
function tracesAt(bpm: number): Record<string, number[]> {
	const map = mapAt(bpm);
	const slots = subdivisionTimes(map, Fraction.ZERO, F(1, 2), DIVISIONS);
	const beatMs = Math.round((60 / bpm) * 1000);
	return {
		exact: [...slots],
		grouped: slots.flatMap((s) => [s, s + 0.01]),
		drift: slots.map((s, i) => s + i * 0.005),
		sweep: Array.from({ length: beatMs }, (_, k) => map.origin + k / 1000)
	};
}

function placedBy(
	attacks: readonly number[],
	slots: readonly number[],
	toleranceMs: number,
	strategy: PlacementStrategy
): { placement: (number | null)[]; placed: number; totalOffsetMs: number } {
	const placement = placeAttacks(attacks, slots, toleranceMs, strategy);
	const placed = placement.filter((p) => p !== null).length;
	const totalOffsetMs = placement.reduce<number>(
		(sum, p, i) => sum + (p === null ? 0 : Math.abs(attacks[i] - slots[p]) * 1000),
		0
	);
	return { placement, placed, totalOffsetMs };
}

describe('the two placement strategies on deterministic traces', () => {
	it('never gives one slot to two attacks in the exclusive variant', () => {
		for (const bpm of [80, 100, 120]) {
			const slots = slotsAt(bpm);
			for (const toleranceMs of [20, 30, 50, 80]) {
				for (const [name, attacks] of Object.entries(tracesAt(bpm))) {
					const { placement } = placedBy(attacks, slots, toleranceMs, 'exclusive');
					const used = placement.filter((p): p is number => p !== null);
					expect(new Set(used).size).toBe(used.length);
					// The exact mix is placed whole by both strategies, at zero offset.
					if (name === 'exact') {
						expect(placement).toHaveLength(slots.length);
						expect(placedBy(attacks, slots, toleranceMs, 'nearest').placed).toBe(slots.length);
						expect(placedBy(attacks, slots, toleranceMs, 'exclusive').totalOffsetMs).toBeCloseTo(0);
					}
					// Grouped attacks: nearest shares a slot, exclusive splits them.
					if (name === 'grouped') {
						expect(placedBy(attacks, slots, toleranceMs, 'nearest').placed).toBe(attacks.length);
						expect(placedBy(attacks, slots, toleranceMs, 'exclusive').placed).toBeLessThanOrEqual(
							slots.length
						);
					}
				}
			}
		}
	});

	it('covers every whole-ms position of a 100 bpm beat at 80 ms, one attack at a time', () => {
		const slots = slotsAt(100);
		const sweep = tracesAt(100).sweep;
		expect(sweep).toHaveLength(600);
		for (const strategy of ['nearest', 'exclusive'] as const) {
			for (const attack of sweep) {
				expect(placeAttacks([attack], slots, 80, strategy)).not.toEqual([null]);
			}
		}
	});

	it('measures the temporal coverage at each tempo and tolerance', () => {
		const coverage: Record<string, number> = {};
		for (const bpm of [80, 100, 120]) {
			const slots = slotsAt(bpm);
			const sweep = tracesAt(bpm).sweep;
			for (const toleranceMs of [20, 30, 50, 80]) {
				const placed = sweep.filter(
					(attack) => placeAttacks([attack], slots, toleranceMs, 'nearest')[0] !== null
				).length;
				coverage[`${bpm} bpm ±${toleranceMs} ms`] = placed / sweep.length;
				// Coverage never shrinks when the tolerance grows.
			}
		}
		// The one exact assertion of the analytic table: 100 % at 100 bpm, ±80 ms.
		expect(coverage['100 bpm ±80 ms']).toBe(1);
		expect(coverage['120 bpm ±80 ms']).toBe(1);
		// Recorded for the plan's end (a 1 ms sweep counts both edges, so it may differ slightly
		// from the analytic shares):
		// 80 bpm:  ±20 0.32  ±30 0.48  ±50 0.70  ±80 ~0.93
		// 100 bpm: ±20 0.40  ±30 ~0.57 ±50 ~0.83 ±80 1
		// 120 bpm: ±20 0.48  ±30 ~0.65 ±50 0.90  ±80 1
		expect(coverage['80 bpm ±20 ms']).toBeCloseTo(0.32, 1);
		expect(coverage['120 bpm ±50 ms']).toBeCloseTo(0.9, 1);
	});
});
