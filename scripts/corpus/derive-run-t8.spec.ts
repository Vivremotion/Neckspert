import { beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { synthChordSignal } from '../../src/lib/infrastructure/audio/chords/testing/synthChord';
import { DEFAULT_VARIANT } from '../../src/lib/infrastructure/audio/chords/variants';
import { buildCache, confidenceRecordsOf, evalOutcomes, type ConfidenceRecord } from './derive';
import { globalOperatingPoint } from './score';
import { chordMarginRows, chordShiftsOf, parseCli, trendRows, upsertSection } from './derive-run-t8';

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
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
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
const WAV_NAME = 't8_take.wav';
const JSON_NAME = 't8_take.json';
const TAKE_ID = 't8-take';

/** One take: a root, then three chords 0.8 s apart — every round closes inside the horizon. */
function buildCorpus(): string {
	const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-t8-corpus-'));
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
				guitar: 'test-t8',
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

/** One confidence record, with the fields the analysis helpers read. */
function record(overrides: Partial<ConfidenceRecord> = {}): ConfidenceRecord {
	return {
		takeId: 't1',
		eventIndex: 0,
		condition: 'c',
		chord: 'A',
		decided: null,
		relation: 'none',
		windowMs: 250,
		winnerScore: 0.5,
		expectedScore: 0.2,
		secondScore: 0.3,
		margin: 0.3,
		winnerVsSecond: 0.2,
		expectedBest: false,
		...overrides
	};
}

describe('the confidence analysis (plan T8, author-mandated)', () => {
	describe('chordMarginRows — the margins of the absent or wrong decisions, per chord', () => {
		it('reads min/median/p90 over the absent-or-wrong events of each chord', () => {
			const rows = chordMarginRows([
				record({ eventIndex: 0, chord: 'A', relation: 'other', margin: 0.1 }),
				record({ eventIndex: 1, chord: 'A', relation: 'none', margin: 0.3 }),
				record({ eventIndex: 2, chord: 'A', relation: 'none', margin: 0.5 }),
				record({ eventIndex: 3, chord: 'A', relation: 'expected', margin: 0 }),
				// A chord whose every event is judged: no absent-or-wrong margins to read.
				record({ takeId: 't2', eventIndex: 0, chord: 'B', relation: 'expected', margin: 0 })
			]);
			expect(rows).toHaveLength(2);
			const rowA = rows.find((row) => row.chord === 'A')!;
			expect(rowA.events).toBe(4);
			expect(rowA.absentOrWrong).toBe(3);
			expect(rowA.marginMin).toBeCloseTo(0.1);
			expect(rowA.marginMedian).toBeCloseTo(0.3);
			expect(rowA.marginP90).toBeCloseTo(0.46);
			const rowB = rows.find((row) => row.chord === 'B')!;
			expect(rowB.events).toBe(1);
			expect(rowB.absentOrWrong).toBe(0);
			expect(rowB.marginMin).toBe(0);
		});

		it('leaves the excluded events out of every denominator', () => {
			const rows = chordMarginRows([
				record({ relation: 'excluded', margin: 0.9 }),
				record({ eventIndex: 1, relation: 'other', margin: 0.4 })
			]);
			expect(rows).toHaveLength(1);
			expect(rows[0].events).toBe(1);
			expect(rows[0].absentOrWrong).toBe(1);
			expect(rows[0].marginMedian).toBeCloseTo(0.4);
		});
	});

	describe('trendRows — the margins along the run, in corpus order', () => {
		it('splits the judged records into consecutive parts and reads each part', () => {
			const records = Array.from({ length: 8 }, (_, i) =>
				record({ eventIndex: i, margin: i, relation: 'none' })
			);
			const rows = trendRows(records, 4);
			expect(rows.map((row) => row.absentOrWrong)).toEqual([2, 2, 2, 2]);
			expect(rows.map((row) => row.marginMedian)).toEqual([0.5, 2.5, 4.5, 6.5]);
		});

		it('leaves the excluded records out of the split', () => {
			const records = [
				record({ relation: 'excluded', margin: 9 }),
				...Array.from({ length: 4 }, (_, i) => record({ eventIndex: i + 1, margin: i, relation: 'none' }))
			];
			const rows = trendRows(records, 2);
			expect(rows.map((row) => row.absentOrWrong)).toEqual([2, 2]);
			expect(rows.map((row) => row.marginMedian)).toEqual([0.5, 2.5]);
		});
	});

	describe('chordShiftsOf — the helps-some-hurts-others view, per chord', () => {
		it('reads the chords a policy improves and the ones it worsens, with the flips', () => {
			const reference = [
				record({ takeId: 't1', eventIndex: 0, chord: 'A', relation: 'expected', margin: 0 }),
				record({ takeId: 't1', eventIndex: 1, chord: 'A', relation: 'expected', margin: 0 }),
				record({ takeId: 't1', eventIndex: 2, chord: 'B', relation: 'other', margin: 0.4 }),
				record({ takeId: 't1', eventIndex: 3, chord: 'B', relation: 'none', margin: 0.6 })
			];
			const policy = [
				record({ takeId: 't1', eventIndex: 0, chord: 'A', relation: 'expected', margin: 0 }),
				record({ takeId: 't1', eventIndex: 1, chord: 'A', relation: 'other', margin: 0.3 }),
				record({ takeId: 't1', eventIndex: 2, chord: 'B', relation: 'expected', margin: 0 }),
				record({ takeId: 't1', eventIndex: 3, chord: 'B', relation: 'expected', margin: 0 })
			];
			const { improved, worsened } = chordShiftsOf(reference, policy);
			expect(improved.map((shift) => shift.chord)).toEqual(['B']);
			expect(improved[0]).toMatchObject({ refTar: 0, policyTar: 1, helped: 2, hurt: 0 });
			expect(worsened.map((shift) => shift.chord)).toEqual(['A']);
			expect(worsened[0]).toMatchObject({ refTar: 1, policyTar: 0.5, helped: 0, hurt: 1 });
		});
	});

	describe('confidenceRecordsOf — the records agree with the first-final outcomes', () => {
		let corpusDir: string;
		let cache: Awaited<ReturnType<typeof buildCache>>;

		beforeAll(async () => {
			corpusDir = buildCorpus();
			cache = await buildCache(corpusDir, { click: 'subtract', profile: 'default' });
		});

		it('carries the same relation and window as firstFinalOutcomesOf, at any point', () => {
			const firstFinal = evalOutcomes(cache, DEFAULT_VARIANT);
			for (const point of [
				globalOperatingPoint(firstFinal, 2000),
				{ threshold: 0, margin: 0 },
				{ threshold: 0.5, margin: 0.1 }
			]) {
				const records = confidenceRecordsOf(cache, DEFAULT_VARIANT, point);
				const outcomes = firstFinal.filter(
					(outcome) => outcome.threshold === point.threshold && outcome.margin === point.margin
				);
				expect(records).toHaveLength(outcomes.length);
				const byEvent = new Map(
					outcomes.map((outcome) => [`${outcome.takeId}#${outcome.eventIndex}`, outcome])
				);
				for (const rec of records) {
					const outcome = byEvent.get(`${rec.takeId}#${rec.eventIndex}`)!;
					expect(rec.relation, `relation at ${point.threshold}/${point.margin}`).toBe(
						outcome.relation
					);
					expect(rec.windowMs, `window at ${point.threshold}/${point.margin}`).toBe(
						outcome.windowMs
					);
					expect(rec.chord).toBe(SHAPE.frets.join(','));
				}
			}
		});

		it('reads a non-negative margin exactly where the expected chord lost its reading', () => {
			const records = confidenceRecordsOf(
				cache,
				DEFAULT_VARIANT,
				globalOperatingPoint(evalOutcomes(cache, DEFAULT_VARIANT), 2000)
			);
			for (const rec of records) {
				if (rec.relation === 'expected') {
					expect(rec.margin, `event ${rec.eventIndex}`).toBeLessThanOrEqual(0);
					expect(rec.expectedBest).toBe(true);
				} else if (rec.relation !== 'excluded') {
					expect(rec.margin, `event ${rec.eventIndex}`).toBeGreaterThanOrEqual(0);
				}
			}
		});
	});
});

describe('the T8 section writer', () => {
	it('appends the section to a report without it, and replaces it on a second pass', () => {
		const once = upsertSection('# Report\n\ntext\n', '## La section\n\ncontenu\n');
		expect(once).toContain('# Report');
		expect(once).toContain('contenu');
		const twice = upsertSection(once, '## La section\n\nremplacé\n');
		expect(twice.match(/## La section/g)).toHaveLength(1);
		expect(twice).toContain('remplacé');
		expect(twice).not.toContain('contenu');
	});
});

describe('the T8 runner CLI', () => {
	it('parses the positional arguments and the click knob', () => {
		expect(parseCli(['a', 'b'])).toEqual({
			corpusDir: 'a',
			outDir: 'b',
			options: { click: 'subtract', profile: 'default' }
		});
		expect(() => parseCli(['a'])).toThrow(/Usage/i);
	});
});
