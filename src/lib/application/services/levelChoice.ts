import { exerciseLevelsOf, progressionOf } from '$lib/domain/exercise/levels';
import type { ExerciseDefinition } from '$lib/domain/exercise/types';
import { hasCards } from '$lib/domain/skill/registry';

/**
 * A level choice the application refuses, with what the screens need to tell it in the player's
 * language. The message stays the technical one, for logs and API callers.
 */
export class LevelChoiceError extends Error {
	constructor(
		readonly code: 'no-choice' | 'out-of-list',
		readonly exerciseId: string,
		readonly level: number,
		readonly count: number
	) {
		super(
			code === 'no-choice'
				? `Exercise ${exerciseId} holds no level to choose`
				: `Exercise ${exerciseId} has levels 1..${count}, not ${level}`
		);
		this.name = 'LevelChoiceError';
	}
}

/**
 * The level chosen for a manual exercise, as an index (the contract counts from 1); undefined
 * without a choice. Throws before anything starts: a choice on an exercise that holds none
 * (its progression is not manual, or it practises a skill with cards), or a level that is no
 * integer of 1..N.
 */
export function chosenLevelOf(
	definition: ExerciseDefinition,
	level: number | undefined
): number | undefined {
	if (level === undefined) return undefined;
	if (progressionOf(definition) !== 'manual' || hasCards(definition.practices)) {
		throw new LevelChoiceError('no-choice', definition.id, level, 0);
	}
	const count = exerciseLevelsOf(definition).length;
	if (!Number.isInteger(level) || level < 1 || level > count) {
		throw new LevelChoiceError('out-of-list', definition.id, level, count);
	}
	return level - 1;
}
