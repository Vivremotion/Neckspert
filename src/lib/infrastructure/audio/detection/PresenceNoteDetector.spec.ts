import { describe, expect, it } from 'vitest';
import type { NoteOnset, NoteRejection } from '$lib/application/ports';
import { FakeAttackDetector } from '$lib/testing/fakes';
import { WebAudioAttackDetector } from '../attacks/WebAudioAttackDetector';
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

	it('never reports several notes on a strum', () => {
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

describe('attack-aligned pitch', () => {
	it.each([44100, 48000, 96000])(
		'plays sixteenths at 150 bpm through both sensors at %i Hz',
		(rate) => {
			const midis = [40, 41, 42, 42, 43, 44, 55, 67, 60, 59, 64, 69, 76, 45, 46, 47];
			const signal = new Float32Array(Math.round(rate * 2.2));
			for (const [i, midi] of midis.entries()) {
				const samples = synthChordSignal([midi], rate, { durationS: 0.1 });
				const fade = rate * 0.005;
				const offset = Math.round((0.25 + i / 10) * rate);
				for (let j = 0; j < samples.length; j++)
					signal[offset + j] = samples[j] * Math.min(1, (samples.length - j) / fade);
			}
			const source = new FakeFrameSource(rate, signal);
			let now = 0;
			source.onFrame((frame) => {
				now = frame.frameTime + frame.samples.length / rate;
			});
			const detector = new PresenceNoteDetector(source, new WebAudioAttackDetector(source));
			const notes: NoteOnset[] = [];
			detector.onNote((note) => {
				expect(now - note.time).toBeLessThan(0.2);
				notes.push(note);
			});
			source.playUntil();
			expect(notes.map((n) => n.midi)).toEqual(midis);
		}
	);

	it.each([16000, 44100, 48000, 96000])(
		'separates adjacent low frets and repeated notes 100 ms apart at %i Hz',
		(rate) => {
			const frequencies = [82.407, 87.307, 92.499, 92.499, 82.407, 329.628];
			const start = 0.25;
			const signal = new Float32Array(rate * 1.25);
			for (const [i, hz] of frequencies.entries()) {
				const from = Math.round(rate * (start + i / 10));
				for (let j = 0; j < rate / 10; j++) {
					const t = j / rate;
					const phase = 2 * Math.PI * hz * t;
					signal[from + j] =
						(i === 3 ? 0.025 : 0.12) *
						Math.min(1, t / 0.002) *
						Math.exp(-4 * t) *
						(Math.sin(phase) + 1.4 * Math.sin(2 * phase) + 0.35 * Math.sin(3 * phase));
				}
			}
			const source = new FakeFrameSource(rate, signal);
			const attacks = new FakeAttackDetector();
			const detector = new PresenceNoteDetector(source, attacks);
			const notes: NoteOnset[] = [];
			const rejected: NoteRejection[] = [];
			detector.onNote((n) => notes.push(n));
			detector.onRejected((r) => rejected.push(r));
			for (let i = 0; i < frequencies.length; i++) {
				const time = start + i / 10;
				// A delayed attack notice can arrive when the next string already sounds.
				source.playUntil(time + 0.13);
				attacks.emit({ time, strength: 1 });
				source.playUntil(time + 0.18);
				expect(notes.at(-1)?.time).toBe(time);
			}
			source.playUntil();
			expect(notes.map((n) => n.midi)).toEqual([40, 41, 42, 42, 40, 64]);
			expect(rejected).toEqual([]);
		}
	);

	it('never rejects a note it has already reported', () => {
		const { source, attacks, notes, rejections } = setup([64]);
		source.playUntil(1.16);
		attacks.emit({ time: 1, strength: 1 });
		source.playUntil();
		expect(notes.map((n) => n.midi)).toEqual([64]);
		expect(rejections).toEqual([]);
	});

	it('does not turn a steady in-range hum or ten seconds of noise into notes even with attack notices', () => {
		const rate = 48000;
		let seed = 42;
		const samples = Float32Array.from({ length: rate * 12 }, (_, i) => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			const noise = (seed / 2 ** 32 - 0.5) * 0.1;
			return i < rate * 2 ? 0.12 * Math.sin((2 * Math.PI * 120 * i) / rate) + noise * 0.01 : noise;
		});
		const source = new FakeFrameSource(rate, samples);
		const attacks = new FakeAttackDetector();
		const detector = new PresenceNoteDetector(source, attacks);
		const notes: NoteOnset[] = [];
		detector.onNote((n) => notes.push(n));
		for (let i = 2; i < 120; i++) {
			const time = i / 10;
			source.playUntil(time + 0.08);
			attacks.emit({ time, strength: 1 });
		}
		source.playUntil();
		expect(notes).toEqual([]);
	});
});
