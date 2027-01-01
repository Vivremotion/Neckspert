import type { Judged } from '../plan';
import type { VerdictEnvelope } from '../round';
import type { PairingResult, VerdictContext, VerdictMode } from './types';

/** The version of the phrase report's shape. */
export const PHRASE_VERDICT_VERSION = 1;

/** One attack of a phrase, as the report keeps it. */
export interface PhraseAttack {
	/** The expectation (range) the attack is judged in. */
	expectation: number;
	/** The corrected instant, in audio seconds. */
	time: number;
	/** False when the reading was unreadable: the instant is kept, the content unknown. */
	readable: boolean;
	/** The content judge's word; null when the reading was unreadable or without content. */
	judged: Judged | null;
	/** 'inside' on a position within the window, 'outside' beyond it, null without divisions. */
	placement: 'inside' | 'outside' | null;
	/** The signed offset in ms; null when no position is associated. */
	offsetMs: number | null;
}

/** The descriptive report of a phrase round: every attack kept, none graded globally. */
export interface PhraseReport {
	attacks: PhraseAttack[];
}

/** The counts the summary reads, derived from the report alone. */
export interface PhraseCounts {
	attacks: number;
	readable: number;
	admitted: number;
	placed: number;
}

/** The counts of a report, by one pure reduction; no proportion on a null denominator. */
export function phraseCounts(report: PhraseReport): PhraseCounts {
	const counts: PhraseCounts = { attacks: 0, readable: 0, admitted: 0, placed: 0 };
	for (const attack of report.attacks) {
		counts.attacks++;
		if (attack.readable) counts.readable++;
		if (attack.judged?.correct === true) counts.admitted++;
		if (attack.placement === 'inside') counts.placed++;
	}
	return counts;
}

/**
 * The descriptive verdict of a phrase round: every attack kept with its range, its content
 * result and its placement; no global success and no global correctness — a silence, a foreign
 * note or an unreadable reading decides nothing by itself.
 */
export function phraseVerdict(): VerdictMode {
	return {
		id: 'phrase',
		descriptive: true,
		validate: (plan) =>
			plan.policy.pairing.mode === 'phrase'
				? null
				: `the phrase verdict needs the phrase pairing, not "${plan.policy.pairing.mode}"`,
		outcome(result: PairingResult, _context: VerdictContext) {
			const extra = new Set(result.extra);
			const report: PhraseReport = {
				attacks: result.pairs.map((pair) => ({
					expectation: pair.expectation,
					time: pair.time,
					readable: pair.readable,
					judged: pair.judged,
					placement: pair.timing === 'on-time' ? 'inside' : extra.has(pair.time) ? 'outside' : null,
					offsetMs: pair.offsetMs
				}))
			};
			return {
				success: null,
				correct: null,
				verdict: { relation: 'phrase', version: PHRASE_VERDICT_VERSION, value: report },
				measures: {},
				detail: report
			};
		}
	};
}

/**
 * The report a verdict envelope carries, when it is a phrase report of a known version with a
 * coherent shape; null otherwise. The backup validation reads it before authorizing a null
 * success on a descriptive attempt.
 */
export function phraseReportOf(verdict: VerdictEnvelope | null | undefined): PhraseReport | null {
	if (!verdict || verdict.relation !== 'phrase' || verdict.version !== PHRASE_VERDICT_VERSION) {
		return null;
	}
	const value = verdict.value as Partial<PhraseReport> | null;
	if (typeof value !== 'object' || value === null || !Array.isArray(value.attacks)) return null;
	let previous = -Infinity;
	for (const attack of value.attacks) {
		if (typeof attack !== 'object' || attack === null) return null;
		const a = attack as Partial<PhraseAttack>;
		if (
			typeof a.expectation !== 'number' ||
			!Number.isInteger(a.expectation) ||
			a.expectation < 0
		) {
			return null;
		}
		if (typeof a.time !== 'number' || !Number.isFinite(a.time)) return null;
		if (a.time < 0 || a.time <= previous) return null;
		previous = a.time;
		if (typeof a.readable !== 'boolean' || (!a.readable && a.judged !== null)) return null;
		if ((a.placement === 'inside') !== (a.offsetMs !== null)) return null;
		if (a.placement !== 'inside' && a.placement !== 'outside' && a.placement !== null) return null;
		if (a.offsetMs !== null && (typeof a.offsetMs !== 'number' || !Number.isFinite(a.offsetMs))) {
			return null;
		}
		if (
			a.judged !== null &&
			(typeof a.judged !== 'object' || typeof (a.judged as Judged).correct !== 'boolean')
		) {
			return null;
		}
	}
	return value as PhraseReport;
}
