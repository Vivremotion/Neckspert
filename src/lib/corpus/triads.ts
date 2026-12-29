// Durable module (ported from the spike `spike/triades-detection`): triads on
// G-B-E for the detection corpus. Plain TS with no path aliases, so the offline
// evaluator can import it straight from Node.

export type Quality = 'major' | 'minor';
export type GbeString = 'G' | 'B' | 'E';
/** Any string, by number (1 = high e … 6 = low E); GBE names still work. */
export type AnyString = GbeString | 1 | 2 | 3 | 4 | 5 | 6;

export interface Triad {
	/** Spelled root: 'D', 'F#', 'Eb'. */
	root: string;
	quality: Quality;
}

/** A close voicing, one note per string, low to high. */
export interface Voicing {
	triad: Triad;
	/** The string carrying the root names the inversion: a G/B/E name, or a string number (1 = high e). */
	rootString: AnyString;
	/** Frets of the played strings, low to high; parallel to `midi`. */
	frets: number[];
	/** Midi of the played strings, low to high; parallel to `frets`. */
	midi: number[];
	/** The played strings (low to high), when not the G/B/E default. */
	strings?: (1 | 2 | 3 | 4 | 5 | 6)[];
}

export const GBE_STRINGS: readonly GbeString[] = ['G', 'B', 'E'];
export const GBE_OPEN_MIDI: Record<GbeString, number> = { G: 55, B: 59, E: 64 };
export const MAX_FRET = 15;

const PITCH_CLASS: Record<string, number> = {
	C: 0,
	'C#': 1,
	Db: 1,
	D: 2,
	'D#': 3,
	Eb: 3,
	E: 4,
	F: 5,
	'F#': 6,
	Gb: 6,
	G: 7,
	'G#': 8,
	Ab: 8,
	A: 9,
	'A#': 10,
	Bb: 10,
	B: 11
};

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Class content, then the triads of « I Only Have Eyes for You », lines 1–2. */
export const PROTOCOL_TRIADS: readonly Triad[] = [
	{ root: 'D', quality: 'major' },
	{ root: 'A', quality: 'major' },
	{ root: 'F#', quality: 'minor' },
	{ root: 'D', quality: 'minor' },
	{ root: 'G', quality: 'major' },
	{ root: 'C', quality: 'major' },
	{ root: 'F', quality: 'major' },
	{ root: 'E', quality: 'minor' },
	{ root: 'Eb', quality: 'minor' },
	{ root: 'Ab', quality: 'major' }
];

export function pitchClass(root: string): number {
	const pc = PITCH_CLASS[root];
	if (pc === undefined) throw new Error(`Unknown root ${root}`);
	return pc;
}

export function triadName(triad: Triad): string {
	return triad.root + (triad.quality === 'minor' ? 'm' : '');
}

/** Safe in file names: F#m → Fsm. */
export function triadKey(triad: Triad): string {
	return triadName(triad).replace('#', 's');
}

/** 'Dm', 'F#', 'Ebm' → Triad. */
export function parseTriad(name: string): Triad {
	const match = /^([A-G](?:#|b)?)(m?)$/.exec(name.trim());
	if (!match) throw new Error(`Not a triad: ${name}`);
	pitchClass(match[1]);
	return { root: match[1], quality: match[2] === 'm' ? 'minor' : 'major' };
}

export function sameTriad(a: Triad, b: Triad): boolean {
	return pitchClass(a.root) === pitchClass(b.root) && a.quality === b.quality;
}

export function sameVoicing(a: Voicing, b: Voicing): boolean {
	return a.midi.every((m, i) => m === b.midi[i]);
}

export function parallel(triad: Triad): Triad {
	return { root: triad.root, quality: triad.quality === 'major' ? 'minor' : 'major' };
}

export function noteName(midi: number): string {
	return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

const STRING_FR: Record<string, string> = {
	G: 'sol',
	B: 'si',
	E: 'mi',
	'1': 'mi',
	'2': 'si',
	'3': 'sol',
	'4': 'ré',
	'5': 'la',
	'6': 'mi'
};

export function stringLabel(string: AnyString): string {
	return STRING_FR[string];
}

/** « D · fondamentale sur si ». */
export function voicingLabel(voicing: Voicing): string {
	return `${triadName(voicing.triad)} · fondamentale sur ${STRING_FR[voicing.rootString]}`;
}

function degrees(quality: Quality): [number, number, number] {
	return quality === 'major' ? [0, 4, 7] : [0, 3, 7];
}

/** Chord degrees (as semitones above the root) from G to E for each root string. */
function stack(quality: Quality, rootString: GbeString): [number, number, number] {
	const [r, third, fifth] = degrees(quality);
	if (rootString === 'G') return [r, third, fifth];
	if (rootString === 'B') return [fifth, r, third];
	return [third, fifth, r];
}

/** Every close voicing of the triad on G-B-E with frets 0..MAX_FRET, low to high. */
export function voicingsOf(triad: Triad): Voicing[] {
	const rootPc = pitchClass(triad.root);
	const out: Voicing[] = [];
	for (const rootString of GBE_STRINGS) {
		const steps = stack(triad.quality, rootString);
		const bottomPc = (rootPc + steps[0]) % 12;
		for (let g = GBE_OPEN_MIDI.G; g <= GBE_OPEN_MIDI.G + MAX_FRET; g++) {
			if (g % 12 !== bottomPc) continue;
			const midi: [number, number, number] = [g, 0, 0];
			for (let i = 1; i < 3; i++) {
				const pc = (rootPc + steps[i]) % 12;
				let m = midi[i - 1] + 1;
				while (m % 12 !== pc) m++;
				midi[i] = m;
			}
			const frets = midi.map((m, i) => m - GBE_OPEN_MIDI[GBE_STRINGS[i]]) as [
				number,
				number,
				number
			];
			if (frets.every((f) => f >= 0 && f <= MAX_FRET)) {
				out.push({ triad, rootString, frets, midi });
			}
		}
	}
	return out.sort((a, b) => meanFret(a) - meanFret(b) || a.midi[0] - b.midi[0]);
}

export function meanFret(voicing: Voicing): number {
	return voicing.frets.reduce((a, f) => a + f, 0) / voicing.frets.length;
}

/** The root note of the voicing, on its string (the lowest string of the shape). */
export function rootNote(voicing: Voicing): { string: AnyString; fret: number; midi: number } {
	const i =
		typeof voicing.rootString === 'number'
			? 3 - voicing.rootString
			: GBE_STRINGS.indexOf(voicing.rootString as GbeString);
	return { string: voicing.rootString, fret: voicing.frets[i], midi: voicing.midi[i] };
}
