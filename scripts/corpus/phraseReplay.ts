/**
 * The replay module of the phrase placement bench. Two paths through the same production
 * placement computation (`subdivisionTimes` then `placeAttacks`, as the phrase pairing uses):
 *
 * - `idealClockAttacks`: ground-truth attack times injected directly into the placement.
 *   This path isolates the time engine from the audio chain.
 * - `audioChainAttacks`: the WAV replayed through the production attack detector and note
 *   detector (`WebAudioAttackDetector` + `PresenceNoteDetector` over a `FakeFrameSource`), then
 *   the detected attacks placed by the same computation. This path measures the full chain.
 *
 * Both paths share one temporal reference frame: the tempo map origin is the WAV time of grid
 * position 0, derived from the annotated clicks (the first click's beat tells which grid beat
 * it marks). Attacks outside `[startS, endS)` are rejected, as `PhrasePairing.offer` rejects
 * them (`before-window`, `after-capture`).
 *
 * The engine is never duplicated: ranges come from `gridChanges`, positions from
 * `subdivisionTimes`, placement from `placeAttacks`.
 */
import { resolve } from 'node:path';
import { gridChanges, type ChordGrid } from '../../src/lib/domain/grid/grid.ts';
import { Fraction } from '../../src/lib/domain/time/fraction.ts';
import { createTempoMap, type TempoMap } from '../../src/lib/domain/time/tempoMap.ts';
import { BEAT_RESOLUTION } from '../../src/lib/domain/time/meter.ts';
import {
	subdivisionTimes,
	subdivisionCandidateCount,
	MAX_SUBDIVISION_CANDIDATES
} from '../../src/lib/domain/time/judge/subdivisions.ts';
import {
	placeAttacks,
	type PlacementStrategy
} from '../../src/lib/domain/time/judge/optionalPlacement.ts';
import { WebAudioAttackDetector } from '../../src/lib/infrastructure/audio/attacks/WebAudioAttackDetector.ts';
import { PresenceNoteDetector } from '../../src/lib/infrastructure/audio/detection/PresenceNoteDetector.ts';
import { FakeFrameSource } from '../../src/lib/infrastructure/audio/chords/testing/frames.ts';
import type { AttackEvent, NoteOnset, NoteRejection } from '../../src/lib/application/ports.ts';
import type { PhraseTakeAnnotation } from './phraseAnnotations.ts';
import type { DetectedAttack } from './phraseReport.ts';
import { readWavFile } from './loadTake.ts';

export interface PhraseRange {
	/** Index of the grid change this range covers. */
	changeIndex: number;
	/** Range start in WAV seconds (inclusive). */
	fromS: number;
	/** Range end in WAV seconds (exclusive). */
	toS: number;
}

export interface PhraseRanges {
	ranges: PhraseRange[];
	map: TempoMap;
	/** WAV time of grid position 0 (bar 1, beat 1), derived from the annotated clicks. */
	originS: number;
	/** Passage start in WAV seconds (inclusive). Attacks before this are rejected. */
	startS: number;
	/** Passage end in WAV seconds (exclusive). Attacks at or after this are rejected. */
	endS: number;
	/** Total length of the grid in seconds. */
	lengthS: number;
}

const QUARTER = Fraction.of(1, 4);

/**
 * The WAV time of grid position 0, derived from the annotated clicks. The first click marks
 * a known grid beat; the origin is that click's time minus the beat's offset from position 0.
 * Without clicks, the origin is 0 (the WAV starts on the downbeat).
 */
function musicalOriginS(take: PhraseTakeAnnotation): number {
	if (take.clicks.length === 0) return 0;
	const first = take.clicks[0];
	const secondsPerBeat = 60 / take.tempoBpm;
	return first.timeSec - (first.beat - 1) * secondsPerBeat;
}

/**
 * Builds the phrase ranges from a take's grid and tempo: one contiguous range per grid change,
 * covering the whole grid. The tempo map origin is the WAV time of grid position 0, derived
 * from the annotated clicks — both paths share this reference frame.
 */
export function buildPhraseRanges(take: PhraseTakeAnnotation): PhraseRanges {
	const chordGrid: ChordGrid = {
		id: take.id,
		title: take.id,
		beatsPerBar: take.grid.beatsPerBar as 4,
		bars: take.grid.bars,
		chords: take.grid.chords
	};
	const changes = gridChanges(chordGrid);
	const originS = musicalOriginS(take);
	const map = createTempoMap(originS, [{ at: Fraction.ZERO, bpm: take.tempoBpm, unit: QUARTER }]);
	const totalBeats = take.grid.bars * take.grid.beatsPerBar;
	const endS = map.toSeconds(Fraction.of(totalBeats).mul(QUARTER));
	const lengthS = endS - originS;

	const ranges: PhraseRange[] = changes.map((change, index) => {
		const fromS = map.toSeconds(Fraction.fromNumber(change.at, BEAT_RESOLUTION).mul(QUARTER));
		const toS =
			index + 1 < changes.length
				? map.toSeconds(Fraction.fromNumber(changes[index + 1].at, BEAT_RESOLUTION).mul(QUARTER))
				: endS;
		return { changeIndex: index, fromS, toS };
	});

	return { ranges, map, originS, startS: originS, endS, lengthS };
}

/**
 * Places detected attack times on the beat's subdivisions and attributes each to its range.
 * Uses the production `subdivisionTimes` and `placeAttacks` — the same functions the phrase
 * pairing uses. Attacks outside `[startS, endS)` are rejected, as `PhrasePairing.offer`
 * rejects them. Without divisions, each attack is attributed to the range it was heard in
 * and its placement is null.
 */
export function placeDetectedAttacks(
	attacksS: readonly number[],
	ranges: PhraseRanges,
	tempoBpm: number,
	divisions: readonly number[] | null,
	windowMs: number,
	strategy: PlacementStrategy = 'nearest'
): DetectedAttack[] {
	// Reject attacks outside the passage, as PhrasePairing.offer does.
	const inRange = attacksS.filter((t) => t >= ranges.startS && t < ranges.endS);
	if (inRange.length === 0) return [];

	if (divisions === null) {
		return inRange.map((timeSec) => ({
			timeSec,
			midi: null,
			readable: false,
			rangeIndex: heardRangeIndex(timeSec, ranges.ranges),
			placement: null,
			offsetMs: null
		}));
	}

	const totalBeats = Math.ceil(ranges.lengthS / (60 / tempoBpm));
	const end = Fraction.of(totalBeats).mul(QUARTER);
	const candidateCount = subdivisionCandidateCount(ranges.map, Fraction.ZERO, end, divisions);
	if (candidateCount > MAX_SUBDIVISION_CANDIDATES) {
		throw new RangeError(
			`phrase asks ${candidateCount} subdivision candidates, at most ${MAX_SUBDIVISION_CANDIDATES}`
		);
	}
	const slotsS = subdivisionTimes(ranges.map, Fraction.ZERO, end, divisions);
	const placement = placeAttacks(inRange, slotsS, windowMs, strategy);

	// Map each slot to its range index.
	const slotRange: number[] = slotsS.map((slot) => heardRangeIndex(slot, ranges.ranges));

	return inRange.map((timeSec, i) => {
		const slot = placement[i];
		return {
			timeSec,
			midi: null,
			readable: false,
			rangeIndex: slot !== null ? slotRange[slot] : heardRangeIndex(timeSec, ranges.ranges),
			placement: slot !== null ? 'inside' : 'outside',
			offsetMs: slot !== null ? (timeSec - slotsS[slot]) * 1000 : null
		};
	});
}

/** The index of the range a time was heard in. */
function heardRangeIndex(timeSec: number, ranges: readonly PhraseRange[]): number {
	for (const range of ranges) {
		if (timeSec >= range.fromS && timeSec < range.toS) return range.changeIndex;
	}
	// Past the last range's end: attribute to the last range (benefit of the doubt).
	// Attacks past the passage end are already filtered out by the caller.
	return ranges[ranges.length - 1].changeIndex;
}

/**
 * The ideal-clock path: ground-truth attacks placed by the production computation, in isolation
 * from the audio chain. No latency is subtracted — the ideal path tests the placement engine
 * with the annotated times as they stand; latency correction belongs to the audio chain.
 * Ambiguous attacks are skipped. Pitch and readability come from the annotation.
 */
export function idealClockAttacks(
	take: PhraseTakeAnnotation,
	ranges: PhraseRanges,
	divisions: readonly number[] | null,
	windowMs: number,
	strategy: PlacementStrategy = 'nearest'
): DetectedAttack[] {
	// Filter to in-passage attacks first, so the mapping to the scored list is preserved.
	const scored = take.attacks.filter(
		(a) => !a.ambiguous && a.timeSec >= ranges.startS && a.timeSec < ranges.endS
	);
	const times = scored.map((a) => a.timeSec);
	const placed = placeDetectedAttacks(times, ranges, take.tempoBpm, divisions, windowMs, strategy);
	return placed.map((attack, i) => ({
		...attack,
		midi: scored[i].midi,
		readable: scored[i].midi !== null
	}));
}

/**
 * The audio-chain path: the WAV replayed through the production attack detector and note
 * detector, then the detected attacks placed by the same computation. Latency is subtracted
 * once from each detected attack time. Each reading's arrival instant is tracked: a pitch
 * that arrives after the passage end is not counted as readable, as the production chain
 * closes the round before the reading lands. Attacks that produced no readable pitch are
 * kept with their instant (the phrase pairing keeps unreadable onsets too).
 */
export async function audioChainAttacks(
	take: PhraseTakeAnnotation,
	ranges: PhraseRanges,
	divisions: readonly number[] | null,
	windowMs: number,
	strategy: PlacementStrategy = 'nearest',
	wavDir?: string
): Promise<DetectedAttack[]> {
	const wavPath = wavDir ? resolve(wavDir, take.wav) : resolve(take.wav);
	const wav = readWavFile(wavPath);
	const source = new FakeFrameSource(wav.sampleRate, wav.samples);
	const sensor = new WebAudioAttackDetector(source);
	const detector = new PresenceNoteDetector(source, sensor);

	const attacks: AttackEvent[] = [];
	const notes = new Map<number, NoteOnset>();
	const rejections = new Map<number, NoteRejection>();
	// Track when each reading arrives during playback, not just its stamped attack time.
	const noteArrivals = new Map<number, number>();
	const rejectionArrivals = new Map<number, number>();
	let playbackTimeS = 0;
	source.onFrame((frame) => {
		playbackTimeS = frame.frameTime + frame.samples.length / wav.sampleRate;
	});
	sensor.onAttack((a) => attacks.push(a));
	detector.onNote((n) => {
		notes.set(n.time, n);
		noteArrivals.set(n.time, playbackTimeS);
	});
	detector.onRejected((r) => {
		rejections.set(r.time, r);
		rejectionArrivals.set(r.time, playbackTimeS);
	});

	source.playUntil();

	// Collect one entry per detected attack: its corrected time, the pitch reading if any,
	// and when the reading arrived during playback.
	const latencyS = take.latencyMs / 1000;
	const detected = attacks.map((attack) => {
		const timeSec = attack.time - latencyS;
		const note = notes.get(attack.time);
		const arrivalS = noteArrivals.get(attack.time) ?? rejectionArrivals.get(attack.time);
		return {
			timeSec,
			midi: note?.midi ?? null,
			readable: note !== undefined,
			arrivalS,
			rejected: rejections.has(attack.time)
		};
	});

	// Sort by corrected time (latency is constant, so order is preserved).
	detected.sort((a, b) => a.timeSec - b.timeSec);

	// Filter to in-passage attacks first, so the mapping is preserved.
	const inPassage = detected.filter((d) => d.timeSec >= ranges.startS && d.timeSec < ranges.endS);
	const times = inPassage.map((d) => d.timeSec);
	const placed = placeDetectedAttacks(times, ranges, take.tempoBpm, divisions, windowMs, strategy);

	return placed.map((attack, i) => {
		const d = inPassage[i];
		// A reading that arrived after the passage end is not counted as readable:
		// the production chain closes the round before the reading lands.
		const arrivedAfterEnd = d.arrivalS !== undefined && d.arrivalS >= ranges.endS;
		return {
			...attack,
			midi: arrivedAfterEnd ? null : d.midi,
			readable: arrivedAfterEnd ? false : d.readable,
			arrivalS: d.arrivalS
		};
	});
}
