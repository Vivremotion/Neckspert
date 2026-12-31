import type {
	AttackDetectorPort,
	AudioClockPort,
	ChordReport,
	ChordVerifierPort,
	NoteDetectorPort,
	NoteOnset,
	NoteRejection,
	PreAttack
} from '$lib/application/ports';

/** Something a sensor perceived, at its audio time (seconds), latency already removed. */
export interface Observation {
	time: number;
	payload: unknown;
	/** False when the sensor perceived something but could not read it (its payload says why). */
	readable: boolean;
	/**
	 * True when the instant is reliable even though the reading is not: the sensor dated an
	 * attack it could not read. A mode that keeps such onsets (`keepsUnreadableOnset`) may place
	 * the instant and leave the content unknown.
	 */
	hasOnset?: boolean;
	/**
	 * False when a better reading of the same attack (same `time`) will follow. Omitted: final,
	 * as every note and tap is.
	 */
	final?: boolean;
}

export interface ObservationSource {
	/** Returns the unsubscribe function. */
	onObservation(callback: (observation: Observation) => void): () => void;
	/** Sources fed by the screen take their values here. */
	push?(payload: unknown): void;
	/**
	 * What the round that opens listens for, as its presenter prepared it; null when nothing.
	 * Opaque to the core: only the sensor reads it.
	 */
	expect?(expectation: unknown): void;
}

/** Opens a source for one series, once the calibrated latency is known. */
export type SensorFactory = (context: {
	latencyMs: number;
	clock: AudioClockPort;
}) => ObservationSource;

/** Readable payload of a played note: what was heard, not when. */
export type NotePayload = Pick<NoteOnset, 'midi' | 'frequencyHz' | 'clarity'>;

/** Unreadable payload of a played note: why the attack could not be read. */
export type NoteRejectionPayload = Omit<NoteRejection, 'time'>;

/**
 * Played notes: each attack, dated minus the calibrated latency. An attack whose pitch could not
 * be read is still an observation, unreadable; its instant is the attack's, reliable (`hasOnset`),
 * as the rejection contract dates it.
 */
export function noteSensor(detector: NoteDetectorPort): SensorFactory {
	return ({ latencyMs }) => ({
		onObservation: (callback) => {
			const stopNotes = detector.onNote(({ time, midi, frequencyHz, clarity }) =>
				callback({
					time: time - latencyMs / 1000,
					payload: { midi, frequencyHz, clarity } satisfies NotePayload,
					readable: true
				})
			);
			const stopRejections = detector.onRejected(({ time, ...reason }) =>
				callback({
					time: time - latencyMs / 1000,
					payload: reason satisfies NoteRejectionPayload,
					readable: false,
					hasOnset: true
				})
			);
			return () => {
				stopNotes();
				stopRejections();
			};
		}
	});
}

/** Payload of a pitchless attack: how hard it was, and where it came from. */
export type AttackPayload = { strength: number; channel?: number; preAttack?: PreAttack };

/**
 * Pitchless attacks: each one, dated minus the calibrated latency. Nothing is read from the
 * sound, so every attack is readable.
 */
export function attackSensor(detector: AttackDetectorPort): SensorFactory {
	return ({ latencyMs }) => ({
		onObservation: (callback) =>
			detector.onAttack(({ time, strength, channel, preAttack }) => {
				const payload: AttackPayload = { strength };
				if (channel !== undefined) payload.channel = channel;
				if (preAttack) payload.preAttack = preAttack;
				callback({ time: time - latencyMs / 1000, payload, readable: true });
			})
	});
}

/** Taps on the screen: each pushed value, dated on the audio clock when it arrives. */
export function tapSensor(): SensorFactory {
	return ({ clock }) => {
		const listeners = new Set<(observation: Observation) => void>();
		return {
			onObservation: (callback) => {
				listeners.add(callback);
				return () => listeners.delete(callback);
			},
			push: (payload) => {
				const observation = { time: clock.now(), payload, readable: true };
				listeners.forEach((listener) => listener(observation));
			}
		};
	};
}

/** Payload of a chord report: what was heard and judged, and whether it is final; not when. */
export type ChordObservationPayload = Omit<ChordReport, 'time'>;

/**
 * Played chords: each report of the verifier, dated at its attack minus the calibrated latency.
 * The expectation of each round goes to the verifier as the presenter prepared it.
 */
export function chordSensor(verifier: ChordVerifierPort): SensorFactory {
	return ({ latencyMs }) => ({
		onObservation: (callback) =>
			verifier.onReport(({ time, ...payload }) =>
				callback({
					time: time - latencyMs / 1000,
					payload: payload satisfies ChordObservationPayload,
					readable: true,
					final: payload.final
				})
			),
		expect: (expectation) =>
			verifier.expect(expectation as Parameters<ChordVerifierPort['expect']>[0])
	});
}
