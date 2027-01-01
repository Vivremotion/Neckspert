import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { MissView } from '$lib/application/presentation/contentViews';
import type { PassageStageModel } from '$lib/application/presentation/passageStage';
import { GESTURE_CLIMB, GESTURE_JAM, GESTURE_ZONE } from '$lib/testing/catalog';
import { passageModel } from '$lib/testing/changesPassages';
import PlayFrame from '../PlayFrame.svelte';
import GridScrollView from './GridScrollView.svelte';
import { StageController } from './testing/StageController.svelte';

afterEach(() => cleanup());

/** A change of a climb of I Only Have Eyes for You on G-B-E, going up, as the series shows it. */
function model(overrides: Partial<PassageStageModel> & { index?: number } = {}): PassageStageModel {
	const { index = 1, ...rest } = overrides;
	return {
		...passageModel(GESTURE_CLIMB, 'grid=iohefy-a;strings=3,2,1', index, {
			each: { direction: 'up' }
		}),
		...rest
	};
}

/** A G played for a Dm: what was heard, what was asked, what parts them. */
const MISS: MissView = {
	correction: null,
	heard: {
		kind: 'shape',
		notes: [
			{ string: 3, fret: 7 },
			{ string: 2, fret: 8 },
			{ string: 1, fret: 7 }
		]
	},
	expected: {
		kind: 'shape',
		notes: [
			{ string: 3, fret: 7 },
			{ string: 2, fret: 6 },
			{ string: 1, fret: 5 }
		]
	},
	gap: 'pas le bon accord'
};

const missed = (miss: MissView) => ({
	verdict: 'wrong' as const,
	offsetMs: null,
	answerLabel: null,
	misses: [miss]
});

describe('GridScrollView', () => {
	it('draws a miss, heard and expected in its style, until the next change', async () => {
		const controller = new StageController();
		controller.nowBeat = 12.5;
		const judged = model({ anchorBeat: 12, verdict: missed(MISS), chordDiagram: 'grid' });
		const { rerender } = render(GridScrollView, { props: { controller, model: judged } });
		const miss = screen.getByTestId('miss');
		expect(miss.textContent).toMatch(/Joué/);
		expect(miss.textContent).toMatch(/Attendu/);
		expect(screen.getByText('pas le bon accord')).toBeTruthy();
		expect(miss.querySelectorAll('.chord-shape[data-style="grid"]')).toHaveLength(2);
		// In the chord's place, the chord recalled above it; the chart under it still shows it.
		expect(screen.queryByTestId('current-chord')).toBeNull();
		expect(screen.getByTestId('grid-missed').querySelector('.recall')?.textContent).toBe(
			judged.prompt.primary
		);
		// The next change, or a change played right: no miss in its model.
		await rerender({ controller, model: model({ index: 2, anchorBeat: 16 }) });
		expect(screen.queryByTestId('miss')).toBeNull();
		expect(screen.getByTestId('current-chord')).toBeTruthy();
	});

	it('shows the chord on show large, the next one, and the cue of the exercise', () => {
		const controller = new StageController();
		controller.view.status = 'awaiting';
		controller.nowBeat = 12.2;
		render(GridScrollView, { props: { controller, model: model({ anchorBeat: 12 }) } });
		expect(screen.getByTestId('current-chord').textContent?.trim()).toBe('G7');
		// The next chord with its arrow, no « Ensuite ».
		expect(screen.getByTestId('next-chord').textContent?.replace(/\s+/g, '')).toBe('→Dm7');
		expect(screen.queryByText('Ensuite')).toBeNull();
		expect(screen.getByText('sol‑si‑mi · ↑ en montant')).toBeTruthy();
		// Without a frame, the chart's title is said by the view; in the frame it goes to the info line.
		expect(screen.getByText('I Only Have Eyes for You')).toBeTruthy();
	});

	it('names the zone, and draws the picture on the neck: the shapes admitted now and next', () => {
		const controller = new StageController();
		controller.nowBeat = 12.2;
		const zone = passageModel(GESTURE_ZONE, 'grid=iohefy-a', 1, {
			each: { zone: [5, 9] },
			exerciseLevel: 0,
			anchorBeat: 12
		});
		render(GridScrollView, { props: { controller, model: zone } });
		expect(screen.getByText('cases 5 à 9')).toBeTruthy();
		// The picture's neck alone, with no legend: no explanatory words in play.
		expect(screen.getByTestId('aid-neck')).toBeTruthy();
		expect(screen.queryByText('Forme suivante')).toBeNull();
		expect(document.querySelector('.picture .label')).toBeNull();
		// The picture draws on the neck (plan 4c, D5): G's shapes in the zone now, Dm's next.
		const notes = screen.getAllByTestId('aid-note');
		expect(notes.map((n) => n.getAttribute('data-shape'))).toContain('now');
		expect(notes.map((n) => n.getAttribute('data-shape'))).toContain('next');
		expect(document.querySelector('.chord-shape')).toBeNull();
		// The four strings of the zone, the high one on top.
		expect(
			[...screen.getByTestId('aid-neck').querySelectorAll('.name')].map((n) => n.textContent)
		).toEqual(['mi', 'si', 'sol', 'ré']);
	});

	it('draws the picture on its own row under the cells, every fret wide enough for its note', () => {
		const controller = new StageController();
		controller.nowBeat = 12.2;
		// A climb's first change at level 1: every shape of the chord, a wide span of frets.
		const climb = passageModel(GESTURE_CLIMB, 'grid=iohefy-a;strings=3,2,1', 0, {
			each: { direction: 'up' },
			exerciseLevel: 0,
			anchorBeat: 12
		});
		render(GridScrollView, { props: { controller, model: climb } });
		const row = screen.getByTestId('grid-picture');
		const bars = document.querySelector('.bars')!;
		// After the cells, out of the row of the chords.
		expect(bars.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(document.querySelector('.now')!.contains(row)).toBe(false);
		const neck = row.querySelector('[data-testid="aid-neck"]') as HTMLElement;
		expect([...neck.querySelectorAll('.name')].map((n) => n.textContent)).toEqual([
			'mi',
			'si',
			'sol'
		]);
		expect(neck.querySelectorAll('[data-testid="aid-note"]').length).toBeGreaterThan(0);
		// A fret never shrinks below the room of its note and its number.
		expect(neck.style.gridTemplateColumns).not.toContain('minmax(0');
		expect(neck.style.gridTemplateColumns).toContain('var(--fret-min)');
	});

	it("writes a change's chord in its cell from the primary of a presentation that writes no target", () => {
		const controller = new StageController();
		controller.nowBeat = 12.2;
		const primaryOnly = { ...GESTURE_CLIMB, presentation: { primary: '{symbol}' } };
		render(GridScrollView, {
			props: {
				controller,
				model: passageModel(primaryOnly, 'grid=iohefy-a;strings=3,2,1', 1, {
					each: { direction: 'up' },
					anchorBeat: 12
				})
			}
		});
		const chords = [...document.querySelectorAll('.cell .chord')].map((c) => c.textContent);
		expect(chords.slice(0, 3)).toEqual(['Dm7', 'G7', 'Dm7']);
		expect(screen.getByTestId('current-chord').textContent?.trim()).toBe('G7');
	});

	it('puts the verdicts of its history on the changes played', () => {
		const controller = new StageController();
		controller.view.status = 'verdict';
		controller.nowBeat = 12.6;
		const history = [{ beatIndex: 8, verdict: 'perfect' as const }];
		render(GridScrollView, { props: { controller, model: model({ anchorBeat: 12, history }) } });
		expect(document.querySelector('.cell.past .verdict')).toBeTruthy();
	});

	it('in its frame, puts the chart’s title in the info line, once, and keeps the count’s row', () => {
		const controller = new StageController();
		controller.view.status = 'awaiting';
		controller.nowBeat = 12.2;
		controller.view.stage = { view: 'grid-scroll', model: model({ anchorBeat: 12 }) };
		const { container } = render(PlayFrame, { props: { controller } });
		expect(container.querySelector('.info-parts')?.textContent).toContain(
			'I Only Have Eyes for You'
		);
		expect(screen.queryByTestId('grid-title')).toBeNull();
		expect(screen.getAllByText('I Only Have Eyes for You')).toHaveLength(1);
		// No count: its row is still there, empty, so the chord does not move when one comes.
		expect(screen.getByTestId('grid-countdown').textContent?.trim()).toBe('');
	});

	it('shows the first chord as the next one before the passage starts', () => {
		const controller = new StageController();
		controller.view.status = 'count-in';
		render(GridScrollView, {
			props: { controller, model: passageModel(GESTURE_JAM, 'grid=iohefy-a', 0) }
		});
		expect(screen.queryByTestId('current-chord')).toBeNull();
		expect(screen.getByTestId('next-chord').textContent).toContain('Dm7');
		// The jam says no more than its grid.
		expect(document.querySelector('.cue')).toBeNull();
		expect(screen.getByText('I Only Have Eyes for You')).toBeTruthy();
	});
});

describe('GridScrollView, a whole passage played as one round', () => {
	/** The iohefy-a line as one continuous round started on beat 8, its member ranges told. */
	function continuous() {
		const base = model({ index: 0, anchorBeat: 8 });
		const ranges = base.rounds.map((round) => ({
			fromBeat: 8 + round.at,
			untilBeat: 8 + round.at + round.length
		}));
		return { ...base, ranges };
	}

	it('shows the change the beat is on, the next one beside it', () => {
		const controller = new StageController();
		controller.view.status = 'awaiting';
		controller.nowBeat = 8.5;
		render(GridScrollView, { props: { controller, model: continuous() } });
		expect(screen.getByTestId('current-chord').textContent?.trim()).toBe('Dm7');
		expect(screen.getByTestId('next-chord').textContent?.replace(/\s+/g, '')).toBe('→G7');
		cleanup();
		// The boundary within the bar belongs to the new change: F7 starts on beat 3 of bar 6.
		const later = new StageController();
		later.view.status = 'awaiting';
		later.nowBeat = 30;
		render(GridScrollView, { props: { controller: later, model: continuous() } });
		expect(screen.getByTestId('current-chord').textContent?.trim()).toBe('F7');
		expect(screen.getByTestId('next-chord').textContent?.replace(/\s+/g, '')).toBe('→Em7');
	});

	it('shows the grid from its start before the passage, the first change next', () => {
		const controller = new StageController();
		controller.view.status = 'awaiting';
		controller.nowBeat = 7.5;
		render(GridScrollView, { props: { controller, model: continuous() } });
		expect(screen.queryByTestId('current-chord')).toBeNull();
		expect(screen.getByTestId('next-chord').textContent?.replace(/\s+/g, '')).toBe('→Dm7');
	});
});
