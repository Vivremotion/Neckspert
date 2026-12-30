import { AttackPitchReader, AttackTracker, createChordMatcher, createNoteTracker } from 'soneme';
import { AttackTracker as LocalTracker } from './attacks/AttackTracker';
import {
	AttackPitchReader as LocalReader,
	createChordMatcher as localMatcher,
	createNoteTracker as localNotes
} from '$lib/detect';

// Keep one attack stream shared by calibration, notes and chords. The app owns
// the clock, range, response windows and candidate sets in both configurations.
export const sonemeEngine = {
	AttackTracker,
	AttackPitchReader,
	createChordMatcher,
	createNoteTracker
};
export const localEngine = {
	AttackTracker: LocalTracker,
	AttackPitchReader: LocalReader,
	createChordMatcher: localMatcher,
	createNoteTracker: localNotes
};
export type DetectionEngine = typeof sonemeEngine | typeof localEngine;
export const detectionEngine =
	import.meta.env?.VITE_DETECTION_ENGINE === 'local' ? localEngine : sonemeEngine;
