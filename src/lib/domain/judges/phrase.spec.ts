import { describe, expect, it } from 'vitest';
import { FAMILIES, type Family } from '../families';
import { pitchClasses } from '../families/music/pitchClasses';
import { Fraction } from '../time/fraction';
import { ROUND_MODES } from '../time/modes';
import type { PlacementStrategy } from '../time/judge/optionalPlacement';
import { phrasePairing } from '../time/modes/phrase';
import { phraseCounts, phraseReportOf, phraseVerdict } from '../time/modes/phraseVerdict';
import type { PairingResult, RoundModes, VerdictMode } from '../time/modes/types';
import type { RoundPlan } from '../time/plan';
import { PlanRound, type RoundOutcome } from '../time/round';
import { F, mapAt } from '../time/modes/testing/plans';
import { identifyPlan } from '$lib/testing/plans';
import { contentJudges } from './index';
import type { MemberContent } from './member';

/**
 * The local composition of lot 1: the pitch-classes family, registered for the duration of the
 * call only. Nothing is wired into the public registry.
 */
function withPitchClasses(run: () => void): void {
	Object.assign(FAMILIES, { [pitchClasses.id]: pitchClasses });
	try {
		run();
	} finally {
		Reflect.deleteProperty(FAMILIES as Record<string, Family>, pitchClasses.id);
	}
}

const member = (pitches: string[]): MemberContent => ({
	family: pitchClasses.id,
	index: { pitches },
	selection: { family: pitchClasses.id }
});

/** The triads of Dm7 and G7: B is in the second only, F in the first only, and each seventh
 * (C, F) is refused on the other's range. Pitches are heard by the note sensor, as in the app. */
const DM7 = member(['D', 'F', 'A']);
const G7 = member(['G', 'B', 'D']);

const B = 71;
const F_NOTE = 65;

/** Two contiguous ranges of one sensor, the transition at 0.7 s (100 bpm, origin 0.1 s). */
function phrasePlan(windowMs: number, divisions?: number[]): RoundPlan {
	return {
		prompt: null,
		expectations: [
			{
				at: F(0),
				span: { until: F(1, 4) },
				role: 'target',
				sensor: 'note',
				content: { kind: 'member', value: DM7 },
				window: { ms: windowMs },
				bar: 0
			},
			{
				at: F(1, 4),
				span: { until: F(1, 2) },
				role: 'target',
				sensor: 'note',
				content: { kind: 'member', value: G7 },
				window: { ms: windowMs },
				bar: 0
			}
		],
		length: F(1, 2),
		listenUntil: F(1, 2),
		mutedBars: [],
		policy: {
			unit: 'response',
			verdict: 'capture',
			correction: false,
			pairing: { mode: 'phrase', ...(divisions ? { divisions } : {}) }
		}
	};
}

/** A verdict reserved to this test: it captures the pairing's result and passes the round. */
function captureVerdict(captured: { result: PairingResult | null }): VerdictMode {
	return {
		id: 'capture',
		outcome(result): RoundOutcome {
			captured.result = result;
			return {
				success: true,
				correct: null,
				verdict: { relation: 'capture', version: 1, value: null },
				measures: {},
				detail: result
			};
		}
	};
}

function phraseModes(
	strategy: PlacementStrategy,
	captured: { result: PairingResult | null }
): RoundModes {
	return {
		pairings: { ...ROUND_MODES.pairings, phrase: phrasePairing(strategy) },
		verdicts: { ...ROUND_MODES.verdicts, capture: captureVerdict(captured) }
	};
}

function playPhrase(options: {
	windowMs: number;
	divisions?: number[];
	attacks: {
		time: number;
		midi?: number;
		final?: boolean;
		/** False: an unreadable reading; its instant reliable only with `hasOnset`. */
		readable?: boolean;
		hasOnset?: boolean;
	}[];
	strategy?: PlacementStrategy;
	closeAt?: number;
}): { result: PairingResult | null; outcome: RoundOutcome | null; fates: string[] } {
	const captured: { result: PairingResult | null } = { result: null };
	const round = new PlanRound({
		plan: phrasePlan(options.windowMs, options.divisions),
		clock: { map: mapAt(100), start: Fraction.ZERO },
		judges: contentJudges,
		latency: { ms: 0, provenance: 'system' },
		thresholds: null,
		modes: phraseModes(options.strategy ?? 'exclusive', captured)
	});
	const fates: string[] = [];
	for (const attack of options.attacks) {
		const observed = round.observe({
			time: attack.time,
			sensor: 'note',
			readable: attack.readable ?? true,
			hasOnset: attack.hasOnset,
			payload: attack.readable === false ? { reason: 'no-pitch' } : { midi: attack.midi },
			final: attack.final ?? true
		});
		fates.push(observed.fate);
	}
	const outcome = round.close(options.closeAt ?? round.listenUntilTime);
	return { result: captured.result, outcome, fates };
}

describe('a phrase round through PlanRound', () => {
	it('does not know the phrase mode in the public registry', () => {
		expect(Object.hasOwn(ROUND_MODES.pairings, 'phrase')).toBe(false);
		expect(
			() =>
				new PlanRound({
					plan: phrasePlan(30, [1, 2, 3, 4]),
					clock: { map: mapAt(100), start: Fraction.ZERO },
					judges: contentJudges,
					latency: { ms: 0, provenance: 'system' },
					thresholds: null
				})
		).toThrow('unknown pairing mode: phrase');
	});

	it('decides time before content', () => {
		withPitchClasses(() => {
			const at = (time: number, midi: number, windowMs = 30) =>
				playPhrase({ windowMs, divisions: [1, 2, 3, 4], attacks: [{ time, midi }] }).result!
					.pairs[0];

			// Si (B): in the G7 range only.
			expect(at(0.67, B).expectation).toBe(1);
			expect(at(0.67, B).timing).toBe('on-time');
			expect(at(0.67, B).offsetMs).toBeCloseTo(-30);
			expect(at(0.67, B).judged?.correct).toBe(true);
			expect(at(0.73, B).expectation).toBe(1);
			expect(at(0.73, B).offsetMs).toBeCloseTo(30);
			expect(at(0.73, B).judged?.correct).toBe(true);
			// 31 ms from the seam: no admitted position, judged in the heard (first) range.
			const early = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [{ time: 0.669, midi: B }]
			}).result!;
			expect(early.pairs[0].expectation).toBe(0);
			expect(early.pairs[0].timing).toBeNull();
			expect(early.pairs[0].judged?.correct).toBe(false);
			expect(early.extra).toEqual([0.669]);
			// At 0.1 s, even held, B stays foreign to the first range.
			expect(at(0.1, B).expectation).toBe(0);
			expect(at(0.1, B).judged?.correct).toBe(false);
			// With 20 ms, 0.67 is no longer placed on the seam slot: back to the first range.
			expect(at(0.67, B, 20).expectation).toBe(0);
			expect(at(0.67, B, 20).timing).toBeNull();

			// Fa (F): same indices, inverted correctness.
			for (const time of [0.1, 0.669, 0.67, 0.73]) {
				const b = at(time, B);
				const f = at(time, F_NOTE);
				expect(f.expectation).toBe(b.expectation);
				expect(f.timing).toBe(b.timing);
				expect(f.judged?.correct).toBe(!b.judged?.correct);
			}
		});
	});

	it('refuses a chord seventh on the triad range', () => {
		withPitchClasses(() => {
			// C is Dm7's seventh, not part of its triad: refused on the first range.
			const c = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [{ time: 0.1, midi: 60 }]
			}).result!.pairs[0];
			expect(c.expectation).toBe(0);
			expect(c.judged?.correct).toBe(false);
			// F is G7's seventh: refused on the second range.
			const f = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [{ time: 0.73, midi: F_NOTE }]
			}).result!.pairs[0];
			expect(f.expectation).toBe(1);
			expect(f.judged?.correct).toBe(false);
		});
	});

	it('leaves silences and syncopations without miss, and closes early on nothing', () => {
		withPitchClasses(() => {
			const silence = playPhrase({ windowMs: 30, divisions: [1, 2, 3, 4], attacks: [] });
			expect(silence.result!.missed).toEqual([]);
			expect(silence.result!.pairs).toEqual([]);

			const syncopation = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [{ time: 0.45, midi: F_NOTE }]
			});
			expect(syncopation.result!.missed).toEqual([]);
			expect(syncopation.result!.extra).toEqual([0.45]);

			// An early close with nothing heard drops the round.
			const dropped = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [],
				closeAt: 0.5
			});
			expect(dropped.outcome).toBeNull();
		});
	});

	it('keeps the final reading of an attack, before and after a revision', () => {
		withPitchClasses(() => {
			const revised = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [
					{ time: 0.4, midi: B, final: false },
					{ time: 0.4, midi: F_NOTE, final: true }
				]
			});
			expect(revised.result!.pairs).toHaveLength(1);
			expect(revised.result!.pairs[0].judged?.correct).toBe(true);

			const notRevised = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [
					{ time: 0.4, midi: F_NOTE, final: true },
					{ time: 0.4, midi: B, final: false }
				]
			});
			expect(notRevised.result!.pairs[0].judged?.correct).toBe(true);
		});
	});
});

describe('a phrase round, unreadable readings', () => {
	it('keeps the reliable instant of an unreadable reading and judges no height on it', () => {
		withPitchClasses(() => {
			// 0.695 s raw and 25 ms of latency give 0.670 s corrected, 30 ms before the change.
			const { result, fates } = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [{ time: 0.67, readable: false, hasOnset: true }]
			});
			expect(fates).toEqual(['answer']);
			expect(result!.attacks).toEqual([0.67]);
			const pair = result!.pairs[0];
			// Placed on the G7 range by its instant alone, its height unknown.
			expect(pair.expectation).toBe(1);
			expect(pair.offsetMs).toBeCloseTo(-30);
			expect(pair.judged).toBeNull();
		});
	});

	it('refuses an unreadable event without a reliable attack instant', () => {
		withPitchClasses(() => {
			const { result, fates } = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [{ time: 0.67, readable: false }]
			});
			expect(fates).toEqual(['unreadable']);
			expect(result!.attacks).toEqual([]);
		});
	});

	it('leaves the public modes refusing an unreadable reading, onset reliable or not', () => {
		// The first-answer mode keeps no unreadable onset: even a reliable instant is refused.
		// Identify plays in free time: its clock is the prompt's instant.
		const round = new PlanRound({
			plan: identifyPlan({ string: 6, fret: 3 }),
			clock: { promptS: 0 },
			judges: contentJudges,
			latency: { ms: 0, provenance: 'system' },
			thresholds: null
		});
		const observed = round.observe({
			time: 0.67,
			sensor: 'tap',
			readable: false,
			hasOnset: true,
			payload: { reason: 'no-pitch' }
		});
		expect(observed.fate).toBe('unreadable');
	});
});

describe('a phrase round judged by the real phrase verdict', () => {
	it('decides nothing globally where the capture verdict passed, and reports the attacks', () => {
		withPitchClasses(() => {
			const round = new PlanRound({
				plan: { ...phrasePlan(30, [1, 2, 3, 4]), policy: { ...phrasePlan(30, [1, 2, 3, 4]).policy, verdict: 'phrase' } },
				clock: { map: mapAt(100), start: Fraction.ZERO },
				judges: contentJudges,
				latency: { ms: 0, provenance: 'system' },
				thresholds: null,
				modes: {
					pairings: { ...ROUND_MODES.pairings, phrase: phrasePairing('nearest') },
					verdicts: { ...ROUND_MODES.verdicts, phrase: phraseVerdict() }
				}
			});
			// Two attacks admitted to their ranges: the capture verdict would have passed.
			round.observe({ time: 0.1, sensor: 'note', readable: true, payload: { midi: F_NOTE } });
			round.observe({ time: 0.73, sensor: 'note', readable: true, payload: { midi: B } });
			const outcome = round.close(round.listenUntilTime);
			expect(outcome?.success).toBeNull();
			expect(outcome?.correct).toBeNull();
			const report = phraseReportOf(outcome?.verdict ?? null);
			expect(report?.attacks).toHaveLength(2);
			expect(phraseCounts(report!)).toEqual({ attacks: 2, readable: 2, admitted: 2, placed: 2 });
		});
	});
});
