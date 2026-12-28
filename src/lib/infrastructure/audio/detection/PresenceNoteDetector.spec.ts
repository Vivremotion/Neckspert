import { describe, expect, it } from 'vitest';
import type { NoteOnset, NoteRejection } from '$lib/application/ports';
import { FakeAttackDetector } from '$lib/testing/fakes';
import { ATTACK_NOTICE_S } from '../chords/constants';
import { PresenceNoteDetector } from './PresenceNoteDetector';
import { FakeFrameSource } from '../chords/testing/frames';
import { synthChordSignal } from '../chords/testing/synthChord';

const A3 = 57;

function setup(midis: number[]) {
	const signal = synthChordSignal(midis, 48000, { durationS: 2.5, attackS: 1.0 });
	const source = new FakeFrameSource(48000, signal);
	const attacks = new FakeAttackDetector();
	const detector = new PresenceNoteDetector(source, attacks);
	const notes: NoteOnset[] = [];
	const rejections: NoteRejection[] = [];
	detector.onNote((n) => notes.push(n));
	detector.onRejected((r) => rejections.push(r));
	return { source, attacks, detector, notes, rejections };
}

describe('PresenceNoteDetector', () => {
	it('tells a played note with its midi and frequency, near its attack', () => {
		const { source, attacks, notes } = setup([A3]);
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		const on = notes.find((n) => n.midi === A3);
		expect(on).toBeDefined();
		expect(Math.abs(on!.time - 1.0)).toBeLessThan(0.4);
		expect(Math.abs(on!.frequencyHz - 220)).toBeLessThan(12); // within ~2 bins
		expect(on!.clarity).toBeGreaterThan(0);
	});

	it('tells a pitchless attack as rejected no-pitch once its window passed without a note', () => {
		// Noise only, one attack told: no note comes out of it.
		const { source, attacks, notes, rejections } = setup([]);
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		expect(notes).toEqual([]);
		expect(rejections.some((r) => Math.abs(r.time - 1.003) < 0.05 && r.reason === 'no-pitch')).toBe(
			true
		);
	});

	it('tells a note even when no attack was told (legato, slide: heard without an attack)', () => {
		const { source, notes, rejections } = setup([A3]);
		source.playUntil();
		expect(notes.some((n) => n.midi === A3)).toBe(true);
		expect(rejections).toEqual([]);
	});
});
