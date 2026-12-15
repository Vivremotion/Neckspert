import { beforeAll, describe, expect, it } from 'vitest';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthChordSignal } from '../../src/lib/infrastructure/audio/chords/testing/synthChord';
import { operatingPoint, type Outcome } from './score';
import { readWavFile } from './loadTake';
import { runEvaluate } from './evaluate';

/** The frozen fixture index, transposed into take JSONs of the corpus format. */
interface Fixture {
	file: string;
	take: string;
	input: string;
	builtInGain: number;
	style: string;
	root: string;
	quality: 'major' | 'minor';
	rootString: 'G' | 'B' | 'E';
	frets: number[];
	midi: number[];
	beatSec: number;
	expect: 'recognized' | 'frozen';
}

const FIXTURES_DIR = fileURLToPath(
	new URL('../../src/lib/infrastructure/audio/chords/fixtures/', import.meta.url)
);
const FIXTURES = JSON.parse(readFileSync(join(FIXTURES_DIR, 'index.json'), 'utf8')) as Fixture[];
const RECOGNIZED = FIXTURES.filter((fixture) => fixture.expect === 'recognized');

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

/** One chord event, at the time its wav puts the chord at (0.4 s, a 150 bpm beat). */
function chordEvent(fixture: Fixture, index = 0) {
	return {
		index,
		kind: 'chord' as const,
		voicing: {
			chord: fixture.quality === 'minor' ? `${fixture.root}m` : fixture.root,
			root: fixture.root,
			quality: fixture.quality,
			rootString: fixture.rootString,
			frets: fixture.frets,
			midi: fixture.midi
		},
		note: null,
		previous: null,
		ringing: 'none',
		beat: 1,
		timeSec: fixture.beatSec,
		ok: true
	};
}

/** The corpus-format JSON of one take: its meta plus its events. */
function takeJson(take: Record<string, unknown>, events: ReturnType<typeof chordEvent>[]): string {
	return JSON.stringify({ ...take, events }, null, '\t');
}

describe('the offline evaluation over a mini corpus', () => {
	let corpusDir: string;
	let defaultOut: string;
	let bothOut: string;

	beforeAll(() => {
		corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-mini-corpus-'));
		// The nine recognized fixtures as takes; the three frozen ones stay out (ruling).
		for (const fixture of RECOGNIZED) {
			copyFileSync(join(FIXTURES_DIR, fixture.file), join(corpusDir, fixture.file));
			const { sampleRate } = readWavFile(join(corpusDir, fixture.file));
			writeFileSync(
				join(corpusDir, `${fixture.file}.json`),
				takeJson(
					{
						format: 'neckspert-triads-corpus',
						version: 1,
						id: `mini-${fixture.take}`,
						script: 'relier',
						style: fixture.style,
						input: {
							kind: fixture.input,
							deviceLabel: 'test',
							sampleRate,
							builtInGain: fixture.builtInGain
						},
						guitar: '—',
						tempoBpm: 150,
						countInBeats: 0,
						latencyMs: null,
						firstBeatSec: 0,
						wav: fixture.file
					},
					[chordEvent(fixture)]
				)
			);
		}
		// A lone root take (script `ancrer`), from which the measured profile is taken: its
		// chevalet-DI condition is pinned by the guitar field `test-pin`.
		const rootWav = 'ancrer_root_test.wav';
		writeWav(join(corpusDir, rootWav), synthChordSignal([57], 16000, { durationS: 1.5 }), 16000);
		writeFileSync(
			join(corpusDir, 'ancrer_root_test.json'),
			takeJson(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: 'mini-ancrer-root',
					script: 'ancrer',
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate: 16000, builtInGain: 1 },
					guitar: 'test-pin',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: rootWav
				},
				[
					{
						index: 0,
						kind: 'root' as const,
						voicing: { chord: 'A', root: 'A', quality: 'major', rootString: 'G', frets: [2, 2, 0], midi: [57, 61, 64] },
						note: { string: 'G', fret: 2, midi: 57 },
						previous: null,
						ringing: 'none',
						beat: 1,
						timeSec: 0.3,
						ok: true
					}
				]
			)
		);
		// A second take of the same chevalet-DI condition, sharing fixture 04's wav: the only
		// take the measured profile may apply to, so its rows appear twice in the `both` CSV.
		const measured = RECOGNIZED.find((fixture) => fixture.file.startsWith('04-'))!;
		writeFileSync(
			join(corpusDir, 'mini_measured_take.json'),
			takeJson(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: 'mini-measured-take',
					script: 'relier',
					style: measured.style,
					input: {
						kind: 'di',
						deviceLabel: 'test',
						sampleRate: readWavFile(join(corpusDir, measured.file)).sampleRate,
						builtInGain: measured.builtInGain
					},
					guitar: 'test-pin',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: measured.file
				},
				[chordEvent(measured)]
			)
		);
		defaultOut = mkdtempSync(join(tmpdir(), 'neckspert-mini-out-default-'));
		bothOut = mkdtempSync(join(tmpdir(), 'neckspert-mini-out-both-'));
		runEvaluate(corpusDir, defaultOut, { click: 'subtract', profile: 'default' });
		runEvaluate(corpusDir, bothOut, { click: 'subtract', profile: 'both' });
	});

	interface CsvRow {
		takeId: string;
		eventIndex: number;
		condition: string;
		windowMs: number;
		threshold: number;
		margin: number;
		relation: string;
		/** The replay pass the row came from ('default' or 'measured'); wide rows never land here. */
		pass: string;
	}

	function readScores(outDir: string): CsvRow[] {
		const lines = readFileSync(join(outDir, 'scores.csv'), 'utf8').trim().split('\n');
		expect(lines[0]).toBe(
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass'
		);
		return lines.slice(1).map((line) => {
			const [takeId, eventIndex, condition, windowMs, threshold, margin, relation, pass] =
				line.split(',');
			return {
				takeId,
				eventIndex: Number(eventIndex),
				condition,
				windowMs: Number(windowMs),
				threshold: Number(threshold),
				margin: Number(margin),
				relation,
				pass
			};
		});
	}

	it('writes report.md and scores.csv, and the report names the di condition', () => {
		expect(existsSync(join(defaultOut, 'report.md'))).toBe(true);
		expect(existsSync(join(defaultOut, 'scores.csv'))).toBe(true);
		const report = readFileSync(join(defaultOut, 'report.md'), 'utf8');
		expect(report).toContain('di/plaque/relier');
		expect(report).toContain('di/arpege/relier');
	});

	it('has one CSV row per take × event × window × grid pair on the default profile', () => {
		const rows = readScores(defaultOut);
		// 10 takes × 1 event × 5 windows × 14 thresholds × 5 margins.
		expect(rows).toHaveLength(10 * 5 * 14 * 5);
		// On the default profile every row comes from the default pass.
		expect(rows.every((row) => row.pass === 'default')).toBe(true);
		// An attack decided early stops producing readings, so two grid windows can share the
		// same actual reading length; one row per grid window per grid pair still holds.
		const perGridPair = new Map<string, number>();
		for (const row of rows) {
			const key = `${row.takeId}|${row.eventIndex}|${row.threshold}|${row.margin}`;
			perGridPair.set(key, (perGridPair.get(key) ?? 0) + 1);
		}
		expect(perGridPair.size).toBe(10 * 70);
		for (const count of perGridPair.values()) {
			expect(count).toBe(5);
		}
	});

	it('reaches TAR 100 % on the plaque conditions at window 1000 ms, at their operating point', () => {
		const rows = readScores(defaultOut);
		const outcomes: Outcome[] = rows.map((row) => ({ ...row, relation: row.relation as Outcome['relation'] }));
		const plaqueConditions = [...new Set(rows.map((row) => row.condition))].filter((condition) =>
			condition.includes('/plaque/')
		);
		expect(plaqueConditions.length).toBeGreaterThanOrEqual(2);
		for (const condition of plaqueConditions) {
			const ofCondition = outcomes.filter((outcome) => outcome.condition === condition);
			const windows = [...new Set(ofCondition.map((outcome) => outcome.windowMs))].sort(
				(a, b) => Math.abs(a - 1000) - Math.abs(b - 1000)
			);
			const atWindow = ofCondition.filter((outcome) => outcome.windowMs === windows[0]);
			const point = operatingPoint(atWindow);
			const judged = atWindow.filter(
				(outcome) =>
					outcome.threshold === point.threshold &&
					outcome.margin === point.margin &&
					outcome.relation !== 'excluded'
			);
			expect(judged.length, `${condition} judges nothing at window 1000 ms`).toBeGreaterThan(0);
			for (const outcome of judged) {
				expect(outcome.relation, `${condition} at ${outcome.takeId}`).toBe('expected');
			}
		}
	});

	it('measures the profile from the ancrer roots and runs the measured pass on its condition only', () => {
		const report = readFileSync(join(bothOut, 'report.md'), 'utf8');
		expect(report).toMatch(/profil mesuré/i);
		// The measured pass exists for the chevalet-DI condition only; the other takes stay on 1/h.
		expect(report).toContain('di/arpege/relier/test-pin');
		const rows = readScores(bothOut);
		// The default pass covers all 10 takes; the measured pass adds the one matching take.
		expect(rows).toHaveLength(10 * 5 * 14 * 5 + 1 * 5 * 14 * 5);
		const measuredRows = rows.filter((row) => row.takeId === 'mini-measured-take');
		expect(measuredRows).toHaveLength(2 * 5 * 14 * 5);
		// The pass column attributes each row: both passes on the measured-scope take, the
		// default pass alone everywhere else.
		expect(measuredRows.filter((row) => row.pass === 'default')).toHaveLength(5 * 14 * 5);
		expect(measuredRows.filter((row) => row.pass === 'measured')).toHaveLength(5 * 14 * 5);
		const otherRows = rows.filter((row) => row.takeId !== 'mini-measured-take');
		expect(otherRows.length).toBeGreaterThan(0);
		expect(otherRows.every((row) => row.pass === 'default')).toBe(true);
	});
});
