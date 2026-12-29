import type {
	AttackDetectorPort,
	AudioInputDevice,
	NoteDetectorPort,
	NoteOnset,
	NoteRejection
} from '$lib/application/ports';
import {
	createNoteTracker,
	type NoteTracker,
	type NoteTrackerParams
} from '$lib/detect/noteTracker';
import type { AudioFrame, FrameSource } from '../input/WebAudioInput';

/** The slice of the audio input the detector drives; all lifecycle methods optional for fakes. */
type NoteDetectorInput = FrameSource & {
	sampleRate: number;
	start?(deviceId: string | null): Promise<void>;
	stop?(): void;
	setBuiltInGain?(gain: number): void;
	listInputs?(): Promise<AudioInputDevice[]>;
	onLevel?(callback: (rms: number) => void): () => void;
};

/** How long after a told attack a note may still come out of it before it is rejected. */
const REJECTION_WINDOW_S = 0.35;

/**
 * Single-note detection on the standalone detect lib: the input's frames feed a note tracker;
 * a confirmed note-on is told as a {@link NoteOnset} (clarity = the tracker's confidence) only
 * when an attack was told for it — constant background (mains hum, a ringing string) is present
 * from the start and must not be told as played. An attack that no note answers within
 * REJECTION_WINDOW_S is told as a no-pitch rejection. Same port as {@link WebAudioNoteDetector}, so the session core does not
 * care which detector answers.
 */
export class PresenceNoteDetector implements NoteDetectorPort {
	private tracker: NoteTracker | null = null;
	private rate = 0;
	private stopFrames: (() => void) | null = null;
	private stopAttacks: (() => void) | null = null;
	private readonly noteListeners = new Set<(onset: NoteOnset) => void>();
	private readonly rejectionListeners = new Set<(rejection: NoteRejection) => void>();
	/** Attacks told, waiting to see whether a note comes out of them. */
	private readonly pendingAttacks: number[] = [];
	/**
	 * Note-ons not yet told, waiting for the attack they answer (the sensor tells attacks late).
	 * An attack transient can turn several notes on at once (partials of the played string):
	 * one attack tells one note — the strongest.
	 */
	private readonly pendingOns: { onset: NoteOnset; heardAt: number; velocity: number }[] = [];
	/** Attacks that already got their note: one attack tells one note, never two. */
	private readonly answeredAttacks: number[] = [];
	/** Notes currently on (ringing): a note already on is not re-told as newly played. */
	private readonly onNotes = new Set<number>();

	constructor(
		private readonly input: NoteDetectorInput,
		attacks: Pick<AttackDetectorPort, 'onAttack'>,
		private readonly trackerParams: NoteTrackerParams | undefined = undefined
	) {
		input.onFrame((frame) => this.onFrame(frame));
		attacks.onAttack(({ time }) => this.onAttack(time));
	}

	listInputs(): Promise<AudioInputDevice[]> {
		return this.input.listInputs!();
	}

	async start(deviceId: string | null): Promise<void> {
		this.stop();
		await this.input.start!(deviceId);
	}

	/** The tracker, created on the first frame once the input's rate is known. */
	private ensureTracker(): NoteTracker | null {
		if (this.tracker || this.input.sampleRate === 0) return this.tracker;
		this.rate = this.input.sampleRate;
		const tracker = createNoteTracker({ sampleRate: this.rate, ...this.trackerParams });
		tracker.on('note', (event) => {
			if (this.tracker === null) return;
			if (!event.on) {
				this.onNotes.delete(event.midi);
				return;
			}
			if (this.onNotes.has(event.midi)) return; // already ringing: not a new played note
			// A note counts only when an attack was told for it: constant background (mains hum,
			// a string left ringing) is present from the start and would otherwise be told as played
			// before anything was. The sensor tells attacks late (ATTACK_NOTICE_S), so an ON may
			// precede its attack: it waits in pendingOns until the attack answers it.
			const attackIndex = this.pendingAttacks.findIndex(
				(time) =>
					Math.abs(time - event.time) <= REJECTION_WINDOW_S &&
					!this.answeredAttacks.some((a) => Math.abs(a - time) < 0.001)
			);
			if (attackIndex >= 0) {
				// A note takes its attack's time (the calibration pairs notes with attacks within
				// 30 ms); the pitch is the tracker's reading of the window after the attack.
				const attackTime = this.pendingAttacks[attackIndex];
				this.pendingAttacks.splice(attackIndex, 1);
				this.answeredAttacks.push(attackTime);
				this.onNotes.add(event.midi);
				this.tellNote({
					time: attackTime,
					midi: event.midi,
					frequencyHz: event.pitchHz,
					clarity: event.confidence
				});
			} else {
				this.pendingOns.push({
					onset: {
						time: event.time,
						midi: event.midi,
						frequencyHz: event.pitchHz,
						clarity: event.confidence
					},
					heardAt: event.time,
					velocity: event.velocity
				});
			}
		});
		this.tracker = tracker;
		return tracker;
	}

	stop(): void {
		this.stopFrames?.();
		this.stopFrames = null;
		this.stopAttacks?.();
		this.stopAttacks = null;
		this.pendingAttacks.length = 0;
		this.pendingOns.length = 0;
		this.tracker = null;
		this.input.stop?.();
	}

	setBuiltInGain(gain: number): void {
		this.input.setBuiltInGain?.(gain);
	}

	onNote(callback: (onset: NoteOnset) => void): () => void {
		this.noteListeners.add(callback);
		return () => this.noteListeners.delete(callback);
	}

	onRejected(callback: (rejection: NoteRejection) => void): () => void {
		this.rejectionListeners.add(callback);
		return () => this.rejectionListeners.delete(callback);
	}

	onLevel(callback: (rms: number) => void): () => void {
		return this.input.onLevel!(callback);
	}

	private onFrame({ samples, frameTime }: AudioFrame): void {
		const end = frameTime + samples.length / this.input.sampleRate;
		const tracker = this.ensureTracker();
		tracker?.push(samples, frameTime);
		// Note-ons too old to be answered by an attack are dropped, not told.
		for (let i = this.pendingOns.length - 1; i >= 0; i--) {
			if (end - this.pendingOns[i].heardAt > REJECTION_WINDOW_S) this.pendingOns.splice(i, 1);
		}
		for (let i = this.answeredAttacks.length - 1; i >= 0; i--) {
			if (end - this.answeredAttacks[i] > REJECTION_WINDOW_S) this.answeredAttacks.splice(i, 1);
		}
		// Attacks whose window passed without a note coming out of them are no-pitch rejections.
		for (let i = this.pendingAttacks.length - 1; i >= 0; i--) {
			if (end - this.pendingAttacks[i] > REJECTION_WINDOW_S) {
				const time = this.pendingAttacks[i];
				this.pendingAttacks.splice(i, 1);
				const rejection: NoteRejection = {
					time,
					reason: 'no-pitch',
					attack: { frequencyHz: 0, clarity: 0 },
					sustain: { frequencyHz: 0, clarity: 0 }
				};
				this.rejectionListeners.forEach((listener) => listener(rejection));
			}
		}
	}

	private onAttack(time: number): void {
		if (!this.tracker) return;
		if (this.answeredAttacks.some((a) => Math.abs(a - time) < 0.001)) return; // already answered
		this.pendingAttacks.push(time);
		// Note-ons heard just before the attack was told answer it, dated at the attack. An attack
		// transient can turn several notes on at once (partials of the played string): one attack
		// tells one note, the strongest.
		const answering = this.pendingOns
			.map((p, i) => ({ ...p, i }))
			.filter((p) => Math.abs(p.heardAt - time) <= REJECTION_WINDOW_S);
		for (const p of answering) this.pendingOns.splice(p.i, 1);
		if (answering.length > 0) {
			// The played note is the one that starts at the attack: among the answering onsets,
			// prefer those not already ringing, then the LOWEST midi — partials sit above the
			// fundamental, so the strongest is often a partial, not the played string.
			const fresh = answering.filter((p) => !this.onNotes.has(p.onset.midi));
			const pool = fresh.length > 0 ? fresh : answering;
			const best = pool.reduce((a, b) => (b.onset.midi < a.onset.midi ? b : a));
			this.onNotes.add(best.onset.midi);
			this.tellNote({ ...best.onset, time });
		}
	}

	private tellNote(onset: NoteOnset): void {
		this.noteListeners.forEach((listener) => listener(onset));
	}
}
