import { contentJudges } from '$lib/domain/judges';
import {
	Fraction,
	PlanRound,
	POSITION_RESOLUTION,
	segmentAt,
	type CycleReport,
	type CycleThresholds,
	type LiveReading,
	type RoundEvent,
	type RoundModes,
	type RoundOutcome,
	type RoundPlan,
	type TempoMap
} from '$lib/domain/time';
import type { ObservationFate, PlannedItem } from '$lib/domain/types';
import { logDetection } from '$lib/debug/detectionLog';
import type { SensorKind } from '$lib/application/sets/types';
import { ObservationSpan } from '../observationSpan';
import type { Observation, ObservationSource } from '../sensors';
import type { Transport } from '../transport';
import { inFreeTime } from './placement';

/** What a round tells its controller: a miss shown while it listens on, or its settlement (once). */
export type RunnerEvent =
	{ kind: 'provisional'; outcome: RoundOutcome } | { kind: 'settled'; outcome: RoundOutcome };

/** Why an observation did not answer, as the detection log says it. */
const FATE_LOG: Partial<Record<ObservationFate, string>> = {
	settled: 'une réponse a déjà été prise pour cette demande — celle-ci est ignorée',
	'before-window':
		'arrivée avant la consigne ou juste après son apparition, elle appartient à la précédente',
	'after-capture': 'arrivée après la fin de l’écoute hors temps',
	'other-sensor': 'ce capteur n’est pas celui que le tour écoute',
	unreadable: 'lecture illisible'
};

/**
 * How long after an attack its reading may still come, beyond the sensor's latency: a zone is
 * told closed only then, or a note played late in it is told missed and its reading added.
 */
export const LIVE_READING_MARGIN_S = 0.2;

/** Absorbs the float error of a beat falling exactly on an instant of the round. */
const TIME_EPSILON_S = 1e-9;

/**
 * One round on the transport: opens its PlanRound, tells the sensors what to listen for, routes
 * observations into its span, wakes the round, settles it.
 *
 * It wakes the round (`advance`) on every beat of the map from the prompt to the end of
 * listening (`listenUntilTime`), and at the end of listening itself when no beat falls there.
 * A round in free time (every expectation `at: null`) has no beat to wake on: it settles on its
 * answer, or when the controller closes it.
 * It does not wake at the handover, nor at any beat from it on: the controller closes the round
 * there (`close`), after the expectations are withdrawn, so that what a sensor reports at once (a
 * window cut short) lands in the round that ends; a wake-up there would settle it first.
 *
 * The span opens with the round and stays open after the settlement (what comes until the next
 * round is kept, as `'settled'`); the controller closes it at the next round's opening.
 */
export class RoundRunner {
	readonly span: ObservationSpan;
	/** Audio seconds of the handover, when the round has one. */
	readonly handoverTime: number | null;

	readonly #round: PlanRound;
	readonly #plan: RoundPlan;
	readonly #sources: ReadonlyMap<SensorKind, ObservationSource>;
	readonly #onEvent: (event: RunnerEvent) => void;
	#wakeUps: (() => void)[] = [];
	#settled = false;
	/** `close` is withdrawing the expectations: a settlement then is returned by `close`. */
	#closing = false;
	#closedWith: RoundOutcome | null = null;
	#withdrawn = false;
	readonly #onLive: ((reading: LiveReading) => void) | null;
	/** How many things the last reading told: a reading that tells nothing more is not told. */
	#liveTold = 0;
	/** Every expectation is in free time: no beat, no wake-up. */
	readonly #isFree: boolean;
	readonly #debug: { lines(payload: unknown, sensor: SensorKind): string[] } | null;

	constructor(input: {
		plan: RoundPlan;
		item: PlannedItem;
		/** Bar position of the round's start on the transport (fractions allowed). */
		at: Fraction;
		chained: boolean;
		/**
		 * Audio seconds the controller opened the round at: a round in free time counts its
		 * prompt from there; a timed round's prompt is on the map.
		 */
		openedAt: number;
		transport: Transport;
		map: TempoMap;
		/** The calibrated latency of a sensor; the round takes that of its first expectation's. */
		latencyOf: (sensor: SensorKind) => CycleReport['latency'];
		/** The level's thresholds, for a verdict that reads them; none by default. */
		thresholds?: CycleThresholds | null;
		sources: ReadonlyMap<SensorKind, ObservationSource>;
		expectation: Partial<Record<SensorKind, unknown>>;
		/** The presenter's lines for an observation's payload, written to the detection log. */
		/** Its sensor tells which payload it is: a presenter describes its own sensors' only. */
		debug?: { lines(payload: unknown, sensor: SensorKind): string[] };
		/** Modes injected for a test, beside the public registry's. */
		modes?: RoundModes;
		onEvent: (event: RunnerEvent) => void;
		/** Asked: told what the round can already tell, each time it can tell more. */
		onLive?: (reading: LiveReading) => void;
	}) {
		const { plan, transport, map } = input;
		this.#plan = plan;
		this.#isFree = inFreeTime(plan);
		this.#sources = input.sources;
		this.#onEvent = input.onEvent;
		this.#onLive = input.onLive ?? null;
		this.#debug = input.debug ?? null;
		// Transport bars are bar numbers; the map's positions are whole notes.
		const barLength = transport.barLength;
		const start = input.at.mul(barLength);
		const first = plan.expectations[0];
		this.#round = new PlanRound({
			plan,
			clock: this.#isFree ? { promptS: input.openedAt } : { map, start },
			chained: input.chained,
			judges: contentJudges,
			latency: first ? input.latencyOf(first.sensor) : null,
			thresholds: input.thresholds ?? null,
			modes: input.modes
		});
		this.handoverTime = this.#round.handoverTime;
		this.span = new ObservationSpan(this.#round.promptTime, input.item);
		for (const [kind, source] of this.#sources) source.expect?.(input.expectation[kind] ?? null);

		for (const position of this.#wakePositions(map, start)) {
			const time = map.toSeconds(position);
			this.#wakeUps.push(transport.at(position.div(barLength), () => this.#wake(time)));
		}
		if (this.#onLive) {
			// A silence is told once what was played in its zone has had time to be read; past the
			// handover, the next round is on screen.
			const latency = first ? input.latencyOf(first.sensor) : null;
			const margin = (latency?.ms ?? 0) / 1000 + LIVE_READING_MARGIN_S;
			const until = this.handoverTime ?? this.#round.listenUntilTime;
			for (const time of this.#round.liveWakes) {
				if (time + margin >= until) continue;
				const position = map.toPosition(time + margin);
				this.#wakeUps.push(transport.at(position.div(barLength), () => this.#tellLive(time)));
			}
		}
	}

	/** Files an observation in the span with its fate and the judge's word, as it arrives. */
	observe(sensor: SensorKind, observation: Observation): void {
		// An unreadable reading without a reliable instant is filed and never offered.
		if (!observation.readable && observation.hasOnset !== true) {
			this.span.add(sensor, observation, 'unreadable', null);
			this.#log(sensor, observation, 'unreadable', null);
			return;
		}
		const observed = this.#round.observe({
			time: observation.time,
			sensor,
			readable: observation.readable,
			hasOnset: observation.hasOnset,
			payload: observation.payload,
			final: observation.final
		});
		if (observed.fate === 'unreadable') {
			// The mode keeps no unreadable onset: filed as such, its instant noted in the log.
			this.span.add(sensor, observation, 'unreadable', null);
			this.#log(sensor, observation, 'unreadable', null);
			return;
		}
		// No verdict is anticipated: an unreadable payload is never judged, and a mode that
		// defers judgment is left to judge at the close.
		const correct =
			observed.fate === 'other-sensor' || !observation.readable || this.#round.defersJudgment
				? null
				: (observed.judged?.correct ?? this.#judge(sensor, observation.payload));
		// Kept before the event is told: an attempt written on it includes its answer.
		this.span.add(sensor, observation, observed.fate, correct);
		this.#log(sensor, observation, observed.fate, correct);
		this.#tell(observed.event);
		if (observed.fate === 'answer') this.#tellLive(observation.time);
	}

	/**
	 * Offers an observation to a round still listening after its handover, the next round open
	 * meanwhile (a cycle settled a little after its end): taken only when the round answers it,
	 * then filed and told as `observe` does; else left, unfiled, for the round open now. True
	 * when taken.
	 */
	offerLate(sensor: SensorKind, observation: Observation): boolean {
		if (this.#settled || (!observation.readable && observation.hasOnset !== true)) return false;
		const observed = this.#round.observe({
			time: observation.time,
			sensor,
			readable: observation.readable,
			hasOnset: observation.hasOnset,
			payload: observation.payload,
			final: observation.final
		});
		if (observed.fate !== 'answer') return false;
		const correct =
			!observation.readable || this.#round.defersJudgment
				? null
				: (observed.judged?.correct ?? this.#judge(sensor, observation.payload));
		this.span.add(sensor, observation, observed.fate, correct);
		this.#log(sensor, observation, observed.fate, correct);
		this.#tell(observed.event);
		return true;
	}

	/**
	 * Withdraws the expectations, then closes the round at `now` (null: dropped, nothing heard,
	 * or already settled and told). What a sensor reports during the withdrawal goes into the round
	 * first; if it settles the round, that settlement is the one returned, not told by `onEvent`.
	 */
	close(now: number): RoundOutcome | null {
		this.cancel();
		this.#closing = true;
		this.withdraw();
		const outcome = this.#closedWith ?? (this.#settled ? null : this.#round.close(now));
		this.#settled = true;
		return outcome;
	}

	/**
	 * Tells every sensor to listen for nothing more, once: what one reports then still goes into
	 * this round's span. The controller calls it before the span closes.
	 */
	withdraw(): void {
		if (this.#withdrawn) return;
		this.#withdrawn = true;
		for (const source of this.#sources.values()) source.expect?.(null);
	}

	/** Cancels every wake-up (pause, quit). */
	cancel(): void {
		for (const cancel of this.#wakeUps) cancel();
		this.#wakeUps = [];
	}

	#log(
		sensor: SensorKind,
		observation: Observation,
		fate: ObservationFate,
		correct: boolean | null
	): void {
		const reason = FATE_LOG[fate];
		// An unreadable reading tells its readability, never a verdict anticipated on it; an
		// instant kept despite the unreadable reading is told as such.
		const first = reason
			? `raison : ${reason}`
			: observation.readable
				? `juste : ${correct ? 'oui' : 'non'}`
				: fate === 'answer'
					? 'instant fiable conservé, lecture illisible'
					: 'lecture illisible';
		const lines = [first, `capteur : ${sensor}, t = ${observation.time.toFixed(3)} s`];
		if (fate !== 'other-sensor' && fate !== 'unreadable' && observation.readable) {
			lines.push(...(this.#debug?.lines(observation.payload, sensor) ?? []));
		}
		logDetection(fate === 'answer' ? 'observation prise' : 'observation ignorée', lines);
	}

	#wake(time: number): void {
		this.#tell(this.#round.advance(time));
	}

	#tellLive(now: number): void {
		if (!this.#onLive || this.#settled) return;
		const reading = this.#round.live(now);
		if (!reading) return;
		const told = reading.expectations.length + reading.extraAtMs.length;
		if (told === this.#liveTold) return;
		this.#liveTold = told;
		this.#onLive(reading);
	}

	#tell(event: RoundEvent): void {
		if (this.#settled) return;
		if (event.kind === 'settled') {
			this.#settled = true;
			this.cancel();
			if (this.#closing) this.#closedWith = event.outcome;
			else this.#onEvent(event);
		} else if (event.kind === 'provisional' && !this.#closing) {
			this.#onEvent(event);
		}
	}

	/**
	 * The judge's word on a payload the round did not judge (heard outside every zone, or after
	 * the settlement): the content of the first expectation of its sensor; null without one.
	 */
	#judge(sensor: SensorKind, payload: unknown): boolean | null {
		const content = this.#plan.expectations.find((e) => e.sensor === sensor && e.content)?.content;
		return content ? contentJudges(content.kind).judge(content.value, payload).correct : null;
	}

	/**
	 * Beats of the map from the prompt to the end of listening, short of the handover; without a
	 * handover, the end of listening too when it falls between beats.
	 */
	#wakePositions(map: TempoMap, start: Fraction): Fraction[] {
		if (this.#isFree) return [];
		const { promptTime, listenUntilTime, handoverTime } = this.#round;
		const inRound = (time: number) =>
			time <= listenUntilTime + TIME_EPSILON_S &&
			(handoverTime === null || time < handoverTime - TIME_EPSILON_S);
		const unit = segmentAt(map, start).unit;
		let beat = start;
		while (map.toSeconds(beat) > promptTime + TIME_EPSILON_S) beat = beat.sub(unit);
		while (map.toSeconds(beat) < promptTime - TIME_EPSILON_S) beat = beat.add(unit);
		const positions: Fraction[] = [];
		for (; inRound(map.toSeconds(beat)); beat = beat.add(segmentAt(map, beat).unit)) {
			positions.push(beat);
		}
		const last = positions.at(-1);
		const onBeat =
			last !== undefined && Math.abs(map.toSeconds(last) - listenUntilTime) < TIME_EPSILON_S;
		if (handoverTime === null && !onBeat) {
			// Rounded to the map's resolution, never before the end of listening.
			let end = map.toPosition(listenUntilTime);
			if (map.toSeconds(end) < listenUntilTime - TIME_EPSILON_S) {
				end = end.add(Fraction.of(1, POSITION_RESOLUTION));
			}
			positions.push(end);
		}
		return positions;
	}
}
