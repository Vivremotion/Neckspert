/**
 * Removal of the app's metronome click from a corpus take's signal, before judging.
 *
 * The metronome replays one identical noise buffer on each beat, so the click's shape is measured
 * once — as the per-sample median across the count-in clicks — and then removed per click, either
 * by subtracting the aligned template or by gating the click's range to zero, at the click times
 * the caller passes. What the corpus actually validates is the count-in: no click-bearing take
 * confirmed clicks on every played beat, so the harness schedules count-in clicks plus event
 * beats only — a beat without a recorded event keeps its click if the mic ever sounded one.
 */

/** How much of the template precedes the click's attack. */
const PRE_SEC = 0.01;
/** How much of the template follows the click's attack. */
const POST_SEC = 0.06;
/** How far an actual click may drift from its expected beat time; alignment searches this widely. */
const SEARCH_SEC = 0.02;

/**
 * Below this peak a measured template counts as "no audible count-in click" and `clickTemplate`
 * returns null. Corpus metronome clicks peak near full scale; 0.15 sits under anything a click
 * reaches while staying above the quiet playing (and idle noise) a count-in window can pick up.
 */
const NO_CLICK_PEAK = 0.15;

/**
 * Aligned count-in windows must share their shape this much (mean normalized correlation) for the
 * median across them to be a template: the replayed click makes true count-in windows correlate
 * near 1, while a loud count-in of playing noise without a click correlates near 0. Below the
 * floor there is no audible click even at high level, and subtracting the median of playing noise
 * would corrupt every beat it is applied to.
 */
const MIN_ALIGNMENT_CORRELATION = 0.6;

/** The Pearson correlation of two equal-length windows: 1 for the same shape, ~0 for noise. */
function correlation(a: Float32Array, b: Float32Array): number {
	let ab = 0;
	let aa = 0;
	let bb = 0;
	for (let i = 0; i < a.length; i++) {
		ab += a[i] * b[i];
		aa += a[i] * a[i];
		bb += b[i] * b[i];
	}
	return ab / Math.sqrt(aa * bb);
}

/** The median of a non-empty list; for an even count, the mean of the two middle values. */
function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The dot product of `samples[start..start+length)` with `template[0..length)`. */
function dot(samples: Float32Array, start: number, template: Float32Array): number {
	let sum = 0;
	for (let i = 0; i < template.length; i++) sum += samples[start + i] * template[i];
	return sum;
}

/**
 * The integer shift in ±`SEARCH_SEC` that best aligns `template` onto `samples` at the window
 * starting at `center` (already offset by the template's pre-attack part), by coarse correlation.
 * Out-of-bounds candidates are skipped; if none fits, 0 is returned and the caller's own bounds
 * check rejects the click.
 */
function bestShift(
	samples: Float32Array,
	sampleRate: number,
	template: Float32Array,
	center: number
): number {
	const search = Math.round(SEARCH_SEC * sampleRate);
	let best = 0;
	let bestScore = -Infinity;
	for (let shift = -search; shift <= search; shift++) {
		const start = center + shift;
		if (start < 0 || start + template.length > samples.length) continue;
		const score = dot(samples, start, template);
		if (score > bestScore) {
			bestScore = score;
			best = shift;
		}
	}
	return best;
}

/**
 * Measures the metronome's click shape from the count-in: one window of ~0.12 s (search slack
 * around 10 ms before the attack to 60 ms after) per expected count-in click time —
 * `firstBeatSec - k * 60 / bpm` for `k = beats..1` — aligned by coarse correlation, then the
 * per-sample median across clicks. Returns null when no count-in click is audible (the median
 * template peaks below `NO_CLICK_PEAK`) or when no count-in click falls inside the signal.
 */
export function clickTemplate(
	samples: Float32Array,
	sampleRate: number,
	countIn: { firstBeatSec: number; beats: number; bpm: number }
): Float32Array | null {
	const pre = Math.round(PRE_SEC * sampleRate);
	const length = Math.round((PRE_SEC + POST_SEC) * sampleRate);
	const beatSec = 60 / countIn.bpm;
	const windows: Float32Array[] = [];
	for (let k = countIn.beats; k >= 1; k--) {
		const timeSec = countIn.firstBeatSec - k * beatSec;
		const center = Math.round(timeSec * sampleRate) - pre;
		if (center < 0 || center + length > samples.length) continue;
		// The first in-bounds window is the alignment reference; every other click slides onto it.
		if (windows.length === 0) {
			windows.push(samples.slice(center, center + length));
			continue;
		}
		const start = center + bestShift(samples, sampleRate, windows[0], center);
		windows.push(samples.slice(start, start + length));
	}
	if (windows.length === 0) return null;
	// With two or more windows, their mean correlation guards against a loud count-in that holds
	// no click: uncorrelated windows mean the median would be playing noise, not a template. A
	// single window has nothing to correlate against and stands on the peak threshold alone.
	if (windows.length >= 2) {
		let correlationSum = 0;
		for (let w = 1; w < windows.length; w++) correlationSum += correlation(windows[0], windows[w]);
		if (correlationSum / (windows.length - 1) < MIN_ALIGNMENT_CORRELATION) return null;
	}
	const template = new Float32Array(length);
	for (let i = 0; i < length; i++) {
		template[i] = median(windows.map((window) => window[i]));
	}
	let peak = 0;
	for (const value of template) peak = Math.max(peak, Math.abs(value));
	return peak < NO_CLICK_PEAK ? null : template;
}

/**
 * Removes every click of `clickTimesSec` (the count-in's plus every played beat) from a copy of
 * `samples`, aligned per click by the same coarse correlation as the template. With
 * `mode: 'subtract'` the aligned template is subtracted from the samples[t-10ms .. t+60ms] range;
 * with `mode: 'gate'` that same range is zeroed. A null template changes nothing: the copy is
 * returned as-is. The input is never mutated.
 *
 * A click whose full window cannot sit inside the signal has no reliable alignment. Subtraction
 * then skips it — a misaligned template would add click energy back in — while gating still
 * zeroes the click's in-bounds portion, which cannot add energy.
 */
export function removeClicks(
	samples: Float32Array,
	sampleRate: number,
	template: Float32Array | null,
	clickTimesSec: readonly number[],
	mode: 'subtract' | 'gate'
): Float32Array {
	const out = samples.slice();
	if (!template) return out;
	const pre = Math.round(PRE_SEC * sampleRate);
	for (const timeSec of clickTimesSec) {
		const center = Math.round(timeSec * sampleRate) - pre;
		const start = center + bestShift(samples, sampleRate, template, center);
		if (mode === 'gate') {
			const from = Math.max(0, start);
			const to = Math.min(samples.length, start + template.length);
			for (let i = from; i < to; i++) out[i] = 0;
		} else {
			if (center < 0 || center + template.length > samples.length) continue;
			if (start < 0 || start + template.length > samples.length) continue;
			for (let i = 0; i < template.length; i++) out[start + i] -= template[i];
		}
	}
	return out;
}
