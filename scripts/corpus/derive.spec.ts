import { beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { synthChordSignal } from '../../src/lib/infrastructure/audio/chords/testing/synthChord';
import { DEFAULT_VARIANT, type JudgeVariant } from '../../src/lib/infrastructure/audio/chords/variants';
import { productionCandidates } from './candidates';
import { globalOperatingPoint, type Outcome } from './score';
import { firstFinalOutcomesOf, readingsOf } from './sweep';
import { loadTake, type LoadedTake, type WavFile } from './loadTake';
import { OPENS_BEFORE_BEAT_S, replay } from './replay';
import { measuredVariant } from './profile';
import {
	buildCache,
	evalOutcomes,
	derive,
	expectationsOf,
	groupByRound,
	preparedTakeOf
} from './derive';

/** Writes a mono 16-bit PCM WAV, as the corpus stores them. */
function writeWav(path: string, samples: Float32Array, sampleRate: number): void {
	const bytes = new Uint8Array(44 + samples.length * 2);
	const view = new DataView(bytes.buffer);
	const text = (at: number, value: string) => {
		for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
	};
	text(0, 'RIFF');
	view.setUint32(4, 36 + samples.length * 2, true);
	text(8, 'WAVE');
	text(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(34, 2, true);
	view.setUint16(32, 16, true);
	text(36, 'data');
	view.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) {
		view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
	}
	writeFileSync(path, bytes);
}

/** The A shape the take plays: root on G, frets [2, 2, 0]. */
const SHAPE = { frets: [2, 2, 0], midi: [57, 61, 64] };

/** A chord event of the take, at the time its wav puts it at. */
function chordEvent(index: number, timeSec: number) {
	return {
		index,
		kind: 'chord' as const,
		voicing: {
			chord: 'A',
			root: 'A',
			quality: 'major' as const,
			rootString: 'G',
			frets: SHAPE.frets,
			midi: SHAPE.midi
		},
		note: null,
		previous: null,
		ringing: 'none',
		beat: index + 1,
		timeSec,
		ok: true
	};
}

/** A lone-root event, posing the round delimiter a non-chord event is. */
function rootEvent(index: number, timeSec: number) {
	return {
		index,
		kind: 'root' as const,
		voicing: {
			chord: 'A',
			root: 'A',
			quality: 'major' as const,
			rootString: 'G',
			frets: SHAPE.frets,
			midi: SHAPE.midi
		},
		note: { string: 'G', fret: 2, midi: 57 },
		previous: null,
		ringing: 'none',
		beat: index + 1,
		timeSec,
		ok: true
	};
}

const SAMPLE_RATE = 16000;
const WAV_NAME = 'derive_take.wav';
const JSON_NAME = 'derive_take.json';
const TAKE_ID = 'derive-take';

/**
 * One take: a root struck first (a non-chord round delimiter), then three chords 0.8 s apart —
 * every chord round is closed by the next event or the take's end inside 1000 ms, so the cache's
 * reading horizon never binds and any variant's fresh replay emits a prefix of the cached
 * readings.
 */
function buildCorpus(): string {
	const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-derive-corpus-'));
	const wav = new Float32Array(Math.round(3.7 * SAMPLE_RATE));
	const add = (midi: number[], atSec: number, durationS: number) => {
		const signal = synthChordSignal(midi, SAMPLE_RATE, { durationS });
		const from = Math.round(atSec * SAMPLE_RATE);
		for (let i = 0; i < signal.length && from + i < wav.length; i++) wav[from + i] += signal[i];
	};
	add([57], 0.4, 0.7);
	add(SHAPE.midi, 1.2, 0.7);
	add(SHAPE.midi, 2.0, 0.7);
	add(SHAPE.midi, 2.8, 0.85);
	writeWav(join(corpusDir, WAV_NAME), wav, SAMPLE_RATE);
	writeFileSync(
		join(corpusDir, JSON_NAME),
		JSON.stringify(
			{
				format: 'neckspert-triads-corpus',
				version: 1,
				id: TAKE_ID,
				script: 'relier',
				style: 'plaque',
				input: { kind: 'di', deviceLabel: 'test', sampleRate: SAMPLE_RATE, builtInGain: 1 },
				guitar: 'test-derive',
				tempoBpm: 150,
				countInBeats: 0,
				latencyMs: null,
				firstBeatSec: 0,
				wav: WAV_NAME,
				events: [rootEvent(0, 0.4), chordEvent(1, 1.2), chordEvent(2, 2.0), chordEvent(3, 2.8)]
			},
			null,
			'\t'
		)
	);
	return corpusDir;
}

/** The first-final outcomes of a fresh replay of the corpus with `variant` — no cache involved. */
function freshOutcomes(
	corpusDir: string,
	variant: JudgeVariant,
	options: {
		pooling?: 'max' | 'median' | 'flatness' | 'per-frame' | 'flatness-median' | 'flatness-per-frame';
		firstReadingMs?: number;
		aggregation?: 'median' | 'max';
	} = {}
): Outcome[] {
	const take: LoadedTake = loadTake(corpusDir, JSON_NAME);
	const wavs = new Map<string, WavFile>();
	const prepared = preparedTakeOf(take, wavs, 'subtract');
	const reports = replay(prepared.samples, prepared.sampleRate, expectationsOf(prepared), [variant], options);
	const opensAts = take.events.map(
		(event) => Math.max(0, event.timeSec - prepared.cutStart - OPENS_BEFORE_BEAT_S)
	);
	const rounds = groupByRound(reports, opensAts);
	const outcomes: Outcome[] = [];
	for (const event of prepared.chordEvents) {
		const roundReports = rounds[take.events.indexOf(event)];
		if (!roundReports || roundReports.length === 0) continue;
		outcomes.push(
			...firstFinalOutcomesOf(
				readingsOf(roundReports),
				event,
				productionCandidates(event, event.previous),
				take.meta.id,
				prepared.condition
			)
		);
	}
	return outcomes;
}

describe('the spectrum cache', () => {
	let corpusDir: string;
	let cache: Awaited<ReturnType<typeof buildCache>>;

	beforeAll(async () => {
		corpusDir = buildCorpus();
		cache = await buildCache(corpusDir, { click: 'subtract', profile: 'default' });
	});

	it('caches one entry per judged chord event, with candidates and readings', () => {
		expect(cache).toHaveLength(3);
		expect(cache.map((entry) => entry.eventIndex)).toEqual([1, 2, 3]);
		for (const entry of cache) {
			expect(entry.takeId).toBe(TAKE_ID);
			expect(entry.condition).toBe('di/plaque/relier/test-derive');
			expect(entry.sampleRate).toBe(SAMPLE_RATE);
			expect(entry.candidates.length).toBeGreaterThan(1);
			expect(entry.candidates.some((candidate) => candidate.kind === 'expected')).toBe(true);
			// The cached readings span several windows: the cache keeps the whole reading
			// sequence of the round, not only the variant's first finalization.
			expect(entry.readings.length).toBeGreaterThan(1);
			expect(entry.readings.every((reading) => reading.pooled.length > 0)).toBe(true);
		}
	});

	it('rebuilds the first-final outcomes of a fresh replay, strictly, at any variant', () => {
		// The default variant (the cache's own baseline scores) and a shifted profile, whose
		// scores the probe replay never computed: both must equal the fresh replay's outcomes
		// exactly — same relations, same finalizing windows, same causes.
		const variants: JudgeVariant[] = [
			DEFAULT_VARIANT,
			measuredVariant(
				DEFAULT_VARIANT.profile.map((h, i) => (i === 0 ? h * 0.71 : h)),
				DEFAULT_VARIANT.threshold,
				DEFAULT_VARIANT.margin
			)
		];
		for (const variant of variants) {
			const fromCache = evalOutcomes(cache, variant);
			const fresh = freshOutcomes(corpusDir, variant);
			expect(fresh.length, 'every chord event swept: 70 grid pairs each').toBe(3 * 70);
			expect(fromCache, `variant ${variant.id}`).toEqual(fresh);
		}
	});
});

describe('the per-policy cache (plan T7)', () => {
	/**
	 * The judge rejection policies change the pooled spectra (and, under `'per-frame'`, judge
	 * frames instead of a pool), so the selection's re-derivations ride a cache built under the
	 * policy itself. Each policy's cached outcomes must equal a fresh replay's — the T3 equality,
	 * replayed per policy and per first reading.
	 */
	for (const [name, options] of [
		['median', { pooling: 'median' as const }],
		['flatness', { pooling: 'flatness' as const }],
		['per-frame', { pooling: 'per-frame' as const }],
		['first reading 200', { firstReadingMs: 200 }],
		['per-frame at first reading 200', { pooling: 'per-frame' as const, firstReadingMs: 200 }],
		// The T8 members: the gate-then-median and gate-then-per-frame combinations, and the
		// per-frame aggregation option (the cache's re-judging must aggregate as the replay did).
		['flatness-median', { pooling: 'flatness-median' as const }],
		['flatness-per-frame', { pooling: 'flatness-per-frame' as const }],
		[
			'per-frame aggregated by max',
			{ pooling: 'per-frame' as const, aggregation: 'max' as const }
		],
		[
			'flatness-per-frame aggregated by max',
			{ pooling: 'flatness-per-frame' as const, aggregation: 'max' as const }
		]
	] as const) {
		it(`rebuilds the first-final outcomes of a fresh ${name} replay, strictly`, async () => {
			const corpusDir = buildCorpus();
			const policyCache = await buildCache(corpusDir, { click: 'subtract', profile: 'default', ...options });
			const fromCache = evalOutcomes(
				policyCache,
				DEFAULT_VARIANT,
				options.aggregation ? { aggregation: options.aggregation } : undefined
			);
			const fresh = freshOutcomes(corpusDir, DEFAULT_VARIANT, options);
			expect(fresh.length, 'every chord event swept: 70 grid pairs each').toBe(3 * 70);
			expect(fromCache).toEqual(fresh);
		});
	}

	it('keeps the per-frame frames once per window, each reading its own prefix', async () => {
		// Under 'per-frame' a reading judges the frames accumulated since the attack: readings
		// of one window share a prefix of the same frame stream. The cache keeps the stream once
		// per window and each reading's count — never a copy per reading.
		const corpusDir = buildCorpus();
		const policyCache = await buildCache(corpusDir, {
			click: 'subtract',
			profile: 'default',
			pooling: 'per-frame'
		});
		expect(policyCache.length).toBeGreaterThan(0);
		for (const entry of policyCache) {
			const byWindow = new Map<number, typeof entry.readings>();
			for (const reading of entry.readings) {
				const group = byWindow.get(reading.attack) ?? [];
				group.push(reading);
				byWindow.set(reading.attack, group);
			}
			for (const group of byWindow.values()) {
				const frames = group.find((reading) => reading.frames)?.frames;
				expect(frames, 'the window carries its frame stream').toBeDefined();
				const counts = group.map((reading) => reading.frameCount ?? -1);
				expect(counts.every((count) => count >= 0)).toBe(true);
				// Prefix property: non-decreasing counts, the last one the whole stream.
				for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
				expect(counts[counts.length - 1]).toBe(frames!.length);
			}
		}
	});
});

describe('the coordinate ascent', () => {
	it('improves a toy objective and reaches its peak', () => {
		// A unimodal objective whose peak [2, 0.5, 1, …] lies on the multiplicative grid of the
		// seed: the ascent must land on it exactly, never below its seed.
		const seed = Array.from({ length: 10 }, () => 1);
		const objective = (profile: readonly number[]): number =>
			-((profile[0] - 2) ** 2) - 4 * ((profile[1] - 0.5) ** 2);
		const result = derive({ seeds: [seed], scales: [0.5, 2], passes: 6, objective });
		expect(result.value).toBe(objective(result.profile));
		expect(result.history[0]).toBe(objective(seed));
		expect(result.history.at(-1)).toBeGreaterThanOrEqual(result.history[0]);
		expect(result.value).toBeCloseTo(0, 10);
		expect(result.profile[0]).toBe(2);
		expect(result.profile[1]).toBe(0.5);
		expect(result.profile.slice(2)).toEqual(Array.from({ length: 8 }, () => 1));
	});

	it('keeps the best of its seeds', () => {
		const objective = (profile: readonly number[]): number =>
			-((profile[0] - 0.25) ** 2) - ((profile[1] - 1) ** 2);
		const result = derive({
			seeds: [
				Array.from({ length: 10 }, () => 2), // h1 must come down by ×0.5 twice
				Array.from({ length: 10 }, () => 1)
			],
			scales: [0.5, 2],
			passes: 4,
			objective
		});
		expect(result.value).toBeCloseTo(0, 10);
		expect(result.profile[0]).toBeCloseTo(0.25);
		expect(result.profile[1]).toBe(1);
	});
});

describe('the cache horizon marker', () => {
	/**
	 * The same take as the cache's, with a longer wav: its last chord round stays open past the
	 * probe's 1000 ms wall (the segment runs to the wav's end), so its window is cut by the
	 * horizon there — the marker must say so, while the rounds the next event closes stay whole.
	 */
	function buildTailCorpus(): string {
		const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-derive-tail-'));
		const wav = new Float32Array(Math.round(4.3 * SAMPLE_RATE));
		const add = (midi: number[], atSec: number, durationS: number) => {
			const signal = synthChordSignal(midi, SAMPLE_RATE, { durationS });
			const from = Math.round(atSec * SAMPLE_RATE);
			for (let i = 0; i < signal.length && from + i < wav.length; i++) wav[from + i] += signal[i];
		};
		add([57], 0.4, 0.7);
		add(SHAPE.midi, 1.2, 0.7);
		add(SHAPE.midi, 2.0, 0.7);
		add(SHAPE.midi, 2.8, 0.85);
		writeWav(join(corpusDir, WAV_NAME), wav, SAMPLE_RATE);
		writeFileSync(
			join(corpusDir, JSON_NAME),
			JSON.stringify(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: TAKE_ID,
					script: 'relier',
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate: SAMPLE_RATE, builtInGain: 1 },
					guitar: 'test-derive',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: WAV_NAME,
					events: [rootEvent(0, 0.4), chordEvent(1, 1.2), chordEvent(2, 2.0), chordEvent(3, 2.8)]
				},
				null,
				'\t'
			)
		);
		return corpusDir;
	}

	it('marks the windows the probe cut at the 1000 ms horizon', async () => {
		const cache = await buildCache(buildTailCorpus(), { click: 'subtract', profile: 'default' });
		expect(cache.map((entry) => entry.eventIndex)).toEqual([1, 2, 3]);
		expect(cache.find((entry) => entry.eventIndex === 1)!.horizonCappedWindows).toBe(0);
		expect(cache.find((entry) => entry.eventIndex === 2)!.horizonCappedWindows).toBe(0);
		expect(
			cache.find((entry) => entry.eventIndex === 3)!.horizonCappedWindows,
			'the last round stays open past the horizon'
		).toBeGreaterThan(0);
	});
});

describe('the global operating point', () => {
	/** One judged outcome, at a sweep point and window the test names. */
	function outcome(
		relation: Outcome['relation'],
		condition: string,
		point: { threshold: number; margin: number },
		windowMs = 250
	): Outcome {
		return {
			condition,
			relation,
			windowMs,
			takeId: `${condition}-take`,
			eventIndex: 0,
			threshold: point.threshold,
			margin: point.margin,
			expectedBest: false
		};
	}

	const LOOSE = { threshold: 0, margin: 0 };
	const STRICT = { threshold: 0.5, margin: 0.05 };

	function pointOutcomes(
		condition: string,
		point: { threshold: number; margin: number },
		relations: Outcome['relation'][]
	): Outcome[] {
		return relations.map((relation) => outcome(relation, condition, point));
	}

	it('requires feasibility in every condition, even where the others are excellent', () => {
		// At the loose point condition a is near-perfect (1 % FAR) but condition b errs on 10 %
		// of its events: the loose point is disqualified for all, and the strict point —
		// feasible everywhere — wins although its worst TAR is far lower.
		const outcomes = [
			...pointOutcomes('a', LOOSE, [
				...Array.from({ length: 98 }, () => 'expected' as const),
				'other',
				'none'
			]),
			...pointOutcomes('b', LOOSE, [
				...Array.from({ length: 90 }, () => 'expected' as const),
				...Array.from({ length: 10 }, () => 'other' as const)
			]),
			...pointOutcomes('a', STRICT, [
				...Array.from({ length: 60 }, () => 'expected' as const),
				...Array.from({ length: 40 }, () => 'none' as const)
			]),
			...pointOutcomes('b', STRICT, [
				...Array.from({ length: 55 }, () => 'expected' as const),
				...Array.from({ length: 45 }, () => 'none' as const)
			])
		];
		expect(globalOperatingPoint(outcomes, 1000)).toEqual({
			threshold: STRICT.threshold,
			margin: STRICT.margin
		});
	});

	it('measures the window: outcomes finalized after it do not count', () => {
		// The same outcomes, all finalized at 300 ms: at window 250 nothing has finalized yet,
		// at 300 the strict point is the globally feasible one.
		const at300 = (relations: Outcome['relation'][], condition: string, point: { threshold: number; margin: number }) =>
			pointOutcomes(condition, point, relations).map((entry) => ({ ...entry, windowMs: 300 }));
		const outcomes = [
			...at300(Array.from({ length: 98 }, () => 'expected' as const).concat('none'), 'a', LOOSE),
			...at300(
				Array.from({ length: 90 }, () => 'expected' as const).concat(
					Array.from({ length: 10 }, () => 'other' as const)
				),
				'b',
				LOOSE
			),
			...at300(
				Array.from({ length: 60 }, () => 'expected' as const).concat(
					Array.from({ length: 40 }, () => 'none' as const)
				),
				'a',
				STRICT
			),
			...at300(
				Array.from({ length: 55 }, () => 'expected' as const).concat(
					Array.from({ length: 45 }, () => 'none' as const)
				),
				'b',
				STRICT
			)
		];
		expect(() => globalOperatingPoint(outcomes, 250)).toThrow(/no outcomes/);
		expect(globalOperatingPoint(outcomes, 300)).toEqual({
			threshold: STRICT.threshold,
			margin: STRICT.margin
		});
	});
});
