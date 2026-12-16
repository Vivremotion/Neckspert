/**
 * Cuts a `noter` matrix take into labelled lone-note samples, offline: per `ok` event with a
 * note, the wav window from 50 ms before the scheduled `timeSec` to 200 ms before the next
 * recorded event (the last note rings until `durationSec` − 100 ms), the attack detected inside
 * as the first sample above 10 % of the window's local max, and the rms measured on the 200 ms
 * after that attack. Events marked `ok: false` and notes whose level falls under a fixed floor
 * come back in `skipped` with their reason — never dropped silently.
 */
import type { StringNumber } from '../../src/lib/domain/music/index.ts';
import { loadTake, readWavFile, segmentOf } from './loadTake.ts';

export interface NoteSample {
	midi: number;
	string: StringNumber;
	fret: number;
	/** The detected attack, in wav seconds. */
	startSec: number;
	/** The window's samples, from 50 ms before `timeSec` to the next event minus 200 ms. */
	samples: Float32Array;
	sampleRate: number;
	/** The rms of the 200 ms after the attack. */
	rms: number;
}

export interface SkippedNote {
	/** The event's index in the take. */
	index: number;
	reason: string;
}

/** Lead-in kept before the scheduled `timeSec`, so the attack's onset stays inside the window. */
const LEAD_IN_S = 0.05;

/** Guard before the next event: its attack must not bleed into this note's window. */
const NEXT_GUARD_S = 0.2;

/** The last note of the take rings until this far before the wav's end. */
const LAST_GUARD_S = 0.1;

/** The rms is measured on this span right after the detected attack. */
const RMS_SPAN_S = 0.2;

/** The attack is the first sample above this share of the window's local max. */
const ATTACK_RATIO = 0.1;

/** Below this rms the note counts as inaudible — no silent passing of dead takes. */
const LEVEL_FLOOR = 1e-3;

/** A matrix note carries its string as a number 1–6 (1 = high e); anything else is a bug. */
function stringNumberOf(value: string | number): StringNumber {
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 6) {
		throw new Error(`Expected a string number 1-6, got ${JSON.stringify(value)}`);
	}
	return value as StringNumber;
}

export function sliceNotes(
	dir: string,
	jsonName: string
): {
	notes: NoteSample[];
	skipped: SkippedNote[];
} {
	const take = loadTake(dir, jsonName);
	const wav = readWavFile(take.meta.wav);
	const wavSec = wav.samples.length / wav.sampleRate;
	const durationSec = (take.meta as { durationSec?: number }).durationSec ?? wavSec;
	const notes: NoteSample[] = [];
	const skipped: SkippedNote[] = [];
	for (let i = 0; i < take.events.length; i++) {
		const event = take.events[i];
		if (!event.note) continue;
		if (!event.ok) {
			skipped.push({ index: event.index, reason: 'ok_false' });
			continue;
		}
		// Every recorded event delimits the previous note's window, played or not.
		const next = take.events[i + 1];
		const from = Math.max(0, event.timeSec - LEAD_IN_S);
		const to = next ? next.timeSec - NEXT_GUARD_S : Math.min(durationSec - LAST_GUARD_S, wavSec);
		const samples = segmentOf(wav, from, to);
		let max = 0;
		for (const v of samples) max = Math.max(max, Math.abs(v));
		const attackThreshold = max * ATTACK_RATIO;
		let attackIdx = -1;
		for (let j = 0; j < samples.length; j++) {
			if (Math.abs(samples[j]) > attackThreshold) {
				attackIdx = j;
				break;
			}
		}
		const rmsSpan = Math.min(
			attackIdx < 0 ? 0 : samples.length - attackIdx,
			Math.round(RMS_SPAN_S * wav.sampleRate)
		);
		let sumSquares = 0;
		for (let j = 0; j < rmsSpan; j++) sumSquares += samples[attackIdx + j] * samples[attackIdx + j];
		const rms = rmsSpan > 0 ? Math.sqrt(sumSquares / rmsSpan) : 0;
		if (attackIdx < 0 || rms < LEVEL_FLOOR) {
			skipped.push({ index: event.index, reason: 'level' });
			continue;
		}
		notes.push({
			midi: event.note.midi,
			string: stringNumberOf(event.note.string),
			fret: event.note.fret,
			startSec: from + attackIdx / wav.sampleRate,
			samples,
			sampleRate: wav.sampleRate,
			rms
		});
	}
	return { notes, skipped };
}
