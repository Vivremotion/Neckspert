import type {
	AttackDetectorPort,
	AudioInputDevice,
	NoteDetectorPort,
	NoteOnset,
	NoteRejection
} from '$lib/application/ports';
import type { AttackPitch } from 'soneme';
import { detectionEngine, type DetectionEngine } from '../detectionEngine';
import { NOTE_LO, NOTE_HI } from '$lib/detect/pitch';
import { midiIfInRange } from './frequencyToMidi';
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

/**
 * The single-note sensor. Each attack owns one pitch window and produces one answer,
 * stamped at the attack. Chords use the independent polyphonic presence map.
 */
export class PresenceNoteDetector implements NoteDetectorPort {
	private reader: InstanceType<DetectionEngine['AttackPitchReader']> | null = null;
	private readonly noteListeners = new Set<(onset: NoteOnset) => void>();
	private readonly rejectionListeners = new Set<(rejection: NoteRejection) => void>();

	constructor(
		private readonly input: NoteDetectorInput,
		attacks: Pick<AttackDetectorPort, 'onAttack'>,
		private readonly engine: DetectionEngine = detectionEngine
	) {
		input.onFrame((frame) => this.onFrame(frame));
		attacks.onAttack(({ time }) => this.reader?.attack(time));
	}

	listInputs(): Promise<AudioInputDevice[]> {
		return this.input.listInputs!();
	}

	async start(deviceId: string | null): Promise<void> {
		this.stop();
		await this.input.start!(deviceId);
	}

	stop(): void {
		this.reader = null;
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
		const rate = this.input.sampleRate;
		if (!(rate > 0)) return;
		if (this.reader?.sampleRate !== rate) {
			this.reader = new this.engine.AttackPitchReader(rate, (reading) => this.report(reading));
		}
		this.reader.push(samples, frameTime);
	}

	private report({ time, frequencyHz, clarity }: AttackPitch): void {
		const midi = midiIfInRange(frequencyHz, NOTE_LO, NOTE_HI);
		if (midi !== null) {
			this.noteListeners.forEach((fn) => fn({ time, midi, frequencyHz, clarity }));
			return;
		}
		const rejection: NoteRejection = {
			time,
			reason: frequencyHz > 0 ? 'out-of-range' : 'no-pitch',
			attack: { frequencyHz: 0, clarity: 0 },
			sustain: { frequencyHz, clarity }
		};
		this.rejectionListeners.forEach((fn) => fn(rejection));
	}
}
