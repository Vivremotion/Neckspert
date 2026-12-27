import { COMB_HARMONICS } from './constants';
import type { PresenceOptions } from '$lib/detect/presence';

/**
 * One way of judging: a timbre profile (amplitudes of harmonics 1..n relative to the
 * fundamental), a threshold and a margin. Several run side by side; one decides.
 *
 * With `presence` set, a candidate whose notes are not all present in the spectrum (harmonic
 * sums gated in dB above the noise floor — see presence.ts) scores 0 whatever the fit: the
 * note-first gate MIDI Guitar 3's recognizer uses before naming a chord.
 */
export interface JudgeVariant {
	id: string;
	profile: readonly number[];
	threshold: number;
	margin: number;
	presence?: PresenceOptions;
}

/** Harmonics in 1/h, the spike's starting point. To calibrate. */
export const DEFAULT_VARIANT: JudgeVariant = {
	id: 'default',
	profile: Array.from({ length: COMB_HARMONICS }, (_, i) => 1 / (i + 1)),
	threshold: 0.25,
	margin: 0.01
};

/**
 * A variant that gates on note presence first: same profile, threshold and margin as `base`,
 * plus the presence options. Id suffixed `+presence` so reports tell the variants apart.
 */
export function presenceVariant(
	base: JudgeVariant = DEFAULT_VARIANT,
	presence: PresenceOptions = {}
): JudgeVariant {
	return { ...base, id: `${base.id}+presence`, presence };
}
