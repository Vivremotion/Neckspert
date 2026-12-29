import { estimateNoiseFloorDb, notePresences, type PresenceOptions } from './presence';
import { FrameSlicer, parabolicPeakBin } from './spectral';
import {
	HARMONICS,
	INHARMONICITY,
	NOTE_HI,
	NOTE_LO,
	WIDTH_BINS,
	midiToHz,
	partialHz
} from './pitch';

/** Parameters of {@link createNoteTracker}; every value has a measured default. */
export interface NoteTrackerParams {
	sampleRate: number;
	/** Analysis window length in ms (default 170). Sets the minimum detection latency. */
	windowMs?: number;
	/** Samples between two spectra, in ms (default 21). */
	hopMs?: number;
	/**
	 * Noise floor in dB, or 'auto' (default) to estimate it per frame as a percentile of the
	 * in-range bin powers — level-independent, so the gate holds from a DI box to a laptop mic.
	 */
	floorDb?: number | 'auto';
	/** A note turns on when its harmonic sum clears the floor by this many dB (default 10). */
	gateDb?: number;
	/**
	 * …and its fundamental is a local spectral peak this many dB above its neighbourhood
	 * (default 15). This is what rejects noise, sub-octaves and semitone skirts of loud notes.
	 */
	fundamentalGateDb?: number;
	/** Hysteresis: a note turns off `hysteresisDb` below the on gate (default 6) — no flapping. */
	hysteresisDb?: number;
	/**
	 * A sounding note turns off after this many consecutive frames not present (default 8, ≈170 ms
	 * at the default hop) — the release detector. The floor-relative gate alone never fires on real
	 * recordings, where the per-frame floor sits far below a ringing note.
	 */
	offFrames?: number;
	/** Consecutive frames present before a note is confirmed on (default 3). */
	minConfidenceFrames?: number;
	/** Note range considered (default the judge's B1..C6). */
	noteLo?: number;
	noteHi?: number;
	/** Emit a per-frame presence map on the 'presence' event. */
	presence?: boolean;
	/** Frames above the gate at which confidence reaches 1 (default 5). */
	confidenceFrames?: number;
}

/** One note event: on at confirmation, off when it falls back under the gate. */
export interface NoteEvent {
	on: boolean;
	/** Audio time (s) of the confirming frame (on) or of the off frame (off). */
	time: number;
	midi: number;
	/** Fundamental frequency of the strongest frame, in Hz. */
	pitchHz: number;
	/** Peak loudness above the floor, 0..1 (40 dB range). */
	velocity: number;
	/** Current loudness above the floor, 0..1. */
	pressure: number;
	/** Share of the note's energy in its upper partials, 0..1 (bright attack vs palm mute). */
	brightness: number;
	/** Consecutive frames above the gate, capped at 1 (at `confidenceFrames` frames). */
	confidence: number;
	/** Sounded duration in s, on off events only. */
	duration?: number;
}

/** Per-frame presence map: what the tracker hears, note by note. */
export interface PresenceEvent {
	time: number;
	notes: { midi: number; dbAboveFloor: number; contrastDb: number; present: boolean }[];
}

export interface NoteTracker {
	push(samples: Float32Array, timeSec: number): void;
	on(event: 'note', fn: (e: NoteEvent) => void): () => void;
	on(event: 'presence', fn: (e: PresenceEvent) => void): () => void;
	reset(): void;
}

interface NoteState {
	peakDb: number; // max-hold of dbAboveFloor since reset
	above: number; // present frames in the confidence window
	below: number; // consecutive not-present frames
	/** Ring of the last `confidenceFrames` present flags: the ON decision is a majority over the
	 * window, not consecutive frames — an attack transient can blank one or two frames. */
	recent: boolean[];
	on: boolean;
	onTime: number;
	pitchHz: number;
}

const DB_RANGE = 40; // dB above the floor mapped to 0..1

/**
 * Streaming note tracker, the note-first stage of MIDI Guitar 3's recognizer (reverse engineered
 * 2026-12-17): every frame's spectrum is scored per candidate note by a profile-free harmonic
 * sum over inharmonic partials, gated in dB above the noise floor; each note peak-holds its score
 * and turns on/off through a hysteresis gate, so a briefly sounded note is still heard.
 */
export function createNoteTracker(params: NoteTrackerParams): NoteTracker {
	const {
		sampleRate,
		windowMs = 170,
		hopMs = 21,
		floorDb = 'auto',
		gateDb = 10,
		fundamentalGateDb = 15,
		hysteresisDb = 6,
		offFrames = 8,
		minConfidenceFrames = 3,
		noteLo = NOTE_LO,
		noteHi = NOTE_HI,
		presence: emitPresence = false,
		confidenceFrames = 5
	} = params;
	const slicer = new FrameSlicer(sampleRate, windowMs, hopMs);
	const binHz = sampleRate / slicer.fftSize;
	const states = new Map<number, NoteState>();
	const noteListeners = new Set<(e: NoteEvent) => void>();
	const presenceListeners = new Set<(e: PresenceEvent) => void>();

	const stateOf = (midi: number): NoteState => {
		let s = states.get(midi);
		if (!s) {
			s = {
				peakDb: -Infinity,
				above: 0,
				below: 0,
				recent: [],
				on: false,
				onTime: 0,
				pitchHz: midiToHz(midi)
			};
			states.set(midi, s);
		}
		return s;
	};

	function frame(spectrum: Float64Array, time: number): void {
		const floor = floorDb === 'auto' ? estimateNoiseFloorDb(spectrum, sampleRate) : floorDb;
		const opts: PresenceOptions = { noteLo, noteHi, gateDb, fundamentalGateDb };
		const all = notePresences(spectrum, sampleRate, opts);
		if (emitPresence) {
			presenceListeners.forEach((fn) =>
				fn({
					time,
					notes: all.map((p) => ({
						midi: p.midi,
						dbAboveFloor: p.db - floor,
						contrastDb: p.contrastDb,
						present: p.present
					}))
				})
			);
		}
		for (const p of all) {
			const s = stateOf(p.midi);
			const above = p.db - floor;
			s.peakDb = Math.max(s.peakDb, above); // max-hold
			if (p.present) {
				s.recent.push(true);
				if (s.recent.length > confidenceFrames) s.recent.shift();
				s.above = s.recent.filter(Boolean).length;
				s.below = 0;
				// Refine pitch from the fundamental bin's peak.
				const center = midiToHz(p.midi) / binHz;
				const lo = Math.max(1, Math.floor(center - 2));
				const hi = Math.min(spectrum.length - 1, Math.ceil(center + 2));
				let best = lo;
				for (let k = lo; k <= hi; k++) if (spectrum[k] > spectrum[best]) best = k;
				s.pitchHz = parabolicPeakBin(spectrum, best) * binHz;
				if (!s.on && s.above >= minConfidenceFrames) {
					s.on = true;
					s.onTime = time - (s.above - 1) * (hopMs / 1000);
					noteListeners.forEach((fn) =>
						fn({
							on: true,
							time: s.onTime,
							midi: p.midi,
							pitchHz: s.pitchHz,
							velocity: Math.min(1, s.peakDb / DB_RANGE),
							pressure: Math.min(1, above / DB_RANGE),
							brightness: brightnessOf(spectrum, p.midi),
							confidence: Math.min(1, s.above / confidenceFrames)
						})
					);
				}
			} else {
				s.recent.push(false);
				if (s.recent.length > confidenceFrames) s.recent.shift();
				s.above = s.recent.filter(Boolean).length;
				s.below++;
				// Release: absent for offFrames consecutive frames, or fallen under the floor gate.
				if (s.on && (s.below >= offFrames || above < gateDb - hysteresisDb)) {
					s.on = false;
					s.above = 0;
					s.below = 0;
					s.recent = [];
					noteListeners.forEach((fn) =>
						fn({
							on: false,
							time,
							midi: p.midi,
							pitchHz: s.pitchHz,
							velocity: Math.min(1, s.peakDb / DB_RANGE),
							pressure: Math.min(1, above / DB_RANGE),
							brightness: brightnessOf(spectrum, p.midi),
							confidence: 0,
							duration: time - s.onTime
						})
					);
				} else if (!s.on) {
					s.above = 0;
				}
			}
		}
	}

	const nyquist = sampleRate / 2;

	/** Share of the note's partial energy above twice its fundamental (brightness). */
	function brightnessOf(spectrum: Float64Array, midi: number): number {
		const f0 = midiToHz(midi);
		let low = 0;
		let high = 0;
		for (let h = 1; h <= HARMONICS; h++) {
			const f = partialHz(f0, h, INHARMONICITY);
			if (f > nyquist) break;
			// Peak-pick around the partial, the way notePresences sums them.
			const center = f / binHz;
			const lo = Math.max(1, Math.floor(center - WIDTH_BINS));
			const hi = Math.min(spectrum.length - 1, Math.ceil(center + WIDTH_BINS));
			let peak = 0;
			for (let k = lo; k <= hi; k++) if (spectrum[k] > peak) peak = spectrum[k];
			const p = peak * peak;
			if (h <= 2) low += p;
			else high += p;
		}
		const total = low + high;
		return total > 0 ? high / total : 0;
	}

	return {
		/** `timeSec` is the time of the buffer's first sample; each frame is stamped at its end. */
		push(samples, timeSec) {
			const endTime = timeSec + samples.length / sampleRate;
			const spectra = slicer.push(samples);
			const hopSec = slicer.hop / sampleRate;
			spectra.forEach((spectrum, i) => {
				frame(spectrum, endTime - (spectra.length - 1 - i) * hopSec);
			});
		},
		on(event, fn) {
			(event === 'note' ? noteListeners : presenceListeners).add(fn as never);
			return () => (event === 'note' ? noteListeners : presenceListeners).delete(fn as never);
		},
		reset() {
			slicer.reset();
			states.clear();
		}
	};
}
