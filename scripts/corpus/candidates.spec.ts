import { describe, expect, it } from 'vitest';
import type { TakeEvent } from './loadTake';
import { productionCandidates, wideCandidates } from './candidates';

/**
 * A banc-style event: numeric root string on the A-string family, and a played shape whose
 * `frets` do not occur in the close-voicing universe (the corpus records the frets as played,
 * not as close-voicing positions) — the occurrence search used to throw on it.
 */
function bancEvent(index = 0): TakeEvent {
	return {
		index,
		kind: 'chord',
		voicing: {
			chord: 'A',
			root: 'A',
			quality: 'major',
			rootString: 5,
			frets: [12, 12, 11],
			midi: [52, 57, 61]
		},
		note: null,
		previous: null,
		ringing: 'none',
		beat: 4,
		timeSec: 280,
		ok: true
	};
}

describe('candidates of a banc voicing outside the close-voicing universe', () => {
	it('builds the expected candidate from the recorded midi and frets instead of throwing', () => {
		const candidates = productionCandidates(bancEvent(), null);
		const expected = candidates.find((candidate) => candidate.kind === 'expected');
		expect(expected).toBeDefined();
		expect(expected!.id).toBe('12,12,11');
		expect(expected!.notes.map((note) => note.midi)).toEqual([52, 57, 61]);
	});

	it('never offers the chord still ringing, in the direct fallback too', () => {
		const previous = bancEvent(-1);
		previous.voicing = {
			chord: 'D',
			root: 'D',
			quality: 'major',
			rootString: 5,
			frets: [10, 10, 10],
			midi: [55, 60, 64]
		};
		const candidates = productionCandidates(bancEvent(), previous.voicing);
		expect(candidates.map((candidate) => candidate.id)).not.toContain('10,10,10');
		expect(candidates.some((candidate) => candidate.kind === 'expected')).toBe(true);
	});

	it('builds the wide universe without throwing either', () => {
		const candidates = wideCandidates(bancEvent(), null);
		expect(candidates.some((candidate) => candidate.kind === 'expected')).toBe(true);
		expect(candidates.filter((candidate) => candidate.kind === 'other').length).toBeGreaterThan(0);
	});

	it('resolves a low-E-family banc voicing (root string 6) through the occurrence search', () => {
		const event = bancEvent();
		event.voicing = {
			chord: 'Gm',
			root: 'G',
			quality: 'minor',
			rootString: 6,
			frets: [3, 1, 0],
			midi: [43, 46, 50]
		};
		const candidates = productionCandidates(event, null);
		const expected = candidates.find((candidate) => candidate.kind === 'expected');
		expect(expected?.id).toBe('3,1,0');
		// The close-voicing universe still yields the other inversions and octaves around it.
		expect(candidates.length).toBeGreaterThan(1);
	});
});

describe('the recorded previous voicing of an event', () => {
	it('adds previous-chord candidates to the wide universe only when the event records one', () => {
		// An ancrer-style chord: the corpus records `previous: null` even though a root is
		// ringing — the wide universe must not grow phantom previous candidates from a
		// recomputed chain of events.
		const event = bancEvent();
		expect(
			wideCandidates(event, null).filter((candidate) => candidate.kind === 'previous')
		).toHaveLength(0);
		// A recorded previous voicing is offered as such, in the wide universe only — at every
		// close-voicing occurrence of it, never in the production universe.
		const recorded = {
			chord: 'G',
			root: 'G',
			quality: 'major' as const,
			rootString: 'E',
			frets: [4, 3, 3],
			midi: [59, 62, 67]
		};
		const wide = wideCandidates(event, recorded);
		expect(wide.filter((candidate) => candidate.kind === 'previous').map((c) => c.id)).toContain(
			'4,3,3'
		);
		expect(productionCandidates(event, recorded).map((candidate) => candidate.id)).not.toContain(
			'4,3,3'
		);
	});
});
