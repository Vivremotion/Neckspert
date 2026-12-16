import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadTake, readWavFile, type LoadedTake, type TakeEvent } from './loadTake';
import type { NoteSample } from './notes';
import { superpose, synthetizeTake, writeTake } from './synthetize';

/** The matrix notes are cut at the interface's own rate; the target takes run at 16 kHz too. */
const RATE = 16_000;
/** The resampling case: matrix notes recorded at 48 kHz, superposed into a 16 kHz take. */
const HI_RATE = 48_000;
/** midi 45 = A2 110 Hz … midi 76 = E5 659 Hz: pure sines, ≥ 110 Hz apart, so the probes
 * can read each note's attack without hearing its neighbours. */
const FREQ_BY_MIDI: Record<number, number> = {
	45: 110.0,
	52: 164.81,
	57: 220.0,
	64: 329.63,
	69: 440.0,
	76: 659.26
};

interface FakeNoteOptions {
	rate?: number;
	amplitude?: number;
	lenSec?: number;
	/** Decay time constant; left out, the notes decay fast (so correlation localizes the attack). */
	decaySec?: number;
}

/** A matrix note as sliceNotes would cut it: 50 ms of quiet lead-in, then the attack. */
function fakeNote(midi: number, string: number, options: FakeNoteOptions = {}): NoteSample {
	const rate = options.rate ?? RATE;
	const amplitude = options.amplitude ?? 0.4;
	const lenSec = options.lenSec ?? 0.6;
	const lead = Math.round(0.05 * rate);
	const samples = new Float32Array(lead + Math.round(lenSec * rate));
	const freq = FREQ_BY_MIDI[midi];
	for (let i = lead; i < samples.length; i++) {
		const t = (i - lead) / rate;
		const decay = Math.exp(-t / (options.decaySec ?? 0.06));
		samples[i] = amplitude * Math.sin(2 * Math.PI * freq * t) * decay;
	}
	// The rms of the 200 ms after the attack, as sliceNotes measures it — the velocity pool.
	let sum = 0;
	const rmsEnd = Math.min(samples.length, lead + Math.round(0.2 * rate));
	for (let i = lead; i < rmsEnd; i++) sum += samples[i] * samples[i];
	const rms = Math.sqrt(sum / (rmsEnd - lead));
	return {
		midi,
		string: string as NoteSample['string'],
		fret: 0,
		startSec: 0.05,
		samples,
		sampleRate: rate,
		rms
	};
}

/** One note per midi, on its own string: the matrix the synthesis draws from. */
const NOTE_BY_MIDI = new Map<number, NoteSample>(
	[
		[45, 6],
		[52, 5],
		[57, 4],
		[64, 3],
		[69, 2],
		[76, 1]
	].map(([midi, string]) => [midi, fakeNote(midi, string)])
);
const notes = [...NOTE_BY_MIDI.values()];

function chordEvent(index: number, timeSec: number, midi: number[], ok = true): TakeEvent {
	return {
		index,
		kind: 'chord',
		voicing: { chord: 'A', root: 'A', quality: 'major', rootString: 'G', frets: [0, 0, 0], midi },
		note: null,
		previous: null,
		ringing: 'none',
		beat: 4 + index,
		timeSec,
		ok
	};
}

/** A lone-note event, as ancrer and noter takes record roots. */
function rootEvent(
	index: number,
	timeSec: number,
	midi: number,
	string: string | number
): TakeEvent {
	return {
		index,
		kind: 'root',
		voicing: { chord: 'A', root: 'A', quality: 'major', rootString: 'G', frets: [0], midi: [midi] },
		note: { string, fret: 0, midi },
		previous: null,
		ringing: 'none',
		beat: 4 + index,
		timeSec,
		ok: true
	};
}

function fakeTake(style: 'plaque' | 'arpege', events: TakeEvent[], id = 'relier_test'): LoadedTake {
	return {
		meta: {
			id,
			script: 'relier',
			style,
			guitar: '—',
			input: {
				kind: 'di',
				deviceLabel: 'test',
				sampleRate: RATE,
				builtInGain: 1.5,
				channelCount: 2
			},
			tempoBpm: 120,
			countInBeats: 4,
			latencyMs: null,
			firstBeatSec: 0.5,
			wav: `${id}.wav`,
			durationSec: 6
		},
		events
	};
}

/**
 * Finds where `note` was placed: the band power at the note's own frequency (Hann-windowed
 * sliding DFT, 30 ms — the fake notes are pure sines ≥ 110 Hz apart, so no neighbour leaks)
 * rises from silence to a plateau as the window slides over the attack, and the half-plateau
 * crossing sits at the attack itself. Scanned ±80 ms around the expected time.
 */
function onsetOf(
	buffer: Float32Array,
	rate: number,
	note: NoteSample,
	expectedSec: number
): number {
	const freq = FREQ_BY_MIDI[note.midi];
	const win = Math.round(0.03 * rate);
	const center = Math.round(expectedSec * rate);
	const span = Math.round(0.08 * rate);
	const bandPower = (at: number): number => {
		let real = 0;
		let imag = 0;
		for (let j = 0; j < win; j++) {
			const i = at - (win >> 1) + j;
			if (i < 0 || i >= buffer.length) return 0;
			const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (win - 1));
			const angle = (2 * Math.PI * freq * i) / rate;
			real += buffer[i] * w * Math.cos(angle);
			imag -= buffer[i] * w * Math.sin(angle);
		}
		return real * real + imag * imag;
	};
	let plateau = 0;
	const powers: number[] = [];
	for (let at = center - span; at <= center + span; at++) {
		const power = bandPower(at);
		powers.push(power);
		plateau = Math.max(plateau, power);
	}
	for (let i = 0; i < powers.length; i++) {
		if (powers[i] >= plateau / 2) return (center - span + i) / rate;
	}
	return (center - span) / rate;
}

function rmsOf(buffer: Float32Array, rate: number, fromSec: number, toSec: number): number {
	const from = Math.round(fromSec * rate);
	const to = Math.round(toSec * rate);
	let sum = 0;
	for (let i = from; i < to; i++) sum += buffer[i] * buffer[i];
	return Math.sqrt(sum / (to - from));
}

function crossingFreqOf(
	buffer: Float32Array,
	fromIdx: number,
	toIdx: number,
	rate: number
): number {
	let crossings = 0;
	for (let i = fromIdx + 1; i < toIdx; i++) {
		if ((buffer[i - 1] < 0 && buffer[i] >= 0) || (buffer[i - 1] >= 0 && buffer[i] < 0)) crossings++;
	}
	return crossings / 2 / ((toIdx - fromIdx) / rate);
}

/** Amplitude of the `freq` component over buffer[from..to), by Goertzel. */
function goertzelAmplitudeOf(
	buffer: Float32Array,
	rate: number,
	freq: number,
	from: number,
	to: number
): number {
	const n = to - from;
	const coeff = 2 * Math.cos((2 * Math.PI * freq) / rate);
	let s1 = 0;
	let s2 = 0;
	for (let i = from; i < to; i++) {
		const s0 = buffer[i] + coeff * s1 - s2;
		s2 = s1;
		s1 = s0;
	}
	return (2 / n) * Math.sqrt(s1 * s1 + s2 * s2 - coeff * s1 * s2);
}

const dir = mkdtempSync(join(tmpdir(), 'synthetize-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('superpose', () => {
	it('(a) plaqué: every voicing note starts at timeSec ± 20 ms, within one 50 ms window', () => {
		const take = fakeTake('plaque', [
			chordEvent(0, 1.0, [45, 52, 57]),
			chordEvent(1, 4.0, [64, 69, 76])
		]);
		const buffer = superpose(take, notes, { seed: 42 });
		const onsets = [45, 52, 57].map((midi) => onsetOf(buffer, RATE, NOTE_BY_MIDI.get(midi)!, 1.0));
		for (const onset of onsets) {
			expect(Math.abs(onset - 1.0)).toBeLessThanOrEqual(0.02);
		}
		expect(Math.max(...onsets) - Math.min(...onsets)).toBeLessThanOrEqual(0.05);
	});

	it('(b) arpégé: note k starts at timeSec + k · secondsPerBeat ± 20 ms', () => {
		const take = fakeTake('arpege', [
			chordEvent(0, 1.0, [45, 52, 57]),
			chordEvent(1, 4.5, [64, 69, 76])
		]);
		const buffer = superpose(take, notes, { seed: 42 });
		// 120 bpm → secondsPerBeat 0.5 s: the voicing spreads over one bar.
		[45, 52, 57].forEach((midi, k) => {
			const onset = onsetOf(buffer, RATE, NOTE_BY_MIDI.get(midi)!, 1.0 + k * 0.5);
			expect(Math.abs(onset - (1.0 + k * 0.5))).toBeLessThanOrEqual(0.02);
		});
	});

	it('(c) jitter borné: no attack lands after the next event minus 250 ms', () => {
		// The arpège's third note wants 2.0 s but the next event at 2.2 s caps every attack
		// at 2.2 − 0.25 = 1.95 s — the guard must clamp the jitter, for every seed.
		const take = fakeTake('arpege', [
			chordEvent(0, 1.0, [45, 52, 57]),
			chordEvent(1, 2.2, [64, 69, 76])
		]);
		for (let seed = 0; seed < 10; seed++) {
			const buffer = superpose(take, notes, { seed });
			const limit = 2.2 - 0.25;
			[45, 52, 57].forEach((midi, k) => {
				const onset = onsetOf(
					buffer,
					RATE,
					NOTE_BY_MIDI.get(midi)!,
					Math.min(1.0 + k * 0.5, limit)
				);
				// The probe reads the attack to ±2 ms; the clamp must hold within that.
				expect(onset).toBeLessThanOrEqual(limit + 5e-3);
			});
		}
	});

	it('(d) déterminisme: same seed, same samples; different seed, different samples', () => {
		const take = fakeTake('plaque', [
			chordEvent(0, 1.0, [45, 52, 57]),
			chordEvent(1, 3.0, [64, 69, 76])
		]);
		const first = superpose(take, notes, { seed: 7 });
		const second = superpose(take, notes, { seed: 7 });
		expect(second.length).toBe(first.length);
		let identical = true;
		for (let i = 0; i < first.length; i++) {
			if (first[i] !== second[i]) {
				identical = false;
				break;
			}
		}
		expect(identical).toBe(true);
		// The seed derived from the take id is deterministic too.
		const defaulted = superpose(take, notes);
		expect(superpose(take, notes)).toEqual(defaulted);
		const other = superpose(take, notes, { seed: 8 });
		let differs = false;
		for (let i = 0; i < first.length; i++) {
			if (Math.abs(first[i] - other[i]) > 1e-9) {
				differs = true;
				break;
			}
		}
		expect(differs).toBe(true);
	});

	it('(e) clip: strong notes add up, the written wav stays within [-1, 1]', () => {
		const loud = [45, 52, 57].map((midi, i) =>
			fakeNote(midi, i + 1, { amplitude: 1.0, decaySec: 0.5 })
		);
		const take = fakeTake('plaque', [chordEvent(0, 1.0, [45, 52, 57])], 'clip_test');
		const raw = superpose(take, loud, { seed: 1 });
		// The addition really happened: the raw buffer overshoots before the wav clamps it.
		let rawPeak = 0;
		for (const v of raw) rawPeak = Math.max(rawPeak, Math.abs(v));
		expect(rawPeak).toBeGreaterThan(1.0);
		const file = synthetizeTake(take, loud, { seed: 1 });
		writeTake(dir, file, raw);
		const wav = readWavFile(join(dir, 'clip_test_synth.wav'));
		let peak = 0;
		for (const v of wav.samples) {
			expect(v).toBeGreaterThanOrEqual(-1);
			expect(v).toBeLessThanOrEqual(1);
			peak = Math.max(peak, Math.abs(v));
		}
		expect(peak).toBeGreaterThanOrEqual(0.999);
	});

	it('(f) étouffé: with mute, each note decays by ≥ 20 dB across the 300 ms after its attack', () => {
		const sustained = [fakeNote(57, 5, { lenSec: 1.2, decaySec: Number.POSITIVE_INFINITY })];
		const take = fakeTake('plaque', [chordEvent(0, 1.0, [57])]);
		// Windows 300 ms apart straddle the same envelope shape, wherever the jitter put the
		// attack (± 20 ms, both windows start ≥ 30 ms after it), so the ratio reads the envelope.
		const muted = superpose(take, sustained, { seed: 3, mute: true });
		const mutedDrop =
			20 * Math.log10(rmsOf(muted, RATE, 1.05, 1.35) / rmsOf(muted, RATE, 1.35, 1.65));
		expect(mutedDrop).toBeGreaterThanOrEqual(19.5);
		const clean = superpose(take, sustained, { seed: 3 });
		const cleanDrop =
			20 * Math.log10(rmsOf(clean, RATE, 1.05, 1.35) / rmsOf(clean, RATE, 1.35, 1.65));
		expect(cleanDrop).toBeLessThanOrEqual(1.0);
	});

	it('(g) rééchantillonnage: 48 kHz notes into a 16 kHz take sound at the right midi', () => {
		const hiNotes = [fakeNote(57, 5, { rate: HI_RATE })];
		const take = fakeTake('plaque', [chordEvent(0, 1.0, [57])], 'resample_test');
		const file = synthetizeTake(take, hiNotes, { seed: 11 });
		const buffer = superpose(take, hiNotes, { seed: 11 });
		writeTake(dir, file, buffer);
		const wav = readWavFile(join(dir, 'resample_test_synth.wav'));
		expect(wav.sampleRate).toBe(RATE);
		// The note rings at 220 Hz (midi 57), read off the zero crossings after its attack.
		let attack = 0;
		while (Math.abs(wav.samples[attack]) < 0.02) attack++;
		const freq = crossingFreqOf(
			wav.samples,
			attack + Math.round(0.01 * RATE),
			attack + Math.round(0.21 * RATE),
			RATE
		);
		expect(Math.abs(freq - FREQ_BY_MIDI[57])).toBeLessThan(11);
	});

	it('(i) anti-repliement : une composante à 10 kHz d’une note matrice 48 kHz ne se replie pas à 6 kHz dans une prise 16 kHz', () => {
		// A 48 kHz matrix note ringing at 10 kHz — above the 16 kHz take's 8 kHz Nyquist, so a bare
		// linear decimation would fold it to 6 kHz, inside the band the judge reads. A real 16 kHz
		// take went through its converter's anti-aliasing filter and carries nothing up there.
		const lead = Math.round(0.05 * HI_RATE);
		const samples = new Float32Array(lead + Math.round(1.2 * HI_RATE));
		for (let i = lead; i < samples.length; i++) {
			samples[i] = 0.4 * Math.sin(2 * Math.PI * 10_000 * ((i - lead) / HI_RATE));
		}
		const aliasNote: NoteSample = {
			midi: 57,
			string: 5 as NoteSample['string'],
			fret: 0,
			startSec: 0.05,
			samples,
			sampleRate: HI_RATE,
			rms: 0.4 / Math.SQRT2
		};
		const take = fakeTake('plaque', [chordEvent(0, 1.0, [57])], 'alias_test');
		const buffer = superpose(take, [aliasNote], { seed: 5 });
		// The attack lands at 1.0 s ± 20 ms; read the 6 kHz fold over 0.2 s well after it.
		const from = Math.round(1.0 * RATE) + Math.round(0.05 * RATE);
		const to = from + Math.round(0.2 * RATE);
		const alias = goertzelAmplitudeOf(buffer, RATE, 6000, from, to);
		// Without the low-pass the fold would sit near 0.35 (the lerp response at 10 kHz); the
		// anti-aliasing filter must put it at least 26 dB under the original 0.4 amplitude.
		expect(alias).toBeLessThan(0.02);
	});

	it('(i) same-midi samples are picked by the voicing’s positional string, not by pool order', () => {
		// Two samples of the same midi 57 (A3) on different strings, at the same level but
		// with different decays: the placed note's decay reveals WHICH sample was picked,
		// whatever velocity the draw applied (the levels are normalized to the drawn rms, so
		// a level comparison could not separate pick from draw).
		const fast = fakeNote(57, 5, { amplitude: 0.4, decaySec: 0.06 });
		const slow = fakeNote(57, 3, { amplitude: 0.4, decaySec: 0.6 });
		const fastOn2 = fakeNote(57, 2, { amplitude: 0.4, decaySec: 0.06 });
		const decayOf = (notesPool: NoteSample[], event: TakeEvent): number => {
			const buffer = superpose(fakeTake('plaque', [event]), notesPool, { seed: 1 });
			return rmsOf(buffer, RATE, 1.15, 1.25) / rmsOf(buffer, RATE, 1.05, 1.15);
		};

		// A chord voicing carries G/B/E string names positionally — position 0 is the G
		// string (3): the slow string-3 sample must win over the fast string-5 one.
		const chord = chordEvent(0, 1.0, [57]);
		expect(decayOf([fast], chord)).toBeLessThan(0.4);
		expect(decayOf([slow], chord)).toBeGreaterThan(0.6);
		expect(decayOf([fast, slow], chord)).toBeGreaterThan(0.6);

		// A root event carries its lone note's string as a G/B/E name: 'B' is string 2, so
		// the fast string-2 sample wins over the slow string-3 one.
		const byName = rootEvent(0, 1.0, 57, 'B');
		expect(decayOf([slow, fastOn2], byName)).toBeLessThan(0.4);

		// The numeric string of the matrix takes keeps working: 3 prefers the string-3 sample.
		const byNumber = rootEvent(0, 1.0, 57, 3);
		expect(decayOf([slow, fastOn2], byNumber)).toBeGreaterThan(0.6);
	});

	it('(j) vélocité: the placed note levels match the drawn rms distribution, not its square', () => {
		// Two notes at different recorded levels — their rms IS their velocity. Each event's
		// note identity is fixed by its midi, only the velocity draw varies, so every placed
		// level must sit at one of the two drawn rms values, never at their squares (the
		// samples are normalized to unit rms before the drawn rms is applied).
		const soft = fakeNote(57, 5, { amplitude: 0.12 });
		const hard = fakeNote(64, 3, { amplitude: 0.5 });
		const pool = [soft, hard];
		const take = fakeTake('plaque', [
			chordEvent(0, 1.0, [57]),
			chordEvent(1, 2.0, [64]),
			chordEvent(2, 3.0, [57]),
			chordEvent(3, 4.0, [64]),
			chordEvent(4, 5.0, [57])
		]);
		const buffer = superpose(take, pool, { seed: 42 });
		const placed = (event: TakeEvent, note: NoteSample): number => {
			const onset = onsetOf(buffer, RATE, note, event.timeSec);
			return rmsOf(buffer, RATE, onset, onset + 0.2);
		};
		const levels = take.events.map((event) =>
			placed(event, event.voicing.midi[0] === 57 ? soft : hard)
		);
		const drawn = [soft.rms, hard.rms];
		const squared = drawn.map((rms) => rms * rms);
		const near = (level: number, targets: number[]): boolean =>
			targets.some((target) => Math.abs(level - target) / target < 0.35);
		for (const level of levels) {
			expect(near(level, drawn)).toBe(true);
			expect(near(level, squared)).toBe(false);
		}
		// Both pool values were actually drawn: the placed levels span the distribution.
		expect(Math.max(...levels) / Math.min(...levels)).toBeGreaterThan(2);
	});

	it('(k) ancrer : un événement root ne superpose que sa note seule, pas le voicing complet du fichier', () => {
		// A real ancrer take records the root event's whole triad voicing, but the player struck
		// only the lone note (event.note). The twin must sound the note alone — on the old code
		// this threw (midi 61 has no matrix note), proving the voicing was being superposed.
		const root = rootEvent(0, 1.0, 57, 'G');
		root.voicing = { ...root.voicing, frets: [2, 2, 0], midi: [57, 61, 64] };
		const sustained = [fakeNote(57, 3, { lenSec: 1.2, decaySec: Number.POSITIVE_INFINITY })];
		const take = fakeTake('plaque', [root], 'ancrer_root_test');
		const buffer = superpose(take, sustained, { seed: 7 });
		const from = Math.round(1.0 * RATE) + Math.round(0.05 * RATE);
		const to = from + Math.round(0.2 * RATE);
		// The lone note (midi 57, 220 Hz) sounds…
		expect(goertzelAmplitudeOf(buffer, RATE, FREQ_BY_MIDI[57], from, to)).toBeGreaterThan(0.2);
		// …and the rest of the recorded voicing (61 = 261.6 Hz, 64 = 329.6 Hz) stays silent.
		expect(goertzelAmplitudeOf(buffer, RATE, 261.63, from, to)).toBeLessThan(0.02);
		expect(goertzelAmplitudeOf(buffer, RATE, FREQ_BY_MIDI[64], from, to)).toBeLessThan(0.02);
	});
});

describe('synthetizeTake + writeTake', () => {
	it('(h) format: the written take loads back, style suffixed, events verbatim', () => {
		const take = fakeTake(
			'plaque',
			[
				chordEvent(0, 1.0, [45, 52, 57]),
				chordEvent(1, 2.0, [64, 69, 76], false),
				chordEvent(2, 3.0, [57])
			],
			'format_test'
		);
		const file = synthetizeTake(take, notes, { seed: 5 });
		expect(file.id).toBe('format_test_synth');
		expect(file.style).toBe('plaque-synth');
		expect(file.events).toEqual(take.events);
		expect(take.events[1].ok).toBe(false);
		// The input verbatim, builtInGain included: the judge applies it to every take, and a
		// twin judged at another gain than its real twin would open a spurious twin gap.
		expect(file.input).toEqual({ ...take.meta.input, builtInGain: 1.5, channelCount: 2 });
		const buffer = superpose(take, notes, { seed: 5 });
		writeTake(dir, file, buffer);
		// The json is indented, and it is the json loadTake reads back.
		const raw = readFileSync(join(dir, 'format_test_synth.json'), 'utf8');
		expect(raw).toContain('\n\t"');
		const loaded = loadTake(dir, 'format_test_synth.json');
		expect(loaded.meta.id).toBe('format_test_synth');
		expect(loaded.meta.style).toBe('plaque-synth');
		expect(loaded.events).toEqual(take.events);
		const wav = readWavFile(loaded.meta.wav);
		expect(wav.sampleRate).toBe(RATE);
		expect(wav.samples.length).toBe(buffer.length);
	});

	it('throws naming the midi and the take when a voicing note is missing from the matrix', () => {
		const take = fakeTake('plaque', [chordEvent(0, 1.0, [45, 52, 57])], 'missing_test');
		const partial = notes.filter((note) => note.midi !== 57);
		expect(() => superpose(take, partial, { seed: 1 })).toThrow(/57/);
		expect(() => superpose(take, partial, { seed: 1 })).toThrow(/missing_test/);
	});
});
