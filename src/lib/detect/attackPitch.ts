import { PitchDetector } from 'pitchy';

/** Skip the pick transient. Leave room before the next sixteenth at 150 bpm. */
const SETTLE_S = 0.01;
const END_S = 0.085;
// McLeod's first strong peak: a half-period must be nearly as good as the
// full period to win, even with a loud second harmonic. Absolute clarity
// independently rules out unpitched attacks.
const RELATIVE_PEAK = 0.95;
const MIN_CLARITY = 0.8;
// A loud transient can dominate the full window. Require stronger evidence and
// enough cycles on the shorter, already buffered sustain before trusting it.
const TAIL_S = 0.04;
const TAIL_CLARITY = 0.95;
const TAIL_CYCLES = 4;
const MIN_CLARITY_GAIN = 0.08;
// Keep the attack notification delay and enough pre-attack audio to compare.
const HISTORY_S = 0.3;
const COMPARE_S = 0.035;
const MIN_CHANGE = 0.02;
const SAME_NOTE_SEMITONES = 0.5;
const CONTINUITY = 0.75;
const RISE_POWER = 1.25;

export interface AttackPitch {
	time: number;
	frequencyHz: number;
	clarity: number;
}

/**
 * Compare against the signal before the attack, an integer number of periods back.
 * A steady tone (including an in-range harmonic of mains hum) simply continues through
 * the attack. Re-picking at the same pitch can change phase, level or waveform.
 */
function unchanged(
	samples: Float32Array,
	start: number,
	rate: number,
	hz: number,
	repeated: boolean,
	offset: number
) {
	const length = Math.round(COMPARE_S * rate);
	const cycles = Math.ceil((COMPARE_S + 2 * SETTLE_S + offset / rate) * hz);
	const back = Math.round((cycles * rate) / hz);
	start += offset;
	if (start < back) return false;
	let before = 0,
		after = 0,
		dot = 0;
	let change = 0;
	for (let i = start; i < start + length; i++) {
		const a = samples[i - back];
		const b = samples[i];
		change += (b - a) ** 2;
		before += a * a;
		after += b * b;
		dot += a * b;
	}
	// A decaying note can trigger fresh flux peaks. Check phase continuity
	// independently of amplitude, while allowing a fresh rise at the same pitch.
	return (
		change <= MIN_CHANGE * (before + after) ||
		(repeated && after <= RISE_POWER * before && dot > CONTINUITY * Math.sqrt(before * after))
	);
}

/**
 * Monophonic path. Measure waveform periodicity per attack, independently of
 * Fourier bin spacing and of any notes still ON in the polyphonic tracker.
 * Input times are seconds on the same clock, including late attack notifications.
 */
export class AttackPitchReader {
	private readonly history: Float32Array;
	private readonly detector: PitchDetector<Float32Array>;
	private readonly tail: PitchDetector<Float32Array>;
	private readonly windowSamples: number;
	private filled = 0;
	private end = 0;
	private pending: number[] = [];
	private lastHz = 0;
	private last = -Infinity;

	constructor(
		readonly sampleRate: number,
		private readonly report: (pitch: AttackPitch) => void
	) {
		this.history = new Float32Array(Math.ceil(sampleRate * HISTORY_S));
		this.windowSamples = Math.round((END_S - SETTLE_S) * sampleRate);
		this.detector = PitchDetector.forFloat32Array(this.windowSamples);
		this.detector.clarityThreshold = RELATIVE_PEAK;
		this.tail = PitchDetector.forFloat32Array(Math.round(TAIL_S * sampleRate));
		this.tail.clarityThreshold = RELATIVE_PEAK;
	}

	attack(time: number) {
		if (time <= this.last) return;
		this.last = time;
		this.pending.push(time);
		this.drain();
	}

	push(samples: Float32Array, time: number) {
		const rate = this.sampleRate;
		if (this.filled && Math.abs(time - this.end) * rate > 0.5) {
			this.filled = 0;
			this.pending = [];
			this.last = -Infinity;
			this.lastHz = 0;
		}
		// Compact only when full. Drain before evicting any part of a pending window,
		// including when an offline caller feeds blocks longer than the history.
		const size = this.history.length;
		let offset = 0;
		while (offset < samples.length) {
			if (this.filled === size) {
				const drop = Math.floor(size / 4);
				this.history.copyWithin(0, drop);
				this.filled -= drop;
			}
			const count = Math.min(samples.length - offset, size - this.filled);
			this.history.set(samples.subarray(offset, offset + count), this.filled);
			this.filled += count;
			offset += count;
			this.end = time + offset / rate;
			this.drain();
		}
	}

	private drain() {
		while (this.pending.length && this.pending[0] + END_S <= this.end) {
			const time = this.pending.shift()!;
			const rate = this.sampleRate;
			const end = this.filled + Math.round((time + END_S - this.end) * rate);
			const start = end - this.windowSamples;
			if (start < 0) continue;
			const window = this.history.subarray(start, end);
			let offset = 0;
			let [hz, clarity] = this.detector.findPitch(window, rate);
			if (clarity < 1 - MIN_CLARITY_GAIN || hz * TAIL_S < 1) {
				const tail = window.subarray(-this.tail.inputLength);
				const [freq, confidence] = this.tail.findPitch(tail, rate);
				if (
					freq * TAIL_S >= TAIL_CYCLES &&
					confidence >= TAIL_CLARITY &&
					(confidence > clarity + MIN_CLARITY_GAIN || hz * TAIL_S < 1)
				) {
					offset = window.length - tail.length;
					hz = freq;
					clarity = confidence;
				}
			}
			const repeated = Math.abs(12 * Math.log2(hz / this.lastHz)) < SAME_NOTE_SEMITONES;
			const pitched =
				Number.isFinite(hz) &&
				hz > 0 &&
				clarity >= MIN_CLARITY &&
				!unchanged(this.history, start, rate, hz, repeated, offset);
			if (pitched) this.lastHz = hz;
			this.report({
				time,
				frequencyHz: pitched ? hz : 0,
				clarity: Number.isFinite(clarity) ? clarity : 0
			});
		}
	}
}
