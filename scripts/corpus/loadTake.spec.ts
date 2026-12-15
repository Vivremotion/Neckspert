import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadTake, readWavFile, segmentOf } from './loadTake';

/** The banc takes share one long wav; the controller ruled a short synthetic one suffices. */
const SAMPLE_RATE = 16_000;
const DURATION_SEC = 281;
const MARKER_AT_SEC = 279;
const MARKER_LEN_SEC = 0.5;

/** 16-bit PCM mono WAV bytes, silent except a full-scale 440 Hz sine marker at `MARKER_AT_SEC`. */
function synthWav(): Uint8Array {
	const sampleCount = DURATION_SEC * SAMPLE_RATE;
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
		const inMarker = t >= MARKER_AT_SEC && t < MARKER_AT_SEC + MARKER_LEN_SEC;
		const value = inMarker ? Math.round(Math.sin(2 * Math.PI * 440 * t) * 32_767) : 0;
		view.setInt16(44 + i * 2, value, true);
	}
	return bytes;
}

/** Same shape as `corpus/triades/banc_A_plaque_di_202612071457_06.json`, with its format drifts. */
const BANC_TAKE = {
	format: 'neckspert-triads-corpus',
	version: 1,
	id: 'banc_synth',
	key: 'banc_synth',
	recordedAt: '2026-12-15T10:00:00.000Z',
	script: 'banc',
	style: 'plaque',
	triad: 'A',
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
	firstBeatSec: 277,
	durationSec: DURATION_SEC,
	wav: 'prise_synth.wav',
	events: [
		{
			index: 0,
			kind: 'chord',
			voicing: {
				chord: 'A',
				root: 'A',
				quality: 'major',
				rootString: 5,
				frets: [12, 12, 11],
				midi: [52, 57, 61]
			},
			note: null,
			previous: null,
			ringing: 'none',
			beat: 4,
			timeSec: MARKER_AT_SEC,
			ok: true
		}
	]
};

const dir = mkdtempSync(join(tmpdir(), 'loadtake-'));
writeFileSync(join(dir, 'prise_synth.wav'), synthWav());
writeFileSync(join(dir, 'banc_synth.json'), JSON.stringify(BANC_TAKE));
// The ancrer drift the other way round: latencyMs recorded, rootString a string name.
writeFileSync(
	join(dir, 'ancrer_synth.json'),
	JSON.stringify({
		...BANC_TAKE,
		id: 'ancrer_synth',
		script: 'ancrer',
		latencyMs: undefined,
		wav: 'prise_synth.wav'
	})
);
// No `latencyMs` key at all: the loader must default it to null.
const noLatency = JSON.parse(JSON.stringify(BANC_TAKE));
delete noLatency.latencyMs;
writeFileSync(join(dir, 'banc_synth_no_latency.json'), JSON.stringify(noLatency));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('loadTake', () => {
	it('loads a banc take with null latencyMs and a numeric rootString', () => {
		const take = loadTake(dir, 'banc_synth.json');
		expect(take.meta.latencyMs).toBeNull();
		expect(typeof take.events[0].voicing.rootString).toBe('number');
		expect(take.meta.firstBeatSec).toBe(277);
		expect(take.meta.wav).toBe(join(dir, 'prise_synth.wav'));
		expect(take.events).toHaveLength(1);
		expect(take.events[0].kind).toBe('chord');
		expect(take.events[0].timeSec).toBe(MARKER_AT_SEC);
	});

	it('defaults an absent latencyMs to null', () => {
		expect(loadTake(dir, 'banc_synth_no_latency.json').meta.latencyMs).toBeNull();
	});
});

describe('readWavFile', () => {
	it('reads the shared wav at 16 kHz', () => {
		const wav = readWavFile(join(dir, 'prise_synth.wav'));
		expect(wav.sampleRate).toBe(SAMPLE_RATE);
		expect(wav.samples.length).toBe(DURATION_SEC * SAMPLE_RATE);
	});
});

describe('segmentOf', () => {
	it('extracts the marker at its absolute offset in the take', () => {
		const wav = readWavFile(join(dir, 'prise_synth.wav'));
		let max = 0;
		for (const v of segmentOf(wav, MARKER_AT_SEC, MARKER_AT_SEC + MARKER_LEN_SEC))
			max = Math.max(max, Math.abs(v));
		expect(max).toBeGreaterThan(0.9);
	});

	it('finds only silence before the marker', () => {
		const wav = readWavFile(join(dir, 'prise_synth.wav'));
		let max = 0;
		for (const v of segmentOf(wav, 0, 0.5)) max = Math.max(max, Math.abs(v));
		expect(max).toBeLessThan(0.1);
	});
});
