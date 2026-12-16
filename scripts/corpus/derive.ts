/**
 * The profile derivation engine (plan T3): a spectrum cache over the triad corpus, the
 * first-final re-evaluation of any judge variant on it, and the multiplicative coordinate ascent
 * over harmonic profiles.
 *
 * `buildCache` replays every take ONCE — the cleaned, committed port of the spike's
 * `spike-window/spike-lib.ts` preparation glue (`preparedTake`, `profileSegmentsOf`,
 * `groupByRound`, copied from `evaluate.ts` and parameterized as the spike did) — with a probe
 * variant that decides nothing, so each attack's window emits its whole reading sequence. Every
 * reading's peak-held spectrum is kept (`onPooled`), which is what lets `evalOutcomes` re-judge
 * any variant through `judgeWindow(pooled, sampleRate, candidates, variant)` per reading, without
 * replaying the take per candidate profile as the spike's oracle workers did. The reading
 * sequence of a variant is the cached sequence cut at the window where the variant's own
 * finalization rules fire (`NnlsChordVerifier`'s, constants imported from `src/`), which is
 * exactly what a fresh replay with that variant would emit — `derive.spec.ts` pins the strict
 * equality.
 *
 * One boundary is inherent to judging through a cache: the probe's own walk ends at the `null`
 * rule (`decided === null` for 1000 ms or more), so a round that stays open past 1000 ms and a
 * variant still undecided there read the cache's horizon, not their own longer one. Every round
 * the corpus closes before 1000 ms — its events sit a beat apart — is unaffected, and
 * `buildCache` marks the events that carry horizon-capped windows (`horizonCappedWindows`) so
 * the reports state the exposure instead of trusting truncated sequences silently.
 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ChordCandidate, ChordReport } from '../../src/lib/application/ports/ChordVerifierPort.ts';
import {
	NOTHING_FINAL_MS,
	STABLE_READINGS
} from '../../src/lib/infrastructure/audio/chords/constants.ts';
import { judgeWindow, decidedOf, maxScoresOf, medianScoresOf, silentToJudge, type JudgeAggregation } from '../../src/lib/infrastructure/audio/chords/judge.ts';
import {
	DEFAULT_VARIANT,
	type JudgeVariant
} from '../../src/lib/infrastructure/audio/chords/variants.ts';
import { clickTemplate, removeClicks } from './click.ts';
import { productionCandidates } from './candidates.ts';
import type { EvaluateOptions } from './evaluate.ts';
import {
	loadTake,
	readWavFile,
	segmentOf,
	type LoadedTake,
	type TakeEvent,
	type WavFile
} from './loadTake.ts';
import { measureProfile, type NoteSegment } from './profile.ts';
import { OPENS_BEFORE_BEAT_S, replay, type ReplayExpectation } from './replay.ts';
import { classify, decideAt, type Outcome, type Verdict } from './score.ts';
import { firstFinalOutcomesOf, outcomesOf, type Reading } from './sweep.ts';

/** A click time this far inside the segment's edges has its full removal window in bounds. */
const CLICK_MARGIN_S = 0.1;

/** How much of a lone root's sustain the profile measurement cuts after its attack. */
const PROFILE_SEGMENT_S = 0.3;

/**
 * The cache's probe variant: its threshold sits above any score, so `judgeWindow` decides nothing
 * and the verifier's early-finalization rules never fire (`decided === null` finalizes a window
 * only at 1000 ms — the boundary documented at the top). The default variant rides along as the
 * second variant, whose scores the cached readings carry for reference.
 */
const CACHE_PROBE_VARIANT: JudgeVariant = {
	id: 'cache-probe',
	profile: DEFAULT_VARIANT.profile,
	threshold: 2,
	margin: DEFAULT_VARIANT.margin
};

// ---- the copied glue of evaluate.ts, parameterized (the spike's reuse contract) ----

/** A take prepared for replay: its own segment, click-removed, and its judged events. */
export interface PreparedTake {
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
export function conditionOf(take: LoadedTake): string {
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
 * records a duration, else `[firstBeat − 2, last event + 3]`. Copied from `evaluate.ts`.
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

/** Copied from `evaluate.ts` (verbatim glue): cut, built-in gain, click removal — `click` as a knob. */
export function preparedTakeOf(
	take: LoadedTake,
	wavs: Map<string, WavFile>,
	click: EvaluateOptions['click']
): PreparedTake {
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
	const builtInGain = (meta.input as { builtInGain?: number }).builtInGain ?? 1;
	const gained =
		builtInGain === 1 ? raw : raw.map((v) => Math.max(-1, Math.min(1, v * builtInGain)));
	const firstPlayedSec = meta.firstBeatSec + meta.countInBeats * beatSec - cutStart;
	const template = clickTemplate(gained, sampleRate, {
		firstBeatSec: firstPlayedSec,
		beats: meta.countInBeats,
		bpm: meta.tempoBpm
	});
	const segmentSec = gained.length / sampleRate;
	const clickTimes = [
		...Array.from({ length: meta.countInBeats }, (_, k) => firstPlayedSec - (k + 1) * beatSec),
		...take.events.map((event) => event.timeSec - cutStart)
	].filter((t) => t >= CLICK_MARGIN_S && t <= segmentSec - CLICK_MARGIN_S);
	const samples = removeClicks(gained, sampleRate, template, clickTimes, click);
	return {
		take,
		cutStart,
		samples,
		sampleRate,
		condition: conditionOf(take),
		chordEvents: take.events.filter((event) => event.ok && event.kind === 'chord')
	};
}

/** The expectations of one prepared take, as every replay of it poses them (rounds at every event). */
export function expectationsOf(prepared: PreparedTake): ReplayExpectation[] {
	const { take, cutStart } = prepared;
	const styles = styleOf(take.meta.style);
	const universes = new Map(
		prepared.chordEvents.map((event) => [event, productionCandidates(event, event.previous)])
	);
	return take.events.map((event) => {
		const opensAt = Math.max(0, event.timeSec - cutStart - OPENS_BEFORE_BEAT_S);
		if (!event.ok || event.kind !== 'chord') {
			return { opensAt, expected: [] as string[], candidates: [], style: 'unknown' as const };
		}
		return {
			opensAt,
			expected: [event.voicing.frets.join(',')],
			candidates: universes.get(event)!,
			style: styles
		};
	});
}

/**
 * The segments the profile is measured from: the ancrer roots' attacks plus `sustainSec` —
 * `evaluate.ts`'s `profileSegmentsOf` with the sustain length as a knob (0.3 s there).
 */
export function profileSegmentsOf(prepared: PreparedTake, sustainSec: number = PROFILE_SEGMENT_S): NoteSegment[] {
	if (prepared.take.meta.script !== 'ancrer') return [];
	const segments: NoteSegment[] = [];
	for (const event of prepared.take.events) {
		if (event.kind !== 'root' || !event.ok || !event.note) continue;
		const from = Math.max(0, Math.round((event.timeSec - prepared.cutStart) * prepared.sampleRate));
		const to = Math.min(
			prepared.samples.length,
			Math.round((event.timeSec - prepared.cutStart + sustainSec) * prepared.sampleRate)
		);
		if (to <= from) continue;
		segments.push({
			samples: prepared.samples.subarray(from, to),
			sampleRate: prepared.sampleRate,
			midi: event.note.midi
		});
	}
	return segments;
}

/** The measured profile per guitar, at the given sustain length (the spike's Q1 knob). */
export function measuredProfilesByGuitar(
	prepared: readonly PreparedTake[],
	sustainSec: number = PROFILE_SEGMENT_S
): Map<string, number[]> {
	const segmentsByGuitar = new Map<string, NoteSegment[]>();
	for (const one of prepared) {
		const segments = profileSegmentsOf(one, sustainSec);
		if (segments.length === 0) continue;
		const group = segmentsByGuitar.get(one.take.meta.guitar) ?? [];
		group.push(...segments);
		segmentsByGuitar.set(one.take.meta.guitar, group);
	}
	const profiles = new Map<string, number[]>();
	for (const [guitar, segments] of segmentsByGuitar) {
		profiles.set(guitar, measureProfile(segments));
	}
	return profiles;
}

/** A report belongs to the round whose window holds its attack time (the first round before it). */
export function groupByRound(
	reports: readonly ChordReport[],
	opensAts: readonly number[]
): ChordReport[][] {
	const groups: ChordReport[][] = opensAts.map(() => []);
	for (const report of reports) {
		groups[roundIndexOf(report.time, opensAts)].push(report);
	}
	return groups;
}

/** The index of the round an attack time falls in: the last one that had opened at it. */
function roundIndexOf(attack: number, opensAts: readonly number[]): number {
	let round = 0;
	for (let i = 0; i < opensAts.length; i++) {
		if (attack >= opensAts[i]) round = i;
	}
	return round;
}

// ---- the spectrum cache ----

/**
 * Deduplicates the per-reading frame copies the `'per-frame'` policy hands to `onPooled`: the
 * readings of one window (same attack) judged prefixes of the same frame stream — frames only
 * accumulate, in order — so the cache keeps the stream once (the longest reading's) and each
 * reading's count. The prefix assumption is verified content-wise, so a verifier change that
 * broke it fails loudly here instead of skewing a derivation silently.
 */
function compactPerFrameReadings(readings: CachedReading[]): void {
	const byWindow = new Map<number, CachedReading[]>();
	for (const reading of readings) {
		if (!reading.frames) continue;
		const group = byWindow.get(reading.attack) ?? [];
		group.push(reading);
		byWindow.set(reading.attack, group);
	}
	for (const group of byWindow.values()) {
		let longest = group[0];
		for (const reading of group) {
			if ((reading.frames?.length ?? 0) > (longest.frames?.length ?? 0)) longest = reading;
		}
		const stream = longest.frames!;
		for (const reading of group) {
			const count = reading.frames!.length;
			for (let i = 0; i < count; i++) {
				const own = reading.frames![i];
				const shared = stream[i];
				if (own.length !== shared.length || !everySame(own, shared)) {
					throw new Error(
						`compactPerFrameReadings: reading ${reading.order} of window ${reading.attack} judged a frame that is not a prefix of the window's stream`
					);
				}
			}
			reading.frames = stream;
			reading.frameCount = count;
		}
	}
}

/** Whether two spectra hold the same magnitudes (the verifier's copies are exact). */
function everySame(a: Float64Array, b: Float64Array): boolean {
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}

/** One reading kept by the cache: its scores at the default variant, plus its pooled spectrum. */
export interface CachedReading extends Reading {
	/** Audio time (s) of the attack the reading's window opened at. */
	attack: number;
	/** Emission order across the take's replay: a fresh replay emits a subsequence of it. */
	order: number;
	/**
	 * The reading's peak-held spectrum — a copy, kept so any variant can be re-judged through
	 * `judgeWindow` — exactly the spectrum `NnlsChordVerifier` judged its reports with. Under
	 * `'median'` and `'flatness-median'` it is the reading's median pool; under the per-frame
	 * policies it is the window's max pool over the kept frames, labeled as such by the
	 * verifier; the frames the reading actually judged are on `frames`.
	 */
	pooled: Float64Array;
	/**
	 * The window's frame stream, under the per-frame policies (`'per-frame'`,
	 * `'flatness-per-frame'`) only: the frames the window's LAST reading judged — every earlier
	 * reading judged a prefix of the same stream (frames only accumulate). Kept once per
	 * window, never a copy per reading; each reading's slice is `frames.slice(0, frameCount)`.
	 */
	frames?: readonly Float64Array[];
	/** How many of `frames` this reading judged (a prefix — the verifier only adds frames). */
	frameCount?: number;
}

/** One judged chord event of the corpus, as the cache keeps it: a replay's worth of readings. */
export interface CachedEvent {
	takeId: string;
	eventIndex: number;
	condition: string;
	sampleRate: number;
	/** The round's readings, in emission order — every window the round holds, whole. */
	readings: CachedReading[];
	/** The event's production candidate universe, the one the readings were judged against. */
	candidates: ChordCandidate[];
	event: TakeEvent;
	/**
	 * How many of the event's windows were cut by the cache's horizon: their last cached reading
	 * sits at ≥ `NOTHING_FINAL_MS`, emitted by the probe's `null` rule — a variant still undecided
	 * there reads a truncated sequence (a fresh replay would keep reading, and could finalize
	 * later). Windows a next attack or the end of the samples closed carry no marker; a window
	 * whose last reading sits at 1000 ms because the samples end right there is marked anyway,
	 * conservatively.
	 */
	horizonCappedWindows: number;
}

/**
 * One replay per take (the take set `takeFilter` keeps), pooled spectra kept: the cache the
 * derivation evaluates candidate profiles on. The judge-policy options of `options` (`pooling`,
 * `firstReadingMs`, plan T7) ride into the replay, so each policy measures on a cache built
 * under that policy — the spectra (and, under `'per-frame'`, the judged frames) are the policy's
 * own. Events without a reading (no attack detected in their round) are left out, as
 * `evaluate.ts` counts them apart.
 */
export async function buildCache(
	corpusDir: string,
	options: EvaluateOptions,
	takeFilter?: (take: LoadedTake) => boolean
): Promise<CachedEvent[]> {
	const jsonNames = readdirSync(resolve(corpusDir))
		.filter((name) => name.endsWith('.json'))
		.sort();
	if (jsonNames.length === 0) throw new Error(`No take JSON in ${corpusDir}`);
	const wavs = new Map<string, WavFile>();
	const cache: CachedEvent[] = [];
	for (const name of jsonNames) {
		const take = loadTake(corpusDir, name);
		if (takeFilter && !takeFilter(take)) continue;
		const prepared = preparedTakeOf(take, wavs, options.click);
		if (prepared.chordEvents.length === 0) continue;
		const pooledReadings: CachedReading[] = [];
		replay(prepared.samples, prepared.sampleRate, expectationsOf(prepared), [
			CACHE_PROBE_VARIANT,
			DEFAULT_VARIANT
		], {
			pooling: options.pooling,
			firstReadingMs: options.firstReadingMs,
			aggregation: options.aggregation,
			onPooled: (reading) =>
				pooledReadings.push({
					windowMs: reading.windowMs,
					scores: {},
					attack: reading.attack,
					order: pooledReadings.length,
					pooled: reading.pooled,
					// Under 'per-frame' the reading judged the window's frames one by one; the
					// verifier hands a copy per reading — deduplicated per window below (the
					// readings of one window share a prefix of the same frame stream).
					...(reading.frames
						? { frames: reading.frames, frameCount: reading.frames.length }
						: {})
				})
		});
		compactPerFrameReadings(pooledReadings);
		const opensAts = take.events.map(
			(event) => Math.max(0, event.timeSec - prepared.cutStart - OPENS_BEFORE_BEAT_S)
		);
		const roundsByEvent = new Map<TakeEvent, number>();
		take.events.forEach((event, i) => {
			if (event.ok && event.kind === 'chord') roundsByEvent.set(event, i);
		});
		for (const event of prepared.chordEvents) {
			const round = roundsByEvent.get(event)!;
			const readings = pooledReadings.filter((reading) => roundIndexOf(reading.attack, opensAts) === round);
			if (readings.length === 0) continue;
			// The horizon marker: a window whose last cached reading sits at ≥ NOTHING_FINAL_MS was
			// cut by the probe's own `null` rule (the probe decides nothing, so a window only
			// finalizes there) — anything still open past 1000 ms reads the horizon, never its own
			// longer one. Counted per event, for the reports to state the exposure.
			const byWindow = new Map<number, CachedReading[]>();
			for (const reading of readings) {
				const group = byWindow.get(reading.attack) ?? [];
				group.push(reading);
				byWindow.set(reading.attack, group);
			}
			let horizonCappedWindows = 0;
			for (const windowReadings of byWindow.values()) {
				if (windowReadings[windowReadings.length - 1].windowMs >= NOTHING_FINAL_MS) {
					horizonCappedWindows++;
				}
			}
			cache.push({
				takeId: take.meta.id,
				eventIndex: event.index,
				condition: prepared.condition,
				sampleRate: prepared.sampleRate,
				readings,
				candidates: productionCandidates(event, event.previous),
				event,
				horizonCappedWindows
			});
		}
	}
	return cache;
}

/**
 * Judges a per-frame window's frames the way `judgeFrames` does — silent frames skipped, the
 * per-candidate scores aggregated (median by default, max under the T8 option), the decision
 * rule applied after the aggregation — with the frames' scores memoized per frame object: the
 * readings of one window judge prefixes of the same stream, so within one re-evaluation each
 * frame is judged once, not once per reading (the fresh replay's semantics are `judgeFrames`'s
 * exactly; the memo only removes the O(F²) recomputation that reading after reading of the same
 * frames would pay).
 */
function judgeFramesMemoized(
	frames: readonly Float64Array[],
	sampleRate: number,
	candidates: readonly ChordCandidate[],
	variant: JudgeVariant,
	memo: Map<Float64Array, Record<string, number>>,
	aggregation?: JudgeAggregation
): ChordVariantReport {
	const perFrameScores: Record<string, number>[] = [];
	for (const frame of frames) {
		if (silentToJudge(frame, sampleRate)) continue;
		let scores = memo.get(frame);
		if (!scores) {
			scores = judgeWindow(frame, sampleRate, candidates, variant).scores;
			memo.set(frame, scores);
		}
		perFrameScores.push(scores);
	}
	const scores = aggregation === 'max' ? maxScoresOf(perFrameScores) : medianScoresOf(perFrameScores);
	return { id: variant.id, decided: decidedOf(scores, variant), scores };
}

/**
 * The reading sequence of one cached event under one variant: each window's readings are cut at
 * the reading where the variant's own finalization rules fire (the verifier's, constants imported
 * from `src/`) — what a fresh replay with that variant would emit for that window — then merged
 * in emission order. Both `evalOutcomes` (the first-final metric) and `evalSweep` (the fixed
 * grid) walk exactly this sequence. Under the `'per-frame'` policy, a reading is judged from the
 * window's frame stream (`frames.slice(0, frameCount)`) exactly as `judgeFrames` judged it in
 * the fresh replay; other policies re-judge the pooled spectrum through `judgeWindow`.
 */
function cutReadingsOf(
	cached: CachedEvent,
	variant: JudgeVariant,
	frameMemo: Map<Float64Array, Record<string, number>>,
	aggregation?: JudgeAggregation
): Reading[] {
	// The ids a round's expectation posed as expected, as the replay built them.
	const expected = [cached.event.voicing.frets.join(',')];
	const byWindow = new Map<number, CachedReading[]>();
	for (const reading of cached.readings) {
		const group = byWindow.get(reading.attack) ?? [];
		group.push(reading);
		byWindow.set(reading.attack, group);
	}
	const kept: { order: number; reading: Reading }[] = [];
	for (const windowReadings of byWindow.values()) {
		const windowFrames = windowReadings.find((reading) => reading.frames)?.frames;
		let previous: string | undefined;
		let sameCount = 0;
		for (let i = 0; i < windowReadings.length; i++) {
			const reading = windowReadings[i];
			const judged = windowFrames
				? judgeFramesMemoized(
						windowFrames.slice(0, reading.frameCount ?? windowFrames.length),
						cached.sampleRate,
						cached.candidates,
						variant,
						frameMemo,
						aggregation
					)
				: judgeWindow(reading.pooled, cached.sampleRate, cached.candidates, variant);
			sameCount = judged.decided !== null && judged.decided === previous ? sameCount + 1 : 1;
			previous = judged.decided;
			const finalized =
				i === windowReadings.length - 1 ||
				(judged.decided !== null && expected.includes(judged.decided)) ||
				(judged.decided !== null && sameCount >= STABLE_READINGS) ||
				(judged.decided === null && reading.windowMs >= NOTHING_FINAL_MS);
			kept.push({
				order: reading.order,
				reading: { windowMs: reading.windowMs, scores: judged.scores }
			});
			if (finalized) break;
		}
	}
	kept.sort((a, b) => a.order - b.order);
	return kept.map((entry) => entry.reading);
}

/**
 * The first-final outcomes of one variant, judged from the cache: each round's windows are cut at
 * the variant's own finalization (`cutReadingsOf`) and the cut sequences are walked by
 * `firstFinalOutcomesOf` exactly as `evaluate.ts` walks a fresh replay's. `judge` carries the
 * per-frame aggregation (plan T8): a cache built under an aggregating policy must re-judge the
 * frames the same way the replay aggregated them.
 */
export function evalOutcomes(
	cache: readonly CachedEvent[],
	variant: JudgeVariant,
	judge?: { aggregation?: JudgeAggregation }
): Outcome[] {
	const frameMemo = new Map<Float64Array, Record<string, number>>();
	const outcomes: Outcome[] = [];
	for (const cached of cache) {
		outcomes.push(
			...firstFinalOutcomesOf(
				cutReadingsOf(cached, variant, frameMemo, judge?.aggregation),
				cached.event,
				cached.candidates,
				cached.takeId,
				cached.condition
			)
		);
	}
	return outcomes;
}

/**
 * The fixed-window sweep of one variant (the grid 250/500/1000/2000 and the final window), judged
 * from the cache: the same cut sequences as `evalOutcomes` — a fresh replay's exact report stream
 * — walked by `outcomesOf` as `evaluate.ts` walks a fresh replay's, at the reading closest to
 * each grid window. The `ChordReport` shape `outcomesOf` reads is rebuilt around the cut
 * readings' scores; nothing else of a report is read.
 */
export function evalSweep(
	cache: readonly CachedEvent[],
	variant: JudgeVariant,
	judge?: { aggregation?: JudgeAggregation }
): Outcome[] {
	const frameMemo = new Map<Float64Array, Record<string, number>>();
	const outcomes: Outcome[] = [];
	for (const cached of cache) {
		const reports = cutReadingsOf(cached, variant, frameMemo, judge?.aggregation).map(
			(reading): ChordReport => ({
				time: 0,
				windowMs: reading.windowMs,
				decided: null,
				final: false,
				variants: [{ id: variant.id, decided: null, scores: reading.scores }]
			})
		);
		outcomes.push(
			...outcomesOf(reports, cached.event, cached.candidates, cached.takeId, cached.condition)
		);
	}
	return outcomes;
}

// ---- the confidence analysis (plan T8) ----

/**
 * One judged event's confidence at one sweep point: the scores the FIRST-FINAL reading held,
 * whether the decision came out, and how far the expected chord was from winning it. The
 * author-mandated margin view behind the TAR tables: a wrong or absent decision with a small
 * margin is noise near the bar; a large one is a chord structurally out of reach of the profile.
 */
export interface ConfidenceRecord {
	takeId: string;
	eventIndex: number;
	condition: string;
	/** The expected chord's id (the frets the event played) — the analysis groups by it. */
	chord: string;
	/** The first-final decision at `point` (null when nothing was decided). */
	decided: string | null;
	/** The outcome's relation at `point` — `excluded` events carry it and are kept for accounting. */
	relation: Verdict;
	/** The finalizing reading's window, ms. */
	windowMs: number;
	/** Top score of the finalizing reading (production tie-break included), with the expected chord's and the runner-up's. */
	winnerScore: number;
	expectedScore: number;
	secondScore: number;
	/** `winner − expected`: positive when the expected chord lost its reading, ≤ 0 when it won. */
	margin: number;
	/** `winner − second`: the lead the finalizing reading held (the production margin axis). */
	winnerVsSecond: number;
	/** Whether the expected chord held the best score of the finalizing reading (« sait et se tait »). */
	expectedBest: boolean;
}

/**
 * The confidence records of one judging over one cache, at one point: the same first-final walk
 * `firstFinalOutcomesOf` runs (the production finalization rules, `decideAt` at `point`), but
 * each event's finalizing reading is kept WITH its scores. No extra replay — the cache's cut
 * sequences (`cutReadingsOf`) carry everything; `judge` carries the per-frame aggregation when
 * the cache was built under one. The variant is one for the whole cache, or mapped per event
 * (shape (b) applies the measured profile to the measured chevalet-DI events only).
 */
export function confidenceRecordsOf(
	cache: readonly CachedEvent[],
	variantOf: JudgeVariant | ((entry: CachedEvent) => JudgeVariant),
	point: { threshold: number; margin: number },
	judge?: { aggregation?: JudgeAggregation }
): ConfidenceRecord[] {
	const frameMemo = new Map<Float64Array, Record<string, number>>();
	const records: ConfidenceRecord[] = [];
	for (const cached of cache) {
		const variant = typeof variantOf === 'function' ? variantOf(cached) : variantOf;
		const readings = cutReadingsOf(cached, variant, frameMemo, judge?.aggregation);
		const expected = cached.candidates
			.filter((candidate) => candidate.kind === 'expected')
			.map((candidate) => candidate.id);
		const isExpected = new Set(expected);
		let previous: string | undefined;
		let sameCount = 0;
		for (let i = 0; i < readings.length; i++) {
			const reading = readings[i];
			const decided = decideAt(reading.scores, expected, point);
			sameCount = decided !== null && decided === previous ? sameCount + 1 : 1;
			previous = decided;
			const finalized =
				i === readings.length - 1 ||
				(decided !== null && isExpected.has(decided)) ||
				(decided !== null && sameCount >= STABLE_READINGS) ||
				(decided === null && reading.windowMs >= NOTHING_FINAL_MS);
			if (!finalized) continue;
			const ranked = Object.entries(reading.scores).sort(
				([aId, aScore], [bId, bScore]) =>
					bScore - aScore || Number(isExpected.has(bId)) - Number(isExpected.has(aId))
			);
			const winnerScore = ranked[0]?.[1] ?? 0;
			const expectedScore = Math.max(0, ...expected.map((id) => reading.scores[id] ?? 0));
			records.push({
				takeId: cached.takeId,
				eventIndex: cached.eventIndex,
				condition: cached.condition,
				chord: cached.event.voicing.frets.join(','),
				decided,
				relation: classify(decided, cached.event, cached.candidates),
				windowMs: reading.windowMs,
				winnerScore,
				expectedScore,
				secondScore: ranked[1]?.[1] ?? 0,
				margin: winnerScore - expectedScore,
				winnerVsSecond: winnerScore - (ranked[1]?.[1] ?? 0),
				expectedBest: ranked.length > 0 && isExpected.has(ranked[0][0])
			});
			break;
		}
	}
	return records;
}

// ---- the coordinate ascent ----

/** What `derive` is given: seeds, the multiplicative scales per harmonic, and the objective. */
export interface DeriveOptions {
	seeds: readonly number[][];
	/** The factors a harmonic's current value is multiplied by at each trial. */
	scales: readonly number[];
	/** How many passes over the harmonics the ascent may run. */
	passes: number;
	/** The corpus-agnostic objective the ascent climbs; higher is better. */
	objective: (profile: readonly number[]) => number;
}

/** What `derive` returns: the winning profile, its objective value, the values it visited. */
export interface DeriveResult {
	profile: number[];
	value: number;
	/** The objective's values in visit order: the seed's first, then every accepted move's. */
	history: number[];
}

/**
 * Multiplicative coordinate ascent per harmonic, the committed port of the spike's Q2 oracle
 * (`q2-oracle.ts`): pass after pass over the harmonics, each harmonic moved to the scale factor
 * whose candidate profile scores best, while a move improves. The objective is a callback —
 * corpus-agnostic; the harness's own wraps `evalOutcomes` and its operating points. With several
 * seeds the best final profile wins (ties keep the first seed).
 */
export function derive(opts: DeriveOptions): DeriveResult {
	if (opts.seeds.length === 0) throw new Error('derive: no seeds');
	let best: DeriveResult | null = null;
	for (const seed of opts.seeds) {
		const result = ascendFrom(seed, opts);
		if (!best || result.value > best.value + 1e-12) best = result;
	}
	return best!;
}

/** One ascent from one seed. */
function ascendFrom(seed: readonly number[], opts: DeriveOptions): DeriveResult {
	if (seed.length === 0) throw new Error('derive: empty seed profile');
	const current = [...seed];
	let value = opts.objective(current);
	const history = [value];
	for (let pass = 0; pass < opts.passes; pass++) {
		let moved = false;
		for (let harmonic = 0; harmonic < current.length; harmonic++) {
			let bestProfile: number[] | null = null;
			let bestValue = value;
			for (const scale of opts.scales) {
				if (Math.abs(scale - 1) < 1e-12) continue;
				const candidate = [...current];
				candidate[harmonic] = current[harmonic] * scale;
				const candidateValue = opts.objective(candidate);
				if (candidateValue > bestValue + 1e-12) {
					bestValue = candidateValue;
					bestProfile = candidate;
				}
			}
			if (bestProfile) {
				current[harmonic] = bestProfile[harmonic];
				value = bestValue;
				history.push(value);
				moved = true;
			}
		}
		if (!moved) break;
	}
	return { profile: current, value, history };
}
