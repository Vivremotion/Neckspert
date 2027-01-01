import type { Fraction } from '../fraction';
import type { CycleReport, CycleThresholds } from '../judge/measures';
import type { Judged, RoundPlan } from '../plan';
import type { RoundOutcome } from '../round';
import type { TempoMap } from '../tempoMap';
import type { RoundTimes } from './times';

/** A round on the tempo map, from `start`; or in free time, from the instant of its prompt. */
export type RoundClock = { map: TempoMap; start: Fraction } | { promptS: number };

/** What a sensor heard: an attack at `time` (audio seconds, latency removed) and one reading of it. */
export interface Attack {
	time: number;
	sensor: string;
	/** False: a better reading of the same attack may still come. */
	final: boolean;
	/**
	 * False: the reading could not be read. The instant may still be reliable; a mode that keeps
	 * such attacks (`keepsUnreadableOnset`) places them and leaves their content unknown.
	 */
	readable: boolean;
	payload: unknown;
}

export type IgnoreReason = 'settled' | 'before-window' | 'after-capture';
export type ObservationFate = 'answer' | IgnoreReason | 'other-sensor' | 'unreadable';

export interface PairedAnswer {
	expectation: number;
	time: number;
	judged: Judged | null; // null for an expectation without content
	/** False when the reading was unreadable: the instant is kept, the content unknown. */
	readable: boolean;
	/** After the in-time zone: off the beat. */
	late: boolean;
	/** A reading that a better one of the same attack may still replace. */
	pending: boolean;
	correction: { time: number; judged: Judged } | null;
	/** Filled by the alignment; null from the first answer. */
	timing: 'on-time' | 'early' | 'late' | null;
	offsetMs: number | null;
}

export interface PairingResult {
	pairs: PairedAnswer[];
	missed: number[];
	dropped: number[];
	/** Times of the attacks that answer nothing, kept by the alignment only. */
	extra: number[];
	shift: { bar: number; byS: number } | null;
	clampedWindows: number;
	/** Every attack kept, in time order (the cycle verdict reads it). */
	attacks: number[];
}

export interface PairingContext {
	plan: RoundPlan;
	/** The round's instants, as its pairing mode gave them (`PairingMode.times`). */
	times: RoundTimes;
	clock: RoundClock;
	/** Judges a payload against the content of expectation `index`; null without content. */
	judge(index: number, payload: unknown): Judged | null;
}

/**
 * What a round can already tell while it listens: each expectation told once and never taken back,
 * in plan order, and the attacks that answer nothing, in ms from the round's start. No lost or added
 * beat is looked for: the round's outcome keeps the last word.
 */
export type LiveReading = Pick<CycleReport, 'expectations'> & { extraAtMs: number[] };

/** Which attack answers which expectation of one round, decided live. */
export interface Pairing {
	offer(attack: Attack): { fate: 'answer' | IgnoreReason; judged: Judged | null };
	advance(now: number): void;
	/** Every expectation decided: nothing heard later can change the result. */
	done(now: number): boolean;
	/** Closing now drops the round: nothing heard and its first in-time zone still open. */
	droppable(now: number): boolean;
	/** Expectations shown as missed so far (see « Le direct »). */
	shownMisses(now: number): number[];
	/** As of now; pending readings are in it as they stand. */
	result(): PairingResult;
	/** What can be told by `now`; absent from a pairing that decides nothing before its end. */
	live?(now: number): LiveReading;
	/** The instants from which `live` can tell more without a new attack. */
	liveWakes?(): number[];
}

export interface PairingMode {
	id: string;
	/** Null when the plan suits this mode (its own settings above all), else what is wrong. */
	validate?(plan: RoundPlan): string | null;
	/**
	 * The round's instants when this mode shifts them from those of the plan (`base`, from
	 * `roundTimes`); absent, the engine keeps `base`.
	 */
	times?(plan: RoundPlan, clock: RoundClock, chained: boolean, base: RoundTimes): RoundTimes;
	/**
	 * The mode keeps an attack whose reading is unreadable but whose instant is reliable: it
	 * places the instant and leaves the content unknown. Absent: unreadable readings are
	 * refused before the pairing sees them.
	 */
	keepsUnreadableOnset?: boolean;
	/**
	 * The mode judges the content when the round closes, not at each offer: a runner must not
	 * anticipate a verdict by judging the payload against the first expectation's content.
	 */
	defersJudgment?: boolean;
	/**
	 * The mode plays a whole passage as one round: its members' plans compose into a single
	 * timed round (`compileContinuousPassage`), which the source serves and the validator checks.
	 */
	wholePassage?: boolean;
	create(context: PairingContext): Pairing;
}

/** What a verdict mode reads beside the pairing result. */
export interface VerdictContext {
	plan: RoundPlan;
	/** The round's instants, as its pairing mode gave them. */
	times: RoundTimes;
	clock: RoundClock;
	latency: CycleReport['latency'];
	/** null for a response plan. */
	thresholds: CycleThresholds | null;
}

/** Turns what a round paired into its outcome. */
export interface VerdictMode {
	id: string;
	/**
	 * It judges against a level's thresholds (`VerdictContext.thresholds`): a caller that gives
	 * none cannot run it.
	 */
	readsThresholds?: boolean;
	/**
	 * The verdict describes the round without deciding it globally (success and correct null):
	 * no progression, no pass threshold, no repetition is read on it.
	 */
	descriptive?: boolean;
	/** Null when the plan gives this mode what it reads to judge, else what it lacks. */
	validate?(plan: RoundPlan): string | null;
	outcome(result: PairingResult, context: VerdictContext): RoundOutcome;
}

/** The modes a round engine can be given, by id. */
export interface RoundModes {
	pairings: Readonly<Record<string, PairingMode>>;
	verdicts: Readonly<Record<string, VerdictMode>>;
}
