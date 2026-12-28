import { Fraction } from './fraction';
import { attackNotes, validateFigure, type Figure, type FigureNote } from './figure';
import { barLength } from './meter';

/** How far from an expectation an attack still counts: absolute, or a share of the local gap. */
export type ExpectationWindow = { ms: number } | { ofGap: Fraction };

/**
 * Optional per-expectation detection settings, read only by the sensor's adapter (e.g. the chord
 * matcher's pooling/decision params). Opaque to the core and to the other sensors; absent: the
 * adapter's defaults. Written in the exercise's data so a round can tune its own listening.
 */
export interface DetectionSettings {
	/** Chord matcher: ms of presence frames pooled per note (default 250). */
	poolMs?: number;
	/** Chord matcher: min mean note score to decide (default 0.66). */
	threshold?: number;
	/** Chord matcher: required lead over the runner-up group (default 0.1). */
	margin?: number;
	/** Chord matcher: dB of fundamental contrast mapped to full note score (default 40). */
	contrastScaleDb?: number;
}

/** What the judge listens for at one position of a round. */
export interface Expectation {
	/** Position in the round, as a fraction of a whole note from its start; null: free time. */
	at: Fraction | null;
	/** A point, or a stretch (the chord of the anchor) that ends at `until`. */
	span: 'point' | { until: Fraction };
	/** An expected attack, or a silence that is judged. */
	role: 'target' | 'judged-rest';
	/** Which sensor hears it. */
	sensor: string;
	/** What must be played; null in pure rhythm. */
	content: ExpectedContent | null;
	window: ExpectationWindow;
	/** Optional detection settings for this expectation's sensor; absent: adapter defaults. */
	detection?: DetectionSettings;
	/** Bar of the cycle, from 0: the muted-bar bookkeeping reads it. */
	bar: number;
}

/** What must be played at an expectation, judged by the content judge of its `kind`. */
export interface ExpectedContent {
	kind: string;
	value: unknown;
}

/**
 * How a round pairs attacks with expectations: the pairing mode it names (`mode`, read in the
 * registry of modes) and that mode's own settings, which the mode reads and validates.
 */
export type PairingPolicy = { mode: string } & Record<string, unknown>;

/** The verdict mode a round names, read in the registry of modes. */
export type VerdictModeId = string;

export interface RoundPolicy {
	/** One answer closes the round, or the whole cycle is judged. */
	unit: 'response' | 'cycle';
	pairing: PairingPolicy;
	verdict: VerdictModeId;
	/** A wrong first answer of a span may be put right later in the span (`corrected`). */
	correction: boolean;
}

export interface Judged {
	correct: boolean;
	answer: unknown;
	confusion: unknown | null;
}

export interface ContentJudge {
	judge(value: unknown, payload: unknown): Judged;
}

/** The judge of a content kind; throws on a kind it does not know. */
export type ContentJudges = (kind: string) => ContentJudge;

export interface RoundPlan {
	/** Where the prompt shows (negative: before the round), if the round has one. */
	prompt: Fraction | null;
	/** Sorted by `at`. */
	expectations: Expectation[];
	/** Length of the round, as a fraction of a whole note. */
	length: Fraction;
	policy: RoundPolicy;
	/**
	 * Where the next round may open without a gap, relative to this round's start: rounds that
	 * chain hand over there: the cycles of a loop at their end, the changes of a grid (one round
	 * per change) a little before the next change. Absent: the round
	 * ends on its own and the next one waits for it.
	 */
	handover?: Fraction;
	/** Last position where the round listens; absent: `handover`, else `length`. */
	listenUntil?: Fraction;
	/** Bars of the cycle (from 0) where the accompaniment is silent. */
	mutedBars: number[];
	/** Where a counted bar or a breath ends: on the prompt (default) or on the target (a grid opens a beat before its change). */
	countEndsOn?: 'prompt' | 'target';
	/** Where the round's start (its target) falls in its bar, as a fraction of a whole note; default 0, the downbeat. */
	barOffset?: Fraction;
}

function validateWindow(window: ExpectationWindow): boolean {
	if ('ms' in window) return Number.isFinite(window.ms) && window.ms >= 0;
	return window.ofGap.n > 0;
}

/**
 * Null when the plan is well formed whatever its modes, else what is wrong with it. What a mode
 * asks of a plan, the mode checks (`PairingMode.validate`, run by the round engine).
 */
export function validateRoundPlan(plan: RoundPlan): string | null {
	if (plan.length.n <= 0) return `plan length must be positive, got ${plan.length}`;
	for (const [i, e] of plan.expectations.entries()) {
		if (e.content && !e.content.kind) return `expectation ${i} content needs a kind`;
	}
	const free = plan.expectations.filter((e) => e.at === null).length;
	if (free > 0 && free < plan.expectations.length) {
		return 'a plan cannot mix timed and free-time expectations';
	}
	const first = plan.expectations[0];
	if (plan.prompt && first && first.at && plan.prompt.compare(first.at) > 0) {
		return `prompt at ${plan.prompt} comes after the first expectation at ${first.at}`;
	}
	if (plan.handover && (plan.handover.n <= 0 || plan.handover.compare(plan.length) > 0)) {
		return `handover at ${plan.handover} is outside (0, ${plan.length}]`;
	}
	if (plan.listenUntil && (plan.listenUntil.n <= 0 || plan.listenUntil.compare(plan.length) > 0)) {
		return `listenUntil at ${plan.listenUntil} is outside (0, ${plan.length}]`;
	}
	let previous: Fraction | null = null;
	for (const [i, e] of plan.expectations.entries()) {
		if (e.at === null) continue;
		if (e.at.compare(Fraction.ZERO) < 0 || e.at.compare(plan.length) >= 0) {
			return `expectation ${i} at ${e.at} is outside the plan length ${plan.length}`;
		}
		if (previous && e.at.compare(previous) < 0) {
			return `expectation ${i} at ${e.at} is out of order, after ${previous}`;
		}
		previous = e.at;
		if (e.span !== 'point') {
			if (e.span.until.compare(e.at) <= 0 || e.span.until.compare(plan.length) > 0) {
				return `expectation ${i} span ends at ${e.span.until}, expected after ${e.at} and within ${plan.length}`;
			}
		}
		if (!validateWindow(e.window)) return `expectation ${i} has an invalid window`;
		if (!Number.isInteger(e.bar) || e.bar < 0) {
			return `expectation ${i} bar must be a non-negative integer, got ${e.bar}`;
		}
	}
	if (!plan.mutedBars.every((b) => Number.isInteger(b) && b >= 0)) {
		return 'muted bars must be non-negative integers';
	}
	return null;
}

/**
 * The expectations of `figure` looped over `length` (a fraction of a whole note) of a round, from
 * the round's position `at`: one point target per attack of its first voice (tied notes counted
 * once, a rest expecting nothing), the loop beginning at bar `startBar` of the figure (it wraps,
 * the figure repeats) and cut at `at + length`: an attack on or past that end belongs to the next
 * round. Each expectation's `bar` is the bar of the round it falls in; `content(k, note)` gives
 * what the `k`-th attack played (from 0, counted from the round's start) must play.
 */
export function figureExpectations(input: {
	figure: Figure;
	at: Fraction;
	length: Fraction;
	startBar: number;
	sensor: string;
	window: ExpectationWindow;
	content: (k: number, note: FigureNote) => ExpectedContent | null;
	detection?: DetectionSettings;
}): Expectation[] {
	const { figure, at, length, startBar, sensor, window, content, detection } = input;
	const problem = validateFigure(figure);
	if (problem) throw new RangeError(`invalid figure: ${problem}`);
	if (length.compare(Fraction.ZERO) <= 0) {
		throw new RangeError(`the span to fill must be positive, got ${length}`);
	}
	if (!Number.isInteger(startBar) || startBar < 0) {
		throw new RangeError(`startBar must be a non-negative integer, got ${startBar}`);
	}
	const bar = barLength(figure.meter);
	const end = at.add(length);
	const attacks = attackNotes(figure);
	const expectations: Expectation[] = [];
	for (let i = 0; at.add(bar.mul(Fraction.of(i))).compare(end) < 0; i++) {
		const figureBar = (startBar + i) % figure.bars;
		const from = bar.mul(Fraction.of(figureBar));
		const to = bar.mul(Fraction.of(figureBar + 1));
		const origin = at.add(bar.mul(Fraction.of(i)));
		for (const attack of attacks) {
			if (attack.at.compare(from) < 0 || attack.at.compare(to) >= 0) continue;
			const place = origin.add(attack.at.sub(from));
			if (place.compare(end) >= 0) break;
			expectations.push({
				at: place,
				span: 'point',
				role: 'target',
				sensor,
				detection,
				content: content(expectations.length, attack.note),
				window: { ...window },
				bar: Math.floor(place.div(bar).toNumber())
			});
		}
	}
	return expectations;
}
