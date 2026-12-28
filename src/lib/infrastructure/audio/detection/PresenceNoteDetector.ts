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
 * each confirmed note-on is told as a {@link NoteOnset} (clarity = the tracker's confidence). An
 * attack the attack sensor tells that no note comes out of within REJECTION_WINDOW_S is told as
 * a no-pitch rejection. Same port as {@link WebAudioNoteDetector}, so the session core does not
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
			if (!event.on || this.tracker === null) return;
			// A note-on answers the attacks it covers: those are no longer pending.
			for (let i = this.pendingAttacks.length - 1; i >= 0; i--) {
				if (Math.abs(this.pendingAttacks[i] - event.time) <= REJECTION_WINDOW_S) {
					this.pendingAttacks.splice(i, 1);
				}
			}
			const onset: NoteOnset = {
				time: event.time,
				midi: event.midi,
				frequencyHz: event.pitchHz,
				clarity: event.confidence
			};
			this.noteListeners.forEach((listener) => listener(onset));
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
		this.pendingAttacks.push(time);
	}
}
