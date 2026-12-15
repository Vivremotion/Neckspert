import { describe, expect, it } from 'vitest';
import { clickTemplate, removeClicks } from './click';

const SAMPLE_RATE = 8000;
const BPM = 120;
const COUNT_IN_BEATS = 4;
/** The first played beat: the recording starts before the count-in, as on a real take. */
const FIRST_BEAT_SEC = 2.5;
const DURATION_SEC = 4.5;
/** The sine's frequency: an integer number of cycles per beat, so every click sits on the same phase. */
const SINE_HZ = 200;

const COUNT_IN = { firstBeatSec: FIRST_BEAT_SEC, beats: COUNT_IN_BEATS, bpm: BPM };

/** The times the count-in clicks sound at, from the take's meta. */
function countInTimes(): number[] {
	return Array.from(
		{ length: COUNT_IN_BEATS },
		(_, i) => FIRST_BEAT_SEC - (COUNT_IN_BEATS - i) * (60 / BPM)
	);
}

/** One metronome burst: the app replays a single identical noise buffer on every beat. */
function clickBurst(): Float32Array {
	const length = Math.round(0.04 * SAMPLE_RATE);
	const burst = new Float32Array(length);
	let seed = 0x2f6e2b1;
	let peak = 0;
	for (let i = 0; i < length; i++) {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		const noise = (seed / 0x3fffffff) * 2 - 1;
		burst[i] = noise * Math.exp(-i / (0.008 * SAMPLE_RATE));
		peak = Math.max(peak, Math.abs(burst[i]));
	}
	for (let i = 0; i < length; i++) burst[i] = (burst[i] / peak) * 0.9;
	return burst;
}

/** A continuous quiet sine plus the same click burst on every count-in and played beat. */
function signalWithClicks(): { samples: Float32Array; clickTimes: number[] } {
	const duration = Math.round(DURATION_SEC * SAMPLE_RATE);
	const samples = new Float32Array(duration);
	for (let i = 0; i < duration; i++) {
		samples[i] = 0.1 * Math.sin((2 * Math.PI * SINE_HZ * i) / SAMPLE_RATE);
	}
	const burst = clickBurst();
	const clickTimes = [...countInTimes(), 2.5, 3, 3.5, 4];
	for (const t of clickTimes) {
		const start = Math.round(t * SAMPLE_RATE);
		for (let i = 0; i < burst.length && start + i < duration; i++) {
			samples[start + i] += burst[i];
		}
	}
	return { samples, clickTimes };
}

/** The largest absolute sample in the removal window of one click. */
function peakInWindow(samples: Float32Array, timeSec: number): number {
	const start = Math.max(0, Math.round((timeSec - 0.01) * SAMPLE_RATE));
	const end = Math.min(samples.length, Math.round((timeSec + 0.06) * SAMPLE_RATE));
	let peak = 0;
	for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i]));
	return peak;
}

describe('the metronome click template', () => {
	it('measures a template whose peak is the click, not the playing underneath', () => {
		const { samples } = signalWithClicks();
		const template = clickTemplate(samples, SAMPLE_RATE, COUNT_IN);
		expect(template).not.toBeNull();
		let peak = 0;
		for (const v of template as Float32Array) peak = Math.max(peak, Math.abs(v));
		expect(peak).toBeGreaterThan(0.5);
	});

	it('returns null when the count-in region has no audible click', () => {
		const duration = Math.round(DURATION_SEC * SAMPLE_RATE);
		const samples = new Float32Array(duration);
		for (let i = 0; i < duration; i++) {
			samples[i] = 0.1 * Math.sin((2 * Math.PI * SINE_HZ * i) / SAMPLE_RATE);
		}
		expect(clickTemplate(samples, SAMPLE_RATE, COUNT_IN)).toBeNull();
	});

	it('rejects a loud count-in of playing noise that contains no click', () => {
		const duration = Math.round(DURATION_SEC * SAMPLE_RATE);
		const samples = new Float32Array(duration);
		let seed = 0x1b3c9f5;
		for (let i = 0; i < duration; i++) {
			seed = (seed * 1103515245 + 12345) & 0x7fffffff;
			samples[i] = ((seed / 0x3fffffff) * 2 - 1) * 0.6;
		}
		const template = clickTemplate(samples, SAMPLE_RATE, COUNT_IN);
		expect(template).toBeNull();
		const clickTimes = [...countInTimes(), 2.5, 3, 3.5, 4];
		const cleaned = removeClicks(samples, SAMPLE_RATE, template, clickTimes, 'subtract');
		expect(Array.from(cleaned)).toEqual(Array.from(samples));
	});
});

describe('removeClicks', () => {
	it('subtracts the aligned template so a click window keeps under 30% of its former peak', () => {
		const { samples, clickTimes } = signalWithClicks();
		const template = clickTemplate(samples, SAMPLE_RATE, COUNT_IN);
		expect(template).not.toBeNull();
		const cleaned = removeClicks(samples, SAMPLE_RATE, template, clickTimes, 'subtract');
		for (const t of clickTimes) {
			const before = peakInWindow(samples, t);
			const after = peakInWindow(cleaned, t);
			expect(after).toBeLessThan(0.3 * before);
		}
	});

	it('gates the click ranges to zero and leaves every other sample strictly unchanged', () => {
		const { samples, clickTimes } = signalWithClicks();
		const template = clickTemplate(samples, SAMPLE_RATE, COUNT_IN);
		expect(template).not.toBeNull();
		const cleaned = removeClicks(samples, SAMPLE_RATE, template, clickTimes, 'gate');
		// The alignment may slide a click by up to ±20 ms, moving the whole 70 ms window with it:
		// the nominal range must be zero, and nothing outside the slid window's widest reach may
		// have changed. What a large slide would cover in between is not asserted.
		const touched = new Array<boolean>(samples.length).fill(false);
		for (const t of clickTimes) {
			for (
				let i = Math.max(0, Math.round((t - 0.01) * SAMPLE_RATE));
				i < Math.min(samples.length, Math.round((t + 0.06) * SAMPLE_RATE));
				i++
			) {
				expect(cleaned[i]).toBe(0);
				touched[i] = true;
			}
			for (
				let i = Math.max(0, Math.round((t - 0.03) * SAMPLE_RATE));
				i < Math.min(samples.length, Math.round((t + 0.08) * SAMPLE_RATE));
				i++
			) {
				touched[i] = true;
			}
		}
		const altered: number[] = [];
		for (let i = 0; i < samples.length; i++) {
			if (!touched[i] && cleaned[i] !== samples[i] && altered.length < 10) altered.push(i);
		}
		expect(altered).toEqual([]);
	});

	it('returns a copy identical to the input when the template is null, without mutating the input', () => {
		const { samples, clickTimes } = signalWithClicks();
		const pristine = samples.slice();
		for (const mode of ['subtract', 'gate'] as const) {
			const cleaned = removeClicks(samples, SAMPLE_RATE, null, clickTimes, mode);
			expect(Array.from(cleaned)).toEqual(Array.from(samples));
		}
		expect(Array.from(samples)).toEqual(Array.from(pristine));
	});

	it('skips a subtract whose click window does not fit inside the signal', () => {
		const { samples } = signalWithClicks();
		const burst = clickBurst();
		// A click at t = 0: its 10 ms pre-attack region lies before the signal's first sample.
		for (let i = 0; i < burst.length; i++) samples[i] += burst[i];
		const template = clickTemplate(samples, SAMPLE_RATE, COUNT_IN);
		expect(template).not.toBeNull();
		const cleaned = removeClicks(samples, SAMPLE_RATE, template, [0], 'subtract');
		expect(Array.from(cleaned)).toEqual(Array.from(samples));
	});

	it('gates the in-bounds portion of a click that runs past the end of the signal', () => {
		const { samples } = signalWithClicks();
		const burst = clickBurst();
		// A click at 4.45 s: its burst ends at 35920, inside the 36000-sample signal, but its
		// removal window [4.44 s, 4.51 s) runs 60 samples past the end.
		const burstStart = Math.round(4.45 * SAMPLE_RATE);
		for (let i = 0; i < burst.length; i++) samples[burstStart + i] += burst[i];
		let peak = 0;
		for (let i = burstStart; i < burstStart + burst.length; i++) {
			peak = Math.max(peak, Math.abs(samples[i]));
		}
		expect(peak).toBeGreaterThan(0.5);
		const template = clickTemplate(samples, SAMPLE_RATE, COUNT_IN);
		expect(template).not.toBeNull();
		const cleaned = removeClicks(samples, SAMPLE_RATE, template, [4.45], 'gate');
		// Every alignment that keeps the window inside the signal starts at or before the burst and
		// reaches the end of the signal, so the whole in-bounds burst is zeroed whichever shift
		// wins; nothing before the earliest possible window start (±20 ms of search) is touched.
		const earliestStart = Math.round(4.45 * SAMPLE_RATE) - 80 - 160;
		for (let i = burstStart; i < burstStart + burst.length; i++) {
			expect(cleaned[i]).toBe(0);
		}
		for (let i = 0; i < earliestStart; i++) expect(cleaned[i]).toBe(samples[i]);
	});
});
