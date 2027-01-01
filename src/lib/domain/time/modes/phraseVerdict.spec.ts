import { describe, expect, it } from 'vitest';
import { FAMILIES, type Family } from '../../families';
import { pitchClasses } from '../../families/music/pitchClasses';
import { contentJudges, type MemberContent } from '../../judges';
import { Fraction } from '../fraction';
import type { RoundPlan } from '../plan';
import { PlanRound, type RoundOutcome, type VerdictEnvelope } from '../round';
import { ROUND_MODES } from './index';
import { phrasePairing } from './phrase';
import { phraseCounts, phraseReportOf, phraseVerdict, type PhraseReport } from './phraseVerdict';
import { F, mapAt } from './testing/plans';

/** The pitch-classes family is registered publicly since lot 3: this only runs the test. */
function withPitchClasses(run: () => void): void {
	run();
}

const member = (pitches: string[]): MemberContent => ({
	family: pitchClasses.id,
	index: { pitches },
	selection: { family: pitchClasses.id }
});

const DM7 = member(['D', 'F', 'A']);
const G7 = member(['G', 'B', 'D']);

/** Two contiguous ranges of the note sensor, the transition at 0.7 s (100 bpm, origin 0.1 s). */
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
			verdict: 'phrase',
			correction: false,
			pairing: { mode: 'phrase', ...(divisions ? { divisions } : {}) }
		}
	};
}

function playPhrase(options: {
	windowMs: number;
	divisions?: number[];
	attacks: {
		time: number;
		midi?: number;
		final?: boolean;
		readable?: boolean;
		hasOnset?: boolean;
	}[];
	strategy?: 'nearest' | 'exclusive';
	closeAt?: number;
}): { outcome: RoundOutcome | null; report: PhraseReport | null } {
	const round = new PlanRound({
		plan: phrasePlan(options.windowMs, options.divisions),
		clock: { map: mapAt(100), start: Fraction.ZERO },
		judges: contentJudges,
		latency: { ms: 0, provenance: 'system' },
		thresholds: null,
		modes: {
			pairings: { ...ROUND_MODES.pairings, phrase: phrasePairing(options.strategy ?? 'nearest') },
			verdicts: { ...ROUND_MODES.verdicts, phrase: phraseVerdict() }
		}
	});
	for (const attack of options.attacks) {
		round.observe({
			time: attack.time,
			sensor: 'note',
			readable: attack.readable ?? true,
			hasOnset: attack.hasOnset,
			payload: attack.readable === false ? { reason: 'no-pitch' } : { midi: attack.midi },
			final: attack.final ?? true
		});
	}
	const outcome = round.close(options.closeAt ?? round.listenUntilTime);
	return { outcome, report: phraseReportOf(outcome?.verdict ?? null) };
}

describe('phraseVerdict', () => {
	it('keeps only timing when the last pitch reading is provisional', () => {
		const { report } = playPhrase({
			windowMs: 30,
			divisions: [1],
			attacks: [{ time: 0.7, midi: 71, final: false }]
		});
		expect(report?.attacks).toEqual([
			expect.objectContaining({ time: 0.7, readable: false, judged: null, placement: 'inside' })
		]);
	});

	it('describes each attack without grading the performance', () => {
		withPitchClasses(() => {
			const { outcome, report } = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [
					{ time: 0.1, midi: 65 },
					{ time: 0.4, midi: 71 },
					{ time: 0.625, midi: 65 },
					{ time: 0.67, readable: false, hasOnset: true }
				]
			});
			// No global decision, even with admitted attacks.
			expect(outcome?.success).toBeNull();
			expect(outcome?.correct).toBeNull();
			expect(outcome?.verdict).toMatchObject({ relation: 'phrase', version: 1 });
			expect(report).not.toBeNull();
			expect(report!.attacks).toHaveLength(4);
			const [first, foreign, outside, unreadable] = report!.attacks;
			// Fa on the beat: admitted to Dm7, placed at 0 ms.
			expect(first).toMatchObject({ expectation: 0, placement: 'inside', readable: true });
			expect(first.offsetMs).toBeCloseTo(0);
			expect(first.judged?.correct).toBe(true);
			expect(first.judged?.answer).toEqual({ midi: 65 });
			// Si on the half-beat: foreign to Dm7, the played MIDI kept.
			expect(foreign).toMatchObject({ expectation: 0, placement: 'inside', readable: true });
			expect(foreign.offsetMs).toBeCloseTo(0);
			expect(foreign.judged?.correct).toBe(false);
			expect(foreign.judged?.answer).toEqual({ midi: 71 });
			// Fa between two positions: outside the window, judged in the heard range.
			expect(outside).toMatchObject({
				expectation: 0,
				placement: 'outside',
				offsetMs: null,
				readable: true
			});
			expect(outside.judged?.correct).toBe(true);
			// Unreadable 30 ms before the change: placed on G7 by its instant alone.
			expect(unreadable).toMatchObject({
				expectation: 1,
				placement: 'inside',
				judged: null,
				readable: false
			});
			expect(unreadable.offsetMs).toBeCloseTo(-30);
			// The counts derive from the report alone.
			expect(phraseCounts(report!)).toEqual({ attacks: 4, readable: 3, admitted: 2, placed: 3 });
		});
	});

	it('leaves the placement unknown without divisions', () => {
		withPitchClasses(() => {
			const { outcome, report } = playPhrase({
				windowMs: 30,
				attacks: [{ time: 0.4, midi: 71 }]
			});
			expect(outcome?.success).toBeNull();
			expect(report!.attacks[0]).toMatchObject({
				expectation: 0,
				placement: null,
				offsetMs: null
			});
			// Judged in the heard range all the same.
			expect(report!.attacks[0].judged?.correct).toBe(false);
			expect(phraseCounts(report!)).toEqual({ attacks: 1, readable: 1, admitted: 0, placed: 0 });
		});
	});

	it('reports no attack and no count on a silent round', () => {
		withPitchClasses(() => {
			const { outcome, report } = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: []
			});
			expect(outcome?.success).toBeNull();
			expect(outcome?.correct).toBeNull();
			expect(report!.attacks).toEqual([]);
			expect(phraseCounts(report!)).toEqual({ attacks: 0, readable: 0, admitted: 0, placed: 0 });
		});
	});

	it('counts one attack however many readings of it come', () => {
		withPitchClasses(() => {
			const { report } = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks: [
					{ time: 0.4, midi: 65, final: false },
					{ time: 0.4, midi: 65 },
					// A later provisional reading does not replace the final one.
					{ time: 0.4, midi: 71, final: false }
				]
			});
			expect(report!.attacks).toHaveLength(1);
			expect(report!.attacks[0].judged?.answer).toEqual({ midi: 65 });
		});
	});

	it('places grouped attacks apart under exclusive, together under nearest', () => {
		withPitchClasses(() => {
			const attacks = [
				{ time: 0.69, midi: 65 },
				{ time: 0.71, midi: 67 }
			];
			const nearest = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks,
				strategy: 'nearest'
			});
			expect(nearest.report!.attacks.map((a) => a.placement)).toEqual(['inside', 'inside']);
			const exclusive = playPhrase({
				windowMs: 30,
				divisions: [1, 2, 3, 4],
				attacks,
				strategy: 'exclusive'
			});
			expect(exclusive.report!.attacks.map((a) => a.placement)).toEqual(['inside', 'outside']);
		});
	});

	it('reads back only a known version with a coherent shape', () => {
		expect(phraseReportOf(null)).toBeNull();
		expect(phraseReportOf(undefined)).toBeNull();
		expect(phraseReportOf({ relation: 'phrase', version: 2, value: { attacks: [] } })).toBeNull();
		expect(phraseReportOf({ relation: 'cycle', version: 1, value: { attacks: [] } })).toBeNull();
		expect(phraseReportOf({ relation: 'phrase', version: 1, value: { attacks: 'no' } })).toBeNull();
		expect(
			phraseReportOf({ relation: 'phrase', version: 1, value: { attacks: [{ time: 'x' }] } })
		).toBeNull();
		expect(
			phraseReportOf({
				relation: 'phrase',
				version: 1,
				value: {
					attacks: [
						{
							expectation: 0,
							time: 0.1,
							readable: true,
							judged: null,
							placement: 'maybe',
							offsetMs: null
						}
					]
				}
			})
		).toBeNull();
		const report: PhraseReport = { attacks: [] };
		const envelope: VerdictEnvelope = { relation: 'phrase', version: 1, value: report };
		expect(phraseReportOf(envelope)).toEqual(report);
	});
});

describe('phraseVerdict, the pairing couple', () => {
	it('refuses a plan whose pairing is not the phrase mode', () => {
		const plan = {
			policy: { pairing: { mode: 'first-answer' } }
		} as unknown as RoundPlan;
		expect(phraseVerdict().validate?.(plan)).toMatch(/needs the phrase pairing/);
		const own = {
			policy: { pairing: { mode: 'phrase' } }
		} as unknown as RoundPlan;
		expect(phraseVerdict().validate?.(own)).toBeNull();
	});
});
