import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readWav } from '../../src/lib/infrastructure/audio/chords/testing/wav.ts';

export interface WavFile {
	sampleRate: number;
	samples: Float32Array;
}

export interface TakeMeta {
	id: string;
	script: string;
	style: string;
	guitar: string;
	input: { kind: string; deviceLabel: string; sampleRate: number };
	tempoBpm: number;
	countInBeats: number;
	latencyMs: number | null;
	firstBeatSec: number;
	wav: string;
}

export interface TakeEvent {
	index: number;
	kind: 'root' | 'chord';
	voicing: {
		chord: string;
		root: string;
		quality: 'major' | 'minor';
		rootString: string | number;
		frets: number[];
		midi: number[];
	};
	note: { string: string; fret: number; midi: number } | null;
	previous: number[] | null;
	ringing: string;
	beat: number;
	timeSec: number;
	ok: boolean;
}

export interface LoadedTake {
	meta: TakeMeta;
	events: TakeEvent[];
}

/** A take JSON on disk, before normalization: `latencyMs` may be absent, the wav path is relative to `dir`. */
type RawTake = Omit<TakeMeta, 'latencyMs' | 'wav'> & {
	latencyMs?: number | null;
	wav: string;
} & LoadedTake;

/**
 * Loads a triad-corpus take: its JSON metadata and events, with the format drifts of the real
 * corpus normalized — an absent `latencyMs` becomes null, and the wav path, left as a relative
 * filename in the JSON, is resolved against `dir`. `rootString` is left as-is (string name or
 * string index); the consumer decides.
 */
export function loadTake(dir: string, jsonName: string): LoadedTake {
	const dirPath = resolve(dir);
	const raw = JSON.parse(readFileSync(resolve(dirPath, jsonName), 'utf8')) as RawTake;
	return {
		meta: { ...raw, latencyMs: raw.latencyMs ?? null, wav: resolve(dirPath, raw.wav) },
		events: raw.events
	};
}

/** Reads a 16-bit PCM mono WAV file, delegating the byte parsing to the production `readWav`. */
export function readWavFile(path: string): WavFile {
	return readWav(readFileSync(path));
}

/** The samples of a time segment of a loaded wav, `[fromSec, toSec)`, at its absolute offset. */
export function segmentOf(wav: WavFile, fromSec: number, toSec: number): Float32Array {
	return wav.samples.subarray(
		Math.round(fromSec * wav.sampleRate),
		Math.round(toSec * wav.sampleRate)
	);
}
