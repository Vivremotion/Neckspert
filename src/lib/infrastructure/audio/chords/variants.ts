import { COMB_HARMONICS, JUDGE_MARGIN, JUDGE_PROFILE, JUDGE_THRESHOLD } from './constants';

/**
 * One way of judging: a timbre profile (amplitudes of harmonics 1..n relative to the
 * fundamental), a threshold and a margin. Several run side by side; one decides. The threshold
 * is a constant, or a function of the reading's length in ms — the reading hands its `windowMs`
 * to the judge, which resolves it window by window of the grid.
 */
export interface JudgeVariant {
	id: string;
	profile: readonly number[];
	threshold: number | ((windowMs: number) => number);
	margin: number;
}

/**
 * The variant's threshold at a reading of `windowMs` ms. A constant threshold needs no window;
 * a function-threshold does — calling without one is a caller error, said out loud rather than
 * silently reading the bar of an unknown window.
 */
export function thresholdAt(variant: JudgeVariant, windowMs?: number): number {
	if (typeof variant.threshold === 'number') return variant.threshold;
	if (windowMs === undefined) {
		throw new RangeError(
			`variant ${variant.id}: threshold is a function of windowMs — hand the reading's windowMs`
		);
	}
	return variant.threshold(windowMs);
}

/** The 1/h spike profile the judge started with, kept for comparison runs and the harness. */
export const INVERSE_HARMONIC_PROFILE: readonly number[] = Array.from(
	{ length: COMB_HARMONICS },
	(_, i) => 1 / (i + 1)
);

/**
 * The production variant: the retained run's embedded shape (a) at its global operating point
 * 0.4/0.1 (DECISION.md, piste B — `per-frame` @ 200 ms · (a) · 0.4/0.1).
 */
export const DEFAULT_VARIANT: JudgeVariant = {
	id: 'default',
	profile: JUDGE_PROFILE,
	threshold: JUDGE_THRESHOLD,
	margin: JUDGE_MARGIN
};
