// Durable tests (ported from the spike `spike/triades-detection`).

import { describe, expect, it } from 'vitest';
import { parseTriad, voicingsOf, voicingLabel } from './triads';

describe('voicingsOf', () => {
	it('lists the close voicings of D on G-B-E up the neck', () => {
		const shapes = voicingsOf(parseTriad('D'));
		expect(shapes.map((v) => [v.rootString, v.frets, v.midi])).toEqual([
			['B', [2, 3, 2], [57, 62, 66]],
			['G', [7, 7, 5], [62, 66, 69]],
			['E', [11, 10, 10], [66, 69, 74]],
			['B', [14, 15, 14], [69, 74, 78]]
		]);
	});

	it('plays the first inversion of Em on the open strings', () => {
		const open = voicingsOf(parseTriad('Em')).find((v) => v.frets.every((f) => f === 0));
		expect(open?.rootString).toBe('E');
	});

	it('names the inversion by the string carrying the root', () => {
		expect(voicingLabel(voicingsOf(parseTriad('F#m'))[0])).toMatch(/^F#m · fondamentale sur /);
	});
});
