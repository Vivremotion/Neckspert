/**
 * Standalone detection library: raw audio in, musical information out. The note tracker is the
 * core (streaming note on/off events with pitch, velocity, pressure, brightness, confidence and
 * duration, plus an optional per-frame presence map); a chord matcher can be layered on top of
 * its output. No domain knowledge lives here — the app decides what the notes mean.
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
export { fftSizeForMs, FrameSlicer, hannWindow, parabolicPeakBin } from './spectral';
