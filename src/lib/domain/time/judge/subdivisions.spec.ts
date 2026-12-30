import { describe, expect, it } from 'vitest';
import { Fraction } from '../fraction';
import { BEAT_RESOLUTION } from '../meter';
import { F, mapAt } from '../modes/testing/plans';
import type { TempoMap } from '../tempoMap';
import { subdivisionTimes } from './subdivisions';

describe('subdivisionTimes', () => {
	const map = mapAt(100);
	/** Seconds from the map's origin, in ms, rounded only here in the assertion. */
	const ms = (m: TempoMap, start: Fraction, end: Fraction, divisions: readonly number[]) =>
		subdivisionTimes(m, start, end, divisions).map((t) => Math.round((t - m.origin) * 1000));

	it('combines only the written divisions', () => {
		// At 100 bpm, origin 0.1 s, a quarter lasts 600 ms.
		expect(ms(map, F(0), F(1, 4), [1, 2, 3, 4])).toEqual([0, 150, 200, 300, 400, 450]);
		expect(ms(map, F(1, 16), F(5, 16), [1, 2, 3, 4])).toEqual([150, 200, 300, 400, 450, 600]);
	});

	it('changes tempo without duplicating the seam', () => {
		const changed = map.withSegment({ at: F(1), unit: F(1, 4), bpm: 60 });
		// Croches around the seam at position 1 (2400 ms): the grid keeps its phase on
		// both sides and the seam itself appears once.
		const msAroundSeam = subdivisionTimes(changed, F(3, 4), F(5, 4), [2]).map((t) =>
			Math.round((t - changed.origin) * 1000)
		);
		expect(msAroundSeam).toEqual([1800, 2100, 2400, 2900]);
		expect(msAroundSeam.filter((v) => v === 2400)).toHaveLength(1);
	});

	it('deduplicates repeated divisions', () => {
		expect(ms(map, F(0), F(1, 4), [2, 2, 4, 4])).toEqual(ms(map, F(0), F(1, 4), [2, 4]));
	});

	it('refuses zero, fractional and too large divisions', () => {
		expect(() => subdivisionTimes(map, F(0), F(1), [2, 0])).toThrow(RangeError);
		expect(() => subdivisionTimes(map, F(0), F(1), [1.5])).toThrow(RangeError);
		expect(() => subdivisionTimes(map, F(0), F(1), [BEAT_RESOLUTION + 1])).toThrow(RangeError);
	});

	it('refuses a reversed interval and an empty list of divisions', () => {
		expect(() => subdivisionTimes(map, F(1, 4), F(0), [1])).toThrow(RangeError);
		expect(() => subdivisionTimes(map, F(0), F(0), [1])).toThrow(RangeError);
		expect(() => subdivisionTimes(map, F(0), F(1), [])).toThrow(RangeError);
	});

	it('refuses an excessive interval before expanding it', () => {
		// 400 whole notes at 960 divisions of the quarter: over the candidate cap.
		expect(() => subdivisionTimes(map, F(0), F(400), [BEAT_RESOLUTION])).toThrow(RangeError);
	});
});
