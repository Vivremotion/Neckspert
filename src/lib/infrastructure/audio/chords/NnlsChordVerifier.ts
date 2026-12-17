import type {
	AttackDetectorPort,
	ChordExpectation,
	ChordReport,
	ChordVerifierPort,
	DiagnosticSink
} from '$lib/application/ports';
import type { AudioFrame, FrameSource } from '../input/WebAudioInput';
import {
	ARPEGGIO_NOTES_SPAN_MS,
	ARPEGGIO_SPAN_MS,
	ATTACK_NOTICE_S,
	FLATNESS_GATE,
	FIRST_READING_MS,
	JUDGE_EVERY_MS,
	LAST_READING_MS,
	NOTE_HI,
	NOTE_LO,
	NOTHING_FINAL_MS,
	SPECTRUM_KEEP_MAX_HZ,
	SPECTRUM_POINTS_MS,
	STABLE_READINGS,
	SPECTRUM_KEEP_MIN_HZ,
	STRUM_STRENGTH,
	fftSizeFor,
	hopSizeFor
} from './constants';
import { magnitudeSpectrum } from '../spectral/fft';
import { judgeFrames, judgeWindow, outOfRange } from './judge';
import { binHz, hannWindow, maxPool, medianPool, spectralFlatness } from './spectrum';
import { DEFAULT_VARIANT, type JudgeVariant } from './variants';

/** Spectrum of a window, as written to the diagnostic journal. */
export interface KeptSpectrum {
	fromHz: number;
	binHz: number;
	magnitudes: number[];
}

/**
 * A reading's spectrum(s), handed to the optional `onPooled` hook. The offline derivation
 * (harness, `scripts/corpus/derive.ts`) re-judges these spectra at any variant instead of
 * replaying the take per candidate profile; the hook is absent by default and then costs nothing.
 */
export interface PooledReading {
	/** Audio time (s) of the attack the reading's window opened at. */
	attack: number;
	/** The reading's span since the attack, ms — as on the report it accompanies. */
	windowMs: number;
	/**
	 * The window's peak-held spectrum (a copy; the window keeps pooling into its own). Under
	 * `'per-frame'` no single spectrum was judged — the frames were, one by one — so this is
	 * the window's max pool, labeled as such, and the frames judged are on `frames`.
	 */
	pooled: Float64Array;
	/**
	 * The window's frames whole (copies), when the policy is `'per-frame'` or
	 * `'flatness-per-frame'`: judging them one by one and aggregating the scores per candidate is
	 * what the reading decided on, and no single spectrum holds it. Absent under the policies
	 * that judge a pooled spectrum.
	 */
	frames?: readonly Float64Array[];
}

/** Significant digits kept for each journaled magnitude. */
const KEPT_DIGITS = 4;

/**
 * How a window pools the spectra since its attack into the spectrum it is judged on. `'max'` is
 * the spike's original; `'median'` the per-bin median; `'flatness'` the max over the frames
 * flatter than FLATNESS_GATE; `'flatness-median'` the per-bin median over those gated frames
 * (the gate drops the noisy frames FIRST, then the median pools the survivors); `'per-frame'`
 * judges each frame on its own — the production default, the retained rejection policy
 * (DECISION.md, piste B); `'flatness-per-frame'` the same per-frame judging over the gated
 * frames only.
 */
export type Pooling = 'max' | 'median' | 'flatness' | 'flatness-median' | 'per-frame' | 'flatness-per-frame';

/** How a per-frame window's per-frame scores aggregate (before the decision rule, as ever). */
export type PoolAggregation = 'median' | 'max';

/** A spectrum of the round, over the samples from `start` to `end` (audio s). */
interface TimedSpectrum {
	start: number;
	end: number;
	magnitudes: Float64Array;
}

/** One attack being listened to: the peak of each bin since it, and its readings so far. */
interface OpenWindow {
	attack: number;
	/** The pool of the spectra since the attack, under the verifier's pooling policy. */
	pooled: Float64Array | null;
	/**
	 * The spectra pooled so far, whole, when the policy needs them again (the median recomputes
	 * the pool from them, `'per-frame'` judges them one by one); empty under `'max'` and
	 * `'flatness'`, which pool a frame as it comes.
	 */
	frames: Float64Array[];
	/** Length of the next reading due, ms. */
	nextMs: number;
	/** The last reading's decision; undefined before the first one. */
	decided: string | null | undefined;
	/** How many readings in a row decided it. */
	sameCount: number;
	/**
	 * The per-frame score memos, one per variant id: the readings of the window judge prefixes
	 * of the same, only-accumulating frame stream, so each frame is fitted once and its scores
	 * reused by the later readings (judgeFrames' `frameScores`). Scoped to the window — the
	 * candidates and the sample rate are the window's own — and dies with it.
	 */
	frameScores: Map<string, Map<Float64Array, Record<string, number>>>;
}

/**
 * Chord verification by fitting harmonic combs (the spike's `nnls-abs` judge): after each attack
 * the attack sensor tells in a round, the peak-held spectrum since the attack is judged against
 * the expected candidates by every variant, from FIRST_READING_MS every JUDGE_EVERY_MS until a
 * reading is final. The sensor tells an attack up to ATTACK_NOTICE_S after it, so a window takes
 * a spectrum, and is read, only once no attack can still be told before that spectrum's end. A
 * new attack closes an earlier window that has outlived an arpeggio: a chord played again is read
 * on its own. Spectra are computed only while an expectation is set.
 */
export class NnlsChordVerifier implements ChordVerifierPort {
	private readonly variants: readonly JudgeVariant[];
	private readonly active: string;
	/** How a window pools the spectra since its attack into the spectrum it is judged on. */
	private readonly pooling: Pooling;
	/** How a per-frame window's per-frame scores aggregate (the `'median'` default). */
	private readonly aggregation: PoolAggregation;
	/** Length in ms of a window's first reading, ahead of FIRST_READING_MS when set earlier. */
	private readonly firstReadingMs: number;
	/** A reading that still recognizes nothing at this length is final (the NOTHING_FINAL_MS default). */
	private readonly nothingFinalMs: number;
	private readonly diagnostics: DiagnosticSink | undefined;
	private readonly onPooled?: (reading: PooledReading) => void;
	private readonly listeners = new Set<(report: ChordReport) => void>();
	private expectation: ChordExpectation | null = null;
	private windows: OpenWindow[] = [];
	/** The spectra of the round not taken by the windows yet: an attack may still come before. */
	private spectra: TimedSpectrum[] = [];
	private rate = 0;
	private fftSize = 0;
	private hopSize = 0;
	private window: Float64Array = new Float64Array(0);
	/** The last fftSize samples, oldest first, and how many samples arrived since the last spectrum. */
	private recent: Float64Array = new Float64Array(0);
	private sinceSpectrum = 0;
	private lastFrameEnd = 0;

	constructor(
		private readonly input: FrameSource,
		attacks: Pick<AttackDetectorPort, 'onAttack'>,
		options: {
			variants?: readonly JudgeVariant[];
			active?: string;
			/**
			 * How a window pools the spectra since its attack: `'per-frame'` judges each frame
			 * on its own — a candidate scores the median of its per-frame scores, silent
			 * frames (no energy over the bins the judge keeps) left out of it — and is the
			 * production default (the retained rejection policy, DECISION.md piste B);
			 * `'max'` keeps each bin's peak (the spike's original), `'median'` the per-bin
			 * median over the frames, `'flatness'` the max over the frames flatter than
			 * FLATNESS_GATE, `'flatness-median'` the per-bin median over those gated frames
			 * (gate first, then median), and `'flatness-per-frame'` the per-frame judging
			 * over the gated frames only. Every measured policy stays a callable option.
			 */
			pooling?: Pooling;
			/**
			 * How a per-frame window's per-frame scores aggregate into the record the decision
			 * rule reads (plan T8): `'median'` (the default, and the adopted aggregation) or
			 * `'max'` — accept if any single frame's score clears the bar. Shared by
			 * `'per-frame'` and `'flatness-per-frame'`; the gate sits before it, the
			 * aggregation switch after it, same as plain per-frame.
			 */
			aggregation?: PoolAggregation;
			/** The first reading's length in ms, earlier than FIRST_READING_MS when set so. */
			firstReadingMs?: number;
			/**
			 * A reading that still recognizes nothing at this length is final (plan T9, the
			 * author-approved additive option). Absent, NOTHING_FINAL_MS holds — the current
			 * behavior; the option only makes the constant tunable.
			 */
			nothingFinalMs?: number;
			/** Gets each expectation and each report whole, with its spectrum, when enabled. */
			diagnostics?: DiagnosticSink;
			/** Gets each reading's spectrum(s), when the offline derivation replays once. */
			onPooled?: (reading: PooledReading) => void;
		} = {}
	) {
		this.pooling = options.pooling ?? 'per-frame';
		this.aggregation = options.aggregation ?? 'median';
		this.firstReadingMs = options.firstReadingMs ?? FIRST_READING_MS;
		this.nothingFinalMs = options.nothingFinalMs ?? NOTHING_FINAL_MS;
		this.diagnostics = options.diagnostics;
		this.onPooled = options.onPooled;
		this.variants = options.variants ?? [DEFAULT_VARIANT];
		this.active = options.active ?? this.variants[0].id;
		if (!this.variants.some((v) => v.id === this.active)) {
			throw new RangeError(`No judge variant: ${this.active}`);
		}
		input.onFrame((frame) => this.onFrame(frame));
		attacks.onAttack(({ time, strength }) => this.onAttack(time, strength));
	}

	expect(expectation: ChordExpectation | null): void {
		this.flushWindows();
		this.spectra = [];
		this.expectation = expectation;
		if (this.diagnostics?.enabled) {
			this.diagnostics.event('chord.expectation', this.lastFrameEnd, expectation);
			// A candidate out of the judge's range scores 0 whatever sounds: said here, so that a
			// chord never recognized is never a mystery in the journal.
			const ids = expectation ? outOfRange(expectation.candidates) : [];
			if (ids.length > 0) {
				this.diagnostics.event('chord.out-of-range', this.lastFrameEnd, {
					ids,
					range: [NOTE_LO, NOTE_HI]
				});
			}
		}
	}

	onReport(callback: (report: ChordReport) => void): () => void {
		this.listeners.add(callback);
		return () => this.listeners.delete(callback);
	}

	private prepare(sampleRate: number): void {
		if (sampleRate === this.rate) return;
		this.rate = sampleRate;
		this.fftSize = fftSizeFor(sampleRate);
		this.hopSize = hopSizeFor(sampleRate);
		this.window = hannWindow(this.fftSize);
		this.recent = new Float64Array(this.fftSize);
		this.sinceSpectrum = 0;
	}

	private onFrame({ samples, frameTime }: AudioFrame): void {
		// The last samples are kept even between rounds: a round's first spectrum needs them.
		this.prepare(this.input.sampleRate);
		const n = samples.length;
		this.recent.copyWithin(0, n);
		this.recent.set(samples, this.fftSize - n);
		this.sinceSpectrum += n;
		this.lastFrameEnd = frameTime + n / this.rate;
		if (!this.expectation) return;

		if (this.sinceSpectrum >= this.hopSize) {
			this.sinceSpectrum = 0;
			const frame = new Float64Array(this.fftSize);
			for (let i = 0; i < this.fftSize; i++) frame[i] = this.recent[i] * this.window[i];
			this.spectra.push({
				start: this.lastFrameEnd - this.fftSize / this.rate,
				end: this.lastFrameEnd,
				magnitudes: magnitudeSpectrum(frame)
			});
		}

		// Every attack up to here has been told: what was heard before belongs to the windows open.
		const known = this.lastFrameEnd - ATTACK_NOTICE_S;
		const settled = this.spectra.filter((spectrum) => spectrum.end <= known);
		this.spectra = this.spectra.filter((spectrum) => spectrum.end > known);
		for (const w of this.windows) this.pool(w, settled, known);

		const done = new Set<OpenWindow>();
		for (const w of this.windows) {
			while (!done.has(w) && known >= w.attack + w.nextMs / 1000) {
				const windowMs = w.nextMs;
				// On the grid of JUDGE_EVERY_MS after the first reading: 250, 300, 400 … 2000.
				const next = (Math.floor(windowMs / JUDGE_EVERY_MS) + 1) * JUDGE_EVERY_MS;
				w.nextMs = Math.min(next, LAST_READING_MS);
				if (w.pooled && this.report(w, windowMs, windowMs >= LAST_READING_MS)) done.add(w);
				else if (windowMs >= LAST_READING_MS) done.add(w);
			}
		}
		this.windows = this.windows.filter((w) => !done.has(w));
	}

	/** An attack told by the attack sensor: a window opens at it, when it falls in the round. */
	private onAttack(attack: number, strength: number): void {
		if (!this.expectation || attack < this.expectation.opensAt) return;
		this.closeBefore(attack, strength);
		const w: OpenWindow = {
			attack,
			pooled: null,
			frames: [],
			nextMs: this.firstReadingMs,
			decided: undefined,
			sameCount: 0,
			frameScores: new Map()
		};
		this.windows.push(w);
	}

	/** A new attack at `attack`: the windows it closes give their final reading now. */
	private closeBefore(attack: number, strength: number): void {
		// Within the span, it may be an arpeggio whose notes have not all come: two of them can
		// already read as another shape. Known risk: a chord played again this soon is read with the
		// first, and a weak one (or a firm arpeggio note) within ARPEGGIO_NOTES_SPAN_MS likewise.
		const spanMs = strength >= STRUM_STRENGTH ? ARPEGGIO_SPAN_MS : ARPEGGIO_NOTES_SPAN_MS;
		this.windows = this.windows.filter((w) => {
			if ((attack - w.attack) * 1000 <= spanMs) return true;
			this.pool(w, this.spectra, attack);
			this.report(w, Math.round((attack - w.attack) * 1000), true);
			return false;
		});
	}

	/** The windows still open report what they heard, then are forgotten. */
	private flushWindows(): void {
		for (const w of this.windows) {
			this.pool(w, this.spectra, this.lastFrameEnd);
			this.report(w, Math.round((this.lastFrameEnd - w.attack) * 1000), true);
		}
		this.windows = [];
	}

	/** Judges the window at `windowMs`; true when the reading is final. */
	private report(w: OpenWindow, windowMs: number, last: boolean): boolean {
		const expectation = this.expectation;
		const pooled = w.pooled;
		if (!expectation || !pooled) return false;
		const journal = this.diagnostics?.enabled ? this.diagnostics : null;
		const started = journal ? performance.now() : 0;
		// Under the per-frame policies the frames are judged one by one and the scores aggregated
		// per candidate (median or max, before the decision rule reads them); the other policies
		// judge the pool. The reading's length goes along either way: the variant's threshold
		// resolves from it when it is a function of the window. The per-frame scores are
		// memoized per window and variant (the readings of one window judge prefixes of the
		// same frame stream — each frame is fitted once, not once per reading).
		const perFrame = this.pooling === 'per-frame' || this.pooling === 'flatness-per-frame';
		const variants = this.variants.map((variant) => {
			if (!perFrame)
				return judgeWindow(pooled, this.rate, expectation.candidates, variant, windowMs);
			let memo = w.frameScores.get(variant.id);
			if (!memo) w.frameScores.set(variant.id, (memo = new Map()));
			return judgeFrames(w.frames, this.rate, expectation.candidates, variant, {
				aggregation: this.aggregation,
				windowMs,
				frameScores: memo
			});
		});
		const judgeMs = journal ? performance.now() - started : 0;
		const decided = variants.find((v) => v.id === this.active)?.decided ?? null;
		this.onPooled?.({
			attack: w.attack,
			windowMs,
			pooled: new Float64Array(pooled),
			// Under the per-frame policies the frames were judged one by one, so they go along (the
			// max pool `pooled` carries is the kept frames', labeled as such for the journal).
			...(perFrame ? { frames: w.frames.map((frame) => new Float64Array(frame)) } : {})
		});
		w.sameCount = decided !== null && decided === w.decided ? w.sameCount + 1 : 1;
		w.decided = decided;
		const final =
			last ||
			(decided !== null && expectation.expected.includes(decided)) ||
			(decided !== null && w.sameCount >= STABLE_READINGS) ||
			(decided === null && windowMs >= this.nothingFinalMs);
		const report: ChordReport = { time: w.attack, windowMs, decided, final, variants };
		const spectrum =
			final || SPECTRUM_POINTS_MS.includes(windowMs) ? { spectrum: this.keptSpectrum(pooled) } : {};
		journal?.event('chord.report', report.time, {
			...report,
			judgeMs,
			// What the journaled `spectrum` is a pool of — under the per-frame policies no single
			// spectrum was judged (the frames were, one by one): the spectrum here is the
			// un-judged max pool over the kept frames, said so a developer fitting it knows.
			pooling: this.pooling,
			aggregation: this.aggregation,
			...spectrum
		});
		this.listeners.forEach((listener) => listener(report));
		return final;
	}

	private keptSpectrum(pooled: Float64Array): KeptSpectrum {
		const width = binHz(this.rate, this.fftSize);
		const from = Math.max(0, Math.floor(SPECTRUM_KEEP_MIN_HZ / width));
		const to = Math.min(pooled.length, Math.floor(SPECTRUM_KEEP_MAX_HZ / width) + 1);
		const magnitudes = Array.from(pooled.subarray(from, to), (v) =>
			Number(v.toPrecision(KEPT_DIGITS))
		);
		return { fromHz: from * width, binHz: width, magnitudes };
	}

	/** Takes into the window the spectra heard after its attack and ending by `until`. */
	private pool(w: OpenWindow, spectra: readonly TimedSpectrum[], until: number): void {
		for (const spectrum of spectra) {
			if (spectrum.start < w.attack || spectrum.end > until) continue;
			if (this.pooling === 'median' || this.pooling === 'flatness-median') {
				// The pool is the per-bin median over the frames kept so far: a transient louder
				// than the tenue in every bin is minority and drops out. 'flatness-median' gates
				// first — a frame flatter than FLATNESS_GATE is broadband noise, a transient:
				// dropped BEFORE the median ever sees it, so a transient holding the majority of
				// a reading's frames cannot become the median either.
				if (this.pooling === 'flatness-median') {
					if (spectralFlatness(spectrum.magnitudes, this.rate) > FLATNESS_GATE) continue;
				}
				w.frames.push(spectrum.magnitudes);
				w.pooled = medianPool(w.frames);
				continue;
			}
			if (this.pooling === 'per-frame' || this.pooling === 'flatness-per-frame') {
				// The window keeps the frames the per-frame judging reads — under
				// 'flatness-per-frame' only the ones the gate lets through (the gate sits before
				// the judging; the aggregation switch sits after it, same as plain per-frame).
				// The max pool still accumulates over the kept frames, for the journal and
				// `onPooled` to carry a spectrum of the usual shape, and as the marker that the
				// window has something to read.
				if (
					this.pooling === 'flatness-per-frame' &&
					spectralFlatness(spectrum.magnitudes, this.rate) > FLATNESS_GATE
				) {
					continue;
				}
				w.frames.push(spectrum.magnitudes);
			}
			if (
				this.pooling === 'flatness' &&
				spectralFlatness(spectrum.magnitudes, this.rate) > FLATNESS_GATE
			) {
				// A frame flatter than the gate is broadband noise — a transient: left out, the
				// max pools only the tenues.
				continue;
			}
			if (!w.pooled) w.pooled = new Float64Array(spectrum.magnitudes);
			else maxPool(w.pooled, spectrum.magnitudes);
		}
	}
}
