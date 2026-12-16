import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { loadTake, type LoadedTake, type TakeEvent } from './loadTake';
import { gapTable, gapVerdict, parseCli, runJumelles } from './jumelles';
import { writeWav } from './wavWrite';

/** Every fixture runs at the interface's own rate, as the corpus records them. */
const RATE = 16_000;
/** The script path the CLI tests spawn, as the brief's usage line runs it. */
const SCRIPT = fileURLToPath(new URL('./jumelles.ts', import.meta.url));

/** midi 45 = A2 (110 Hz), midi 52 = E3 (164.81 Hz): distinct sines, one per matrix string. */
const FREQ_BY_MIDI: Record<number, number> = { 45: 110.0, 52: 164.81 };

/** One matrix take: a `noter` take holding a single lone note (one take per corde). */
function writeMatrixTake(
	dir: string,
	id: string,
	guitar: string,
	inputKind: string,
	string: number,
	midi: number
): void {
	const timeSec = 1.0;
	const samples = new Float32Array(Math.round(2.0 * RATE));
	const freq = FREQ_BY_MIDI[midi];
	for (let i = Math.round(timeSec * RATE); i < samples.length; i++) {
		const t = (i - timeSec * RATE) / RATE;
		samples[i] = 0.4 * Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / 0.2);
	}
	writeWav(join(dir, `${id}.wav`), samples, RATE);
	const event: TakeEvent = {
		index: 0,
		kind: 'root',
		voicing: {
			chord: 'A',
			root: 'A',
			quality: 'major',
			rootString: string,
			frets: [0],
			midi: [midi]
		},
		note: { string, fret: 0, midi },
		previous: null,
		ringing: 'none',
		beat: 1,
		timeSec,
		ok: true
	};
	writeFileSync(
		join(dir, `${id}.json`),
		JSON.stringify(
			{
				format: 'neckspert-triads-corpus',
				version: 1,
				id,
				script: 'noter',
				style: 'seule',
				guitar,
				input: { kind: inputKind, deviceLabel: 'test', sampleRate: RATE },
				tempoBpm: 120,
				beatsPerBar: 4,
				countInBeats: 0,
				latencyMs: null,
				firstBeatSec: 0.5,
				wav: `${id}.wav`,
				events: [event]
			},
			null,
			'\t'
		)
	);
}

/** One chord event of a real take, whose voicing draws its notes from the matrix. */
function chordEvent(index: number, timeSec: number, midi: number[], ok = true): TakeEvent {
	return {
		index,
		kind: 'chord',
		voicing: { chord: 'A', root: 'A', quality: 'major', rootString: 6, frets: [0, 0, 0], midi },
		note: null,
		previous: null,
		ringing: 'none',
		beat: 1 + index,
		timeSec,
		ok
	};
}

/** A real protocol take, with the metadata the twin must copy verbatim. */
function writeRealTake(dir: string, id: string, guitar: string, inputKind: string): LoadedTake {
	const events = [chordEvent(0, 1.0, [45, 52]), chordEvent(1, 3.0, [45, 52], false)];
	const take = {
		format: 'neckspert-triads-corpus',
		version: 1,
		id,
		script: 'relier',
		style: 'plaque',
		guitar,
		input: {
			kind: inputKind,
			deviceLabel: 'test',
			sampleRate: RATE,
			builtInGain: 1.5,
			channelCount: 2
		},
		tempoBpm: 120,
		beatsPerBar: 4,
		countInBeats: 4,
		latencyMs: 12,
		firstBeatSec: 0.5,
		durationSec: 6,
		wav: `${id}.wav`,
		events
	};
	// The twin synthesis reads the real take's events and metadata only — its wav never loads.
	writeFileSync(join(dir, `${id}.json`), JSON.stringify(take, null, '\t'));
	return loadTake(dir, `${id}.json`);
}

const root = mkdtempSync(join(tmpdir(), 'jumelles-'));
const corpusDir = join(root, 'corpus');
const matrixDir = join(root, 'matrix');
const outDir = join(root, 'out');
const gapOutDir = join(root, 'out-gap');
for (const dir of [corpusDir, matrixDir, gapOutDir]) mkdirSync(dir, { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('runJumelles', () => {
	it('writes the twin of each real take: style suffixed, events identical, metadata and duration copied', () => {
		writeMatrixTake(matrixDir, 'matrice_g6', 'Test', 'di', 6, 45);
		writeMatrixTake(matrixDir, 'matrice_g5', 'Test', 'di', 5, 52);
		const real = writeRealTake(corpusDir, 'jumeau_a', 'Test', 'di');

		const summary = runJumelles(corpusDir, matrixDir, outDir);

		expect(summary.twins).toEqual(['jumeau_a_synth']);
		expect(existsSync(join(outDir, 'jumeau_a_synth.json'))).toBe(true);
		const twin = loadTake(outDir, 'jumeau_a_synth.json');
		expect(twin.meta.id).toBe('jumeau_a_synth');
		expect(twin.meta.style).toBe('plaque-synth');
		expect(twin.events).toEqual(real.events);
		// The twin copies the real take's calibration metadata.
		expect(twin.meta.latencyMs).toBe(real.meta.latencyMs);
		expect(twin.meta.firstBeatSec).toBe(real.meta.firstBeatSec);
		expect(twin.meta.tempoBpm).toBe(real.meta.tempoBpm);
		// The input verbatim, builtInGain included: the judge applies it, and a twin judged
		// at another gain than its real twin would open a spurious systematic twin gap.
		expect(twin.meta.input).toEqual({
			kind: 'di',
			deviceLabel: 'test',
			sampleRate: RATE,
			builtInGain: 1.5,
			channelCount: 2
		});
		// The wav is synthesized at the real take's duration (6 s) and rate.
		expect(existsSync(twin.meta.wav)).toBe(true);
		expect(readFileSync(twin.meta.wav).length).toBe(44 + 6 * RATE * 2);
	});

	it('pools every matrix take of the combination (one per corde), not just one', () => {
		// The real take's voicing needs midi 45 (string 6) AND midi 52 (string 5): the twin
		// exists only if both matrix takes of the combination were sliced and pooled.
		writeRealTake(corpusDir, 'jumeau_b', 'Test', 'di');
		const summary = runJumelles(corpusDir, matrixDir, outDir);
		expect(summary.twins).toContain('jumeau_b_synth');
	});

	it('does not twin a noter matrix take found in the corpus directory', () => {
		// A matrix take in corpusDir is the twins' own raw material: its combination has a
		// matrix, so without the filter it would get a meaningless twin of itself.
		writeMatrixTake(corpusDir, 'matrice_egaree', 'Test', 'di', 6, 45);
		writeRealTake(corpusDir, 'jumeau_e', 'Test', 'di');
		const summary = runJumelles(corpusDir, matrixDir, outDir);
		expect(summary.twins).toContain('jumeau_e_synth');
		expect(summary.twins).not.toContain('matrice_egaree_synth');
	});

	it('fails listing the missing combinations and writes no partial twin', () => {
		const soloOut = join(root, 'out-solo');
		mkdirSync(soloOut, { recursive: true });
		writeRealTake(corpusDir, 'jumeau_c', 'Test', 'di');
		writeRealTake(corpusDir, 'jumeau_d', 'Autre', 'mic');

		const result = spawnSync(
			process.execPath,
			[
				'--experimental-transform-types',
				'--import',
				'./scripts/corpus/register-extensionless.mjs',
				SCRIPT,
				corpusDir,
				matrixDir,
				soloOut
			],
			{ encoding: 'utf8' }
		);

		expect(result.status).not.toBe(0);
		expect(`${result.stderr}\n${result.stdout}`).toContain('Autre/mic');
		// The matched take's twin must not have been written either: no partial output.
		expect(readdirSync(soloOut)).toEqual([]);
	});
});

describe('the --gap report', () => {
	it('prints the TAR per relation and condition, real vs synth, with the gap and verdict', () => {
		// Two fake rows per key (same take, paired by removing the `_synth` suffix): the real
		// side decides `other` once out of 2, the synth never — a 50-point gap. The two sides
		// carry the conditions evaluate.ts actually writes: the twin's style segment is
		// suffixed `-synth`, the rest of the condition is shared.
		const csv = [
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			'jumeau_x,0,di/plaque/relier/Test,final,0.5,0.1,other,default',
			'jumeau_x,0,di/plaque/relier/Test,final,0.5,0.1,none,default',
			'jumeau_x_synth,0,di/plaque-synth/relier/Test,final,0.5,0.1,none,default',
			'jumeau_x_synth,0,di/plaque-synth/relier/Test,final,0.5,0.1,none,default',
			// Two more windows: numeric windows keep the harness's own order (500 before 1000,
			// which a lexical string sort would flip).
			'jumeau_x,0,di/plaque/relier/Test,500,0.5,0.1,other,default',
			'jumeau_x,0,di/plaque/relier/Test,500,0.5,0.1,none,default',
			'jumeau_x_synth,0,di/plaque-synth/relier/Test,500,0.5,0.1,none,default',
			'jumeau_x_synth,0,di/plaque-synth/relier/Test,500,0.5,0.1,none,default',
			'jumeau_x,0,di/plaque/relier/Test,1000,0.5,0.1,other,default',
			'jumeau_x,0,di/plaque/relier/Test,1000,0.5,0.1,none,default',
			'jumeau_x_synth,0,di/plaque-synth/relier/Test,1000,0.5,0.1,none,default',
			'jumeau_x_synth,0,di/plaque-synth/relier/Test,1000,0.5,0.1,none,default'
		].join('\n');

		const table = gapTable(csv);

		expect(table).toContain('| condition | fenêtre | passe | relation |');
		expect(table).toMatch(
			/\| di\/plaque\/relier\/Test \| final \| default \| other \| 50% \(1\/2\) \| 0% \(0\/2\) \| 50 \| diagnostic seulement \|/
		);
		expect(table.indexOf('| di/plaque/relier/Test | 500 |')).toBeGreaterThan(-1);
		expect(table.indexOf('| di/plaque/relier/Test | 500 |')).toBeLessThan(
			table.indexOf('| di/plaque/relier/Test | 1000 |')
		);
	});

	it('pairs a real take and its twin whose conditions differ exactly as evaluate.ts writes them', () => {
		// Regression: the pair key used to carry the raw condition, and a twin's condition
		// embeds the `-synth` style — the table then threw on the very file its own producer
		// writes. Both sides here differ ONLY the way `conditionOf` (evaluate.ts) makes them.
		const csv = [
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			'prise,0,di/arpege/ancrer/Strat,final,0.5,0.1,expected,default',
			'prise_synth,0,di/arpege-synth/ancrer/Strat,final,0.5,0.1,expected,default'
		].join('\n');

		const table = gapTable(csv);

		expect(table).toContain('| di/arpege/ancrer/Strat | final | default | expected | 100% (1/1) |');
		expect(table).toContain('0 | instrument de mesure |');
	});

	it('reads the gap at the condition’s operating point, not averaged over the sweep grid', () => {
		// Two grid points. At 0.5/0.1 the real side decides `expected` (TAR 100 %, feasible), at
		// 0.9/0.3 it decides `none`. The operating point is 0.5/0.1, so the gap there is 100
		// points — averaging both points would read 50 % vs 50 %, a 0-point gap.
		const csv = [
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			'prise,0,di/plaque/relier/Test,final,0.5,0.1,expected,default',
			'prise,0,di/plaque/relier/Test,final,0.9,0.3,none,default',
			'prise_synth,0,di/plaque-synth/relier/Test,final,0.5,0.1,none,default',
			'prise_synth,0,di/plaque-synth/relier/Test,final,0.9,0.3,expected,default'
		].join('\n');

		const table = gapTable(csv);

		expect(table).toMatch(/\| expected \| 100% \(1\/1\) \| 0% \(0\/1\) \| 100 \|/);
		expect(table).not.toContain('50% (1/2)');
	});

	it('reports each profile pass separately instead of merging them', () => {
		// Same pair in both passes: `default` decides expected on the real side only, `measured`
		// decides it on both — two rows, one per pass, not one averaged row.
		const csv = [
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			'prise,0,di/plaque/relier/Test,final,0.5,0.1,expected,default',
			'prise_synth,0,di/plaque-synth/relier/Test,final,0.5,0.1,none,default',
			'prise,0,di/plaque/relier/Test,final,0.5,0.1,expected,measured',
			'prise_synth,0,di/plaque-synth/relier/Test,final,0.5,0.1,expected,measured'
		].join('\n');

		const table = gapTable(csv);

		expect(table).toMatch(
			/\| di\/plaque\/relier\/Test \| final \| default \| expected \| 100% \(1\/1\) \| 0% \(0\/1\) \| 100 \|/
		);
		expect(table).toMatch(
			/\| di\/plaque\/relier\/Test \| final \| measured \| expected \| 100% \(1\/1\) \| 100% \(1\/1\) \| 0 \| instrument de mesure \|/
		);
	});

	it('keeps `excluded` rows out of every denominator, as the harness’s TAR does', () => {
		// One judged row plus one `excluded` row per side: the rates read 100 % (1/1), not
		// 50 % (1/2) — `excluded` is counted apart in the harness, and stays apart here.
		const csv = [
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			'prise,0,di/plaque/relier/Test,final,0.5,0.1,expected,default',
			'prise,1,di/plaque/relier/Test,final,0.5,0.1,excluded,default',
			'prise_synth,0,di/plaque-synth/relier/Test,final,0.5,0.1,expected,default',
			'prise_synth,1,di/plaque-synth/relier/Test,final,0.5,0.1,excluded,default'
		].join('\n');

		const table = gapTable(csv);

		expect(table).toContain('| expected | 100% (1/1) | 100% (1/1) | 0 | instrument de mesure |');
		expect(table).not.toContain('50% (1/2)');
		expect(table).not.toContain('| excluded |');
	});

	it('leaves unpaired keys out of the table even under the shared condition', () => {
		const csv = [
			'takeId,eventIndex,condition,windowMs,threshold,margin,relation,pass',
			'seule,0,di/plaque/relier/Test,final,0.5,0.1,expected,default'
		].join('\n');

		expect(() => gapTable(csv)).toThrow(/No paired real\/synth keys/);
	});

	it('reads the subcommand arguments: --gap <scoresCsv>, else <corpusDir> <matrixDir> <outDir>', () => {
		expect(parseCli(['--gap', 'scores.csv'])).toEqual({ mode: 'gap', scoresCsv: 'scores.csv' });
		expect(parseCli(['a', 'b', 'c'])).toEqual({
			mode: 'jumelles',
			corpusDir: 'a',
			matrixDir: 'b',
			outDir: 'c'
		});
		expect(() => parseCli(['--gap'])).toThrow();
		expect(() => parseCli(['a', 'b'])).toThrow();
		expect(() => parseCli(['a', 'b', 'c', 'd'])).toThrow();
	});

	it('verdicts the spec table: < 2 points instrument, 2–5 barre d’erreur, > 5 diagnostic', () => {
		expect(gapVerdict(0)).toBe('instrument de mesure');
		expect(gapVerdict(1.9)).toBe('instrument de mesure');
		expect(gapVerdict(2)).toBe("barre d'erreur à rapporter");
		expect(gapVerdict(5)).toBe("barre d'erreur à rapporter");
		expect(gapVerdict(5.1)).toBe('diagnostic seulement');
	});
});
