/**
 * The real derivation and the short/long frontier (plan T4): derives candidate profile shapes
 * offline on the triad corpus, evaluates them as production decides (the first-final metric),
 * and writes `report.md` — the frontier the author reads to pick the shape to adopt and to read
 * the B2 gate. Nothing here changes the judge: every candidate is a variant the cache
 * (`buildCache`, T3) re-judges through `judgeWindow`.
 *
 * Three decompositions, compared at equal evidence:
 *
 * - (a) **profil constant** — the best profile that needs no per-instrument entry: coordinate
 *   ascent seeded from 1/h and from the uniform profile, evaluated on every condition;
 * - (b) **transformée fixe × profil mesuré** — a common diagonal transform derived once and
 *   applied to each guitar's measured profile: ascent seeded from the identity and from the
 *   spike's `[0.71, 1, 1, 0.71, 1, …]`, applied to the measured chevalet-DI conditions;
 * - (c) **profil mesuré seul** — the harness's current reference, untouched.
 *
 * The overfit guard: the takes are split in a derivation half and a held-out half (a draw seeded
 * per take id, so the split is reproducible); the ascent's objective only ever sees the
 * derivation half of the chevalet-DI conditions, and the report shows both halves side by side.
 * The bootstrap deltas (a) vs (b) are read on the held-out half, at points picked on the
 * derivation half. The B2 gate re-measures the profile the way the app would — draws of 4–8
 * lone-note segments through the same `measureProfile`, the derived transform applied — and
 * reports the min/median TAR under those re-measured profiles.
 *
 * Usage: `node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs
 * scripts/corpus/derive-run.ts <corpusDir> <outDir> [--click=subtract|gate]`
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_VARIANT, type JudgeVariant } from '../../src/lib/infrastructure/audio/chords/variants.ts';
import {
	buildCache,
	conditionOf,
	derive,
	evalOutcomes,
	evalSweep,
	preparedTakeOf,
	profileSegmentsOf,
	type CachedEvent
} from './derive.ts';
import type { EvaluateOptions } from './evaluate.ts';
import { loadTake, type WavFile } from './loadTake.ts';
import { measureProfile, measuredVariant, type NoteSegment } from './profile.ts';
import {
	MAX_FAR,
	operatingPoint,
	percent,
	pointVerdict,
	worstFarAt,
	type Outcome
} from './score.ts';
import { bootstrapTarDelta } from './stats.ts';
import { MARGINS, THRESHOLDS, WINDOWS_MS } from './sweep.ts';

/** The grid windows the frontier reads; `'final'` is reported for memory, never binding. */
const DECISION_WINDOWS = [250, 500, 1000, 2000] as const;

/** The spike's multiplicative grid, per harmonic. */
const SCALES = [0.5, 0.71, 1, 1.41, 2];

/** More passes than the spike's two (the spec's method note). */
const PASSES = 4;

/** The B2 gate: how many re-measurement draws, over how many lone-note segments. */
const GATE_DRAWS = 20;
const GATE_SEGMENTS = { min: 4, max: 8 } as const;

/** The bootstrap draws of the (a) vs (b) deltas. */
const BOOTSTRAP_DRAWS = 1000;

/** The « −5 pts vs 1/h » landmark: a reading aid, not a constraint (the spec's arbitrage). */
const MARKER = 0.05;

/** A fixed seed so the gate draws and the bootstrap resamples are reproducible. */
const REPORT_SEED = 20261216;

/** The (a) seeds: the judge's starting profile, and the flat one. */
const ONE_OVER_H = Array.from({ length: 10 }, (_, i) => 1 / (i + 1));
const UNIFORM = Array.from({ length: 10 }, () => 1);

/** The (b) extra seed: the spike's winning transform, as a starting point of the same search. */
const SPIKE_TRANSFORM = [0.71, 1, 1, 0.71, 1, 1, 1, 1, 1, 1];

/** Knobs the tests shrink; production runs at the constants above. */
export interface DerivationOverrides {
	passes?: number;
	gateDraws?: number;
	bootstrapDraws?: number;
}

/** The B2 gate's outcome, as the summary carries it. */
export interface GateSummary {
	draws: number;
	/** Min and median, across draws, of the pooled first-final TAR at (b)'s points. */
	minTar: number;
	medianTar: number;
	/** The same metric read on (b)'s own derived profile, the line the draws are judged against. */
	referenceTar: number;
}

export interface DerivationSummary {
	takeCount: number;
	/** The `ok` chord events the takes record. */
	eventCount: number;
	/** The chord events the cache kept (those an attack was detected for). */
	cachedEventCount: number;
	derivationTakes: readonly string[];
	heldOutTakes: readonly string[];
	/** The measured profile per guitar, at the harness's 0.3 s sustain. */
	measuredProfiles: Readonly<Record<string, readonly number[]>>;
	/** (a) — the derived constant profile. */
	constantProfile: readonly number[];
	/** (b) — the derived transform, to apply to any measured profile. */
	transform: readonly number[];
	/** The cache horizon's exposure on this corpus (see `CachedEvent.horizonCappedWindows`). */
	horizonCappedWindows: number;
	horizonCappedEvents: number;
	gate: GateSummary | null;
}

// ---- the seeded per-take split ----

/** FNV-1a over the take id: a stable 32-bit seed per take. */
function hashOf(id: string): number {
	let hash = 0x811c9dc5;
	for (const character of id) {
		hash ^= character.codePointAt(0)!;
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/** mulberry32 — the small seeded prng the bootstrap's and gate's draws use. */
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

/**
 * The derivation half / held-out half split: one seeded draw per take id (FNV-1a → mulberry32,
 * below 0.5 goes to the derivation half). Deterministic and order-independent — the same take
 * always lands in the same half.
 */
export function splitTakes(ids: readonly string[]): { derivation: string[]; heldOut: string[] } {
	const halves = { derivation: [] as string[], heldOut: [] as string[] };
	for (const id of [...ids].sort()) {
		(mulberry32(hashOf(id))() < 0.5 ? halves.derivation : halves.heldOut).push(id);
	}
	return halves;
}

// ---- metric helpers over the outcomes ----

/** The judged outcomes (excluded out), whose shares every TAR denominator reads. */
function judgedOf(outcomes: readonly Outcome[]): Outcome[] {
	return outcomes.filter((outcome) => outcome.relation !== 'excluded');
}

/** TAR over one outcome set: the expected share among the judged, 0 when nothing was judged. */
function tarOf(outcomes: readonly Outcome[]): number {
	const judged = judgedOf(outcomes);
	if (judged.length === 0) return 0;
	return judged.filter((outcome) => outcome.relation === 'expected').length / judged.length;
}

/** The outcomes of one set at one sweep point. */
function atPoint(outcomes: readonly Outcome[], point: { threshold: number; margin: number }): Outcome[] {
	return outcomes.filter(
		(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
	);
}

/** The share of the three-readings freezes among the given at-point outcomes. */
function stableShare(outcomes: readonly Outcome[]): number {
	if (outcomes.length === 0) return 0;
	return outcomes.filter((outcome) => outcome.cause === 'stable').length / outcomes.length;
}

/** The verdict suffix of a point cell: INFEASIBLE or « rien ne décide », else empty. */
function verdictSuffix(tar: number, feasible: boolean): string {
	const verdict = pointVerdict(tar, feasible);
	return verdict === 'yes' ? '' : ` — ${verdict}`;
}

/** The fixed-window grid blocks of one sweep: one `WINDOWS_MS` block per event, in order. */
function windowBlocks(sweep: readonly Outcome[]): Outcome[][] {
	const gridPairs = THRESHOLDS.length * MARGINS.length;
	const perEvent = gridPairs * WINDOWS_MS.length;
	if (sweep.length % perEvent !== 0) {
		throw new Error(`windowBlocks: ${sweep.length} outcomes is not a whole number of events`);
	}
	const blocks: Outcome[][] = WINDOWS_MS.map(() => []);
	for (let i = 0; i < sweep.length; i += perEvent) {
		for (let w = 0; w < WINDOWS_MS.length; w++) {
			blocks[w].push(...sweep.slice(i + w * gridPairs, i + (w + 1) * gridPairs));
		}
	}
	return blocks;
}

/** The median of a sample (the gate reads it across draws). */
function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// ---- the runner ----

/** One candidate's outcomes: the first-final metric and the fixed-window sweep. */
interface CandidateOutcomes {
	firstFinal: readonly Outcome[];
	sweep: readonly Outcome[];
}

/**
 * Evaluates a per-event variant mapping over the cache: events are grouped by variant (same
 * profile, threshold, margin) and each group is re-judged once through `evalOutcomes` and
 * `evalSweep`. This is how (b) and (c) apply their profile to the measured chevalet-DI events
 * only, every other event staying at 1/h.
 */
function evalGrouped(
	cache: readonly CachedEvent[],
	variantOf: (entry: CachedEvent) => JudgeVariant
): CandidateOutcomes {
	const groups = new Map<string, { entries: CachedEvent[]; variant: JudgeVariant }>();
	for (const entry of cache) {
		const variant = variantOf(entry);
		const key = `${variant.profile.map((h) => h.toFixed(6)).join(',')}|${variant.threshold}|${variant.margin}`;
		const group = groups.get(key) ?? { entries: [], variant };
		group.entries.push(entry);
		groups.set(key, group);
	}
	const firstFinal: Outcome[] = [];
	const sweep: Outcome[] = [];
	for (const { entries, variant } of groups.values()) {
		for (const outcome of evalOutcomes(entries, variant)) firstFinal.push(outcome);
		for (const outcome of evalSweep(entries, variant)) sweep.push(outcome);
	}
	return { firstFinal, sweep };
}

export async function runDerivation(
	corpusDir: string,
	outDir: string,
	options: EvaluateOptions,
	overrides: DerivationOverrides = {}
): Promise<DerivationSummary> {
	const passes = overrides.passes ?? PASSES;
	const gateDraws = overrides.gateDraws ?? GATE_DRAWS;
	const bootstrapDraws = overrides.bootstrapDraws ?? BOOTSTRAP_DRAWS;

	// ---- the takes, the measured profiles, and the lone-note segments the gate re-measures ----
	const jsonNames = readdirSync(resolve(corpusDir))
		.filter((name) => name.endsWith('.json'))
		.sort();
	if (jsonNames.length === 0) throw new Error(`No take JSON in ${corpusDir}`);
	const takes = jsonNames.map((name) => loadTake(corpusDir, name));
	const wavs = new Map<string, WavFile>();
	const segmentsByGuitar = new Map<string, NoteSegment[]>();
	for (const take of takes) {
		const prepared = preparedTakeOf(take, wavs, options.click);
		const segments = profileSegmentsOf(prepared);
		if (segments.length === 0) continue;
		const group = segmentsByGuitar.get(take.meta.guitar) ?? [];
		group.push(...segments);
		segmentsByGuitar.set(take.meta.guitar, group);
	}
	const measuredProfiles = new Map<string, number[]>();
	for (const [guitar, segments] of segmentsByGuitar) {
		measuredProfiles.set(guitar, measureProfile(segments));
	}
	const eventCount = takes.reduce(
		(sum, take) => sum + take.events.filter((event) => event.ok && event.kind === 'chord').length,
		0
	);
	const takeGuitar = new Map(takes.map((take) => [take.meta.id, take.meta.guitar]));

	// ---- the cache, its horizon exposure, and the measured pass's conditions ----
	const cache = await buildCache(corpusDir, options);
	const horizonCappedWindows = cache.reduce((sum, entry) => sum + entry.horizonCappedWindows, 0);
	const horizonCappedEvents = cache.filter((entry) => entry.horizonCappedWindows > 0).length;
	const measuredDiConditions = new Set(
		takes
			.filter((take) => take.meta.input.kind === 'di' && measuredProfiles.has(take.meta.guitar))
			.map((take) => conditionOf(take))
	);
	const measuredEventOf = (entry: CachedEvent): boolean =>
		measuredDiConditions.has(entry.condition) && measuredProfiles.has(takeGuitar.get(entry.takeId)!);
	const measuredEvents = cache.filter(measuredEventOf);

	// ---- the split, and the derivation-half events the ascent's objective sees ----
	const split = splitTakes([...new Set(cache.map((entry) => entry.takeId))]);
	const derivationSet = new Set(split.derivation);
	const heldOutSet = new Set(split.heldOut);
	const derivationEvents = cache.filter(
		(entry) => derivationSet.has(entry.takeId) && measuredEventOf(entry)
	);
	const derivationConditions = [...new Set(derivationEvents.map((entry) => entry.condition))];
	if (derivationConditions.length === 0) {
		throw new Error('runDerivation: no derivation-half events in the measured chevalet-DI conditions');
	}

	// ---- the variants: one profile per candidate, the decision rule's calibration unchanged ----
	const variantOfProfile = (profile: readonly number[]): JudgeVariant =>
		measuredVariant(profile, DEFAULT_VARIANT.threshold, DEFAULT_VARIANT.margin);
	const variantOfEntry =
		(profileOf: (guitar: string) => readonly number[]) => (entry: CachedEvent) =>
			measuredEventOf(entry)
				? variantOfProfile(profileOf(takeGuitar.get(entry.takeId)!))
				: DEFAULT_VARIANT;

	// ---- the ascent's objective: mean decision-window TAR over the derivation half, at each
	// condition's operating point, infeasible points counting zero (the spike's objective) ----
	const objectiveMemo = new Map<string, number>();
	const objectiveOf = (profile: readonly number[]): number => {
		const key = profile.map((h) => h.toFixed(6)).join(',');
		const hit = objectiveMemo.get(key);
		if (hit !== undefined) return hit;
		const outcomes = evalOutcomes(derivationEvents, variantOfProfile(profile));
		let sum = 0;
		for (const condition of derivationConditions) {
			const ofCondition = outcomes.filter((outcome) => outcome.condition === condition);
			for (const window of DECISION_WINDOWS) {
				const scoped = ofCondition.filter((outcome) => outcome.windowMs <= window);
				if (scoped.length === 0) continue;
				const point = operatingPoint(scoped);
				const judged = judgedOf(atPoint(scoped, point));
				if (judged.length === 0) continue;
				sum +=
					worstFarAt(scoped, point) <= MAX_FAR
						? judged.filter((outcome) => outcome.relation === 'expected').length / judged.length
						: 0;
			}
		}
		const value = sum / (derivationConditions.length * DECISION_WINDOWS.length);
		objectiveMemo.set(key, value);
		return value;
	};

	// ---- (a): the constant profile, seeds 1/h and uniform, no per-instrument entry ----
	const constant = derive({ seeds: [ONE_OVER_H, UNIFORM], scales: SCALES, passes, objective: objectiveOf });

	// ---- (b): the common transform, derived on the sorted-first measured guitar and applied to
	// every measured profile; seeds identity and the spike's transform ----
	const primaryGuitar = [...measuredProfiles.keys()].sort()[0];
	const base = measuredProfiles.get(primaryGuitar)!;
	const transformed = derive({
		seeds: [base, base.map((h, i) => h * SPIKE_TRANSFORM[i])],
		scales: SCALES,
		passes,
		objective: objectiveOf
	});
	const transform = transformed.profile.map((h, i) =>
		base[i] > 0 && Number.isFinite(h / base[i]) ? h / base[i] : 1
	);
	const applyTransform = (profile: readonly number[]): number[] =>
		profile.map((h, i) => h * (Number.isFinite(transform[i]) ? transform[i] : 1));

	// ---- the four candidates' outcomes ----
	const candidates: { id: string; label: string; outcomes: CandidateOutcomes; appliesTo: string }[] = [];
	const reference: CandidateOutcomes = {
		firstFinal: evalOutcomes(cache, DEFAULT_VARIANT),
		sweep: evalSweep(cache, DEFAULT_VARIANT)
	};
	candidates.push({
		id: '1/h',
		label: '1/h — référence',
		outcomes: reference,
		appliesTo: 'toutes les conditions'
	});
	const constantOutcomes: CandidateOutcomes = {
		firstFinal: evalOutcomes(cache, variantOfProfile(constant.profile)),
		sweep: evalSweep(cache, variantOfProfile(constant.profile))
	};
	candidates.push({
		id: 'a',
		label: '(a) — profil constant dérivé',
		outcomes: constantOutcomes,
		appliesTo: 'toutes les conditions (profil constant, aucune entrée par instrument)'
	});
	const transformedOutcomes = evalGrouped(cache, variantOfEntry((guitar) => applyTransform(measuredProfiles.get(guitar)!)));
	candidates.push({
		id: 'b',
		label: '(b) — transformée fixe × profil mesuré',
		outcomes: transformedOutcomes,
		appliesTo: `prises chevalet-DI des guitares mesurées (${[...measuredProfiles.keys()].sort().join(', ')}) ; toutes les autres restent à 1/h`
	});
	const measuredOutcomes = evalGrouped(cache, variantOfEntry((guitar) => measuredProfiles.get(guitar)!));
	candidates.push({
		id: 'c',
		label: '(c) — profil mesuré seul',
		outcomes: measuredOutcomes,
		appliesTo: `prises chevalet-DI des guitares mesurées (${[...measuredProfiles.keys()].sort().join(', ')}) ; toutes les autres restent à 1/h`
	});

	// ---- the per-condition operating points, per candidate, first-final and per grid window ----
	const conditionsOf = (outcomes: readonly Outcome[]): string[] =>
		[...new Set(outcomes.map((outcome) => outcome.condition))].sort();
	const pointOf = new Map<string, Map<string, { threshold: number; margin: number }>>();
	const windowPointOf = new Map<string, Map<string, Map<string, { threshold: number; margin: number }>>>();
	for (const candidate of candidates) {
		const points = new Map<string, { threshold: number; margin: number }>();
		for (const condition of conditionsOf(candidate.outcomes.firstFinal)) {
			points.set(
				condition,
				operatingPoint(candidate.outcomes.firstFinal.filter((outcome) => outcome.condition === condition))
			);
		}
		pointOf.set(candidate.id, points);
		const blocks = windowBlocks(candidate.outcomes.sweep);
		const windows = new Map<string, Map<string, { threshold: number; margin: number }>>();
		for (let w = 0; w < WINDOWS_MS.length; w++) {
			const perCondition = new Map<string, { threshold: number; margin: number }>();
			for (const condition of conditionsOf(blocks[w])) {
				perCondition.set(condition, operatingPoint(blocks[w].filter((outcome) => outcome.condition === condition)));
			}
			windows.set(String(WINDOWS_MS[w]), perCondition);
		}
		windowPointOf.set(candidate.id, windows);
	}

	// ---- the B2 gate: re-measured profiles over 4–8 notes, the derived transform applied ----
	const gateSegments = segmentsByGuitar.get(primaryGuitar) ?? [];
	let gate: GateSummary | null = null;
	if (gateSegments.length >= GATE_SEGMENTS.min && gateDraws > 0) {
		/** Pooled first-final TAR over the measured conditions, at (b)'s own points. */
		const pooledTarAt = (firstFinal: readonly Outcome[]): number => {
			const pooled: Outcome[] = [];
			for (const condition of conditionsOf(firstFinal)) {
				for (const outcome of atPoint(firstFinal.filter((o) => o.condition === condition), pointOf.get('b')!.get(condition)!)) {
					pooled.push(outcome);
				}
			}
			return tarOf(pooled);
		};
		const referenceTar = pooledTarAt(transformedOutcomes.firstFinal);
		const rng = mulberry32(REPORT_SEED);
		const drawTars: number[] = [];
		for (let draw = 0; draw < gateDraws; draw++) {
			const count = Math.min(
				gateSegments.length,
				GATE_SEGMENTS.min + Math.floor(rng() * (GATE_SEGMENTS.max - GATE_SEGMENTS.min + 1))
			);
			const pool = [...gateSegments];
			const chosen: NoteSegment[] = [];
			for (let i = 0; i < count; i++) {
				chosen.push(...pool.splice(Math.floor(rng() * pool.length), 1));
			}
			const reMeasured = measureProfile(chosen);
			drawTars.push(pooledTarAt(evalOutcomes(measuredEvents, variantOfProfile(applyTransform(reMeasured)))));
		}
		gate = { draws: gateDraws, minTar: Math.min(...drawTars), medianTar: median(drawTars), referenceTar };
	}

	// ---- the report ----
	const report: string[] = [];
	const absent = takes.flatMap((take) =>
		take.events
			.filter((event) => event.ok && event.kind === 'chord')
			.filter(
				(event) =>
					!cache.some((entry) => entry.takeId === take.meta.id && entry.eventIndex === event.index)
			)
			.map((event) => `${take.meta.id}#${event.index}`)
	);
	report.push('# Dérivation de la forme — frontière court/long (piste B)');
	report.push('');
	report.push(
		`- corpus : \`${resolve(corpusDir)}\` (${takes.length} prises, ${eventCount} accords jugés, ${cache.length} dans le cache)`
	);
	report.push(
		`- arguments : \`--click=${options.click}\` (le runner dérive ses propres candidates ; \`--profile\` n'intervient pas)`
	);
	report.push(
		`- moitié dérivation / moitié tenue à l'écart : tirage semé par prise (${split.derivation.length} / ${split.heldOut.length} prises, FNV-1a + mulberry32, reproductible) ; l'objectif d'ascension ne voit que la moitié dérivation des conditions chevalet-DI.`
	);
	report.push(
		'- point de fonctionnement : TAR maximal avec FAR ≤ 2 % dans chaque relation (règle du spike) ; les événements hors du range du juge sont exclus de chaque dénominateur TAR et comptés à part.'
	);
	report.push('');
	report.push('## Horizon du cache (1000 ms)');
	report.push('');
	report.push(
		'Le probe du cache ne finalise que par la règle du « rien » à 1000 ms : une fenêtre encore ouverte à 1000 ms y est coupée, et une variante qui n\u2019y aurait toujours pas décidé lit une séquence tronquée là où un replay frais continuerait (fenêtre finalisante et cause différentes — « dernière » à 1000 ms au lieu de « stable » ou de « dernière » à 2000 ms). Les fenêtres fermées par l\u2019attaque suivante ou par la fin des échantillons ne sont pas concernées.'
	);
	report.push('');
	report.push(
		`- ${horizonCappedWindows} fenêtres sur ${cache.length} événements jugés finissent à l'horizon (${horizonCappedEvents} événements concernés) — le TAR première-finale de ces fenêtres peut lire une cause tronquée pour les variantes qui décident faux sans se stabiliser avant 1000 ms.`
	);
	report.push('');
	report.push('## Profils mesurés (matière première de (b) et (c))');
	report.push('');
	for (const guitar of [...measuredProfiles.keys()].sort()) {
		const profile = measuredProfiles.get(guitar)!;
		report.push(
			`- guitare \`${guitar}\` — mesuré sur ${segmentsByGuitar.get(guitar)!.length} notes seules (0,3 s), h1..h${profile.length} : \`${profile.map((h) => h.toFixed(3)).join(', ')}\``
		);
	}
	report.push('');

	report.push('## Formes candidates');
	report.push('');
	for (const candidate of candidates) {
		report.push(`### ${candidate.label}`);
		report.push('');
		report.push(`Appliqué à : ${candidate.appliesTo}.`);
		report.push('');
		if (candidate.id === '1/h') {
			report.push(`\`${DEFAULT_VARIANT.profile.map((h) => h.toFixed(3)).join(', ')}\``);
		} else if (candidate.id === 'a') {
			report.push(
				`Graines : 1/h et uniforme ; gril \`${SCALES.join(', ')}\` ; ${passes} passes. Profil dérivé (objectif ${(objectiveOf(constant.profile) * 100).toFixed(1)} % sur la moitié dérivation) :`
			);
			report.push('');
			report.push(`\`${constant.profile.map((h) => h.toFixed(3)).join(', ')}\``);
		} else if (candidate.id === 'b') {
			report.push(
				`Transformée fixe commune, dérivée sur la guitare \`${primaryGuitar}\` (graines : identité et \`${SPIKE_TRANSFORM.join(', ')}\` ; gril \`${SCALES.join(', ')}\` ; ${passes} passes) :`
			);
			report.push('');
			report.push(`\`${transform.map((h) => h.toFixed(3)).join(', ')}\``);
			report.push('');
			for (const guitar of [...measuredProfiles.keys()].sort()) {
				const profile = applyTransform(measuredProfiles.get(guitar)!);
				report.push(
					`- profil (b) de \`${guitar}\` (mesuré × transformée) : \`${profile.map((h) => h.toFixed(3)).join(', ')}\``
				);
			}
		} else {
			for (const guitar of [...measuredProfiles.keys()].sort()) {
				const profile = measuredProfiles.get(guitar)!;
				report.push(`- profil (c) de \`${guitar}\` : \`${profile.map((h) => h.toFixed(3)).join(', ')}\``);
			}
		}
		report.push('');
		// Table A — the first-final metric, the production target, both halves side by side.
		report.push(
			'Première décision finale (la métrique de production) — point choisi sur l\u2019ensemble des événements de la condition, TAR lu moitié par moitié :'
		);
		report.push('');
		report.push(
			'| condition | point (seuil/marge) | TAR tout | TAR dérivation | TAR tenue à l\u2019écart | accords dér./tenue | fausses stables dér./tenue |'
		);
		report.push('| --- | --- | ---: | ---: | ---: | --- | --- |');
		for (const condition of conditionsOf(candidate.outcomes.firstFinal)) {
			const ofCondition = candidate.outcomes.firstFinal.filter((outcome) => outcome.condition === condition);
			const point = pointOf.get(candidate.id)!.get(condition)!;
			const atPointOutcomes = atPoint(ofCondition, point);
			const feasible = worstFarAt(ofCondition, point) <= MAX_FAR;
			const tarTout = tarOf(atPointOutcomes);
			const derivationOutcomes = atPointOutcomes.filter((outcome) => derivationSet.has(outcome.takeId));
			const heldOutOutcomes = atPointOutcomes.filter((outcome) => heldOutSet.has(outcome.takeId));
			report.push(
				`| ${condition} | ${point.threshold}/${point.margin}${verdictSuffix(tarTout, feasible)} | ${percent(tarTout)} | ${percent(tarOf(derivationOutcomes))} | ${percent(tarOf(heldOutOutcomes))} | ${derivationOutcomes.length}/${heldOutOutcomes.length} | ${percent(stableShare(derivationOutcomes))}/${percent(stableShare(heldOutOutcomes))} |`
			);
		}
		report.push('');
		// The −5 pts landmark, read on the held-out half against the 1/h reference.
		if (candidate.id !== '1/h') {
			const referencePoints = pointOf.get('1/h')!;
			const beyond = conditionsOf(candidate.outcomes.firstFinal).filter((condition) => {
				const ofCondition = candidate.outcomes.firstFinal.filter((outcome) => outcome.condition === condition);
				const heldOut = atPoint(ofCondition, pointOf.get(candidate.id)!.get(condition)!).filter((outcome) =>
					heldOutSet.has(outcome.takeId)
				);
				const referenceOfCondition = reference.firstFinal.filter((outcome) => outcome.condition === condition);
				const referenceHeldOut = atPoint(referenceOfCondition, referencePoints.get(condition)!).filter((outcome) =>
					heldOutSet.has(outcome.takeId)
				);
				return judgedOf(heldOut).length > 0 && judgedOf(referenceHeldOut).length > 0
					? tarOf(heldOut) - tarOf(referenceHeldOut) <= -MARKER
					: false;
			});
			report.push(
				`Repère −5 pts vs 1/h (moitié tenue à l\u2019écart, TAR première-finale, chacun à son point) : ${
					beyond.length > 0
						? `**au-delà du repère** pour ${beyond.join(', ')}.`
						: 'aucune condition au-delà du repère.'
				}`
			);
			report.push('');
		}
		// Table B — the fixed-window grid, the short/long frontier.
		report.push(
			'Grille des fenêtres (balayage à fenêtre fixe, lecture à la lecture la plus proche ; points choisis sur l\u2019ensemble des événements de la condition, TAR toutes moitiés confondues) :'
		);
		report.push('');
		report.push(`| condition | ${DECISION_WINDOWS.map((w) => `${w} ms`).join(' | ')} | finale (mémoire) |`);
		report.push(`| --- | ${DECISION_WINDOWS.map(() => '---:').join(' | ')} | ---: |`);
		const blocks = windowBlocks(candidate.outcomes.sweep);
		const windows = windowPointOf.get(candidate.id)!;
		for (const condition of conditionsOf(candidate.outcomes.sweep)) {
			const cells = WINDOWS_MS.map((window, w) => {
				const block = blocks[w].filter((outcome) => outcome.condition === condition);
				if (block.length === 0) return '—';
				const point = windows.get(String(window))!.get(condition)!;
				const atPointOutcomes = atPoint(block, point);
				const tar = tarOf(atPointOutcomes);
				const feasible = worstFarAt(block, point) <= MAX_FAR;
				return `${percent(tar)} @ ${point.threshold}/${point.margin}${verdictSuffix(tar, feasible)}`;
			});
			report.push(`| ${condition} | ${cells.join(' | ')} |`);
		}
		report.push('');
	}

	// ---- the bootstrap deltas (a) vs (b), read on the held-out half at derivation-half points ----
	report.push('## Deltas bootstrap — (a) vs (b) (moitié tenue à l\u2019écart)');
	report.push('');
	report.push(
		`Point de chaque candidate choisi sur la moitié dérivation de la condition, TAR lus sur la moitié tenue à l\u2019écart à ce point ; rééchantillonnage par prise avec remise (${bootstrapDraws} tirages), IC aux percentiles 2,5/97,5 ; TAR = part attendue hors exclus.`
	);
	report.push('');
	report.push('| condition | point (a) | point (b) | TAR (a) tenue | TAR (b) tenue | delta (a−b) | IC 95 % |');
	report.push('| --- | --- | --- | ---: | ---: | ---: | --- |');
	for (const condition of derivationConditions) {
		const pickPoint = (candidateId: string): { threshold: number; margin: number } => {
			const outcomes = candidates.find((candidate) => candidate.id === candidateId)!.outcomes.firstFinal;
			return operatingPoint(
				outcomes.filter((outcome) => outcome.condition === condition && derivationSet.has(outcome.takeId))
			);
		};
		const pointA = pickPoint('a');
		const pointB = pickPoint('b');
		const heldA = atPoint(
			constantOutcomes.firstFinal.filter(
				(outcome) => outcome.condition === condition && heldOutSet.has(outcome.takeId)
			),
			pointA
		);
		const heldB = atPoint(
			transformedOutcomes.firstFinal.filter(
				(outcome) => outcome.condition === condition && heldOutSet.has(outcome.takeId)
			),
			pointB
		);
		const ci = bootstrapTarDelta(heldA, heldB, {
			draws: bootstrapDraws,
			rng: mulberry32(REPORT_SEED + bootstrapDraws)
		});
		report.push(
			`| ${condition} | ${pointA.threshold}/${pointA.margin} | ${pointB.threshold}/${pointB.margin} | ${percent(tarOf(heldA))} | ${percent(tarOf(heldB))} | ${percent(ci.delta)} | [${percent(ci.lo)}, ${percent(ci.hi)}] |`
		);
	}
	report.push('');

	// ---- the B2 gate ----
	report.push('## Porte B2 — le profil re-mesuré comme l\u2019app le mesurera');
	report.push('');
	if (gate) {
		report.push(
			`${gate.draws} tirages de ${GATE_SEGMENTS.min}–${GATE_SEGMENTS.max} segments parmi les ${gateSegments.length} notes seules de \`${primaryGuitar}\`, passés dans le même \`measureProfile\`, transformée (b) appliquée, évalués sur l\u2019ensemble des événements chevalet-DI mesurés aux points de (b). TAR agrégé sur ces conditions (exclus hors dénominateur) ; min/médiane sur les tirages.`
		);
		report.push('');
		report.push('| métrique | min | médiane | (b) lui-même |');
		report.push('| --- | ---: | ---: | ---: |');
		report.push(
			`| TAR première-finale | ${percent(gate.minTar)} | ${percent(gate.medianTar)} | ${percent(gate.referenceTar)} |`
		);
		report.push('');
		report.push(
			'La porte se lit sous le régime en app : si la médiane des tirages retombe nettement sous (b) lui-même — ou sous la référence 1/h — la calibration par instrument ne porte pas ce que le profil médian des notes seules laisse espérer.'
		);
	} else {
		report.push(
			`Porte non lisible : ${gateSegments.length} notes seules disponibles pour \`${primaryGuitar}\`, ${GATE_SEGMENTS.min} au minimum sont nécessaires pour tirer des sous-ensembles de ${GATE_SEGMENTS.min}–${GATE_SEGMENTS.max}.`
		);
	}
	report.push('');

	// ---- accounting: exclus, absent readings, denominators ----
	report.push('## Comptage des exclus, des lectures absentes et des dénominateurs');
	report.push('');
	report.push(
		`- ${eventCount} accords jugés au total (événements \`ok\` de kind \`chord\`) ; ${cache.length} dans le cache, ${absent.length} sans aucune lecture${absent.length > 0 ? ` : ${absent.join(', ')}` : ''}.`
	);
	report.push(
		'- dénominateurs : le TAR d\u2019une table lit la part des décisions attendues parmi les outcomes jugés au point (les exclus — hors du range du juge — sortent du dénominateur TAR et sont comptés à part) ; la colonne « fausses stables » lit la part des causes `stable` sur **tous** les outcomes au point de la moitié (exclus compris dans ce dénominateur-là, chaque première-finale portant une cause).'
	);
	report.push('');

	mkdirSync(resolve(outDir), { recursive: true });
	writeFileSync(join(resolve(outDir), 'report.md'), report.join('\n'));

	return {
		takeCount: takes.length,
		eventCount,
		cachedEventCount: cache.length,
		derivationTakes: split.derivation,
		heldOutTakes: split.heldOut,
		measuredProfiles: Object.fromEntries(measuredProfiles),
		constantProfile: constant.profile,
		transform,
		horizonCappedWindows,
		horizonCappedEvents,
		gate
	};
}

/** Parses `<corpusDir> <outDir> [--click=…]`; throws a usage line otherwise. */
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
			'Usage: node --experimental-transform-types --import ./scripts/corpus/register-extensionless.mjs scripts/corpus/derive-run.ts <corpusDir> <outDir> [--click=subtract|gate]'
		);
	}
	return { corpusDir: positional[0], outDir: positional[1], options };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const { corpusDir, outDir, options } = parseCli(process.argv.slice(2));
	runDerivation(corpusDir, outDir, options).then((summary) => {
		console.log(
			`Derived ${summary.takeCount} takes (${summary.eventCount} chord events, ${summary.horizonCappedWindows} horizon-capped windows) -> ${resolve(outDir)}/report.md`
		);
	});
}
