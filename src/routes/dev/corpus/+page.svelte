<script lang="ts">
	// Dev page recording the corpus takes (WAV + labelled JSON, v1 format).
	// Protocol: docs/protocole-corpus-multi-instruments.md.
	import { useAppServices } from '$lib/application/app';
	import type { MetronomePort } from '$lib/application/ports';
	import {
		BEATS_PER_BAR,
		CORPUS_FORMAT,
		CORPUS_VERSION,
		COUNT_IN_BEATS,
		SCRIPT_LABEL,
		SCRIPTS,
		STYLE_LABEL,
		STYLES,
		corpusEvents,
		encodeWav,
		planTake,
		subjectKey,
		takeKey,
		type ShapeSubject,
		type CorpusEvent,
		type InputKind,
		type LoneVoicing,
		type Plan,
		type PlannedEvent,
		type Script,
		type Style,
		type TakeFile
	} from '$lib/corpus/takes';
	import { CorpusRecorder, type Capture, type OpenedInput } from '$lib/corpus/recorder';
	import {
		PROTOCOL_TRIADS,
		noteName,
		rootNote,
		stringLabel,
		triadKey,
		triadName,
		voicingLabel,
		type Triad,
		type Voicing
	} from '$lib/corpus/triads';
	import type { StringNumber } from '$lib/domain/music/index';

	const services = useAppServices();

	/** What the page needs of a recorder; `CorpusRecorder` is the production one. */
	interface CorpusRecorderLike {
		readonly context: AudioContext;
		readonly metronome: MetronomePort;
		open(deviceId: string | null): Promise<OpenedInput>;
		onLevel(listener: ((rms: number) => void) | null): void;
		begin(): void;
		end(): Capture;
		close(): void;
	}

	interface Props {
		/** Injectable so the tests drive the cycle with a fake recorder. */
		createRecorder?: () => CorpusRecorderLike;
	}

	let { createRecorder = (): CorpusRecorder => new CorpusRecorder() }: Props = $props();

	/** Lets the last chord ring before the capture stops. */
	const TAIL_BEATS = BEATS_PER_BAR;
	const RELEASE_MS = 600;

	const TRIAD_SCRIPTS = SCRIPTS.filter((s) => s !== 'noter' && s !== 'forme');
	const STRINGS: readonly StringNumber[] = [1, 2, 3, 4, 5, 6];
	/** The styles of the chord scripts; `seule` is reserved for the `noter` matrix. */
	const CHORD_STYLES = STYLES.filter((st) => st !== 'seule');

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
	type DirectoryPicker = (options: { mode: 'readwrite' }) => Promise<DirectoryHandle>;

	let devices = $state<MediaDeviceInfo[]>([]);
	let deviceId = $state<string | null>(null);
	let inputKind = $state<InputKind>('di');
	let guitar = $state('');
	let tempoBpm = $state(80);
	let latencyMs = $state<number | null>(null);
	let builtInGain = $state<number | null>(null);
	let opened = $state<OpenedInput | null>(null);
	let level = $state(0);
	let error = $state<string | null>(null);

	let directory = $state<DirectoryHandle | null>(null);
	let counts = $state<Record<string, number>>({});

	let script = $state<Script>('relier');
	let triadIndex = $state(0);
	let stringNumber = $state<StringNumber>(1);
	let style = $state<Style>('plaque');
	/** The `forme` run's shape: base frets on the G, B, E strings, and the fret it starts at. */
	let shapeFrets = $state<[number, number, number]>([5, 7, 7]);
	let shapeFromFret = $state(1);
	/** The three adjacent strings of the `forme` shape, low to high. */
	let shapeStrings = $state<[StringNumber, StringNumber, StringNumber]>([3, 2, 1]);
	const STRING_GROUPS: readonly [StringNumber, StringNumber, StringNumber][] = [
		[6, 5, 4],
		[5, 4, 3],
		[4, 3, 2],
		[3, 2, 1]
	];

	type Phase = 'idle' | 'recording' | 'review' | 'saving';
	let phase = $state<Phase>('idle');
	let plan = $state<Plan | null>(null);
	let beat = $state(-1);
	let review = $state<{ take: TakeFile; samples: Float32Array; sampleRate: number } | null>(null);
	let remark = $state('');

	let recorder: CorpusRecorderLike | null = null;
	let unsubBeat: (() => void) | null = null;
	let stopTimer: ReturnType<typeof setTimeout> | null = null;

	const triad = $derived<Triad>(PROTOCOL_TRIADS[triadIndex]);
	const shape = $derived<ShapeSubject>({
		frets: shapeFrets,
		fromFret: shapeFromFret,
		strings: shapeStrings
	});
	/**
	 * The style the take is filed under: the `noter` matrix always plays `seule` — and a chord
	 * script never does, even if the shared state still carries `seule` from a noter cell.
	 */
	const takeStyle = $derived<Style>(
		script === 'noter'
			? 'seule'
			: script === 'forme'
				? 'plaque'
				: style === 'seule'
					? 'plaque'
					: style
	);
	/** Free text, mandatory: never empty, the « — » placeholder, nor a comma (a CSV field). */
	const guitarValid = $derived(
		guitar.trim() !== '' && guitar.trim() !== '—' && !guitar.includes(',')
	);

	/** Beat after the count-in; negative during the count-in. */
	const playBeat = $derived(beat - COUNT_IN_BEATS);
	const current = $derived.by<PlannedEvent | null>(() => {
		if (!plan) return null;
		return plan.events.findLast((e) => e.beat <= playBeat) ?? null;
	});
	const upcoming = $derived.by<PlannedEvent | null>(() => {
		if (!plan) return null;
		return plan.events.find((e) => e.beat > playBeat) ?? null;
	});
	const cue = $derived(
		plan?.cues.findLast((c) => c.beat <= playBeat && c.beat > playBeat - BEATS_PER_BAR) ?? null
	);

	function describe(event: PlannedEvent): { title: string; detail: string } {
		const v = event.voicing;
		if (event.kind === 'root') {
			if ('triad' in v) {
				const root = rootNote(v);
				return {
					title: `${v.triad.root} seule`,
					detail: `corde de ${stringLabel(root.string)}, case ${root.fret} · puis ${voicingLabel(v)} sur le 3`
				};
			}
			const lone = v as LoneVoicing;
			return {
				title: `${lone.chord} seule`,
				detail: `corde ${lone.rootString}, case ${lone.frets[0]} (${noteName(lone.midi[0])})`
			};
		}
		const chord = v as Voicing;
		return {
			title: voicingLabel(chord),
			detail: `sol ${chord.frets[0]} · si ${chord.frets[1]} · mi ${chord.frets[2]} (${chord.midi.map(noteName).join(' ')})`
		};
	}

	function subjectOf(s: Script): string {
		if (s === 'noter') return subjectKey(s, { string: stringNumber });
		if (s === 'forme') return subjectKey(s, { shape });
		return triadKey(triad);
	}

	async function refreshDevices() {
		const all = await navigator.mediaDevices.enumerateDevices();
		devices = all.filter((d) => d.kind === 'audioinput' && d.deviceId !== '');
	}

	async function openInput() {
		error = null;
		try {
			recorder ??= createRecorder();
			opened = await recorder.open(deviceId);
			recorder.onLevel((rms) => (level = rms));
			await refreshDevices();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	async function pickDirectory() {
		error = null;
		const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker })
			.showDirectoryPicker;
		if (!picker) {
			error =
				'Ce navigateur ne sait pas écrire dans un dossier : utilise Chrome. Sans dossier, chaque prise est téléchargée.';
			return;
		}
		try {
			directory = await picker({ mode: 'readwrite' });
			await refreshCounts();
		} catch (e) {
			if (!(e instanceof DOMException && e.name === 'AbortError')) {
				error = e instanceof Error ? e.message : String(e);
			}
		}
	}

	async function refreshCounts() {
		if (!directory) return;
		const next: Record<string, number> = {};
		for await (const [name] of directory.entries()) {
			const match = /^(.+)_\d{8}-\d{6}\.json$/.exec(name);
			if (match) next[match[1]] = (next[match[1]] ?? 0) + 1;
		}
		counts = next;
	}

	function countOf(s: Script, subject: string, st: Style): number {
		return counts[takeKey(s, subject, st, inputKind)] ?? 0;
	}

	function select(s: Script, subject: string, st: Style) {
		script = s;
		style = st;
		if (s === 'noter') {
			const found = STRINGS.find((n) => subjectKey(s, { string: n }) === subject);
			if (found) stringNumber = found;
		} else {
			const found = PROTOCOL_TRIADS.findIndex((t) => triadKey(t) === subject);
			if (found >= 0) triadIndex = found;
		}
	}

	/**
	 * Leaving the `noter` script must not carry its `seule` style into a chord take: the
	 * progress cells share the one `style` state, so a noter cell leaves `seule` behind.
	 */
	function onScriptChange() {
		if (script !== 'noter' && style === 'seule') style = 'plaque';
		if (script === 'forme') style = 'plaque';
	}

	function stamp(date: Date): string {
		const p = (n: number) => String(n).padStart(2, '0');
		return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
	}

	async function record() {
		if (!recorder || !opened || !guitarValid) return;
		error = null;
		try {
			plan =
				script === 'noter'
					? planTake(script, { string: stringNumber })
					: script === 'forme'
						? planTake(script, { shape })
						: planTake(script, { triad });
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			return;
		}
		const metronome = recorder.metronome;
		metronome.setTempo(tempoBpm);
		beat = -1;
		phase = 'recording';
		recorder.begin();
		const totalBeats = COUNT_IN_BEATS + plan.beats + TAIL_BEATS;
		unsubBeat = metronome.onBeat((event) => {
			beat = event.index;
			if (event.index >= totalBeats) finishRecording();
		});
		metronome.start(recorder.context.currentTime + 0.3);
	}

	function finishRecording() {
		if (!recorder || !plan || stopTimer) return;
		const metronome = recorder.metronome;
		const firstBeatTime = metronome.beatTime(0);
		const secondsPerBeat = metronome.secondsPerBeat();
		metronome.stop();
		unsubBeat?.();
		unsubBeat = null;
		const done = plan;
		stopTimer = setTimeout(() => {
			stopTimer = null;
			if (!recorder || !opened) return;
			const capture = recorder.end();
			const firstBeatSec = firstBeatTime - capture.startTime;
			const recordedAt = new Date();
			const subject = subjectOf(script);
			const key = takeKey(script, subject, takeStyle, inputKind);
			const take: TakeFile = {
				format: CORPUS_FORMAT,
				version: CORPUS_VERSION,
				id: `${key}_${stamp(recordedAt)}`,
				key,
				recordedAt: recordedAt.toISOString(),
				script,
				style: takeStyle,
				triad: script === 'noter' || script === 'forme' ? null : triadName(triad),
				shape: script === 'forme' ? $state.snapshot(shape) : null,
				grid: null,
				input: {
					kind: inputKind,
					deviceLabel: opened.label,
					sampleRate: opened.sampleRate,
					channelCount: opened.channelCount,
					builtInGain
				},
				guitar,
				tempoBpm,
				beatsPerBar: BEATS_PER_BAR,
				countInBeats: COUNT_IN_BEATS,
				latencyMs,
				firstBeatSec,
				durationSec: capture.samples.length / opened.sampleRate,
				wav: '',
				events: corpusEvents(done, firstBeatSec, secondsPerBeat),
				remark: ''
			};
			take.wav = `${take.id}.wav`;
			review = { take, samples: capture.samples, sampleRate: opened.sampleRate };
			remark = '';
			phase = 'review';
		}, RELEASE_MS);
	}

	function abort() {
		recorder?.metronome.stop();
		unsubBeat?.();
		unsubBeat = null;
		if (stopTimer) clearTimeout(stopTimer);
		stopTimer = null;
		recorder?.end();
		plan = null;
		phase = 'idle';
	}

	function toggle(event: CorpusEvent) {
		event.ok = !event.ok;
	}

	function download(name: string, data: BlobPart, type: string) {
		const url = URL.createObjectURL(new Blob([data], { type }));
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function keep() {
		if (!review) return;
		phase = 'saving';
		const take: TakeFile = { ...$state.snapshot(review.take), remark };
		const wav = encodeWav(review.samples, review.sampleRate);
		const json = JSON.stringify(take, null, '\t');
		try {
			if (directory) {
				for (const [name, data] of [
					[take.wav, wav],
					[`${take.id}.json`, json]
				] as const) {
					const file = await directory.getFileHandle(name, { create: true });
					const writable = await file.createWritable();
					await writable.write(data);
					await writable.close();
				}
				await refreshCounts();
			} else {
				download(take.wav, wav, 'audio/wav');
				download(`${take.id}.json`, json, 'application/json');
			}
			discard();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			phase = 'review';
		}
	}

	function discard() {
		review = null;
		plan = null;
		phase = 'idle';
	}

	$effect(() => {
		let cancelled = false;
		void services.settings.get().then((settings) => {
			if (cancelled) return;
			latencyMs = settings.latency.note?.ms ?? null;
			builtInGain = settings.builtInInputGain;
			deviceId = settings.inputDeviceId;
		});
		void refreshDevices();
		return () => {
			cancelled = true;
			abort();
			recorder?.close();
			void recorder?.context.close();
			recorder = null;
		};
	});
</script>

<main class="corpus">
	<h1>Corpus</h1>
	<p class="hint">
		Cordes sol-si-mi. Chaque prise donne un WAV brut et un JSON étiqueté. Joue ce qui est affiché
		sur le temps 1 de chaque mesure (sur le 3 pour l'accord d'« ancrer »), laisse sonner sauf
		consigne « Étouffe ». Protocole : docs/protocole-corpus-multi-instruments.md.
	</p>

	{#if error}
		<p class="error" role="alert">{error}</p>
	{/if}

	{#if phase === 'idle'}
		<section>
			<h2>Combinaison</h2>
			<label class="row">
				<span>Guitare</span>
				<input type="text" bind:value={guitar} placeholder="ex. Strat, micro manche" />
			</label>
			{#if !guitarValid}
				<p class="meta">Nomme la guitare (texte libre, jamais vide, ni « — », ni virgule).</p>
			{/if}
			<fieldset class="row">
				<legend>Type</legend>
				<label><input type="radio" bind:group={inputKind} value="di" /> Entrée directe</label>
				<label><input type="radio" bind:group={inputKind} value="micro" /> Micro</label>
			</fieldset>
		</section>

		<section>
			<h2>Entrée</h2>
			<label class="row">
				<span>Périphérique</span>
				<select bind:value={deviceId}>
					<option value={null}>Par défaut</option>
					{#each devices as device (device.deviceId)}
						<option value={device.deviceId}>{device.label || device.deviceId}</option>
					{/each}
				</select>
			</label>
			<p class="meta">
				Latence calibrée : {latencyMs === null ? 'non calibrée' : `${Math.round(latencyMs)} ms`}
				{#if opened}
					· {opened.label} · {opened.sampleRate} Hz · {opened.channelCount} canal(aux)
				{/if}
			</p>
			<div class="row">
				<button type="button" onclick={openInput}>{opened ? 'Rouvrir' : 'Ouvrir'} l'entrée</button>
				<progress max="1" value={Math.min(1, level * 4)}></progress>
			</div>
		</section>

		<section>
			<h2>Dossier</h2>
			<div class="row">
				<button type="button" onclick={pickDirectory}>Choisir le dossier du corpus</button>
				<span class="meta">{directory ? directory.name : 'aucun (téléchargement)'}</span>
			</div>
		</section>

		<section>
			<h2>Prise</h2>
			<label class="row">
				<span>Script</span>
				<select bind:value={script} onchange={onScriptChange}>
					{#each SCRIPTS as s (s)}
						<option value={s}>{SCRIPT_LABEL[s]}</option>
					{/each}
				</select>
			</label>
			{#if script === 'noter'}
				<label class="row">
					<span>Corde</span>
					<select bind:value={stringNumber}>
						{#each STRINGS as n (n)}
							<option value={n}>Corde {n} ({subjectKey('noter', { string: n })})</option>
						{/each}
					</select>
				</label>
			{:else if script === 'forme'}
				<fieldset class="row">
					<legend>Forme</legend>
					<label>
						<span>3 cordes</span>
						<select
							value={shapeStrings.join(',')}
							onchange={(e) => {
								const v = (e.currentTarget as HTMLSelectElement).value.split(',').map(Number) as [
									StringNumber,
									StringNumber,
									StringNumber
								];
								shapeStrings = v;
							}}
						>
							{#each STRING_GROUPS as g (g.join(','))}
								<option value={g.join(',')}>{g.map((n) => `corde ${n}`).join(' · ')}</option>
							{/each}
						</select>
					</label>
					{#each [0, 1, 2] as i (i)}
						<label>
							<span>case corde {shapeStrings[i]}</span>
							<input type="number" min="0" max="15" bind:value={shapeFrets[i]} />
						</label>
					{/each}
					<label>
						<span>Case de départ</span>
						<input type="number" min="0" max="15" bind:value={shapeFromFret} />
					</label>
				</fieldset>
				<p class="meta">
					Un accord toutes les 2 mesures (1,5 s à 80 BPM), de la case de départ jusqu'en haut du
					manche. Cues : « case N » à chaque accord. ({subjectKey('forme', { shape })})
				</p>
			{:else}
				<label class="row">
					<span>Triade</span>
					<select bind:value={triadIndex}>
						{#each PROTOCOL_TRIADS as t, i (triadKey(t))}
							<option value={i}>{triadName(t)}</option>
						{/each}
					</select>
				</label>
			{/if}
			{#if script !== 'noter' && script !== 'forme'}
				<label class="row">
					<span>Jeu</span>
					<select bind:value={style}>
						{#each CHORD_STYLES as st (st)}
							<option value={st}>{STYLE_LABEL[st]}</option>
						{/each}
					</select>
				</label>
			{:else}
				<p class="meta">
					Jeu : {script === 'forme' ? STYLE_LABEL.plaque : STYLE_LABEL.seule}{script === 'forme'
						? ' (run de forme)'
						: ' (réservé à la matrice de notes)'}.
				</p>
			{/if}
			<button type="button" class="primary" onclick={record} disabled={!opened || !guitarValid}>
				Enregistrer
			</button>
			{#if !opened}
				<p class="meta">Ouvre d'abord l'entrée (section « Entrée »).</p>
			{:else if !guitarValid}
				<p class="meta">Nomme la guitare avant d'enregistrer.</p>
			{/if}
		</section>

		<section>
			<h2>Avancement ({inputKind === 'di' ? 'entrée directe' : 'micro'})</h2>
			<div class="scroll">
				<table>
					<thead>
						<tr>
							<th></th>
							{#each TRIAD_SCRIPTS as s (s)}
								<th colspan="2">{SCRIPT_LABEL[s]}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each PROTOCOL_TRIADS as t, i (triadKey(t))}
							<tr>
								<th>{triadName(t)}</th>
								{#each TRIAD_SCRIPTS as s (s)}
									{#each CHORD_STYLES as st (st)}
										<td>
											<button
												type="button"
												class="cell"
												class:done={countOf(s, triadKey(t), st) > 0}
												title={takeKey(s, triadKey(t), st, inputKind)}
												onclick={() => select(s, triadKey(t), st)}
											>
												{STYLE_LABEL[st].slice(0, 3)}
												{countOf(s, triadKey(t), st)}
											</button>
										</td>
									{/each}
								{/each}
							</tr>
						{/each}
						<tr>
							<th>{SCRIPT_LABEL.noter}</th>
							{#each STRINGS as n (n)}
								<td>
									<button
										type="button"
										class="cell"
										class:done={countOf('noter', subjectKey('noter', { string: n }), 'seule') > 0}
										title={takeKey('noter', subjectKey('noter', { string: n }), 'seule', inputKind)}
										onclick={() => select('noter', subjectKey('noter', { string: n }), 'seule')}
									>
										{STYLE_LABEL.seule.slice(0, 3)}
										{countOf('noter', subjectKey('noter', { string: n }), 'seule')}
									</button>
								</td>
							{/each}
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	{:else if phase === 'recording' && plan}
		<section class="stage">
			<p class="meta">
				{SCRIPT_LABEL[script]} · {STYLE_LABEL[takeStyle]} · {tempoBpm} bpm
			</p>
			{#if playBeat < 0}
				<p class="count">Décompte {beat >= 0 ? COUNT_IN_BEATS - beat : ''}</p>
			{:else}
				<p class="count">
					Mesure {Math.floor(playBeat / BEATS_PER_BAR) + 1} · temps {(playBeat % BEATS_PER_BAR) + 1}
				</p>
			{/if}
			{#if cue}
				<p class="now">{cue.text}</p>
			{:else if current}
				{@const d = describe(current)}
				<p class="now">{d.title}</p>
				<p class="detail">{d.detail}</p>
			{/if}
			{#if upcoming}
				{@const d = describe(upcoming)}
				<p class="next">Ensuite : {d.title} — {d.detail}</p>
			{:else}
				<p class="next">Laisse sonner…</p>
			{/if}
			<button type="button" onclick={abort}>Annuler la prise</button>
		</section>
	{:else if review}
		<section>
			<h2>Vérifier la prise</h2>
			<p class="hint">Décoche les événements mal joués (ils restent dans le fichier, marqués).</p>
			<ol class="events">
				{#each review.take.events as event (event.index)}
					<li>
						<label>
							<input type="checkbox" checked={event.ok} onchange={() => toggle(event)} />
							{event.kind === 'root'
								? `${event.voicing.root} seule (${event.note ? noteName(event.note.midi) : '—'})`
								: `${event.voicing.chord} · fondamentale sur ${stringLabel(event.voicing.rootString)}`}
							{#if event.voicing.frets.length === 3}
								— sol {event.voicing.frets[0]} · si {event.voicing.frets[1]} · mi
								{event.voicing.frets[2]}
							{:else}
								— corde {event.note?.string}, case {event.voicing.frets[0]}
							{/if}
						</label>
					</li>
				{/each}
			</ol>
			<label class="row column">
				<span>Remarque</span>
				<textarea bind:value={remark} rows="2"></textarea>
			</label>
			<div class="row">
				<button type="button" class="primary" onclick={keep} disabled={phase === 'saving'}
					>Garder</button
				>
				<button type="button" onclick={discard} disabled={phase === 'saving'}>Jeter</button>
			</div>
		</section>
	{/if}
</main>

<style>
	.corpus {
		box-sizing: border-box;
		max-width: 64rem;
		padding: var(--np-step-4);
		font-family: var(--np-font-text);
		font-size: 16px;
		line-height: 1.45;
		color: var(--np-text);
		background: var(--np-ground);
		min-height: 100dvh;
	}
	h1 {
		font-size: 1.4rem;
		margin: 0 0 var(--np-step-2);
	}
	h2 {
		font-size: 1.1rem;
		margin: var(--np-step-4) 0 var(--np-step-2);
	}
	.hint,
	.meta {
		color: var(--np-muted-text);
	}
	.error {
		color: var(--np-text);
		background: var(--np-cell-band);
		padding: var(--np-step-2);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--np-step-2);
		align-items: center;
		margin: var(--np-step-2) 0;
		border: none;
		padding: 0;
	}
	.row > span {
		min-width: 7rem;
	}
	.column {
		flex-direction: column;
		align-items: stretch;
	}
	select,
	input,
	button,
	textarea {
		font: inherit;
		padding: 4px 8px;
	}
	button {
		background: var(--np-ground);
		color: var(--np-text);
		border: 2px solid var(--np-text);
		cursor: pointer;
	}
	button.primary {
		background: var(--np-now);
		color: var(--np-text);
	}
	button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
	progress {
		flex: 1;
		min-width: 8rem;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
	}
	th,
	td {
		padding: 2px;
		white-space: nowrap;
		text-align: left;
	}
	.cell {
		border-width: 1px;
		padding: 2px 4px;
	}
	.cell.done {
		background: var(--np-cell);
	}
	.stage {
		text-align: center;
	}
	.count {
		font-size: 1.4rem;
	}
	.now {
		font-size: 2.6rem;
		font-weight: 700;
		margin: var(--np-step-4) 0 var(--np-step-1);
	}
	.detail {
		font-size: 1.4rem;
	}
	.next {
		font-size: 1.1rem;
		color: var(--np-muted-text);
		margin: var(--np-step-4) 0;
	}
	.events {
		padding-left: 1.5rem;
	}
</style>
