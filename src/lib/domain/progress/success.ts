import { isGraded, type Attempt, type CardKey } from '$lib/domain/types';

/** Share of successes (`Attempt.success`) over the graded attempts; null without one. */
export function successRate(attempts: readonly Attempt[]): number | null {
	const graded = attempts.filter(isGraded);
	if (graded.length === 0) return null;
	return graded.filter((attempt) => attempt.success === true).length / graded.length;
}

/** Success of one card over its last `window` attempts of the session. */
export function cardSuccessRate(
	attempts: readonly Attempt[],
	key: CardKey,
	window: number
): number | null {
	const own = attempts.filter((attempt) => attempt.cardKey === key);
	return successRate(own.slice(-window));
}
