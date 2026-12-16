/**
 * The T8 complementary runs (the author's order at the T8 decision gate): the gate-then-median
 * and gate-then-per-frame combinations and the per-frame aggregation option at `'max'` —
 * {flatness-median, flatness-per-frame (médiane), flatness-per-frame (max), per-frame (max)} ×
 * first reading {250, 200} — each replayed into its own cache, each re-deriving shape (b) ONLY
 * (seeds identity + the spike's, T4's bounded grid, `SELECT_PASSES` passes), each read at its
 * own global operating point (T3) with take-level bootstrap deltas vs the max@250 reference (T2).
 *
 * The T7 reference numbers are reused, NOT re-measured; one cell — the reference's own (b)
 * transform and delta — is re-derived on a freshly rebuilt max@250 cache as the
 * cache/regeneration coherence cross-check, and stated in the section.
 *
 * The author-mandated confidence analysis rides the same caches, no extra replay: for every
 * outcome whose decision is absent or wrong at a config's own global point, the margin — winner
 * score minus the expected chord's score (and winner-vs-second) — is recorded
 * (`confidenceRecordsOf`), then read three ways: per chord (which chords are structurally
 * weak), along the run (is confidence improving, any dispersion spikes), and per policy vs the
 * reference (the chords a policy helps and the ones it hurts).
 *
 * Usage: `node --experimental-transform-types --import ./register-extensionless.mjs
 * derive-run-t8.ts <corpusDir> <outDir> [--click=subtract|gate]` — the T8 section is written
 * into `<outDir>/report.md`, between markers, replacing a previous pass.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PoolAggregation, Pooling } from '../../src/lib/infrastructure/audio/chords/NnlsChordVerifier.ts';
import { DEFAULT_VARIANT, type JudgeVariant } from '../../src/lib/infrastructure/audio/chords/variants.ts';
import {
	buildCache,
	confidenceRecordsOf,
	conditionOf,
	measuredProfilesByGuitar,
	preparedTakeOf,
	type CachedEvent,
	type ConfidenceRecord
} from './derive.ts';
import type { EvaluateOptions } from './evaluate.ts';
import { loadTake, type WavFile } from './loadTake.ts';
import {
	applyTransformOf,
	deriveTransformFor,
	evalGrouped,
	GLOBAL_POINT_WINDOW_MS,
	hashOf,
	SELECT_PASSES,
	splitTakes
} from './derive-run.ts';
import { MAX_FAR, globalOperatingPoint, percent, type Outcome } from './score.ts';
import { bootstrapTarDelta } from './stats.ts';

/** The bootstrap draws of the deltas (T2's take-level resampling). */
const BOOTSTRAP_DRAWS = 1000;

/** A fixed seed so the bootstrap resamples are reproducible (the T7 report's own). */
const REPORT_SEED = 20261216;

/** T7's committed max@250 · (b) transform — the coherence cross-check's expected values. */
const T7_TRANSFORM = [1.0, 1.001, 0.5, 1.988, 1.0, 0.5, 1.0, 1.0, 1.0, 1.0];

/** T7's committed max@250 · (b) delta and CI — re-derived here, compared, stated. */
const T7_B_DELTA = { delta: 0.532, lo: 0.449, hi: 0.604 };

/** One new configuration of the T8 matrix: its pooling, its first reading, its aggregation. */
export interface T8Config {
	/** The row id, as the report's tables name it (the ` · (b)` suffix is the shape). */
	id: string;
	pooling: Pooling;
	firstReadingMs: number;
	aggregation?: PoolAggregation;
}

/**
 * The eight new configurations: the two gate combinations (each with the median aggregation its
 * singletons carried), the per-frame aggregation at max, and the shared aggregation on
 * flatness-per-frame (the gate sits before the per-frame judging, the aggregation switch after
 * it, same as plain per-frame).
 */
export const T8_CONFIGS: readonly T8Config[] = (
	[
		{ pooling: 'flatness-median' },
		{ pooling: 'flatness-per-frame' },
		{ pooling: 'flatness-per-frame', aggregation: 'max' as const },
		{ pooling: 'per-frame', aggregation: 'max' as const }
	] as const
).flatMap(({ pooling, aggregation }) =>
	[250, 200].map((firstReadingMs) => ({
		id: `${pooling}${aggregation ? '(max)' : ''}@${firstReadingMs} · (b)`,
		pooling,
		firstReadingMs,
		...(aggregation ? { aggregation } : {})
	}))
);

// ---- the confidence analysis helpers (plan T8, author-mandated) ----

/** The relations an absent or wrong decision falls into (the FAR relations, plus silence). */
const ABSENT_OR_WRONG: readonly string[] = ['inversion', 'octave', 'quality', 'previous', 'other', 'none'];

/** The quantile `q` of a sample (linear interpolation between the order statistics). */
function quantile(values: readonly number[], q: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const pos = q * (sorted.length - 1);
	const base = Math.floor(pos);
	const next = Math.min(base + 1, sorted.length - 1);
	return sorted[base]! + (pos - base) * (sorted[next]! - sorted[base]!);
}

/** One chord's margins over the corpus: the structurally-weak view. */
export interface ChordMarginRow {
	chord: string;
	/** The chord's judged events (excluded ones out of every denominator). */
	events: number;
	/** How many of them decided absent or wrong. */
	absentOrWrong: number;
	/** Winner − expected over those decisions; 0 when there is none. */
	marginMin: number;
	marginMedian: number;
	marginP90: number;
}

/**
 * The margins of every absent or wrong decision, grouped by expected chord: a chord whose
 * margins sit far above 0 on every concerned event is structurally out of the profile's reach —
 * the expected chord always loses to the winner by that much. Excluded events (out of the
 * judge's range) leave every denominator; a chord with no absent-or-wrong decision reads zeros.
 */
export function chordMarginRows(records: readonly ConfidenceRecord[]): ChordMarginRow[] {
	const byChord = new Map<string, ConfidenceRecord[]>();
	for (const rec of records) {
		if (rec.relation === 'excluded') continue;
		const group = byChord.get(rec.chord) ?? [];
		group.push(rec);
		byChord.set(rec.chord, group);
	}
	return [...byChord.keys()].sort().map((chord) => {
		const group = byChord.get(chord)!;
		const margins = group
			.filter((rec) => ABSENT_OR_WRONG.includes(rec.relation))
			.map((rec) => rec.margin);
		return {
			chord,
			events: group.length,
			absentOrWrong: margins.length,
			marginMin: margins.length > 0 ? Math.min(...margins) : 0,
			marginMedian: quantile(margins, 0.5),
			marginP90: quantile(margins, 0.9)
		};
	});
}

/** One slice of the run: the margins along the corpus order. */
export interface TrendRow {
	/** The slice's span in corpus order, 1-based. */
	slice: string;
	events: number;
	absentOrWrong: number;
	marginMedian: number;
	marginP90: number;
	/** The single largest margin of the slice (the dispersion spikes the author asked about). */
	marginMax: number;
}

/**
 * The margins along the run: the judged records in corpus order (the cache iterates the takes
 * by sorted file name, the events in order), split into `parts` consecutive slices — is
 * confidence improving along the takes, and where are the large single margins.
 */
export function trendRows(records: readonly ConfidenceRecord[], parts: number): TrendRow[] {
	const judged = records.filter((rec) => rec.relation !== 'excluded');
	const size = Math.ceil(judged.length / parts);
	const rows: TrendRow[] = [];
	for (let i = 0; i < judged.length; i += size) {
		const slice = judged.slice(i, i + size);
		const margins = slice
			.filter((rec) => ABSENT_OR_WRONG.includes(rec.relation))
			.map((rec) => rec.margin);
		rows.push({
			slice: `${i + 1}–${i + slice.length}`,
			events: slice.length,
			absentOrWrong: margins.length,
			marginMedian: quantile(margins, 0.5),
			marginP90: quantile(margins, 0.9),
			marginMax: margins.length > 0 ? Math.max(...margins) : 0
		});
	}
	return rows;
}

/** One chord's shift under a policy, vs the reference: the helps-some-hurts-others view. */
export interface ChordShift {
	chord: string;
	/** The chord's TAR at the reference's point and at the policy's own point. */
	refTar: number;
	policyTar: number;
	/** The chord's judged events the two sides share. */
	events: number;
	/** Events that flipped absent/wrong → expected (helped) and expected → absent/wrong (hurt). */
	helped: number;
	hurt: number;
}

const tarOfRecords = (records: readonly ConfidenceRecord[]): number => {
	const judged = records.filter((rec) => rec.relation !== 'excluded');
	if (judged.length === 0) return 0;
	return judged.filter((rec) => rec.relation === 'expected').length / judged.length;
};

/**
 * Per chord: how a policy's outcomes move against the reference's, each side at its own global
 * point (the deltas table's convention). A chord improves when its TAR rises — the flips say
 * which events moved; a chord worsens when it falls. Only the events the two sides share (the
 * intersection of their caches) count; chords with no shared judged event are left out.
 */
export function chordShiftsOf(
	reference: readonly ConfidenceRecord[],
	policy: readonly ConfidenceRecord[]
): { improved: ChordShift[]; worsened: ChordShift[] } {
	const keyOf = (rec: ConfidenceRecord) => `${rec.takeId}#${rec.eventIndex}`;
	const refByKey = new Map(reference.map((rec) => [keyOf(rec), rec]));
	const byChord = new Map<string, { ref: ConfidenceRecord[]; policy: ConfidenceRecord[] }>();
	for (const rec of policy) {
		const ref = refByKey.get(keyOf(rec));
		if (!ref) continue;
		const group = byChord.get(rec.chord) ?? { ref: [], policy: [] };
		group.policy.push(rec);
		group.ref.push(ref);
		byChord.set(rec.chord, group);
	}
	const shifts = [...byChord.keys()].sort().map((chord) => {
		const { ref, policy: pol } = byChord.get(chord)!;
		const helped = ref.filter(
			(rec, i) =>
				rec.relation !== 'expected' && rec.relation !== 'excluded' && pol[i].relation === 'expected'
		).length;
		const hurt = ref.filter(
			(rec, i) =>
				rec.relation === 'expected' &&
				pol[i].relation !== 'expected' &&
				pol[i].relation !== 'excluded'
		).length;
		return {
			chord,
			refTar: tarOfRecords(ref),
			policyTar: tarOfRecords(pol),
			events: ref.filter((rec) => rec.relation !== 'excluded').length,
			helped,
			hurt
		};
	});
	return {
		improved: shifts.filter((shift) => shift.policyTar > shift.refTar),
		worsened: shifts.filter((shift) => shift.policyTar < shift.refTar)
	};
}

// ---- the section writer ----

const T8_START = '<!-- T8:run-complementaire:start -->';
const T8_END = '<!-- T8:run-complementaire:end -->';

/**
 * Writes the T8 section into a report: appended at the end when the markers are absent,
 * replacing the previous pass's section between them otherwise (idempotent regeneration).
 */
export function upsertSection(report: string, section: string): string {
	const block = `${T8_START}\n${section.trimEnd()}\n${T8_END}`;
	const from = report.indexOf(T8_START);
	const to = report.indexOf(T8_END);
	if (from >= 0 && to > from) {
		return report.slice(0, from) + block + report.slice(to + T8_END.length);
	}
	const base = report.endsWith('\n') || report.length === 0 ? report : `${report}\n`;
	return `${base}\n${block}\n`;
}

// ---- the runner ----

/** One measured row of the T8 matrix. */
export interface T8Row {
	id: string;
	configEvents: number;
	horizonCappedWindows: number;
	horizonCappedEvents: number;
	point: { threshold: number; margin: number };
	feasible: boolean;
	tarByCondition: ReadonlyMap<string, number>;
	tarTout: number;
	transform: readonly number[];
	delta?: number;
	lo?: number;
	hi?: number;
	deltaByCondition?: ReadonlyMap<string, { delta: number; lo: number; hi: number }>;
	/** The confidence records at the row's own point, on the row's own cache. */
	records: readonly ConfidenceRecord[];
}

/** What the run returns: the rows, the cross-check, the section it wrote. */
export interface T8Summary {
	rows: readonly T8Row[];
	/** The reference's own numbers, reused as T7 measured them. */
	reference: {
		point: { threshold: number; margin: number };
		tarTout: number;
		tarByCondition: ReadonlyMap<string, number>;
	};
	/** The cache/regeneration coherence cross-check on the max@250 · (b) cell. */
	crossCheck: {
		transformMatchesT7: boolean;
		delta: number;
		lo: number;
		hi: number;
		matchesT7: boolean;
	};
	section: string;
}

/** The outcomes at one point (excluded ones kept — the TAR denominators filter them). */
function atPoint(outcomes: readonly Outcome[], point: { threshold: number; margin: number }): Outcome[] {
	return outcomes.filter(
		(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
	);
}

function tarOf(outcomes: readonly Outcome[]): number {
	const judged = outcomes.filter((outcome) => outcome.relation !== 'excluded');
	if (judged.length === 0) return 0;
	return judged.filter((outcome) => outcome.relation === 'expected').length / judged.length;
}

function worstFarOf(outcomes: readonly Outcome[], point: { threshold: number; margin: number }): number {
	const FAR_RELATIONS = ['inversion', 'octave', 'quality', 'previous', 'other'] as const;
	const judged = atPoint(outcomes, point).filter((outcome) => outcome.relation !== 'excluded');
	if (judged.length === 0) return 1;
	return Math.max(
		...FAR_RELATIONS.map(
			(relation) => judged.filter((outcome) => outcome.relation === relation).length / judged.length
		)
	);
}

/** The small seeded prng the bootstrap's draws use (T7's own). */
function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export async function runT8(
	corpusDir: string,
	outDir: string,
	options: EvaluateOptions
): Promise<T8Summary> {
	// ---- the takes, the measured profiles ----
	const jsonNames = readdirSync(resolve(corpusDir))
		.filter((name) => name.endsWith('.json'))
		.sort();
	if (jsonNames.length === 0) throw new Error(`No take JSON in ${corpusDir}`);
	const takes = jsonNames.map((name) => loadTake(corpusDir, name));
	const wavs = new Map<string, WavFile>();
	const prepared = takes.map((take) => preparedTakeOf(take, wavs, options.click));
	const measuredProfiles = measuredProfilesByGuitar(prepared);
	const takeGuitar = new Map(takes.map((take) => [take.meta.id, take.meta.guitar]));
	const conditionOfTake = new Map(
		takes.map((take, i) => [take.meta.id, conditionOf(prepared[i].take)])
	);
	const measuredDiConditions = new Set(
		takes
			.filter((take) => take.meta.input.kind === 'di' && measuredProfiles.has(take.meta.guitar))
			.map((take) => conditionOfTake.get(take.meta.id)!)
	);

	// ---- the reference cache (max@250): T7's configuration, rebuilt once for the deltas'
	// take-level bootstrap and for the coherence cross-check ----
	console.log('[t8] reference: building the max@250 cache (max pooling, 1/h)…');
	const cache = await buildCache(corpusDir, options);
	const split = splitTakes([...new Set(cache.map((entry) => entry.takeId))]);
	const derivationSet = new Set(split.derivation);
	const derivationEvents = cache.filter(
		(entry) => derivationSet.has(entry.takeId) && measuredDiConditions.has(entry.condition)
	);
	const derivationConditions = [...new Set(derivationEvents.map((entry) => entry.condition))];
	if (derivationConditions.length === 0) {
		throw new Error('runT8: no derivation-half events in the measured chevalet-DI conditions');
	}
	const primaryGuitar = [...measuredProfiles.keys()].sort()[0];
	const base = measuredProfiles.get(primaryGuitar)!;
	const measuredOf = (entry: CachedEvent): boolean =>
		measuredDiConditions.has(entry.condition) && measuredProfiles.has(takeGuitar.get(entry.takeId)!);
	const variantOfProfile = (profile: readonly number[]): JudgeVariant => ({
		id: 'candidate',
		profile,
		threshold: DEFAULT_VARIANT.threshold,
		margin: DEFAULT_VARIANT.margin
	});
	const variantOfEntry =
		(profileOf: (guitar: string) => readonly number[]) => (entry: CachedEvent) =>
			measuredOf(entry)
				? variantOfProfile(profileOf(takeGuitar.get(entry.takeId)!))
				: DEFAULT_VARIANT;

	const referenceFirstFinal = evalGrouped(cache, () => DEFAULT_VARIANT, false).firstFinal;
	const referencePoint = globalOperatingPoint(referenceFirstFinal, GLOBAL_POINT_WINDOW_MS);
	const referenceAtPoint = atPoint(referenceFirstFinal, referencePoint);
	const conditions = [...new Set(referenceFirstFinal.map((outcome) => outcome.condition))].sort();
	const referenceTarByCondition = new Map(
		conditions.map((condition) => [
			condition,
			tarOf(referenceAtPoint.filter((outcome) => outcome.condition === condition))
		])
	);

	// ---- the coherence cross-check: the reference's own (b) cell, re-derived on this cache ----
	console.log('[t8] cross-check: re-deriving the max@250 · (b) cell (T7\u2019s committed numbers)…');
	const referenceShapes = deriveTransformFor(derivationEvents, derivationConditions, base, SELECT_PASSES);
	const crossCheckTransform = referenceShapes.transform;
	const transformMatchesT7 =
		crossCheckTransform.map((h) => h.toFixed(3)).join(', ') ===
		T7_TRANSFORM.map((h) => h.toFixed(3)).join(', ');
	const referenceBOutcomes = evalGrouped(
		cache,
		variantOfEntry((guitar) => applyTransformOf(referenceShapes.transform)(measuredProfiles.get(guitar)!)),
		false
	).firstFinal;
	const referenceBPoint = globalOperatingPoint(referenceBOutcomes, GLOBAL_POINT_WINDOW_MS);
	const crossCheckDelta = bootstrapTarDelta(
		atPoint(referenceBOutcomes, referenceBPoint),
		referenceAtPoint,
		{ draws: BOOTSTRAP_DRAWS, rng: mulberry32(REPORT_SEED + hashOf('max@250 · (b)')) }
	);
	const matchesT7 =
		Math.abs(crossCheckDelta.delta - T7_B_DELTA.delta) <= 0.001 &&
		Math.abs(crossCheckDelta.lo - T7_B_DELTA.lo) <= 0.001 &&
		Math.abs(crossCheckDelta.hi - T7_B_DELTA.hi) <= 0.001;
	console.log(
		`[t8] cross-check: transform ${transformMatchesT7 ? 'matches' : 'DIFFERS from'} T7's committed transform; delta ${percent(crossCheckDelta.delta)} [${percent(crossCheckDelta.lo)}, ${percent(crossCheckDelta.hi)}] vs T7's ${percent(T7_B_DELTA.delta)} [${percent(T7_B_DELTA.lo)}, ${percent(T7_B_DELTA.hi)}] — ${matchesT7 ? 'coherent' : 'INCOHERENT'}`
	);

	// ---- the reference's confidence records (1/h at its own global point) ----
	console.log('[t8] reference: reading the confidence records…');
	const referenceRecords = confidenceRecordsOf(cache, DEFAULT_VARIANT, referencePoint);

	// ---- the eight new configurations ----
	const rows: T8Row[] = [];
	for (let i = 0; i < T8_CONFIGS.length; i++) {
		const config = T8_CONFIGS[i];
		console.log(`[t8] config ${i + 1}/${T8_CONFIGS.length}: ${config.id} — building the cache…`);
		const configCache = await buildCache(corpusDir, { ...options, ...config });
		console.log(`[t8] config ${i + 1}/${T8_CONFIGS.length}: ${config.id} — deriving shape (b)…`);
		const configDerivationEvents = configCache.filter(
			(entry) => derivationSet.has(entry.takeId) && measuredDiConditions.has(entry.condition)
		);
		const configConditions = [...new Set(configDerivationEvents.map((entry) => entry.condition))];
		if (configConditions.length === 0) {
			throw new Error(`runT8: config ${config.id} left no derivation-half event`);
		}
		const shapes = deriveTransformFor(configDerivationEvents, configConditions, base, SELECT_PASSES);
		const judge = config.aggregation ? { aggregation: config.aggregation } : undefined;
		const firstFinal = evalGrouped(
			configCache,
			variantOfEntry((guitar) => applyTransformOf(shapes.transform)(measuredProfiles.get(guitar)!)),
			false,
			judge
		).firstFinal;
		const point = globalOperatingPoint(firstFinal, GLOBAL_POINT_WINDOW_MS);
		const atPointOutcomes = atPoint(firstFinal, point);
		const row: T8Row = {
			id: config.id,
			configEvents: configCache.length,
			horizonCappedWindows: configCache.reduce((sum, entry) => sum + entry.horizonCappedWindows, 0),
			horizonCappedEvents: configCache.filter((entry) => entry.horizonCappedWindows > 0).length,
			point,
			feasible: conditions.every(
				(condition) =>
					worstFarOf(
						firstFinal.filter((outcome) => outcome.condition === condition),
						point
					) <= MAX_FAR
			),
			tarByCondition: new Map(
				conditions.map((condition) => [
					condition,
					tarOf(atPointOutcomes.filter((outcome) => outcome.condition === condition))
				])
			),
			tarTout: tarOf(atPointOutcomes),
			transform: shapes.transform
		};
		console.log(`[t8] config ${i + 1}/${T8_CONFIGS.length}: ${config.id} — bootstrapping the delta…`);
		const pooled = bootstrapTarDelta(atPointOutcomes, referenceAtPoint, {
			draws: BOOTSTRAP_DRAWS,
			rng: mulberry32(REPORT_SEED + hashOf(config.id))
		});
		row.delta = pooled.delta;
		row.lo = pooled.lo;
		row.hi = pooled.hi;
		const deltaByCondition = new Map<string, { delta: number; lo: number; hi: number }>();
		for (const condition of conditions) {
			const a = atPointOutcomes.filter((outcome) => outcome.condition === condition);
			const b = referenceAtPoint.filter((outcome) => outcome.condition === condition);
			if (
				a.filter((outcome) => outcome.relation !== 'excluded').length === 0 ||
				b.filter((outcome) => outcome.relation !== 'excluded').length === 0
			) {
				continue;
			}
			deltaByCondition.set(
				condition,
				bootstrapTarDelta(a, b, {
					draws: BOOTSTRAP_DRAWS,
					rng: mulberry32(REPORT_SEED + hashOf(`${config.id}|${condition}`))
				})
			);
		}
		row.deltaByCondition = deltaByCondition;
		// The confidence records at the row's own point — no extra replay, the cache carries all.
		row.records = confidenceRecordsOf(
			configCache,
			variantOfEntry((guitar) => applyTransformOf(shapes.transform)(measuredProfiles.get(guitar)!)),
			point,
			judge
		);
		rows.push(row);
	}

	// ---- the section ----
	const section = t8Section({
		conditions,
		reference: {
			id: 'max@250 · 1/h (référence)',
			point: referencePoint,
			tarTout: tarOf(referenceAtPoint),
			tarByCondition: referenceTarByCondition,
			records: referenceRecords
		},
		rows,
		crossCheck: {
			transform: crossCheckTransform,
			transformMatchesT7,
			delta: crossCheckDelta,
			matchesT7
		},
		cacheEvents: cache.length
	});

	mkdirSync(resolve(outDir), { recursive: true });
	const reportPath = join(resolve(outDir), 'report.md');
	let report = '';
	try {
		report = readFileSync(reportPath, 'utf8');
	} catch {
		report = '';
	}
	writeFileSync(reportPath, upsertSection(report, section));

	return {
		rows,
		reference: {
			point: referencePoint,
			tarTout: tarOf(referenceAtPoint),
			tarByCondition: referenceTarByCondition
		},
		crossCheck: {
			transformMatchesT7,
			delta: crossCheckDelta.delta,
			lo: crossCheckDelta.lo,
			hi: crossCheckDelta.hi,
			matchesT7
		},
		section
	};
}

/** Assembles the report section from the measured data. */
function t8Section(input: {
	conditions: readonly string[];
	reference: {
		id: string;
		point: { threshold: number; margin: number };
		tarTout: number;
		tarByCondition: ReadonlyMap<string, number>;
		records: readonly ConfidenceRecord[];
	};
	rows: readonly T8Row[];
	crossCheck: {
		transform: readonly number[];
		transformMatchesT7: boolean;
		delta: { delta: number; lo: number; hi: number };
		matchesT7: boolean;
	};
	cacheEvents: number;
}): string {
	const report: string[] = [];
	report.push('## Run complémentaire de la porte T8');
	report.push('');
	report.push(
		'Les configurations que l\u2019auteur a ordonnées à la porte T8 : les deux combinaisons du gate d\u2019harmonicité — **flatness × median** (le gate écarte d\u2019abord les trames bruitées, puis médiane par bin des survivantes) et **flatness × per-frame** (le gate, puis le jugement trame à trame du T6) —, l\u2019**agrégation par max** du per-frame (la proposition de l\u2019auteur : accepter si une seule trame passe la barre) et la même agrégation partagée par flatness-per-frame (le gate siège avant le jugement par trame, l\u2019agrégation après, comme pour le per-frame simple). Huit configurations : ces quatre politiques × première lecture {250, 200} ms. Chacune rejoue le corpus dans **son propre cache**, y re-dérive **la seule forme (b)** (graines identité et `[0.71, 1, 1, 0.71, 1, …]`, gril borné du T4 `0.5, 0.71, 1, 1.41, 2`, 2 passes) et se lit à **son propre point de fonctionnement global** (T3).'
	);
	report.push('');
	report.push(
		'- dénominateurs : le TAR lit la part des décisions attendues parmi les outcomes jugés au point (les exclus — hors du range du juge — sortent de chaque dénominateur) ; chaque configuration juge depuis son propre cache, ses événements sans lecture sortent de ses seuls dénominateurs.'
	);
	report.push(
		'- **référence réutilisée, non re-mesurée** : la référence `max@250 · 1/h` et ses lignes du T7 (dont `max@250 · (b)`, Δ 53,2 % [44,9 ; 60,4], et `per-frame@200 · (b)`, Δ 58,6 % [51,5 ; 65,5]) sont celles du T7 ; le cache max@250 est reconstruit une fois pour le bootstrap par prise des deltas et pour le contrôle de cohérence ci-dessous. Le caveat du point global dégénéré de la référence (T7) s\u2019applique tel quel : le plancher honnête d\u2019un Δ de (b) est ~44 %, pas ~53 % — les deltas vs max mesurent la sortie du silence.'
	);
	report.push(
		`- contrôle de cohérence cache/régénération : la transformée (b) de la référence re-dérivée sur ce cache lit \`${input.crossCheck.transform.map((h) => h.toFixed(3)).join(', ')}\` — ${input.crossCheck.transformMatchesT7 ? '**identique** à la transformée commise du T7' : '**DIFFÉRENTE** de la transformée commise du T7'} —, et son delta relit ${percent(input.crossCheck.delta.delta)} [${percent(input.crossCheck.delta.lo)}, ${percent(input.crossCheck.delta.hi)}] contre 53,2 % [44,9 ; 60,4] commis : ${input.crossCheck.matchesT7 ? 'cohérent.' : '**INCOHÉRENT** — voir le journal du run.'}`
	);
	report.push('');
	report.push('### Formes re-dérivées (b) et exposition d\u2019horizon, par configuration');
	report.push('');
	report.push('| configuration | (b) transformée dérivée | fenêtres à l\u2019horizon | événements concernés | événements dans le cache |');
	report.push('| --- | --- | ---: | ---: | ---: |');
	for (const row of input.rows) {
		report.push(
			`| \`${row.id}\` | \`${row.transform.map((h) => h.toFixed(3)).join(', ')}\` | ${row.horizonCappedWindows} | ${row.horizonCappedEvents} | ${row.configEvents} |`
		);
	}
	report.push('');
	report.push('### TAR première-finale par condition au point global');
	report.push('');
	report.push(`| configuration | point | tout | ${input.conditions.join(' | ')} |`);
	report.push(`| --- | --- | ---: | ${input.conditions.map(() => '---:').join(' | ')} |`);
	report.push(
		`| \`max@250 · 1/h\` (référence T7) | ${input.reference.point.threshold}/${input.reference.point.margin} | ${percent(input.reference.tarTout)} | ${input.conditions
			.map((condition) => percent(input.reference.tarByCondition.get(condition) ?? 0))
			.join(' | ')} |`
	);
	for (const row of input.rows) {
		const cells = input.conditions.map((condition) =>
			row.tarByCondition.has(condition) ? percent(row.tarByCondition.get(condition)!) : '—'
		);
		report.push(
			`| \`${row.id}\` | ${row.point.threshold}/${row.point.margin}${row.feasible ? '' : ' — **INFEASIBLE**'} | ${percent(row.tarTout)} | ${cells.join(' | ')} |`
		);
	}
	report.push('');
	report.push('### Deltas vs max (bootstrap par prise, chacun à son point global)');
	report.push('');
	report.push(
		`Δ = TAR (configuration à son point global) − TAR (référence \`max@250 · 1/h\` au sien) ; rééchantillonnage par prise avec remise (${BOOTSTRAP_DRAWS} tirages), IC aux percentiles 2,5/97,5.`
	);
	report.push('');
	report.push(
		`| configuration | Δ tout | IC 95 % | ${input.conditions.map((condition) => `${condition} Δ (IC)`).join(' | ')} |`
	);
	report.push(`| --- | ---: | --- | ${input.conditions.map(() => '---').join(' | ')} |`);
	for (const row of input.rows) {
		const cells = input.conditions.map((condition) => {
			const cell = row.deltaByCondition?.get(condition);
			return cell ? `${percent(cell.delta)} [${percent(cell.lo)}, ${percent(cell.hi)}]` : '—';
		});
		report.push(
			`| \`${row.id}\` | ${percent(row.delta!)} | [${percent(row.lo!)}, ${percent(row.hi!)}] | ${cells.join(' | ')} |`
		);
	}
	report.push('');
	report.push('### Analyse de confiance — les marges des décisions absentes ou fausses');
	report.push('');
	report.push(
		'Pour chaque configuration (et pour la référence), chaque événement dont la décision première-finale au point global est **absente** (rien de décidé) ou **fausse** (un autre candidat) porte sa **marge** : score du gagnant de la lecture finalisante moins score de l\u2019accord attendu (et gagnant − second). Une marge proche de 0 est une erreur près de la barre ; une marge élevée et constante est un accord structurellement hors de portée du profil — l\u2019attendu perd toujours contre le gagnant d\u2019autant. Les exclus (hors du range du juge) sortent de tous les dénominateurs ; les événements sans lecture (aucune attaque détectée) ne sont pas dans le cache ; les événements des caches qui diffèrent d\u2019un côté à l\u2019autre ne comptent que dans les tables de leur propre côté.'
	);
	report.push('');
	report.push('#### Marges par accord (min / médiane / p90 des décisions absentes ou fausses)');
	report.push('');
	report.push('| configuration | accord | événements jugés | absentes/fausses | marge min | médiane | p90 |');
	report.push('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
	const sides: { id: string; records: readonly ConfidenceRecord[] }[] = [
		{ id: 'max@250 · 1/h (référence)', records: input.reference.records },
		...input.rows.map((row) => ({ id: row.id, records: row.records }))
	];
	for (const side of sides) {
		for (const row of chordMarginRows(side.records)) {
			report.push(
				`| \`${side.id}\` | \`${row.chord}\` | ${row.events} | ${row.absentOrWrong} | ${row.marginMin.toFixed(3)} | ${row.marginMedian.toFixed(3)} | ${row.marginP90.toFixed(3)} |`
			);
		}
	}
	report.push('');
	report.push('#### Les marges le long du run (ordre du corpus, deux moitiés)');
	report.push('');
	report.push(
		'La comparaison des moitiés brutes est **confondue par la composition** : les noms de fichiers trient le corpus par exercice (`ancrer_*` → `banc_*` → `relier_*`), donc la première moitié des événements est presque exclusivement `ancrer` + `banc` et la seconde presque exclusivement `relier` — les moitiés diffèrent de composition, pas seulement de position dans le temps. Les chiffres ci-dessous mesurent donc l\u2019ordre des conditions, pas une évolution de la confiance au fil des prises ; lire une « amélioration » ou une « fatigue » demanderait un recalcul stratifié par condition (ou par date de prise). La colonne « max » montre les pics de dispersion (la plus grande marge isolée de la moitié).'
	);
	report.push('');
	report.push('| configuration | moitié (événements) | événements jugés | absentes/fausses | marge médiane | p90 | max |');
	report.push('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
	for (const side of sides) {
		for (const row of trendRows(side.records, 2)) {
			report.push(
				`| \`${side.id}\` | ${row.slice} | ${row.events} | ${row.absentOrWrong} | ${row.marginMedian.toFixed(3)} | ${row.marginP90.toFixed(3)} | ${row.marginMax.toFixed(3)} |`
			);
		}
	}
	report.push('');
	report.push('#### Ce qu\u2019une politique aide et ce qu\u2019elle abîme (vs la référence, chacune à son point)');
	report.push('');
	report.push(
		'Par accord : le TAR de la référence au sien contre celui de la politique au sien, et les retournements d\u2019événements — absent/faux → attendu (aidé) et attendu → absent/faux (abîmé). Caveat : la référence est `max@250 · 1/h` à son point dégénéré (TAR 0 %) — « 0 abîmé » y est donc mécanique (rien ne peut être pire que le silence) et ne dit rien de politique à politique ; la lecture « aide certains, abîme d\u2019autres » **entre politiques candidates** se fait en comparant leurs tables TAR/deltas ci-dessus (p. ex. median vs max du per-frame à 200 ms), pas dans cette colonne.'
	);
	report.push('');
	for (const row of input.rows) {
		const { improved, worsened } = chordShiftsOf(input.reference.records, row.records);
		const cell = (shifts: readonly { chord: string; refTar: number; policyTar: number; helped: number; hurt: number }[]) =>
			shifts.length > 0
				? shifts
						.map(
							(shift) =>
								`\`${shift.chord}\` (${percent(shift.refTar)} → ${percent(shift.policyTar)} ; ${shift.helped} aidés, ${shift.hurt} abîmés)`
						)
						.join(', ')
				: '—';
		report.push(
			`| \`${row.id}\` | ${cell(improved)} | ${cell(worsened)} |`
		);
	}
	report.push('');
	return report.join('\n');
}

/** Parses `<corpusDir> <outDir> [--click=…]`. */
export function parseCli(argv: readonly string[]): {
	corpusDir: string;
	outDir: string;
	options: EvaluateOptions;
} {
	const positional: string[] = [];
	const options: EvaluateOptions = { click: 'subtract', profile: 'default' };
	for (const arg of argv) {
		if (arg.startsWith('--click=')) {
			const value = arg.slice('--click='.length);
			if (value !== 'subtract' && value !== 'gate') throw new Error(`Unknown --click mode: ${value}`);
			options.click = value;
		} else {
			positional.push(arg);
		}
	}
	if (positional.length !== 2) {
		throw new Error(
			'Usage: node --experimental-transform-types --import ./register-extensionless.mjs scripts/corpus/derive-run-t8.ts <corpusDir> <outDir> [--click=subtract|gate]'
		);
	}
	return { corpusDir: positional[0], outDir: positional[1], options };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const { corpusDir, outDir, options } = parseCli(process.argv.slice(2));
	runT8(corpusDir, outDir, options).then((summary) => {
		console.log(
			`[t8] done: ${summary.rows.length} configurations measured; cross-check transform ${summary.crossCheck.transformMatchesT7 ? 'OK' : 'MISMATCH'}, delta ${summary.crossCheck.matchesT7 ? 'OK' : 'MISMATCH'}; section written to ${resolve(outDir)}/report.md`
		);
	});
}
