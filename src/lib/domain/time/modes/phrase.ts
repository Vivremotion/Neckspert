import { Fraction } from '../fraction';
import { placeAttacks, type PlacementStrategy } from '../judge/optionalPlacement';
import {
	MAX_SUBDIVISION_CANDIDATES,
	subdivisionCandidateCount,
	subdivisionTimes
} from '../judge/subdivisions';
import { BEAT_RESOLUTION } from '../meter';
import type { RoundPlan } from '../plan';
import type { TempoMap } from '../tempoMap';
import type {
	Attack,
	IgnoreReason,
	Pairing,
	PairingContext,
	PairingMode,
	PairedAnswer,
	PairingResult
} from './types';

/**
 * The divisions of the beat a phrase may place its attacks on, read from
 * `plan.policy.pairing.divisions`; absent, the placement is not judged (the content is judged at
 * the heard instant, with a null timing).
 */
function divisionsOf(plan: RoundPlan): number[] | null {
	const divisions = plan.policy.pairing.divisions;
	if (divisions === undefined) return null;
	if (
		!Array.isArray(divisions) ||
		divisions.length === 0 ||
		divisions.some((d) => !Number.isInteger(d) || d <= 0 || d > BEAT_RESOLUTION)
	) {
		return null;
	}
	return divisions as number[];
}

/**
 * A phrase plan: contiguous target ranges of one sensor covering the whole round, each with the
 * same window in ms. Points, gaps, overlaps, several sensors, a judged rest, a correction and
 * free time are refused.
 */
function validatePhrase(plan: RoundPlan): string | null {
	if (plan.policy.correction)
		return 'a phrase refuses correction: one attack is judged where it stands';
	if (plan.expectations.length === 0) return 'a phrase needs at least one range';
	const sensors = new Set(plan.expectations.map((e) => e.sensor));
	if (sensors.size > 1) {
		return `its expectations are heard by ${[...sensors].join(', ')}: a phrase listens to one sensor`;
	}
	let expected = Fraction.ZERO;
	let windowMs: number | null = null;
	for (const [i, e] of plan.expectations.entries()) {
		if (e.at === null)
			return `expectation ${i} is in free time: a phrase times its attacks on the tempo map`;
		if (e.span === 'point') return `expectation ${i} is a point: a phrase listens over ranges`;
		if (e.role !== 'target')
			return `expectation ${i} is a judged rest: a phrase leaves silence free`;
		const order = e.at.compare(expected);
		if (order < 0) return `expectations overlap at ${e.at}: a phrase's ranges are contiguous`;
		if (order > 0) return `a rupture at ${e.at}: a phrase's ranges are contiguous`;
		if (!('ms' in e.window)) return `expectation ${i} needs a window in ms`;
		if (windowMs === null) windowMs = e.window.ms;
		else if (e.window.ms !== windowMs) {
			return `expectation ${i} has a window of ${e.window.ms} ms, another has ${windowMs}: a phrase takes one`;
		}
		expected = e.span.until;
	}
	if (!expected.equals(plan.length)) return "a phrase's ranges cover the whole round";
	if (divisionsOf(plan) === null && plan.policy.pairing.divisions !== undefined) {
		return `divisions must be whole numbers in [1, ${BEAT_RESOLUTION}]`;
	}
	return null;
}

interface Range {
	/** Index of the expectation in its plan. */
	expectation: number;
	/** The range in audio seconds, `[fromS, toS)`. */
	fromS: number;
	toS: number;
}

/**
 * Every attack heard in `[startS, listenUntilS)` is kept, one reading per instant (a later
 * reading replaces the kept one unless that one was final), and judged once the phrase closes:
 * on the range of its attributed position when divisions place it, else on the range heard. A
 * placed attack is `on-time` with its signed offset in ms; an unplaced one is judged in the
 * heard range, keeps its time in `extra`, and has a null offset. A silence is never a miss:
 * `missed` stays empty, and the counts read `attacks`, never pairs plus extra.
 */
class PhrasePairing implements Pairing {
	private readonly map: TempoMap;
	private readonly start: Fraction;
	private readonly startS: number;
	private readonly listenUntilS: number;
	private readonly ranges: Range[];
	private readonly windowMs: number;
	private readonly slotsS: number[] | null;
	private readonly slotRange: number[] | null;
	/** The reading kept of each attack, by its time, with its readability. */
	private readonly kept = new Map<
		number,
		{ payload: unknown; final: boolean; readable: boolean }
	>();

	constructor(
		private readonly context: PairingContext,
		private readonly strategy: PlacementStrategy
	) {
		const { clock, plan, times } = context;
		if (!('map' in clock)) throw new RangeError('a phrase pairing needs a tempo map');
		this.map = clock.map;
		this.start = clock.start;
		this.startS = times.startS;
		this.listenUntilS = times.listenUntilS;
		this.ranges = plan.expectations.map((e, expectation) => ({
			expectation,
			fromS: this.map.toSeconds(this.start.add(e.at as Fraction)),
			toS: this.map.toSeconds(this.start.add((e.span as { until: Fraction }).until))
		}));
		this.windowMs = (plan.expectations[0].window as { ms: number }).ms;
		const divisions = divisionsOf(plan);
		if (divisions === null) {
			this.slotsS = null;
			this.slotRange = null;
		} else {
			// The whole round's candidate count is checked before any position is generated:
			// the cap is not reset per range.
			let candidates = 0;
			for (const e of plan.expectations) {
				candidates += subdivisionCandidateCount(
					this.map,
					this.start.add(e.at as Fraction),
					this.start.add((e.span as { until: Fraction }).until),
					divisions
				);
			}
			if (candidates > MAX_SUBDIVISION_CANDIDATES) {
				throw new RangeError(
					`a phrase round asks ${candidates} subdivision candidates, at most ${MAX_SUBDIVISION_CANDIDATES}`
				);
			}
			this.slotsS = [];
			this.slotRange = [];
			for (const [i, e] of plan.expectations.entries()) {
				const slots = subdivisionTimes(
					this.map,
					this.start.add(e.at as Fraction),
					this.start.add((e.span as { until: Fraction }).until),
					divisions
				);
				for (const slot of slots) {
					this.slotsS.push(slot);
					this.slotRange!.push(i);
				}
			}
		}
	}

	offer(attack: Attack): { fate: 'answer' | IgnoreReason; judged: null } {
		if (attack.time < this.startS) return { fate: 'before-window', judged: null };
		if (attack.time >= this.listenUntilS) return { fate: 'after-capture', judged: null };
		// Another reading of an attack already kept is the same attack: it replaces the reading
		// kept unless that one was final and this one is not. Readability travels with the reading.
		const kept = this.kept.get(attack.time);
		if (!kept || attack.final || !kept.final) {
			this.kept.set(attack.time, {
				payload: attack.payload,
				final: attack.final,
				readable: attack.readable
			});
		}
		return { fate: 'answer', judged: null };
	}

	advance(): void {}

	/** Over exactly where `offer` stops taking attacks. */
	done(now: number): boolean {
		return now >= this.listenUntilS;
	}

	droppable(now: number): boolean {
		return this.kept.size === 0 && now < this.listenUntilS;
	}

	shownMisses(): number[] {
		return [];
	}

	result(): PairingResult {
		const attacks = [...this.kept.keys()].sort((a, b) => a - b);
		const placement = this.slotsS
			? placeAttacks(attacks, this.slotsS, this.windowMs, this.strategy)
			: attacks.map(() => null);
		const pairs: PairedAnswer[] = [];
		const extra: number[] = [];
		for (const [i, time] of attacks.entries()) {
			const slot = placement[i];
			const range = slot !== null ? this.ranges[this.slotRange![slot]] : this.heardRange(time);
			const reading = this.kept.get(time)!;
			pairs.push({
				expectation: range.expectation,
				time,
				// An unreadable reading keeps its instant only: no content is judged on it.
				judged:
					reading.final && reading.readable
						? this.context.judge(range.expectation, reading.payload)
						: null,
				readable: reading.final && reading.readable,
				late: false,
				pending: !reading.final,
				correction: null,
				timing: slot !== null ? 'on-time' : null,
				offsetMs: slot !== null ? (time - this.slotsS![slot]) * 1000 : null
			});
			if (slot === null && this.slotsS) extra.push(time);
		}
		return {
			pairs,
			missed: [],
			dropped: [],
			extra,
			shift: null,
			clampedWindows: 0,
			attacks
		};
	}

	/** The range the instant was heard in. */
	private heardRange(time: number): Range {
		for (const range of this.ranges) {
			if (time >= range.fromS && time < range.toS) return range;
		}
		// Listened attacks always fall in a range (the ranges cover the round); the last one
		// keeps the benefit of the doubt at its end.
		return this.ranges[this.ranges.length - 1];
	}
}

/**
 * The registered phrase pairing uses the nearest position. Tests can inject another strategy.
 * With `plan.policy.pairing.divisions` written, each attack is
 * placed on the optional positions of the beat (`subdivisionTimes`, then `placeAttacks` with
 * the round's window as the tolerance) and judged in the range of its attributed position;
 * without divisions, it is judged at the heard instant, with a null timing.
 */
export function phrasePairing(strategy: PlacementStrategy): PairingMode {
	return {
		id: 'phrase',
		validate: validatePhrase,
		// The instant of an unreadable reading is placed; the content is judged at the close.
		keepsUnreadableOnset: true,
		defersJudgment: true,
		// A phrase plays its whole passage as one round of contiguous ranges.
		wholePassage: true,
		create: (context) => new PhrasePairing(context, strategy)
	};
}
