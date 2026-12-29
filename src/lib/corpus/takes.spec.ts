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

describe('forme run (shapeRun)', () => {
	it('plays the shape at every position from fromFret up, one chord per 2 beats', () => {
		const plan = planTake('forme', { shape: { frets: [5, 7, 7], fromFret: 1 } });
		// positions 1..? with base 5,7,7: max fret 15 -> p up to 8, but midi cap 84 cuts earlier
		expect(plan.events.length).toBeGreaterThan(0);
		plan.events.forEach((e, i) => {
			expect(e.beat).toBe(i * 2);
			expect(e.kind).toBe('chord');
			expect(e.ringing).toBe('none');
			const frets = e.voicing.frets as [number, number, number];
			expect(frets[0] - 5).toBe(i + 1 - 1 + 0); // fromFret + p
			expect(frets[1] - frets[0]).toBe(2);
			expect(frets[2] - frets[0]).toBe(2);
		});
		// midi = open + fret, capped at the judge's NOTE_HI = 84
		for (const e of plan.events) {
			for (const m of e.voicing.midi as [number, number, number]) expect(m).toBeLessThanOrEqual(84);
		}
		// cues name each position
		expect(plan.cues[0].text).toBe('case 1');
	});

	it('stops at MAX_FRET or the note range, whichever comes first', () => {
		const low = planTake('forme', { shape: { frets: [0, 0, 0], fromFret: 1 } });
		// open G,B,E = 55,59,64; +p until any midi > 84: E 64+p > 84 -> p > 20, but MAX_FRET 15 caps at p=14
		expect(low.events.length).toBe(15); // positions 1..15
		const high = planTake('forme', { shape: { frets: [12, 14, 14], fromFret: 1 } });
		// G 55+13=68, B 59+15=74, E 64+15=79 at p=2... all <= 84 until p where 64+12+p>84 -> p>8
		expect(high.events.length).toBeLessThanOrEqual(9);
	});

	it('plays the shape on any group of three adjacent strings', () => {
		// D,G,B = strings 4,3,2 (open 50,55,59); shape [0,2,2] as played at fromFret 3 -> midi 50,57,61
		const plan = planTake('forme', {
			shape: { frets: [0, 2, 2], fromFret: 3, strings: [4, 3, 2] }
		});
		const first = plan.events[0].voicing;
		expect(first.midi).toEqual([50, 57, 61]);
		expect(first.rootString).toBe(4);
		expect(
			subjectKey('forme', { shape: { frets: [0, 2, 2], fromFret: 3, strings: [4, 3, 2] } })
		).toBe('forme_0-2-2@3s432');
	});

	it('keys the run by shape and fromFret', () => {
		expect(subjectKey('forme', { shape: { frets: [5, 7, 7], fromFret: 1 } })).toBe(
			'forme_5-7-7@1s321'
		);
	});
});
