import { describe, expect, it } from 'vitest';
import {
	parsePhraseAnnotations,
	type PhraseAnnotationFile,
	type PhraseTakeAnnotation
} from './phraseAnnotations';

const VALID_TAKE: PhraseTakeAnnotation = {
	id: 'take-001',
	wav: 'take-001.wav',
	tempoBpm: 100,
	grid: {
		beatsPerBar: 4,
		bars: 1,
		chords: [
			{ bar: 1, beat: 1, symbol: 'Dm7' },
			{ bar: 1, beat: 2, symbol: 'G7' }
		]
	},
	latencyMs: 25,
	origin: 'annotated-by-author',
	clicks: [
		{ timeSec: 0.0, beat: 1 },
		{ timeSec: 0.6, beat: 2 },
		{ timeSec: 1.2, beat: 3 },
		{ timeSec: 1.8, beat: 4 }
	],
	attacks: [
		{ timeSec: 0.1, midi: 65, rangeIndex: 0 },
		{ timeSec: 0.7, midi: 71, rangeIndex: 1 },
		{ timeSec: 1.3, midi: 67, rangeIndex: 1, ambiguous: true }
	]
};

function validFile(): PhraseAnnotationFile {
	return JSON.parse(JSON.stringify({ version: 1, takes: [VALID_TAKE] })) as PhraseAnnotationFile;
}

describe('parsePhraseAnnotations', () => {
	it('accepts a valid annotation file', () => {
		const result = parsePhraseAnnotations(validFile());
		expect(result.takes).toHaveLength(1);
		expect(result.takes[0].id).toBe('take-001');
	});

	it('rejects an unknown version', () => {
		expect(() => parsePhraseAnnotations({ version: 2, takes: [] })).toThrow(/version/);
	});

	it('rejects a missing version', () => {
		expect(() => parsePhraseAnnotations({ takes: [] })).toThrow(/version/);
	});

	it('rejects a take without id', () => {
		const file = validFile();
		delete (file.takes[0] as Record<string, unknown>).id;
		expect(() => parsePhraseAnnotations(file)).toThrow(/id/);
	});

	it('rejects a take without wav', () => {
		const file = validFile();
		delete (file.takes[0] as Record<string, unknown>).wav;
		expect(() => parsePhraseAnnotations(file)).toThrow(/wav/);
	});

	it('rejects a non-positive tempo', () => {
		const file = validFile();
		file.takes[0].tempoBpm = 0;
		expect(() => parsePhraseAnnotations(file)).toThrow(/tempo/);
	});

	it('rejects a negative latency', () => {
		const file = validFile();
		file.takes[0].latencyMs = -1;
		expect(() => parsePhraseAnnotations(file)).toThrow(/latency/);
	});

	it('rejects a take without origin', () => {
		const file = validFile();
		delete (file.takes[0] as Record<string, unknown>).origin;
		expect(() => parsePhraseAnnotations(file)).toThrow(/origin/);
	});

	it('rejects an attack with a negative time', () => {
		const file = validFile();
		file.takes[0].attacks[0].timeSec = -0.5;
		expect(() => parsePhraseAnnotations(file)).toThrow(/timeSec/);
	});

	it('rejects an attack with a negative rangeIndex', () => {
		const file = validFile();
		file.takes[0].attacks[0].rangeIndex = -1;
		expect(() => parsePhraseAnnotations(file)).toThrow(/rangeIndex/);
	});

	it('rejects an attack with a non-integer rangeIndex', () => {
		const file = validFile();
		file.takes[0].attacks[0].rangeIndex = 0.5;
		expect(() => parsePhraseAnnotations(file)).toThrow(/rangeIndex/);
	});

	it('rejects an attack with a rangeIndex beyond the grid changes', () => {
		const file = validFile();
		file.takes[0].attacks[0].rangeIndex = 5;
		expect(() => parsePhraseAnnotations(file)).toThrow(/rangeIndex/);
	});

	it('rejects attacks not sorted by time', () => {
		const file = validFile();
		file.takes[0].attacks = [
			{ timeSec: 0.7, midi: 71, rangeIndex: 1 },
			{ timeSec: 0.1, midi: 65, rangeIndex: 0 }
		];
		expect(() => parsePhraseAnnotations(file)).toThrow(/sorted|order/);
	});

	it('rejects a grid whose first chord is not on bar 1 beat 1', () => {
		const file = validFile();
		file.takes[0].grid.chords[0] = { bar: 1, beat: 2, symbol: 'Dm7' };
		expect(() => parsePhraseAnnotations(file)).toThrow(/bar 1.*beat 1|first chord/);
	});

	it('rejects a grid with chords out of order', () => {
		const file = validFile();
		file.takes[0].grid.chords = [
			{ bar: 1, beat: 1, symbol: 'Dm7' },
			{ bar: 1, beat: 1, symbol: 'G7' }
		];
		expect(() => parsePhraseAnnotations(file)).toThrow(/order|after/);
	});

	it('rejects a click with a negative time', () => {
		const file = validFile();
		file.takes[0].clicks[0].timeSec = -1;
		expect(() => parsePhraseAnnotations(file)).toThrow(/timeSec/);
	});

	it('accepts an attack with null midi (pitch unknown)', () => {
		const file = validFile();
		file.takes[0].attacks[0].midi = null;
		const result = parsePhraseAnnotations(file);
		expect(result.takes[0].attacks[0].midi).toBeNull();
	});

	it('accepts an empty clicks array', () => {
		const file = validFile();
		file.takes[0].clicks = [];
		const result = parsePhraseAnnotations(file);
		expect(result.takes[0].clicks).toHaveLength(0);
	});

	it('accepts an empty attacks array (silent take)', () => {
		const file = validFile();
		file.takes[0].attacks = [];
		const result = parsePhraseAnnotations(file);
		expect(result.takes[0].attacks).toHaveLength(0);
	});

	it('rejects duplicate take ids', () => {
		const file = validFile();
		file.takes.push({ ...VALID_TAKE });
		expect(() => parsePhraseAnnotations(file)).toThrow(/duplicate|already/);
	});
});
