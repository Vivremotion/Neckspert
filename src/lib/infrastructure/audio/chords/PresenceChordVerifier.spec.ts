import { describe, expect, it } from 'vitest';
import type { ChordExpectation, ChordReport } from '$lib/application/ports';
import { FakeAttackDetector } from '$lib/testing/fakes';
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
