import { beforeAll, describe, expect, it } from 'vitest';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthChordSignal } from '../../src/lib/infrastructure/audio/chords/testing/synthChord';
import { operatingPoint, type Outcome } from './score';
import { readWavFile } from './loadTake';
import { conclusionsOf, parseCli, runEvaluate } from './evaluate';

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

/** The root event an `ancrer` take records before each chord: the same shape, one note struck. */
function rootEvent(index: number, timeSec: number, frets: number[], midi: number[]) {
	return {
		index,
		kind: 'root' as const,
		voicing: {
			chord: 'A',
			root: 'A',
			quality: 'major' as const,
			rootString: 'G',
			frets,
			midi
		},
		note: { string: 'G', fret: frets[0], midi: midi[0] },
		previous: null,
		ringing: 'none',
		beat: index + 1,
		timeSec,
		ok: true
	};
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
		// A second take of the same chevalet-DI condition, sharing fixture 02's wav (the
		// recognized chevalet-DI fixture since the T9 re-blessing): the only take the measured
		// profile may apply to, so its rows appear twice in the `both` CSV.
		const measured = RECOGNIZED.find((fixture) => fixture.file.startsWith('02-'))!;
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
		expect(report).toContain('micro/plaque/relier');
	});

	it('has one CSV row per take × event × window × grid pair on the default profile', () => {
		const rows = readScores(defaultOut);
		// 4 chord takes × 1 event × 5 windows × 14 thresholds × 5 margins (the three recognized
		// fixtures left by the T9 re-blessing, plus the measured-scope take).
		expect(rows).toHaveLength(4 * 5 * 14 * 5);
		// On the default profile every row comes from the default pass.
		expect(rows.every((row) => row.pass === 'default')).toBe(true);
		// An attack decided early stops producing readings, so two grid windows can share the
		// same actual reading length; one row per grid window per grid pair still holds.
		const perGridPair = new Map<string, number>();
		for (const row of rows) {
			const key = `${row.takeId}|${row.eventIndex}|${row.threshold}|${row.margin}`;
			perGridPair.set(key, (perGridPair.get(key) ?? 0) + 1);
		}
		expect(perGridPair.size).toBe(4 * 70);
		for (const count of perGridPair.values()) {
			expect(count).toBe(5);
		}
	});

	it('reaches TAR 100 % on the plaque conditions at window 1000 ms, at their operating point', () => {
		const rows = readScores(defaultOut);
		const outcomes: Outcome[] = rows.map((row) => ({
			...row,
			relation: row.relation as Outcome['relation'],
			expectedBest: false
		}));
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

	it('adds the production first-final section, with the operating-point table and the causes', () => {
		const report = readFileSync(join(defaultOut, 'report.md'), 'utf8');
		expect(report).toContain('## Première décision finale (production)');
		const section = report.slice(
			report.indexOf('## Première décision finale (production)'),
			report.indexOf('## Conclusions')
		);
		// One block per pass, each holding the aggregate at the operating point and the cause
		// table (a « fausses stables » share is a wrong shape frozen by the three-readings rule).
		expect(section).toContain('Passe `default`');
		expect(section).toContain('Passe `wide`');
		expect(section).toContain('fausses stables');
		expect(section).toContain('dernière');
	});

	it('measures the profile from the ancrer roots and runs the measured pass on its condition only', () => {
		const report = readFileSync(join(bothOut, 'report.md'), 'utf8');
		expect(report).toMatch(/profil mesuré/i);
		// The measured pass exists for the chevalet-DI condition only; the other takes stay on 1/h.
		expect(report).toContain('di/plaque/relier/test-pin');
		const rows = readScores(bothOut);
		// The default pass covers all 4 chord takes; the measured pass adds the one matching take.
		expect(rows).toHaveLength(4 * 5 * 14 * 5 + 1 * 5 * 14 * 5);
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

describe('round delimiting at every event', () => {
	it('stops a struck root from feeding readings into the still-open chord round', () => {
		// An ancrer-style round: chord struck, then a lone root while the chord's round is still
		// open. The verifier closes the chord's (already decided) window at the root attack and
		// opens a new one still expecting the chord — root-only audio judged against chord
		// candidates — and those readings used to win the long-window selection of the chord
		// round. Delimiting the rounds at every event poses an empty expectation at the root,
		// so the chord round keeps only its own readings.
		const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-rounds-corpus-'));
		const outDir = mkdtempSync(join(tmpdir(), 'neckspert-rounds-out-'));
		const sampleRate = 16000;
		const wavName = 'ancrer_rounds_test.wav';
		const wav = new Float32Array(Math.round(4.6 * sampleRate));
		const add = (midi: number[], atSec: number, durationS: number) => {
			const signal = synthChordSignal(midi, sampleRate, { durationS });
			const from = Math.round(atSec * sampleRate);
			for (let i = 0; i < signal.length && from + i < wav.length; i++) wav[from + i] += signal[i];
		};
		// A root before the chord, the chord, then a lone root (B, foreign to the chord) struck
		// 1.8 s after it, still ringing when the take ends.
		add([57], 0.4, 1.0);
		add([57, 61, 64], 1.2, 2.0);
		add([59], 3.0, 1.5);
		writeWav(join(corpusDir, wavName), wav, sampleRate);
		const shape = { frets: [2, 2, 0], midi: [57, 61, 64] };
		const events = [
			rootEvent(0, 0.4, shape.frets, shape.midi),
			{
				...rootEvent(1, 1.2, shape.frets, shape.midi),
				kind: 'chord' as const,
				note: null,
				ringing: 'root',
				previous: null
			},
			{
				...rootEvent(2, 3.0, shape.frets, shape.midi),
				note: { string: 'B', fret: 0, midi: 59 }
			}
		];
		writeFileSync(
			join(corpusDir, 'ancrer_rounds_test.json'),
			JSON.stringify(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: 'ancrer-rounds-test',
					script: 'ancrer',
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate, builtInGain: 1 },
					guitar: 'test-rounds',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: wavName,
					events
				},
				null,
				'\t'
			)
		);
		runEvaluate(corpusDir, outDir, { click: 'subtract', profile: 'default' });
		const rows = readFileSync(join(outDir, 'scores.csv'), 'utf8')
			.trim()
			.split('\n')
			.slice(1)
			.map((line) => line.split(','))
			.filter(([takeId, eventIndex]) => takeId === 'ancrer-rounds-test' && eventIndex === '1');
		expect(rows.length, 'the chord event was swept').toBe(5 * 14 * 5);
		// Every reading of the chord round comes from the chord's own window: the root's
		// readings (windowMs of the root window and beyond) never replace them.
		expect(
			new Set(rows.map((row) => row[3])),
			'only the chord window reads the chord round'
		).toEqual(new Set(['200', '500', '700']));
		// At an open point (threshold 0, margin 0) every reading decides: the adopted first
		// reading judges the attack's own frames, whose median favors an inversion — the later
		// readings decide the expected chord.
		const open = rows.filter((row) => row[4] === '0' && row[5] === '0');
		expect(open.length).toBe(5);
		for (const row of open) {
			expect(row[6], `window ${row[3]} ms decides something`).not.toBe('none');
			expect(row[6], `window ${row[3]} ms stays in the chord's universe`).not.toBe('excluded');
		}
		for (const row of open.filter((row) => row[3] !== '200')) {
			expect(row[6], `window ${row[3]} ms decides the chord`).toBe('expected');
		}
	});
});

describe('the measured profile keyed per guitar', () => {
	it('measures one profile per ancrer guitar and applies each to its own guitar only', () => {
		// The protocol mandates « un profil par réglage de son »: two ancrer takes on different
		// guitars measure two different profiles, and each applies only to the chord takes of
		// its own guitar — a take whose guitar has no ancrer roots stays on 1/h.
		const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-guitars-corpus-'));
		const outDir = mkdtempSync(join(tmpdir(), 'neckspert-guitars-out-'));
		const sampleRate = 16000;
		for (const [guitar, midi] of [
			['pin-a', 57],
			['pin-b', 83]
		] as const) {
			const wavName = `ancrer_${guitar}.wav`;
			writeWav(join(corpusDir, wavName), synthChordSignal([midi], sampleRate, { durationS: 1.5 }), sampleRate);
			writeFileSync(
				join(corpusDir, `ancrer_${guitar}.json`),
				JSON.stringify(
					{
						format: 'neckspert-triads-corpus',
						version: 1,
						id: `ancrer-${guitar}`,
						script: 'ancrer',
						style: 'plaque',
						input: { kind: 'di', deviceLabel: 'test', sampleRate, builtInGain: 1 },
						guitar,
						tempoBpm: 150,
						countInBeats: 0,
						latencyMs: null,
						firstBeatSec: 0,
						wav: wavName,
						events: [
							{
								index: 0,
								kind: 'root',
								voicing: { chord: 'A', root: 'A', quality: 'major', rootString: 'G', frets: [2, 2, 0], midi: [57, 61, 64] },
								note: { string: 'G', fret: 2, midi },
								previous: null,
								ringing: 'none',
								beat: 1,
								timeSec: 0.3,
								ok: true
							}
						]
					},
					null,
					'\t'
				)
			);
		}
		// Chord takes of each measured guitar, plus one whose guitar has no ancrer roots.
		const fixture = RECOGNIZED.find((one) => one.file.startsWith('02-'))!;
		copyFileSync(join(FIXTURES_DIR, fixture.file), join(corpusDir, fixture.file));
		for (const guitar of ['pin-a', 'pin-b', 'pin-c']) {
			writeFileSync(
				join(corpusDir, `chord_${guitar}.json`),
				takeJson(
					{
						format: 'neckspert-triads-corpus',
						version: 1,
						id: `chord-${guitar}`,
						script: 'relier',
						style: fixture.style,
						input: { kind: 'di', deviceLabel: 'test', sampleRate, builtInGain: fixture.builtInGain },
						guitar,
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
		const summary = runEvaluate(corpusDir, outDir, { click: 'subtract', profile: 'both' });
		// Two measured profiles, one per guitar, and they differ.
		const profiles = Object.entries(summary.measuredProfiles);
		expect(profiles.map(([guitar]) => guitar).sort()).toEqual(['pin-a', 'pin-b']);
		expect(profiles[0][1]).not.toEqual(profiles[1][1]);
		// The report shows one profile per guitar.
		const report = readFileSync(join(outDir, 'report.md'), 'utf8');
		expect(report).toContain('pin-a');
		expect(report).toContain('pin-b');
		expect(report).toMatch(/pin-a[\s\S]*h1\.\.h10[\s\S]*pin-b/);
		// Each measured profile applies only to its own guitar's takes: the pin-a and pin-b
		// chord takes run both passes, the pin-c chord take runs the default pass alone.
		const rows = readFileSync(join(outDir, 'scores.csv'), 'utf8')
			.trim()
			.split('\n')
			.slice(1)
			.map((line) => line.split(','));
		for (const [guitar, measuredPasses] of [
			['chord-pin-a', 2],
			['chord-pin-b', 2],
			['chord-pin-c', 1]
		] as const) {
			const ofTake = rows.filter(([takeId]) => takeId === guitar);
			expect(new Set(ofTake.map((row) => row[7])).size, `${guitar} passes`).toBe(measuredPasses);
		}
	});
});

describe('the generated conclusions', () => {
	/** One judged outcome at a high point (threshold 0.9, margin 0.1: nothing crosses it). */
	function outcomeOf(
		relation: Outcome['relation'],
		condition: string,
		expectedBest = false
	): Outcome {
		return {
			condition,
			relation,
			windowMs: 250,
			takeId: 'take-1',
			eventIndex: 0,
			threshold: 0.9,
			margin: 0.1,
			expectedBest
		};
	}

	it('says what caps a condition whose judge knows and stays silent', () => {
		// Four non-decisions, three of them with the expected chord holding the best score under
		// the threshold: the corpus's « sait et se tait » phenomenon, said from the data.
		const lines = conclusionsOf([
			outcomeOf('none', 'cond-a', true),
			outcomeOf('none', 'cond-a', true),
			outcomeOf('none', 'cond-a', true),
			outcomeOf('none', 'cond-a', false),
			outcomeOf('excluded', 'cond-a')
		]);
		const joined = lines.join('\n');
		expect(joined).toContain('cible manquée');
		expect(joined).toContain('sait et se tait');
		expect(joined).toContain('75%');
		expect(joined).not.toContain('cible atteinte');
	});

	it('says when the expected chord never leads, not just that the threshold silenced it', () => {
		const lines = conclusionsOf([outcomeOf('none', 'cond-b'), outcomeOf('none', 'cond-b')]);
		expect(lines.join('\n')).toContain(`n'a jamais le meilleur score`);
		expect(lines.join('\n')).not.toContain('sait et se tait');
	});

	it('reads a TAR-0 point as deciding nothing, and a reached target as reached', () => {
		const lines = conclusionsOf([
			outcomeOf('none', 'cond-c'),
			outcomeOf('expected', 'cond-d'),
			outcomeOf('expected', 'cond-d')
		]);
		const joined = lines.join('\n');
		expect(joined).toContain('cond-c');
		expect(joined).toContain('rien ne décide');
		expect(joined).toContain('cible atteinte');
	});

	it('flags a condition whose guitar field is empty as a metadata artifact', () => {
		const lines = conclusionsOf([outcomeOf('expected', 'di/plaque/relier/')]);
		expect(lines.join('\n')).toContain('artefact de métadonnées');
		expect(lines.join('\n')).toContain('pas une condition sonore');
	});

	it('names the relations whose FAR exceeds the target', () => {
		const lines = conclusionsOf([
			outcomeOf('quality', 'cond-e'),
			outcomeOf('quality', 'cond-e'),
			outcomeOf('other', 'cond-e'),
			outcomeOf('none', 'cond-e')
		]);
		expect(lines.join('\n')).toContain('FAR au-dessus de la cible');
		expect(lines.join('\n')).toContain('quality');
	});
});

describe("the report's honesty sections", () => {
	let outDir: string;

	beforeAll(() => {
		// A four-take corpus exercising every honesty duty: a recognized chord take and a frozen
		// one that never decides (same condition — the target fails), a banc-style take whose
		// voicing sits outside the close-voicing universe (single-candidate production universe),
		// and an empty guitar field on the di takes.
		const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-honesty-corpus-'));
		outDir = mkdtempSync(join(tmpdir(), 'neckspert-honesty-out-'));
		const frozen = JSON.parse(
			readFileSync(join(FIXTURES_DIR, 'index.json'), 'utf8')
		).find((fixture: Fixture) => fixture.file.startsWith('11-')) as Fixture;
		for (const fixture of [RECOGNIZED.find((one) => one.file.startsWith('02-'))!, frozen]) {
			copyFileSync(join(FIXTURES_DIR, fixture.file), join(corpusDir, fixture.file));
			writeFileSync(
				join(corpusDir, `${fixture.file}.json`),
				takeJson(
					{
						format: 'neckspert-triads-corpus',
						version: 1,
						id: `honesty-${fixture.file.split('-')[0]}`,
						script: 'relier',
						style: fixture.style,
						input: {
							kind: fixture.input,
							deviceLabel: 'test',
							sampleRate: readWavFile(join(FIXTURES_DIR, fixture.file)).sampleRate,
							builtInGain: fixture.builtInGain
						},
						guitar: '',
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
		// A banc-style take: numeric root string, recorded frets (as played, off the close-voicing
		// positions) outside the close-voicing universe — the direct fallback builds a
		// single-candidate production universe.
		const sampleRate = 16000;
		const bancWav = 'banc_honesty.wav';
		writeWav(
			join(corpusDir, bancWav),
			synthChordSignal([57, 61, 64], sampleRate, { durationS: 1.5 }),
			sampleRate
		);
		writeFileSync(
			join(corpusDir, 'banc_honesty.json'),
			JSON.stringify(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: 'honesty-banc',
					script: 'banc',
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate, builtInGain: 1 },
					guitar: 'banc-guitar',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: bancWav,
					events: [
						{
							index: 0,
							kind: 'chord',
							voicing: {
								chord: 'A',
								root: 'A',
								quality: 'major',
								rootString: 5,
								frets: [12, 11, 9],
								midi: [57, 61, 64]
							},
							note: null,
							previous: null,
							ringing: 'none',
							beat: 1,
							timeSec: 0.4,
							ok: true
						}
					]
				},
				null,
				'\t'
			)
		);
		runEvaluate(corpusDir, outDir, { click: 'subtract', profile: 'default' });
	});

	it('concludes per condition on the target, from the data', () => {
		const report = readFileSync(join(outDir, 'report.md'), 'utf8');
		expect(report).toContain('## Conclusions');
		expect(report).toContain('TAR ≥ 95 %');
		expect(report).toContain('FAR ≤ 2 %');
		expect(report).toContain('cible manquée');
		expect(report).toContain(`n'a jamais le meilleur score`);
	});

	it('footnotes the structurally zero banc FAR and labels the empty-guitar artifact', () => {
		const report = readFileSync(join(outDir, 'report.md'), 'utf8');
		expect(report).toContain('candidat unique');
		expect(report).toContain('di/plaque/banc');
		expect(report).toContain('artefact de métadonnées');
	});

	it('accounts for the excluded events and the readings that never came', () => {
		const report = readFileSync(join(outDir, 'report.md'), 'utf8');
		expect(report).toContain('## Comptage');
		expect(report).toMatch(/3 accords jugés/);
	});
});

describe('the recorded previous of an event', () => {
	it('keeps an ancrer chord whose recorded previous is null in its own production universe', () => {
		// An ancrer-style take: root then chord, twice, the same A shape throughout. The corpus
		// records `previous: null` on every ancrer chord (a following root is the same shape —
		// nothing to exclude), so the harness must not invent one: recomputing it would strike
		// the second chord's own shape out of its production universe.
		const corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-prev-corpus-'));
		const outDir = mkdtempSync(join(tmpdir(), 'neckspert-prev-out-'));
		const sampleRate = 16000;
		const wavName = 'ancrer_prev_test.wav';
		// Root (one note) then chord, twice, each struck where its event says.
		const wav = new Float32Array(Math.round(4.8 * sampleRate));
		const add = (midi: number[], atSec: number, durationS: number) => {
			const signal = synthChordSignal(midi, sampleRate, { durationS });
			const from = Math.round(atSec * sampleRate);
			for (let i = 0; i < signal.length && from + i < wav.length; i++) wav[from + i] += signal[i];
		};
		add([57], 0.4, 1.0);
		add([57, 61, 64], 1.2, 1.0);
		add([57], 2.0, 1.0);
		add([57, 61, 64], 2.8, 2.0);
		writeWav(join(corpusDir, wavName), wav, sampleRate);
		const shape = { frets: [2, 2, 0], midi: [57, 61, 64] };
		const events = [
			rootEvent(0, 0.4, shape.frets, shape.midi),
			{
				...rootEvent(1, 1.2, shape.frets, shape.midi),
				kind: 'chord' as const,
				note: null,
				ringing: 'root',
				previous: null
			},
			rootEvent(2, 2.0, shape.frets, shape.midi),
			{
				...rootEvent(3, 2.8, shape.frets, shape.midi),
				kind: 'chord' as const,
				note: null,
				ringing: 'root',
				previous: null
			}
		];
		writeFileSync(
			join(corpusDir, 'ancrer_prev_test.json'),
			JSON.stringify(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: 'ancrer-prev-test',
					script: 'ancrer',
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate, builtInGain: 1 },
					guitar: 'test-prev',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: wavName,
					events
				},
				null,
				'\t'
			)
		);
		runEvaluate(corpusDir, outDir, { click: 'subtract', profile: 'default' });
		const rows = readFileSync(join(outDir, 'scores.csv'), 'utf8')
			.trim()
			.split('\n')
			.slice(1)
			.map((line) => line.split(','));
		for (const chordIndex of [1, 3]) {
			const ofChord = rows.filter(
				([takeId, eventIndex]) => takeId === 'ancrer-prev-test' && Number(eventIndex) === chordIndex
			);
			expect(ofChord.length, `chord event ${chordIndex} was read at all`).toBeGreaterThan(0);
			expect(
				ofChord.some((row) => row[6] === 'expected'),
				`chord event ${chordIndex} keeps its own shape among the candidates`
			).toBe(true);
		}
	});
});

describe('the judge-policy options of the harness (plan T7)', () => {
	/**
	 * The selection's candidates ride the same harness with the verifier's new options: the CLI
	 * `--pooling` and `--first-reading` must reach `replay` — observable as a sweep that changes
	 * with the option on a synthetic take (bit-identical output if the option were dropped).
	 */
	let corpusDir: string;
	let defaultCsv: string;
	let earlyCsv: string;
	let maxCsv: string;
	let report: string;

	beforeAll(() => {
		corpusDir = mkdtempSync(join(tmpdir(), 'neckspert-policy-corpus-'));
		for (const fixture of RECOGNIZED.slice(0, 2)) {
			copyFileSync(join(FIXTURES_DIR, fixture.file), join(corpusDir, fixture.file));
			writeFileSync(
				join(corpusDir, `${fixture.file}.json`),
				takeJson(
					{
						format: 'neckspert-triads-corpus',
						version: 1,
						id: `policy-${fixture.take}`,
						script: 'relier',
						style: fixture.style,
						input: {
							kind: fixture.input,
							deviceLabel: 'test',
							sampleRate: readWavFile(join(corpusDir, fixture.file)).sampleRate,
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
		const run = (options: Parameters<typeof runEvaluate>[2], dir: string) => {
			const outDir = mkdtempSync(join(tmpdir(), dir));
			runEvaluate(corpusDir, outDir, options);
			return readFileSync(join(outDir, 'scores.csv'), 'utf8');
		};
		defaultCsv = run({ click: 'subtract', profile: 'default' }, 'neckspert-policy-default-');
		earlyCsv = run(
			{ click: 'subtract', profile: 'default', firstReadingMs: 250 },
			'neckspert-policy-early-'
		);
		maxCsv = run(
			{ click: 'subtract', profile: 'default', pooling: 'max' },
			'neckspert-policy-max-'
		);
		const outDir = mkdtempSync(join(tmpdir(), 'neckspert-policy-report-'));
		runEvaluate(corpusDir, outDir, {
			click: 'subtract',
			profile: 'default',
			pooling: 'per-frame',
			firstReadingMs: 200
		});
		report = readFileSync(join(outDir, 'report.md'), 'utf8');
	});

	it('plumbs --first-reading to replay: the sweep reads the asked first reading', () => {
		// The default first reading is the adopted 200 ms; asking 250 moves it a grid step
		// later (the next reading reads 300 either way), so the grid-200 column — and with it
		// some sweep rows — changes.
		expect(earlyCsv).not.toBe(defaultCsv);
		const at200 = (csv: string) =>
			csv.split('\n').slice(1).filter((line) => line.split(',')[3] === '200');
		expect(at200(earlyCsv)).not.toEqual(at200(defaultCsv));
	});

	it('plumbs --pooling to replay: the sweep judges the asked policy, not the per-frame default', () => {
		expect(maxCsv).not.toBe(defaultCsv);
	});

	it('names the options in the report arguments', () => {
		expect(report).toContain('--pooling=per-frame');
		expect(report).toContain('--first-reading=200');
	});

	it('plumbs --aggregation to replay: the per-frame sweep aggregates by max (plan T8)', () => {
		// A take the two aggregations read differently: a D major arpeggio whose notes land one
		// by one inside the first reading — the median of the per-frame scores stays on a
		// partial-chord candidate, the max catches the whole-chord frames (the verifier spec
		// pins the reading-level effect; this pins the CLI option reaching `replay`).
		const arpeggioDir = mkdtempSync(join(tmpdir(), 'neckspert-agg-corpus-'));
		const sampleRate = readWavFile(join(FIXTURES_DIR, RECOGNIZED[0].file)).sampleRate;
		const wav = new Float32Array(sampleRate * 4);
		[57, 62, 66].forEach((midi, i) => {
			const note = synthChordSignal([midi], sampleRate, {
				durationS: 4,
				attackS: 0.5 + i * 0.1
			});
			const gain = [1, 1.8, 3.2][i];
			for (let j = 0; j < wav.length; j++) wav[j] += (note[j] ?? 0) * gain;
		});
		writeWav(join(arpeggioDir, 'arp.wav'), wav, sampleRate);
		writeFileSync(
			join(arpeggioDir, 'arp.wav.json'),
			JSON.stringify(
				{
					format: 'neckspert-triads-corpus',
					version: 1,
					id: 'agg-arp',
					script: 'relier',
					style: 'plaque',
					input: { kind: 'di', deviceLabel: 'test', sampleRate, builtInGain: 1 },
					guitar: '—',
					tempoBpm: 150,
					countInBeats: 0,
					latencyMs: null,
					firstBeatSec: 0,
					wav: 'arp.wav',
					events: [
						{
							index: 0,
							kind: 'chord',
							voicing: {
								chord: 'D',
								root: 'D',
								quality: 'major',
								rootString: 'G',
								frets: [2, 3, 2],
								midi: [57, 62, 66]
							},
							note: null,
							previous: null,
							'ringing': 'none',
							beat: 1,
							timeSec: 0.5,
							ok: true
						}
					]
				},
				null,
				'\t'
			)
		);
		const runCsv = (aggregation?: 'median' | 'max') => {
			const outDir = mkdtempSync(join(tmpdir(), 'neckspert-agg-run-'));
			runEvaluate(arpeggioDir, outDir, {
				click: 'subtract',
				profile: 'default',
				pooling: 'per-frame',
				...(aggregation ? { aggregation } : {})
			});
			return {
				csv: readFileSync(join(outDir, 'scores.csv'), 'utf8'),
				report: readFileSync(join(outDir, 'report.md'), 'utf8')
			};
		};
		const medianRun = runCsv();
		const maxRun = runCsv('max');
		expect(maxRun.csv).not.toBe(medianRun.csv);
		expect(maxRun.report).toContain('--aggregation=max');
	});
});

describe('the judge-policy CLI parsing', () => {
	it('parses --pooling and --first-reading, and rejects unknown values', () => {
		expect(parseCli(['a', 'b', '--pooling=median', '--first-reading=200']).options).toEqual({
			click: 'subtract',
			profile: 'default',
			pooling: 'median',
			firstReadingMs: 200
		});
		expect(() => parseCli(['a', 'b', '--pooling=mean'])).toThrow(/pooling/i);
		expect(() => parseCli(['a', 'b', '--first-reading=0'])).toThrow(/first-reading/i);
		expect(() => parseCli(['a', 'b', '--first-reading=soon'])).toThrow(/first-reading/i);
	});

	it('parses --aggregation and rejects unknown values (plan T8)', () => {
		expect(parseCli(['a', 'b', '--aggregation=max']).options).toEqual({
			click: 'subtract',
			profile: 'default',
			aggregation: 'max'
		});
		expect(() => parseCli(['a', 'b', '--aggregation=mean'])).toThrow(/aggregation/i);
	});
});
