import { beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { synthChordSignal } from '../../src/lib/infrastructure/audio/chords/testing/synthChord';
import { DEFAULT_VARIANT } from '../../src/lib/infrastructure/audio/chords/variants';
import { buildCache, evalOutcomes } from './derive';
import { loadTake } from './loadTake';
import { operatingPoint, percent } from './score';
import { applySelectionRule, parseCli, runDerivation, splitTakes, type DerivationSummary } from './derive-run';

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
const WAV_NAME = 'derive_run_take.wav';
const TAKE_IDS = ['run-a', 'run-b', 'run-c', 'run-d'] as const;
/** Scripts per take: two `ancrer` (their lone roots measure the profile), two `relier`. */
const SCRIPTS: Record<string, string> = { 'run-a': 'ancrer', 'run-b': 'relier', 'run-c': 'ancrer', 'run-d': 'relier' };

/**
 * A mini corpus of four takes sharing one wav (a lone root, then three chords 0.8 s apart —
 * every round closes well inside the cache's 1000 ms horizon). All takes are chevalet-DI takes
 * of one guitar, so the measured pass applies to all of them and the two conditions
 * (`di/plaque/ancrer/…`, `di/plaque/relier/…`) are the derivation conditions.
 */
function buildCorpus(): string {
	const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-derive-run-corpus-'));
	const wav = new Float32Array(Math.round(3.7 * SAMPLE_RATE));
	const add = (midi: number[], atSec: number, durationS: number) => {
		const signal = synthChordSignal(midi, SAMPLE_RATE, { durationS });
		const from = Math.round(atSec * SAMPLE_RATE);
		for (let i = 0; i < signal.length && from + i < wav.length; i++) wav[from + i] += signal[i];
	};
	add([57], 0.4, 0.35);
	add([57], 0.75, 0.35);
	add(SHAPE.midi, 1.2, 0.7);
	add(SHAPE.midi, 2.0, 0.7);
	add(SHAPE.midi, 2.8, 0.85);
	writeWav(join(corpusDir, WAV_NAME), wav, SAMPLE_RATE);
	for (const id of TAKE_IDS) {
		// The `ancrer` takes carry two lone roots each, so the gate has four segments to draw from.
		const events =
			SCRIPTS[id] === 'ancrer'
				? [rootEvent(0, 0.4), rootEvent(1, 0.75), chordEvent(2, 1.2), chordEvent(3, 2.0), chordEvent(4, 2.8)]
				: [chordEvent(0, 1.2), chordEvent(1, 2.0), chordEvent(2, 2.8)];
		writeFileSync(
			join(corpusDir, `${id}.json`),
			JSON.stringify(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id,
					script: SCRIPTS[id],
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate: SAMPLE_RATE, builtInGain: 1 },
					guitar: 'test-derive',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: WAV_NAME,
					events
				},
				null,
				'\t'
			)
		);
	}
	return corpusDir;
}

describe('the take split', () => {
	it('partitions deterministically, seeded per take id', () => {
		const first = splitTakes([...TAKE_IDS]);
		const second = splitTakes([...TAKE_IDS]);
		expect(second).toEqual(first);
		expect([...first.derivation, ...first.heldOut].sort()).toEqual([...TAKE_IDS].sort());
		expect(first.derivation.length).toBeGreaterThan(0);
		expect(first.heldOut.length).toBeGreaterThan(0);
	});
});

describe('runDerivation', () => {
	let corpusDir: string;
	let outDir: string;
	let summary: DerivationSummary;
	let report: string;

	beforeAll(async () => {
		corpusDir = buildCorpus();
		outDir = mkdtempSync(join(tmpdir(), 'neckspert-derive-run-out-'));
		// Reduced ascent depth and draw counts: the sections under test are the same, the
		// ascent mechanics are `derive`'s (pinned in derive.spec.ts).
		summary = await runDerivation(corpusDir, outDir, { click: 'subtract', profile: 'default' }, {
			passes: 1,
			gateDraws: 5,
			bootstrapDraws: 50
		});
		report = readFileSync(join(outDir, 'report.md'), 'utf8');
	}, 120000);

	it('splits the takes and reports both halves', () => {
		const split = splitTakes([...TAKE_IDS]);
		expect(summary.derivationTakes).toEqual(split.derivation);
		expect(summary.heldOutTakes).toEqual(split.heldOut);
		expect(report).toContain('moitié dérivation');
		expect(report).toContain('tenue à l\u2019écart');
	});

	it('states the cache horizon counts', () => {
		// Every round of the mini corpus closes inside 1000 ms: nothing is horizon-capped.
		expect(summary.horizonCappedWindows).toBe(0);
		expect(summary.horizonCappedEvents).toBe(0);
		expect(report).toContain('## Horizon du cache');
		expect(report).toContain('0 fenêtre');
	});

	it('prints the three candidate decompositions, generated from data', () => {
		// (a) the derived constant profile — ten harmonics, no per-instrument entry;
		expect(summary.constantProfile).toHaveLength(10);
		expect(report).toContain('### (a) — profil constant dérivé');
		expect(report).toContain(summary.constantProfile.map((h) => h.toFixed(3)).join(', '));
		// (b) the derived transform over the measured profile;
		expect(summary.transform).toHaveLength(10);
		expect(report).toContain('### (b) — transformée fixe × profil mesuré');
		expect(report).toContain('transformée');
		for (const value of summary.transform) expect(Number.isFinite(value)).toBe(true);
		// the measured profile itself is (c)'s, the harness's current reference;
		expect(Object.keys(summary.measuredProfiles)).toContain('test-derive');
		expect(report).toContain('### (c) — profil mesuré seul');
		// and the 1/h reference the −5 pts marker reads against.
		expect(report).toContain('### 1/h — référence');
	});

	it('reports, per candidate, the first-final TAR per condition on both halves', async () => {
		// The 1/h row of the relier condition must carry the TAR computed from the same
		// cache the runner evaluates — the number flows from the outcomes into the report.
		const cache = await buildCache(corpusDir, { click: 'subtract', profile: 'default' });
		const firstFinal = evalOutcomes(cache, DEFAULT_VARIANT);
		const condition = 'di/plaque/relier/test-derive';
		const ofCondition = firstFinal.filter((outcome) => outcome.condition === condition);
		const point = operatingPoint(ofCondition);
		const atPoint = ofCondition.filter(
			(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
		);
		const judged = atPoint.filter((outcome) => outcome.relation !== 'excluded');
		const tar = percent(judged.filter((outcome) => outcome.relation === 'expected').length / judged.length);
		const row = report
			.split('\n')
			.find((line) => line.startsWith(`| ${condition} | ${point.threshold}/${point.margin}`));
		expect(row, `1/h first-final row for ${condition}`).toBeDefined();
		expect(row).toContain(tar);
	});

	it('reports the decision-window grid, the stability shares and the final window', () => {
		for (const window of ['250 ms', '500 ms', '1000 ms', '2000 ms']) {
			expect(report).toContain(window);
		}
		expect(report).toContain('finale');
		expect(report).toContain('fausses stables');
		// The stability shares' denominator is stated (the parked T1 honesty minor).
		expect(report).toContain('dénominateur');
	});

	it('carries the −5 pts marker against 1/h', () => {
		expect(report).toContain('−5 pts');
	});

	it('bootstraps the (a) vs (b) delta with a CI', () => {
		expect(report).toContain('## Deltas bootstrap');
		expect(report).toContain('IC 95 %');
	});

	it('runs the B2 gate: re-measured profiles over 4–8 notes', () => {
		expect(summary.gate.draws).toBe(5);
		expect(Number.isFinite(summary.gate.minTar)).toBe(true);
		expect(Number.isFinite(summary.gate.medianTar)).toBe(true);
		expect(report).toContain('## Porte B2');
		expect(report).toContain('5 tirages');
		expect(report).toContain('médiane');
	});

	it('writes the report next to nothing else and parses its CLI', () => {
		expect(report.startsWith('# ')).toBe(true);
		expect(parseCli(['a', 'b'])).toEqual({
			corpusDir: 'a',
			outDir: 'b',
			options: { click: 'subtract', profile: 'default' }
		});
		expect(parseCli(['a', 'b', '--click=gate']).options.click).toBe('gate');
		expect(() => parseCli(['a'])).toThrow(/Usage/);
	});
});


describe('runDerivation — the judge selection (plan T7)', () => {
	let report: string;

	beforeAll(async () => {
		const corpusDir = buildCorpus();
		const outDir = mkdtempSync(join(tmpdir(), 'neckspert-derive-select-out-'));
		await runDerivation(corpusDir, outDir, { click: 'subtract', profile: 'default' }, {
			passes: 1,
			gateDraws: 0,
			bootstrapDraws: 50
		});
		report = readFileSync(join(outDir, 'report.md'), 'utf8');
	}, 120000);

	it('lists the measured grid: every policy × first reading, each with its deltas', () => {
		expect(report).toContain('## Sélection du juge');
		const section = report.slice(report.indexOf('## Sélection du juge'), report.indexOf('## Comptage'));
		// The four policies of the spec, each at both first readings.
		for (const policy of ['max', 'median', 'flatness', 'per-frame']) {
			expect(section).toContain(policy);
		}
		expect(section).toContain('IC 95 %');
		expect(section).toContain('Δ');
	});

	it('documents the 150 ↔ 200 ms equivalence of the first-reading grid', () => {
		const section = report.slice(report.indexOf('## Sélection du juge'), report.indexOf('## Comptage'));
		expect(section).toContain('150');
		expect(section).toContain('200');
	});

	it('states the cache horizon exposure of the selection caches', () => {
		const section = report.slice(report.indexOf('## Sélection du juge'), report.indexOf('## Comptage'));
		expect(section).toContain('horizon');
	});

	it('recommends by the rule, with its steps stated', () => {
		expect(report).toContain('Recommandation');
		// The rule's steps, not a bare pick: marge prouvée (IC), puis parcimonie.
		expect(report).toContain('parcimonie');
		expect(report).toContain('marge');
	});
});

describe('the selection rule (spec B1, read not eyeballed)', () => {
	const reference = { id: 'max@250 1/h', policy: 'max' as const, firstReadingMs: 250, shape: '1/h' as const };

	it('keeps the reference when no candidate proves a margin (CI crossing 0)', () => {
		const verdict = applySelectionRule('max@250 1/h', [
			{
				...reference,
				id: 'median@250 (a)',
				policy: 'median',
				shape: 'a',
				delta: 0.04,
				lo: -0.01,
				hi: 0.09,
				worstDelta: 0,
				worstHi: 0.02
			}
		]);
		expect(verdict.recommended).toBe('max@250 1/h');
		expect(verdict.steps.join('\n')).toContain('non prouvée');
	});

	it('picks the simplest candidate whose margin is proven', () => {
		const verdict = applySelectionRule('max@250 1/h', [
			{
				...reference,
				id: 'flatness@250 (a)',
				policy: 'flatness',
				shape: 'a',
				delta: 0.03,
				lo: 0.01,
				hi: 0.05,
				worstDelta: 0,
				worstHi: 0.01
			},
			{
				...reference,
				id: 'per-frame@250 (a)',
				policy: 'per-frame',
				shape: 'a',
				delta: 0.05,
				lo: 0.02,
				hi: 0.08,
				worstDelta: 0,
				worstHi: 0.01
			}
		]);
		expect(verdict.recommended).toBe('flatness@250 (a)');
		expect(verdict.steps.join('\n')).toContain('parcimonie');
	});

	it('keeps the shipped first reading when both prove a margin', () => {
		const verdict = applySelectionRule('max@250 1/h', [
			{
				...reference,
				id: 'max@200 (a)',
				shape: 'a',
				firstReadingMs: 200,
				delta: 0.03,
				lo: 0.01,
				hi: 0.05,
				worstDelta: 0,
				worstHi: 0.01
			},
			{
				...reference,
				id: 'max@250 (a)',
				shape: 'a',
				delta: 0.03,
				lo: 0.01,
				hi: 0.05,
				worstDelta: 0,
				worstHi: 0.01
			}
		]);
		expect(verdict.recommended).toBe('max@250 (a)');
	});

	it('disqualifies a proven gain that provably regresses one condition', () => {
		const verdict = applySelectionRule('max@250 1/h', [
			{
				...reference,
				id: 'median@250 (a)',
				policy: 'median',
				shape: 'a',
				delta: 0.03,
				lo: 0.01,
				hi: 0.05,
				worstDelta: -0.08,
				worstHi: -0.02
			}
		]);
		expect(verdict.recommended).toBe('max@250 1/h');
		expect(verdict.steps.join('\n')).toContain('régression');
	});

	it('warrants the weight × median combination only when both singletons carry', () => {
		const medianRow = {
			...reference,
			id: 'median@250 (a)',
			policy: 'median' as const,
			shape: 'a' as const,
			delta: 0.03,
			lo: 0.01,
			hi: 0.05,
			worstDelta: 0,
			worstHi: 0.01
		};
		const flatnessRow = {
			...medianRow,
			id: 'flatness@250 (a)',
			policy: 'flatness' as const,
			delta: 0.02,
			lo: 0.005,
			hi: 0.04
		};
		expect(applySelectionRule('max@250 1/h', [medianRow, flatnessRow]).combinations).toContain(
			'médiane'
		);
		expect(applySelectionRule('max@250 1/h', [medianRow]).combinations).toContain('ne se mesure');
	});
});
