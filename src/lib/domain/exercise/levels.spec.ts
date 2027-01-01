import { describe, expect, it } from 'vitest';
import {
	exerciseLevelsOf,
	exerciseParamsOf,
	overrideParams,
	pacingAt,
	presentationOf,
	progressionOf,
	resolvedParamsOf,
	tempoOf
} from './levels';
import type { ExerciseDefinition } from './types';
import { LOCATE_NECK, RHYTHM_OFFBEATS } from '$lib/testing/catalog';
import { wallClockMs } from '$lib/testing/wallClock';

describe('overrideParams', () => {
	it('replaces the value at a dotted path and nothing else', () => {
		const params = { windows: { perfectMs: 80, lateMs: 300 }, tempo: 80 };
		const before = structuredClone(params);
		expect(overrideParams(params, { 'windows.perfectMs': 60 })).toEqual({
			windows: { perfectMs: 60, lateMs: 300 },
			tempo: 80
		});
		expect(params).toEqual(before);
	});

	it('replaces a whole object written at a path', () => {
		const A = { figure: 'a', bars: ['on', 'off'] };
		const B = { figure: 'b' };
		expect(overrideParams({ accompaniment: A }, { accompaniment: B })).toEqual({
			accompaniment: B
		});
	});

	it('creates a missing path', () => {
		expect(overrideParams({ tempo: 80 }, { 'pacing.breathMinMs': 2000 })).toEqual({
			tempo: 80,
			pacing: { breathMinMs: 2000 }
		});
		expect(
			overrideParams({ pacing: { respirationBars: 1 } }, { 'pacing.breathMinMs': 2000 })
		).toEqual({ pacing: { respirationBars: 1, breathMinMs: 2000 } });
	});

	it('throws on a path through a value that is not an object', () => {
		expect(() => overrideParams({ tempo: 80 }, { 'tempo.bpm': 90 })).toThrow(/tempo\.bpm/);
	});

	it('throws on a path written undefined', () => {
		expect(() => overrideParams({ tempo: 80 }, { tempo: undefined })).toThrow(
			'writes a path with no value: "tempo" is undefined'
		);
	});

	it('throws on a path written together with one of its sub-paths', () => {
		expect(() => overrideParams({}, { windows: { lateMs: 100 }, 'windows.lateMs': 120 })).toThrow(
			'writes "windows" and its sub-path "windows.lateMs"'
		);
	});

	it('names the first path written with a sub-path, and its first sub-path, in the order written', () => {
		expect(() => overrideParams({}, { 'a.b.c': 1, x: 1, a: { b: 1 }, 'x.y': 2, 'a.b': 3 })).toThrow(
			'writes "x" and its sub-path "x.y"'
		);
		expect(() => overrideParams({}, { 'a..b': 1, 'a.': 2 })).toThrow(
			'writes "a." and its sub-path "a..b"'
		);
	});

	it('checks many paths in a time that grows with their number, not its square', () => {
		const overrides = Object.fromEntries(
			Array.from({ length: 20_000 }, (_, i) => [`p${i}.q${i}`, i])
		);
		const start = performance.now();
		const result = overrideParams({}, overrides);
		expect(performance.now() - start).toBeLessThan(wallClockMs(1_000));
		expect(Object.keys(result)).toHaveLength(20_000);
	});
});

describe('resolvedParamsOf', () => {
	it('resolves exercise, then exercise level, then item level', () => {
		const definition: ExerciseDefinition = {
			...LOCATE_NECK,
			tempo: 80,
			levels: [{ params: { tempo: 90, 'windows.perfectMs': 60 } }],
			params: {
				...LOCATE_NECK.params,
				ladder: [{ params: { leadBeats: 4, 'windows.perfectMs': 100 } }]
			}
		};
		const exerciseOnly = resolvedParamsOf(definition, { exerciseLevel: 0, itemLevel: null });
		expect(exerciseOnly.tempo).toBe(90);
		expect(exerciseOnly.windows).toMatchObject({ perfectMs: 60, lateMs: 400 });
		const both = resolvedParamsOf(definition, { exerciseLevel: 0, itemLevel: 0 });
		expect(both.tempo).toBe(90);
		expect(both.windows).toMatchObject({ perfectMs: 100, lateMs: 400 });
		expect(both).toMatchObject({ leadBeats: 4 });
		expect(tempoOf(definition, 0)).toBe(90);
	});

	it('reads a level by its place in the list, from 0, and refuses one outside', () => {
		const definition: ExerciseDefinition = {
			...LOCATE_NECK,
			levels: [
				{ params: { cycleBars: 1 } },
				{ params: { cycleBars: 2 } },
				{ params: { cycleBars: 4 } },
				{ params: {} }
			],
			params: { ...LOCATE_NECK.params, cycleBars: 8 }
		};
		const bars = (exerciseLevel: number) =>
			resolvedParamsOf(definition, { exerciseLevel, itemLevel: null }).cycleBars;
		expect([0, 1, 2, 3].map(bars)).toEqual([1, 2, 4, 8]);
		expect(() => bars(4)).toThrow(RangeError);
		expect(() => bars(-1)).toThrow(RangeError);
	});

	it('takes the tempo the definition writes, never a tempo of its params', () => {
		const definition: ExerciseDefinition = {
			...LOCATE_NECK,
			tempo: 95,
			params: { ...LOCATE_NECK.params, tempo: 140 }
		};
		expect(tempoOf(definition, 0)).toBe(95);
		expect(tempoOf({ ...definition, tempo: undefined }, 0)).toBe(80);
	});

	it('gives one implicit level to an exercise without levels', () => {
		expect(exerciseLevelsOf(LOCATE_NECK)).toEqual([{ params: {} }]);
		expect(tempoOf(LOCATE_NECK, 0)).toBe(80);
		expect(() => tempoOf(LOCATE_NECK, 1)).toThrow(/level 1/);
	});
});

describe('pacingAt', () => {
	it('reads the pacing an exercise level resolves to', () => {
		const paced: ExerciseDefinition = {
			...LOCATE_NECK,
			params: { ...LOCATE_NECK.params, pacing: { roundsPerBreath: 4, breathMinMs: 4000 } },
			levels: [{ params: {} }, { params: { 'pacing.roundsPerBreath': 8 } }]
		};
		expect(pacingAt(paced, 0)).toEqual({
			respirationBars: 1,
			roundsPerBreath: 4,
			breathMinMs: 4000
		});
		expect(pacingAt(paced, 1)).toMatchObject({ roundsPerBreath: 8, breathMinMs: 4000 });
		expect(pacingAt(LOCATE_NECK, 0)).toEqual({ respirationBars: 1 });
	});
});

describe('presentationOf', () => {
	const presented: ExerciseDefinition = {
		...LOCATE_NECK,
		presentation: { primary: '{note}', secondary: '{string}', preview: '{string}' },
		levels: [
			{ params: {} },
			{ params: { 'presentation.detail': '{fret}' } },
			{ params: { 'presentation.detail': '{fret}', 'presentation.picture': 'string' } }
		],
		params: {
			...LOCATE_NECK.params,
			ladder: [
				{ params: { leadBeats: 4 } },
				{ params: { leadBeats: 2, 'presentation.detail': '{note}' } }
			]
		}
	};

	it("is the exercise's presentation where no level rewrites it", () => {
		expect(presentationOf(presented, { exerciseLevel: 0, itemLevel: null })).toEqual(
			presented.presentation
		);
		expect(presentationOf(presented, { exerciseLevel: 0, itemLevel: 0 })).toEqual(
			presented.presentation
		);
	});

	it('changes the slot an exercise level writes and nothing else, at any level', () => {
		expect(presentationOf(presented, { exerciseLevel: 1, itemLevel: null })).toEqual({
			...presented.presentation,
			detail: '{fret}'
		});
		expect(presentationOf(presented, { exerciseLevel: 2, itemLevel: null })).toEqual({
			...presented.presentation,
			detail: '{fret}',
			picture: 'string'
		});
		expect(presented.presentation).toEqual({
			primary: '{note}',
			secondary: '{string}',
			preview: '{string}'
		});
	});

	it('applies the item level after the exercise level', () => {
		expect(presentationOf(presented, { exerciseLevel: 2, itemLevel: 1 })).toEqual({
			...presented.presentation,
			detail: '{note}',
			picture: 'string'
		});
		expect(presentationOf(presented, { exerciseLevel: 0, itemLevel: 1 })).toEqual({
			...presented.presentation,
			detail: '{note}'
		});
	});

	it('is the presentation of the resolved params: one source, the exercise root', () => {
		for (const exerciseLevel of [0, 1, 2]) {
			for (const itemLevel of [null, 0, 1]) {
				const at = { exerciseLevel, itemLevel };
				expect(resolvedParamsOf(presented, at).presentation).toEqual(presentationOf(presented, at));
			}
		}
		const written = {
			...presented,
			params: { ...presented.params, presentation: { primary: 'x' } }
		};
		expect(exerciseParamsOf(written).presentation).toEqual(presented.presentation);
		expect(
			Object.hasOwn(exerciseParamsOf({ ...written, presentation: undefined }), 'presentation')
		).toBe(false);
	});

	it('is undefined for an exercise that writes no presentation', () => {
		expect(
			presentationOf({ ...presented, presentation: undefined }, { exerciseLevel: 1, itemLevel: 1 })
		).toBeUndefined();
	});
});

describe('progressionOf', () => {
	it('tells the three rows of the launch contract apart', () => {
		expect(progressionOf({ ...RHYTHM_OFFBEATS, levels: undefined })).toBe('none');
		expect(progressionOf(RHYTHM_OFFBEATS)).toBe('automatic');
		expect(progressionOf({ ...RHYTHM_OFFBEATS, progression: 'automatic' })).toBe('automatic');
		expect(progressionOf({ ...RHYTHM_OFFBEATS, progression: 'manual' })).toBe('manual');
	});

	it('reads the levels actually written, before any implicit level', () => {
		const unwritten = { ...RHYTHM_OFFBEATS, levels: [] };
		expect(exerciseLevelsOf(unwritten)).toEqual([{ params: {} }]);
		expect(progressionOf(unwritten)).toBe('none');
	});

	it('leaves a manual level a plain param override, whatever the judgment', () => {
		const manual: ExerciseDefinition = {
			...RHYTHM_OFFBEATS,
			progression: 'manual',
			levels: [{ params: {} }, { params: { 'windows.perfectMs': 20 } }]
		};
		const base = resolvedParamsOf(manual, { exerciseLevel: 0, itemLevel: null });
		const tightened = resolvedParamsOf(manual, { exerciseLevel: 1, itemLevel: null });
		expect(tightened.windows).toEqual({
			...(base.windows as Record<string, unknown>),
			perfectMs: 20
		});
		expect(progressionOf(manual)).toBe('manual');
	});
});
