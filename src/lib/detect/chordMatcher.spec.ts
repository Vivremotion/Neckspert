import { describe, expect, it } from 'vitest';
import { createChordMatcher, type ChordDecision, type ChordMatcherCandidate } from './chordMatcher';
import { createNoteTracker, type PresenceEvent } from './noteTracker';
import { synthChordSignal } from '$lib/infrastructure/audio/chords/testing/synthChord';

const RATE = 48000;

/** Runs a synthetic signal through the noteTracker and feeds every presence frame to the matcher. */
function decisionsFor(
	signal: Float32Array,
	candidates: ChordMatcherCandidate[],
	params: Parameters<typeof createChordMatcher>[0] = {}
) {
	const tracker = createNoteTracker({ sampleRate: RATE, presence: true });
	const matcher = createChordMatcher(params);
	matcher.candidates = candidates;
	const decisions: ChordDecision[] = [];
	matcher.on('decision', (d) => decisions.push(d));
	tracker.on('presence', (frame) => matcher.push(frame));
	const block = 2048;
	for (let start = 0; start < signal.length; start += block) {
		tracker.push(signal.subarray(start, Math.min(start + block, signal.length)), start / RATE);
	}
	return decisions;
}

const D_MAJOR = { id: 'D', midis: [57, 62, 66] }; // A3 D4 F#4
const A_MAJOR = { id: 'A', midis: [57, 61, 64] };
const F_SHARP_MINOR = { id: 'F#m', midis: [54, 57, 61] };

describe('chordMatcher', () => {
	it('decides the played chord among candidates', () => {
		const decisions = decisionsFor(synthChordSignal([57, 62, 66], RATE, { durationS: 1.2 }), [
			D_MAJOR,
			A_MAJOR,
			F_SHARP_MINOR
		]);
		const last = decisions[decisions.length - 1];
		expect(last.decided).toBe('D');
		const scores = Object.fromEntries(last.scores.map((s) => [s.id, s.score]));
		expect(scores.D).toBeGreaterThan(scores.A);
		expect(scores.D).toBeGreaterThan(scores['F#m']);
	});

	it('decides nothing on pure noise', () => {
		const decisions = decisionsFor(synthChordSignal([], RATE, { durationS: 1 }), [
			D_MAJOR,
			A_MAJOR
		]);
		for (const d of decisions) expect(d.decided).toBeNull();
	});

	it('still decides a power chord whose fifth is crushed (explained as the root partial)', () => {
		// A2 + E3: E3's fundamental is A2's third partial, so it is never `present` — but its
		// contrastDb stays high, which is what the graded note score reads.
		const decisions = decisionsFor(synthChordSignal([45, 52], RATE, { durationS: 1.2 }), [
			{ id: 'A5', midis: [45, 52] },
			{ id: 'A', midis: [45, 49, 52] },
			{ id: 'E', midis: [40, 47, 52] }
		]);
		const last = decisions[decisions.length - 1];
		expect(last.decided).toBe('A5');
	});

	it('decides nothing when two candidates score within the margin', () => {
		// D with and without its octave: the octave is present as a partial, so both score 1.
		const decisions = decisionsFor(
			synthChordSignal([57, 62, 66], RATE, { durationS: 1.2 }),
			[D_MAJOR, { id: 'D+oct', midis: [57, 62, 66, 69] }],
			{ margin: 0.9 }
		);
		const last = decisions[decisions.length - 1];
		expect(last.decided).toBeNull();
		expect(last.scores[0].score).toBeGreaterThan(0.99);
	});

	it('computes the margin between groups, so voicings of one chord do not block each other', () => {
		// Two voicings of the played chord both score 1: the decision must still fire.
		const decisions = decisionsFor(synthChordSignal([57, 62, 66], RATE, { durationS: 1.2 }), [
			{ id: 'D#0', midis: [57, 62, 66], group: 'D' },
			{ id: 'D#1', midis: [62, 66, 69], group: 'D' },
			{ id: 'A', midis: [57, 61, 64], group: 'A' }
		]);
		const last = decisions[decisions.length - 1];
		expect(last.decidedGroup).toBe('D');
		expect(['D#0', 'D#1']).toContain(last.decided);
	});

	it('exposes a per-note graded score for each candidate', () => {
		const decisions = decisionsFor(synthChordSignal([57, 62, 66], RATE, { durationS: 1.2 }), [
			D_MAJOR,
			A_MAJOR
		]);
		const last = decisions[decisions.length - 1];
		const d = last.scores.find((s) => s.id === 'D')!;
		expect(d.notes).toHaveLength(3);
		for (const n of d.notes) {
			expect(n.score).toBeGreaterThan(0.5);
			expect(n.present).toBe(true);
		}
		// A major's third (61) was never played: its note score must be far below D's notes.
		const a = last.scores.find((s) => s.id === 'A')!;
		const third = a.notes.find((n) => n.midi === 61)!;
		expect(third.score).toBeLessThan(0.3);
	});
});
