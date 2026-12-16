import { describe, expect, it } from 'vitest';
import { pitchOfMidi } from '../domain/music/index.ts';
import { readWav } from '../infrastructure/audio/chords/testing/wav.ts';
import {
	BEATS_PER_BAR,
	COUNT_IN_BEATS,
	MATRIX_FRETS,
	STYLE_LABEL,
	STYLES,
	SCRIPTS,
	corpusEvents,
	encodeWav,
	planTake,
	subjectKey,
	takeKey
} from './takes.ts';
import { parseTriad, voicingsOf } from './triads.ts';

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

describe('planTake noter', () => {
	const plan = planTake('noter', { string: 3 });

	it('plays every fret of the string alone, one note per bar', () => {
		expect(plan.events.length).toBe(MATRIX_FRETS);
		expect(plan.events.map((e) => e.kind)).toEqual(plan.events.map(() => 'root'));
		expect(plan.events.map((e) => e.beat)).toEqual(plan.events.map((_, i) => i * BEATS_PER_BAR));
		expect(plan.events.map((e) => e.ringing)).toEqual(plan.events.map(() => 'none'));
		expect(plan.events.map((e) => e.previous)).toEqual(plan.events.map(() => null));
		expect(plan.beats).toBe(MATRIX_FRETS * BEATS_PER_BAR);
	});

	it('records each fret as a lone voicing with the English note name', () => {
		plan.events.forEach((event, fret) => {
			const midi = 55 + fret;
			const { voicing } = event;
			if (!('chord' in voicing)) throw new Error('A noter event carries a lone voicing');
			expect(voicing.frets).toEqual([fret]);
			expect(voicing.midi).toEqual([midi]);
			expect(voicing.chord).toBe(pitchOfMidi(midi));
			expect(voicing.root).toBe(pitchOfMidi(midi));
			expect(voicing.quality).toBe('major');
		});
	});

	it('carries the lone note as the corpus event note, string number included', () => {
		const events = corpusEvents(plan, 0.5, 0.4);
		events.forEach((event, fret) => {
			expect(event.note).toEqual({ string: 3, fret, midi: 55 + fret });
		});
	});

	it('stays within the judge range on every string, low E included', () => {
		for (const string of [1, 2, 3, 4, 5, 6] as const) {
			const events = corpusEvents(planTake('noter', { string }), 0, 0.5);
			const midis = events.map((e) => e.note!.midi);
			expect(midis[0]).toBe([64, 59, 55, 50, 45, 40][string - 1]);
			expect(midis.every((m) => m >= 35 && m <= 84)).toBe(true);
		}
	});
});

describe('subjectKey', () => {
	it('labels a noter subject with its string, low E to high e', () => {
		expect(subjectKey('noter', { string: 6 })).toBe('E');
		expect(subjectKey('noter', { string: 3 })).toBe('G');
		expect(subjectKey('noter', { string: 1 })).toBe('e');
	});

	it('labels a triad subject with its triad key', () => {
		expect(subjectKey('ancrer', { triad: parseTriad('F#m') })).toBe('Fsm');
	});
});

describe('planTake subjects', () => {
	it('refuses a script without its subject', () => {
		expect(() => planTake('noter', {})).toThrow();
		expect(() => planTake('noter', { triad: parseTriad('A') })).toThrow();
		expect(() => planTake('ancrer', {})).toThrow();
		expect(() => planTake('relier', { string: 3 })).toThrow();
	});
});

describe('labels', () => {
	it('reserves the seule style for the note matrix', () => {
		expect(SCRIPTS).toContain('noter');
		expect(STYLES).toContain('seule');
		expect(STYLE_LABEL.seule).toBe('notes seules');
	});
});

describe('takeKey', () => {
	it('joins the script, subject, style and input', () => {
		expect(takeKey('ancrer', 'A', 'plaque', 'di')).toBe('ancrer_A_plaque_di');
		expect(takeKey('noter', 'G', 'seule', 'di')).toBe('noter_G_seule_di');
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
