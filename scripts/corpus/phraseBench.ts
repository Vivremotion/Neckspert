/**
 * The phrase placement bench entry point. Reads a private annotation file, replays each take
 * through both paths (ideal clock and audio chain), matches detected attacks to ground truth,
 * and writes a JSON report plus a Markdown summary.
 *
 * Usage:
 *   node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs \
 *     scripts/corpus/phraseBench.ts <annotations.json> <outDir> \
 *     [--divisions=1,2,3,4] [--window=30] [--match-threshold=150] [--strategy=nearest|exclusive]
 *
 * The annotation file and its WAVs are private: they live outside git (see .gitignore).
 * No personal path or real excerpt is written into the repository.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
	parsePhraseAnnotations,
	type PhraseAnnotationFile,
	type PhraseTakeAnnotation
} from './phraseAnnotations.ts';
import { matchAttacks, DEFAULT_MATCH_THRESHOLD_MS } from './phraseMatch.ts';
import { computePathReport, type PathReport } from './phraseReport.ts';
import { buildPhraseRanges, idealClockAttacks, audioChainAttacks } from './phraseReplay.ts';
import type { PlacementStrategy } from '../../src/lib/domain/time/judge/optionalPlacement.ts';

export const BENCH_REPORT_VERSION = 1;

export interface BenchOptions {
	annotationsPath: string;
	outDir: string;
	divisions: readonly number[] | null;
	windowMs: number;
	matchThresholdMs: number;
	strategy?: PlacementStrategy;
}

export interface TakeBenchReport {
	id: string;
	tempoBpm: number;
	latencyMs: number;
	windowMs: number;
	divisions: readonly number[] | null;
	origin: string;
	idealClock: PathReport;
	audioChain: PathReport;
}

export interface BenchReport {
	version: number;
	takes: TakeBenchReport[];
	summary: {
		takeCount: number;
		totalTruthAttacks: number;
		totalDetectedIdeal: number;
		totalDetectedAudio: number;
	};
}

export interface BenchResult {
	reportPath: string;
	summaryPath: string;
	report: BenchReport;
}

/**
 * Runs the bench over an annotation file: validates, replays each take through both paths,
 * matches and reports. Writes `report.json` and `summary.md` into `outDir`.
 */
export async function runBench(options: BenchOptions): Promise<BenchResult> {
	const { annotationsPath, outDir, divisions, windowMs, matchThresholdMs } = options;
	const strategy = options.strategy ?? 'nearest';

	const raw = JSON.parse(readFileSync(resolve(annotationsPath), 'utf8')) as unknown;
	const file = parsePhraseAnnotations(raw);
	const wavDir = dirname(resolve(annotationsPath));

	mkdirSync(resolve(outDir), { recursive: true });

	const takes: TakeBenchReport[] = [];
	for (const take of file.takes) {
		takes.push(await benchTake(take, wavDir, divisions, windowMs, matchThresholdMs, strategy));
	}

	const report: BenchReport = {
		version: BENCH_REPORT_VERSION,
		takes,
		summary: {
			takeCount: takes.length,
			totalTruthAttacks: takes.reduce((sum, t) => sum + t.idealClock.truthAttacks, 0),
			totalDetectedIdeal: takes.reduce((sum, t) => sum + t.idealClock.detectedAttacks, 0),
			totalDetectedAudio: takes.reduce((sum, t) => sum + t.audioChain.detectedAttacks, 0)
		}
	};

	const reportPath = join(resolve(outDir), 'report.json');
	const summaryPath = join(resolve(outDir), 'summary.md');
	writeFileSync(reportPath, JSON.stringify(report, null, 2));
	writeFileSync(summaryPath, summaryOf(report));

	return { reportPath, summaryPath, report };
}

async function benchTake(
	take: PhraseTakeAnnotation,
	wavDir: string,
	divisions: readonly number[] | null,
	windowMs: number,
	matchThresholdMs: number,
	strategy: PlacementStrategy
): Promise<TakeBenchReport> {
	const ranges = buildPhraseRanges(take);
	// Ambiguous attacks are excluded from matching and reporting in both paths.
	const scoredTruth = take.attacks.filter((a) => !a.ambiguous);

	// Ideal clock path: ground truth times placed directly, no latency subtraction.
	const idealDetected = idealClockAttacks(take, ranges, divisions, windowMs, strategy);
	const idealMatch = matchAttacks(scoredTruth, idealDetected, matchThresholdMs);
	const idealReport = computePathReport({
		truth: scoredTruth,
		detected: idealDetected,
		match: idealMatch
	});

	// Audio chain path: WAV through production detectors, latency subtracted once, then placed.
	const audioDetected = await audioChainAttacks(
		take,
		ranges,
		divisions,
		windowMs,
		strategy,
		wavDir
	);
	const audioMatch = matchAttacks(scoredTruth, audioDetected, matchThresholdMs);
	const audioReport = computePathReport({
		truth: scoredTruth,
		detected: audioDetected,
		match: audioMatch
	});

	return {
		id: take.id,
		tempoBpm: take.tempoBpm,
		latencyMs: take.latencyMs,
		windowMs,
		divisions,
		origin: take.origin,
		idealClock: idealReport,
		audioChain: audioReport
	};
}

/** A Markdown summary with explicit denominators, no global score. */
function summaryOf(report: BenchReport): string {
	const lines: string[] = [
		'# Phrase placement bench — summary',
		'',
		`Takes: ${report.summary.takeCount}`,
		`Ground-truth attacks (non-ambiguous): ${report.summary.totalTruthAttacks}`,
		`Detected (ideal clock): ${report.summary.totalDetectedIdeal}`,
		`Detected (audio chain): ${report.summary.totalDetectedAudio}`,
		''
	];

	for (const take of report.takes) {
		lines.push(`## ${take.id}`);
		lines.push(
			`Tempo ${take.tempoBpm} bpm · latency ${take.latencyMs} ms · window ±${take.windowMs} ms · divisions [${take.divisions?.join(', ') ?? 'none'}] · origin: ${take.origin}`
		);
		lines.push('');
		lines.push('| Metric | Ideal clock | Audio chain |');
		lines.push('| --- | ---: | ---: |');
		lines.push(
			`| Truth attacks (denominator) | ${take.idealClock.truthAttacks} | ${take.audioChain.truthAttacks} |`
		);
		lines.push(
			`| Detected attacks | ${take.idealClock.detectedAttacks} | ${take.audioChain.detectedAttacks} |`
		);
		lines.push(`| Matched | ${take.idealClock.matched} | ${take.audioChain.matched} |`);
		lines.push(`| Losses | ${take.idealClock.losses} | ${take.audioChain.losses} |`);
		lines.push(`| Extras | ${take.idealClock.extras} | ${take.audioChain.extras} |`);
		lines.push(`| Unreadable | ${take.idealClock.unreadable} | ${take.audioChain.unreadable} |`);
		lines.push(
			`| Pitch errors | ${take.idealClock.pitchErrors}/${take.idealClock.pitchKnown} | ${take.audioChain.pitchErrors}/${take.audioChain.pitchKnown} |`
		);
		lines.push(
			`| Range correct | ${take.idealClock.rangeCorrect}/${take.idealClock.rangeTotal} | ${take.audioChain.rangeCorrect}/${take.audioChain.rangeTotal} |`
		);
		lines.push(
			`| Placed inside | ${take.idealClock.placed}/${take.idealClock.placementTotal} | ${take.audioChain.placed}/${take.audioChain.placementTotal} |`
		);
		lines.push(
			`| Mean |offset| (ms) | ${formatMs(take.idealClock.meanAbsoluteOffsetMs)} | ${formatMs(take.audioChain.meanAbsoluteOffsetMs)} |`
		);
		lines.push(
			`| Max |offset| (ms) | ${formatMs(take.idealClock.maxAbsoluteOffsetMs)} | ${formatMs(take.audioChain.maxAbsoluteOffsetMs)} |`
		);
		lines.push('');
	}

	lines.push('---');
	lines.push(
		'No global score is computed. Each metric carries its own denominator. Ambiguous attacks are excluded from denominators.'
	);
	lines.push(
		'The ideal clock path isolates the time engine; the audio chain path measures the full detection chain.'
	);
	return lines.join('\n');
}

function formatMs(value: number | null): string {
	return value === null ? '—' : value.toFixed(1);
}

// ---- CLI entry point --------------------------------------------------------------

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename ?? '');

if (isMain) {
	const args = process.argv.slice(2);
	const positional = args.filter((a) => !a.startsWith('--'));
	const flags = new Map<string, string>();
	for (const arg of args) {
		if (arg.startsWith('--')) {
			const [key, value] = arg.slice(2).split('=');
			flags.set(key, value ?? '');
		}
	}

	if (positional.length < 2) {
		console.error(
			'Usage: node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs \\\n' +
				'  scripts/corpus/phraseBench.ts <annotations.json> <outDir> \\\n' +
				'  [--divisions=1,2,3,4] [--window=30] [--match-threshold=150] [--strategy=nearest|exclusive]'
		);
		process.exit(1);
	}

	const divisionsRaw = flags.get('divisions');
	const divisions = divisionsRaw ? divisionsRaw.split(',').map(Number) : [1, 2, 3, 4];
	const windowMs = Number(flags.get('window') ?? '30');
	const matchThresholdMs = Number(
		flags.get('match-threshold') ?? String(DEFAULT_MATCH_THRESHOLD_MS)
	);
	const strategy = (flags.get('strategy') ?? 'nearest') as PlacementStrategy;

	runBench({
		annotationsPath: positional[0],
		outDir: positional[1],
		divisions,
		windowMs,
		matchThresholdMs,
		strategy
	})
		.then((result) => {
			console.log(`Report: ${result.reportPath}`);
			console.log(`Summary: ${result.summaryPath}`);
		})
		.catch((error: unknown) => {
			console.error((error as Error).message);
			process.exit(1);
		});
}
