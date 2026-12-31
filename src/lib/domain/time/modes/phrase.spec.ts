import { describe, expect, it } from 'vitest';
import { Fraction } from '../fraction';
import type { RoundPlan } from '../plan';
import { subdivisionTimes } from '../judge/subdivisions';
import { F, mapAt } from './testing/plans';
import { phrasePairing } from './phrase';
import { roundTimes } from './times';
import type { PairingContext, RoundClock } from './types';

/** At 100 bpm, origin 0.1 s: a quarter lasts 600 ms, a whole note 2.4 s. */
const map = mapAt(100);
const clock: RoundClock = { map, start: Fraction.ZERO };

/** Contiguous target ranges of one sensor covering the round, one window in ms. */
function planOf(ranges: [Fraction, Fraction][], windowMs: number, divisions?: number[]): RoundPlan {
	const length = ranges[ranges.length - 1][1];
	return {
		prompt: null,
		expectations: ranges.map(([at, until]) => ({
			at,
			span: { until },
			role: 'target' as const,
			sensor: 'attack',
			content: { kind: 'test', value: null },
			window: { ms: windowMs },
			bar: 0
		})),
		length,
		listenUntil: length,
		mutedBars: [],
		policy: {
			unit: 'response',
			verdict: 'response',
			correction: false,
			pairing: { mode: 'phrase', ...(divisions ? { divisions } : {}) }
		}
	};
}

function contextOf(plan: RoundPlan, admits: unknown[][]): PairingContext {
	return {
		plan,
		times: roundTimes(plan, clock),
		clock,
		judge: (index, payload) => ({
			correct: admits[index].includes(payload),
			answer: payload,
			confusion: null
		})
	};
}

const attack = (time: number, payload: unknown, final = true) => ({
	time,
	sensor: 'attack',
	final,
	readable: true,
	payload
});

/** An attack whose reading is unreadable; its instant may still be reliable. */
const unreadable = (time: number, payload: unknown, final = true) => ({
	time,
	sensor: 'attack',
	final,
	readable: false,
	payload
});

describe('phrasePairing', () => {
	it('keeps one reading per attack until the phrase closes', () => {
		const plan = planOf([[F(0), F(1, 4)]], 30); // 0.1 s to 0.7 s
		const pairing = phrasePairing('exclusive').create(contextOf(plan, [['a']]));
		pairing.offer(attack(0.4, 'first'));
		pairing.offer(attack(0.25, 'provisional', false));
		pairing.offer(attack(0.25, 'final'));
		// A later provisional reading of the same attack does not replace a final one.
		pairing.offer(attack(0.25, 'later-provisional', false));
		expect(pairing.result().attacks).toEqual([0.25, 0.4]);
		const revised = pairing.result().pairs.find((p) => p.time === 0.25);
		expect(revised?.judged?.answer).toBe('final');
		expect(pairing.done(0.4)).toBe(false);
		expect(pairing.done(0.7)).toBe(true);
	});

	it('leaves space for silence', () => {
		const plan = planOf([[F(0), F(1, 4)]], 30);
		const pairing = phrasePairing('nearest').create(contextOf(plan, [[]]));
		expect(pairing.result()).toMatchObject({
			pairs: [],
			missed: [],
			dropped: [],
			extra: [],
			attacks: []
		});
		expect(pairing.shownMisses(0.3)).toEqual([]);
		expect(pairing.droppable(0.3)).toBe(true);
	});

	it('refuses points, gaps, overlaps, several sensors, correction and free time', () => {
		const mode = phrasePairing('nearest');
		const good = planOf(
			[
				[F(0), F(1, 4)],
				[F(1, 4), F(1, 2)]
			],
			30
		);
		expect(mode.validate?.(good)).toBeNull();

		const point = planOf([[F(0), F(1, 4)]], 30);
		point.expectations[0].span = 'point';
		expect(mode.validate?.(point)).toMatch(/point/);

		const gap = planOf(
			[
				[F(0), F(1, 8)],
				[F(1, 4), F(1, 2)]
			],
			30
		);
		expect(mode.validate?.(gap)).toMatch(/gap|rupture|contiguous/);

		const overlap = planOf(
			[
				[F(0), F(1, 3)],
				[F(1, 4), F(1, 2)]
			],
			30
		);
		expect(mode.validate?.(overlap)).toMatch(/overlap/);

		const twoSensors = planOf(
			[
				[F(0), F(1, 4)],
				[F(1, 4), F(1, 2)]
			],
			30
		);
		twoSensors.expectations[1].sensor = 'note';
		expect(mode.validate?.(twoSensors)).toMatch(/sensor/);

		const correcting = planOf([[F(0), F(1, 4)]], 30);
		correcting.policy.correction = true;
		expect(mode.validate?.(correcting)).toMatch(/correction/);

		const free = planOf([[F(0), F(1, 4)]], 30);
		free.expectations[0].at = null;
		expect(mode.validate?.(free)).toMatch(/free time/);

		const noMap: RoundClock = { promptS: 0.1 };
		expect(() =>
			mode.create({ ...contextOf(planOf([[F(0), F(1, 4)]], 30), [[]]), clock: noMap })
		).toThrow(RangeError);
	});

	it('judges at the heard instant, with null timing, without divisions', () => {
		const plan = planOf(
			[
				[F(0), F(1, 4)],
				[F(1, 4), F(1, 2)]
			],
			30
		);
		const pairing = phrasePairing('exclusive').create(contextOf(plan, [['a'], ['b']]));
		pairing.offer(attack(0.4, 'a'));
		pairing.offer(attack(0.71, 'b'));
		const result = pairing.result();
		expect(result.pairs.map((p) => [p.expectation, p.timing, p.offsetMs])).toEqual([
			[0, null, null],
			[1, null, null]
		]);
		expect(result.pairs.map((p) => p.judged?.correct)).toEqual([true, true]);
		expect(result.extra).toEqual([]);
		expect(result.attacks).toEqual([0.4, 0.71]);
	});

	it('places on the divisions and judges by the attributed range', () => {
		const plan = planOf(
			[
				[F(0), F(1, 4)],
				[F(1, 4), F(1, 2)]
			],
			30,
			[1, 2, 3, 4]
		);
		// The slots of the first range, in seconds, for the record.
		expect(
			subdivisionTimes(map, F(0), F(1, 4), [1, 2, 3, 4]).map((t) => Math.round((t - 0.1) * 1000))
		).toEqual([0, 150, 200, 300, 400, 450]);
		const pairing = phrasePairing('exclusive').create(contextOf(plan, [['x'], ['y']]));
		pairing.offer(attack(0.4, 'x')); // on a slot of range 0
		pairing.offer(attack(0.71, 'y')); // 10 ms after the first slot of range 1
		pairing.offer(attack(0.45, 'x')); // between slots, 50 ms from each: no admitted position
		const result = pairing.result();
		expect(result.attacks).toEqual([0.4, 0.45, 0.71]);
		const byTime = new Map(result.pairs.map((p) => [p.time, p]));
		// Well placed: on time, signed offset in ms, judged in the attributed range.
		expect(byTime.get(0.4)?.expectation).toBe(0);
		expect(byTime.get(0.4)?.timing).toBe('on-time');
		expect(byTime.get(0.4)?.offsetMs).toBeCloseTo(0);
		expect(byTime.get(0.4)?.judged?.correct).toBe(true);
		expect(byTime.get(0.71)?.expectation).toBe(1);
		expect(byTime.get(0.71)?.timing).toBe('on-time');
		expect(byTime.get(0.71)?.offsetMs).toBeCloseTo(10);
		// No admitted position: judged in the heard range, its time in extra, no offset.
		expect(byTime.get(0.45)?.expectation).toBe(0);
		expect(byTime.get(0.45)?.timing).toBeNull();
		expect(byTime.get(0.45)?.offsetMs).toBeNull();
		expect(byTime.get(0.45)?.judged?.correct).toBe(true);
		expect(result.extra).toEqual([0.45]);
		// One pair per attack, and the counts read attacks, not pairs plus extra.
		expect(result.pairs).toHaveLength(3);
		expect(result.attacks).toHaveLength(3);
	});

	it('judges a foreign note well placed as wrong, without moving it', () => {
		const plan = planOf(
			[
				[F(0), F(1, 4)],
				[F(1, 4), F(1, 2)]
			],
			30,
			[1, 2, 3, 4]
		);
		const pairing = phrasePairing('exclusive').create(contextOf(plan, [['x'], ['y']]));
		pairing.offer(attack(0.4, 'y')); // admitted only in the second range
		const pair = pairing.result().pairs[0];
		expect(pair.expectation).toBe(0);
		expect(pair.timing).toBe('on-time');
		expect(pair.judged?.correct).toBe(false);
	});

	it('refuses a round whose ranges together ask too many candidates', () => {
		// Each range alone stays under the subdivision cap (140 whole notes at 960 divisions
		// of the quarter: 537 601 candidates), but together they pass it: the mode refuses
		// before generating anything.
		const plan = planOf(
			[
				[F(0), F(140)],
				[F(140), F(280)]
			],
			30,
			[960]
		);
		const mode = phrasePairing('nearest');
		expect(mode.validate?.(plan)).toBeNull();
		expect(() => mode.create(contextOf(plan, [[], []]))).toThrow(RangeError);
	});

	it('follows a tempo change inside the round without shifting the grid', () => {
		const changed = map.withSegment({ at: F(1, 4), unit: F(1, 4), bpm: 60 });
		const localClock: RoundClock = { map: changed, start: Fraction.ZERO };
		const plan = planOf([[F(0), F(3, 4)]], 30, [2]);
		const context: PairingContext = {
			plan,
			times: roundTimes(plan, localClock),
			clock: localClock,
			judge: () => null
		};
		const pairing = phrasePairing('nearest').create(context);
		// The seam at 1/4 is 0.7 s; croches after it last 500 ms at 60 bpm.
		const slots = subdivisionTimes(changed, F(0), F(3, 4), [2]);
		const seamIndex = slots.findIndex((s) => Math.abs(s - 0.7) < 1e-9);
		expect(slots.slice(seamIndex, seamIndex + 3).map((t) => Math.round((t - 0.1) * 1000))).toEqual([
			600, 1100, 1600
		]);
		pairing.offer(attack(0.7, 'a'));
		pairing.offer(attack(1.2, 'b'));
		const result = pairing.result();
		expect(result.pairs.map((p) => p.timing)).toEqual(['on-time', 'on-time']);
		for (const pair of result.pairs) expect(pair.offsetMs).toBeCloseTo(0);
	});
});

describe('phrasePairing, unreadable readings', () => {
	it('keeps the instant of an unreadable reading and judges no content on it', () => {
		const plan = planOf([[F(0), F(1, 4)]], 30);
		let judged = 0;
		const context: PairingContext = {
			...contextOf(plan, [['a']]),
			judge: (index, payload) => {
				judged++;
				return { correct: true, answer: payload, confusion: null };
			}
		};
		const pairing = phrasePairing('nearest').create(context);
		pairing.offer(unreadable(0.4, { reason: 'no-pitch' }));
		const result = pairing.result();
		expect(result.attacks).toEqual([0.4]);
		expect(result.pairs[0].judged).toBeNull();
		expect(judged).toBe(0);
	});

	it('lets a final reading replace a provisional one, whatever their readability', () => {
		const plan = planOf([[F(0), F(1, 4)]], 30);
		const pairing = phrasePairing('nearest').create(contextOf(plan, [['a']]));
		// A provisional readable reading, then a final unreadable one: the final wins.
		pairing.offer(attack(0.25, 'a', false));
		pairing.offer(unreadable(0.25, { reason: 'unclear' }));
		expect(pairing.result().pairs[0].judged).toBeNull();
		// A provisional readable reading never degrades a final unreadable one.
		pairing.offer(attack(0.25, 'a', false));
		expect(pairing.result().pairs[0].judged).toBeNull();
		// A final readable reading replaces it and is judged.
		pairing.offer(attack(0.25, 'a'));
		expect(pairing.result().pairs[0].judged?.correct).toBe(true);
		// One attack only, however many readings.
		expect(pairing.result().attacks).toEqual([0.25]);
	});
});
