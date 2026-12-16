import { describe, expect, it } from 'vitest';
import { bootstrapTarDelta } from './stats';
import type { Outcome, Verdict } from './score';

/** mulberry32, the local deterministic rng: same seed, same draws, every run. */
function mulberry32(seed: number): () => number {
	let state = seed;
	return () => {
		state |= 0;
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** One outcome at the harness's fixed sweep point, in the given take. */
function outcomeOf(relation: Verdict, takeId: string, eventIndex = 0): Outcome {
	return {
		condition: 'di_plaque',
		relation,
		windowMs: 1000,
		takeId,
		eventIndex,
		threshold: 0.4,
		margin: 0,
		expectedBest: false
	};
}

/** All the events of one take, sharing its id — the bootstrap's resampling unit. */
function takeOf(id: string, relations: readonly Verdict[]): Outcome[] {
	return relations.map((relation, eventIndex) => outcomeOf(relation, id, eventIndex));
}

describe('bootstrapTarDelta', () => {
	it('returns the exact known TAR delta between two sets', () => {
		// a: TAR 3/4 (3 expected, 1 none) — b: TAR 1/2 (1 expected, 1 none) → delta 1/4.
		const a = takeOf('a1', ['expected', 'expected', 'expected', 'none']);
		const b = takeOf('b1', ['expected', 'none']);
		const { delta } = bootstrapTarDelta(a, b, { draws: 50, rng: mulberry32(7) });
		expect(delta).toBe(0.25);
	});

	it('collapses the CI onto the single take when each side holds one take', () => {
		// One take per side: every draw resamples that take alone, so every bootstrap
		// delta equals the observed one and the CI is a point.
		const a = takeOf('a1', ['expected', 'none']); // TAR 1/2
		const b = takeOf('b1', ['expected', 'expected', 'none']); // TAR 2/3
		const { delta, lo, hi } = bootstrapTarDelta(a, b, { draws: 100, rng: mulberry32(1) });
		expect(delta).toBeCloseTo(1 / 2 - 2 / 3);
		expect(lo).toBe(delta);
		expect(hi).toBe(delta);
	});

	it('leaves excluded outcomes out of every denominator', () => {
		// a: one expected, one excluded — TAR 100 %, not 50 % — against b's 1/2 → delta 1/2.
		const a = takeOf('a1', ['expected', 'excluded']);
		const b = takeOf('b1', ['expected', 'none']);
		const { delta, lo, hi } = bootstrapTarDelta(a, b, { draws: 100, rng: mulberry32(3) });
		expect(delta).toBe(0.5);
		expect(lo).toBe(0.5);
		expect(hi).toBe(0.5);
	});

	it("resamples takeIds, not events: a draw's delta is the picked takes'", () => {
		// Two takes per side with different TARs; an rng stuck at 0.5 always lands on the
		// second take of each side (floor(0.5 × 2) = 1), so every draw's delta is that
		// pair's: TAR(a2) 1/3 − TAR(b2) 2/3 = −1/3 — never a mix of the takes' events.
		const a = [
			...takeOf('a1', ['expected', 'expected', 'none']),
			...takeOf('a2', ['expected', 'none', 'none'])
		];
		const b = [
			...takeOf('b1', ['expected', 'none', 'none']),
			...takeOf('b2', ['expected', 'expected', 'none'])
		];
		const { lo, hi } = bootstrapTarDelta(a, b, { draws: 20, rng: () => 0.5 });
		expect(lo).toBeCloseTo(-1 / 3);
		expect(hi).toBeCloseTo(-1 / 3);
	});

	it('works with the default draws and rng, CI bracketing the observed delta', () => {
		const a = takeOf('a1', ['expected', 'expected', 'expected', 'none']);
		const b = takeOf('b1', ['expected', 'none']);
		const { delta, lo, hi } = bootstrapTarDelta(a, b);
		expect(delta).toBe(0.25);
		expect(lo).toBeLessThanOrEqual(delta);
		expect(hi).toBeGreaterThanOrEqual(delta);
	});
});
