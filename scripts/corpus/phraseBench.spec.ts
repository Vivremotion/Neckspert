import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBench, type BenchOptions } from './phraseBench';
import { encodeWav } from './wavWrite';
import { plucks } from '../../src/lib/infrastructure/audio/attacks/testing/signals';

function writeTake(dir: string, overrides: Record<string, unknown> = {}): string {
	const sampleRate = 44100;
	const samples = plucks({
		rate: sampleRate,
		durationS: 2.5,
		attacksS: [0.0, 0.6, 1.2, 1.8],
		hz: 440
	});
	const wavPath = join(dir, 'take.wav');
	writeFileSync(wavPath, encodeWav(samples, sampleRate));

	const annotations = {
		version: 1,
		takes: [
			{
				id: 'take-001',
				wav: 'take.wav',
				tempoBpm: 100,
				grid: {
					beatsPerBar: 4,
					bars: 1,
					chords: [
						{ bar: 1, beat: 1, symbol: 'Dm7' },
						{ bar: 1, beat: 2, symbol: 'G7' }
					]
				},
				latencyMs: 0,
				origin: 'test',
				clicks: [
					{ timeSec: 0.0, beat: 1 },
					{ timeSec: 0.6, beat: 2 },
					{ timeSec: 1.2, beat: 3 },
					{ timeSec: 1.8, beat: 4 }
				],
				attacks: [
					{ timeSec: 0.0, midi: 69, rangeIndex: 0 },
					{ timeSec: 0.6, midi: 71, rangeIndex: 1 },
					{ timeSec: 1.2, midi: 69, rangeIndex: 1 },
					{ timeSec: 1.8, midi: 67, rangeIndex: 1 }
				],
				...overrides
			}
		]
	};
	const annotationsPath = join(dir, 'annotations.json');
	writeFileSync(annotationsPath, JSON.stringify(annotations, null, 2));
	return annotationsPath;
}

describe('runBench', () => {
	it('produces a JSON report and a summary for a valid annotation file', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const annotationsPath = writeTake(dir);
		const outDir = join(dir, 'out');

		const result = await runBench({
			annotationsPath,
			outDir,
			divisions: [1, 2, 3, 4],
			windowMs: 30,
			matchThresholdMs: 150
		});

		expect(result.reportPath).toBe(join(outDir, 'report.json'));
		expect(existsSync(result.reportPath)).toBe(true);
		expect(existsSync(join(outDir, 'summary.md'))).toBe(true);

		const report = JSON.parse(readFileSync(result.reportPath, 'utf8'));
		expect(report.version).toBe(1);
		expect(report.takes).toHaveLength(1);
		expect(report.takes[0].id).toBe('take-001');
		expect(report.takes[0].idealClock).toBeDefined();
		expect(report.takes[0].audioChain).toBeDefined();
		expect(report.summary).toBeDefined();
	});

	it('the ideal clock path matches all ground truth attacks', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const annotationsPath = writeTake(dir);
		const outDir = join(dir, 'out');

		await runBench({
			annotationsPath,
			outDir,
			divisions: [1, 2, 3, 4],
			windowMs: 30,
			matchThresholdMs: 150
		});

		const report = JSON.parse(readFileSync(join(outDir, 'report.json'), 'utf8'));
		const ideal = report.takes[0].idealClock;
		expect(ideal.truthAttacks).toBe(4);
		expect(ideal.matched).toBe(4);
		expect(ideal.losses).toBe(0);
	});

	it('writes a summary with explicit denominators', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const annotationsPath = writeTake(dir);
		const outDir = join(dir, 'out');

		await runBench({
			annotationsPath,
			outDir,
			divisions: [1, 2, 3, 4],
			windowMs: 30,
			matchThresholdMs: 150
		});

		const summary = readFileSync(join(outDir, 'summary.md'), 'utf8');
		expect(summary).toContain('take-001');
		expect(summary).toContain('ideal');
		expect(summary).toContain('audio');
	});

	it('refuses an invalid annotation file with an actionable message', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const badPath = join(dir, 'bad.json');
		writeFileSync(badPath, JSON.stringify({ version: 99, takes: [] }));

		await expect(
			runBench({
				annotationsPath: badPath,
				outDir: join(dir, 'out'),
				divisions: [1, 2, 3, 4],
				windowMs: 30,
				matchThresholdMs: 150
			})
		).rejects.toThrow(/version/);
	});

	it('refuses a missing annotation file', async () => {
		await expect(
			runBench({
				annotationsPath: '/nonexistent/annotations.json',
				outDir: join(tmpdir(), 'out'),
				divisions: [1, 2, 3, 4],
				windowMs: 30,
				matchThresholdMs: 150
			})
		).rejects.toThrow();
	});

	it('supports both window values (30 and 20 ms)', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
		const annotationsPath = writeTake(dir);

		for (const windowMs of [30, 20]) {
			const outDir = join(dir, `out-${windowMs}`);
			await runBench({
				annotationsPath,
				outDir,
				divisions: [1, 2, 3, 4],
				windowMs,
				matchThresholdMs: 150
			});
			const report = JSON.parse(readFileSync(join(outDir, 'report.json'), 'utf8'));
			expect(report.takes[0].windowMs).toBe(windowMs);
		}
	});

	it('supports multiple tempos', async () => {
		for (const tempoBpm of [80, 100, 120]) {
			const dir = mkdtempSync(join(tmpdir(), 'phrase-bench-'));
			const annotationsPath = writeTake(dir, { tempoBpm });
			const outDir = join(dir, 'out');
			await runBench({
				annotationsPath,
				outDir,
				divisions: [1, 2, 3, 4],
				windowMs: 30,
				matchThresholdMs: 150
			});
			const report = JSON.parse(readFileSync(join(outDir, 'report.json'), 'utf8'));
			expect(report.takes[0].tempoBpm).toBe(tempoBpm);
		}
	});
});
