import { describe, expect, it } from 'vitest';
import { createNoteTracker, type NoteEvent, type PresenceEvent } from './noteTracker';
import { synthChordSignal } from '$lib/infrastructure/audio/chords/testing/synthChord';

const RATE = 48000;
const A3 = 57;
const D4 = 62;
const FS4 = 66;

/** Append `seconds` of silence so held notes cross the release gate and emit off events. */
function withSilence(samples: Float32Array, seconds: number): Float32Array {
	const out = new Float32Array(samples.length + Math.floor(seconds * RATE));
	out.set(samples);
	return out;
}

function collect(
	samples: Float32Array,
	params: Partial<Parameters<typeof createNoteTracker>[0]> = {}
) {
	const tracker = createNoteTracker({ sampleRate: RATE, presence: true, ...params });
	const notes: NoteEvent[] = [];
	const presences: PresenceEvent[] = [];
	tracker.on('note', (e) => notes.push(e));
	tracker.on('presence', (e) => presences.push(e));
	// Push in small blocks, like a real audio callback.
	const block = 1024;
	for (let start = 0; start < samples.length; start += block) {
		tracker.push(samples.subarray(start, Math.min(start + block, samples.length)), start / RATE);
	}
	return { notes, presences };
}

describe('noteTracker', () => {
	it('emits note on/off events for each played note of a chord', () => {
		const { notes } = collect(
			withSilence(synthChordSignal([A3, D4, FS4], RATE, { durationS: 1 }), 0.5)
		);
		const ons = notes.filter((n) => n.on).map((n) => n.midi);
		// Played notes are heard…
		for (const midi of [A3, D4, FS4]) expect(ons).toContain(midi);
		// …but their sub-octaves are not (A3 played does not mean A2 is heard).
		for (const sub of [A3 - 12, D4 - 12, FS4 - 12]) expect(ons).not.toContain(sub);
		// Strong partials of the played notes (octaves, fifths) are genuinely in the signal and
		// may be reported — the chord matcher resolves pitch classes, not the tracker.
		const offs = notes.filter((n) => !n.on && [A3, D4, FS4].includes(n.midi));
		expect(offs.length).toBe(3);
		for (const off of offs) expect(off.duration).toBeGreaterThan(0.2);
	});

	it('turns a decaying note off once it stops being present for offFrames frames', () => {
		// The synth string decays exponentially; the note must turn off once it has fallen
		// under the gate for offFrames consecutive frames, even though the noise floor
		// never rises.
		const { notes } = collect(synthChordSignal([A3], RATE, { durationS: 8 }));
		const off = notes.find((n) => !n.on && n.midi === A3);
		expect(off).toBeDefined();
		expect(off!.duration).toBeGreaterThan(1);
		expect(off!.duration).toBeLessThan(8);
	});

	it('reports the right midi and a precise pitch for a slightly detuned note', () => {
		// +30 cents at A3: below one bin at 48 kHz/8192, so the integer peak bin alone can round to
		// the neighbour; the parabolic peak must keep midi 57 and a sub-bin pitch.
		const rate = RATE;
		const f0 = 220 * Math.pow(2, 30 / 1200);
		const sig = new Float32Array(rate * 2);
		for (let i = 0; i < sig.length; i++) {
			let v = 0;
			for (let h = 1; h <= 10; h++) v += (1 / h) * Math.sin(2 * Math.PI * h * f0 * (i / rate));
			sig[i] = v * 0.1 * Math.min(1, i / 96);
		}
		const { notes } = collect(sig);
		const on = notes.find((n) => n.on && n.midi === A3);
		expect(on).toBeDefined();
		expect(on!.pitchHz).toBeGreaterThan(222); // ~223.8 = 220·2^(30/1200)
		expect(on!.pitchHz).toBeLessThan(228); // far from A#3 = 233.08
		expect(notes.filter((n) => n.on && n.midi === A3 + 1).length).toBe(0);
	});

	it('reports a pitch close to the played fundamental', () => {
		const { notes } = collect(synthChordSignal([A3], RATE, { durationS: 0.6 }));
		const on = notes.find((n) => n.on && n.midi === A3);
		expect(on).toBeDefined();
		expect(Math.abs(on!.pitchHz - 220)).toBeLessThanOrEqual(RATE / 8192); // within one bin
	});

	it('emits nothing on pure noise', () => {
		const { notes } = collect(synthChordSignal([], RATE, { durationS: 0.6 }));
		expect(notes.filter((n) => n.on)).toEqual([]);
	});

	it('emits a per-frame presence map when enabled', () => {
		const { presences } = collect(synthChordSignal([A3], RATE, { durationS: 0.5 }));
		expect(presences.length).toBeGreaterThan(5);
		const withA3 = presences.filter((p) => p.notes.some((n) => n.midi === A3 && n.present));
		expect(withA3.length).toBeGreaterThan(3);
		const frame = withA3[0];
		const a3 = frame.notes.find((n) => n.midi === A3)!;
		expect(a3.dbAboveFloor).toBeGreaterThan(10); // above the default gate
	});

	it('carries expressive fields on note events', () => {
		const { notes } = collect(synthChordSignal([D4], RATE, { durationS: 0.6 }));
		const on = notes.find((n) => n.on)!;
		for (const key of ['velocity', 'pressure', 'brightness', 'confidence'] as const) {
			expect(on[key]).toBeGreaterThan(0);
			expect(on[key]).toBeLessThanOrEqual(1);
		}
	});
});
