import { alignmentPairing } from './alignment';
import { cycleVerdictMode } from './cycleVerdict';
import { firstAnswerPairing } from './firstAnswer';
import { phrasePairing } from './phrase';
import { phraseVerdict } from './phraseVerdict';
import { responseVerdict } from './responseVerdict';
import type { PairingMode, RoundModes, VerdictMode } from './types';

export * from './types';
export * from './times';
export * from './firstAnswerTimes';
export * from './firstAnswer';
export * from './alignment';
export * from './responseVerdict';
export * from './cycleVerdict';
export * from './phrase';
export * from './phraseVerdict';

const byId = <M extends { id: string }>(modes: M[]): Record<string, M> =>
	Object.fromEntries(modes.map((mode) => [mode.id, mode]));

/** Every mode a round plan may name, by id: the engine reads them here and names none. */
export const ROUND_MODES: RoundModes = {
	pairings: byId<PairingMode>([firstAnswerPairing, alignmentPairing, phrasePairing('nearest')]),
	verdicts: byId<VerdictMode>([responseVerdict, cycleVerdictMode, phraseVerdict()])
};

/**
 * Whether a pairing mode plays a whole passage as one round (`wholePassage`), read from the
 * registry a definition is checked against; false for a mode it does not know.
 */
export function wholePassageMode(modeId: string, modes: RoundModes = ROUND_MODES): boolean {
	return modes.pairings[modeId]?.wholePassage === true;
}
