import { COMB_HARMONICS } from './constants';
import type { PresenceOptions } from '$lib/detect/presence';

/**
 * One way of judging: a timbre profile (amplitudes of harmonics 1..n relative to the
 * fundamental), a threshold and a margin. Several run side by side; one decides.
 *
 * With `presence` set, a candidate whose notes are not all present in the spectrum (harmonic
 * sums gated in dB above the noise floor — see presence.ts) scores 0 whatever the fit: the
 * note-first gate MIDI Guitar 3's recognizer uses before naming a chord. A note that is not
 * `present` still passes the gate when its fundamental contrast stands `presenceRecoveryDb`
 * above its neighbourhood: the greedy harmonic explanation marks the octave of a played note
 * absent (its fundamental is the played note's second partial), yet its contrast stays high —
 * without the recovery, every voicing that doubles its root an octave up is vetoed.
 */
export interface JudgeVariant {
	id: string;
	profile: readonly number[];
	threshold: number;
	margin: number;
	presence?: PresenceOptions;
	/** Contrast (dB) at which a not-present note still passes the presence gate. */
	presenceRecoveryDb?: number;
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
 * plus the presence options. Strict by default (`presenceRecoveryDb` unset: a note that is not
 * present never passes); pass `presenceRecoveryDb` to also pass notes whose fundamental
 * contrast clears that many dB — the fix for voicings that double a played note an octave up,
 * at the measured cost of letting partial-position rivals through (arpeggio conditions of the
 * triad corpus: TAR 98 % strict vs 12 % at 20 dB). Id suffixed `+presence` so reports tell the
 * variants apart.
 */
export function presenceVariant(
	base: JudgeVariant = DEFAULT_VARIANT,
	presence: PresenceOptions = {},
	presenceRecoveryDb?: number
): JudgeVariant {
	return { ...base, id: `${base.id}+presence`, presence, presenceRecoveryDb };
}
