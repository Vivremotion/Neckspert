/**
 * The harness entry point: replays the production chord judge over a triad corpus and writes the
 * recalibration report (`report.md`) and the raw sweep (`scores.csv`).
 *
 * Per take: its own segment is cut from its wav (shared wavs load once), the metronome click is
 * removed (template measured on the count-in), and every `ok` chord event is replayed through the
 * production attack detector and verifier. Rounds are delimited at EVERY recorded event — a root
 * or an unplayed event poses an empty-candidate expectation, so root-only audio never feeds
 * readings into a still-open chord round; only the chord rounds are scored. Passes, each a full
 * replay of the take:
 *
 * - `default` — production candidate universe, the embedded default variant (`DEFAULT_VARIANT`:
 *   the adopted shape and constants). Always run.
 * - `measured` — production universe, the variant carrying the profile measured on the lone roots
 *   of the `ancrer` takes, keyed per guitar (« un profil par réglage de son »). Each profile
 *   applies only to takes of that same guitar in the chevalet-DI condition (input kind `di`);
 *   every other take stays on the embedded default variant (the spec's honesty boundary), so
 *   no measured rows are
 *   produced for them.
 * - `wide` — the spike's widened universe (previous chord + neighbouring triads), default
 *   variant: the `previous`/`other` comparison relations are measured on it only, never in the
 *   production pass, and the operating point is always set on the production universe.
 *
 * `scores.csv` records the production-universe sweep (one row per take × event × window ×
 * threshold × margin pair, per profile pass that ran for the take). The threshold × margin sweep
 * itself is a pure post-processing of the readings (`outcomesOf`), so each pass replays the take
 * exactly once.
 *
 * Usage: `node --experimental-transform-types scripts/corpus/evaluate.ts <corpusDir> <outDir>
 * [--click=subtract|gate] [--profile=measured|default|both] [--pooling=max|median|flatness|flatness-median|per-frame|flatness-per-frame]
 * [--first-reading=ms] [--aggregation=median|max]`
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NOTE_HI, NOTE_LO } from '../../src/lib/infrastructure/audio/chords/constants.ts';
import type { PoolAggregation, Pooling } from '../../src/lib/infrastructure/audio/chords/NnlsChordVerifier.ts';
import type { ChordReport } from '../../src/lib/application/ports/ChordVerifierPort.ts';
import { DEFAULT_VARIANT } from '../../src/lib/infrastructure/audio/chords/variants.ts';
import { clickTemplate, removeClicks } from './click.ts';
import { productionCandidates, wideCandidates } from './candidates.ts';
import { loadTake, readWavFile, segmentOf, type LoadedTake, type TakeEvent, type WavFile } from './loadTake.ts';
import { measureProfile, measuredVariant, type NoteSegment } from './profile.ts';
import { OPENS_BEFORE_BEAT_S, replay, type ReplayExpectation } from './replay.ts';
import {
	aggregate,
	causeShares,
	operatingPoint,
	pointVerdict,
	percent,
	type Outcome,
	type Verdict
} from './score.ts';
import {
	MARGINS,
	THRESHOLDS,
	WINDOWS_MS,
	firstFinalOutcomesOf,
	outcomesOf,
	readingsOf
} from './sweep.ts';

export interface EvaluateOptions {
	click: 'subtract' | 'gate';
	profile: 'measured' | 'default' | 'both';
	/**
	 * How a window pools the spectra since its attack, as the verifier's `pooling` option (plan
	 * T7): the judge rejection policy the pass replays under. Absent, the verifier's own
	 * default holds — `'per-frame'` since plan T9 (the adopted rejection policy, DECISION.md
	 * piste B, with the `'median'` aggregation and the 200 ms first reading) — so a bare run
	 * reproduces the T9 control-pass configuration, NOT track A's: it is not byte-identical to
	 * the pre-option harness runs, whose numbers were read under the pooled `'max'`.
	 */
	pooling?: Pooling;
	/**
	 * The first reading's length in ms, as the verifier's `firstReadingMs` option (plan T7).
	 * Absent, `FIRST_READING_MS` holds. Note (measured in T5): a pooled spectrum cannot exist
	 * before attack + ~171 ms at 48 kHz, so any value below ~200 ms collapses onto 200 ms.
	 */
	firstReadingMs?: number;
	/**
	 * How a per-frame window's per-frame scores aggregate, as the verifier's `aggregation`
	 * option (plan T8): `'median'` (the default) or `'max'` — accept if any single frame's
	 * score clears the bar. Shared by `'per-frame'` and `'flatness-per-frame'`.
	 */
	aggregation?: PoolAggregation;
}

export interface EvaluateSummary {
	takeCount: number;
	/** Chord events judged (the `ok` ones of kind `chord`), over all takes. */
	eventCount: number;
	/** The measured profile h1..h10 per guitar of the ancrer takes (« un profil par réglage de son »). */
	measuredProfiles: Readonly<Record<string, readonly number[]>>;
	/** Take ids that produced no reading at all in a pass, per pass. */
	noReading: Readonly<Record<string, readonly string[]>>;
}

/** One replay pass over every take: a candidate universe and the variant to judge with. */
interface PassDef {
	id: 'default' | 'measured' | 'wide';
	universe: 'production' | 'wide';
	/** Whether this pass carries the measured profile (only matching-condition takes run it). */
	measured: boolean;
}

/** Sweep grid pairs per window: `outcomesOf` yields them in `WINDOWS_MS` order. */
const GRID_PAIRS = THRESHOLDS.length * MARGINS.length;

/** The spike's rule: TAR maximal subject to FAR ≤ 2 % in every relation. */
const MAX_FAR = 0.02;

/** The relations a false accept can fall into; each is held under `MAX_FAR` on its own. */
const FAR_RELATIONS: readonly Verdict[] = ['inversion', 'octave', 'quality', 'previous', 'other'];

/** How much of a lone root's sustain the profile measurement cuts after its attack. */
const PROFILE_SEGMENT_S = 0.3;

/** A click time this far inside the segment's edges has its full removal window in bounds. */
const CLICK_MARGIN_S = 0.1;

/** A take prepared for replay: its own segment, click-removed, and its judged events. */
interface PreparedTake {
	take: LoadedTake;
	/** Absolute time (s) the take's segment starts at, in the wav's own timeline. */
	cutStart: number;
	/** The take's segment: gained like production, clicks removed. */
	samples: Float32Array;
	sampleRate: number;
	condition: string;
	/** The `ok` chord events, the only ones the judge is measured on. */
	chordEvents: TakeEvent[];
}

/** The condition key: `input.kind × style × script`, plus the guitar when the corpus names one. */
function conditionOf(take: LoadedTake): string {
	const parts = [take.meta.input.kind, take.meta.style, take.meta.script];
	if (take.meta.guitar !== '—') parts.push(take.meta.guitar);
	return parts.join('/');
}

/** The style word the production engine expects, from the corpus's French style names. */
function styleOf(style: string): ReplayExpectation['style'] {
	if (style === 'plaque') return 'strummed';
	if (style === 'arpege') return 'arpeggiated';
	return 'unknown';
}

/**
 * Cuts the take's span from its wav: `[firstBeat, firstBeat + durationSec]` when the corpus
 * records a duration, else `[firstBeat − 2, last event + 3]`. The banc takes share one long
 * recording whose `durationSec` is the file's whole length, so the span is capped at the last
 * event plus 3 s — no reading can reach past a 2 s window after the last attack.
 */
function cutOf(take: LoadedTake): { cutStart: number; cutEnd: number } {
	const events = take.events;
	const lastEventSec = events.length > 0 ? events[events.length - 1].timeSec : take.meta.firstBeatSec;
	const durationSec = (take.meta as { durationSec?: number }).durationSec;
	const cutStart = durationSec ? take.meta.firstBeatSec : Math.max(0, take.meta.firstBeatSec - 2);
	const durationEnd = durationSec ? take.meta.firstBeatSec + durationSec : lastEventSec + 3;
	const cutEnd = Math.max(cutStart + 1, Math.min(durationEnd, lastEventSec + 3));
	return { cutStart, cutEnd };
}

/**
 * The corpus counts beats from the count-in's first click: beat 0 sits at `firstBeatSec` and the
 * first played beat is `countInBeats`, at `firstBeatSec + countInBeats · beatSec` (the events'
 * `timeSec` follow the same mapping). `clickTemplate` expects the played beat and subtracts, so
 * the count-in clicks come out at the beats that precede it.
 */
function preparedTake(take: LoadedTake, wavs: Map<string, WavFile>, options: EvaluateOptions): PreparedTake {
	const meta = take.meta;
	const wavPath = resolve(meta.wav);
	let wav = wavs.get(wavPath);
	if (!wav) {
		wav = readWavFile(wavPath);
		wavs.set(wavPath, wav);
	}
	const sampleRate = wav.sampleRate;
	const beatSec = 60 / meta.tempoBpm;
	const { cutStart, cutEnd } = cutOf(take);
	const raw = segmentOf(wav, cutStart, cutEnd);
	// The built-in input gain, as production's WebAudioInput applies it before judging.
	const builtInGain = (meta.input as { builtInGain?: number }).builtInGain ?? 1;
	const gained =
		builtInGain === 1
			? raw
			: raw.map((v) => Math.max(-1, Math.min(1, v * builtInGain)));
	const firstPlayedSec = meta.firstBeatSec + meta.countInBeats * beatSec - cutStart;
	const template = clickTemplate(gained, sampleRate, {
		firstBeatSec: firstPlayedSec,
		beats: meta.countInBeats,
		bpm: meta.tempoBpm
	});
	const segmentSec = gained.length / sampleRate;
	// Count-in clicks, then every played beat. A click time outside the segment's edges would
	// have its removal window cut short — subtraction skips it, gate would zero the edge — so
	// they are left out entirely.
	const clickTimes = [
		...Array.from({ length: meta.countInBeats }, (_, k) => firstPlayedSec - (k + 1) * beatSec),
		...take.events.map((event) => event.timeSec - cutStart)
	].filter((t) => t >= CLICK_MARGIN_S && t <= segmentSec - CLICK_MARGIN_S);
	const samples = removeClicks(gained, sampleRate, template, clickTimes, options.click);
	return {
		take,
		cutStart,
		samples,
		sampleRate,
		condition: conditionOf(take),
		chordEvents: take.events.filter((event) => event.ok && event.kind === 'chord')
	};
}

/** The segments the measured profile is taken from: the ancrer roots' attacks plus 0.3 s. */
function profileSegmentsOf(prepared: PreparedTake): NoteSegment[] {
	if (prepared.take.meta.script !== 'ancrer') return [];
	const segments: NoteSegment[] = [];
	for (const event of prepared.take.events) {
		if (event.kind !== 'root' || !event.ok || !event.note) continue;
		const from = Math.max(0, Math.round((event.timeSec - prepared.cutStart) * prepared.sampleRate));
		const to = Math.min(
			prepared.samples.length,
			Math.round((event.timeSec - prepared.cutStart + PROFILE_SEGMENT_S) * prepared.sampleRate)
		);
		if (to <= from) continue;
		segments.push({ samples: prepared.samples.subarray(from, to), sampleRate: prepared.sampleRate, midi: event.note.midi });
	}
	return segments;
}

/** A report belongs to the round whose window holds its attack time (the first round before it). */
function groupByRound(
	reports: readonly ChordReport[],
	opensAts: readonly number[]
): ChordReport[][] {
	const groups: ChordReport[][] = opensAts.map(() => []);
	for (const report of reports) {
		let round = 0;
		for (let i = 0; i < opensAts.length; i++) {
			if (report.time >= opensAts[i]) round = i;
		}
		groups[round].push(report);
	}
	return groups;
}

/** Whether the spike's rule holds at the point: FAR ≤ 2 % in every relation among the judged. */
function isFeasible(outcomes: readonly Outcome[], point: { threshold: number; margin: number }): boolean {
	const judged = outcomes.filter(
		(outcome) =>
			outcome.relation !== 'excluded' &&
			outcome.threshold === point.threshold &&
			outcome.margin === point.margin
	);
	if (judged.length === 0) return false;
	return FAR_RELATIONS.every(
		(relation) => judged.filter((outcome) => outcome.relation === relation).length / judged.length <= MAX_FAR
	);
}

/**
 * Rows of one outcome set at their condition's own operating point, through `aggregate`. Also
 * returns the outcomes kept at those points (`atPoint`), for the cause table to read.
 */
function atOperatingPoint(outcomes: readonly Outcome[]): {
	table: string;
	points: string;
	infeasible: readonly string[];
	atPoint: Outcome[];
} {
	const byCondition = new Map<string, Outcome[]>();
	for (const outcome of outcomes) {
		const group = byCondition.get(outcome.condition) ?? [];
		group.push(outcome);
		byCondition.set(outcome.condition, group);
	}
	const filtered: Outcome[] = [];
	const pointRows: string[] = [];
	const infeasible: string[] = [];
	for (const condition of [...byCondition.keys()].sort()) {
		const ofCondition = byCondition.get(condition)!;
		const point = operatingPoint(ofCondition);
		filtered.push(
			...ofCondition.filter(
				(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
			)
		);
		const feasible = isFeasible(ofCondition, point);
		if (!feasible) infeasible.push(condition);
		const judged = filtered.filter(
			(outcome) =>
				outcome.condition === condition &&
				outcome.relation !== 'excluded'
		);
		const tar = judged.length === 0 ? 0 : judged.filter((o) => o.relation === 'expected').length / judged.length;
		pointRows.push(
			`| ${condition} | ${point.threshold} | ${point.margin} | ${pointVerdict(tar, feasible)} |`
		);
	}
	const points = [
		'| condition | threshold | margin | FAR ≤ 2 % in every relation |',
		'| --- | ---: | ---: | ---: |',
		...pointRows
	].join('\n');
	return { table: aggregate(filtered), points, infeasible, atPoint: filtered };
}

/**
 * The report's conclusions, generated from one pass's outcomes at the final window: per
 * condition, whether the spike's target holds at its operating point (TAR ≥ 95 %, FAR ≤ 2 %
 * per relation), and what caps it when it does not. The cap is read from the data, not
 * assumed: the share of non-decisions where the expected chord held the best score under the
 * threshold is the corpus's « sait et se tait » phenomenon; when it never leads, the text says
 * so instead. A point that decides nothing above chance is labelled as such, never a bare
 * recommendation, and a condition whose guitar field is empty is flagged as a metadata
 * artifact, not a sound condition.
 */
export function conclusionsOf(outcomes: readonly Outcome[]): string[] {
	const byCondition = new Map<string, Outcome[]>();
	for (const outcome of outcomes) {
		const group = byCondition.get(outcome.condition) ?? [];
		group.push(outcome);
		byCondition.set(outcome.condition, group);
	}
	const lines: string[] = [];
	for (const condition of [...byCondition.keys()].sort()) {
		const ofCondition = byCondition.get(condition)!;
		const point = operatingPoint(ofCondition);
		const atPoint = ofCondition.filter(
			(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
		);
		const judged = atPoint.filter((outcome) => outcome.relation !== 'excluded');
		const farOf = (relation: Verdict) =>
			judged.length === 0
				? 0
				: judged.filter((outcome) => outcome.relation === relation).length / judged.length;
		const tar =
			judged.length === 0 ? 0 : farOf('expected');
		const worstFar = Math.max(...FAR_RELATIONS.map(farOf));
		const feasible = isFeasible(ofCondition, point);
		const reached = tar >= 0.95 && FAR_RELATIONS.every((relation) => farOf(relation) <= MAX_FAR);
		const verdict = pointVerdict(tar, feasible);
		lines.push(
			`- **${condition}** — cible ${reached ? 'atteinte' : 'manquée'} : TAR ${percent(tar)} (cible ≥ 95 %), pire FAR ${percent(worstFar)} (cible ≤ 2 % par relation), point ${point.threshold}/${point.margin}${verdict === 'yes' ? '' : ` — ${verdict}`}.`
		);
		if (!reached) {
			const nonDecisions = judged.filter((outcome) => outcome.relation === 'none');
			if (nonDecisions.length > 0) {
				const knew =
					nonDecisions.filter((outcome) => outcome.expectedBest).length / nonDecisions.length;
				if (knew > 0) {
					lines.push(
						`  « sait et se tait » : sur les ${nonDecisions.length} non-décisions du point, l'accord attendu a le meilleur score sous le seuil dans ${percent(knew)} des cas — le profil plafonne, pas le candidat.`
					);
				} else {
					lines.push(
						`  Sur les ${nonDecisions.length} non-décisions du point, l'accord attendu n'a jamais le meilleur score : ce qui plafonne est un autre candidat, pas le seuil seul.`
					);
				}
			}
			const over = FAR_RELATIONS.filter((relation) => farOf(relation) > MAX_FAR);
			if (over.length > 0) {
				lines.push(`  FAR au-dessus de la cible : ${over.join(', ')}.`);
			}
		}
		if (condition.endsWith('/')) {
			lines.push(
				"  Condition d'artefact de métadonnées (champ guitare vide) : en attente d'investigation, pas une condition sonore."
			);
		}
	}
	return lines;
}

export function runEvaluate(corpusDir: string, outDir: string, options: EvaluateOptions): EvaluateSummary {
	const jsonNames = readdirSync(resolve(corpusDir)).filter((name) => name.endsWith('.json')).sort();
	if (jsonNames.length === 0) throw new Error(`No take JSON in ${corpusDir}`);
	const takes = jsonNames.map((name) => loadTake(corpusDir, name));
	const wavs = new Map<string, WavFile>();

	// One preparation per take: cut, gain, click removal — shared by every pass and by the
	// profile measurement.
	const prepared = takes.map((take) => preparedTake(take, wavs, options));

	// The measured profile comes only from the ancrer takes' lone roots, keyed per guitar —
	// « un profil par réglage de son »: each profile may apply only to takes of that same
	// guitar in the chevalet-DI condition.
	const profileSegmentsByGuitar = new Map<string, NoteSegment[]>();
	for (const one of prepared) {
		const segments = profileSegmentsOf(one);
		if (segments.length === 0) continue;
		const group = profileSegmentsByGuitar.get(one.take.meta.guitar) ?? [];
		group.push(...segments);
		profileSegmentsByGuitar.set(one.take.meta.guitar, group);
	}
	const measuredProfiles = new Map<string, number[]>();
	for (const [guitar, segments] of profileSegmentsByGuitar) {
		measuredProfiles.set(guitar, measureProfile(segments));
	}
	const measuredAppliesTo = (take: LoadedTake) =>
		take.meta.input.kind === 'di' && measuredProfiles.has(take.meta.guitar);

	const profiles = options.profile === 'both' ? (['default', 'measured'] as const) : [options.profile];
	const passes: PassDef[] = [];
	if (profiles.includes('default')) {
		passes.push({ id: 'default', universe: 'production', measured: false });
	}
	if (profiles.includes('measured')) {
		passes.push({ id: 'measured', universe: 'production', measured: true });
	}
	passes.push({ id: 'wide', universe: 'wide', measured: false });

	// outcomes[passId][windowIndex] — the window index follows WINDOWS_MS's order.
	const outcomes = new Map<string, Outcome[][]>();
	// firstFinal[passId] — the production first-final decision's outcomes, one per grid pair.
	const firstFinal = new Map<string, Outcome[]>();
	const csvRows: string[] = [];
	const noReading: Record<string, string[]> = {};
	/** Chord events per condition whose production universe is a single direct-fallback candidate. */
	const directFallback = new Map<string, number>();
	let eventCount = 0;

	for (const pass of passes) {
		outcomes.set(pass.id, WINDOWS_MS.map(() => [] as Outcome[]));
		firstFinal.set(pass.id, []);
		noReading[pass.id] = [];
	}
	for (const one of prepared) {
		const { take, samples, sampleRate, cutStart, condition } = one;
		if (one.chordEvents.length === 0) continue;
		const styles = styleOf(take.meta.style);
		eventCount += one.chordEvents.length;
		// Rounds are delimited at EVERY event, not only the judged chords: a root struck while a
		// chord's round is still open would otherwise close the chord's (already decided) window
		// and open a new one still expecting the chord — root-only audio judged against chord
		// candidates — whose readings then win the long-window selection of the chord round. An
		// empty-candidate expectation poses that delimiter: NnlsChordVerifier scores nothing
		// against no candidate (decided null), and the pose still closes the previous round and
		// swallows the root's attacks into their own unscored round.
		const allOpensAts = take.events.map((event) =>
			Math.max(0, event.timeSec - cutStart - OPENS_BEFORE_BEAT_S)
		);
		// The candidate universes of the judged events, built once per take (pass-independent) —
		// and the direct-fallback events counted, whose single-candidate universe makes the FAR
		// structurally zero and the margin axis a no-op.
		const productionUniverses = new Map(
			one.chordEvents.map((event) => [event, productionCandidates(event, event.previous)])
		);
		for (const event of one.chordEvents) {
			const universe = productionUniverses.get(event)!;
			if (universe.length === 1 && universe[0].kind === 'expected') {
				directFallback.set(condition, (directFallback.get(condition) ?? 0) + 1);
			}
		}
		const wideUniverses = passes.some((entry) => entry.universe === 'wide')
			? new Map(one.chordEvents.map((event) => [event, wideCandidates(event, event.previous)]))
			: null;

		for (const pass of passes) {
			if (pass.measured && !measuredAppliesTo(take)) continue;
			const variant = pass.measured
				? measuredVariant(
						measuredProfiles.get(take.meta.guitar)!,
						DEFAULT_VARIANT.threshold,
						DEFAULT_VARIANT.margin
					)
				: DEFAULT_VARIANT;
			const expectations = take.events.map((event) => {
				const opensAt = Math.max(0, event.timeSec - cutStart - OPENS_BEFORE_BEAT_S);
				if (!event.ok || event.kind !== 'chord') {
					return { opensAt, expected: [] as string[], candidates: [], style: 'unknown' as const };
				}
				return {
					opensAt,
					expected: [event.voicing.frets.join(',')],
					candidates:
						pass.universe === 'production'
							? productionUniverses.get(event)!
							: wideUniverses!.get(event)!,
					style: styles
				};
			});
			const reports = replay(samples, sampleRate, expectations, [variant], {
				pooling: options.pooling,
				firstReadingMs: options.firstReadingMs,
				aggregation: options.aggregation
			});
			const rounds = groupByRound(reports, allOpensAts);
			take.events.forEach((event, i) => {
				if (!event.ok || event.kind !== 'chord') return;
				const roundReports = rounds[i];
				if (roundReports.length === 0) {
					noReading[pass.id]!.push(`${take.meta.id}#${event.index}`);
					return;
				}
				const candidates = expectations[i].candidates;
				const eventOutcomes = outcomesOf(roundReports, event, candidates, take.meta.id, condition);
				for (let w = 0; w < WINDOWS_MS.length; w++) {
					outcomes.get(pass.id)![w].push(
						...eventOutcomes.slice(w * GRID_PAIRS, (w + 1) * GRID_PAIRS)
					);
				}
				// The production first-final decision, replayed per grid pair on the round's own
				// readings: the metric the track's targets and derivations measure against.
				firstFinal
					.get(pass.id)!
					.push(
						...firstFinalOutcomesOf(
							readingsOf(roundReports),
							event,
							candidates,
							take.meta.id,
							condition
						)
					);
				// The CSV records the production-universe sweep: the operating point's universe.
				// The pass column attributes each row (default / measured) so per-pass TAR and FAR
				// can be recomputed from the raw evidence alone.
				if (pass.universe === 'production') {
					for (const outcome of eventOutcomes) {
						csvRows.push(
							[
								outcome.takeId,
								outcome.eventIndex,
								outcome.condition,
								outcome.windowMs,
								outcome.threshold,
								outcome.margin,
								outcome.relation,
								pass.id
							].join(',')
						);
					}
				}
			});
		}
	}

	// ---- report ----
	const report: string[] = [];
	report.push('# Recalibration du juge d\'accords — harnais hors-ligne');
	report.push('');
	report.push(`- corpus : \`${resolve(corpusDir)}\` (${takes.length} prises, ${eventCount} accords jugés)`);
	report.push(
		`- arguments : \`--click=${options.click} --profile=${options.profile}\`` +
			(options.pooling ? ` --pooling=${options.pooling}` : '') +
			(options.firstReadingMs !== undefined ? ` --first-reading=${options.firstReadingMs}` : '') +
			(options.aggregation ? ` --aggregation=${options.aggregation}` : '')
	);
	report.push('- point de fonctionnement : TAR maximal avec FAR ≤ 2 % dans chaque relation (règle du spike) ;');
	report.push('  les événements hors du range du juge sont exclus de chaque dénominateur et comptés à part.');
	report.push(
		'- preuves complètes par lecture : `scores.csv` (une ligne par prise × événement × fenêtre × paire du gril, par passe, colonne `pass`) — généré par le harnais, non committé.'
	);
	report.push('');
	report.push('## Profil mesuré');
	report.push('');
	if (measuredProfiles.size > 0) {
		report.push(
			'Un profil par réglage de son : mesuré sur les notes seules des prises `ancrer` de chaque guitare, et appliqué aux prises de la même guitare en chevalet DI seulement ; toutes les autres restent à la variante embarquée (voir `DEFAULT_VARIANT`).'
		);
		report.push('');
		for (const guitar of [...measuredProfiles.keys()].sort()) {
			const profile = measuredProfiles.get(guitar)!;
			const segments = profileSegmentsByGuitar.get(guitar)!.length;
			report.push(
				`- guitare \`${guitar}\` — mesuré sur ${segments} notes seules, h1..h${profile.length} :`
			);
			report.push('');
			report.push(`  \`${profile.map((h) => h.toFixed(3)).join(', ')}\``);
			report.push('');
		}
	} else {
		report.push('Aucune note seule `ancrer` dans le corpus : pas de profil mesuré, la passe mesurée est absente.');
	}
	report.push('');
	for (const pass of passes) {
		const passOutcomes = outcomes.get(pass.id)!;
		const description =
			pass.id === 'wide'
				? 'univers élargi du spike (accord précédent + triades voisines), variante embarquée — colonnes de comparaison seulement, hors `scores.csv`'
				: pass.id === 'measured'
					? 'univers de production, variante à profil mesuré — prises de la condition chevalet DI seulement'
					: 'univers de production, la variante embarquée (production — voir `DEFAULT_VARIANT`)';
		report.push(`## Passe \`${pass.id}\` — ${description}`);
		report.push('');
		WINDOWS_MS.forEach((window, w) => {
			const windowOutcomes = passOutcomes[w];
			if (windowOutcomes.length === 0) return;
			const label = window === 'final' ? 'fenêtre finale' : `${window} ms`;
			const { table, points, infeasible } = atOperatingPoint(windowOutcomes);
			report.push(`### ${label}`);
			report.push('');
			report.push(table);
			report.push('');
			report.push(points);
			report.push('');
			if (infeasible.length > 0) {
				report.push(
					`**INFEASIBLE** pour ${infeasible.join(', ')} : aucun point du gril ne tient FAR ≤ 2 % dans chaque relation ; le point rendu minimise la pire FAR.`
				);
				report.push('');
			}
		});
		if (noReading[pass.id]!.length > 0) {
			report.push(`Lectures absentes (aucune attaque détectée dans le tour) : ${noReading[pass.id]!.join(', ')}`);
			report.push('');
		}
	}

	// ---- the production first-final decision: the metric the track's targets measure against ----
	report.push('## Première décision finale (production)');
	report.push('');
	report.push(
		'La production finalise une fenêtre dès qu\'aucune meilleure lecture ne peut venir : le candidat décidé est attendu, ou la même décision tient trois lectures de suite, ou rien n\'est décidé à 1000 ms, ou les lectures sont épuisées. Les tables ci-dessous agrègent les résultats première-finale au point de fonctionnement de chaque condition ; la table des causes dit pourquoi chaque fenêtre s\'est finalisée — « fausses stables » est la part des fenêtres figées par la règle des trois lectures sur un mauvais candidat.'
	);
	report.push('');
	for (const pass of passes) {
		report.push(`### Passe \`${pass.id}\``);
		report.push('');
		const firstFinalOutcomes = firstFinal.get(pass.id)!;
		if (firstFinalOutcomes.length === 0) {
			report.push('Aucun événement jugé dans cette passe.');
			report.push('');
			continue;
		}
		const { table, points, infeasible, atPoint } = atOperatingPoint(firstFinalOutcomes);
		report.push(table);
		report.push('');
		report.push(points);
		report.push('');
		if (infeasible.length > 0) {
			report.push(
				`**INFEASIBLE** pour ${infeasible.join(', ')} : aucun point du gril ne tient FAR ≤ 2 % dans chaque relation ; le point rendu minimise la pire FAR.`
			);
			report.push('');
		}
		report.push(causeShares(atPoint));
		report.push('');
	}

	// ---- conclusions: the spec's honesty duties, generated from the data ----
	report.push('## Conclusions');
	report.push('');
	report.push(
		'Cible par condition (fenêtre finale, au point de fonctionnement) : TAR ≥ 95 % et FAR ≤ 2 % par relation. Si la cible n\'est pas atteinte, ce qui plafonne est lu dans les données : la part des non-décisions où l\'accord attendu garde le meilleur score sous le seuil est le « sait et se tait » du corpus.'
	);
	report.push('');
	for (const pass of passes.filter((entry) => entry.universe === 'production')) {
		report.push(`### Passe \`${pass.id}\``);
		report.push('');
		const lines = conclusionsOf(outcomes.get(pass.id)![WINDOWS_MS.length - 1]);
		if (lines.length === 0) {
			report.push('Aucune condition jugée dans cette passe.');
			report.push('');
			continue;
		}
		report.push(...lines);
		report.push('');
	}
	if (directFallback.size > 0) {
		const listed = [...directFallback.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([condition, count]) => `${condition} (${count} événements)`)
			.join(', ');
		report.push(
			`FAR structurellement nul pour les événements à repli direct — univers de production à candidat unique, l'axe de la marge y est sans objet, seul le TAR est informatif : ${listed}.`
		);
		report.push('');
	}

	// Summary: one line per pass × condition, at the final window's operating point.
	report.push('## Résumé');
	report.push('');
	report.push('| passe | condition | accords | exclus | TAR (finale) | point |');
	report.push('| --- | --- | ---: | ---: | ---: | --- |');
	for (const pass of passes) {
		const passOutcomes = outcomes.get(pass.id)!;
		const finalOutcomes = passOutcomes[WINDOWS_MS.length - 1];
		const byCondition = new Map<string, Outcome[]>();
		for (const outcome of finalOutcomes) {
			const group = byCondition.get(outcome.condition) ?? [];
			group.push(outcome);
			byCondition.set(outcome.condition, group);
		}
		for (const condition of [...byCondition.keys()].sort()) {
			const ofCondition = byCondition.get(condition)!;
			const point = operatingPoint(ofCondition);
			const atPoint = ofCondition.filter(
				(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
			);
			const judged = atPoint.filter((outcome) => outcome.relation !== 'excluded');
			const tar =
				judged.length === 0
					? 0
					: judged.filter((o) => o.relation === 'expected').length / judged.length;
			const verdict = pointVerdict(tar, isFeasible(ofCondition, point));
			const events = new Set(atPoint.map((outcome) => `${outcome.takeId}#${outcome.eventIndex}`)).size;
			report.push(
				`| ${pass.id} | ${condition} | ${events} | ${atPoint.length - judged.length} | ${tar === 0 ? '—' : percent(tar)} | ${point.threshold}/${point.margin}${verdict === 'yes' ? '' : ` — ${verdict}`} |`
			);
		}
	}
	report.push('');

	// Accounting: the excluded events and the readings that never came, per pass.
	report.push('## Comptage des exclus et des lectures absentes');
	report.push('');
	report.push(
		`- ${eventCount} accords jugés au total (événements \`ok\` de kind \`chord\` ; les tours sont délimités à chaque événement enregistré).`
	);
	for (const pass of passes) {
		const finalOutcomes = outcomes.get(pass.id)![WINDOWS_MS.length - 1];
		const pointOf = new Map<string, { threshold: number; margin: number }>();
		const byCondition = new Map<string, Outcome[]>();
		for (const outcome of finalOutcomes) {
			const group = byCondition.get(outcome.condition) ?? [];
			group.push(outcome);
			byCondition.set(outcome.condition, group);
		}
		for (const [condition, group] of byCondition) {
			pointOf.set(condition, operatingPoint(group));
		}
		const atPoint = finalOutcomes.filter((outcome) => {
			const point = pointOf.get(outcome.condition)!;
			return outcome.threshold === point.threshold && outcome.margin === point.margin;
		});
		const keyOf = (outcome: Outcome) => `${outcome.takeId}#${outcome.eventIndex}`;
		const judgedEvents = new Set(atPoint.filter((o) => o.relation !== 'excluded').map(keyOf)).size;
		const excludedEvents = new Set(atPoint.filter((o) => o.relation === 'excluded').map(keyOf)).size;
		const absent = noReading[pass.id]!;
		report.push(
			`- passe \`${pass.id}\` : ${judgedEvents} accords jugés au point de fonctionnement de la fenêtre finale, ${excludedEvents} exclus du dénominateur (hors du range ${NOTE_LO}–${NOTE_HI} du juge)` +
				(absent.length > 0
					? `, ${absent.length} sans aucune lecture : ${absent.join(', ')}.`
					: ', aucune lecture absente.')
		);
	}

	mkdirSync(resolve(outDir), { recursive: true });
	writeFileSync(join(resolve(outDir), 'report.md'), report.join('\n'));
	writeFileSync(
		join(resolve(outDir), 'scores.csv'),
		[
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			...csvRows
		].join('\n')
	);

	return {
		takeCount: takes.length,
		eventCount,
		measuredProfiles: Object.fromEntries(measuredProfiles),
		noReading
	};
}

/** Parses `<corpusDir> <outDir> [--click=…] [--profile=…] [--pooling=…] [--first-reading=…]`. */
export function parseCli(argv: readonly string[]): {
	corpusDir: string;
	outDir: string;
	options: EvaluateOptions;
} {
	const positional: string[] = [];
	const options: EvaluateOptions = { click: 'subtract', profile: 'default' };
	const POOLINGS: readonly Pooling[] = [
		'max',
		'median',
		'flatness',
		'flatness-median',
		'per-frame',
		'flatness-per-frame'
	];
	const AGGREGATIONS: readonly PoolAggregation[] = ['median', 'max'];
	for (const arg of argv) {
		if (arg.startsWith('--click=')) {
			const value = arg.slice('--click='.length);
			if (value !== 'subtract' && value !== 'gate') throw new Error(`Unknown --click mode: ${value}`);
			options.click = value;
		} else if (arg.startsWith('--profile=')) {
			const value = arg.slice('--profile='.length);
			if (value !== 'measured' && value !== 'default' && value !== 'both') {
				throw new Error(`Unknown --profile: ${value}`);
			}
			options.profile = value;
		} else if (arg.startsWith('--pooling=')) {
			const value = arg.slice('--pooling='.length);
			if (!POOLINGS.includes(value as Pooling)) throw new Error(`Unknown --pooling: ${value}`);
			options.pooling = value as Pooling;
		} else if (arg.startsWith('--first-reading=')) {
			const value = arg.slice('--first-reading='.length);
			const firstReadingMs = Number(value);
			if (!Number.isFinite(firstReadingMs) || firstReadingMs <= 0) {
				throw new Error(`--first-reading expects a positive number of ms: ${value}`);
			}
			options.firstReadingMs = firstReadingMs;
		} else if (arg.startsWith('--aggregation=')) {
			const value = arg.slice('--aggregation='.length);
			if (!AGGREGATIONS.includes(value as PoolAggregation)) {
				throw new Error(`Unknown --aggregation: ${value}`);
			}
			options.aggregation = value as PoolAggregation;
		} else {
			positional.push(arg);
		}
	}
	if (positional.length !== 2) {
		throw new Error(
			'Usage: node --experimental-transform-types scripts/corpus/evaluate.ts <corpusDir> <outDir> [--click=subtract|gate] [--profile=measured|default|both] [--pooling=max|median|flatness|flatness-median|per-frame|flatness-per-frame] [--first-reading=ms] [--aggregation=median|max]'
		);
	}
	return { corpusDir: positional[0], outDir: positional[1], options };
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
	const { corpusDir, outDir, options } = parseCli(process.argv.slice(2));
	const summary = runEvaluate(corpusDir, outDir, options);
	console.log(
		`Evaluated ${summary.takeCount} takes (${summary.eventCount} chord events) -> ${resolve(outDir)}/report.md`
	);
}
