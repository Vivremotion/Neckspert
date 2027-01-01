import { describe, expect, it } from 'vitest';
import { gridById, gridChanges } from '$lib/domain/grid';
import { gridPlacement } from './gridScroll';

/** The line of iohefy-a: each change's place, its symbol its words. */
const IOHEFY = gridChanges(gridById('iohefy-a')).map(({ at, length, symbol }) => ({
	at,
	length,
	label: symbol,
	way: null
}));

/** iohefy-a started on beat 8: Dm7 on 8, G7 on 12, Dm7 on 16, G7 on 20, Cmaj7 on 24… */
function placement(
	index: number,
	nowBeat: number,
	history: { beatIndex: number; verdict: 'perfect' | 'wrong' }[] = []
) {
	return gridPlacement(
		{ rounds: IOHEFY, beatsPerBar: 4, index, anchorBeat: 8 + IOHEFY[index].at, history },
		{ nowBeat, visibleBars: 4 }
	);
}

describe('gridPlacement', () => {
	it('gives the change on show, the next one, and the bars from the current one', () => {
		const p = placement(1, 12.2);
		expect(p.current).toBe(1);
		expect(p.next).toBe(2);
		expect(p.bars.map((bar) => bar.bar)).toEqual([1, 2, 3, 4]);
		expect(p.bars[0].cells).toEqual([
			{ change: 1, symbol: 'G7', beats: 4, continued: false, state: 'current', verdict: null }
		]);
		expect(p.bars[1].cells[0]).toMatchObject({ change: 2, state: 'next' });
		expect(p.bars[2].cells[0]).toMatchObject({ change: 3, state: 'later' });
	});

	it('scrolls bar by bar as the passage moves on', () => {
		expect(placement(4, 24.5).bars.map((bar) => bar.bar)).toEqual([4, 5, 6, 7]);
		// Cmaj7 spans bar 5 and half of bar 6, where F7 starts on beat 3.
		const bars = placement(4, 24.5).bars;
		expect(bars[0].cells).toEqual([
			expect.objectContaining({ change: 4, symbol: 'Cmaj7', beats: 4, continued: false })
		]);
		expect(bars[1].cells).toEqual([
			expect.objectContaining({ change: 4, beats: 2, continued: true, state: 'current' }),
			expect.objectContaining({ change: 5, symbol: 'F7', beats: 2, state: 'next' })
		]);
		// The last bars: the window does not run past the grid.
		expect(placement(8, 38.5).bars.map((bar) => bar.bar)).toEqual([7]);
	});

	it('announces the next change once it is a beat away or less', () => {
		expect(placement(1, 13.5).nextAnnounced).toBe(false);
		expect(placement(1, 15).nextAnnounced).toBe(true);
		expect(placement(8, 38.5).next).toBeNull();
	});

	it('puts their verdicts on the changes played', () => {
		const p = placement(2, 16.1, [
			{ beatIndex: 8, verdict: 'perfect' },
			{ beatIndex: 12, verdict: 'wrong' }
		]);
		expect(p.bars.map((bar) => bar.bar)).toEqual([2, 3, 4, 5]);
		const before = placement(1, 12.1, [{ beatIndex: 8, verdict: 'perfect' }]);
		expect(before.bars[0].cells[0]).toMatchObject({ change: 1, state: 'current', verdict: null });
		const withPast = gridPlacement(
			{
				rounds: IOHEFY,
				beatsPerBar: 4,
				index: 1,
				anchorBeat: 12,
				history: [{ beatIndex: 8, verdict: 'perfect' }]
			},
			{ nowBeat: 12.1, visibleBars: 4, barsBefore: 1 }
		);
		expect(withPast.bars[0].cells[0]).toMatchObject({
			change: 0,
			state: 'past',
			verdict: 'perfect'
		});
	});

	it('before the first change, shows the grid from its start, the first change next', () => {
		const p = gridPlacement(
			{ rounds: IOHEFY, beatsPerBar: 4, index: 0, anchorBeat: null, history: [] },
			{ nowBeat: 5, visibleBars: 4 }
		);
		expect(p.current).toBeNull();
		expect(p.next).toBe(0);
		expect(p.bars.map((bar) => bar.bar)).toEqual([0, 1, 2, 3]);
		expect(p.bars[0].cells[0]).toMatchObject({ change: 0, state: 'next' });
	});

	it('places an empty line as no bar, without an error', () => {
		for (const anchorBeat of [null, 8]) {
			expect(
				gridPlacement(
					{ rounds: [], beatsPerBar: 4, index: 0, anchorBeat, history: [] },
					{ nowBeat: 9, visibleBars: 4 }
				)
			).toEqual({ bars: [], current: null, next: null, nextAnnounced: false });
		}
	});
});

describe('gridPlacement, a whole passage played as one round', () => {
	// iohefy-a started on beat 8 and played as one continuous round: each member's range in
	// beats from the series' start, as the transport gives them (Dm7 [8,12), G7 [12,16), …,
	// Cmaj7 [24,30) spanning two bars, F7 [30,32) starting on beat 3 of a bar).
	const RANGES = IOHEFY.map(({ at, length }) => ({
		fromBeat: 8 + at,
		untilBeat: 8 + at + length
	}));
	const continuous = (nowBeat: number, rounds = IOHEFY, ranges = RANGES) =>
		gridPlacement(
			{ rounds, beatsPerBar: 4, index: 0, anchorBeat: 8, history: [], ranges },
			{ nowBeat, visibleBars: 4 }
		);

	it('follows the beat through the changes, a boundary belonging to the new one', () => {
		expect(continuous(8).current).toBe(0);
		expect(continuous(11.999).current).toBe(0);
		// The boundary within the bar: F7 starts on beat 3 of bar 6 (beat 30), not on a bar line.
		expect(continuous(29.999).current).toBe(4);
		expect(continuous(30).current).toBe(5);
		expect(continuous(30).next).toBe(6);
		// Cmaj7 spans bars 5 and 6: still the change on show in the second bar.
		expect(continuous(27).current).toBe(4);
		expect(continuous(24).current).toBe(4);
		expect(continuous(23.999).current).toBe(3);
	});

	it('before the passage, shows the grid from its start, the first change next', () => {
		const p = continuous(7.5);
		expect(p.current).toBeNull();
		expect(p.next).toBe(0);
		expect(p.bars.map((bar) => bar.bar)).toEqual([0, 1, 2, 3]);
		expect(p.bars[0].cells[0]).toMatchObject({ change: 0, state: 'next' });
	});

	it('after the last change, keeps it on show and names no next', () => {
		const p = continuous(40);
		expect(p.current).toBe(IOHEFY.length - 1);
		expect(p.next).toBeNull();
		expect(p.nextAnnounced).toBe(false);
	});

	it('announces the next change once it is a beat away or less', () => {
		expect(continuous(10.5).nextAnnounced).toBe(false);
		expect(continuous(11).nextAnnounced).toBe(true);
	});

	it('scrolls bar by bar behind the change on show', () => {
		expect(continuous(27).bars.map((bar) => bar.bar)).toEqual([4, 5, 6, 7]);
	});

	it('keeps two consecutive ranges of one symbol as two distinct cells', () => {
		const rounds = [
			{ at: 0, length: 2, label: 'Dm7', way: null },
			{ at: 2, length: 2, label: 'Dm7', way: null },
			{ at: 4, length: 4, label: 'G7', way: null }
		];
		const ranges = [
			{ fromBeat: 8, untilBeat: 10 },
			{ fromBeat: 10, untilBeat: 12 },
			{ fromBeat: 12, untilBeat: 16 }
		];
		const p = continuous(10, rounds, ranges);
		expect(p.current).toBe(1);
		const cells = p.bars.flatMap((bar) => bar.cells);
		expect(cells.filter((cell) => cell.symbol === 'Dm7')).toHaveLength(2);
		expect(cells.map((cell) => cell.change)).toEqual([0, 1, 2]);
	});

	it('places a second passage on its own ranges', () => {
		// The same grid played again from beat 48: the model of the second passage alone.
		const second = RANGES.map((r) => ({ fromBeat: r.fromBeat + 40, untilBeat: r.untilBeat + 40 }));
		const p = gridPlacement(
			{ rounds: IOHEFY, beatsPerBar: 4, index: 0, anchorBeat: 48, history: [], ranges: second },
			{ nowBeat: 52, visibleBars: 4 }
		);
		expect(p.current).toBe(1);
		expect(p.bars.map((bar) => bar.bar)).toEqual([1, 2, 3, 4]);
	});

	it('falls back to the round on show when no range is told (before the round opens)', () => {
		const p = gridPlacement(
			{ rounds: IOHEFY, beatsPerBar: 4, index: 0, anchorBeat: null, history: [] },
			{ nowBeat: 5, visibleBars: 4 }
		);
		expect(p.current).toBeNull();
		expect(p.next).toBe(0);
	});
});
