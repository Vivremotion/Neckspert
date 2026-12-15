import type { ChordCandidate } from '../../src/lib/application/ports';
import {
	closeTriadVoicings,
	parseSpelledNote,
	qualityById,
	voicingCandidates,
	voicingOccurrences,
	type StringNumber,
	type StringSet,
	type VoicingOccurrence
} from '../../src/lib/domain/music';
import { toCandidate } from '../../src/lib/infrastructure/audio/chords/testing/synthChord';
import type { TakeEvent } from './loadTake';

/** How a decision may relate to the chord that was played: the spike's relations. */
export type Relation =
	'expected' | 'inversion' | 'octave' | 'quality' | 'previous' | 'other' | 'none';

/** A triad name as the spike's universe spelled it: one spelling per pitch class. */
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** Spelled root string of the corpus takes played on G-B-E, as a StringNumber. */
const ROOT_STRING_OF_NAME: Record<string, StringNumber> = { G: 3, B: 2, E: 1 };

/** closeTriadVoicings order: root on the lowest string, on the highest, on the middle one. */
const GBE_INVERSION_OF: Partial<Record<StringNumber, number>> = { 3: 0, 1: 1, 2: 2 };

/**
 * Same, for the banc takes. Their numeric `rootString` names the string the chord's root sits on,
 * and the triad spans that string and its two neighbours — G-B-E for roots on 1–2, D-G-B for
 * 3–4, low-E-A-D for 5–6 (read off the recorded midi, which matches string + fret exactly).
 */
const NUMERIC_FAMILY_OF: Partial<Record<number, { strings: StringSet; inversionIndex: number }>> = {
	1: { strings: [3, 2, 1], inversionIndex: 1 },
	2: { strings: [3, 2, 1], inversionIndex: 2 },
	3: { strings: [4, 3, 2], inversionIndex: 2 },
	4: { strings: [4, 3, 2], inversionIndex: 0 },
	5: { strings: [6, 5, 4], inversionIndex: 2 },
	6: { strings: [6, 5, 4], inversionIndex: 0 }
};

const GBE_STRINGS: StringSet = [3, 2, 1];

/** Unrelated chords are tested when they sit in the same region of the neck (spike, ±3 frets). */
const NEARBY_FRETS = 3;

/** The strings a voicing lives on, and which close voicing has its root on the given string. */
interface StringFamily {
	strings: StringSet;
	inversionIndex: number;
}

/**
 * The string family of an event's voicing. A string name (`ancrer`/`relier`) is used as-is, the
 * way `realChords.spec.ts` reads its fixtures; a number (`banc`) is the root string, as a
 * StringNumber, on its adjacent-string family the banc takes play on.
 */
function familyOf(rootString: string | number): StringFamily {
	if (typeof rootString === 'number') {
		const family = NUMERIC_FAMILY_OF[rootString];
		if (family === undefined) {
			throw new RangeError(`No banc root string: ${rootString}`);
		}
		return family;
	}
	const string = ROOT_STRING_OF_NAME[rootString];
	if (string === undefined) throw new RangeError(`Unknown root string: ${rootString}`);
	const inversionIndex = GBE_INVERSION_OF[string];
	if (inversionIndex === undefined) throw new RangeError(`No G-B-E root string: ${rootString}`);
	return { strings: GBE_STRINGS, inversionIndex };
}

function chordOf(voicing: TakeEvent['voicing']) {
	return {
		root: parseSpelledNote(voicing.root),
		quality: qualityById(voicing.quality === 'major' ? 'maj' : 'min')
	};
}

/** Every place a chord falls on its string family: the spike's `voicingsOf`. */
function occurrencesOf(voicing: TakeEvent['voicing']): VoicingOccurrence[] {
	const family = familyOf(voicing.rootString);
	const inversions = closeTriadVoicings(chordOf(voicing), family.strings);
	return inversions.flatMap((inversion) => voicingOccurrences(inversion));
}

function meanFret(notes: readonly { fret: number }[]): number {
	return notes.reduce((sum, note) => sum + note.fret, 0) / notes.length;
}

/**
 * A candidate built straight from a recorded voicing, for the takes whose shape does not occur in
 * the close-voicing universe (the banc takes: their `frets` are recorded as played, not as
 * close-voicing positions, so no occurrence ever matches). The judge reads only the notes' midi
 * — the id keeps the recorded frets, and the strings follow the voicing's family when known.
 */
function directCandidate(
	voicing: TakeEvent['voicing'],
	kind: string
): ChordCandidate {
	let strings: readonly number[] = [3, 2, 1];
	try {
		strings = familyOf(voicing.rootString).strings;
	} catch {
		// An unknown root string still yields a candidate: the midi is what the judge reads.
	}
	return {
		id: voicing.frets.join(','),
		kind,
		notes: voicing.midi.map((midi, i) => ({
			string: (strings[i] ?? i + 1) as StringNumber,
			fret: voicing.frets[i] ?? 0,
			midi
		}))
	};
}

/**
 * What the app would weigh an expected voicing against, transposed from `realChords.spec.ts`:
 * the expected occurrence, its other octaves and positions, the nearest occurrence of each other
 * inversion, and each quality one semitone away. A presenter never offers the chord still ringing
 * (the previous one) as a candidate (spec, section 1).
 */
export function productionCandidates(
	event: TakeEvent,
	previousVoicing: TakeEvent['voicing'] | null
): ChordCandidate[] {
	const family = familyOf(event.voicing.rootString);
	const inversions = closeTriadVoicings(chordOf(event.voicing), family.strings);
	const occurrence = voicingOccurrences(inversions[family.inversionIndex]).find(
		(candidate) =>
			candidate.notes.map((note) => note.fret).join(',') === event.voicing.frets.join(',')
	);
	if (!occurrence) {
		// The played shape sits outside the close-voicing universe: build the expected candidate
		// directly from the recorded voicing instead of giving up on the take.
		const previousId = previousVoicing ? previousVoicing.frets.join(',') : null;
		const direct = directCandidate(event.voicing, 'expected');
		return direct.id === previousId ? [] : [direct];
	}
	const previous = previousVoicing ? previousVoicing.frets.join(',') : null;
	return voicingCandidates(occurrence, inversions)
		.map(toCandidate)
		.filter((candidate) => candidate.id !== previous);
}

/**
 * The production universe plus the spike's wide family: the voicings of the chord still ringing
 * (kind 'previous') and every close major/minor triad sitting in the same region of the neck,
 * within ±3 frets of the played shape's mean fret (kind 'other'). The relations 'previous' and
 * 'other' are measured on this universe only, in a separate pass; the operating point is set on
 * the production universe. The previous chord is the event's own recorded `previous` — the
 * harness never recomputes it.
 */
export function wideCandidates(
	event: TakeEvent,
	previous: TakeEvent['voicing'] | null
): ChordCandidate[] {
	const production = productionCandidates(event, previous);
	const candidates = [...production];
	const seen = new Set(production.map((candidate) => candidate.id));
	const push = (candidate: ChordCandidate) => {
		if (seen.has(candidate.id)) return;
		seen.add(candidate.id);
		candidates.push(candidate);
	};
	if (previous) {
		for (const occurrence of occurrencesOf(previous)) {
			push(toCandidate({ kind: 'previous', occurrence }));
		}
	}
	const playedMean = meanFret(event.voicing.frets);
	const strings = familyOf(event.voicing.rootString).strings;
	for (const root of ROOTS) {
		for (const qualityId of ['maj', 'min'] as const) {
			const chord = { root: parseSpelledNote(root), quality: qualityById(qualityId) };
			const inversions = closeTriadVoicings(chord, strings);
			for (const inversion of inversions) {
				for (const occurrence of voicingOccurrences(inversion)) {
					if (Math.abs(meanFret(occurrence.notes) - playedMean) > NEARBY_FRETS) continue;
					push(toCandidate({ kind: 'other', occurrence }));
				}
			}
		}
	}
	return candidates;
}
