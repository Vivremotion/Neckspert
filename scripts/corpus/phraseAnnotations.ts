/**
 * The minimal annotation format for phrase placement takes, independent of the prediction.
 *
 * An annotation file describes what was played, never what the engine should find. Each take
 * references its WAV, states its tempo, grid, explicit latency and origin, lists the planned
 * metronome clicks and the ground-truth attacks (audible attack referenced in the WAV, pitch when
 * known, expected musical range, ambiguous cases flagged for exclusion).
 *
 * Four instants are distinguished: the planned click, the played attack (ground truth), the
 * detected attack (sensor output) and the result arrival (when the note detector produces its
 * reading). Latency is applied once, at entry.
 *
 * Private data stays out of git: annotation files and WAVs live under a git-ignored directory.
 */
import { gridChanges, type ChordGrid } from '../../src/lib/domain/grid/grid.ts';

export const PHRASE_ANNOTATION_VERSION = 1;

export interface PhraseAnnotationFile {
	version: number;
	takes: PhraseTakeAnnotation[];
}

export interface PhraseTakeAnnotation {
	id: string;
	/** WAV filename, relative to the annotation file's directory. */
	wav: string;
	tempoBpm: number;
	grid: GridAnnotation;
	/** Explicit latency in ms, applied once at entry. */
	latencyMs: number;
	/** Where the annotation comes from (e.g. 'annotated-by-author'). */
	origin: string;
	/** Planned metronome clicks, distinct from played attacks. */
	clicks: PlannedClick[];
	/** Ground-truth attacks, sorted by time. */
	attacks: GroundTruthAttack[];
}

export interface GridAnnotation {
	beatsPerBar: number;
	bars: number;
	chords: { bar: number; beat: number; symbol: string }[];
}

export interface PlannedClick {
	timeSec: number;
	beat: number;
}

export interface GroundTruthAttack {
	/** Audible attack time in the WAV, in seconds. */
	timeSec: number;
	/** MIDI pitch if known, null when unknown. */
	midi: number | null;
	/** Index of the expected musical range (grid change). */
	rangeIndex: number;
	/** True to exclude this attack from scoring (ambiguous case). */
	ambiguous?: boolean;
}

function fail(message: string): never {
	throw new RangeError(`invalid phrase annotation: ${message}`);
}

function checkTake(take: PhraseTakeAnnotation, index: number, seenIds: Set<string>): void {
	const at = `take ${index}`;
	if (typeof take.id !== 'string' || take.id.length === 0) fail(`${at}: missing id`);
	if (seenIds.has(take.id)) fail(`${at}: duplicate id "${take.id}"`);
	seenIds.add(take.id);
	if (typeof take.wav !== 'string' || take.wav.length === 0)
		fail(`${at} ("${take.id}"): missing wav`);
	if (typeof take.tempoBpm !== 'number' || !Number.isFinite(take.tempoBpm) || take.tempoBpm <= 0) {
		fail(`${at} ("${take.id}"): tempoBpm must be a positive finite number, got ${take.tempoBpm}`);
	}
	if (
		typeof take.latencyMs !== 'number' ||
		!Number.isFinite(take.latencyMs) ||
		take.latencyMs < 0
	) {
		fail(
			`${at} ("${take.id}"): latencyMs must be a non-negative finite number, got ${take.latencyMs}`
		);
	}
	if (typeof take.origin !== 'string' || take.origin.length === 0) {
		fail(`${at} ("${take.id}"): missing origin`);
	}
	checkGrid(take.grid, take.id);
	checkClicks(take.clicks, take.id);
	checkAttacks(take.attacks, take.grid, take.id);
}

function checkGrid(grid: GridAnnotation, takeId: string): void {
	if (typeof grid !== 'object' || grid === null) fail(`take "${takeId}": missing grid`);
	if (!Number.isInteger(grid.beatsPerBar) || grid.beatsPerBar <= 0) {
		fail(`take "${takeId}": grid.beatsPerBar must be a positive integer`);
	}
	if (!Number.isInteger(grid.bars) || grid.bars <= 0) {
		fail(`take "${takeId}": grid.bars must be a positive integer`);
	}
	if (!Array.isArray(grid.chords) || grid.chords.length === 0) {
		fail(`take "${takeId}": grid.chords must be a non-empty array`);
	}
	const first = grid.chords[0];
	if (first.bar !== 1 || first.beat !== 1) {
		fail(`take "${takeId}": grid's first chord must be on bar 1, beat 1`);
	}
	for (let i = 0; i < grid.chords.length; i++) {
		const chord = grid.chords[i];
		if (typeof chord.symbol !== 'string' || chord.symbol.length === 0) {
			fail(`take "${takeId}": grid chord ${i} has no symbol`);
		}
		if (i > 0) {
			const prev = grid.chords[i - 1];
			const prevBeats = (prev.bar - 1) * grid.beatsPerBar + (prev.beat - 1);
			const currBeats = (chord.bar - 1) * grid.beatsPerBar + (chord.beat - 1);
			if (currBeats <= prevBeats) {
				fail(`take "${takeId}": grid chord ${i} does not come after the one before`);
			}
		}
	}
}

function checkClicks(clicks: PlannedClick[], takeId: string): void {
	if (!Array.isArray(clicks)) fail(`take "${takeId}": clicks must be an array`);
	for (const [i, click] of clicks.entries()) {
		if (typeof click.timeSec !== 'number' || !Number.isFinite(click.timeSec) || click.timeSec < 0) {
			fail(`take "${takeId}": click ${i} has invalid timeSec ${click.timeSec}`);
		}
	}
}

function checkAttacks(attacks: GroundTruthAttack[], grid: GridAnnotation, takeId: string): void {
	if (!Array.isArray(attacks)) fail(`take "${takeId}": attacks must be an array`);
	// The number of ranges is the number of grid changes (equal adjacent symbols merge).
	const chordGrid: ChordGrid = {
		id: takeId,
		title: takeId,
		beatsPerBar: grid.beatsPerBar as 4,
		bars: grid.bars,
		chords: grid.chords
	};
	let changeCount: number;
	try {
		changeCount = gridChanges(chordGrid).length;
	} catch (error) {
		fail(`take "${takeId}": grid is invalid: ${(error as Error).message}`);
	}
	let previous = -Infinity;
	for (const [i, attack] of attacks.entries()) {
		if (
			typeof attack.timeSec !== 'number' ||
			!Number.isFinite(attack.timeSec) ||
			attack.timeSec < 0
		) {
			fail(`take "${takeId}": attack ${i} has invalid timeSec ${attack.timeSec}`);
		}
		if (attack.timeSec <= previous) {
			fail(`take "${takeId}": attacks must be sorted by timeSec in strictly increasing order`);
		}
		previous = attack.timeSec;
		if (
			attack.midi !== null &&
			(typeof attack.midi !== 'number' || !Number.isInteger(attack.midi))
		) {
			fail(`take "${takeId}": attack ${i} has invalid midi ${attack.midi}`);
		}
		if (
			typeof attack.rangeIndex !== 'number' ||
			!Number.isInteger(attack.rangeIndex) ||
			attack.rangeIndex < 0
		) {
			fail(`take "${takeId}": attack ${i} has invalid rangeIndex ${attack.rangeIndex}`);
		}
		if (attack.rangeIndex >= changeCount) {
			fail(
				`take "${takeId}": attack ${i} has rangeIndex ${attack.rangeIndex}, but the grid has only ${changeCount} changes`
			);
		}
	}
}

/**
 * Validates and normalizes a parsed annotation file. Throws a RangeError with an actionable
 * message on any invalid entry.
 */
export function parsePhraseAnnotations(raw: unknown): PhraseAnnotationFile {
	if (typeof raw !== 'object' || raw === null) fail('the file must be a JSON object');
	const file = raw as Record<string, unknown>;
	if (file.version !== PHRASE_ANNOTATION_VERSION) {
		fail(`version must be ${PHRASE_ANNOTATION_VERSION}, got ${file.version}`);
	}
	if (!Array.isArray(file.takes)) fail('takes must be an array');
	const seenIds = new Set<string>();
	for (const [i, take] of file.takes.entries()) {
		checkTake(take as PhraseTakeAnnotation, i, seenIds);
	}
	return raw as PhraseAnnotationFile;
}
