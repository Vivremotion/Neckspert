import { describe, expect, it } from 'vitest';
import { registerGrid } from '../../grid';
import { MUSIC_DERIVATIONS } from './derivations';

const id = 'music-derivations-test';
const registered = registerGrid(
	{
		id,
		title: 'Returning harmony',
		beatsPerBar: 4,
		bars: 3,
		chords: [
			{ bar: 1, beat: 1, symbol: 'Fmaj7' },
			{ bar: 1, beat: 3, symbol: 'Fmaj7' },
			{ bar: 2, beat: 1, symbol: 'G7' },
			{ bar: 3, beat: 1, symbol: 'Fmaj7' }
		]
	},
	id
);

const params = {
	materials: {
		[id]: [
			['A', 'C', 'E'],
			['Bb', 'A#', 'D'],
			['F', 'G', 'A', 'C', 'D']
		]
	}
};

function read(
	name: keyof typeof MUSIC_DERIVATIONS,
	index: number,
	params: Record<string, unknown>
) {
	return MUSIC_DERIVATIONS[name].index({ grid: id, index }, { of: {}, params });
}

describe('pitch classes of a change', () => {
	it('registers its grid without an id conflict', () => {
		expect(registered).toBeNull();
	});

	it('resolves the triad or the material of this occurrence', () => {
		expect(read('change-triad', 0, params).pitches).toEqual(['F', 'A', 'C']);
		expect(read('change-triad', 1, params).pitches).toEqual(['G', 'B', 'D']);
		expect(read('change-material', 0, params).pitches).toEqual(['A', 'C', 'E']);
		expect(read('change-material', 1, params).pitches).toEqual(['A#', 'D']);
		expect(read('change-material', 2, params).pitches).toEqual(['F', 'G', 'A', 'C', 'D']);
		expect(params.materials[id][1]).toEqual(['Bb', 'A#', 'D']);
	});

	it('rejects missing material without falling back to the triad', () => {
		expect(() => read('change-material', 0, {})).toThrow(/materials/);
		expect(() => read('change-material', 0, Object.create(params))).toThrow(/materials/);
		expect(() => read('change-triad', 3, params)).toThrow(/3/);
		for (const materials of [
			null,
			Object.create(params.materials),
			{ [id]: { 0: ['C'] } },
			{ [id]: Array(1) }
		]) {
			expect(() => read('change-material', 0, { materials })).toThrow(/materials/);
		}
	});

	it('rejects malformed or unknown changes even if the material supplies a row', () => {
		for (const { index } of Object.values(MUSIC_DERIVATIONS)) {
			for (const item of [
				null,
				{},
				{ grid: id, index: '0' },
				{ grid: id, index: 0.5 },
				{ grid: id, index: -1 }
			]) {
				expect(() => index(item, { of: {}, params })).toThrow(/change|index/i);
			}
			expect(() =>
				index(
					{ grid: 'unknown', index: 0 },
					{ of: {}, params: { materials: { unknown: [['C']] } } }
				)
			).toThrow(/unknown/i);
		}
	});

	it('rejects an empty or misspelled row', () => {
		for (const row of [[], ['H']]) {
			expect
				.soft(() => read('change-material', 0, { materials: { [id]: [row] } }))
				.toThrow(/materials/);
		}
	});

	it('identifies missing or non-string notes by their position', () => {
		for (const row of [Array(2).fill('C', 0, 1), ['C', ['D']], ['C', 'H']]) {
			expect
				.soft(() => read('change-material', 0, { materials: { [id]: [row] } }))
				.toThrow(`materials.${id}[0][1]`);
		}
	});
});
