import {
	CHORD_DIAGRAM_STYLES,
	LATENCY_PROVENANCES,
	MAX_BUILT_IN_INPUT_GAIN,
	MIN_BUILT_IN_INPUT_GAIN,
	RESPONSE_RELATIONS,
	RESPONSE_VERDICTS,
	cardKey,
	parseCardKey,
	responseVerdictOf,
	type BackupFile,
	type RecordedPhase,
	type Locale,
	type Temperature
} from '$lib/domain/types';
import { Fraction } from '$lib/domain/time/fraction';
import { phraseReportOf } from '$lib/domain/time/modes/phraseVerdict';
import { V1_EXERCISE_IDS, convertV1, type V1Backup } from './legacy/v1';
import { fromV2 } from './legacy/v2';
import { backupV3ToV4, relationOfMechanic } from './migrations/v8';
import { backupV4ToV5 } from './migrations/v9';
import { backupV5ToV6 } from './migrations/v10';
import {
	EXERCISE_IDS_V13,
	MECHANICS_V12,
	backupV8ToV9,
	type BackupV9,
	type MechanicV12
} from './migrations/v13';
import { AIDS_V13, backupV9ToV10 } from './migrations/v14';
import { backupV6ToV7, type BackupV6, type BackupV7 } from './migrations/v11';
import {
	FIGURE_MECHANIC_V12,
	RHYTHM_FIGURE_MECHANIC_V11,
	RHYTHM_FIGURE_RULES_V11,
	backupV7ToV8,
	isCyclePlanV11,
	type BackupV8
} from './migrations/v12';
import { hasCards, hasSkill, skillById } from '$lib/domain/skill/registry';
import { ITEM_SETS, type ItemSet } from '$lib/domain/sets';

type Fields = Record<string, unknown>;
type Check = (entry: Fields) => string | null;

const LOCALES: readonly Locale[] = ['fr', 'en'];

const TEMPERATURES: readonly Temperature[] = ['cold', 'hot'];
/** The phases an attempt may carry: `probe` stays readable on attempts stored before issue #19. */
const ITEM_PHASES: readonly RecordedPhase[] = [
	'probe',
	'review',
	'learning',
	'consolidation',
	'free'
];
/** The kinds of session files 1 to 8 recorded (frozen: version 9 records what a session played). */
const SESSION_KINDS: readonly string[] = [
	'learn',
	'free',
	'triads',
	'triads-zone',
	'gesture',
	'exercise'
];
const SCHEDULING_STATES: readonly number[] = [0, 1, 2, 3];
/**
 * The leads a card of versions 1 to 5 may hold: frozen, cards have none from version 6. Exports
 * made before 2026-10-04 can hold the dropped 1-beat step.
 */
const CARD_LEADS: readonly number[] = [8, 4, 2, 1];
/** Notes (locate, identify, a triad's root), chords (a triad's chord, a grid's change). */
const CONFUSION_KINDS: readonly string[] = [
	'semitone',
	'octave',
	'string-name',
	'other',
	'other-octave',
	'other-inversion',
	'other-quality',
	'none',
	'no-chord',
	'other-chord',
	'other-set',
	'other-shape',
	'not-higher',
	'not-lower',
	'out-of-zone'
];
const OBSERVATION_FATES: readonly string[] = [
	'answer',
	'settled',
	'before-window',
	'after-capture',
	'other-sensor',
	'unreadable'
];
/**
 * The mechanics a file of version 1 to 7 may name: today's, the rhythm's under its name until
 * version 8 (`RHYTHM_FIGURE_RULES_V11`, frozen) instead of `figure`.
 */
const MECHANICS_BEFORE_V8: readonly MechanicV12[] = [
	...MECHANICS_V12.filter((rules) => rules.id !== FIGURE_MECHANIC_V12),
	{ ...RHYTHM_FIGURE_RULES_V11, cards: false }
];
const VERDICT_PROBLEM = 'must be perfect, early, late, offbeat, corrected or wrong';

function isFields(value: unknown): value is Fields {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function isNullableNumber(value: unknown): boolean {
	return value === null || isFiniteNumber(value);
}

function isPositiveNumber(value: unknown): boolean {
	return isFiniteNumber(value) && value > 0;
}

function isNonEmptyString(value: unknown): boolean {
	return typeof value === 'string' && value !== '';
}

function isOneOf(value: unknown, allowed: readonly unknown[]): boolean {
	return allowed.includes(value);
}

/** Same JSON value: items are compared field by field, whatever the key order. */
function sameValue(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (Array.isArray(a) || Array.isArray(b)) {
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((value, index) => sameValue(value, b[index]))
		);
	}
	if (!isFields(a) || !isFields(b)) return false;
	const keys = Object.keys(a);
	return (
		keys.length === Object.keys(b).length &&
		keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
	);
}

function rulesOf(
	mechanic: unknown,
	mechanics: readonly MechanicV12[] = MECHANICS_V12
): MechanicV12 | null {
	return mechanics.find((rules) => rules.id === mechanic) ?? null;
}

/** Settings of versions 1 to 3: one calibrated offset. */
function checkSettings(settings: Fields): string | null {
	if (!isOneOf(settings.locale, LOCALES)) return 'locale must be "fr" or "en"';
	if (!isNullableNumber(settings.calibrationOffsetMs)) {
		return 'calibrationOffsetMs must be a number or null';
	}
	return checkCommonSettings(settings);
}

function checkLatency(latency: unknown): string | null {
	if (!isFields(latency)) return 'latency must be an object';
	for (const [sensor, value] of Object.entries(latency)) {
		if (
			!isFields(value) ||
			!isFiniteNumber(value.ms) ||
			!isOneOf(value.provenance, LATENCY_PROVENANCES)
		) {
			return `latency.${sensor} must be { ms, provenance: "system" or "player" }`;
		}
	}
	return null;
}

/** Settings of version 4: a latency per sensor, the click bleed. */
function checkSettingsV4(settings: Fields): string | null {
	if (!isOneOf(settings.locale, LOCALES)) return 'locale must be "fr" or "en"';
	if (Object.hasOwn(settings, 'calibrationOffsetMs')) {
		return 'calibrationOffsetMs is replaced by latency';
	}
	const latencyProblem = checkLatency(settings.latency);
	if (latencyProblem) return latencyProblem;
	if (typeof settings.clickBleed !== 'boolean') return 'clickBleed must be true or false';
	return checkCommonSettings(settings);
}

/** Every version: the input, the diagram style, the diagnostic journal. */
function checkCommonSettings(settings: Fields): string | null {
	if (settings.inputDeviceId !== null && typeof settings.inputDeviceId !== 'string') {
		return 'inputDeviceId must be a string or null';
	}
	if (
		settings.builtInInputGain !== undefined &&
		(!isFiniteNumber(settings.builtInInputGain) ||
			settings.builtInInputGain < MIN_BUILT_IN_INPUT_GAIN ||
			settings.builtInInputGain > MAX_BUILT_IN_INPUT_GAIN)
	) {
		return `builtInInputGain must be a number from ${MIN_BUILT_IN_INPUT_GAIN} to ${MAX_BUILT_IN_INPUT_GAIN}`;
	}
	// Optional: files exported before it have none, and read as drawn on strings.
	if (
		settings.chordDiagram !== undefined &&
		!isOneOf(settings.chordDiagram, CHORD_DIAGRAM_STYLES)
	) {
		return 'chordDiagram must be "strings" or "grid"';
	}
	return checkDiagnosticsSettings(settings.diagnostics);
}

/** Optional: files exported before the diagnostic journal have none. */
function checkDiagnosticsSettings(diagnostics: unknown): string | null {
	if (diagnostics === undefined) return null;
	if (!isFields(diagnostics)) return 'diagnostics must be an object';
	if (diagnostics.enabled !== null && typeof diagnostics.enabled !== 'boolean') {
		return 'diagnostics.enabled must be true, false or null';
	}
	if (!isPositiveNumber(diagnostics.budgetMb)) {
		return 'diagnostics.budgetMb must be a positive number';
	}
	if (diagnostics.nativeRate !== undefined && typeof diagnostics.nativeRate !== 'boolean') {
		return 'diagnostics.nativeRate must be true or false';
	}
	return null;
}

/** Versions 1 to 5: a card holds its lead. */
function checkLead(card: Fields): string | null {
	return isOneOf(card.leadBeats, CARD_LEADS) ? null : 'leadBeats must be 8, 4, 2 or 1';
}

/** Version 6: a card has no lead, the level of its item is a level state. */
function checkNoLead(card: Fields): string | null {
	return Object.hasOwn(card, 'leadBeats')
		? 'leadBeats is gone, a card has no lead (its level is a level state)'
		: null;
}

function checkSchedulingAndDates(card: Fields, checkCardLead: Check = checkLead): string | null {
	if (!isFiniteNumber(card.introducedAt)) return 'introducedAt must be a number';
	if (typeof card.introducedInSession !== 'string') return 'introducedInSession must be a string';
	const leadProblem = checkCardLead(card);
	if (leadProblem) return leadProblem;
	const scheduling = card.scheduling;
	if (!isFields(scheduling) || !isFiniteNumber(scheduling.due)) {
		return 'scheduling.due must be a number';
	}
	if (!isOneOf(scheduling.state, SCHEDULING_STATES)) return 'scheduling.state must be 0, 1, 2 or 3';
	if (!isNullableNumber(card.learnedAt)) return 'learnedAt must be a number or null';
	if (!isNullableNumber(card.acquiredAt)) return 'acquiredAt must be a number or null';
	if (!isNullableNumber(card.masteredAt)) return 'masteredAt must be a number or null';
	return null;
}

function checkConfusion(confusion: unknown, field: string): string | null {
	if (confusion === null || confusion === undefined) return null;
	if (!isFields(confusion) || !isOneOf(confusion.kind, CONFUSION_KINDS)) {
		return `${field} must be null or a semitone, octave, string-name or other confusion`;
	}
	return null;
}

/**
 * An attempt stored before the target model: a bare response verdict, a boolean `correct`, the
 * planned `aid`, no success. Files of every version may still hold them.
 */
function isBeforeTarget(attempt: Fields): boolean {
	return typeof attempt.verdict === 'string';
}

function checkVerdictBeforeTarget(attempt: Fields): string | null {
	if (typeof attempt.correct !== 'boolean') return 'correct must be a boolean';
	if (!isOneOf(attempt.verdict, RESPONSE_VERDICTS)) return `verdict ${VERDICT_PROBLEM}`;
	return null;
}

function checkTargetOutcome(attempt: Fields): string | null {
	if (attempt.correct !== null && typeof attempt.correct !== 'boolean') {
		return 'correct must be a boolean or null';
	}
	const verdict = attempt.verdict;
	if (
		!isFields(verdict) ||
		!isNonEmptyString(verdict.relation) ||
		!Number.isInteger(verdict.version) ||
		!Object.hasOwn(verdict, 'value')
	) {
		return 'verdict must be { relation, version, value }';
	}
	const envelope = {
		relation: verdict.relation as string,
		version: verdict.version as number,
		value: verdict.value
	};
	if (typeof attempt.success !== 'boolean' || envelope.relation === 'phrase') {
		// A null success is a descriptive attempt: accepted only with a phrase report of a known
		// version and coherent shape, every attack in a range the kept plan holds. Any other
		// relation keeps its boolean word.
		const report = attempt.success === null ? phraseReportOf(envelope) : null;
		if (
			!report ||
			attempt.correct !== null ||
			!isFields(attempt.plan) ||
			!Array.isArray(attempt.plan.expectations) ||
			!attempt.plan.expectations.length
		)
			return 'success must be a boolean';
		const { startAudioS: start, tempo, length } = attempt.plan;
		if (
			!isFiniteNumber(start) ||
			start < 0 ||
			!isFields(tempo) ||
			!isFiniteNumber(tempo.bpm) ||
			tempo.bpm <= 0 ||
			typeof tempo.unit !== 'string' ||
			typeof length !== 'string'
		)
			return 'invalid phrase clock';
		let end: number;
		try {
			const unit = Fraction.parse(tempo.unit);
			const duration = Fraction.parse(length);
			if (unit.toNumber() <= 0 || duration.toNumber() <= 0) return 'invalid phrase duration';
			end = start + (duration.div(unit).toNumber() * 60) / tempo.bpm;
		} catch {
			return 'invalid phrase duration';
		}
		if (!Number.isFinite(end) || report.attacks.some((a) => a.time < start || a.time >= end))
			return 'attack outside phrase';
		const ranges = attempt.plan.expectations.length;
		if (report.attacks.some((attack) => attack.expectation >= ranges)) {
			return 'success must be a boolean';
		}
	}
	if (
		RESPONSE_RELATIONS.includes(envelope.relation) &&
		responseVerdictOf({ verdict: envelope }) === null
	) {
		return `verdict.value ${VERDICT_PROBLEM}`;
	}
	// Absent on an attempt stored since issue #19; an older one's list is read as it was written.
	if (
		attempt.aids !== undefined &&
		(!Array.isArray(attempt.aids) || !attempt.aids.every((aid) => isOneOf(aid, AIDS_V13)))
	) {
		return `aids must be a list of ${AIDS_V13.join(', ')}`;
	}
	if (!isFields(attempt.measures)) return 'measures must be an object';
	if (!Object.hasOwn(attempt, 'plan') || attempt.plan === undefined) {
		return 'plan is required (null without one)';
	}
	return null;
}

function checkAttemptFields(attempt: Fields): string | null {
	if (!isOneOf(attempt.phase, ITEM_PHASES))
		return 'phase must be probe, review, learning, consolidation or free';
	if (!isOneOf(attempt.temperature, TEMPERATURES)) return 'temperature must be cold or hot';
	if (!isFiniteNumber(attempt.promptedAt)) return 'promptedAt must be a number';
	const outcome = isBeforeTarget(attempt)
		? checkVerdictBeforeTarget(attempt)
		: checkTargetOutcome(attempt);
	if (outcome) return outcome;
	if (!isNullableNumber(attempt.reactionMs)) return 'reactionMs must be a number or null';
	return null;
}

function checkAttemptHeader(attempt: Fields): string | null {
	if (attempt.id !== undefined && !(Number.isInteger(attempt.id) && Number(attempt.id) > 0)) {
		return 'id must be a positive integer';
	}
	if (typeof attempt.sessionId !== 'string') return 'sessionId must be a string';
	return null;
}

function checkSessionFields(session: Fields, kind = true): string | null {
	if (typeof session.id !== 'string' || session.id === '') return 'id must be a non-empty string';
	if (kind && !isOneOf(session.kind, SESSION_KINDS)) return 'kind must be learn, free or triads';
	if (!isFiniteNumber(session.startedAt)) return 'startedAt must be a number';
	if (!isNullableNumber(session.endedAt)) return 'endedAt must be a number or null';
	if (typeof session.fatigueDetected !== 'boolean') return 'fatigueDetected must be a boolean';
	return null;
}

function checkEntries(value: unknown, field: string, check: Check): void {
	if (!Array.isArray(value)) throw new Error(`Backup field "${field}" must be an array`);
	value.forEach((entry: unknown, index) => {
		const problem = isFields(entry) ? check(entry) : 'not an object';
		if (problem) throw new Error(`Invalid ${field} entry at index ${index}: ${problem}`);
	});
}

function checkHeader(file: unknown, version: number): Fields {
	if (!isFields(file)) throw new Error('Backup file is not a JSON object');
	if (file.app !== 'neckspert-play') throw new Error('Not a Neckspert Play backup');
	if (file.version !== version) {
		throw new Error(`Unsupported backup version: ${String(file.version)}`);
	}
	if (!isFiniteNumber(file.exportedAt)) throw new Error('Backup exportedAt must be a number');
	if (!isFields(file.settings)) throw new Error('Backup settings must be an object');
	return file;
}

// Version 1: cards and attempts carry a `target`; sessions and settings a tempo.

/** Parses a v1 key as the v1 model did: `locate:string:pitch` or `identify:string:fret`. */
function parseV1Key(key: unknown): Fields | null {
	if (typeof key !== 'string') return null;
	try {
		const { skill: mechanic, itemKey } = parseCardKey(key);
		if (!Object.hasOwn(V1_EXERCISE_IDS, mechanic)) return null;
		const rules = rulesOf(mechanic);
		return rules && { direction: mechanic, ...(rules.parseItem(itemKey) as Fields) };
	} catch {
		return null;
	}
}

function sameV1Target(expected: Fields, target: Fields): boolean {
	return Object.keys(expected).every((field) => target[field] === expected[field]);
}

function checkV1Target(key: unknown, target: unknown, keyField: string): string | null {
	const expected = parseV1Key(key);
	if (!expected) return `${keyField} is not a valid card key`;
	if (!isFields(target) || !sameV1Target(expected, target)) {
		return `target does not match ${keyField}`;
	}
	return null;
}

function checkV1Settings(settings: Fields): string | null {
	if (!isOneOf(settings.locale, LOCALES)) return 'locale must be "fr" or "en"';
	if (!isPositiveNumber(settings.tempoBpm)) return 'tempoBpm must be a positive number';
	return checkSettings(settings);
}

function checkV1Card(card: Fields): string | null {
	return checkV1Target(card.key, card.target, 'key') ?? checkSchedulingAndDates(card);
}

function checkV1Attempt(attempt: Fields): string | null {
	return (
		checkAttemptHeader(attempt) ??
		checkV1Target(attempt.cardKey, attempt.target, 'cardKey') ??
		checkAttemptFields(attempt) ??
		checkConfusion(attempt.confusion, 'confusion')
	);
}

function checkV1Session(session: Fields): string | null {
	const problem = checkSessionFields(session);
	if (problem) return problem;
	const tempoBpm = session.tempoBpm;
	if (tempoBpm !== undefined && tempoBpm !== null && !isPositiveNumber(tempoBpm)) {
		return 'tempoBpm must be a positive number or null';
	}
	return null;
}

/** Checks a version 1 file, as exported before 2026-10-05. */
export function validateBackupV1(file: unknown): V1Backup {
	const backup = checkHeader(file, 1);
	const settingsProblem = checkV1Settings(backup.settings as Fields);
	if (settingsProblem) throw new Error(`Invalid backup settings: ${settingsProblem}`);
	checkEntries(backup.cards, 'cards', checkV1Card);
	checkEntries(backup.attempts, 'attempts', checkV1Attempt);
	checkEntries(backup.sessions, 'sessions', checkV1Session);
	return backup as unknown as V1Backup;
}

// Version 2: mechanic cards and attempts, executions, progressions.

function mechanicProblem(mechanics: readonly MechanicV12[] = MECHANICS_V12): string {
	return `mechanic must be one of ${mechanics.map((rules) => rules.id).join(', ')}`;
}

/** The key must be the one the mechanic writes for this item: `cardKey(mechanic, itemKey(item))`. */
function checkItem(
	mechanic: unknown,
	key: unknown,
	item: unknown,
	keyField: string,
	itemField: string,
	prompted = false,
	mechanics: readonly MechanicV12[] = MECHANICS_V12
): string | null {
	const rules = rulesOf(mechanic, mechanics);
	if (!rules) return mechanicProblem(mechanics);
	return checkKeyedItem(rules, rules.id, 'mechanic', key, item, keyField, itemField, prompted);
}

/**
 * The key must be `cardKey(prefix, itemKey(item))` as `rules` write its item, and the item the
 * one the key names (or, `prompted`, a prompted item its card keeps part of).
 */
function checkKeyedItem(
	rules: Pick<MechanicV12, 'itemKey' | 'parseItem' | 'cardItem'>,
	prefix: string,
	prefixName: string,
	key: unknown,
	item: unknown,
	keyField: string,
	itemField: string,
	prompted: boolean
): string | null {
	if (typeof key !== 'string') return `${keyField} is not a valid card key`;
	let parsed: unknown;
	try {
		const split = parseCardKey(key);
		if (split.skill !== prefix) return `${keyField} does not match ${prefixName}`;
		parsed = rules.parseItem(split.itemKey);
	} catch {
		return `${keyField} is not a valid card key`;
	}
	if (cardKey(prefix, rules.itemKey(parsed)) !== key) return `${keyField} is not a valid card key`;
	// A prompted item may add to its card's (a position drawn for one prompt).
	const kept = prompted && rules.cardItem ? rules.cardItem(item) : item;
	if (!sameValue(kept, parsed)) return `${itemField} does not match ${keyField}`;
	return null;
}

/** The key must be `cardKey(skill, itemKey(item))` for an item `set` reads back from it. */
function checkKey(
	set: Pick<ItemSet, 'itemKey' | 'parseItem'>,
	skill: string,
	key: string,
	keyField: string
): string | null {
	try {
		const parsed = set.parseItem(key.slice(skill.length + 1));
		return cardKey(skill, set.itemKey(parsed)) === key
			? null
			: `${keyField} is not a valid card key`;
	} catch {
		return `${keyField} is not a valid card key`;
	}
}

function checkCard(card: Fields): string | null {
	return (
		checkItem(card.mechanic, card.key, card.item, 'key', 'item') ?? checkSchedulingAndDates(card)
	);
}

function checkCardV6(card: Fields): string | null {
	return (
		checkItem(card.mechanic, card.key, card.item, 'key', 'item') ??
		checkSchedulingAndDates(card, checkNoLead)
	);
}

/** What names the items of a card or an attempt: its mechanic (files 1 to 8) or its skill (9). */
interface Identity {
	/** Why the entry names no identity the file may hold; null when it does. */
	named(entry: Fields): string | null;
	/** Why its key does not name its item; null when it does. */
	item(
		entry: Fields,
		key: unknown,
		item: unknown,
		keyField: string,
		itemField: string,
		prompted: boolean
	): string | null;
}

/** Entries named by one of `mechanics`, keyed by its id. */
function byMechanic(mechanics: readonly MechanicV12[]): Identity {
	return {
		named: (entry) => (rulesOf(entry.mechanic, mechanics) ? null : mechanicProblem(mechanics)),
		item: (entry, key, item, keyField, itemField, prompted) =>
			checkItem(entry.mechanic, key, item, keyField, itemField, prompted, mechanics)
	};
}

/**
 * Version 9: entries named by their skill, keyed by it. A card of a skill the registry holds is
 * live state a session serves: its key is read by the set of its items, as the set writes them
 * today (version 13 took the length of a turn and the rank of a shape out of them), and a card of
 * a skill with cards whose key the set reads keeps the item its key names (one it cannot read is
 * kept as written and ignored, no list names it). An attempt is history, its key only groups it
 * by card: it is never refused for a key its set cannot read; a readable key of a skill with
 * cards still names the item the attempt keeps (a skill without keeps what it played: the link, a
 * change, keyed by its placed voicing). The key of a skill no loaded file defines is kept as it is
 * (its progress is not lost).
 */
const BY_SKILL: Identity = {
	named(entry) {
		if (Object.hasOwn(entry, 'mechanic')) return 'mechanic is gone: an entry names its skill';
		return isNonEmptyString(entry.skill) ? null : 'skill must be a non-empty string';
	},
	item(entry, key, item, keyField, itemField, prompted) {
		const skill = entry.skill as string;
		if (typeof key !== 'string' || !key.startsWith(`${skill}:`) || key === `${skill}:`) {
			return `${keyField} does not match skill`;
		}
		if (!hasSkill(skill)) return null;
		const set = ITEM_SETS.find(({ id }) => id === skillById(skill).items);
		if (!set) return null;
		if (prompted) {
			// An attempt.
			if (!hasCards(skill) || checkKey(set, skill, key, keyField)) return null;
			return checkKeyedItem(set, skill, 'skill', key, item, keyField, itemField, prompted);
		}
		if (hasCards(skill)) {
			// A card no list names is kept and ignored: a key its set cannot read is not refused,
			// and there is no item to compare it with.
			if (checkKey(set, skill, key, keyField)) return null;
			return checkKeyedItem(set, skill, 'skill', key, item, keyField, itemField, prompted);
		}
		return checkKey(set, skill, key, keyField);
	}
};

function checkAttempt(
	attempt: Fields,
	identity: Identity = byMechanic(MECHANICS_BEFORE_V8)
): string | null {
	const header = checkAttemptHeader(attempt);
	if (header) return header;
	if (!isNonEmptyString(attempt.exerciseId)) return 'exerciseId must be a non-empty string';
	const named = identity.named(attempt);
	if (named) return named;
	const data = attempt.data;
	if (!isFields(data) || !Object.hasOwn(data, 'item')) {
		return 'data must be an object with an item';
	}
	if (attempt.tempoBpm !== null && !isPositiveNumber(attempt.tempoBpm)) {
		return 'tempoBpm must be a positive number or null';
	}
	return (
		identity.item(attempt, attempt.cardKey, data.item, 'cardKey', 'data.item', true) ??
		checkAttemptFields(attempt) ??
		checkConfusion(data.confusion, 'data.confusion')
	);
}

/** Optional: a scope is absent, or a non-empty string. */
function isScope(value: unknown): boolean {
	return value === undefined || isNonEmptyString(value);
}

function checkExecution(execution: unknown, index: number): string | null {
	if (!isFields(execution)) return `executions[${index}] must be an object`;
	if (!isNonEmptyString(execution.exerciseId)) {
		return `executions[${index}].exerciseId must be a non-empty string`;
	}
	if (execution.tempoBpm !== null && !isPositiveNumber(execution.tempoBpm)) {
		return `executions[${index}].tempoBpm must be a positive number or null`;
	}
	if (!isScope(execution.scope)) return `executions[${index}].scope must be a non-empty string`;
	return null;
}

function checkSession(session: Fields, kind = true): string | null {
	const problem = checkSessionFields(session, kind);
	if (problem) return problem;
	if (!Array.isArray(session.executions)) return 'executions must be an array';
	for (const [index, execution] of session.executions.entries()) {
		const executionProblem = checkExecution(execution, index);
		if (executionProblem) return executionProblem;
	}
	return null;
}

function checkProgression(progression: Fields): string | null {
	if (!isNonEmptyString(progression.exerciseId)) return 'exerciseId must be a non-empty string';
	if (!rulesOf(progression.mechanic)) return mechanicProblem();
	if (!isPositiveNumber(progression.tempoBpm)) return 'tempoBpm must be a positive number';
	if (!isFiniteNumber(progression.updatedAt)) return 'updatedAt must be a number';
	if (!isScope(progression.scope)) return 'scope must be a non-empty string';
	return null;
}

/** Checks a version 2 file, as exported before 2026-10-06, and returns it unchanged. */
export function validateBackupV2(file: unknown): Fields {
	const backup = checkHeader(file, 2);
	const settingsProblem = checkSettings(backup.settings as Fields);
	if (settingsProblem) throw new Error(`Invalid backup settings: ${settingsProblem}`);
	checkEntries(backup.progressions, 'progressions', checkProgression);
	checkEntries(backup.cards, 'cards', checkCard);
	checkEntries(backup.attempts, 'attempts', checkAttempt);
	checkEntries(backup.sessions, 'sessions', checkSession);
	return backup;
}

/**
 * A version 1 file as version 2. The progression made from its tempo is stamped 0: version 7
 * drops every locate progression, so the stamp is never kept.
 */
function fromV1(backup: V1Backup): Fields {
	const { settings, progressions, cards, attempts, sessions } = convertV1(backup, 0);
	return {
		app: backup.app,
		version: 2,
		exportedAt: backup.exportedAt,
		settings,
		progressions,
		cards,
		attempts,
		sessions
	};
}

// Version 3: attempts keep their raw observations, sessions their measured latency.

function checkObservation(observation: unknown, index: number): string | null {
	const field = `observations[${index}]`;
	if (!isFields(observation)) return `${field} must be an object`;
	if (!isFiniteNumber(observation.atMs)) return `${field}.atMs must be a number`;
	if (!isNonEmptyString(observation.sensor)) return `${field}.sensor must be a non-empty string`;
	if (!isOneOf(observation.fate, OBSERVATION_FATES)) {
		return `${field}.fate must be one of ${OBSERVATION_FATES.join(', ')}`;
	}
	if (observation.correct !== null && typeof observation.correct !== 'boolean') {
		return `${field}.correct must be a boolean or null`;
	}
	if (!Object.hasOwn(observation, 'payload')) return `${field}.payload is required`;
	return null;
}

function checkObservations(value: unknown): string | null {
	if (value === null) return null;
	if (!Array.isArray(value)) return 'observations must be null or an array';
	for (const [index, observation] of value.entries()) {
		const problem = checkObservation(observation, index);
		if (problem) return problem;
	}
	return null;
}

/** Optional: absent until a refused chord is contested. */
function checkContested(value: unknown): string | null {
	return value === undefined || typeof value === 'boolean' ? null : 'contested must be a boolean';
}

/** Optional: why a cycle was contested (development builds). */
function checkContestReason(value: unknown): string | null {
	return value === undefined || typeof value === 'string' ? null : 'contestReason must be a string';
}

function checkAttemptV3(
	attempt: Fields,
	identity: Identity = byMechanic(MECHANICS_BEFORE_V8)
): string | null {
	return (
		checkAttempt(attempt, identity) ??
		checkObservations(attempt.observations) ??
		checkContested(attempt.contested) ??
		checkContestReason(attempt.contestReason) ??
		(isScope(attempt.tempoScope) ? null : 'tempoScope must be a non-empty string')
	);
}

function checkLevelReached(session: Fields): string | null {
	return session.levelReached === undefined || Number.isInteger(session.levelReached)
		? null
		: 'levelReached must be a whole number';
}

function checkSessionV3(session: Fields): string | null {
	// A session of one exercise names it; no other session has to.
	const exerciseOk =
		session.kind === 'exercise' || session.exerciseId !== undefined
			? isNonEmptyString(session.exerciseId)
			: true;
	return (
		checkSession(session) ??
		(isNullableNumber(session.latencyMs) ? null : 'latencyMs must be a number or null') ??
		(exerciseOk ? null : 'exerciseId must be a non-empty string') ??
		checkLevelReached(session)
	);
}

/**
 * Checks a version 3 file and returns it unchanged. Its attempts may be stored before the target
 * model or at it (the recorder wrote both before version 4).
 */
export function validateBackupV3(file: unknown): Fields {
	const backup = checkHeader(file, 3);
	const settingsProblem = checkSettings(backup.settings as Fields);
	if (settingsProblem) throw new Error(`Invalid backup settings: ${settingsProblem}`);
	checkEntries(backup.progressions, 'progressions', checkProgression);
	checkEntries(backup.cards, 'cards', checkCard);
	checkEntries(backup.attempts, 'attempts', checkAttemptV3);
	checkEntries(backup.sessions, 'sessions', checkSessionV3);
	return backup;
}

// Version 4: the target model. Attempts carry their success and the verdict of their relation,
// settings a latency per sensor; level states.

function checkAttemptV4(
	attempt: Fields,
	identity: Identity = byMechanic(MECHANICS_BEFORE_V8)
): string | null {
	if (isBeforeTarget(attempt)) return 'verdict must be { relation, version, value }';
	return checkAttemptV3(attempt, identity);
}

function isNaturalNumber(value: unknown): boolean {
	return Number.isInteger(value) && (value as number) >= 0;
}

/** A level state of every version: its key, its level and its runs. */
function checkLevelStateFields(state: Fields): string | null {
	if (!isNonEmptyString(state.exerciseId)) return 'exerciseId must be a non-empty string';
	if (typeof state.scope !== 'string') return 'scope must be a string (empty without one)';
	if (typeof state.item !== 'string') return 'item must be a string (empty without one)';
	if (!Number.isInteger(state.level)) return 'level must be an integer';
	if (!isNaturalNumber(state.successes)) return 'successes must be a whole number';
	if (!isNaturalNumber(state.failures)) return 'failures must be a whole number';
	return null;
}

/** Versions 4 to 9: a level state may rest until `resumeAfter`. */
function checkLevelState(state: Fields): string | null {
	return (
		checkLevelStateFields(state) ??
		(isNullableNumber(state.resumeAfter) ? null : 'resumeAfter must be a number or null')
	);
}

/** The tables of versions 4 to 10; cards lose their lead at 6, sessions their kind at 9. */
function checkBackupTables(
	backup: Fields,
	cardCheck: Check,
	attemptCheck: Check,
	sessionCheck: Check = checkSessionV3,
	levelStateCheck: Check = checkLevelState
): void {
	const settingsProblem = checkSettingsV4(backup.settings as Fields);
	if (settingsProblem) throw new Error(`Invalid backup settings: ${settingsProblem}`);
	checkEntries(backup.cards, 'cards', cardCheck);
	checkEntries(backup.attempts, 'attempts', attemptCheck);
	checkEntries(backup.sessions, 'sessions', sessionCheck);
	checkEntries(backup.levelStates, 'levelStates', levelStateCheck);
}

/** The checks of versions 4 to 6, which hold the same tables, progressions included. */
function checkBackupBody(backup: Fields, cardCheck: Check = checkCard): void {
	checkEntries(backup.progressions, 'progressions', checkProgression);
	checkBackupTables(backup, cardCheck, checkAttemptV4);
}

/** Version 7: the scope of an attempt is its exercise level's, no longer its tempo's. */
function checkAttemptV7(
	attempt: Fields,
	identity: Identity = byMechanic(MECHANICS_BEFORE_V8)
): string | null {
	if (Object.hasOwn(attempt, 'tempoScope')) return 'tempoScope is renamed scope';
	return (
		checkAttemptV4(attempt, identity) ??
		(isScope(attempt.scope) ? null : 'scope must be a non-empty string')
	);
}

/** Version 8: the rhythm's mechanic is `figure`, and every plan a round plan. */
function checkAttemptV8(attempt: Fields): string | null {
	if (attempt.mechanic === RHYTHM_FIGURE_MECHANIC_V11) {
		return `mechanic ${RHYTHM_FIGURE_MECHANIC_V11} is renamed ${FIGURE_MECHANIC_V12}`;
	}
	if (isCyclePlanV11(attempt.plan)) {
		return 'plan holds a cycle plan (cycleBars), kept as a round plan from version 8';
	}
	return checkAttemptV7(attempt, byMechanic(MECHANICS_V12));
}

/** Version 9: eight exercises are named after their skill; their old ids are refused. */
function renamedExercise(id: unknown, field: string): string | null {
	return typeof id === 'string' && Object.hasOwn(EXERCISE_IDS_V13, id)
		? `${field} ${id} is renamed ${EXERCISE_IDS_V13[id]}`
		: null;
}

/** Version 9: an attempt names its skill, its card key prefixed by it. */
function checkAttemptV9(attempt: Fields): string | null {
	if (isCyclePlanV11(attempt.plan)) {
		return 'plan holds a cycle plan (cycleBars), kept as a round plan from version 8';
	}
	return renamedExercise(attempt.exerciseId, 'exerciseId') ?? checkAttemptV7(attempt, BY_SKILL);
}

/**
 * Version 9: a level state may keep an old exercise id, an exercise without a definition (the
 * migration keeps a state under it when its new key was already held).
 */
const checkLevelStateV9 = checkLevelState;

/** Version 9: a session says the routine or the exercise it played, no longer its kind. */
function checkSessionV9(session: Fields): string | null {
	if (Object.hasOwn(session, 'kind')) return 'kind is gone: a session says its routine or exercise';
	if (Object.hasOwn(session, 'exerciseId')) return 'exerciseId is renamed exercise';
	if (session.routine !== undefined && !isNonEmptyString(session.routine)) {
		return 'routine must be a non-empty string';
	}
	if (session.exercise !== undefined && !isNonEmptyString(session.exercise)) {
		return 'exercise must be a non-empty string';
	}
	if (session.free !== undefined && session.free !== true) return 'free must be true';
	const executions = Array.isArray(session.executions) ? session.executions : [];
	return (
		renamedExercise(session.exercise, 'exercise') ??
		executions.reduce<string | null>(
			(problem, execution: unknown, index) =>
				problem ??
				(isFields(execution)
					? renamedExercise(execution.exerciseId, `executions[${index}].exerciseId`)
					: null),
			null
		) ??
		checkSession(session, false) ??
		(isNullableNumber(session.latencyMs) ? null : 'latencyMs must be a number or null') ??
		checkLevelReached(session)
	);
}

/** Version 9: an imported definition file, its text as it was read. */
function checkDefinitionFile(file: Fields): string | null {
	if (!isNonEmptyString(file.name)) return 'name must be a non-empty string';
	if (typeof file.text !== 'string') return 'text must be a string';
	if (!isFiniteNumber(file.importedAt)) return 'importedAt must be a number';
	return null;
}

/** Version 9: the imported definition files, each checked, no two of the same name. */
function checkDefinitionFiles(value: unknown): void {
	checkEntries(value, 'definitionFiles', checkDefinitionFile);
	const seen = new Map<string, number>();
	(value as Fields[]).forEach((file, index) => {
		const name = file.name as string;
		const first = seen.get(name);
		if (first !== undefined) {
			throw new Error(
				`Invalid definitionFiles entry at index ${index}: name ${name} is already taken at index ${first}`
			);
		}
		seen.set(name, index);
	});
}

/** Version 9: a card names its skill, its key prefixed by it; no lead. */
function checkCardV9(card: Fields): string | null {
	return (
		BY_SKILL.named(card) ??
		BY_SKILL.item(card, card.key, card.item, 'key', 'item', false) ??
		checkSchedulingAndDates(card, checkNoLead)
	);
}

/** Checks a version 4 file and returns it unchanged: its level states are those of the exercises. */
export function validateBackupV4(file: unknown): Fields {
	const backup = checkHeader(file, 4);
	checkBackupBody(backup);
	return backup;
}

/** Checks a version 5 file and returns it unchanged: its cards hold their lead. */
export function validateBackupV5(file: unknown): Fields {
	const backup = checkHeader(file, 5);
	checkBackupBody(backup);
	return backup;
}

/** Checks a version 6 file and returns it unchanged: no card holds a lead. */
export function validateBackupV6(file: unknown): BackupV6 {
	const backup = checkHeader(file, 6);
	checkBackupBody(backup, checkCardV6);
	return backup as unknown as BackupV6;
}

/** Versions 7 and 8 hold no progressions: a tempo is an exercise level. */
function checkNoProgressions(backup: Fields): void {
	if (Object.hasOwn(backup, 'progressions')) {
		throw new Error('Backup field "progressions" is gone: a tempo is an exercise level');
	}
}

/**
 * Checks a version 7 file and returns it unchanged: no progressions (a tempo is an exercise
 * level), attempts carry `scope`; the rhythm's are of the version-11 rhythm mechanic
 * (`RHYTHM_FIGURE_MECHANIC_V11`).
 */
export function validateBackupV7(file: unknown): BackupV7 {
	const backup = checkHeader(file, 7);
	checkNoProgressions(backup);
	checkBackupTables(backup, checkCardV6, checkAttemptV7);
	return backup as unknown as BackupV7;
}

/**
 * Checks a version 8 file and returns it unchanged: as version 7, the rhythm's attempts of the
 * mechanic `figure`, every plan a round plan.
 */
export function validateBackupV8(file: unknown): BackupV8 {
	const backup = checkHeader(file, 8);
	checkNoProgressions(backup);
	checkBackupTables(backup, checkCardV6, checkAttemptV8);
	return backup as unknown as BackupV8;
}

/**
 * Checks a version 9 file and returns it unchanged: cards and attempts name their skill, their
 * keys prefixed by it; sessions their routine or exercise; no old id of the eight exercises named
 * after their skill (`EXERCISE_IDS_V13`); the imported definition files, one per name.
 */
export function validateBackupV9(file: unknown): BackupV9 {
	const backup = checkHeader(file, 9);
	checkNoProgressions(backup);
	checkBackupTables(backup, checkCardV9, checkAttemptV9, checkSessionV9, checkLevelStateV9);
	checkDefinitionFiles(backup.definitionFiles);
	return backup as unknown as BackupV9;
}

/** Version 10: levels are counted from 1, and a level state no longer rests. */
function checkLevelStateV10(state: Fields): string | null {
	if (Object.hasOwn(state, 'resumeAfter')) return 'resumeAfter is gone: a level does not rest';
	return checkLevelStateFields(state);
}

/**
 * Checks a version 10 file and returns it unchanged: as version 9, its levels counted from 1
 * (issue #19), no `resumeAfter` on a level state. An attempt stored before may keep the phase
 * `probe` and its list of aids (`AIDS_V13`).
 */
export function validateBackupV10(file: unknown): BackupFile {
	const backup = checkHeader(file, 10);
	checkNoProgressions(backup);
	checkBackupTables(backup, checkCardV9, checkAttemptV9, checkSessionV9, checkLevelStateV10);
	checkDefinitionFiles(backup.definitionFiles);
	return backup as unknown as BackupFile;
}

/**
 * Accepts version 10, and versions 1 to 9 brought to it by the migration chain, the one the
 * database upgrade runs. Throws a readable error on anything else.
 */
export function validateBackup(file: unknown): BackupFile {
	if (!isFields(file)) throw new Error('Backup file is not a JSON object');
	if (file.app !== 'neckspert-play') throw new Error('Not a Neckspert Play backup');
	const toV10 = (v9: Fields) => validateBackupV10(backupV9ToV10(validateBackupV9(v9)));
	const toV9 = (v8: Fields) => toV10(backupV8ToV9(validateBackupV8(v8)));
	const toV8 = (v7: Fields) => toV9(backupV7ToV8(validateBackupV7(v7)));
	const toV7 = (v6: Fields) => toV8(backupV6ToV7(validateBackupV6(v6)));
	const toV6 = (v5: Fields) => toV7(backupV5ToV6(validateBackupV5(v5)));
	const toV5 = (v4: Fields) => toV6(backupV4ToV5(validateBackupV4(v4)));
	const toV4 = (v3: Fields) => toV5(backupV3ToV4(v3, relationOfMechanic));
	if (file.version === 1) {
		return toV4(validateBackupV3(fromV2(fromV1(validateBackupV1(file)))));
	}
	if (file.version === 2) return toV4(validateBackupV3(fromV2(validateBackupV2(file))));
	if (file.version === 3) return toV4(validateBackupV3(file));
	if (file.version === 4) return toV5(file);
	if (file.version === 5) return toV6(file);
	if (file.version === 6) return toV7(file);
	if (file.version === 7) return toV8(file);
	if (file.version === 8) return toV9(file);
	if (file.version === 9) return toV10(file);
	if (file.version === 10) return validateBackupV10(file);
	throw new Error(`Unsupported backup version: ${String(file.version)}`);
}
