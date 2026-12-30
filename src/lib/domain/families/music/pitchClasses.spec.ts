import { describe, expect, it } from 'vitest';
import { pitchClasses } from './pitchClasses';

describe('pitch classes', () => {
	const f = pitchClasses;
	const members = f.members({ pitches: ['F', 'A', 'C'] });

	it('recognises the class and preserves the played octave', () => {
		for (const midi of [57, 69]) {
			expect(f.recognise(members, { midi })?.id).toBe('A');
			expect(f.answer({ midi })).toEqual({ midi });
		}
		expect(f.recognise(members, { midi: 64 })).toBeNull();
		expect(f.named({ midi: 64 })?.id).toBe('E');
		expect(f.heard({ pitches: ['F'] }, { midi: 64 })).toBeNull();
		expect(f.heard({ pitches: ['E', 'F'] }, { midi: 64 })?.id).toBe('E');
		expect(f.confusion({ pitches: ['F'] }, members, { midi: 64 })).toBeNull();
	});

	it('lists each canonical class once in first appearance order', () => {
		const index = { pitches: ['F', 'A', 'F', 'C'] } as const;
		expect(f.indexProblem(index)).toBeNull();
		expect(f.members(index).map((member) => member.id)).toEqual(['F', 'A', 'C']);
		expect(f.member('F#')).toEqual({ id: 'F#' });
		expect(f.member('Gb')).toBeNull();
	});

	it('rejects holes in the pitch list', () => {
		const index = { pitches: Array(1) };
		expect(f.indexProblem(index)).not.toBeNull();
	});

	it('admits no member on a malformed index', () => {
		for (const index of [null, {}, { pitches: [] }, { pitches: ['H'] }, { pitches: Array(1) }]) {
			expect(f.members(index as never)).toEqual([]);
		}
	});

	it('never matches an unreadable payload to a missing pitch', () => {
		expect(f.recognise(f.members({ pitches: Array(1) }), null)).toBeNull();
	});

	it('accepts both ends of the MIDI range', () => {
		expect(f.named({ midi: 0 })?.id).toBe('C');
		expect(f.named({ midi: 127 })?.id).toBe('G');
	});

	it('refuses an empty or malformed index and unreadable payloads', () => {
		for (const index of [null, {}, { pitches: 'A' }, { pitches: [] }, { pitches: ['H'] }]) {
			expect(f.indexProblem(index)).not.toBeNull();
		}
		for (const payload of [
			null,
			{},
			{ midi: '57' },
			{ midi: NaN },
			{ midi: 60.5 },
			{ midi: -1 },
			{ midi: 128 }
		]) {
			expect(f.answer(payload)).toBeNull();
			expect(f.named(payload)).toBeNull();
			expect(f.recognise(members, payload)).toBeNull();
		}
	});
});
