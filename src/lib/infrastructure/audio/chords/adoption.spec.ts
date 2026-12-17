import { describe, expect, it } from 'vitest';
import type { ChordExpectation, ChordReport } from '$lib/application/ports';
import { FakeAttackDetector } from '$lib/testing/fakes';
import { WebAudioAttackDetector } from '../attacks';
import {
	FIRST_READING_MS,
	JUDGE_EVERY_MS,
	LAST_READING_MS,
	NOTHING_FINAL_MS
} from './constants';
import { NnlsChordVerifier } from './NnlsChordVerifier';
import { judgeWindow } from './judge';
import { DEFAULT_VARIANT, thresholdAt, type JudgeVariant } from './variants';
import { FakeFrameSource } from './testing/frames';
import { dCandidates, synthChordSignal, synthChordSpectrum } from './testing/synthChord';

const RATE = 48000;
const D_232 = [57, 62, 66];

/** The production reading grid of the adopted first reading: 200, 300, 400 … 2000 ms. */
const GRID_MS: number[] = (() => {
	const grid: number[] = [];
	for (let ms = FIRST_READING_MS; ms <= LAST_READING_MS; ) {
		grid.push(ms);
		ms = (Math.floor(ms / JUDGE_EVERY_MS) + 1) * JUDGE_EVERY_MS;
	}
	return grid;
})();

/** The expectation of the app on a D 2-3-2. */
function expectation(opensAt: number): ChordExpectation {
	return { opensAt, expected: ['2,3,2'], candidates: dCandidates(), style: 'strummed' };
}

describe('adoption — the production judge reads the retained run constants (DECISION.md)', () => {
	it('embeds the decision’s constant profile (a), exactly array for array', () => {
		expect([...DEFAULT_VARIANT.profile]).toEqual([
			1.41, 0.5, 0.333, 0.177, 0.282, 0.167, 0.143, 0.125, 0.111, 0.035
		]);
	});

	it('embeds the global point: threshold 0.4 and margin 0.1, first reading 200 ms', () => {
		expect(DEFAULT_VARIANT.id).toBe('default');
		expect(thresholdAt(DEFAULT_VARIANT, FIRST_READING_MS)).toBe(0.4);
		expect(DEFAULT_VARIANT.margin).toBe(0.1);
		expect(FIRST_READING_MS).toBe(200);
	});

	it('resolves the threshold from the windowMs of every window of the grid', () => {
		const spectrum = synthChordSpectrum(D_232, RATE);
		const candidates = dCandidates();
		// The adopted point is global: every window of the grid resolves the same 0.4, and the
		// judge takes the windowMs it is handed.
		for (const windowMs of GRID_MS) {
			expect(thresholdAt(DEFAULT_VARIANT, windowMs)).toBe(0.4);
			const report = judgeWindow(spectrum, RATE, candidates, DEFAULT_VARIANT, windowMs);
			expect(report.decided).toBe('2,3,2');
		}
	});

	it('decides window by window where the threshold differs across the grid', () => {
		const spectrum = synthChordSpectrum(D_232, RATE);
		const candidates = dCandidates();
		// A threshold that releases only the windows up to 300 ms — and its mirror, only the
		// ones past 300 ms — on the same spectrum: the decision follows the windowMs handed in,
		// one case per window of the grid.
		const earlyOnly: JudgeVariant = {
			...DEFAULT_VARIANT,
			id: 'early-only',
			margin: 0,
			threshold: (windowMs) => (windowMs <= 300 ? 0 : 1)
		};
		const lateOnly: JudgeVariant = {
			...DEFAULT_VARIANT,
			id: 'late-only',
			margin: 0,
			threshold: (windowMs) => (windowMs > 300 ? 0 : 1)
		};
		for (const windowMs of GRID_MS) {
			expect(judgeWindow(spectrum, RATE, candidates, earlyOnly, windowMs).decided).toBe(
				windowMs <= 300 ? '2,3,2' : null
			);
			expect(judgeWindow(spectrum, RATE, candidates, lateOnly, windowMs).decided).toBe(
				windowMs > 300 ? '2,3,2' : null
			);
		}
	});
});

describe('adoption — the verifier defaults to the retained policy', () => {
	it('reads the first reading at 200 ms and judges per-frame by default', () => {
		const signal = synthChordSignal(D_232, RATE, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(RATE, signal);
		// No options: the defaults are the production configuration now.
		const verifier = new NnlsChordVerifier(source, new WebAudioAttackDetector(source));
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + 0.25 + 0.16);
		expect(reports.length).toBeGreaterThanOrEqual(1);
		expect(reports[0].windowMs).toBe(200);
		// And the window-final reading under per-frame · median · (a) · 0.4/0.1 decides the chord.
		source.playUntil();
		expect(reports.filter((report) => report.final).map((report) => report.decided)).toContain(
			'2,3,2'
		);
	});

	it('finalizes a silent reading at the nothingFinalMs option instead of the constant', () => {
		const signal = synthChordSignal([60, 64, 67], RATE, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(RATE, signal);
		const attacks = new FakeAttackDetector();
		const verifier = new NnlsChordVerifier(source, attacks, { nothingFinalMs: 700 });
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + 0.2);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		expect(reports.every((report) => report.decided === null)).toBe(true);
		// The grid stops at 700 ms: nothing finalizes before, the option cuts the tail short of
		// NOTHING_FINAL_MS.
		expect(reports.map((report) => report.windowMs)).toEqual([200, 300, 400, 500, 600, 700]);
		expect(reports.map((report) => report.final)).toEqual([
			false,
			false,
			false,
			false,
			false,
			true
		]);
	});

	it('keeps NOTHING_FINAL_MS as the default nothing-final length', () => {
		const signal = synthChordSignal([60, 64, 67], RATE, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(RATE, signal);
		const attacks = new FakeAttackDetector();
		const verifier = new NnlsChordVerifier(source, attacks);
		const reports: ChordReport[] = [];
		verifier.onReport((report) => reports.push(report));
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + 0.2);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		expect(reports.every((report) => report.decided === null)).toBe(true);
		expect(reports.map((report) => report.windowMs)).toEqual([
			200,
			300,
			400,
			500,
			600,
			700,
			800,
			900,
			NOTHING_FINAL_MS
		]);
		expect(reports.at(-1)?.final).toBe(true);
	});
});
