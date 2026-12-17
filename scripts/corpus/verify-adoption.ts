/**
 * The T9 control pass, committed (final review, minor #3): the shipped constants' first-final TAR
 * on the real corpus, read through BOTH paths that produced the DECISION's numbers, so the
 * adoption evidence can be regenerated from committed code alone — no scratch script.
 *
 * 1. `fresh` — a fresh replay of every take under the embedded configuration (`DEFAULT_VARIANT`,
 *    per-frame@200, aggregation median, click subtract): what production actually does, and the
 *    path `evaluate.ts` walks. Read at the adopted point 0.4/0.1 — the control pass's 29.9 %.
 * 2. `cache` — the T7 machinery (`buildCache` + `evalOutcomes`), twice: the embedded variant
 *    cutting the reading streams at production's own finalization (reads 0.4/0.1 exactly as the
 *    fresh replay does — the cache-vs-fresh coherence the harness pins), and the selection row's
 *    own methodology (the cutting variant at the pre-adoption calibration 0.25/0.01) — the
 *    control pass's 27.5 %. Both are read at the FIXED adopted point 0.4/0.1: the
 *    `globalOperatingPoint` election falls back to 0.9/0.1 (« rien ne décide ») on this corpus
 *    for the embedded configuration — no grid point is globally feasible — as task 9's report
 *    documents; the adopted 0.4/0.1 is the decision's stated point, kept as shipped.
 *
 * The run is read-only: it never writes a report, it prints the reads.
 *
 * Usage: `node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs
 * scripts/corpus/verify-adoption.ts <corpusDir>`
 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JUDGE_PROFILE } from '../../src/lib/infrastructure/audio/chords/constants.ts';
import { DEFAULT_VARIANT } from '../../src/lib/infrastructure/audio/chords/variants.ts';
import type { EvaluateOptions } from './evaluate.ts';
import {
	buildCache,
	evalOutcomes,
	expectationsOf,
	groupByRound,
	preparedTakeOf
} from './derive.ts';
import { loadTake, type LoadedTake, type WavFile } from './loadTake.ts';
import { measuredVariant } from './profile.ts';
import { OPENS_BEFORE_BEAT_S, replay } from './replay.ts';
import { globalOperatingPoint, MAX_FAR, percent, worstFarAt, type Outcome } from './score.ts';
import { firstFinalOutcomesOf, readingsOf } from './sweep.ts';

/** The adopted operating point the constants embed (DECISION.md piste B). */
const POINT = { threshold: 0.4, margin: 0.1 } as const;

/** The window the global operating point is elected within (as every harness report reads it). */
const GLOBAL_POINT_WINDOW_MS = 2000;

/** The embedded configuration, exactly as the T9 control pass ran it. */
const OPTIONS: EvaluateOptions = {
	click: 'subtract',
	profile: 'default',
	pooling: 'per-frame',
	firstReadingMs: 200,
	aggregation: 'median'
};

/** The calibration the T7 selection row rode on (the mirror read's variant, `DECISION.md`). */
const MIRROR_CALIBRATION = { threshold: 0.25, margin: 0.01 } as const;

/** The judged-only share of expected chords in the outcomes — the TAR the reports state. */
export function tarOf(outcomes: readonly Outcome[]): number {
	const judged = outcomes.filter((outcome) => outcome.relation !== 'excluded');
	if (judged.length === 0) return 0;
	return judged.filter((outcome) => outcome.relation === 'expected').length / judged.length;
}

/** The outcomes decided at exactly `point`. */
export function atPoint(
	outcomes: readonly Outcome[],
	point: { threshold: number; margin: number }
): Outcome[] {
	return outcomes.filter(
		(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
	);
}

/**
 * One read of a first-final outcome set at `point`: the TAR tout, then per condition the TAR and
 * the worst relation FAR (the feasibility bar `MAX_FAR` said when crossed), judged counts in
 * every denominator. The shape every harness report states these numbers in.
 */
export function readAt(
	label: string,
	firstFinal: readonly Outcome[],
	point: { threshold: number; margin: number }
): string[] {
	const at = atPoint(firstFinal, point);
	const conditions = [...new Set(firstFinal.map((outcome) => outcome.condition))].sort();
	const events = new Set(firstFinal.map((outcome) => `${outcome.takeId}#${outcome.eventIndex}`));
	return [
		`${label}: point ${point.threshold}/${point.margin}, événements ${events.size}, TAR tout ${percent(tarOf(at))}`,
		...conditions.map((condition) => {
			const atCondition = atPoint(
				firstFinal.filter((outcome) => outcome.condition === condition),
				point
			);
			const worstFar = worstFarAt(
				firstFinal.filter((outcome) => outcome.condition === condition),
				point
			);
			return `  ${condition}: TAR ${percent(tarOf(atCondition))}, pire FAR ${percent(worstFar)}${
				worstFar <= MAX_FAR ? '' : ' — INFEASIBLE'
			} (${atCondition.filter((outcome) => outcome.relation !== 'excluded').length} jugés)`;
		})
	];
}

/**
 * The first-final outcomes of a fresh replay of every take under the embedded configuration —
 * the production path itself, one replay per take as `evaluate.ts` runs it.
 */
export async function freshFirstFinal(corpusDir: string): Promise<Outcome[]> {
	const jsonNames = readdirSync(resolve(corpusDir))
		.filter((name) => name.endsWith('.json'))
		.sort();
	if (jsonNames.length === 0) throw new Error(`No take JSON in ${corpusDir}`);
	const wavs = new Map<string, WavFile>();
	const firstFinal: Outcome[] = [];
	for (const name of jsonNames) {
		const take: LoadedTake = loadTake(corpusDir, name);
		const prepared = preparedTakeOf(take, wavs, OPTIONS.click);
		if (prepared.chordEvents.length === 0) continue;
		const opensAts = take.events.map((event) =>
			Math.max(0, event.timeSec - prepared.cutStart - OPENS_BEFORE_BEAT_S)
		);
		const expectations = expectationsOf(prepared);
		const reports = replay(
			prepared.samples,
			prepared.sampleRate,
			expectations,
			[DEFAULT_VARIANT],
			OPTIONS
		);
		const rounds = groupByRound(reports, opensAts);
		take.events.forEach((event, i) => {
			if (!event.ok || event.kind !== 'chord') return;
			const roundReports = rounds[i];
			if (roundReports.length === 0) return;
			firstFinal.push(
				...firstFinalOutcomesOf(
					readingsOf(roundReports),
					event,
					expectations[i].candidates,
					take.meta.id,
					prepared.condition
				)
			);
		});
	}
	return firstFinal;
}

/**
 * The first-final outcomes read through the T7 spectrum cache: the mirror read of the selection
 * row (the cutting variant at the calibration its methodology rode on) and the embedded variant's
 * production read (cut at production's own finalization rules).
 */
export async function cacheFirstFinal(
	corpusDir: string
): Promise<{ mirror: Outcome[]; production: Outcome[] }> {
	const cache = await buildCache(corpusDir, OPTIONS);
	return {
		mirror: evalOutcomes(
			cache,
			measuredVariant(JUDGE_PROFILE, MIRROR_CALIBRATION.threshold, MIRROR_CALIBRATION.margin),
			{ aggregation: 'median' }
		),
		production: evalOutcomes(cache, DEFAULT_VARIANT, { aggregation: 'median' })
	};
}

/** The control pass whole: the two paths' reads, in print order. */
export async function verifyAdoption(corpusDir: string): Promise<string[]> {
	const lines: string[] = [];
	const fresh = await freshFirstFinal(corpusDir);
	lines.push(...readAt(`fresh replay (${resolve(corpusDir)})`, fresh, POINT));
	const cache = await cacheFirstFinal(corpusDir);
	const elected = globalOperatingPoint(cache.mirror, GLOBAL_POINT_WINDOW_MS);
	lines.push(
		`(cache: the global-point election falls back to ${elected.threshold}/${elected.margin} on ` +
			'this corpus for the embedded configuration — the reads below are at the adopted point)'
	);
	lines.push(
		...readAt(
			`cache, miroir T7 (a) @ calibration ${MIRROR_CALIBRATION.threshold}/${MIRROR_CALIBRATION.margin}`,
			cache.mirror,
			POINT
		)
	);
	lines.push(
		...readAt('cache, production (a) @ 0.4/0.1 (DEFAULT_VARIANT)', cache.production, POINT)
	);
	return lines;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const corpusDir = process.argv[2];
	if (!corpusDir) {
		throw new Error(
			'Usage: node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs scripts/corpus/verify-adoption.ts <corpusDir>'
		);
	}
	verifyAdoption(corpusDir).then((lines) => {
		for (const line of lines) console.log(line);
	});
}
