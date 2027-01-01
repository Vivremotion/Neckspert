import { findExercise } from '$lib/domain/exercise/registry';
import { findRoutine } from '$lib/domain/routine/registry';
import type { SessionOrigin } from '$lib/domain/types';

/**
 * What /session plays (D6): `?routine=<id>`, freely with `&free=1`, or `?exercise=<id>`, alone.
 * Null when the address names neither, or an id no file defines (the old `?kind=` is not read).
 * An address naming a routine means that routine alone: an exercise also named is not read, and
 * an unknown routine is not found even when the exercise exists (one address, one meaning).
 */
export function sessionFromQuery(query: URLSearchParams): SessionOrigin | null {
	const routine = query.get('routine');
	if (routine !== null) {
		if (!findRoutine(routine)) return null;
		return query.get('free') === '1' ? { routine, free: true } : { routine };
	}
	const exercise = query.get('exercise');
	if (exercise !== null && findExercise(exercise)) return { exercise };
	return null;
}

/**
 * A level written in the session address that is not a plain positive integer. The route tells
 * it in the player's language; the message stays technical for logs.
 */
export class SessionLevelError extends Error {
	constructor(readonly raw: string) {
		super(`Invalid level in the session address: "${raw}"`);
		this.name = 'SessionLevelError';
	}
}

/**
 * The level an address asks for (`&level=<n>`, counted from 1): null when it names none.
 * Throws a `SessionLevelError` when one is written but is not digits only — hex, scientific,
 * decimal or signed forms are refused, never reinterpreted — so a mistyped address never starts
 * silently at another level; the out-of-list refusal is `startExercise`'s own.
 * Read for an exercise played alone only: a routine address ignores it.
 */
export function sessionLevelFromQuery(query: URLSearchParams): number | null {
	const raw = query.get('level');
	if (raw === null) return null;
	if (!/^\d+$/.test(raw)) throw new SessionLevelError(raw);
	const level = Number(raw);
	if (!Number.isSafeInteger(level) || level < 1) throw new SessionLevelError(raw);
	return level;
}
