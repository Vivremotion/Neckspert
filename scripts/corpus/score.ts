import { NOTE_HI, NOTE_LO } from '../../src/lib/infrastructure/audio/chords/constants.ts';
import type { ChordCandidate } from '../../src/lib/application/ports/ChordVerifierPort.ts';
import type { Relation } from './candidates.ts';
import type { TakeEvent } from './loadTake.ts';

/** How a scored event relates to what was played: the spike's relations, plus the out-of-range exclusion. */
export type Verdict = Relation | 'excluded';

/** The candidate kinds of production and the wide pass, mapped to the relation they stand for. */
const RELATION_OF_KIND: Readonly<Record<string, Relation>> = {
	expected: 'expected',
	'other-inversion': 'inversion',
	'other-octave': 'octave',
	'other-quality': 'quality',
	previous: 'previous',
	other: 'other'
};

/** Whether every expected note sits where the judge can hear it: the production comb range. */
export function inJudgeRange(event: TakeEvent): boolean {
	return event.voicing.midi.every((midi) => midi >= NOTE_LO && midi <= NOTE_HI);
}

/**
 * The verdict of a decided candidate: its relation by kind, `none` when nothing was decided, and
 * `excluded` before anything else when the played voicing sits out of the judge range. A decided id
 * missing from the candidates it was scored against is a data error.
 */
export function classify(
	decided: string | null,
	event: TakeEvent,
	candidates: readonly ChordCandidate[]
): Verdict {
	if (!inJudgeRange(event)) return 'excluded';
	if (decided === null) return 'none';
	const candidate = candidates.find((entry) => entry.id === decided);
	if (!candidate) {
		throw new Error(
			`Decided candidate "${decided}" not among candidates [${candidates
				.map((entry) => entry.id)
				.join(', ')}] (take event ${event.index}, chord ${event.voicing.chord})`
		);
	}
	const relation = RELATION_OF_KIND[candidate.kind];
	if (!relation) {
		throw new Error(
			`Unknown candidate kind "${candidate.kind}" for decided "${decided}" (take event ${event.index})`
		);
	}
	return relation;
}

/**
 * The production decision rule, replayed at an arbitrary point of the sweep: the best candidate is
 * retained when it reaches the threshold and leads the runner-up by the margin, otherwise nothing
 * is decided. Equal scores go to the expected candidate, as the production ranking does.
 */
export function decideAt(
	scores: Readonly<Record<string, number>>,
	expected: readonly string[],
	point: { threshold: number; margin: number }
): string | null {
	const isExpected = new Set(expected);
	const ranked = Object.entries(scores).sort(
		([aId, aScore], [bId, bScore]) =>
			bScore - aScore || Number(isExpected.has(bId)) - Number(isExpected.has(aId))
	);
	const [best, second] = ranked;
	if (!best) return null;
	if (best[1] < point.threshold) return null;
	if (best[1] - (second?.[1] ?? 0) < point.margin) return null;
	return best[0];
}

/** One judged event, at one window and one point of the threshold × margin sweep. */
export interface Outcome {
	condition: string;
	relation: Verdict;
	windowMs: number;
	takeId: string;
	eventIndex: number;
	/** The sweep point this outcome was decided at; `operatingPoint` selects among them. */
	threshold: number;
	margin: number;
	/**
	 * Whether the expected chord held the best score of the reading the outcome was decided on
	 * (production tie-break included): the corpus's « sait et se tait » signature behind a
	 * non-decision, read from the scores, not assumed.
	 */
	expectedBest: boolean;
	/**
	 * Why the window finalized, on the first-final outcomes only (`firstFinalOutcomesOf`): the
	 * decided candidate was expected, or the same wrong decision held STABLE_READINGS readings
	 * in a row, or nothing was decided for NOTHING_FINAL_MS, or only the last-reading rule
	 * fired. Optional: the fixed-window sweep's outcomes carry none.
	 */
	cause?: 'expected' | 'stable' | 'nothing' | 'last';
}

/** The spike's rule: TAR maximal subject to FAR ≤ 2 % in every relation. */
export const MAX_FAR = 0.02;

/** The relations a false accept can fall into; each is held under `MAX_FAR` on its own. */
const FAR_RELATIONS: readonly Relation[] = ['inversion', 'octave', 'quality', 'previous', 'other'];

/**
 * The worst relation FAR of one sweep point over the whole set it is given (excluded outcomes
 * out of every denominator) — the feasibility check the operating-point fallbacks and the
 * derivation runner read. An empty judged set reads as the maximally infeasible 1.
 */
export function worstFarAt(
	outcomes: readonly Outcome[],
	point: { threshold: number; margin: number }
): number {
	const judged = outcomes.filter(
		(outcome) =>
			outcome.relation !== 'excluded' &&
			outcome.threshold === point.threshold &&
			outcome.margin === point.margin
	);
	if (judged.length === 0) return 1;
	return Math.max(
		...FAR_RELATIONS.map(
			(relation) => judged.filter((outcome) => outcome.relation === relation).length / judged.length
		)
	);
}

interface PointScore {
	threshold: number;
	margin: number;
	tar: number;
	/** The largest relation FAR; 0 when no relation erred. */
	worstFar: number;
	feasible: boolean;
}

/** TAR and per-relation FAR of one sweep point, over the judged outcomes (excluded ones out). */
function scoreOf(
	outcomes: readonly Outcome[],
	point: { threshold: number; margin: number }
): PointScore {
	const judged = outcomes.filter(
		(outcome) =>
			outcome.relation !== 'excluded' &&
			outcome.threshold === point.threshold &&
			outcome.margin === point.margin
	);
	if (judged.length === 0) {
		return { ...point, tar: 0, worstFar: 1, feasible: false };
	}
	const tar = judged.filter((outcome) => outcome.relation === 'expected').length / judged.length;
	const worstFar = Math.max(
		...FAR_RELATIONS.map(
			(relation) => judged.filter((outcome) => outcome.relation === relation).length / judged.length
		)
	);
	return { ...point, tar, worstFar, feasible: worstFar <= MAX_FAR };
}

/** TAR and per-relation FAR of one sweep point over one condition's judged outcomes. */
function conditionScore(	outcomes: readonly Outcome[],
	condition: string,
	point: { threshold: number; margin: number }
): { tar: number; worstFar: number; feasible: boolean } {
	const judged = outcomes.filter(
		(outcome) =>
			outcome.condition === condition &&
			outcome.relation !== 'excluded' &&
			outcome.threshold === point.threshold &&
			outcome.margin === point.margin
	);
	if (judged.length === 0) return { tar: 0, worstFar: 1, feasible: false };
	const share = (relation: Verdict) =>
		judged.filter((outcome) => outcome.relation === relation).length / judged.length;
	const worstFar = Math.max(...FAR_RELATIONS.map(share));
	return { tar: share('expected'), worstFar, feasible: worstFar <= MAX_FAR };
}

/**
 * The global operating point at one window: among the outcomes finalized by `windowMs` (the
 * first-final outcomes carry their finalizing window; a decision taken counts at that window and
 * every later one), the sweep point that is feasible (FAR ≤ 2 % in every relation) in EVERY
 * condition while maximizing the TAR of the worst condition. Among equal minima the stricter
 * point wins (higher threshold, then higher margin). With no globally feasible point, the point
 * whose worst condition is least infeasible is returned (smallest worst-relation FAR) — the
 * caller's report must say so, as `operatingPoint`'s fallback does.
 */
export function globalOperatingPoint(
	outcomes: readonly Outcome[],
	windowMs: number
): { threshold: number; margin: number } {
	const scoped = outcomes.filter((outcome) => outcome.windowMs <= windowMs);
	if (scoped.length === 0) throw new Error('globalOperatingPoint: no outcomes finalized by windowMs');
	const points = new Map<string, { threshold: number; margin: number }>();
	for (const outcome of scoped) {
		points.set(`${outcome.threshold}|${outcome.margin}`, {
			threshold: outcome.threshold,
			margin: outcome.margin
		});
	}
	const conditions = new Set(scoped.map((outcome) => outcome.condition));
	const scored = [...points.values()].map((point) => {
		const perCondition = [...conditions].map((condition) => ({
			...conditionScore(scoped, condition, point)
		}));
		const minTar = Math.min(...perCondition.map((entry) => entry.tar));
		const maxWorstFar = Math.max(...perCondition.map((entry) => entry.worstFar));
		return {
			...point,
			minTar,
			maxWorstFar,
			feasible: perCondition.every((entry) => entry.feasible)
		};
	});
	const best = scored
		.filter((score) => score.feasible)
		.sort((a, b) => b.minTar - a.minTar || b.threshold - a.threshold || b.margin - a.margin)[0];
	if (best) return { threshold: best.threshold, margin: best.margin };
	const fallback = scored.sort(
		(a, b) => a.maxWorstFar - b.maxWorstFar || b.minTar - a.minTar || b.threshold - a.threshold
	)[0];
	return { threshold: fallback.threshold, margin: fallback.margin };
}

/**
 * The operating point over the whole set it is given: TAR maximal with FAR ≤ 2 % in every relation
 * (the spike's rule). Grouping by condition × window is the caller's job. Among equal-TAR feasible
 * points the stricter one wins (higher threshold, then higher margin); with no feasible point, the
 * one with the smallest worst-relation FAR is returned and the report must say so.
 */
export function operatingPoint(outcomes: readonly Outcome[]): {
	threshold: number;
	margin: number;
} {
	if (outcomes.length === 0) throw new Error('operatingPoint: no outcomes');
	const points = new Map<string, { threshold: number; margin: number }>();
	for (const outcome of outcomes) {
		points.set(`${outcome.threshold}|${outcome.margin}`, {
			threshold: outcome.threshold,
			margin: outcome.margin
		});
	}
	const scored = [...points.values()].map((point) => scoreOf(outcomes, point));
	const best = scored
		.filter((score) => score.feasible)
		.sort((a, b) => b.tar - a.tar || b.threshold - a.threshold || b.margin - a.margin)[0];
	if (best) return { threshold: best.threshold, margin: best.margin };
	const fallback = scored.sort(
		(a, b) => a.worstFar - b.worstFar || b.tar - a.tar || b.threshold - a.threshold
	)[0];
	return { threshold: fallback.threshold, margin: fallback.margin };
}

/** A share as a percentage, one decimal at most (`1` → `100%`, `1/3` → `33.3%`). */
export function percent(share: number): string {
	const value = Math.round(share * 1000) / 10;
	return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

/**
 * Below this TAR an operating point decides nothing above chance: it must not read as a
 * recommendation, whatever its FAR.
 */
export const NOTHING_DECIDES_TAR = 0.05;

/** The verdict cell of an operating point: a recommendation, an explicit non-decision, or INFEASIBLE. */
export function pointVerdict(tar: number, feasible: boolean): string {
	if (!feasible) return '**INFEASIBLE**';
	if (tar < NOTHING_DECIDES_TAR) return '**rien ne décide**';
	return 'yes';
}

/**
 * The report's tables: one markdown row per condition over the whole set it is given (the caller
 * groups by window). TAR and each relation's FAR are shares of the judged events; excluded events
 * are counted apart and left out of every denominator.
 */
export function aggregate(outcomes: readonly Outcome[]): string {
	const relations = ['inversion', 'octave', 'quality', 'previous', 'other'] as const;
	const byCondition = new Map<string, Outcome[]>();
	for (const outcome of outcomes) {
		const group = byCondition.get(outcome.condition) ?? [];
		group.push(outcome);
		byCondition.set(outcome.condition, group);
	}
	const header = `| condition | judged | TAR | ${relations
		.map((relation) => `FAR ${relation}`)
		.join(' | ')} | excluded |`;
	const rule = `| ${['---', '---:', '---:', ...relations.map(() => '---:'), '---:'].join(' | ')} |`;
	const rows = [...byCondition.keys()].sort().map((condition) => {
		const group = byCondition.get(condition)!;
		const judged = group.filter((outcome) => outcome.relation !== 'excluded');
		const share = (relation: Verdict) =>
			judged.length === 0
				? '—'
				: percent(group.filter((outcome) => outcome.relation === relation).length / judged.length);
		const tar = judged.length === 0 ? '—' : share('expected');
		const fars = relations.map((relation) => share(relation)).join(' | ');
		const excluded = group.length - judged.length;
		return `| ${condition} | ${judged.length} | ${tar} | ${fars} | ${excluded} |`;
	});
	return [header, rule, ...rows].join('\n');
}

/** The finalizing causes of the first-final outcomes, in the table's column order. */
const CAUSES: readonly NonNullable<Outcome['cause']>[] = ['expected', 'stable', 'nothing', 'last'];

/** The table's header for each cause: « fausses stables » names the stable rule's wrong freezes. */
const CAUSE_HEADER: Readonly<Record<string, string>> = {
	expected: 'attendues',
	stable: 'fausses stables',
	nothing: 'rien',
	last: 'dernière'
};

/**
 * The causes' shares per condition, over the first-final outcomes (the fixed-window sweep's
 * outcomes carry no cause and come out as dashes): why each window finalized, at the operating
 * point the caller hands in. A « fausses stables » share is the corpus's frozen-on-a-wrong-shape
 * signature — the expected rule wins over the stable one, so a stable cause is always wrong.
 */
export function causeShares(outcomes: readonly Outcome[]): string {
	const byCondition = new Map<string, Outcome[]>();
	for (const outcome of outcomes) {
		const group = byCondition.get(outcome.condition) ?? [];
		group.push(outcome);
		byCondition.set(outcome.condition, group);
	}
	const header = `| condition | ${CAUSES.map((cause) => CAUSE_HEADER[cause]).join(' | ')} |`;
	const rule = `| ${['---', ...CAUSES.map(() => '---:')].join(' | ')} |`;
	const rows = [...byCondition.keys()].sort().map((condition) => {
		const caused = byCondition.get(condition)!.filter((outcome) => outcome.cause);
		const cells = CAUSES.map((cause) =>
			caused.length === 0
				? '—'
				: percent(caused.filter((outcome) => outcome.cause === cause).length / caused.length)
		).join(' | ');
		return `| ${condition} | ${cells} |`;
	});
	return [header, rule, ...rows].join('\n');
}
