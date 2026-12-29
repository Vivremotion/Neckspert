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
		// Calibration contract: a note takes its attack's time (notes pair with attacks within 30 ms).
		expect(on!.time).toBeCloseTo(1.003, 3);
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

	it('tells one note per attack, the strongest, when a transient turns several notes on', () => {
		// A chord strum turns many notes on at once; the note sensor must tell one per attack.
		const { source, attacks, notes } = setup([57, 64, 69]); // A major: several notes ring together
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		const atAttack = notes.filter((n) => Math.abs(n.time - 1.003) < 0.01);
		expect(atAttack.length).toBeLessThanOrEqual(1);
	});

	it('tells nothing when no attack was told, even with a note ringing', () => {
		const { source, notes, rejections } = setup([A3]);
		source.playUntil();
		expect(notes).toEqual([]);
		expect(rejections).toEqual([]);
	});

	it('does not tell a constant background (mains hum) as played, even with an attack told', () => {
		// 50 Hz hum + harmonics at 100/150/200/250 Hz land on note frequencies; the tracker hears
		// them from the start. With no attack told, nothing may be told; an attack told for no
		// played note comes out as a rejection, never as a note.
		const rate = 48000;
		const n = 3 * rate;
		const hum = new Float32Array(n);
		for (let i = 0; i < n; i++) {
			const t = i / rate;
			hum[i] =
				0.2 * Math.sin(2 * Math.PI * 50 * t) +
				0.1 * Math.sin(2 * Math.PI * 100 * t) +
				0.06 * Math.sin(2 * Math.PI * 150 * t) +
				0.04 * Math.sin(2 * Math.PI * 200 * t) +
				0.02 * Math.sin(2 * Math.PI * 250 * t);
		}
		const source = new FakeFrameSource(rate, hum);
		const attacks = new FakeAttackDetector();
		const detector = new PresenceNoteDetector(source, attacks);
		const notes: NoteOnset[] = [];
		const rejections: NoteRejection[] = [];
		detector.onNote((x) => notes.push(x));
		detector.onRejected((x) => rejections.push(x));
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		expect(notes).toEqual([]);
		expect(rejections.some((r) => r.reason === 'no-pitch')).toBe(true);
	});
});
