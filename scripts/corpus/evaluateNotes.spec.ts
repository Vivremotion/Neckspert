import { expect, it } from 'vitest';
import { fastRun, scoreNotes, anchorLabelMismatch } from './evaluateNotes';

it('scores the first answer only, keeping duplicates and unrelated attacks visible', () => {
	const targets = [
		{ time: 1, midis: [40], contested: true },
		{ time: 2, midis: [57, 69], contested: true },
		{ time: 3, midis: [41] }
	];
	const heard = [
		{ time: 1, midi: 52 },
		{ time: 1, midi: 40 },
		{ time: 2, midi: 69 },
		{ time: 4, midi: 41 }
	];
	expect(scoreNotes(targets, heard, [2])).toEqual({
		total: 3,
		correct: 1,
		wrong: 1,
		missed: 1,
		extra: 2,
		duplicates: 1,
		alsoRejected: 1,
		contested: 2,
		recovered: 1
	});
});

it('counts an earlier wrong note in the recorded response zone even if the beat is right', () => {
	const targets = [{ time: 5, midis: [60], zone: { opensS: 2.3, captureEndS: 5.75 } }];
	expect(
		scoreNotes(
			targets,
			[
				{ time: 3, midi: 59 },
				{ time: 5, midi: 60 }
			],
			[]
		).wrong
	).toBe(1);
});

it('packs the energy rises, including a late pluck, at sixteenths at 150 bpm', () => {
	const samples = new Float32Array(4000);
	samples.fill(0.1, 800, 1100);
	samples.fill(0.2, 2900, 3100);
	const run = fastRun({ samples, sampleRate: 1000 }, [
		{ time: 0.8, midis: [40] },
		{ time: 2.7, midis: [41] }
	]);
	expect(run.targets.map((t) => t.time)).toEqual([0.25, 0.35]);
	expect(run.samples[260]).toBeCloseTo(0.1);
	expect(run.samples[360]).toBeCloseTo(0.2);
});

it('flags an anchor whose file name disagrees with the annotated triad', () => {
	expect(anchorLabelMismatch('ancrer_Dm_plaque_di_1.json', 'F#m')).toBe(true);
	expect(anchorLabelMismatch('ancrer_Fsm_plaque_di_1.json', 'F#m')).toBe(false);
});
