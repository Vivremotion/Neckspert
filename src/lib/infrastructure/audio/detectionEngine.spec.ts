import { PresenceChordVerifier } from './chords/PresenceChordVerifier';
import { expect, it } from 'vitest';
import { AttackTracker, AttackPitchReader, createChordMatcher, createNoteTracker } from 'soneme';
import type { AttackEvent, NoteOnset, NoteRejection } from '$lib/application/ports';
import {
	detectionEngine,
	localEngine,
	sonemeEngine,
	type DetectionEngine
} from './detectionEngine';
import { PresenceNoteDetector } from './detection/PresenceNoteDetector';
import { WebAudioAttackDetector } from './attacks/WebAudioAttackDetector';
import { FakeFrameSource } from './chords/testing/frames';
import { synthChordSignal } from './chords/testing/synthChord';
import { REFERENCE_ATTACK_CONFIG, pairedDelay } from './calibration';

it('selects one implementation for all four components', () => {
	if (import.meta.env.VITE_DETECTION_ENGINE === 'local') expect(detectionEngine).toBe(localEngine);
	else
		expect(detectionEngine).toEqual({
			AttackTracker,
			AttackPitchReader,
			createChordMatcher,
			createNoteTracker
		});
});

function listen(engine: DetectionEngine, samples: Float32Array, rate: number, reference = false) {
	const source = new FakeFrameSource(rate, samples);
	const sensor = new WebAudioAttackDetector(source, {
		engine,
		config: reference ? REFERENCE_ATTACK_CONFIG : undefined
	});
	const detector = new PresenceNoteDetector(source, sensor, engine);
	const notes: NoteOnset[] = [],
		rejected: NoteRejection[] = [],
		attacks: AttackEvent[] = [];
	sensor.onAttack((a) => attacks.push(a));
	detector.onNote((n) => notes.push(n));
	detector.onRejected((r) => rejected.push(r));
	source.playUntil();
	return { notes, rejected, attacks };
}

it.each([44100, 48000])(
	'preserves repeated notes, the upper limit and reference clock at %i Hz',
	(rate) => {
		const samples = new Float32Array(rate * 4);
		const keys = [40, 40, 83, 84, 85, 88];
		keys.forEach((key, i) =>
			samples.set(
				synthChordSignal([key], rate, { durationS: 0.35 }).map(
					(x, j, a) => x * Math.min(1, (a.length - j) / (0.025 * rate))
				),
				Math.round((0.25 + i * 0.55) * rate)
			)
		);
		const result = listen(sonemeEngine, samples, rate);
		expect(result).toEqual(listen(localEngine, samples, rate));
		expect(result.notes.map((n) => n.midi)).toEqual([40, 40, 83, 84]);
		expect(result.rejected.map((r) => r.reason)).toEqual(['out-of-range', 'out-of-range']);
		const delayed = new Float32Array(samples.length);
		const offset = Math.round(0.03 * rate);
		delayed.set(samples.subarray(0, -offset), offset);
		const ref = listen(sonemeEngine, delayed, rate, true);
		expect(ref.attacks).toEqual(listen(localEngine, delayed, rate, true).attacks);
		const alignment = pairedDelay(
			ref.attacks.map((a) => a.time),
			result.attacks.map((a) => a.time),
			0.01
		);
		expect(alignment?.pairs).toBe(keys.length);
		expect(alignment?.ms).toBeCloseTo(30, 0);
	}
);

it('preserves silence, hum and noise behavior through the actual attack path', () => {
	let seed = 123;
	const rate = 48000;
	const signal = Float32Array.from({ length: rate * 12 }, (_, i) => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		if (i < rate) return 0.1 * Math.sin((2 * Math.PI * 120 * i) / rate);
		if (i < 2 * rate) return 0;
		return (seed / 2 ** 32 - 0.5) * 0.05;
	});
	const result = listen(sonemeEngine, signal, rate);
	expect(result).toEqual(listen(localEngine, signal, rate));
	expect(result.notes).toEqual([]);
});

it.each([16000, 44100, 48000])(
	'keeps the original chord pooling clock with 512-sample blocks at %i Hz',
	(rate) => {
		function timestamps(engine: DetectionEngine) {
			const times: number[] = [];
			const source = new FakeFrameSource(rate, new Float32Array(rate));
			new PresenceChordVerifier(source, new WebAudioAttackDetector(source, { engine }), {
				engine: {
					...engine,
					createChordMatcher(params) {
						const matcher = engine.createChordMatcher(params);
						matcher.on('decision', (decision) => times.push(decision.time));
						return matcher;
					}
				}
			});
			source.playUntil();
			return times;
		}
		const times = timestamps(sonemeEngine);
		expect(times.length).toBeGreaterThan(30);
		expect(times).toEqual(timestamps(localEngine));
	}
);
