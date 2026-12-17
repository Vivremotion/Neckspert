import { describe, expect, it } from 'vitest';
import type { ChordExpectation, ChordReport } from '$lib/application/ports';
import { FakeAttackDetector, FakeDiagnosticSink } from '$lib/testing/fakes';
import { WebAudioAttackDetector } from '../attacks';
import {
	ARPEGGIO_SPAN_MS,
	ATTACK_NOTICE_S,
	NOTE_HI,
	NOTE_LO,
	SPECTRUM_KEEP_MAX_HZ,
	SPECTRUM_KEEP_MIN_HZ
} from './constants';
import { NnlsChordVerifier, type Pooling, type PooledReading } from './NnlsChordVerifier';
import { judgeFrames, judgeWindow, maxScoresOf, medianScoresOf, silentToJudge } from './judge';
import { DEFAULT_VARIANT } from './variants';
import { FakeFrameSource } from './testing/frames';
import { dCandidates, synthChordSignal } from './testing/synthChord';

const D_232 = [57, 62, 66];
const D_775 = [62, 66, 69];

/** The verifier on a source, with the attacks the attack sensor hears on it, as in the app. */
function verifierOn(source: FakeFrameSource, options = {}) {
	return new NnlsChordVerifier(source, new WebAudioAttackDetector(source), options);
}

/** A signal's samples scaled by `gain`, in decibels. */
function louder(signal: Float32Array, db: number): Float32Array {
	return signal.map((v) => v * 10 ** (db / 20));
}

/** Two chords struck one after the other, the first damped when the second comes. */
function twoChords(
	first: number[],
	firstAt: number,
	second: number[],
	secondAt: number,
	{ ringing = false } = {}
) {
	const sampleRate = 48000;
	const a = synthChordSignal(first, sampleRate, { durationS: 3.6, attackS: firstAt });
	const b = synthChordSignal(second, sampleRate, { durationS: 3.6, attackS: secondAt });
	const damped = ringing ? Infinity : Math.floor(secondAt * sampleRate);
	const signal = b.map((v, i) => v + (i < damped ? a[i] : 0));
	const source = new FakeFrameSource(sampleRate, signal);
	const verifier = verifierOn(source);
	const reports: ChordReport[] = [];
	verifier.onReport((report) => reports.push(report));
	return { source, verifier, reports };
}

function expectation(opensAt: number, expected: readonly string[] = ['2,3,2']): ChordExpectation {
	return { opensAt, expected, candidates: dCandidates(), style: 'strummed' };
}

function setup(sampleRate = 48000, midis: number[] = D_232, options = {}) {
	const signal = synthChordSignal(midis, sampleRate, { durationS: 3.6, attackS: 1.0 });
	const source = new FakeFrameSource(sampleRate, signal);
	const verifier = verifierOn(source, options);
	const reports: ChordReport[] = [];
	verifier.onReport((report) => reports.push(report));
	return { source, verifier, reports };
}

/** A chord, plus 20 ms of loud broadband noise just after its attack: the pick's transient. */
function chordWithTransient(): Float32Array {
	const sampleRate = 48000;
	const signal = synthChordSignal(D_232, sampleRate, { durationS: 3.6, attackS: 1.0 });
	let state = 99;
	for (let i = Math.floor(1.05 * sampleRate); i < Math.floor(1.07 * sampleRate); i++) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		signal[i] += ((state / 2 ** 32) * 2 - 1) * 1.0;
	}
	return signal;
}

/**
 * Reads a signal under `pooling` (and, optionally, a per-frame aggregation): one attack, told as
 * the sensor does, and every reading's pooled spectrum(s). The expected candidate is a wrong
 * one unless `expected` says otherwise, so the readings go on past the transient and the last
 * pooled spectrum holds the whole tenue.
 */
function readingsUnder(
	signal: Float32Array,
	pooling: Pooling,
	options: { aggregation?: 'median' | 'max'; expected?: readonly string[] } = {}
) {
	const source = new FakeFrameSource(48000, signal);
	const attacks = new FakeAttackDetector();
	const pooleds: PooledReading[] = [];
	const verifier = new NnlsChordVerifier(source, attacks, {
		pooling,
		...(options.aggregation ? { aggregation: options.aggregation } : {}),
		onPooled: (reading) => pooleds.push(reading)
	});
	const reports: ChordReport[] = [];
	verifier.onReport((report) => reports.push(report));
	verifier.expect(expectation(0.9, options.expected ?? ['0,1,0']));
	source.playUntil(1.0 + ATTACK_NOTICE_S);
	attacks.emit({ time: 1.003, strength: 1 });
	source.playUntil();
	return { pooleds, reports };
}

/**
 * A chord, plus ~190 ms of loud broadband noise right after its attack: a transient that holds
 * the MAJORITY of the first reading's frames — the case the plain median cannot repair (the
 * transient's frames are the median) but the flatness gate drops first.
 */
function chordWithMajorityTransient(): Float32Array {
	const sampleRate = 48000;
	const signal = synthChordSignal(D_232, sampleRate, { durationS: 3.6, attackS: 1.0 });
	let state = 99;
	for (let i = Math.floor(1.003 * sampleRate); i < Math.floor(1.193 * sampleRate); i++) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		signal[i] += ((state / 2 ** 32) * 2 - 1) * 2.0;
	}
	return signal;
}

/** D 2-3-2 plucked low to high, `spacingS` apart, each note louder so each sets off an onset. */
function arpeggioSignal(spacingS: number): Float32Array {
	const sampleRate = 48000;
	const signal = new Float32Array(sampleRate * 3.6);
	D_232.forEach((midi, i) => {
		const note = synthChordSignal([midi], sampleRate, {
			durationS: 3.6,
			attackS: 1.0 + i * spacingS
		});
		const gain = [1, 1.8, 3.2][i];
		for (let j = 0; j < signal.length; j++) signal[j] += note[j] * gain;
	});
	return signal;
}

/**
 * Reads the transient chord under `pooling`: one attack, told as the sensor does, and every
 * reading's pooled spectrum. The expected candidate is a wrong one, so the readings go on past
 * the transient and the last pooled spectrum holds the whole tenue.
 */
function pooledOf(pooling: 'max' | 'median' | 'flatness') {
	const source = new FakeFrameSource(48000, chordWithTransient());
	const attacks = new FakeAttackDetector();
	const pooleds: PooledReading[] = [];
	const verifier = new NnlsChordVerifier(source, attacks, {
		pooling,
		onPooled: (reading) => pooleds.push(reading)
	});
	const reports: ChordReport[] = [];
	verifier.onReport((report) => reports.push(report));
	verifier.expect(expectation(0.9, ['0,1,0']));
	source.playUntil(1.0 + ATTACK_NOTICE_S);
	attacks.emit({ time: 1.003, strength: 1 });
	source.playUntil();
	return { pooleds, reports };
}

describe('NnlsChordVerifier', () => {
	it('reads from each attack the attack sensor tells, timed as told', () => {
		const signal = synthChordSignal(D_232, 48000, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(48000, signal);
		const attacks = new FakeAttackDetector();
		const verifier = new NnlsChordVerifier(source, attacks);
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		// Told late, as the sensor does: it knows an attack once the sound after it is heard.
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		expect(reports.map((r) => [r.time, r.windowMs, r.final, r.decided])).toEqual([
			[1.003, 200, true, '2,3,2']
		]);
	});

	it('takes no attack from anything but the attack sensor', () => {
		const signal = synthChordSignal(D_232, 48000, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(48000, signal);
		const verifier = new NnlsChordVerifier(source, new FakeAttackDetector());
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		source.playUntil();
		expect(reports).toEqual([]);
	});

	it('reads a strum only once no later attack can still be told inside its window', () => {
		const signal = synthChordSignal(D_232, 48000, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(48000, signal);
		const attacks = new FakeAttackDetector();
		const verifier = new NnlsChordVerifier(source, attacks);
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		source.playUntil(1.1);
		attacks.emit({ time: 1.0, strength: 1 });
		source.playUntil(1.0 + 0.2 + ATTACK_NOTICE_S - 0.02);
		expect(reports).toEqual([]);
		source.playUntil(1.0 + 0.2 + ATTACK_NOTICE_S + 0.02);
		expect(reports.map((r) => r.windowMs)).toEqual([200]);
	});

	for (const db of [-10, -20]) {
		it(`reads a chord played ${-db} dB softer`, () => {
			const signal = louder(synthChordSignal(D_232, 48000, { durationS: 3.6, attackS: 1.0 }), db);
			const source = new FakeFrameSource(48000, signal);
			const verifier = verifierOn(source);
			const reports: ChordReport[] = [];
			verifier.onReport((report) => reports.push(report));
			verifier.expect(expectation(0.9));
			source.playUntil();
			expect(reports.filter((r) => r.final).map((r) => r.decided)).toEqual(['2,3,2']);
			expect(Math.abs(reports[0].time - 1.0)).toBeLessThan(0.015);
		});
	}

	it('reads a chord struck while the one before still rings', () => {
		const { source, verifier, reports } = twoChords(D_775, 1.0, D_232, 1.75, { ringing: true });
		verifier.expect(expectation(0.9));
		source.playUntil(1.5);
		verifier.expect(expectation(1.5));
		source.playUntil();
		const second = reports.filter((r) => r.time >= 1.5 && r.final);
		expect(second.map((r) => r.decided)).toEqual(['2,3,2']);
		expect(Math.abs(second[0].time - 1.75)).toBeLessThan(0.015);
	});

	it('reads a strummed chord from 200 ms on and stops once it is final', () => {
		const { source, verifier, reports } = setup();
		verifier.expect(expectation(0.9));
		source.playUntil();
		expect(reports.map((r) => [r.windowMs, r.final, r.decided])).toEqual([[200, true, '2,3,2']]);
		expect(Math.abs(reports[0].time - 1.0)).toBeLessThan(0.015);
		expect(reports.every((r) => !('spectrum' in r))).toBe(true);
	});

	it('ends with the reading that holds the same wrong shape three times in a row', () => {
		const { source, verifier, reports } = setup();
		verifier.expect(expectation(0.9, ['0,1,0']));
		source.playUntil();
		expect(reports.map((r) => [r.windowMs, r.final, r.decided])).toEqual([
			[200, false, '2,3,2'],
			[300, false, '2,3,2'],
			[400, true, '2,3,2']
		]);
	});

	it('ends at 1 s a reading that recognizes nothing', () => {
		const { source, verifier, reports } = setup(48000, [60, 64, 67]);
		verifier.expect(expectation(0.9));
		source.playUntil();
		expect(reports.every((r) => r.decided === null)).toBe(true);
		expect(reports.map((r) => r.windowMs)).toEqual([200, 300, 400, 500, 600, 700, 800, 900, 1000]);
		expect(reports.map((r) => r.final)).toEqual([...Array(8).fill(false), true]);
	});

	it('reads a chord played after a wrong one on its own', () => {
		const { source, verifier, reports } = twoChords(D_775, 1.0, D_232, 1.8);
		verifier.expect(expectation(0.9));
		source.playUntil();
		// The synthetic strum may set off a second onset within the first chord: only the first
		// attack and the one at 1.8 s matter.
		const first = Math.min(...reports.map((r) => r.time));
		const second = reports.find((r) => Math.abs(r.time - 1.8) < 0.015)?.time;
		const finalOf = (time: number | undefined) => reports.find((r) => r.time === time && r.final);
		expect(Math.abs(first - 1.0)).toBeLessThan(0.015);
		expect(finalOf(first)?.decided).toBe('7,7,5');
		expect(finalOf(second)?.decided).toBe('2,3,2');
	});

	it('reads a right chord apart from an unrecognized one before it', () => {
		const at = 1.6;
		const { source, verifier, reports } = twoChords([60, 64, 67], 1.0, D_232, at);
		verifier.expect(expectation(0.9));
		source.playUntil();
		const first = Math.min(...reports.map((r) => r.time));
		const second = reports.find((r) => Math.abs(r.time - at) < 0.015)?.time;
		expect(Math.abs(first - 1.0)).toBeLessThan(0.015);
		expect(reports.filter((r) => r.time === first).every((r) => r.decided !== '2,3,2')).toBe(true);
		expect(reports.find((r) => r.time === second && r.final)?.decided).toBe('2,3,2');
	});

	/** D 2-3-2 plucked low to high, each note louder so that each one sets off an onset. */
	function arpeggio(spacingS: number) {
		const sampleRate = 48000;
		const signal = new Float32Array(sampleRate * 3.6);
		D_232.forEach((midi, i) => {
			const note = synthChordSignal([midi], sampleRate, {
				durationS: 3.6,
				attackS: 1.0 + i * spacingS
			});
			const gain = [1, 1.8, 3.2][i];
			for (let j = 0; j < signal.length; j++) signal[j] += note[j] * gain;
		});
		const source = new FakeFrameSource(sampleRate, signal);
		const verifier = verifierOn(source);
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		source.playUntil();
		return reports;
	}

	for (const spacingS of [0.13, 0.2]) {
		it(`does not cut an arpeggio of notes ${spacingS * 1000} ms apart`, () => {
			const reports = arpeggio(spacingS);
			const first = Math.min(...reports.map((r) => r.time));
			const firstFinal = reports.filter((r) => r.time === first && r.final);
			expect(Math.abs(first - 1.0)).toBeLessThan(0.015);
			expect(firstFinal).toHaveLength(1);
			// Not cut: the first window runs its whole grid to the nothing-final reading at
			// 1000 ms (a cut by a later attack would finalize it before). Under the adopted
			// per-frame@200 · (a) · 0.4/0.1 the partial-chord frames never clear the bar
			// (DECISION.md), so the window's final decision is null.
			expect(firstFinal[0].windowMs).toBe(1000);
			expect(firstFinal[0].decided).toBeNull();
		});
	}

	it('marks final a report cut by the next expectation', () => {
		const { source, verifier, reports } = setup();
		verifier.expect(expectation(0.9, ['0,1,0']));
		// Past the first reading (1.25 s, read once no attack can be told before it), not the next.
		source.playUntil(1.43);
		verifier.expect(expectation(1.43, ['0,1,0']));
		expect(reports.map((r) => r.final)).toEqual([false, true]);
	});

	it('reports nothing without an attack', () => {
		const signal = new Float32Array(48000 * 3);
		const source = new FakeFrameSource(48000, signal);
		const verifier = verifierOn(source);
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.5));
		source.playUntil();
		expect(reports).toHaveLength(0);
	});

	it('cuts the window when the next expectation comes', () => {
		const { source, verifier, reports } = setup();
		verifier.expect(expectation(0.9, ['0,1,0']));
		source.playUntil(1.3);
		verifier.expect(expectation(1.3, ['0,1,0']));
		source.playUntil(1.31);
		const cut = reports.length;
		source.playUntil();
		const last = reports[cut - 1];
		expect(last.windowMs).toBeGreaterThan(280);
		expect(last.windowMs).toBeLessThan(320);
		expect(reports).toHaveLength(cut);
	});

	it('does not take a chord still ringing for an attack', () => {
		const { source, verifier, reports } = setup();
		source.playUntil(1.5);
		verifier.expect(expectation(1.4));
		source.playUntil();
		expect(reports).toHaveLength(0);
	});

	it('stops reporting once told there is nothing to listen for', () => {
		const { source, verifier, reports } = setup();
		verifier.expect(expectation(0.9));
		source.playUntil(1.1);
		verifier.expect(null);
		source.playUntil();
		expect(reports).toHaveLength(0);
	});

	it('works at 44.1 kHz', () => {
		const { source, verifier, reports } = setup(44100);
		verifier.expect(expectation(0.9));
		source.playUntil();
		expect(reports.at(-1)?.decided).toBe('2,3,2');
	});

	it('runs every variant and lets the active one decide', () => {
		const strict = { ...DEFAULT_VARIANT, id: 'strict', threshold: 0.99 };
		const { source, verifier, reports } = setup(48000, D_232, {
			variants: [DEFAULT_VARIANT, strict],
			active: 'strict'
		});
		verifier.expect(expectation(0.9));
		source.playUntil();
		const last = reports.at(-1);
		expect(last?.variants.map((v) => v.id)).toEqual(['default', 'strict']);
		expect(last?.variants[0].decided).toBe('2,3,2');
		expect(last?.decided).toBeNull();
	});

	describe('pooling policies behind options', () => {
		// Bins between the D3 (146.8 Hz) and A3 (220 Hz) partials: only noise and leakage there,
		// so a broadband transient dominates them and a clean tenue leaves them tiny.
		const NOISE_BINS = [31, 32];

		it("pools by the per-bin median: the transient's minority frames drop out", () => {
			const max = pooledOf('max');
			const median = pooledOf('median');
			const pooledMax = max.pooleds.at(-1)!.pooled;
			const pooledMedian = median.pooleds.at(-1)!.pooled;
			for (const bin of NOISE_BINS) {
				expect(pooledMedian[bin]).toBeLessThan(pooledMax[bin] / 5);
			}
			// The tenue itself survives the median: the chord still reads, wrong shape and all.
			expect(median.reports.at(-1)?.decided).toBe('2,3,2');
		});

		it('gates the frames flatter than FLATNESS_GATE out, then pools the max', () => {
			const max = pooledOf('max');
			const flatness = pooledOf('flatness');
			const pooledMax = max.pooleds.at(-1)!.pooled;
			const pooledFlat = flatness.pooleds.at(-1)!.pooled;
			for (const bin of NOISE_BINS) {
				expect(pooledFlat[bin]).toBeLessThan(pooledMax[bin] / 5);
			}
			expect(flatness.reports.at(-1)?.decided).toBe('2,3,2');
		});

		it("'flatness-median' gates the transient frames out FIRST, then medians the survivors", () => {
			// A transient holding the MAJORITY of the first readings' frames is the case the plain
			// median cannot repair — its frames ARE the median — while the gate drops them before
			// the median ever sees them: the gated pool never rises above the tenue's leakage in
			// the noise bins, and the chord reads as soon as surviving frames exist.
			const signal = chordWithMajorityTransient();
			const median = readingsUnder(signal, 'median');
			const flatMedian = readingsUnder(signal, 'flatness-median');
			// The plain median: the transient's level sits IN the pool, nothing decides while it
			// holds the majority.
			const pooledMedianFirst = median.pooleds.find((p) => p.windowMs === 200)!.pooled;
			for (const bin of NOISE_BINS) {
				expect(pooledMedianFirst[bin]).toBeGreaterThan(5);
			}
			expect(median.reports.filter((r) => r.windowMs <= 400).every((r) => r.decided === null)).toBe(true);
			// The gate-then-median: the transient's frames never enter the pool, so its first
			// pool exists only once the tenue's frames arrive — at the 400 ms reading.
			const firstFlat = flatMedian.pooleds[0];
			expect(firstFlat.windowMs).toBe(400);
			for (const bin of NOISE_BINS) {
				expect(firstFlat.pooled[bin]).toBeLessThan(pooledMedianFirst[bin] / 5);
			}
			expect(flatMedian.reports.find((r) => r.final)?.decided).toBe('2,3,2');
		});

		it("'flatness-per-frame' gates the transient frames out, then judges the survivors per frame", () => {
			// Same majority transient: plain per-frame judges the transient's frames one by one
			// (majority — nothing decides while they hold), the gate drops them first and the
			// survivors decide the true chord as soon as they exist.
			const signal = chordWithMajorityTransient();
			const perFrame = readingsUnder(signal, 'per-frame', { expected: ['2,3,2'] });
			const flatPerFrame = readingsUnder(signal, 'flatness-per-frame', { expected: ['2,3,2'] });
			expect(
				perFrame.reports.filter((r) => r.windowMs <= 400).every((r) => r.decided === null)
			).toBe(true);
			const firstFlat = flatPerFrame.pooleds[0];
			expect(firstFlat.windowMs).toBe(400);
			// At the same reading the gated policy has judged fewer frames: the transient's are
			// out (here at the flat policy's first reading, the plain policy still carries them).
			const perFrameSame = perFrame.pooleds.find((p) => p.windowMs === firstFlat.windowMs)!;
			expect(firstFlat.frames!.length).toBeLessThan(perFrameSame.frames!.length);
			expect(flatPerFrame.reports.find((r) => r.final)?.decided).toBe('2,3,2');
		});
	});

	describe("the 'per-frame' policy", () => {
		/** A chord, plus 60 ms of loud broadband noise just after its attack: the pick's transient. */
		function chordWithHeavyTransient(): Float32Array {
			const sampleRate = 48000;
			const signal = synthChordSignal(D_232, sampleRate, { durationS: 3.6, attackS: 1.0 });
			let state = 99;
			for (let i = Math.floor(1.05 * sampleRate); i < Math.floor(1.11 * sampleRate); i++) {
				state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
				signal[i] += ((state / 2 ** 32) * 2 - 1) * 2.0;
			}
			return signal;
		}

		/**
		 * Reads the heavy-transient chord under `pooling`: one attack, told as the sensor does, and
		 * every reading's spectrum(s) as handed to `onPooled`. The expected candidate is the true
		 * one, so a policy that keeps the transient out of the fit decides it at once.
		 */
		function readingsOf(pooling: 'max' | 'per-frame') {
			const source = new FakeFrameSource(48000, chordWithHeavyTransient());
			const attacks = new FakeAttackDetector();
			const pooleds: PooledReading[] = [];
			const verifier = new NnlsChordVerifier(source, attacks, {
				pooling,
				onPooled: (reading) => pooleds.push(reading)
			});
			const reports: ChordReport[] = [];
			verifier.onReport((report) => reports.push(report));
			verifier.expect(expectation(0.9, ['2,3,2']));
			source.playUntil(1.0 + ATTACK_NOTICE_S);
			attacks.emit({ time: 1.003, strength: 1 });
			source.playUntil();
			return { pooleds, reports };
		}

		it('judges each frame and decides the expected chord where the pooled max keeps the transient', () => {
			// The transient spans 60 of the first reading's frames: minority frames, but every bin
			// they touch sits at the transient's level in the max pool, and the fit finds nothing.
			const max = readingsOf('max');
			expect(max.reports.map((r) => [r.windowMs, r.final, r.decided])).toEqual([
				[200, false, null],
				[300, false, null],
				[400, false, null],
				[500, false, null],
				[600, false, null],
				[700, false, null],
				[800, false, null],
				[900, false, null],
				[1000, true, null]
			]);
			// Judged per frame, the transient's frames are minority: the median reads the tenue —
			// not at 200 ms (the first window holds the transient's single frame), from 300 ms on.
			const perFrame = readingsOf('per-frame');
			expect(perFrame.reports).toEqual([
				expect.objectContaining({ windowMs: 200, final: false, decided: null }),
				expect.objectContaining({ windowMs: 300, final: true, decided: '2,3,2' })
			]);
		});

		it('aggregates the exact median of the per-frame scores', () => {
			const { pooleds, reports } = readingsOf('per-frame');
			const reading = pooleds.find((p) => p.windowMs === 300)!;
			const report = reports.find((r) => r.windowMs === 300)!;
			const frames = reading.frames!;
			expect(frames.length).toBeGreaterThan(1);
			// The reported scores are the per-candidate median over the frames judged one by one.
			const perCandidate: Record<string, number[]> = {};
			for (const scores of frames.map(
				(frame) => judgeWindow(frame, 48000, dCandidates(), DEFAULT_VARIANT).scores
			)) {
				for (const [id, score] of Object.entries(scores)) {
					(perCandidate[id] ??= []).push(score);
				}
			}
			const expectedScores = Object.fromEntries(
				Object.entries(perCandidate).map(([id, values]) => {
					const sorted = [...values].sort((a, b) => a - b);
					const mid = sorted.length >> 1;
					const median =
						sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
				// The judge keeps its scores to 4 decimals; the median of two of them can land on a
				// half, kept as the rule keeps a score: rounded there.
					return [id, Math.round(median * 10000) / 10000];
				})
			);
			expect(report.variants[0].scores).toEqual(expectedScores);
			// And that median is what decided, not the max pool `onPooled` exposes for the journal.
			const judged = judgeFrames(frames, 48000, dCandidates(), DEFAULT_VARIANT);
			expect(judged.decided).toBe('2,3,2');
			expect(report.variants[0].decided).toBe(judged.decided);
			expect(judgeWindow(reading.pooled, 48000, dCandidates(), DEFAULT_VARIANT).decided).toBeNull();
		});

		it('leaves a silent frame out of the median', () => {
			const { pooleds } = readingsOf('per-frame');
			const frames = pooleds.find((p) => p.windowMs === 300)!.frames!;
			const withSilent = [...frames.slice(0, 3), new Float64Array(frames[0].length), ...frames.slice(3)];
			const without = judgeFrames(frames, 48000, dCandidates(), DEFAULT_VARIANT);
			const judged = judgeFrames(withSilent, 48000, dCandidates(), DEFAULT_VARIANT);
			expect(judged.scores).toEqual(without.scores);
			expect(judged.decided).toBe(without.decided);
		});

		it('decides nothing on a window of only silent frames, without NaN', () => {
			const { pooleds } = readingsOf('per-frame');
			const length = pooleds.find((p) => p.windowMs === 300)!.frames![0].length;
			const judged = judgeFrames(
				[new Float64Array(length), new Float64Array(length)],
				48000,
				dCandidates(),
				DEFAULT_VARIANT
			);
			expect(judged.decided).toBeNull();
			expect(Object.values(judged.scores).some((score) => Number.isNaN(score))).toBe(false);
		});

		it('judges a single-frame window as that frame, no NaN', () => {
			const { pooleds } = readingsOf('per-frame');
			const frame = pooleds.find((p) => p.windowMs === 300)!.frames![0];
			const single = judgeFrames([frame], 48000, dCandidates(), DEFAULT_VARIANT);
			const direct = judgeWindow(frame, 48000, dCandidates(), DEFAULT_VARIANT);
			expect(single.scores).toEqual(direct.scores);
			expect(single.decided).toBe(direct.decided);
			const silent = judgeFrames([new Float64Array(frame.length)], 48000, dCandidates(), DEFAULT_VARIANT);
			expect(silent.decided).toBeNull();
			expect(Object.values(silent.scores).some((score) => Number.isNaN(score))).toBe(false);
		});

		it('medians the per-frame scores on a case computable by hand', () => {
			expect(medianScoresOf([{ a: 0.1, b: 0.9 }, { a: 0.5, b: 0.5 }, { a: 0.3, b: 0.7 }])).toEqual({
				a: 0.3,
				b: 0.7
			});
			// Even count: the mean of the two middles.
			expect(medianScoresOf([{ a: 0.2 }, { a: 0.5 }])).toEqual({ a: 0.35 });
			// A single frame: the median is that frame.
			expect(medianScoresOf([{ a: 0.42 }])).toEqual({ a: 0.42 });
			// No usable frame: an empty score record, nothing to decide on.
			expect(medianScoresOf([])).toEqual({});
		});

		it("aggregation 'max' keeps the best frame's score per candidate, computable by hand", () => {
			expect(maxScoresOf([{ a: 0.1, b: 0.9 }, { a: 0.5, b: 0.5 }, { a: 0.3, b: 0.7 }])).toEqual({
				a: 0.5,
				b: 0.9
			});
			// A single frame: the max is that frame.
			expect(maxScoresOf([{ a: 0.42 }])).toEqual({ a: 0.42 });
			// No usable frame: an empty score record, nothing to decide on.
			expect(maxScoresOf([])).toEqual({});
		});

		it("judgeFrames aggregates by median by default and by max when asked, on the same frames", () => {
			const { pooleds } = readingsOf('per-frame');
			const frames = pooleds.find((p) => p.windowMs === 300)!.frames!;
			const perFrameScores = frames.map(
				(frame) => judgeWindow(frame, 48000, dCandidates(), DEFAULT_VARIANT).scores
			);
			const maxed = judgeFrames(frames, 48000, dCandidates(), DEFAULT_VARIANT, {
				aggregation: 'max'
			});
			const expected = maxScoresOf(perFrameScores);
			expect(maxed.scores).toEqual(expected);
			// The median stays the default: dropping the option reads exactly as before.
			expect(judgeFrames(frames, 48000, dCandidates(), DEFAULT_VARIANT).scores).toEqual(
				medianScoresOf(perFrameScores)
			);
		});

		it('memoizes the per-frame scores across the readings of one window', () => {
			// Two consecutive readings of one window: the later reads a strict superset of the
			// earlier's frames — frames only accumulate, in order — so a per-window frame-score
			// memo judges each frame once and is semantics-identical (the shipped O(F²) fix).
			const { pooleds } = readingsOf('per-frame');
			const stream = pooleds.find((p) => p.windowMs === 300)!.frames!;
			const earlier = stream.slice(0, stream.length - 1);
			expect(earlier.length).toBeGreaterThan(0);
			const memo = new Map<Float64Array, Record<string, number>>();
			const firstRead = judgeFrames(earlier, 48000, dCandidates(), DEFAULT_VARIANT, {
				frameScores: memo
			});
			const memoAfterFirst = [...memo.entries()];
			const secondRead = judgeFrames(stream, 48000, dCandidates(), DEFAULT_VARIANT, {
				frameScores: memo
			});
			// The memoized readings read exactly what the unmemoized ones do — verdicts unchanged.
			const bareFirst = judgeFrames(earlier, 48000, dCandidates(), DEFAULT_VARIANT);
			const bareSecond = judgeFrames(stream, 48000, dCandidates(), DEFAULT_VARIANT);
			expect(firstRead.scores).toEqual(bareFirst.scores);
			expect(firstRead.decided).toBe(bareFirst.decided);
			expect(secondRead.scores).toEqual(bareSecond.scores);
			expect(secondRead.decided).toBe(bareSecond.decided);
			// Each frame was judged once: the memo holds exactly one entry per frame the judge
			// reads (the silent ones are skipped, never memoized), and the second reading left
			// the first's score objects in place — it reused them, it did not re-judge them.
			const readable = stream.filter((frame) => !silentToJudge(frame, 48000));
			expect(memo.size).toBe(readable.length);
			for (const [frame, scores] of memoAfterFirst) {
				expect(memo.get(frame)).toBe(scores);
			}
			// A silent frame enters neither the aggregation nor the memo.
			const withSilent = [...stream, new Float64Array(stream[0].length)];
			const silentMemo = new Map<Float64Array, Record<string, number>>();
			const silentRead = judgeFrames(withSilent, 48000, dCandidates(), DEFAULT_VARIANT, {
				frameScores: silentMemo
			});
			expect(silentRead.scores).toEqual(secondRead.scores);
			expect(silentMemo.size).toBe(readable.length);
		});

		it("aggregation 'max' decides where the median does not, on both per-frame variants", () => {
			// An arpeggio whose notes land one by one inside the first readings: most of its
			// frames hold partial chords (their scores sit under the threshold, and a
			// partial-chord candidate wins the median), a few late frames hold the whole chord.
			// The median over the frames does not produce the expected decision; the best frame
			// does. This is the author's per-frame@max proposal measured honestly: max succeeds
			// here. (At the 200 ms reading the window holds a single frame — median and max read
			// the same — so the discrimination is read at the 300 ms one.)
			const signal = arpeggioSignal(0.1);
			const firstOf = (run: ReturnType<typeof readingsUnder>) =>
				run.reports.find((report) => report.windowMs === 300)!;
			const median = firstOf(readingsUnder(signal, 'per-frame', { expected: ['2,3,2'] }));
			const max = firstOf(
				readingsUnder(signal, 'per-frame', { expected: ['2,3,2'], aggregation: 'max' })
			);
			expect(median.decided).not.toBe('2,3,2');
			expect(max.decided).toBe('2,3,2');
			// The aggregation switch is shared: the flatness gate sits before it, same switch.
			const flatMax = firstOf(
				readingsUnder(signal, 'flatness-per-frame', { expected: ['2,3,2'], aggregation: 'max' })
			);
			expect(flatMax.decided).toBe('2,3,2');
		});
	});

	it('reads the first reading earlier with firstReadingMs', () => {
		const { source, verifier, reports } = setup(48000, D_232, { firstReadingMs: 150 });
		verifier.expect(expectation(0.9));
		source.playUntil();
		// 150 ms itself cannot hold a pooled spectrum (a spectrum spans about 171 ms and settles
		// ATTACK_NOTICE_S after its end): the window reads at the next grid step, 200 ms — the
		// adopted default first reading, the earliest reading the physics allows.
		expect(reports[0]?.windowMs).toBe(200);
		expect(reports[0]?.decided).toBe('2,3,2');
	});

	it('reads identically with the default options said and with none', () => {
		// The defaults said one by one — the adopted configuration (DECISION.md): per-frame at
		// the median aggregation, first reading 200 ms, nothing final at NOTHING_FINAL_MS.
		const said = setup(48000, D_232, {
			pooling: 'per-frame',
			aggregation: 'median',
			firstReadingMs: 200,
			nothingFinalMs: 1000
		});
		const silent = setup(48000, D_232);
		said.verifier.expect(expectation(0.9, ['0,1,0']));
		silent.verifier.expect(expectation(0.9, ['0,1,0']));
		said.source.playUntil();
		silent.source.playUntil();
		expect(said.reports).toEqual(silent.reports);
	});

	describe('with a diagnostic journal', () => {
		it('writes nothing to a journal that is off', () => {
			const diagnostics = new FakeDiagnosticSink(false);
			const { source, verifier, reports } = setup(48000, D_232, { diagnostics });
			verifier.expect(expectation(0.9));
			source.playUntil();
			verifier.expect(null);
			expect(reports).toHaveLength(1);
			expect(diagnostics.events).toEqual([]);
		});

		it('journals the candidates whose notes leave the range, and only them', () => {
			const diagnostics = new FakeDiagnosticSink();
			const { verifier } = setup(48000, D_232, { diagnostics });
			const low = { id: 'low', kind: 'other', notes: [{ string: 6 as const, fret: 0, midi: 30 }] };
			verifier.expect({ ...expectation(0.9), candidates: [...dCandidates(), low] });
			verifier.expect(expectation(0.9));
			const written = diagnostics.events.filter((e) => e.kind === 'chord.out-of-range');
			expect(written.map((e) => e.data)).toEqual([{ ids: ['low'], range: [NOTE_LO, NOTE_HI] }]);
		});

		it('writes each expectation, null included, at the audio time of the last frame', () => {
			const diagnostics = new FakeDiagnosticSink();
			const { source, verifier } = setup(48000, D_232, { diagnostics });
			source.playUntil(0.5);
			verifier.expect(expectation(0.9));
			source.playUntil(0.6);
			verifier.expect(null);
			const expectations = diagnostics.events.filter((e) => e.kind === 'chord.expectation');
			expect(expectations.map((e) => e.data)).toEqual([expectation(0.9), null]);
			expect(Math.abs(expectations[0].audioTime - 0.5)).toBeLessThan(512 / 48000);
			expect(Math.abs(expectations[1].audioTime - 0.6)).toBeLessThan(512 / 48000);
		});

		it('labels each report with the pooling policy and aggregation that produced it', () => {
			// Under the per-frame policies the journaled `spectrum` is the un-judged max pool (the
			// frames were judged one by one): the event says which policy pooled it, so a
			// developer fitting the journaled spectrum knows what it is.
			const diagnostics = new FakeDiagnosticSink();
			const { source, verifier } = setup(48000, D_232, { diagnostics });
			verifier.expect(expectation(0.9));
			source.playUntil();
			const written = diagnostics.events.filter((e) => e.kind === 'chord.report');
			expect(written.length).toBeGreaterThan(0);
			for (const event of written) {
				const data = event.data as { pooling: string; aggregation: string };
				expect(data.pooling).toBe('per-frame');
				expect(data.aggregation).toBe('median');
			}
		});

		it('writes every report, with the spectrum only at the SPECTRUM_POINTS_MS readings on the grid and when final', () => {
			const diagnostics = new FakeDiagnosticSink();
			const { source, verifier, reports } = setup(48000, [60, 64, 67], { diagnostics });
			verifier.expect(expectation(0.9));
			source.playUntil();
			const written = diagnostics.events.filter((e) => e.kind === 'chord.report');
			expect(written).toHaveLength(reports.length);
			const withSpectrum = written.filter((e) => 'spectrum' in (e.data as object));
			// The grid reads 200, 300 … 1000 (nothing-final): 250 is off the grid since the
			// adopted first reading of 200 ms, and 2000 is never reached — the spectrum goes
			// with the 500 and 1000 ms readings, and the final one (1000 ms, already listed).
			expect(withSpectrum.map((e) => (e.data as ChordReport).windowMs)).toEqual([500, 1000]);
			written.forEach((event, i) => {
				const data = event.data as ChordReport & { judgeMs: number };
				expect(event.audioTime).toBe(reports[i].time);
				expect(data).toMatchObject(reports[i]);
				expect(data.judgeMs).toBeGreaterThanOrEqual(0);
			});
			const { fromHz, binHz, magnitudes } = (
				withSpectrum[0].data as {
					spectrum: { fromHz: number; binHz: number; magnitudes: number[] };
				}
			).spectrum;
			expect(fromHz).toBeLessThanOrEqual(SPECTRUM_KEEP_MIN_HZ + binHz);
			expect(fromHz + (magnitudes.length - 1) * binHz).toBeGreaterThanOrEqual(
				SPECTRUM_KEEP_MAX_HZ - binHz
			);
			expect(magnitudes.some((m) => m > 0)).toBe(true);
			expect(SPECTRUM_KEEP_MIN_HZ).toBe(20);
			expect(SPECTRUM_KEEP_MAX_HZ).toBe(6300);
		});
	});
});
