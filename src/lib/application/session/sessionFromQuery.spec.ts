import { describe, expect, it } from 'vitest';
import { sessionFromQuery, sessionLevelFromQuery } from './sessionFromQuery';

const read = (search: string) => sessionFromQuery(new URLSearchParams(search));
const level = (search: string) => sessionLevelFromQuery(new URLSearchParams(search));

describe('sessionFromQuery', () => {
	it('reads a routine, played freely with free=1', () => {
		expect(read('?routine=notes')).toEqual({ routine: 'notes' });
		expect(read('?routine=chords-zone')).toEqual({ routine: 'chords-zone' });
		expect(read('?routine=notes&free=1')).toEqual({ routine: 'notes', free: true });
		expect(read('?routine=notes&free=0')).toEqual({ routine: 'notes' });
	});

	it('reads an exercise played alone, any a file defines', () => {
		expect(read('?exercise=rhythm-offbeats')).toEqual({ exercise: 'rhythm-offbeats' });
		expect(read('?exercise=locate-note-string')).toEqual({ exercise: 'locate-note-string' });
		expect(read('?exercise=grid-reading')).toEqual({ exercise: 'grid-reading' });
	});

	it('reads one meaning of an address naming both: its routine, never the exercise instead', () => {
		expect(read('?routine=notes&exercise=rhythm-offbeats')).toEqual({ routine: 'notes' });
		expect(read('?routine=kazoo&exercise=rhythm-offbeats')).toBeNull();
	});

	it('finds nothing without a routine or an exercise, for an id no file defines, or by kind', () => {
		for (const search of [
			'',
			'?free=1',
			'?routine=',
			'?routine=kazoo',
			'?exercise=nope',
			'?exercise=',
			'?kind=learn',
			'?kind=free',
			'?kind=exercise&exercise=nope'
		]) {
			expect(read(search)).toBeNull();
		}
	});
});

describe('sessionLevelFromQuery', () => {
	it('is null when the address names no level', () => {
		expect(level('?exercise=grid-reading')).toBeNull();
		expect(level('?routine=notes')).toBeNull();
		expect(level('')).toBeNull();
	});

	it('reads a level counted from 1', () => {
		expect(level('?exercise=grid-reading&level=1')).toBe(1);
		expect(level('?exercise=grid-reading&level=2')).toBe(2);
		expect(level('?exercise=grid-reading&level=10')).toBe(10);
	});

	it('refuses a level written but not a plain positive integer', () => {
		for (const search of [
			'?exercise=grid-reading&level=abc',
			'?exercise=grid-reading&level=',
			'?exercise=grid-reading&level=0',
			'?exercise=grid-reading&level=-1',
			'?exercise=grid-reading&level=1.5',
			'?exercise=grid-reading&level=2.0',
			'?exercise=grid-reading&level=0x10',
			'?exercise=grid-reading&level=1e2',
			'?exercise=grid-reading&level=+2',
			'?exercise=grid-reading&level=%202',
			'?exercise=grid-reading&level=NaN',
			'?exercise=grid-reading&level=Infinity',
			`?exercise=grid-reading&level=${'9'.repeat(400)}`
		]) {
			expect(() => level(search), search).toThrow();
		}
	});

	it('reads only digits, so no form is reinterpreted', () => {
		expect(level('?exercise=grid-reading&level=02')).toBe(2);
		expect(() => level('?exercise=grid-reading&level=0x2')).toThrow();
		expect(() => level('?exercise=grid-reading&level=2e0')).toThrow();
	});
});
