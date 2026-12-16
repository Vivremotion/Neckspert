/**
 * Synthesizes a take by superposition: the matrix's lone-note samples (sliceNotes) are placed
 * over the real take's events — every `ok` event's voicing notes are looked up by midi, gained
 * from the empirical rms distribution of the matrix, and added into a buffer of the real take's
 * duration. The synthesis is deterministic: mulberry32 seeded from the take id (an option
 * `seed` overrides), one jitter and one velocity gain drawn per note, in event order. Only
 * clamping bounds the sum — no normalization — so the produced wav stays comparable to a real
 * recording. The produced take keeps the real take's events verbatim (including `ok: false`),
 * with `id` suffixed `_synth` and `style` suffixed `-synth`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
	BEATS_PER_BAR,
	CORPUS_FORMAT,
	CORPUS_VERSION,
	type Script,
	type Style,
	type TakeFile
} from '../../src/lib/corpus/takes.ts';
import type { LoadedTake, TakeEvent } from './loadTake.ts';
import type { NoteSample } from './notes.ts';
import { writeWav } from './wavWrite.ts';

export interface SynthetizeOptions {
	/** Overrides the seed derived from the take id. */
	seed?: number;
	/** Étouffé: each note decays by MUTE_DB across the MUTE_MS after its attack. */
	mute?: boolean;
}

// ---- Physical constants: the one place to tune the synthesis's physics ------------------------

/** Per-note timing imprecision, ±, around the scheduled attack (or arpège step). */
const JITTER_MS = 20;

/** No attack may land this close before the next event's scheduled time. */
const GUARD_MS = 250;

/** The étouffé envelope drops by this many dB across the mute span. */
const MUTE_DB = -20;

/** The mute span: the étouffé envelope reaches MUTE_DB this long after the attack. */
const MUTE_MS = 300;

/** sliceNotes keeps this much quiet lead-in before each attack; aligning on it puts the attack on time. */
const LEAD_IN_S = 0.05;

/** Without a recorded durationSec, the buffer rings this long after the last event. */
const TAIL_S = 2;

/** mulberry32: 32-bit PRNG, small and deterministic — enough for jitter and velocity picks. */
function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** FNV-1a: the take id hashed into a 32-bit seed, so the same take synthesizes the same way. */
function seedFromId(id: string): number {
	let hash = 2166136261 >>> 0;
	for (let i = 0; i < id.length; i++) {
		hash ^= id.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
}

function seedOf(realTake: LoadedTake, options: SynthetizeOptions): number {
	return options.seed ?? seedFromId(realTake.meta.id);
}

function durationSecOf(realTake: LoadedTake): number {
	const events = realTake.events;
	const lastSec =
		events.length > 0 ? events[events.length - 1].timeSec : realTake.meta.firstBeatSec;
	return (realTake.meta as { durationSec?: number }).durationSec ?? lastSec + TAIL_S;
}

/**
 * The string a voicing note prefers its matrix sample on: the event's lone note when it is the
 * one missing (a `noter`-style root event), else the voicing's root string when the midi is the
 * root's. Chord upper voices carry no string, so they fall back to same-midi-alone.
 */
function preferredStringOf(event: TakeEvent, midi: number): number | null {
	if (event.note && event.note.midi === midi && typeof event.note.string === 'number') {
		return event.note.string;
	}
	if (event.voicing.midi[0] === midi && typeof event.voicing.rootString === 'number') {
		return event.voicing.rootString;
	}
	return null;
}

/** Same midi and same string if it exists, else same midi alone; missing, an error naming both. */
function lookupNote(
	realTake: LoadedTake,
	notes: readonly NoteSample[],
	midi: number,
	preferString: number | null
): NoteSample {
	const candidates = notes.filter((note) => note.midi === midi);
	const exact =
		preferString === null ? undefined : candidates.find((note) => note.string === preferString);
	const note = exact ?? candidates[0];
	if (!note) {
		throw new Error(`No matrix note for midi ${midi} in take ${realTake.meta.id}`);
	}
	return note;
}

/** Adds one matrix note into the buffer, its attack landing on `attackSec`, gained and clamped. */
function addNote(
	buffer: Float32Array,
	rate: number,
	note: NoteSample,
	attackSec: number,
	gain: number,
	mute: boolean
): void {
	const srcRate = note.sampleRate;
	const srcLen = note.samples.length;
	const attackOffset = Math.round(LEAD_IN_S * rate);
	const startIdx = Math.round(attackSec * rate) - attackOffset;
	const outLen = Math.round((srcLen * rate) / srcRate);
	for (let m = 0; m < outLen; m++) {
		const dst = startIdx + m;
		if (dst < 0 || dst >= buffer.length) continue;
		// Linear interpolation covers a matrix recorded at another rate than the target take.
		const p = (m * srcRate) / rate;
		const i0 = Math.min(Math.floor(p), srcLen - 1);
		const frac = p - i0;
		const s0 = note.samples[i0];
		let v = (s0 + (note.samples[Math.min(i0 + 1, srcLen - 1)] - s0) * frac) * gain;
		if (mute) {
			const sinceAttackSec = (m - attackOffset) / rate;
			if (sinceAttackSec > 0) {
				v *= Math.pow(10, (MUTE_DB / 20) * (sinceAttackSec / (MUTE_MS / 1000)));
			}
		}
		buffer[dst] += v;
	}
}

/**
 * The superposition itself: the produced samples, at the real take's rate, over its duration.
 * Plaqué (every style but `arpege`) starts each voicing note at `timeSec + jitter`; an arpégé
 * starts note k at `timeSec + k · secondsPerBeat ± jitter`. The jitter stays bounded: no attack
 * lands after the next event's `timeSec` − GUARD_MS.
 */
export function superpose(
	realTake: LoadedTake,
	notes: readonly NoteSample[],
	options: SynthetizeOptions = {}
): Float32Array {
	if (notes.length === 0) {
		throw new Error(`No matrix notes to superpose into take ${realTake.meta.id}`);
	}
	const rate = realTake.meta.input.sampleRate;
	const buffer = new Float32Array(Math.round(durationSecOf(realTake) * rate));
	const rand = mulberry32(seedOf(realTake, options));
	const rmsPool = notes.map((note) => note.rms);
	const beatSec = 60 / realTake.meta.tempoBpm;
	const arpege = realTake.meta.style === 'arpege';
	for (let i = 0; i < realTake.events.length; i++) {
		const event = realTake.events[i];
		if (!event.ok) continue;
		const next = realTake.events[i + 1];
		const limit = next ? next.timeSec - GUARD_MS / 1000 : Infinity;
		for (let k = 0; k < event.voicing.midi.length; k++) {
			const midi = event.voicing.midi[k];
			const note = lookupNote(realTake, notes, midi, preferredStringOf(event, midi));
			const jitter = (rand() * 2 - 1) * (JITTER_MS / 1000);
			const gain = rmsPool[Math.floor(rand() * rmsPool.length)];
			const attackSec = Math.min(event.timeSec + jitter + (arpege ? k * beatSec : 0), limit);
			addNote(buffer, rate, note, attackSec, gain, options.mute ?? false);
		}
	}
	return buffer;
}

/** The produced take: the real take's metadata with `_synth` id, `-synth` style, verbatim events. */
export function synthetizeTake(
	realTake: LoadedTake,
	notes: readonly NoteSample[],
	options: SynthetizeOptions = {}
): TakeFile {
	const id = `${realTake.meta.id}_synth`;
	return {
		format: CORPUS_FORMAT,
		version: CORPUS_VERSION,
		id,
		key: `synth_${realTake.meta.id}`,
		recordedAt: new Date().toISOString(),
		script: realTake.meta.script as Script,
		// The suffix marks the take as synthesized; the format keeps the field a style string.
		style: `${realTake.meta.style}-synth` as Style,
		triad: null,
		grid: null,
		// The input verbatim — builtInGain included: the harness judges a take at
		// `builtInGain ?? 1`, and a twin judged at another gain than its real twin would
		// open a spurious systematic twin gap.
		input: { ...realTake.meta.input } as TakeFile['input'],
		guitar: realTake.meta.guitar,
		tempoBpm: realTake.meta.tempoBpm,
		beatsPerBar: BEATS_PER_BAR,
		countInBeats: realTake.meta.countInBeats,
		latencyMs: realTake.meta.latencyMs,
		firstBeatSec: realTake.meta.firstBeatSec,
		durationSec: durationSecOf(realTake),
		wav: `${id}.wav`,
		// The events carry the corpus's loose string typing (name or number); kept verbatim.
		events: realTake.events as unknown as TakeFile['events'],
		remark: `Synthétisé depuis ${realTake.meta.id} (superposition des notes de la matrice, graine ${seedOf(realTake, options)}).`
	};
}

/** Writes the take's json (indented) and its 16-bit PCM mono wav, as the corpus stores them. */
export function writeTake(dir: string, take: TakeFile, samples: Float32Array): void {
	const dirPath = resolve(dir);
	mkdirSync(dirPath, { recursive: true });
	writeFileSync(join(dirPath, `${take.id}.json`), JSON.stringify(take, null, '\t'));
	writeWav(join(dirPath, take.wav), samples, take.input.sampleRate);
}
