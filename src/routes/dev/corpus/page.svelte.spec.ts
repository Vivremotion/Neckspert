import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import type { BeatEvent, MetronomePort } from '$lib/application/ports';
import type { Capture, OpenedInput } from '$lib/corpus/recorder';
import { CORPUS_FORMAT, CORPUS_VERSION, COUNT_IN_BEATS } from '$lib/corpus/takes';
import { MATRIX_FRETS, planTake } from '$lib/corpus/takes';
import { PROTOCOL_TRIADS } from '$lib/corpus/triads';
import { createFakeAppServices } from '$lib/ui/screens/calibration/fakeServices';
import TestHarness from './TestHarness.svelte';

/** The shape of a picked directory, as the page's `showDirectoryPicker` gives it. */
interface DirectoryHandle {
	name: string;
	entries(): AsyncIterable<[string, unknown]>;
	getFileHandle(
		name: string,
		options: { create: boolean }
	): Promise<{
		createWritable(): Promise<{
			write(data: BufferSource | string): Promise<void>;
			close(): Promise<void>;
		}>;
	}>;
}

/** The metronome seam the page drives: beats fire only when the test emits them. */
class FakeMetronome implements MetronomePort {
	bpm = 80;
	private firstBeatTime = 0;
	private running = false;
	private readonly listeners = new Set<(beat: BeatEvent) => void>();

	setTempo(bpm: number): void {
		this.bpm = bpm;
	}
	getTempo(): number {
		return this.bpm;
	}
	secondsPerBeat(): number {
		return 60 / this.bpm;
	}
	start(firstBeatTime: number): void {
		this.firstBeatTime = firstBeatTime;
		this.running = true;
	}
	setAudible(): void {}
	stop(): void {
		this.running = false;
	}
	isRunning(): boolean {
		return this.running;
	}
	beatTime(index: number): number {
		return this.firstBeatTime + index * this.secondsPerBeat();
	}
	onBeat(callback: (beat: BeatEvent) => void): () => void {
		this.listeners.add(callback);
		return () => {
			this.listeners.delete(callback);
		};
	}
	/** Test helper: one beat fires. */
	emit(index: number): void {
		for (const listener of [...this.listeners]) {
			listener({ index, time: this.beatTime(index), isDownbeat: index % 4 === 0 });
		}
	}
}

class FakeRecorder {
	readonly context = { currentTime: 1.5, close: async () => {} } as unknown as AudioContext;
	readonly metronome = new FakeMetronome();
	readonly opened: OpenedInput = { label: 'fake input', sampleRate: 48000, channelCount: 1 };
	openCalls = 0;
	begun = false;
	closed = false;
	capture: Capture = { samples: new Float32Array(480), startTime: 0 };

	async open(): Promise<OpenedInput> {
		this.openCalls += 1;
		return this.opened;
	}
	onLevel(): void {}
	begin(): void {
		this.begun = true;
	}
	end(): Capture {
		return this.capture;
	}
	close(): void {
		this.closed = true;
	}
}

interface SavedFile {
	name: string;
	data: BufferSource | string;
}

/** A `showDirectoryPicker` handle that keeps what the page writes. */
function fakeDirectory(): { handle: DirectoryHandle; files: SavedFile[] } {
	const files: SavedFile[] = [];
	const handle: DirectoryHandle = {
		name: 'corpus-test',
		// eslint-disable-next-line require-yield
		async *entries() {},
		async getFileHandle(name: string) {
			return {
				async createWritable() {
					return {
						async write(data: BufferSource | string) {
							files.push({ name, data });
						},
						async close() {}
					};
				}
			};
		}
	};
	return { handle, files };
}

function mountRecorder(fake: FakeRecorder) {
	return () => fake as unknown as import('$lib/corpus/recorder').CorpusRecorder;
}

describe('/dev/corpus page', () => {
	beforeEach(() => {
		Object.defineProperty(navigator, 'mediaDevices', {
			value: { enumerateDevices: async () => [] },
			configurable: true
		});
	});

	afterEach(() => {
		cleanup();
	});

	it('offers the four scripts and refuses to record while the guitar is unnamed', async () => {
		render(
			TestHarness,
			// The factory is the page's recorder seam: the fake replaces the real CorpusRecorder.
			{
				props: {
					services: createFakeAppServices(),
					createRecorder: mountRecorder(new FakeRecorder())
				}
			}
		);
		await waitFor(() => expect(screen.getByLabelText('Script')).toBeTruthy());
		const options = [...screen.getByLabelText('Script').querySelectorAll('option')].map(
			(o) => o.value
		);
		expect(options).toEqual(['relier', 'ancrer', 'noter', 'forme']);
		const record = screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement;
		expect(record.disabled).toBe(true);
		await fireEvent.input(screen.getByLabelText('Guitare'), { target: { value: '—' } });
		expect(record.disabled).toBe(true);
		await fireEvent.input(screen.getByLabelText('Guitare'), { target: { value: 'Strat' } });
		// Still refused: the input is not open yet.
		expect(record.disabled).toBe(true);
	});

	it('records a noter take through the fake recorder and saves a v1 JSON whose plan matches', async () => {
		const fake = new FakeRecorder();
		const { handle, files } = fakeDirectory();
		Object.defineProperty(window, 'showDirectoryPicker', {
			value: async () => handle,
			configurable: true
		});
		render(TestHarness, {
			props: { services: createFakeAppServices(), createRecorder: mountRecorder(fake) }
		});

		await fireEvent.input(screen.getByLabelText('Guitare'), { target: { value: 'Strat' } });
		await fireEvent.click(screen.getByRole('button', { name: "Ouvrir l'entrée" }));
		await waitFor(() => expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy());
		expect(
			(screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled
		).toBe(false);

		await fireEvent.click(screen.getByRole('button', { name: 'Choisir le dossier du corpus' }));
		await waitFor(() => expect(screen.getByText('corpus-test')).toBeTruthy());

		await fireEvent.change(screen.getByLabelText('Script'), { target: { value: 'noter' } });
		// `seule` is reserved for the noter matrix: no style select on this script.
		expect(screen.queryByLabelText('Jeu')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
		await waitFor(() => expect(screen.getByText('Annuler la prise')).toBeTruthy());
		expect(fake.begun).toBe(true);

		// The beats fire from the fake metronome: count-in, 16 bars, tail.
		const totalBeats = COUNT_IN_BEATS + MATRIX_FRETS * 4 + 4;
		for (let i = 0; i <= totalBeats; i++) fake.metronome.emit(i);
		await waitFor(() => expect(screen.getByText('Vérifier la prise')).toBeTruthy(), {
			timeout: 3000
		});

		// Review: uncheck the first event, then keep.
		const checkboxes = screen
			.getAllByRole('checkbox')
			.filter((c) => (c as HTMLInputElement).type === 'checkbox');
		expect(checkboxes).toHaveLength(MATRIX_FRETS);
		expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
		await fireEvent.click(checkboxes[0]);
		await fireEvent.click(screen.getByRole('button', { name: 'Garder' }));
		await waitFor(() => expect(screen.getByText('Combinaison')).toBeTruthy(), { timeout: 3000 });

		const json = files.find((f) => f.name.endsWith('.json'));
		expect(json).toBeTruthy();
		// v1 naming: `<takeKey>_<YYYYMMDD-HHMMSS>`, and the noter key carries `seule` —
		// the style the matrix alone plays (`noter_<corde>_seule_<entrée>`).
		expect(json!.name).toMatch(/^noter_e_seule_di_\d{8}-\d{6}\.json$/);
		expect(files.some((f) => f.name === json!.name.replace(/\.json$/, '.wav'))).toBe(true);

		const take = JSON.parse(json!.data as string) as Record<string, unknown>;
		expect(take.format).toBe(CORPUS_FORMAT);
		expect(take.version).toBe(CORPUS_VERSION);
		expect(take.script).toBe('noter');
		expect(take.style).toBe('seule');
		expect(take.guitar).toBe('Strat');
		expect(take.triad).toBe(null);
		const events = take.events as { index: number; ok: boolean }[];
		expect(events).toHaveLength(MATRIX_FRETS);
		expect(events[0].ok).toBe(false);
		expect(events[1].ok).toBe(true);
	}, 15000);

	it('resets the seule style when the script select leaves the noter matrix', async () => {
		const fake = new FakeRecorder();
		const { handle, files } = fakeDirectory();
		Object.defineProperty(window, 'showDirectoryPicker', {
			value: async () => handle,
			configurable: true
		});
		render(TestHarness, {
			props: { services: createFakeAppServices(), createRecorder: mountRecorder(fake) }
		});

		await fireEvent.input(screen.getByLabelText('Guitare'), { target: { value: 'Strat' } });
		await fireEvent.click(screen.getByRole('button', { name: "Ouvrir l'entrée" }));
		await waitFor(() => expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy());
		// A comma in the guitar name would shift the CSV writer's fields silently: refused
		// like « — », now that the input is open and the button would otherwise be enabled.
		const record = screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement;
		expect(record.disabled).toBe(false);
		await fireEvent.input(screen.getByLabelText('Guitare'), { target: { value: 'Strat, micro' } });
		expect(record.disabled).toBe(true);
		await fireEvent.input(screen.getByLabelText('Guitare'), { target: { value: 'Strat' } });
		expect(record.disabled).toBe(false);
		await fireEvent.click(screen.getByRole('button', { name: 'Choisir le dossier du corpus' }));
		await waitFor(() => expect(screen.getByText('corpus-test')).toBeTruthy());

		// Clicking a noter progress cell puts `seule` in the shared style state…
		await fireEvent.click(screen.getAllByRole('button', { name: 'not 0' })[0]);
		expect(screen.queryByLabelText('Jeu')).toBeNull();
		// …and switching scripts through the Script select must not carry it into a chord take
		// (a chord script never plays `seule`).
		await fireEvent.change(screen.getByLabelText('Script'), { target: { value: 'ancrer' } });
		const styleSelect = screen.getByLabelText('Jeu') as HTMLSelectElement;
		expect(styleSelect.value).toBe('plaque');

		await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
		await waitFor(() => expect(screen.getByText('Annuler la prise')).toBeTruthy());
		const ancrerPlan = planTake('ancrer', { triad: PROTOCOL_TRIADS[0] });
		const totalBeats = COUNT_IN_BEATS + ancrerPlan.beats + 4;
		for (let i = 0; i <= totalBeats; i++) fake.metronome.emit(i);
		await waitFor(() => expect(screen.getByText('Vérifier la prise')).toBeTruthy(), {
			timeout: 3000
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Garder' }));
		await waitFor(() => expect(screen.getByText('Combinaison')).toBeTruthy(), { timeout: 3000 });

		const json = files.find((f) => f.name.endsWith('.json'));
		expect(json).toBeTruthy();
		// The take is an ancrer plaque take — never `ancrer_…_seule_…`.
		expect(json!.name).toMatch(/^ancrer_.+_plaque_di_\d{8}-\d{6}\.json$/);
		const saved = JSON.parse(json!.data as string) as Record<string, unknown>;
		expect(saved.script).toBe('ancrer');
		expect(saved.style).toBe('plaque');
	}, 15000);
});
