import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { sliceNotes } from './notes';

/** The matrix takes record at the interface's own rate; a short synthetic one suffices. */
const SAMPLE_RATE = 16_000;
/** The wav spans 5 s; the events sit at 1, 2, 3 and 4 s, each note 0.5 s long. */
const WAV_SEC = 5;
const TIME_SEC = [1, 2, 3, 4];
const NOTE_LEN_SEC = 0.5;
const AMPLITUDE = 0.5;
/** The level-floor note: audible to a perfect ear, under the 1e-3 rms floor. */
const QUIET_AMPLITUDE = 1e-5;
/** midi 57 = A3 440 Hz, midi 61 = C#4 554 Hz. */
const FREQ_BY_MIDI: Record<number, number> = { 57: 440, 61: 554.37 };

/**
 * 16-bit PCM mono WAV: the two `ok` notes at full amplitude, a sounding note under the
 * `ok: false` event (skipped for its flag, not its level) and the under-the-floor note.
 */
function synthWav(): Uint8Array {
	const notes = [
		{ at: TIME_SEC[0], midi: 57, amplitude: AMPLITUDE },
		{ at: TIME_SEC[1], midi: 61, amplitude: AMPLITUDE },
		{ at: TIME_SEC[2], midi: 57, amplitude: AMPLITUDE },
		{ at: TIME_SEC[3], midi: 57, amplitude: QUIET_AMPLITUDE }
	];
	const sampleCount = WAV_SEC * SAMPLE_RATE;
	const bytes = new Uint8Array(44 + sampleCount * 2);
	const view = new DataView(bytes.buffer);
	const ascii = (at: number, text: string) => {
		for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
	};
	ascii(0, 'RIFF');
	view.setUint32(4, 36 + sampleCount * 2, true);
	ascii(8, 'WAVE');
	ascii(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, SAMPLE_RATE, true);
	view.setUint32(28, SAMPLE_RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	ascii(36, 'data');
	view.setUint32(40, sampleCount * 2, true);
	for (let i = 0; i < sampleCount; i++) {
		const t = i / SAMPLE_RATE;
		let value = 0;
		for (const note of notes) {
			if (t >= note.at && t < note.at + NOTE_LEN_SEC) {
				value += note.amplitude * Math.sin(2 * Math.PI * FREQ_BY_MIDI[note.midi] * (t - note.at));
			}
		}
		view.setInt16(44 + i * 2, Math.round(value * 32_767), true);
	}
	return bytes;
}

/** Same shape as the /dev/corpus writer emits for a `noter` matrix take. */
const NOTER_TAKE = {
	format: 'neckspert-triads-corpus',
	version: 1,
	id: 'noter_synth',
	key: 'noter_E_seule_di',
	recordedAt: '2026-12-16T10:00:00.000Z',
	script: 'noter',
	style: 'seule',
	triad: null,
	grid: null,
	input: {
		kind: 'di',
		deviceLabel: 'Scarlett Solo USB (1235:8211)',
		sampleRate: SAMPLE_RATE,
		channelCount: 2,
		builtInGain: 1
	},
	guitar: '—',
	tempoBpm: 80,
	beatsPerBar: 4,
	countInBeats: 4,
	latencyMs: null,
	firstBeatSec: 0.5,
	durationSec: WAV_SEC,
	wav: 'noter_synth.wav',
	events: [
		{ index: 0, note: { string: 5, fret: 0, midi: 57 }, timeSec: TIME_SEC[0], ok: true },
		{ index: 1, note: { string: 4, fret: 6, midi: 61 }, timeSec: TIME_SEC[1], ok: true },
		{ index: 2, note: { string: 5, fret: 0, midi: 57 }, timeSec: TIME_SEC[2], ok: false },
		{ index: 3, note: { string: 5, fret: 0, midi: 57 }, timeSec: TIME_SEC[3], ok: true }
	].map((event) => ({
		kind: 'root',
		voicing: {
			chord: 'A',
			root: 'A',
			quality: 'major',
			rootString: 5,
			frets: [0],
			midi: [57]
		},
		note: event.note,
		previous: null,
		ringing: 'none',
		beat: 4 + event.index,
		...event
	})),
	remark: ''
};

const dir = mkdtempSync(join(tmpdir(), 'notes-'));
writeFileSync(join(dir, 'noter_synth.wav'), synthWav());
writeFileSync(join(dir, 'noter_synth.json'), JSON.stringify(NOTER_TAKE));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('sliceNotes', () => {
	it('cuts one sample per ok note, with its note copied over', () => {
		const { notes, skipped } = sliceNotes(dir, 'noter_synth.json');
		expect(notes).toHaveLength(2);
		expect(notes[0].midi).toBe(57);
		expect(notes[0].string).toBe(5);
		expect(notes[0].fret).toBe(0);
		expect(notes[1].midi).toBe(61);
		expect(notes[1].string).toBe(4);
		expect(notes[1].fret).toBe(6);
		// The ok:false and under-the-floor events are accounted for, never dropped silently.
		expect(skipped.map((entry) => entry.index).sort()).toEqual([2, 3]);
	});

	it('lands startSec on each attack, within 50 ms', () => {
		const { notes } = sliceNotes(dir, 'noter_synth.json');
		expect(Math.abs(notes[0].startSec - TIME_SEC[0])).toBeLessThanOrEqual(0.05);
		expect(Math.abs(notes[1].startSec - TIME_SEC[1])).toBeLessThanOrEqual(0.05);
	});

	it('measures a positive rms on the 200 ms after each attack', () => {
		const { notes } = sliceNotes(dir, 'noter_synth.json');
		// A full-scale sine reads ~amplitude/√2 ≈ 0.354.
		expect(notes[0].rms).toBeGreaterThan(0.2);
		expect(notes[0].rms).toBeLessThan(0.45);
		expect(notes[1].rms).toBeGreaterThan(0.2);
		expect(notes[1].sampleRate).toBe(SAMPLE_RATE);
	});

	it('covers the note up to the next event, minus the 200 ms guard, plus the 50 ms lead-in', () => {
		const { notes } = sliceNotes(dir, 'noter_synth.json');
		const expected = (TIME_SEC[1] - 0.2 - (TIME_SEC[0] - 0.05)) * SAMPLE_RATE;
		expect(Math.abs(notes[0].samples.length - expected)).toBeLessThanOrEqual(0.01 * SAMPLE_RATE);
		const expectedLast = (TIME_SEC[2] - 0.2 - (TIME_SEC[1] - 0.05)) * SAMPLE_RATE;
		expect(Math.abs(notes[1].samples.length - expectedLast)).toBeLessThanOrEqual(
			0.01 * SAMPLE_RATE
		);
		// The window holds the note's own sound, not its neighbour's.
		let peak = 0;
		for (const v of notes[0].samples) peak = Math.max(peak, Math.abs(v));
		expect(peak).toBeGreaterThan(AMPLITUDE * 0.8);
	});

	it('skips the ok:false event with its reason, sound or not', () => {
		const { skipped } = sliceNotes(dir, 'noter_synth.json');
		const notOk = skipped.find((entry) => entry.index === 2)!;
		expect(notOk.reason).toBe('ok_false');
	});

	it('skips an inaudible note with reason level', () => {
		const { skipped } = sliceNotes(dir, 'noter_synth.json');
		expect(skipped.find((entry) => entry.index === 3)).toEqual({ index: 3, reason: 'level' });
	});

	it('lets the last note ring until durationSec minus 100 ms', () => {
		// Keep only the two ok notes: the second becomes the take's last event, with no
		// follower to guard against — its window must run to durationSec minus 100 ms.
		const lastDir = join(dir, 'last');
		mkdirSync(lastDir);
		writeFileSync(join(lastDir, 'noter_synth.wav'), synthWav());
		writeFileSync(
			join(lastDir, 'noter_synth.json'),
			JSON.stringify({
				...NOTER_TAKE,
				events: NOTER_TAKE.events.slice(0, 2)
			})
		);
		const { notes, skipped } = sliceNotes(lastDir, 'noter_synth.json');
		expect(notes).toHaveLength(2);
		const expected = (WAV_SEC - 0.1 - (TIME_SEC[1] - 0.05)) * SAMPLE_RATE;
		expect(Math.abs(notes[1].samples.length - expected)).toBeLessThanOrEqual(0.01 * SAMPLE_RATE);
		expect(skipped).toEqual([]);
	});
});
