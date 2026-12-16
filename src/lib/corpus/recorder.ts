// Durable module (ported from the spike `spike/triades-detection`): raw capture
// for the corpus. Reuses the app's frame processor so the corpus sees exactly
// the frames the detector would see, and the app's metronome so the click
// really sounds in the room.

import frameProcessorUrl from '$lib/infrastructure/audio/detection/frame-processor.ts?worker&url';
import { WebAudioMetronome } from '$lib/infrastructure/audio/clock';

export interface OpenedInput {
	label: string;
	sampleRate: number;
	channelCount: number;
}

export interface Capture {
	samples: Float32Array;
	/** Audio time of the first sample, in seconds. */
	startTime: number;
}

function rmsOf(frame: Float32Array): number {
	let sum = 0;
	for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
	return Math.sqrt(sum / Math.max(1, frame.length));
}

export class CorpusRecorder {
	readonly context = new AudioContext({ latencyHint: 'interactive' });
	readonly metronome = new WebAudioMetronome(() => this.context);
	private stream: MediaStream | null = null;
	private source: MediaStreamAudioSourceNode | null = null;
	private node: AudioWorkletNode | null = null;
	private sink: GainNode | null = null;
	private workletLoaded = false;
	private frames: Float32Array[] = [];
	private startTime: number | null = null;
	private capturing = false;
	private levelListener: ((rms: number) => void) | null = null;

	async open(deviceId: string | null): Promise<OpenedInput> {
		this.close();
		await this.context.resume();
		if (!this.workletLoaded) {
			await this.context.audioWorklet.addModule(new URL(frameProcessorUrl, import.meta.url));
			this.workletLoaded = true;
		}
		// Raw input, like the detector: no echo cancellation, noise suppression or AGC.
		this.stream = await navigator.mediaDevices.getUserMedia({
			audio: {
				...(deviceId ? { deviceId: { exact: deviceId } } : {}),
				echoCancellation: false,
				noiseSuppression: false,
				autoGainControl: false
			}
		});
		const track = this.stream.getAudioTracks()[0];
		const reported = track?.getSettings()?.channelCount ?? 0;
		const channelCount = reported > 0 ? reported : 1;
		this.source = this.context.createMediaStreamSource(this.stream);
		this.node = new AudioWorkletNode(this.context, 'note-frame-processor', {
			channelCount,
			channelCountMode: 'explicit',
			channelInterpretation: 'speakers'
		});
		this.sink = this.context.createGain();
		this.sink.gain.value = 0;
		this.source.connect(this.node);
		this.node.connect(this.sink);
		this.sink.connect(this.context.destination);
		this.node.port.onmessage = (event: MessageEvent) => {
			const { samples, frameTime } = event.data as { samples: Float32Array; frameTime: number };
			this.levelListener?.(rmsOf(samples));
			if (!this.capturing) return;
			this.startTime ??= frameTime;
			this.frames.push(samples);
		};
		await this.context.resume();
		return { label: track?.label ?? '', sampleRate: this.context.sampleRate, channelCount };
	}

	onLevel(listener: ((rms: number) => void) | null): void {
		this.levelListener = listener;
	}

	begin(): void {
		this.frames = [];
		this.startTime = null;
		this.capturing = true;
	}

	end(): Capture {
		this.capturing = false;
		const length = this.frames.reduce((sum, frame) => sum + frame.length, 0);
		const samples = new Float32Array(length);
		let offset = 0;
		for (const frame of this.frames) {
			samples.set(frame, offset);
			offset += frame.length;
		}
		this.frames = [];
		return { samples, startTime: this.startTime ?? this.context.currentTime };
	}

	close(): void {
		this.capturing = false;
		if (this.node) this.node.port.onmessage = null;
		this.node?.disconnect();
		this.source?.disconnect();
		this.sink?.disconnect();
		this.stream?.getTracks().forEach((track) => track.stop());
		this.node = null;
		this.source = null;
		this.sink = null;
		this.stream = null;
	}
}
