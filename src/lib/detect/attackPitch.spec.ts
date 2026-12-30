import { expect, it } from 'vitest';
import { AttackPitchReader, type AttackPitch } from './attackPitch';

const rate = 48000;
function reader() {
	const output: AttackPitch[] = [];
	const tracker = new AttackPitchReader(rate, (p) => output.push(p));
	return { output, tracker };
}

it('reads pending attacks before a large audio block evicts them, ignoring duplicate notices', () => {
	const { tracker, output } = reader();
	const signal = Float32Array.from({ length: rate }, (_, i) =>
		i < rate * 0.1 ? 0 : Math.sin((2 * Math.PI * 110 * i) / rate)
	);
	tracker.attack(0.1);
	tracker.attack(0.1);
	tracker.push(signal, 0);
	expect(output).toHaveLength(1);
	expect(output[0].frequencyHz).toBeCloseTo(110, 0);
});

it('does not pair a pending attack with audio after a gap', () => {
	const { tracker, output } = reader();
	tracker.push(new Float32Array(512), 0);
	tracker.attack(0.01);
	tracker.push(new Float32Array(rate / 10), 1);
	expect(output).toEqual([]);
});

it('keeps the octave with a weak fundamental and a dominant second harmonic', () => {
	const { tracker, output } = reader();
	const signal = Float32Array.from({ length: rate * 0.2 }, (_, i) => {
		const t = i / rate - 0.1;
		const phase = 2 * Math.PI * 110 * t;
		return t < 0
			? 0
			: 0.15 * Math.sin(phase) + 0.8 * Math.sin(phase * 2) + 0.07 * Math.sin(phase * 3);
	});
	tracker.push(signal, 0);
	tracker.attack(0.1);
	expect(output[0].frequencyHz).toBeCloseTo(110, 0);
});

it.each([44100, 48000, 96000])(
	'recovers pitch after a burst within the original deadline at %i Hz',
	(sampleRate) => {
		const output: AttackPitch[] = [];
		const tracker = new AttackPitchReader(sampleRate, (reading) => output.push(reading));
		let seed = 12;
		const samples = Float32Array.from({ length: Math.ceil(sampleRate * 0.185) + 1 }, (_, i) => {
			const t = i / sampleRate - 0.1;
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			const transient = t < 0.035 ? seed / 2 ** 32 - 0.5 : 0;
			return t < 0 ? 0 : transient + 0.1 * Math.sin(2 * Math.PI * 370 * t);
		});
		tracker.attack(0.1);
		tracker.push(samples, 0);
		expect(output).toHaveLength(1);
		expect(output[0].frequencyHz).toBeCloseTo(370, 0);
		expect(output[0].time).toBe(0.1);
	}
);

it('ignores a transient over a decaying voice and accepts a fresh attack on the same note', () => {
	const { tracker, output } = reader();
	let seed = 17;
	const samples = Float32Array.from({ length: rate }, (_, i) => {
		const t = i / rate;
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		const click = t >= 0.4 && t < 0.435 ? seed / 2 ** 32 - 0.5 : 0;
		const age = t - (t >= 0.7 ? 0.7 : 0.1);
		return age < 0 ? 0 : click + 0.4 * Math.exp(-5 * age) * Math.sin(2 * Math.PI * 440 * age);
	});
	for (const time of [0.1, 0.4, 0.7]) tracker.attack(time);
	tracker.push(samples, 0);
	expect(output.map((p) => Math.round(p.frequencyHz))).toEqual([440, 0, 440]);
});
