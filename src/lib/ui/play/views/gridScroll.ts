import type { PassageRound, PassageStageModel } from '$lib/application/presentation/passageStage';
import type { ResponseVerdict } from '$lib/domain/types';

/** Far below a beat: absorbs floating-point error when matching a verdict to its change. */
const BEAT_TOLERANCE = 1e-6;

export type CellState = 'past' | 'current' | 'next' | 'later';

/** The part of a change inside one bar. */
export interface GridCell {
	change: number;
	symbol: string;
	/** Beats it fills in this bar. */
	beats: number;
	/** It began in a bar before: its symbol was written there. */
	continued: boolean;
	state: CellState;
	verdict: ResponseVerdict | null;
}

export interface GridPlacement {
	/** The bars to show, from 0 (the first of the grid). */
	bars: { bar: number; cells: GridCell[] }[];
	/** The change on show, null before the first. */
	current: number | null;
	/** The change after it, null after the last. */
	next: number | null;
	/** The next change is a beat away or less. */
	nextAnnounced: boolean;
}

/**
 * Where each round of a passage sits on the scrolling line, written with its words (its `label`)
 * (spec 2026-10-10, section 6): the bars from the current one, the round on show, the next one,
 * announced at least a beat ahead, and the verdict of each round played (from the model's
 * history, at the round's beat). Before its round opens, the model's `anchorBeat` is null: the
 * grid shows from its start, the round next.
 *
 * A round that plays its whole passage as one round tells its members' ranges on the transport
 * (`ranges`, in beats from the series' start): the change on show then follows the beat through
 * them, a boundary belonging to the new one, instead of standing on the round's rank.
 */
export function gridPlacement(
	model: Pick<
		PassageStageModel,
		'rounds' | 'beatsPerBar' | 'index' | 'anchorBeat' | 'history' | 'ranges'
	>,
	input: {
		nowBeat: number;
		visibleBars: number;
		/** Bars shown before the current one. */
		barsBefore?: number;
	}
): GridPlacement {
	const { rounds, beatsPerBar, index, anchorBeat, history, ranges } = model;
	const { nowBeat } = input;
	if (rounds.length === 0) return { bars: [], current: null, next: null, nextAnnounced: false };
	const continuous = ranges !== undefined && ranges.length === rounds.length;
	let current: number | null;
	let next: number | null;
	let start: number | null;
	if (continuous) {
		start = ranges[0].fromBeat;
		// The last range the beat has reached; contiguous ranges make it the one on show.
		let k = -1;
		for (let i = 0; i < ranges.length; i++) {
			if (nowBeat >= ranges[i].fromBeat - BEAT_TOLERANCE) k = i;
			else break;
		}
		if (k < 0) {
			current = null;
			next = 0;
		} else if (nowBeat < ranges[k].untilBeat - BEAT_TOLERANCE) {
			current = k;
			next = k + 1 < rounds.length ? k + 1 : null;
		} else {
			// Past the last range: the last change stays on show until the next model.
			current = rounds.length - 1;
			next = null;
		}
	} else {
		const opened = anchorBeat !== null;
		current = opened ? index : null;
		const nextIndex = opened ? index + 1 : index;
		next = nextIndex < rounds.length ? nextIndex : null;
		start = opened ? anchorBeat - rounds[index].at : null;
	}
	const nextAnnounced =
		next !== null && start !== null && start + rounds[next].at - nowBeat <= 1 + BEAT_TOLERANCE;

	const verdictAt = (round: PassageRound): ResponseVerdict | null => {
		if (start === null) return null;
		const beat = start + round.at;
		return (
			history.find((entry) => Math.abs(entry.beatIndex - beat) < BEAT_TOLERANCE)?.verdict ?? null
		);
	};
	const stateOf = (k: number): CellState => {
		if (k === current) return 'current';
		if (k === next) return 'next';
		return current !== null && k < current ? 'past' : 'later';
	};

	const totalBars = Math.ceil(
		(rounds.at(-1)!.at + rounds.at(-1)!.length) / beatsPerBar - BEAT_TOLERANCE
	);
	const focus = rounds[current ?? next ?? 0];
	const firstBar = Math.max(0, Math.floor(focus.at / beatsPerBar) - (input.barsBefore ?? 0));
	const lastBar = Math.min(totalBars, firstBar + input.visibleBars) - 1;
	const bars: GridPlacement['bars'] = [];
	for (let bar = firstBar; bar <= lastBar; bar++) {
		const from = bar * beatsPerBar;
		const to = from + beatsPerBar;
		const cells = rounds.flatMap((round, k): GridCell[] => {
			const end = round.at + round.length;
			if (end <= from + BEAT_TOLERANCE || round.at >= to - BEAT_TOLERANCE) return [];
			return [
				{
					change: k,
					symbol: round.label,
					beats: Math.min(end, to) - Math.max(round.at, from),
					continued: round.at < from - BEAT_TOLERANCE,
					state: stateOf(k),
					verdict: verdictAt(round)
				}
			];
		});
		bars.push({ bar, cells });
	}
	return { bars, current, next, nextAnnounced };
}
