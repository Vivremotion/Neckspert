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
import { GBE_STRINGS } from '../../src/lib/corpus/triads.ts';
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
 * The string a voicing note prefers its matrix sample on. A root event carries its lone note's
 * string — a number for the matrix, a G/B/E name for ancrer. A chord voicing carries G/B/E
 * string NAMES positionally (midi[0]→G, midi[1]→B, midi[2]→E), so each position's sample is
 * preferred on that voicing's own string; a same-midi root falls back to the voicing's root
 * string. G→3, B→2, E→1 — the StringNumbers of the G, B and E strings.
 */
const GBE_STRING_NUMBER: Record<string, number> = { G: 3, B: 2, E: 1 };

function stringNumberOf(value: string | number): number | null {
	if (typeof value === 'number')
		return Number.isInteger(value) && value >= 1 && value <= 6 ? value : null;
	return GBE_STRING_NUMBER[value] ?? null;
}

function preferredStringOf(event: TakeEvent, midi: number, position: number): number | null {
	// A root event's lone note: the string it names, whichever way the corpus wrote it.
	if (event.kind === 'root' && event.note && event.note.midi === midi) {
		const preferred = stringNumberOf(event.note.string);
		if (preferred !== null) return preferred;
	}
	// A chord voicing's per-position strings: midi[k] sounds on the k-th G/B/E string.
	const positional = stringNumberOf(GBE_STRINGS[position] ?? '');
	if (positional !== null) return positional;
	// A same-midi root of the voicing, when the root string is usable.
	if (event.voicing.midi[0] === midi) {
		const preferred = stringNumberOf(event.voicing.rootString);
		if (preferred !== null) return preferred;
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

/** Taps of the anti-aliasing low-pass applied before decimating a matrix note. */
const AA_TAPS = 63;

/** Per-note cache of low-passed samples by target rate: notes are reused across placements. */
const lowPassCache = new WeakMap<NoteSample, Map<number, Float32Array>>();

/**
 * The note's samples ready to be decimated to `rate`: a windowed-sinc (Hamming) low-pass FIR
 * cutting at 0.4 × rate, so nothing above the target Nyquist folds back into the judged band —
 * a real take at `rate` went through its converter's anti-aliasing filter, the twin must too.
 * Upsampling or same-rate needs no filter (nothing folds) and returns the samples untouched.
 */
function antiAliased(note: NoteSample, rate: number): Float32Array {
	const srcRate = note.sampleRate;
	if (srcRate <= rate) return note.samples;
	let byRate = lowPassCache.get(note);
	if (!byRate) {
		byRate = new Map();
		lowPassCache.set(note, byRate);
	}
	const cached = byRate.get(rate);
	if (cached) return cached;
	const fc = (0.4 * rate) / srcRate; // cycles per source sample, below the target Nyquist
	const m = (AA_TAPS - 1) / 2;
	const taps = new Float32Array(AA_TAPS);
	let sum = 0;
	for (let i = 0; i < AA_TAPS; i++) {
		const x = i - m;
		const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
		taps[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (AA_TAPS - 1)));
		sum += taps[i];
	}
	for (let i = 0; i < AA_TAPS; i++) taps[i] /= sum;
	const src = note.samples;
	const out = new Float32Array(src.length);
	for (let n = 0; n < src.length; n++) {
		let acc = 0;
		for (let k = 0; k < AA_TAPS; k++) {
			const idx = n + k - m;
			if (idx >= 0 && idx < src.length) acc += taps[k] * src[idx];
		}
		out[n] = acc;
	}
	byRate.set(rate, out);
	return out;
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
	// Decimating without an anti-aliasing low-pass would fold everything above the target
	// Nyquist into the judged band; linear interpolation then covers the rate conversion.
	const src = antiAliased(note, rate);
	const srcLen = src.length;
	const attackOffset = Math.round(LEAD_IN_S * rate);
	const startIdx = Math.round(attackSec * rate) - attackOffset;
	const outLen = Math.round((srcLen * rate) / srcRate);
	// The sample's recorded level IS its velocity (the rms of the 200 ms after its attack):
	// normalize the samples to unit rms first, then apply the drawn rms as the velocity gain —
	// multiplying the raw samples by the draw would square the distribution (vélocité
	// mesurée, pas inventée).
	const velocity = note.rms > 0 ? gain / note.rms : 0;
	for (let m = 0; m < outLen; m++) {
		const dst = startIdx + m;
		if (dst < 0 || dst >= buffer.length) continue;
		const p = (m * srcRate) / rate;
		const i0 = Math.min(Math.floor(p), srcLen - 1);
		const frac = p - i0;
		const s0 = src[i0];
		let v = (s0 + (src[Math.min(i0 + 1, srcLen - 1)] - s0) * frac) * velocity;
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
		// A `root` event sounds its lone note only: an `ancrer` take records the root's whole
		// voicing in the file, but the player struck `event.note` alone.
		const midis = event.kind === 'root' && event.note ? [event.note.midi] : event.voicing.midi;
		for (let k = 0; k < midis.length; k++) {
			const midi = midis[k];
			const note = lookupNote(realTake, notes, midi, preferredStringOf(event, midi, k));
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
