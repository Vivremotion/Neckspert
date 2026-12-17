import type { ChordCandidate, ChordVariantReport } from '$lib/application/ports';
import { COMB_MAX_HZ, MIN_HZ, NOTE_HI, NOTE_LO, PRESENCE_RATIO } from './constants';
import { noteComb } from './comb';
import { nnls } from './nnls';
import { whiteningGains } from './whitening';
import { thresholdAt, type JudgeVariant } from './variants';

const SCORE_DECIMALS = 4;

function inRange(midi: number): boolean {
	return midi >= NOTE_LO && midi <= NOTE_HI;
}

/** Ids of the candidates a note of which leaves [NOTE_LO, NOTE_HI]: they can only score 0. */
export function outOfRange(candidates: readonly ChordCandidate[]): string[] {
	return candidates
		.filter((candidate) => !candidate.notes.every((note) => inRange(note.midi)))
		.map((candidate) => candidate.id);
}

function round(value: number): number {
	const scale = 10 ** SCORE_DECIMALS;
	return Math.round(value * scale) / scale;
}

/**
 * How well each candidate explains a peak-held spectrum, for one variant: the spectrum is
 * whitened, each candidate's notes are fitted as harmonic combs with non-negative weights, and
 * the score is the explained energy, scaled down when one note carries too little of it. The
 * best candidate is retained when it reaches the threshold and leads the next by the margin. The
 * reading's length `windowMs` resolves the variant's threshold when it is a function of the
 * window; the variant's own bar decides otherwise.
 */
export function judgeWindow(
	pooled: Float64Array,
	sampleRate: number,
	candidates: readonly ChordCandidate[],
	variant: JudgeVariant,
	windowMs?: number
): ChordVariantReport {
	const bins = pooled.length;
	const binHz = sampleRate / (2 * bins);
	const k0 = Math.ceil(MIN_HZ / binHz);
	const k1 = Math.min(bins, Math.floor(COMB_MAX_HZ / binHz));
	const gains = whiteningGains(pooled, sampleRate);
	const target = new Float64Array(bins);
	let energy = 0;
	for (let k = k0; k < k1; k++) {
		target[k] = pooled[k] * gains[k];
		energy += target[k] * target[k];
	}

	const atoms = new Map<number, Float64Array>();
	const atomOf = (midi: number): Float64Array => {
		let atom = atoms.get(midi);
		if (!atom) {
			const comb = noteComb(midi, bins, sampleRate, variant.profile);
			atom = new Float64Array(bins);
			for (let k = k0; k < k1; k++) atom[k] = comb[k] * gains[k];
			atoms.set(midi, atom);
		}
		return atom;
	};
	const dot = (a: Float64Array, b: Float64Array): number => {
		let sum = 0;
		for (let k = k0; k < k1; k++) sum += a[k] * b[k];
		return sum;
	};

	const scores: Record<string, number> = {};
	for (const candidate of candidates) {
		const midis = [...new Set(candidate.notes.map((n) => n.midi))];
		if (midis.length === 0 || !midis.every(inRange) || energy <= 0) {
			scores[candidate.id] = 0;
			continue;
		}
		const own = midis.map(atomOf);
		const gram = own.map((a) => own.map((b) => dot(a, b)));
		const projections = own.map((a) => dot(a, target));
		const weights = nnls(gram, projections);
		let linear = 0;
		let quadratic = 0;
		for (let i = 0; i < weights.length; i++) {
			linear += weights[i] * projections[i];
			for (let j = 0; j < weights.length; j++) quadratic += weights[i] * gram[i][j] * weights[j];
		}
		const explained = Math.max(0, (2 * linear - quadratic) / energy);
		const noteEnergies = weights.map((w, i) => w * w * gram[i][i]);
		const presence = Math.min(...noteEnergies) / Math.max(...noteEnergies, 1e-12);
		scores[candidate.id] = round(explained * Math.min(1, presence / PRESENCE_RATIO));
	}

	return { id: variant.id, decided: decidedOf(scores, variant, windowMs), scores };
}

/**
 * The best candidate when it reaches the threshold and leads the next by the margin, else null.
 * `windowMs` resolves the variant's threshold when it is a function of the reading's length.
 */
export function decidedOf(
	scores: Record<string, number>,
	variant: JudgeVariant,
	windowMs?: number
): string | null {
	const threshold = thresholdAt(variant, windowMs);
	const ranked = Object.entries(scores).sort(([, a], [, b]) => b - a);
	const [best, second] = ranked;
	return best && best[1] >= threshold && best[1] - (second?.[1] ?? 0) >= variant.margin
		? best[0]
		: null;
}

/**
 * The median of each candidate's scores over the frames judged one by one: a transient louder
 * than the tenue distorts only the few frames it spans, so it is minority and drops out of the
 * median. `medianScoresOf` is exported for the tests; `judgeFrames` is what the verifier reads
 * a `'per-frame'` window with. A frame silent to the judge scores nothing by construction — it
 * would only drag the median down, so it does not count in it.
 */
export function medianScoresOf(
	perFrameScores: readonly Record<string, number>[]
): Record<string, number> {
	const scores: Record<string, number> = {};
	const ids = new Set(perFrameScores.flatMap((frameScores) => Object.keys(frameScores)));
	for (const id of ids) {
		const sorted = perFrameScores.map((frameScores) => frameScores[id] ?? 0).sort((a, b) => a - b);
		const mid = sorted.length >> 1;
		scores[id] = round(sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
	}
	return scores;
}

/**
 * Whether a frame is silent to the judge: no energy at all over the bins it keeps. Exported for
 * the harness's per-frame re-judging (`scripts/corpus/derive.ts`) to skip the same frames the
 * verifier's `judgeFrames` skips, without a third hand-copy of the kept-bin selection.
 */
export function silentToJudge(pooled: Float64Array, sampleRate: number): boolean {
	const bins = pooled.length;
	const binHz = sampleRate / (2 * bins);
	const k0 = Math.ceil(MIN_HZ / binHz);
	const k1 = Math.min(bins, Math.floor(COMB_MAX_HZ / binHz));
	for (let k = k0; k < k1; k++) if (pooled[k] > 0) return false;
	return true;
}

/**
 * How a `'per-frame'` window's per-frame scores aggregate into the record the decision rule
 * reads: `'median'` (the default, plan T6) medians them per candidate — a transient's minority
 * frames drop out; `'max'` (plan T8, the author's proposal) keeps the best frame's score — a
 * candidate accepted if any single frame clears the bar.
 */
export type JudgeAggregation = 'median' | 'max';

/**
 * The best of each candidate's scores over the frames judged one by one: the `'max'` member of
 * `JudgeAggregation` — the accept-if-any-single-frame-clears-the-bar reading of a window.
 * Exported for the tests and the harness's per-frame re-judging.
 */
export function maxScoresOf(
	perFrameScores: readonly Record<string, number>[]
): Record<string, number> {
	const scores: Record<string, number> = {};
	const ids = new Set(perFrameScores.flatMap((frameScores) => Object.keys(frameScores)));
	for (const id of ids) {
		scores[id] = round(Math.max(...perFrameScores.map((frameScores) => frameScores[id] ?? 0)));
	}
	return scores;
}

/**
 * Judges each frame of a `'per-frame'` window on its own, aggregates the scores per candidate
 * (median by default; `aggregation: 'max'` keeps the best frame's), then applies the decision
 * rule: a silent frame — no energy over the bins the judge keeps — does not count in the
 * aggregation, and a window without one usable frame scores an empty record and decides
 * nothing, without NaN.
 *
 * `frameScores` memoizes the per-frame scores by frame object, so a window read again as it
 * grows (the readings of one open window judge prefixes of the same, only-accumulating frame
 * stream) reuses each frame's scores instead of re-fitting it — the difference between O(F)
 * and O(F²) fits per window. The caller scopes the memo to one window, one variant, one
 * candidate set and one sample rate — a frame's scores are its fits under exactly those — and
 * lets it die with the window; the scores themselves do not depend on the reading's
 * `windowMs` (it resolves the variant's threshold, after the aggregation). Without the option
 * the judging is exactly as before.
 */
export function judgeFrames(
	frames: readonly Float64Array[],
	sampleRate: number,
	candidates: readonly ChordCandidate[],
	variant: JudgeVariant,
	options: {
		aggregation?: JudgeAggregation;
		windowMs?: number;
		/** Per-frame score memo, scoped by the caller (see above); absent, nothing is kept. */
		frameScores?: Map<Float64Array, Record<string, number>>;
	} = {}
): ChordVariantReport {
	const perFrameScores: Record<string, number>[] = [];
	for (const frame of frames) {
		if (silentToJudge(frame, sampleRate)) continue;
		let scores = options.frameScores?.get(frame);
		if (!scores) {
			scores = judgeWindow(frame, sampleRate, candidates, variant, options.windowMs).scores;
			options.frameScores?.set(frame, scores);
		}
		perFrameScores.push(scores);
	}
	const scores =
		options.aggregation === 'max' ? maxScoresOf(perFrameScores) : medianScoresOf(perFrameScores);
	return { id: variant.id, decided: decidedOf(scores, variant, options.windowMs), scores };
}
