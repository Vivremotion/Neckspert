import { describe, expect, it } from 'vitest';
import type { ChordExpectation, ChordReport } from '$lib/application/ports';
import { FakeAttackDetector, FakeDiagnosticSink } from '$lib/testing/fakes';
import { ATTACK_NOTICE_S } from './constants';
import { PresenceChordVerifier } from './PresenceChordVerifier';
import { FakeFrameSource } from './testing/frames';
import { dCandidates, synthChordSignal } from './testing/synthChord';

const D_232 = [57, 62, 66];

function expectation(opensAt: number, expected: readonly string[] = ['2,3,2']): ChordExpectation {
	return { opensAt, expected, candidates: dCandidates(), style: 'strummed' };
}

function setup(midis: number[], options = {}) {
	const signal = synthChordSignal(midis, 48000, { durationS: 3.6, attackS: 1.0 });
	const source = new FakeFrameSource(48000, signal);
	const attacks = new FakeAttackDetector();
	const verifier = new PresenceChordVerifier(source, attacks, options);
	const reports: ChordReport[] = [];
	verifier.onReport((report) => reports.push(report));
	return { source, attacks, verifier, reports };
}

describe('PresenceChordVerifier', () => {
	it('reads the played chord as the expected candidate, from the attack the sensor tells', () => {
		const { source, attacks, verifier, reports } = setup(D_232);
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		const finals = reports.filter((r) => r.final);
		expect(finals.length).toBeGreaterThan(0);
		expect(finals[finals.length - 1].decided).toBe('2,3,2');
		expect(reports[0].time).toBeCloseTo(1.003, 3);
	});

	it('decides nothing on noise, and finalizes as nothing', () => {
		const { source, attacks, verifier, reports } = setup([]);
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		expect(reports.length).toBeGreaterThan(0);
		for (const r of reports) expect(r.decided).toBeNull();
		const finals = reports.filter((r) => r.final);
		expect(finals.length).toBeGreaterThan(0);
	});

	it('takes no attack from anything but the attack sensor', () => {
		const { source, verifier, reports } = setup(D_232);
		verifier.expect(expectation(0.9));
		source.playUntil();
		expect(reports).toEqual([]);
	});

	it('flushes open windows when the expectation is cleared', () => {
		const { source, attacks, verifier, reports } = setup(D_232);
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil(1.2);
		verifier.expect(null);
		const finals = reports.filter((r) => r.final);
		expect(finals.length).toBeGreaterThan(0);
	});

	it("applies the expectation's detection settings to the matcher", () => {
		// D without its fifth (66): the expected candidate scores ~0.67 — decided at the default
		// threshold 0.66, not at a round that asks for 0.9.
		const { source, attacks, verifier, reports } = setup([57, 62]);
		verifier.expect({ ...expectation(0.9), detection: { threshold: 0.9 } });
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil(2.5);
		expect(reports.filter((r) => r.final).every((r) => r.decided === null)).toBe(true);
	});

	it('journals expectations and reports when a diagnostic sink is given', () => {
		const sink = new FakeDiagnosticSink();
		const signal = synthChordSignal(D_232, 48000, { durationS: 3.6, attackS: 1.0 });
		const source = new FakeFrameSource(48000, signal);
		const attacks = new FakeAttackDetector();
		const verifier = new PresenceChordVerifier(source, attacks, { diagnostics: sink });
		verifier.onReport(() => {});
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		const kinds = sink.events.map((e) => e.kind);
		expect(kinds).toContain('chord.expectation');
		expect(kinds).toContain('chord.report');
		const report = sink.events.find((e) => e.kind === 'chord.report')!;
		expect((report.data as ChordReport).decided).toBe('2,3,2');
	});

	it('carries the matcher scores as its single variant', () => {
		const { source, attacks, verifier, reports } = setup(D_232);
		verifier.expect(expectation(0.9));
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil();
		const withScores = reports.find((r) => r.variants.length > 0);
		expect(withScores).toBeDefined();
		expect(Object.keys(withScores!.variants[0].scores)).toContain('2,3,2');
	});
});

describe('PresenceChordVerifier window pooling', () => {
	it('does not read the previous chord into the next window', () => {
		// D then A, the first damped when the second is struck: at A's first reading, the pooled
		// presence must be A's, not D's.
		const rate = 48000;
		const a = synthChordSignal(D_232, rate, { durationS: 3.6, attackS: 1.0 });
		const b = synthChordSignal([57, 61, 64], rate, { durationS: 3.6, attackS: 2.0 });
		const damped = Math.floor(2.0 * rate);
		const signal = b.map((v, i) => v + (i < damped ? a[i] : 0));
		const source = new FakeFrameSource(rate, signal);
		const attacks = new FakeAttackDetector();
		const verifier = new PresenceChordVerifier(source, attacks);
		const reports: ChordReport[] = [];
		verifier.onReport((r) => reports.push(r));
		verifier.expect({
			opensAt: 0.9,
			expected: ['2,3,2'],
			candidates: dCandidates(),
			style: 'strummed'
		});
		source.playUntil(1.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 1.003, strength: 1 });
		source.playUntil(2.0 + ATTACK_NOTICE_S);
		attacks.emit({ time: 2.003, strength: 1 });
		source.playUntil();
		const aReadings = reports.filter((r) => r.time === 1.003 && r.windowMs <= 400);
		const bFirst = reports.find((r) => r.time === 2.003 && r.windowMs === 250);
		// A's early readings decide D; B's first reading must decide an A candidate, not D's.
		expect(aReadings.some((r) => r.decided === '2,3,2')).toBe(true);
		expect(bFirst).toBeDefined();
		expect(bFirst!.decided).not.toBe('2,3,2');
	});
});
