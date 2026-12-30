/**
 * Standalone detection library. AttackPitchReader reads one pitch per supplied attack.
 * The polyphonic tracker emits note on/off events and optional presence frames for the
 * chord matcher. The caller supplies the audio clock and decides what the notes mean.
 */
export {
	HARMONICS,
	INHARMONICITY,
	MAX_HZ,
	MIN_HZ,
	NOTE_HI,
	NOTE_LO,
	WIDTH_BINS,
	hzToMidi,
	midiToHz,
	partialHz
} from './pitch';
export {
	estimateNoiseFloorDb,
	notePresences,
	type NotePresence,
	type PresenceOptions
} from './presence';
export {
	createNoteTracker,
	type NoteEvent,
	type NoteTracker,
	type NoteTrackerParams,
	type PresenceEvent
} from './noteTracker';
export {
	createChordMatcher,
	type ChordDecision,
	type ChordMatcher,
	type ChordMatcherCandidate,
	type ChordMatcherParams,
	type ChordScore
} from './chordMatcher';
export { fftSizeForMs, FrameSlicer, hannWindow } from './spectral';
export { AttackPitchReader, type AttackPitch } from './attackPitch';
