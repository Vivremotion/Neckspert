import { describe, expect, it } from 'vitest';
import { FAMILIES, INDEX_DERIVATIONS, type Family } from '../../families';
import { pitchClasses } from '../../families/music/pitchClasses';
import { MUSIC_DERIVATIONS } from '../../families/music/derivations';
import { registerGrid } from '../../grid';
import { Fraction, METER_4_4, ROUND_MODES } from '../../time';
import type { PlannedItem } from '../../types';
import type { ExerciseDefinition } from '../types';
import type { RoundTemplate } from '../round/types';
import { validateExercise } from '../validate';
import { compileContinuousPassage, continuousRound } from './continuous';
import type { PassageIndex } from './types';

const GRID = 'continuous-test';
const LONG = 'continuous-long';

/** A 4/4 grid of one bar: Dm7 on beat 1 (1 beat), G7 on beat 2 (3 beats). */
registerGrid(
	{
		id: GRID,
		title: 'One and three',
		beatsPerBar: 4,
		bars: 1,
		chords: [
			{ bar: 1, beat: 1, symbol: 'Dm7' },
			{ bar: 1, beat: 2, symbol: 'G7' }
		]
	},
	'test'
);

/** A 4/4 grid of three bars, one change a bar: Dm7, G7, Dm7. */
registerGrid(
	{
		id: LONG,
		title: 'Three bars',
		beatsPerBar: 4,
		bars: 3,
		chords: [
			{ bar: 1, beat: 1, symbol: 'Dm7' },
			{ bar: 2, beat: 1, symbol: 'G7' },
			{ bar: 3, beat: 1, symbol: 'Dm7' }
		]
	},
	'test'
);

/** A 4/4 grid whose two first symbols are the same: they merge into one change. */
registerGrid(
	{
		id: 'continuous-merged',
		title: 'Merged',
		beatsPerBar: 4,
		bars: 2,
		chords: [
			{ bar: 1, beat: 1, symbol: 'Dm7' },
			{ bar: 1, beat: 3, symbol: 'Dm7' },
			{ bar: 2, beat: 1, symbol: 'G7' }
		]
	},
	'test'
);

/** A 4/4 grid of 300 bars, two changes: candidate bounds are reached with wide divisions. */
registerGrid(
	{
		id: 'continuous-huge',
		title: 'Huge',
		beatsPerBar: 4,
		bars: 300,
		chords: [
			{ bar: 1, beat: 1, symbol: 'Dm7' },
			{ bar: 151, beat: 1, symbol: 'G7' }
		]
	},
	'test'
);

/** The phrase round of the lot: one range per member, from its start to its end. */
function roundTemplate(over: Partial<RoundTemplate> = {}): RoundTemplate {
	return {
		prompt: { lead: 1 },
		expectations: [
			{
				at: { beats: 0 },
				until: { beats: { item: 'change-beats' } },
				sensor: 'note',
				content: { family: pitchClasses.id, of: 'change-triad' },
				window: { ms: { param: 'windows.perfectMs' } }
			}
		],
		length: { beats: { item: 'change-beats' } },
		policy: {
			unit: 'response',
			verdict: 'phrase',
			correction: false,
			pairing: { mode: 'phrase', divisions: [1, 2, 3, 4] }
		},
		...over
	};
}

function definition(over: Partial<ExerciseDefinition> = {}): ExerciseDefinition {
	return {
		id: 'continuous-test',
		practices: 'grid-reading',
		params: { windows: { perfectMs: 30 } },
		tempo: 100,
		round: roundTemplate(),
		passages: { of: { grid: [GRID] }, members: { family: 'grid-changes' }, scope: 'grid' },
		...over
	};
}

const INDEX: PassageIndex = { key: `grid=${GRID}`, of: { grid: GRID } };

/** The served round of a whole passage: its members in order, at the level played. */
function served(definition: ExerciseDefinition, grid: string, ranks: number[]): PlannedItem {
	const items = ranks.map((index) => ({ grid, index }));
	return continuousRound(definition, { key: `grid=${grid}`, of: { grid } }, {}, items, 0);
}

describe('compileContinuousPassage', () => {
	it('composes two members of one beat then three into one timed round', () => {
		const def = definition();
		const plan = compileContinuousPassage(def, served(def, GRID, [0, 1]), METER_4_4, {
			previewBeats: 0,
			fromRunStart: null
		});
		// One range per member, shifted by the exact sum of the lengths before it.
		expect(plan.expectations).toHaveLength(2);
		const [first, second] = plan.expectations;
		expect(first.at).toEqual(Fraction.ZERO);
		expect(first.span).toEqual({ until: Fraction.of(1, 4) });
		expect(second.at).toEqual(Fraction.of(1, 4));
		expect(second.span).toEqual({ until: Fraction.of(1) });
		// The end and the listen limit are the total length; one prompt, a handover at the end
		// (the receive delay past it is the controller's, task 7).
		expect(plan.length).toEqual(Fraction.of(1));
		expect(plan.listenUntil).toEqual(Fraction.of(1));
		expect(plan.handover).toEqual(Fraction.of(1));
		expect(plan.prompt).toEqual(Fraction.of(-1, 4));
		// Each expectation keeps its own member's content.
		const contents = plan.expectations.map(
			(e) => (e.content?.value as { index: { pitches: string[] } }).index.pitches
		);
		expect(contents).toEqual([
			['D', 'F', 'A'],
			['G', 'B', 'D']
		]);
		// The policy is the members' common one.
		expect(plan.policy.pairing).toMatchObject({ mode: 'phrase', divisions: [1, 2, 3, 4] });
	});

	it('recomputes the bar of each range from the exact sum of the lengths', () => {
		const def = definition();
		const plan = compileContinuousPassage(def, served(def, LONG, [0, 1, 2]), METER_4_4, {
			previewBeats: 0,
			fromRunStart: null
		});
		expect(plan.expectations.map((e) => e.bar)).toEqual([0, 1, 2]);
		expect(plan.length).toEqual(Fraction.of(3));
	});

	it('sees the members the grid gives, two contiguous equal symbols merged into one', () => {
		const def = definition();
		// Dm7 on beats 1 and 3 merges into one change lasting the bar; G7 lasts the second bar.
		const plan = compileContinuousPassage(
			def,
			served(def, 'continuous-merged', [0, 1]),
			METER_4_4,
			{
				previewBeats: 0,
				fromRunStart: null
			}
		);
		expect(plan.expectations).toHaveLength(2);
		expect(plan.expectations[0].span).toEqual({ until: Fraction.of(1) });
		expect(plan.expectations[1].at).toEqual(Fraction.of(1));
		expect(plan.expectations.map((e) => e.bar)).toEqual([0, 1]);
		expect(plan.length).toEqual(Fraction.of(2));
	});

	it('refuses a member whose range leaves a gap at its start', () => {
		const def = definition({
			round: roundTemplate({
				expectations: [
					{
						at: { beats: 0.5 },
						until: { beats: 1 },
						sensor: 'note',
						content: { family: pitchClasses.id, of: 'change-triad' },
						window: { ms: { param: 'windows.perfectMs' } }
					}
				]
			})
		});
		// Half a beat late: the range compiles but starts after the member's start.
		expect(() =>
			compileContinuousPassage(def, served(def, GRID, [0, 1]), METER_4_4, {
				previewBeats: 0,
				fromRunStart: null
			})
		).toThrow(/continuous-test: member 0 starts/);
	});

	it('refuses a member whose range ends before its end', () => {
		const def = definition({
			round: roundTemplate({
				expectations: [
					{
						at: { beats: 0 },
						until: { beats: 1 },
						sensor: 'note',
						content: { family: pitchClasses.id, of: 'change-triad' },
						window: { ms: { param: 'windows.perfectMs' } }
					}
				]
			})
		});
		// The second member lasts three beats; its range ends at one beat.
		expect(() =>
			compileContinuousPassage(def, served(def, GRID, [0, 1]), METER_4_4, {
				previewBeats: 0,
				fromRunStart: null
			})
		).toThrow(/member 1/);
	});

	it('refuses members whose windows differ', () => {
		const def = definition({
			round: roundTemplate({
				expectations: [
					{
						at: { beats: 0 },
						until: { beats: { item: 'change-beats' } },
						sensor: 'note',
						content: { family: pitchClasses.id, of: 'change-triad' },
						window: { ms: { item: 'change-beats' } }
					}
				]
			})
		});
		expect(() =>
			compileContinuousPassage(def, served(def, GRID, [0, 1]), METER_4_4, {
				previewBeats: 0,
				fromRunStart: null
			})
		).toThrow(/window/);
	});

	it('refuses a member that hands over or mutes bars', () => {
		const def = definition({ round: roundTemplate({ handover: 'end' }) });
		expect(() =>
			compileContinuousPassage(def, served(def, GRID, [0, 1]), METER_4_4, {
				previewBeats: 0,
				fromRunStart: null
			})
		).toThrow(/member 0/);
	});

	it('bounds the summed expectations before composing them', () => {
		// Sixty-five one-beat members: the sixty-fifth expectation exceeds the round's bound.
		const many = 'continuous-many';
		registerGrid(
			{
				id: many,
				title: 'Many',
				beatsPerBar: 4,
				bars: 17,
				chords: Array.from({ length: 65 }, (_, i) => ({
					bar: Math.floor(i / 4) + 1,
					beat: (i % 4) + 1,
					symbol: i % 2 === 0 ? 'Dm7' : 'G7'
				}))
			},
			'test'
		);
		const def = definition();
		const ranks = Array.from({ length: 65 }, (_, i) => i);
		expect(() =>
			compileContinuousPassage(def, served(def, many, ranks), METER_4_4, {
				previewBeats: 0,
				fromRunStart: null
			})
		).toThrow(/64/);
	});

	it('bounds the subdivision candidates before any position is generated', () => {
		// 300 bars at 100 bpm with divisions of 960: over a million candidates.
		const def = definition({
			round: roundTemplate({
				policy: {
					unit: 'response',
					verdict: 'phrase',
					correction: false,
					pairing: { mode: 'phrase', divisions: [960] }
				}
			}),
			passages: {
				of: { grid: ['continuous-huge'] },
				members: { family: 'grid-changes' },
				scope: 'grid'
			}
		});
		expect(() =>
			compileContinuousPassage(def, served(def, 'continuous-huge', [0, 1]), METER_4_4, {
				previewBeats: 0,
				fromRunStart: null
			})
		).toThrow(/candidates/);
	});
});

describe('validateExercise, a continuous passage', () => {
	it('accepts a continuous passage whose members compile whole', () => {
		expect(validateExercise(definition())).toBeNull();
	});

	it('refuses a continuous passage whose members do not compile whole, naming the index', () => {
		const def = definition({ round: roundTemplate({ handover: 'end' }) });
		expect(validateExercise(def)).toMatch(/continuous-test: .*grid=continuous-test/);
	});

	it('refuses a descriptive verdict with an automatic progression or a pass threshold', () => {
		expect(validateExercise(definition({ progression: 'automatic' }))).toMatch(/progression/);
		const withPasses = definition({
			passages: { ...definition().passages!, passes: 0.9 }
		});
		expect(validateExercise(withPasses)).toMatch(/passes and again/);
		const withAgain = definition({
			passages: { ...definition().passages!, again: 'until-passed' }
		});
		expect(validateExercise(withAgain)).toMatch(/passes and again/);
	});

	it('refuses the phrase verdict on another pairing, and another verdict on the phrase pairing', () => {
		const otherVerdict = definition({
			round: roundTemplate({
				policy: {
					unit: 'response',
					verdict: 'response',
					correction: false,
					pairing: { mode: 'phrase', divisions: [1, 2, 3, 4] }
				}
			})
		});
		expect(validateExercise(otherVerdict)).toMatch(/verdict|pairing|point|range/i);
		const otherPairing = definition({
			round: roundTemplate({
				policy: {
					unit: 'response',
					verdict: 'phrase',
					correction: false,
					pairing: { mode: 'first-answer' }
				}
			})
		});
		// The first-answer mode refuses ranges: the couple is refused at import, whichever mode speaks.
		expect(validateExercise(otherPairing)).toMatch(/cannot be run by mode|point|range/i);
	});
});

describe('compileContinuousPassage, the assigned material', () => {
	it('accepts change-material by data alone, with or without divisions', () => {
		const material = definition({
			params: {
				windows: { perfectMs: 30 },
				materials: {
					[GRID]: [
						['D', 'F', 'A'],
						['G', 'B', 'D']
					]
				}
			},
			round: roundTemplate({
				expectations: [
					{
						at: { beats: 0 },
						until: { beats: { item: 'change-beats' } },
						sensor: 'note',
						content: { family: pitchClasses.id, of: 'change-material' },
						window: { ms: { param: 'windows.perfectMs' } }
					}
				]
			})
		});
		expect(validateExercise(material)).toBeNull();
		const plan = compileContinuousPassage(material, served(material, GRID, [0, 1]), METER_4_4, {
			previewBeats: 0,
			fromRunStart: null
		});
		const contents = plan.expectations.map(
			(e) => (e.content?.value as { index: { pitches: string[] } }).index.pitches
		);
		expect(contents).toEqual([
			['D', 'F', 'A'],
			['G', 'B', 'D']
		]);
		// The same material without divisions: the placement is not judged, the round compiles.
		const free = definition({
			params: {
				windows: { perfectMs: 30 },
				materials: {
					[GRID]: [
						['D', 'F', 'A'],
						['G', 'B', 'D']
					]
				}
			},
			round: roundTemplate({
				expectations: [
					{
						at: { beats: 0 },
						until: { beats: { item: 'change-beats' } },
						sensor: 'note',
						content: { family: pitchClasses.id, of: 'change-material' },
						window: { ms: { param: 'windows.perfectMs' } }
					}
				],
				policy: {
					unit: 'response',
					verdict: 'phrase',
					correction: false,
					pairing: { mode: 'phrase' }
				}
			})
		});
		expect(validateExercise(free)).toBeNull();
	});

	it('refuses change-material without its materials param, naming it', () => {
		const missing = definition({
			round: roundTemplate({
				expectations: [
					{
						at: { beats: 0 },
						until: { beats: { item: 'change-beats' } },
						sensor: 'note',
						content: { family: pitchClasses.id, of: 'change-material' },
						window: { ms: { param: 'windows.perfectMs' } }
					}
				]
			})
		});
		expect(validateExercise(missing)).toMatch(/materials/);
	});
});
