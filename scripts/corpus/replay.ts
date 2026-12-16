import type { ChordCandidate, ChordReport } from '../../src/lib/application/ports';
import { WebAudioAttackDetector } from '../../src/lib/infrastructure/audio/attacks';
import {
	NnlsChordVerifier,
	type PoolAggregation,
	type Pooling,
	type PooledReading
} from '../../src/lib/infrastructure/audio/chords/NnlsChordVerifier';
import { FakeFrameSource } from '../../src/lib/infrastructure/audio/chords/testing/frames';
import type { JudgeVariant } from '../../src/lib/infrastructure/audio/chords/variants';

/** The round opens a little before the beat: early strums still count. */
export const OPENS_BEFORE_BEAT_S = 0.2;

/** Options of a replay beyond its expectations and variants. */
export interface ReplayOptions {
	/**
	 * Gets each reading's peak-held spectrum as it is reported. The offline derivation (T3)
	 * collects them from a single replay per take — the spectrum cache — and re-judges them at
	 * any variant; absent, nothing is handed over and the replay behaves exactly as before.
	 */
	onPooled?: (reading: PooledReading) => void;
	/** How a window pools the spectra since its attack, as the verifier's `pooling` option. */
	pooling?: Pooling;
	/** The first reading's length in ms, as the verifier's `firstReadingMs` option. */
	firstReadingMs?: number;
	/**
	 * How a per-frame window's per-frame scores aggregate, as the verifier's `aggregation`
	 * option (plan T8): shared by `'per-frame'` and `'flatness-per-frame'`, `'median'` default.
	 */
	aggregation?: PoolAggregation;
}

/** What one round of a take listens for, at the times of the production engine. */
export interface ReplayExpectation {
	/** Audio time (s) the round opens at, in the samples' own timeline. */
	opensAt: number;
	/** Ids of the expected candidates: any of them is the right chord. */
	expected: readonly string[];
	candidates: readonly ChordCandidate[];
	style: 'strummed' | 'arpeggiated' | 'unknown';
}

/**
 * Replays a take's signal through the production attack detector and chord judge: the wiring of
 * `realChords.spec.ts`, round after round. Every expectation is posed at its `opensAt` and
 * withdrawn when the next one opens (or at the end); every `ChordReport` is collected, final or
 * not — the threshold sweep later reads every reading's scores and window again.
 *
 * Expectations must be ordered by `opensAt`; a window only hears the expectation open at its
 * attack.
 */
export function replay(
	samples: Float32Array,
	sampleRate: number,
	expectations: readonly ReplayExpectation[],
	variants: readonly JudgeVariant[],
	options?: ReplayOptions
): ChordReport[] {
	const source = new FakeFrameSource(sampleRate, samples);
	const verifier = new NnlsChordVerifier(source, new WebAudioAttackDetector(source), {
		variants,
		active: variants[0]?.id,
		pooling: options?.pooling,
		firstReadingMs: options?.firstReadingMs,
		aggregation: options?.aggregation,
		onPooled: options?.onPooled
	});
	const reports: ChordReport[] = [];
	verifier.onReport((report) => reports.push(report));
	expectations.forEach((expectation, i) => {
		verifier.expect({
			opensAt: expectation.opensAt,
			expected: [...expectation.expected],
			candidates: [...expectation.candidates],
			style: expectation.style
		});
		// The next round withdraws this one: its open windows give their final reading then.
		const next = expectations[i + 1];
		source.playUntil(next ? next.opensAt : undefined);
	});
	verifier.expect(null);
	return reports;
}
