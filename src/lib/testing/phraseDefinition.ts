/**
 * The synthetic phrase definition (docs/superpowers/plans/2026-12-31-phrases-en-seance.md,
 * task 10, read on the grid since lot 4), as a definition file writes it: a one-bar grid (Dm7 on
 * beat 1, G7 on beat 2), a manual-levels exercise practising the catalog skill `grid-reading`,
 * one contiguous range per change, judged by the descriptive phrase verdict on the note sensor,
 * drawn on the chart view with each change's symbol.
 *
 * Shared by `application/definitions/service.spec.ts` (the import checks) and
 * `application/session/series/phraseSession.spec.ts` (the played session). Synthetic data only.
 */

export const PHRASE_GRID_ID = 'test-ii-v';
export const PHRASE_EXERCISE_ID = 'test-phrase';

/** Options of `phraseFile`; an absent key takes the reference definition's value. */
export interface PhraseFileOptions {
	/** The beat divisions of the phrase pairing; null omits them (the placement is not judged). */
	divisions?: number[] | null;
	/** The admitted note names per change rank; null judges each change's triad. */
	material?: string[][] | null;
}

/** The definition file text, with the options above applied to the reference exercise. */
export function phraseFile(options: PhraseFileOptions = {}): string {
	const divisions = options.divisions === undefined ? [1, 2, 3, 4] : options.divisions;
	const material = options.material ?? null;
	return JSON.stringify({
		format: 0,
		grids: [
			{
				id: PHRASE_GRID_ID,
				title: 'II V',
				beatsPerBar: 4,
				bars: 1,
				chords: [
					{ bar: 1, beat: 1, symbol: 'Dm7' },
					{ bar: 1, beat: 2, symbol: 'G7' }
				]
			}
		],
		exercises: [
			{
				id: PHRASE_EXERCISE_ID,
				practices: 'grid-reading',
				progression: 'manual',
				tempo: 100,
				params: {
					windows: { perfectMs: 30 },
					...(material ? { materials: { [PHRASE_GRID_ID]: material } } : {})
				},
				levels: [{ params: { 'windows.perfectMs': 30 } }, { params: { 'windows.perfectMs': 20 } }],
				passages: {
					of: { grid: [PHRASE_GRID_ID] },
					members: { family: 'grid-changes' },
					scope: 'grid'
				},
				round: {
					prompt: { lead: 1 },
					countEndsOn: 'target',
					expectations: [
						{
							at: { beats: 0 },
							until: { beats: { item: 'change-beats' } },
							sensor: 'note',
							content: material
								? { family: 'pitch-classes', of: 'change-material' }
								: { family: 'pitch-classes', of: 'change-triad' },
							window: { ms: { param: 'windows.perfectMs' } }
						}
					],
					length: { beats: { item: 'change-beats' } },
					policy: {
						unit: 'response',
						verdict: 'phrase',
						correction: false,
						pairing: { mode: 'phrase', ...(divisions ? { divisions } : {}) }
					}
				},
				presentation: {
					primary: '{symbol}',
					secondary: '{title}',
					target: '{symbol}'
				},
				view: 'grid-scroll'
			}
		]
	});
}
