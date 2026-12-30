import { gridById, gridChanges, triadOf } from '../../grid';
import { chordTones } from '../../music/chord';
import { parseSpelledNote, pitchOfSpelled } from '../../music/spelling';
import type { PitchName } from '../../music/types';
import type { IndexContext, IndexDerivation } from '../index';
import type { PitchClassIndex } from './pitchClasses';

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

function changeOf(item: unknown) {
	if (!isObject(item) || typeof item.grid !== 'string' || typeof item.index !== 'number') {
		throw new Error('Expected a change { grid, index }');
	}
	const { grid, index } = item;
	const changes = gridChanges(gridById(grid));
	if (!Number.isInteger(index) || index < 0 || index >= changes.length) {
		throw new RangeError(`Invalid change index ${index} in grid "${grid}"`);
	}
	return { grid, index, symbol: changes[index].symbol };
}

export const MUSIC_DERIVATIONS = {
	'change-triad': {
		family: 'pitch-classes',
		reads: ['change'],
		index(item: unknown, _context: IndexContext): PitchClassIndex {
			const { symbol } = changeOf(item);
			return { pitches: chordTones(triadOf(symbol)).map((tone) => tone.pitch) };
		}
	},
	'change-material': {
		family: 'pitch-classes',
		reads: ['change'],
		index(item: unknown, { params }: IndexContext): PitchClassIndex {
			const { grid, index } = changeOf(item);
			const materials = Object.hasOwn(params, 'materials') && params.materials;
			const path = `materials.${grid}[${index}]`;
			const rows = isObject(materials) && Object.hasOwn(materials, grid) && materials[grid];
			const row = Array.isArray(rows) && Object.hasOwn(rows, index) && rows[index];
			if (!Array.isArray(row) || !row.length) throw new Error(`${path} must list note names`);
			const pitches: PitchName[] = [];
			for (let i = 0; i < row.length; i++) {
				const name = row[i];
				if (!Object.hasOwn(row, i) || typeof name !== 'string') {
					throw new Error(`${path}[${i}] must be a note name`);
				}
				try {
					pitches.push(pitchOfSpelled(parseSpelledNote(name)));
				} catch {
					throw new Error(`${path}[${i}] is not a note name: "${name}"`);
				}
			}
			return { pitches: [...new Set(pitches)] };
		}
	}
} satisfies Record<string, IndexDerivation>;
