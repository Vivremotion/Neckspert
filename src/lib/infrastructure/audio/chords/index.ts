export { NnlsChordVerifier } from './NnlsChordVerifier';
export { PresenceChordVerifier } from './PresenceChordVerifier';
export type { FrameSource } from '../input/WebAudioInput';
export { DEFAULT_VARIANT, presenceVariant, type JudgeVariant } from './variants';
export {
	estimateNoiseFloorDb,
	notePresences,
	type NotePresence,
	type PresenceOptions
} from '$lib/detect/presence';
