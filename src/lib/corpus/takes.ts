// Durable module (ported from the spike `spike/triades-detection`, except the
// file format was already durable there): scripted takes and the labelled
// corpus format. A take is one WAV plus one JSON sidecar.

import {
	GBE_OPEN_MIDI,
	GBE_STRINGS,
	MAX_FRET,
	rootNote,
	triadKey,
	triadName,
	voicingsOf,
	type GbeString,
	type Triad,
	type Voicing
} from './triads.ts';
import { STANDARD_TUNING, pitchOfMidi, type StringNumber } from '../domain/music/index.ts';

export type Script = 'ancrer' | 'relier' | 'noter' | 'forme';
export type Style = 'plaque' | 'arpege' | 'seule';
export type InputKind = 'di' | 'micro';
/** What still sounds when the event is played. */
export type Ringing = 'none' | 'root' | 'chord';

export const SCRIPTS: readonly Script[] = ['relier', 'ancrer', 'noter', 'forme'];
export const STYLES: readonly Style[] = ['plaque', 'arpege', 'seule'];

export const SCRIPT_LABEL: Record<Script, string> = {
	ancrer: 'Ancrer la fondamentale',
	relier: 'Relier les formes',
	noter: 'Matrice de notes',
	forme: 'Run de forme (montée du manche)'
};

export const STYLE_LABEL: Record<Style, string> = {
	plaque: 'plaqué',
	arpege: 'arpégé',
	seule: 'notes seules'
};

export const BEATS_PER_BAR = 4;
export const COUNT_IN_BEATS = 4;

/** Frets 0–15: the whole useful range of the judge, one bar each in the `noter` script. */
export const MATRIX_FRETS = 16;

/**
 * A movable chord shape, as base frets per string, low to high (`-1` = muted string, `0` = open).
 * The `forme` run plays it at every position from `fromFret` up the neck, one chord per 2 beats —
 * any strings (adjacent or not), any count, shapes unknown to the protocol included.
 */
export interface ShapeSubject {
	/**
	 * Base frets per string, low to high (string 6 … 1); -1 = muted, 0 = open. Entered **as played at
	 * the starting position**: the run starts at the lowest played fret (the barre) and moves up.
	 */
	frets: number[];
	/** Starting position; derived from the shape when absent (the lowest played fret). */
	fromFret?: number;
}

/** The position a shape run starts at: the given `fromFret`, or the shape's lowest played fret. */
export function shapeStartFret(shape: ShapeSubject): number {
	if (shape.fromFret !== undefined) return shape.fromFret;
	const played = shape.frets.filter((f) => f >= 0);
	return Math.min(...played);
}

/** What a script plays: a triad ('ancrer', 'relier'), one string ('noter'), or a shape ('forme'). */
export interface Subject {
	triad?: Triad;
	/** Guitar string number, 1 = high e … 6 = low E. */
	string?: StringNumber;
	shape?: ShapeSubject;
}

/** The single-note voicing of a `noter` event: the note alone, on its string. */
export interface LoneVoicing {
	chord: string;
	root: string;
	quality: 'major';
	rootString: StringNumber;
	frets: [number];
	midi: [number];
}

export interface PlannedEvent {
	/** Beat index from the end of the count-in. */
	beat: number;
	kind: 'chord' | 'root';
	voicing: Voicing | LoneVoicing;
	previous: Voicing | LoneVoicing | null;
	ringing: Ringing;
}

export interface Cue {
	beat: number;
	text: string;
}

export interface Plan {
	events: PlannedEvent[];
	cues: Cue[];
	/** Length after the count-in, in beats. */
	beats: number;
}

/** The 3 inversions up the neck, then back down; the top one is played once. */
export function linkedShapes(triad: Triad): Voicing[] {
	const up = voicingsOf(triad);
	return [...up, ...up.slice(0, -1).reverse()];
}

/** One chord per bar on beat 1, the previous one left ringing. */
function chordPerBar(voicings: Voicing[]): Plan {
	const events = voicings.map((voicing, i): PlannedEvent => ({
		beat: i * BEATS_PER_BAR,
		kind: 'chord',
		voicing,
		previous: voicings[i - 1] ?? null,
		ringing: i === 0 ? 'none' : 'chord'
	}));
	return { events, cues: [], beats: voicings.length * BEATS_PER_BAR };
}

function requireTriad(subject: Subject): Triad {
	if (!subject.triad) throw new Error('This script needs a triad');
	return subject.triad;
}

function requireShape(subject: Subject): ShapeSubject {
	if (!subject.shape) throw new Error('The forme script needs a shape (frets per string)');
	return subject.shape;
}

function requireString(subject: Subject): StringNumber {
	if (!subject.string || STANDARD_TUNING[subject.string] === undefined) {
		throw new Error('The noter script needs a string (1–6)');
	}
	return subject.string;
}

/** Every fret of one string, played alone: one note per bar, cases 0–15. */
function noteMatrix(string: StringNumber): Plan {
	const events: PlannedEvent[] = [];
	for (let fret = 0; fret < MATRIX_FRETS; fret++) {
		const midi = STANDARD_TUNING[string] + fret;
		const name = pitchOfMidi(midi);
		events.push({
			beat: fret * BEATS_PER_BAR,
			kind: 'root',
			voicing: {
				chord: name,
				root: name,
				quality: 'major',
				rootString: string,
				frets: [fret],
				midi: [midi]
			},
			previous: null,
			ringing: 'none'
		});
	}
	return { events, cues: [], beats: MATRIX_FRETS * BEATS_PER_BAR };
}

/**
 * The `forme` run: the shape played at every position from `fromFret` up to MAX_FRET (and within
 * the judge's note range), one chord per 2 beats, each damped before the next. The chord label is
 * derived from the lowest note at `fromFret` (best effort — the run measures detection of the
 * shape, not the label).
 */
function shapeRun(shape: ShapeSubject): Plan {
	const from = shapeStartFret(shape);
	// frets[i] is string 6-i (low to high); -1 = muted. Played strings, low to high:
	const played = shape.frets
		.map((f, i) => ({ fret: f, string: (6 - i) as StringNumber }))
		.filter((x) => x.fret >= 0);
	if (played.length < 2) throw new Error('The forme shape needs at least two played strings');
	const events: PlannedEvent[] = [];
	const cues: Cue[] = [];
	for (let p = 0; from + p <= MAX_FRET; p++) {
		// Every played fret moves up by p (an open string becomes barred at p).
		const frets = played.map((x) => x.fret + p);
		const midi = played.map((x, i) => STANDARD_TUNING[x.string] + frets[i]);
		if (midi.some((m) => m > 84)) break; // NOTE_HI of the judge's range
		const third = (midi[1] - midi[0] + 12) % 12;
		const triad: Triad = {
			root: pitchOfMidi(midi[0]),
			quality: third === 3 ? 'minor' : 'major'
		};
		events.push({
			beat: p * 2,
			kind: 'chord',
			voicing: {
				triad,
				rootString: played[0].string,
				frets,
				midi,
				strings: played.map((x) => x.string)
			},
			previous: null,
			ringing: 'none'
		});
		cues.push({ beat: p * 2, text: `case ${from + p}` });
	}
	if (events.length === 0) throw new Error('The shape fits no position from this fret');
	return { events, cues, beats: events.length * 2 };
}

export function planTake(script: Script, subject: Subject): Plan {
	if (script === 'noter') return noteMatrix(requireString(subject));
	if (script === 'forme') return shapeRun(requireShape(subject));
	const triad = requireTriad(subject);
	if (script === 'relier') return chordPerBar(linkedShapes(triad));
	// ancrer: root alone on beat 1, the chord (strummed or arpeggiated) on beat 3.
	const shapes = voicingsOf(triad);
	const events: PlannedEvent[] = [];
	shapes.forEach((voicing, i) => {
		events.push({
			beat: i * BEATS_PER_BAR,
			kind: 'root',
			voicing,
			previous: shapes[i - 1] ?? null,
			ringing: i === 0 ? 'none' : 'chord'
		});
		events.push({
			beat: i * BEATS_PER_BAR + 2,
			kind: 'chord',
			voicing,
			previous: null,
			ringing: 'root'
		});
	});
	return { events, cues: [], beats: shapes.length * BEATS_PER_BAR };
}

/** Groups takes of one kind for the progress table: relier_Fsm_plaque_di. */
export function takeKey(script: Script, subject: string, style: Style, input: InputKind): string {
	return `${script}_${subject}_${style}_${input}`;
}

/** The subject part of the take key: the triad ('Fsm') or the string ('E'…'e'). */
export function subjectKey(script: Script, subject: Subject): string {
	if (script === 'forme') {
		const shape = requireShape(subject);
		const frets = shape.frets.map((f) => (f < 0 ? 'x' : String(f))).join('');
		return `forme_${frets}@${shapeStartFret(shape)}`;
	}
	if (script === 'noter') {
		const labels: Record<StringNumber, string> = { 6: 'E', 5: 'A', 4: 'D', 3: 'G', 2: 'B', 1: 'e' };
		return labels[requireString(subject)];
	}
	return triadKey(requireTriad(subject));
}

// ---- File format -------------------------------------------------------------

export const CORPUS_FORMAT = 'neckspert-triads-corpus';
export const CORPUS_VERSION = 1;

export interface VoicingRecord {
	chord: string;
	root: string;
	quality: Triad['quality'];
	/** The string carrying the root — a G-B-E string, or a string number for a lone note. */
	rootString: GbeString | StringNumber;
	/** Frets of the played strings, low to high — or the lone note for a `noter` event. */
	frets: number[];
	/** Midi of the played strings, low to high — or the lone note for a `noter` event. */
	midi: number[];
	/** The played strings (low to high), when the voicing is not the G/B/E one. */
	strings?: StringNumber[];
}

export interface CorpusEvent {
	index: number;
	kind: 'chord' | 'root';
	/** The chord of the event; for 'root', the chord whose root is played alone. */
	voicing: VoicingRecord;
	/** For 'root': the single note played. */
	note: { string: GbeString | StringNumber; fret: number; midi: number } | null;
	previous: VoicingRecord | null;
	ringing: Ringing;
	/** Beat index from the first click (count-in included). */
	beat: number;
	/** Scheduled click time in WAV seconds. Latency not applied (see latencyMs). */
	timeSec: number;
	/** False when the player marked the event as badly played. */
	ok: boolean;
}

export interface TakeFile {
	format: typeof CORPUS_FORMAT;
	version: typeof CORPUS_VERSION;
	id: string;
	key: string;
	recordedAt: string;
	script: Script;
	style: Style;
	/** Chord name of the take, or null. */
	triad: string | null;
	/** The run's shape, for `forme` takes; null otherwise. */
	shape: ShapeSubject | null;
	/** Chord names of the grid, or null — kept for v1 format compatibility, always null. */
	grid: string[] | null;
	input: {
		kind: InputKind;
		deviceLabel: string;
		sampleRate: number;
		channelCount: number;
		/** Gain the app applies to a built-in mic. The WAV is raw, without it. */
		builtInGain: number | null;
	};
	guitar: string;
	tempoBpm: number;
	beatsPerBar: number;
	countInBeats: number;
	/** Calibrated detection latency (onset − click) at recording time, or null. */
	latencyMs: number | null;
	/** Time of the first click (beat 0) in WAV seconds. */
	firstBeatSec: number;
	durationSec: number;
	wav: string;
	events: CorpusEvent[];
	remark: string;
}

export function voicingRecord(voicing: Voicing | LoneVoicing): VoicingRecord {
	if ('triad' in voicing) {
		return {
			chord: triadName(voicing.triad),
			root: voicing.triad.root,
			quality: voicing.triad.quality,
			rootString: voicing.rootString,
			frets: [...voicing.frets],
			midi: [...voicing.midi],
			...('strings' in voicing && voicing.strings ? { strings: [...voicing.strings] } : {})
		};
	}
	return {
		chord: voicing.chord,
		root: voicing.root,
		quality: voicing.quality,
		rootString: voicing.rootString,
		frets: [voicing.frets[0]],
		midi: [voicing.midi[0]]
	};
}

/** The note played alone: the root of a voicing, or the lone note itself. */
function loneNote(voicing: Voicing | LoneVoicing): {
	string: GbeString | StringNumber;
	fret: number;
	midi: number;
} {
	if ('triad' in voicing) return rootNote(voicing);
	return { string: voicing.rootString, fret: voicing.frets[0], midi: voicing.midi[0] };
}

export function corpusEvents(
	plan: Plan,
	firstBeatSec: number,
	secondsPerBeat: number
): CorpusEvent[] {
	return plan.events.map((event, index) => {
		const beat = COUNT_IN_BEATS + event.beat;
		return {
			index,
			kind: event.kind,
			voicing: voicingRecord(event.voicing),
			note: event.kind === 'root' ? loneNote(event.voicing) : null,
			previous: event.previous ? voicingRecord(event.previous) : null,
			ringing: event.ringing,
			beat,
			timeSec: firstBeatSec + beat * secondsPerBeat,
			ok: true
		};
	});
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
	const buffer = new ArrayBuffer(44 + samples.length * 2);
	const view = new DataView(buffer);
	const ascii = (offset: number, text: string) => {
		for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
	};
	ascii(0, 'RIFF');
	view.setUint32(4, 36 + samples.length * 2, true);
	ascii(8, 'WAVE');
	ascii(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	ascii(36, 'data');
	view.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) {
		const s = Math.max(-1, Math.min(1, samples[i]));
		view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
	}
	return buffer;
}
