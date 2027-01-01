import { Fraction } from '../../time/fraction';
import {
	MAX_SUBDIVISION_CANDIDATES,
	subdivisionCandidateCount
} from '../../time/judge/subdivisions';
import { barLength, type Meter } from '../../time/meter';
import { validateRoundPlan, type Expectation, type RoundPlan } from '../../time/plan';
import { createTempoMap } from '../../time/tempoMap';
import type { PlannedItem, PlannedPassage } from '../../types';
import { tempoOf } from '../levels';
import { RoundCompileError, type ResolutionCache } from '../round/compile';
import { isFigureEntry, type PointExpectationTemplate } from '../round/types';
import { MAX_ROUND_BARS, MAX_ROUND_EXPECTATIONS } from '../round/validate';
import { isSelectionTemplate } from '../selection/types';
import type { ExerciseDefinition } from '../types';
import { compilePassageRound, passageRound } from './round';
import type { PassageIndex } from './types';

/** The served round of a whole passage: its members in order, at the level played. */
export function continuousRound(
	definition: ExerciseDefinition,
	index: PassageIndex,
	each: Readonly<Record<string, unknown>>,
	items: readonly unknown[],
	exerciseLevel: number
): PlannedItem & { passage: PlannedPassage } {
	const first = passageRound(definition, index, each, items[0], 0, items.length);
	return {
		...first,
		exerciseLevel,
		passage: { ...first.passage, items: [...items] }
	};
}

/**
 * Why a definition cannot play its passages as one continuous round; null when it can. A
 * continuous passage depends on no answer heard before and changes no direction mid-passage: a
 * content selection reading the previous member (a `position` filter) is refused, and so is a
 * figure entry, which spreads many points over a member.
 */
export function continuousProblem(definition: ExerciseDefinition): string | null {
	const template = definition.round;
	if (!template) return null;
	for (const [i, e] of template.expectations.entries()) {
		if (isFigureEntry(e)) {
			return `round.expectations[${i}] is a figure entry, a continuous passage takes one range per member`;
		}
		const content = (e as PointExpectationTemplate).content;
		if (
			isSelectionTemplate(content) &&
			typeof content.where === 'object' &&
			content.where !== null &&
			'position' in content.where
		) {
			return `round.expectations[${i}].content reads the member heard before, a continuous passage depends on no answer`;
		}
	}
	return null;
}

/** The contract a member's compiled plan must keep; null when it keeps it. */
function memberProblem(plan: RoundPlan, rank: number): string | null {
	const where = `member ${rank}`;
	if (plan.expectations.length !== 1) {
		return `${where} compiles ${plan.expectations.length} expectations, a continuous passage takes one range per member`;
	}
	const e = plan.expectations[0];
	if (e.at === null) return `${where} is in free time`;
	if (e.at.compare(Fraction.ZERO) !== 0) return `${where} starts at ${e.at}, not at its start`;
	if (e.span === 'point') return `${where} is a point, a continuous passage takes ranges`;
	if (e.span.until.compare(plan.length) !== 0) {
		return `${where} ends its range at ${e.span.until}, not at its end ${plan.length}`;
	}
	if (e.role !== 'target')
		return `${where} is a judged rest, a continuous passage leaves silence free`;
	if (plan.handover !== undefined)
		return `${where} hands over, a continuous passage chains no member`;
	if (plan.mutedBars.length > 0) return `${where} mutes bars, a continuous passage plays them all`;
	if (plan.barOffset !== undefined) {
		return `${where} offsets its bar, a continuous passage starts on the downbeat`;
	}
	if (plan.listenUntil !== undefined && plan.listenUntil.compare(plan.length) !== 0) {
		return `${where} stops listening before its end`;
	}
	return null;
}

/** What compiling a continuous passage reads beside the definition and the served round. */
export interface ContinuousResolved {
	previewBeats: number;
	fromRunStart: number | null;
	cache?: ResolutionCache;
	maxExpectations?: number;
}

/**
 * The one round of a whole passage: each member's plan compiled from the same model
 * (`compileRound`, through `compilePassageRound`), then composed into a single timed round — one
 * range per member, shifted by the exact sum of the lengths before it, its bar recomputed from
 * that sum, a single prompt and a listen end at the total length. The sums are bounded before
 * they grow (expectations, bars, subdivision candidates), so a passage too large is refused
 * before any position is generated. Throws `RoundCompileError` naming the exercise and the member.
 */
export function compileContinuousPassage(
	definition: ExerciseDefinition,
	served: PlannedItem,
	meter: Meter,
	resolved: ContinuousResolved
): RoundPlan {
	const problem = continuousProblem(definition);
	if (problem) throw new RoundCompileError(`${definition.id}: ${problem}`);
	const passage = served.passage;
	if (!passage?.items || passage.items.length === 0) {
		throw new RoundCompileError(`${definition.id}: a continuous passage needs its members`);
	}
	const index: PassageIndex = { key: passage.index, of: passage.of };
	const bar = barLength(meter);
	const plans: RoundPlan[] = [];
	let count = 0;
	let length = Fraction.ZERO;
	for (const [rank, item] of passage.items.entries()) {
		const round = {
			...passageRound(definition, index, passage.each, item, rank, passage.items.length),
			exerciseLevel: served.exerciseLevel
		};
		const plan = compilePassageRound(definition, round, resolved.cache, resolved.maxExpectations);
		const problem = memberProblem(plan, rank);
		if (problem) throw new RoundCompileError(`${definition.id}: ${problem}`);
		count += plan.expectations.length;
		if (count > MAX_ROUND_EXPECTATIONS) {
			throw new RoundCompileError(
				`${definition.id}: a continuous passage writes ${count} expectations, more than the ${MAX_ROUND_EXPECTATIONS} a round may hold`
			);
		}
		length = length.add(plan.length);
		const bars = Math.ceil(length.div(bar).toNumber());
		if (bars > MAX_ROUND_BARS) {
			throw new RoundCompileError(
				`${definition.id}: a continuous passage spans ${bars} bars, more than the ${MAX_ROUND_BARS} a round may span`
			);
		}
		plans.push(plan);
	}
	// One policy, window, sensor, prompt and count end across the members.
	const first = plans[0];
	const firstExpectation = first.expectations[0];
	for (const [rank, plan] of plans.entries()) {
		const e = plan.expectations[0];
		if (JSON.stringify(plan.policy) !== JSON.stringify(first.policy)) {
			throw new RoundCompileError(
				`${definition.id}: member ${rank} has another policy, a continuous passage takes one`
			);
		}
		if (e.sensor !== firstExpectation.sensor) {
			throw new RoundCompileError(
				`${definition.id}: member ${rank} listens on another sensor, a continuous passage takes one`
			);
		}
		if (JSON.stringify(e.window) !== JSON.stringify(firstExpectation.window)) {
			throw new RoundCompileError(
				`${definition.id}: member ${rank} has another window, a continuous passage takes one`
			);
		}
		if (JSON.stringify(plan.prompt) !== JSON.stringify(first.prompt)) {
			throw new RoundCompileError(
				`${definition.id}: member ${rank} has another prompt, a continuous passage tells one`
			);
		}
		if (plan.countEndsOn !== first.countEndsOn) {
			throw new RoundCompileError(
				`${definition.id}: member ${rank} counts to another end, a continuous passage counts to one`
			);
		}
	}
	// Compose: each range shifted by the exact sum of the lengths before it.
	const expectations: Expectation[] = [];
	let at = Fraction.ZERO;
	for (const plan of plans) {
		const e = plan.expectations[0];
		expectations.push({
			...e,
			at,
			span: { until: at.add(plan.length) },
			bar: Math.floor(at.div(bar).toNumber())
		});
		at = at.add(plan.length);
	}
	const plan: RoundPlan = {
		prompt: first.prompt,
		expectations,
		length,
		listenUntil: length,
		// The round ends at its total length and listens on past it the receive delay, as a
		// cycle does: what was played just before the end but reported after it still counts.
		handover: length,
		mutedBars: [],
		policy: first.policy,
		...(first.countEndsOn !== undefined && { countEndsOn: first.countEndsOn })
	};
	// The candidates a phrase mode would generate, counted before any position is generated.
	const divisions = plan.policy.pairing.divisions;
	if (
		Array.isArray(divisions) &&
		divisions.length > 0 &&
		divisions.every((d) => typeof d === 'number')
	) {
		const map = createTempoMap(0, [
			{ at: Fraction.ZERO, bpm: tempoOf(definition, served.exerciseLevel), unit: meter.unit }
		]);
		let candidates = 0;
		for (const e of expectations) {
			candidates += subdivisionCandidateCount(
				map,
				e.at as Fraction,
				(e.span as { until: Fraction }).until,
				divisions as number[]
			);
		}
		if (candidates > MAX_SUBDIVISION_CANDIDATES) {
			throw new RoundCompileError(
				`${definition.id}: a continuous passage asks ${candidates} subdivision candidates, at most ${MAX_SUBDIVISION_CANDIDATES}`
			);
		}
	}
	const invalid = validateRoundPlan(plan);
	if (invalid) throw new RoundCompileError(`${definition.id}: round plan is invalid: ${invalid}`);
	return plan;
}

/** The mode a definition's round template names for pairing; null without a round. */
export function roundModeId(definition: ExerciseDefinition): string | null {
	return definition.round?.policy.pairing.mode ?? null;
}
