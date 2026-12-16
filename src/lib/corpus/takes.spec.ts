import { describe, expect, it } from 'vitest';
import { readWav } from '../infrastructure/audio/chords/testing/wav';
import { COUNT_IN_BEATS, corpusEvents, encodeWav, planTake, takeKey } from './takes';
import { parseTriad, voicingsOf } from './triads';

describe('planTake ancrer', () => {
	it('plays the root on an even beat, then the chord 2 beats later, for each shape', () => {
		const plan = planTake('ancrer', { triad: parseTriad('A') });
		const shapes = voicingsOf(parseTriad('A'));
		expect(plan.events.map((e) => [e.kind, e.beat])).toEqual(
			shapes.flatMap((_, i) => [
				['root', i * 4],
				['chord', i * 4 + 2]
			])
		);
	});

	it('keeps the previous shape ringing under each root, and the root under the chord', () => {
		const plan = planTake('ancrer', { triad: parseTriad('A') });
		const roots = plan.events.filter((e) => e.kind === 'root');
		const chords = plan.events.filter((e) => e.kind === 'chord');
		expect(roots.map((e) => e.ringing)).toEqual(['none', ...roots.slice(1).map(() => 'chord')]);
		expect(roots.map((e) => e.previous)).toEqual([
			null,
			...voicingsOf(parseTriad('A')).slice(0, -1)
		]);
		expect(chords.map((e) => e.ringing)).toEqual(roots.map(() => 'root'));
	});
});

describe('planTake relier', () => {
	it('climbs the shapes then goes back down without repeating the top', () => {
		const plan = planTake('relier', { triad: parseTriad('A') });
		const shapes = voicingsOf(parseTriad('A'));
		expect(plan.events.map((e) => e.voicing)).toEqual([
			...shapes,
			...shapes.slice(0, -1).reverse()
		]);
	});

	it('plays one chord per bar, with the previous chord ringing (none only for the first)', () => {
		const plan = planTake('relier', { triad: parseTriad('A') });
		const shapes = voicingsOf(parseTriad('A'));
		const events = plan.events;
		expect(events.map((e) => e.kind)).toEqual(events.map(() => 'chord'));
		expect(events.map((e) => e.beat)).toEqual(events.map((_, i) => i * 4));
		expect(events.map((e) => e.previous)).toEqual([
			null,
			...[...shapes, ...shapes.slice(0, -1).reverse()].slice(0, -1)
		]);
		expect(events.map((e) => e.ringing)).toEqual(['none', ...events.slice(1).map(() => 'chord')]);
	});
});

describe('corpusEvents', () => {
	it('schedules each event after the count-in and marks it ok', () => {
		const plan = planTake('relier', { triad: parseTriad('A') });
		const events = corpusEvents(plan, 0.5, 0.4);
		expect(events.length).toBe(plan.events.length);
		events.forEach((event, i) => {
			expect(event.beat).toBe(COUNT_IN_BEATS + plan.events[i].beat);
			expect(event.timeSec).toBeCloseTo(0.5 + event.beat * 0.4);
			expect(event.ok).toBe(true);
			expect(event.index).toBe(i);
		});
	});
});

describe('takeKey', () => {
	it('joins the script, subject, style and input', () => {
		expect(takeKey('ancrer', 'A', 'plaque', 'di')).toBe('ancrer_A_plaque_di');
	});
});

describe('encodeWav', () => {
	it('writes a 16-bit PCM mono RIFF header that readWav can parse back', () => {
		const samples = Float32Array.from([0, 0.5, -0.5, 1]);
		const bytes = new Uint8Array(encodeWav(samples, 44100));
		expect(bytes.length).toBe(44 + 2 * samples.length);
		const parsed = readWav(bytes);
		expect(parsed.sampleRate).toBe(44100);
		expect(parsed.samples.length).toBe(samples.length);
		expect(parsed.samples[1]).toBeCloseTo(0.5);
		expect(parsed.samples[2]).toBeCloseTo(-0.5);
	});
});
