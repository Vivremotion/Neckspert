// Durable module (ported from the spike `spike/triades-detection`, except the
// file format was already durable there): scripted takes and the labelled
// corpus format. A take is one WAV plus one JSON sidecar.

import {
	rootNote,
	triadKey,
	triadName,
	voicingsOf,
	type GbeString,
	type Triad,
	type Voicing
} from './triads.ts';

export type Script = 'ancrer' | 'relier';
export type Style = 'plaque' | 'arpege';
export type InputKind = 'di' | 'micro';
/** What still sounds when the event is played. */
export type Ringing = 'none' | 'root' | 'chord';

export const SCRIPTS: readonly Script[] = ['relier', 'ancrer'];
export const STYLES: readonly Style[] = ['plaque', 'arpege'];

export const SCRIPT_LABEL: Record<Script, string> = {
	ancrer: 'Ancrer la fondamentale',
	relier: 'Relier les formes'
};

export const STYLE_LABEL: Record<Style, string> = {
	plaque: 'plaqué',
	arpege: 'arpégé'
};

export const BEATS_PER_BAR = 4;
export const COUNT_IN_BEATS = 4;

export interface PlannedEvent {
	/** Beat index from the end of the count-in. */
	beat: number;
	kind: 'chord' | 'root';
	voicing: Voicing;
	previous: Voicing | null;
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

export function planTake(script: Script, subject: { triad: Triad }): Plan {
	if (script === 'relier') return chordPerBar(linkedShapes(subject.triad));
	// ancrer: root alone on beat 1, the chord (strummed or arpeggiated) on beat 3.
	const shapes = voicingsOf(subject.triad);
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

// ---- File format -------------------------------------------------------------

export const CORPUS_FORMAT = 'neckspert-triads-corpus';
export const CORPUS_VERSION = 1;

export interface VoicingRecord {
	chord: string;
	root: string;
	quality: Triad['quality'];
	rootString: GbeString;
	/** G, B, E. */
	frets: [number, number, number];
	/** G, B, E. */
	midi: [number, number, number];
}

export interface CorpusEvent {
	index: number;
	kind: 'chord' | 'root';
	/** The chord of the event; for 'root', the chord whose root is played alone. */
	voicing: VoicingRecord;
	/** For 'root': the single note played. */
	note: { string: GbeString; fret: number; midi: number } | null;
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

export function voicingRecord(voicing: Voicing): VoicingRecord {
	return {
		chord: triadName(voicing.triad),
		root: voicing.triad.root,
		quality: voicing.triad.quality,
		rootString: voicing.rootString,
		frets: [...voicing.frets],
		midi: [...voicing.midi]
	};
}

export function corpusEvents(
	plan: Plan,
	firstBeatSec: number,
	secondsPerBeat: number
): CorpusEvent[] {
	return plan.events.map((event, index) => {
		const beat = COUNT_IN_BEATS + event.beat;
		const root = rootNote(event.voicing);
		return {
			index,
			kind: event.kind,
			voicing: voicingRecord(event.voicing),
			note: event.kind === 'root' ? root : null,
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
