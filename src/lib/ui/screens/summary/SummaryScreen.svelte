<script lang="ts">
	import { exerciseTitle } from '$lib/application/session/playOrigin';
	import { GLOSSARY, termOfFailure, termOfMeasure } from '$lib/domain/glossary';
	import { formatNote, pitchOfMidi, spellPitch } from '$lib/domain/music';
	import type { MeasureId } from '$lib/domain/time';
	import type { PhraseAttackDetail, PhrasePassageDetail } from '$lib/domain/types';
	import Term from '$lib/ui/primitives/Term.svelte';
	import { provideGlossaryScope } from '$lib/ui/primitives/glossaryScope';
	import { allGrids } from '$lib/domain/grid';
	import { i18n } from '$lib/i18n/index.svelte';
	import { rhythmReportView } from './rhythmReport';
	import type { PlayedExercise, SessionSummary } from '$lib/domain/types';
	import PlayedCycle from '$lib/ui/play/views/PlayedCycle.svelte';
	import Button from '$lib/ui/primitives/Button.svelte';
	import Page from '$lib/ui/primitives/Page.svelte';
	import { coldAccuracyRatio } from '$lib/ui/screens/home/coldAccuracy';
	import { formatRelativeDelay } from '$lib/ui/screens/home/relativeTime';
	import { summaryMessages } from './messages';

	let {
		summary,
		now,
		onhome,
		onmap,
		oncontest,
		onreplay,
		onstopreplay,
		development = false
	}: {
		summary: SessionSummary;
		now: number;
		onhome: () => void;
		onmap: () => void;
		/**
		 * « Joué juste » on a missed change, « C’était en place » with its reason on a
		 * failed cycle (development builds); without it, misses are listed only.
		 */
		oncontest?: (attemptId: number, reason?: string) => Promise<void>;
		/** Plays a run of the series again (its segment id). */
		onreplay?: (runId: number) => Promise<void>;
		onstopreplay?: () => void;
		/** A development build: the judge's full report and the contest of cycles. */
		development?: boolean;
	} = $props();

	provideGlossaryScope();

	/** The run being heard again, if any. */
	let replaying = $state<number | null>(null);

	async function replay(runId: number) {
		if (!onreplay) return;
		replaying = runId;
		try {
			await onreplay(runId);
		} finally {
			if (replaying === runId) replaying = null;
		}
	}

	function stopReplay() {
		onstopreplay?.();
		replaying = null;
	}

	/** A run's mean measure as the screen writes it. */
	function measureText(value: number, unit: string): string {
		if (unit === 'ratio') return `${Math.round(value * 100)} %`;
		if (unit === 'ms/bar') return `${Math.round(value)} ${t.perBar}`;
		return `${Math.round(value)} ms`;
	}

	/** Cycles contested by reason on this screen: `${attemptId}:${reason}`. */
	let contestedReasons = $state<string[]>([]);

	async function contestReason(attemptId: number, reason: string) {
		const key = `${attemptId}:${reason}`;
		if (!oncontest || contestedReasons.includes(key)) return;
		contestedReasons = [...contestedReasons, key];
		await oncontest(attemptId, reason);
	}

	/** The width the played cycle may take (its box, measured). */
	let playedWidth = $state(0);
	/** Width assumed before the box is measured. */
	const FALLBACK_WIDTH = 640;

	/** The exercise by the name the play screen gives it, and the grid its tempo belongs to. */
	function exerciseLabel(exerciseId: string, scope: string | undefined): string {
		const name = exerciseTitle(exerciseId)[i18n.locale];
		if (scope === undefined) return name;
		const grid = allGrids().find((candidate) => candidate.id === scope);
		return `${name} · ${grid?.title ?? scope}`;
	}

	/** The level a line ended on, named as the play header names it. */
	function levelText(level: NonNullable<PlayedExercise['level']>): string {
		return t.levelReached(level.shown, level.of);
	}

	/** The share of a line's graded rounds that passed, in whole percent; null when none was graded. */
	function share(line: PlayedExercise): number | null {
		return line.graded > 0 ? Math.round((line.passed / line.graded) * 100) : null;
	}

	/** Lines drawn per passage at first: a long session stays cheap to display. */
	const PHRASE_ATTACKS_SHOWN = 100;

	/** How many lines each passage draws, beyond the first draw, by its key in this summary. */
	let expanded = $state<Readonly<Record<string, number>>>({});

	/** One attack of a phrase passage, in plain words: change, pitch read, membership, placement. */
	function attackText(attack: PhraseAttackDetail): string {
		const parts: string[] = [attack.symbol ?? t.changeN(attack.change + 1)];
		if (!attack.readable) {
			parts.push(t.unreadable);
		} else {
			if (attack.midi !== null)
				parts.push(formatNote(spellPitch(pitchOfMidi(attack.midi), () => 0)));
			if (attack.admitted === true) parts.push(t.admitted);
			else if (attack.admitted === false) parts.push(t.foreign);
			else parts.push(t.notJudged);
		}
		if (attack.placement === 'inside') parts.push(t.inTime);
		else if (attack.placement === 'outside') parts.push(t.outsideWindow);
		else parts.push(t.notEvaluated);
		if (attack.offsetMs !== null) parts.push(t.offset(attack.offsetMs));
		return parts.join(' · ');
	}

	/**
	 * The display lines of a passage: each range the conserved plan knows, with its attacks or
	 * its silence between the others; the attacks alone when no plan is kept (no silence invented).
	 */
	function passageLines(passage: PhrasePassageDetail): string[] {
		if (!passage.ranges) return passage.attacks.map(attackText);
		const lines: string[] = [];
		const seen = new Set<number>();
		for (const range of passage.ranges) {
			seen.add(range.change);
			const ofRange = passage.attacks.filter((attack) => attack.change === range.change);
			if (ofRange.length === 0) {
				lines.push(`${range.symbol ?? t.changeN(range.change + 1)} · ${t.silent}`);
			} else {
				for (const attack of ofRange) lines.push(attackText(attack));
			}
		}
		for (const attack of passage.attacks) {
			if (!seen.has(attack.change)) lines.push(attackText(attack));
		}
		return lines;
	}

	/** The series in memory, drawn only when it has a run to tell. */
	const seriesShown = $derived((summary.series?.runs.length ?? 0) > 0);

	/** Misses contested on this screen, on top of those stored contested. */
	let contestedHere = $state<number[]>([]);

	async function contest(attemptId: number) {
		if (!oncontest || contestedHere.includes(attemptId)) return;
		contestedHere = [...contestedHere, attemptId];
		await oncontest(attemptId);
	}

	/** A session of chords counts triads, not notes. */
	const triads = $derived(summary.chords);

	const t = $derived(summaryMessages());
	const accuracyLabel = $derived(summary.pool === 'all' ? t.accuracyAll : t.accuracy);
	const noCold = $derived(summary.pool === 'cold' && summary.attemptCount === 0);

	const accuracy = $derived.by(() => {
		const ratio = coldAccuracyRatio(summary.correctCount, summary.attemptCount);
		if (ratio == null) return t.empty;
		return `${Math.round(ratio * 100)} %`;
	});

	const median = $derived.by(() => {
		if (summary.medianOffsetMs == null) return t.empty;
		return `${Math.round(summary.medianOffsetMs)} ms`;
	});

	const naming = $derived.by(() => {
		if (summary.identifyMedianReactionMs == null) return t.empty;
		return `${(summary.identifyMedianReactionMs / 1000).toFixed(2).replace('.', ',')} s`;
	});

	const next = $derived.by(() => {
		if (summary.nextReviewAt == null) return t.empty;
		return formatRelativeDelay(summary.nextReviewAt, now, {
			soon: t.soon,
			inMinutes: t.inMinutes,
			inHours: t.inHours,
			inDays: t.inDays
		});
	});
</script>

<Page title={t.title}>
	<div class="summary">
		{#if summary.grade}
			<p class="grade">{summary.grade}</p>
		{/if}
		{#if summary.memory}
			<!-- A session of memory exercises: its memory block, as before the one summary; its
			     lines (`exercises`) are not shown. -->
			<ul class="rows">
				{#if summary.tempoBpm !== null}
					<li>
						<span>{t.tempo}</span>
						<strong>{t.tempoValue(summary.tempoBpm)}</strong>
					</li>
				{/if}
				{#if noCold}
					<li>
						<span>{t.noCold}</span>
					</li>
				{:else}
					<li>
						<span>{accuracyLabel}</span>
						<strong>{accuracy}</strong>
					</li>
					<li>
						<span>{t.median}</span>
						<strong>{median}</strong>
					</li>
					{#if !triads}
						<li>
							<span>{t.naming}</span>
							<strong>{naming}</strong>
						</li>
					{/if}
				{/if}
				<li>
					<span>{triads ? t.learnedTriads : t.learned}</span>
					<strong>{summary.learnedCount}</strong>
				</li>
				{#if summary.pendingCount > 0}
					<li>
						<span
							>{triads
								? t.pendingTriads(summary.pendingCount)
								: t.pending(summary.pendingCount)}</span
						>
					</li>
				{/if}
				{#if summary.fatigueDetected}
					<li class="fatigue alert">
						<span>{t.fatigue}</span>
					</li>
				{/if}
				{#if summary.pool !== 'all'}
					<li>
						<span>{t.next}</span>
						<strong>{next}</strong>
					</li>
				{/if}
			</ul>
		{:else}
			<!-- Any other session: a line per exercise and scope, each field told when it has a
			     value; its rounds told as changes when played in passages (`inPassages`), else as
			     cycles. -->
			<ul class="rows">
				{#each summary.exercises as line (`${line.exerciseId}:${line.scope ?? ''}`)}
					<li class="exercise">
						<strong>{exerciseLabel(line.exerciseId, line.scope)}</strong>
						{#if line.level}
							<span>{levelText(line.level)}</span>
						{/if}
						{#if line.passages && line.passages.graded > 0}
							<span>{t.passages(line.passages.passed, line.passages.graded)}</span>
						{/if}
						{#if line.inPassages}
							{@const percent = share(line)}
							{#if percent !== null}
								<span>{t.changes(percent)}</span>
							{/if}
						{:else if line.graded > 0}
							<span>{t.cyclesSucceeded(line.passed, line.graded)}</span>
						{/if}
						{#if line.tempo}
							<span>{t.tempos(line.tempo.first, line.tempo.last)}</span>
						{/if}
						{#if line.phrasePassages}
							<!-- The detail of each phrase passage: every known range with its attacks
							     or its silence, each attack with its change, the pitch read, its
							     membership and its placement. -->
							<div class="phrase-detail">
								{#each line.phrasePassages as passage, pi (pi)}
									{@const lines = passageLines(passage)}
									{@const key = `${summary.sessionId}:${line.exerciseId}:${line.scope ?? ''}:${pi}`}
									{@const shown = expanded[key] ?? PHRASE_ATTACKS_SHOWN}
									{#if line.phrasePassages.length > 1}
										<p class="passage-name">{t.passageN(pi + 1)}</p>
									{/if}
									{#if lines.length === 0}
										<p class="phrase-line">{t.silence}</p>
									{:else}
										<ul class="phrase-attacks" aria-label={t.phraseDetail}>
											{#each lines.slice(0, shown) as text, li (li)}
												<li>{text}</li>
											{/each}
											{#if lines.length > shown}
												<li class="more">
													<Button
														variant="quiet"
														onclick={() =>
															(expanded = { ...expanded, [key]: shown + PHRASE_ATTACKS_SHOWN })}
														>{t.showMore}</Button
													>
												</li>
											{/if}
										</ul>
									{/if}
								{/each}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			{#if summary.misses.length > 0}
				<ul class="rows" aria-label={t.misses}>
					<li><span>{t.misses}</span></li>
					{#each summary.misses as miss (miss.attemptId)}
						<li class="miss">
							<strong>{miss.symbol}</strong>
							<span>{miss.heard === null ? t.nothingHeard : t.heard(miss.heard)}</span>
							{#if miss.expected !== null}
								<span>{t.expected(miss.expected)}</span>
							{/if}
							{#if miss.contested || contestedHere.includes(miss.attemptId)}
								<span>{t.contested}</span>
							{:else if oncontest}
								<Button variant="quiet" onclick={() => contest(miss.attemptId)}>
									{t.playedRight}
								</Button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if summary.series && seriesShown}
				{@const series = summary.series}
				<ul class="rows series">
					<li class="exercise">
						<span>{series.levels.map((level) => t.levelName(level)).join(' → ')}</span>
						{#if series.listens > 0}<span>{t.listens(series.listens)}</span>{/if}
						<span>{t.playedShare(Math.round(series.playedShare * 100))}</span>
					</li>
					{#each series.runs as run, index (run.id)}
						<li class="exercise run">
							<strong>{t.run(index + 1)}</strong>
							<span>{t.levelName(run.level)}</span>
							{#if run.graded > 0}
								<span>{t.runCycles(run.successes, run.graded)}</span>
							{/if}
							{#if run.ended === 'interrupted'}<span>{t.runCut}</span>{/if}
							{#each Object.entries(run.measures) as [id, measure] (id)}
								{@const term = termOfMeasure(id as MeasureId)}
								<span
									><Term id={term} locale={i18n.locale}>{GLOSSARY[term][i18n.locale].term}</Term>
									<span>{measureText(measure.value, measure.unit)}</span></span
								>
							{/each}
							{#if onreplay && summary.replayable?.includes(run.id)}
								{#if replaying === run.id}
									<Button variant="quiet" onclick={stopReplay}>{t.stopReplay}</Button>
								{:else}
									<Button variant="quiet" onclick={() => replay(run.id)}>{t.replayRun}</Button>
								{/if}
							{/if}
							{#if development && oncontest}
								{#each run.failed as cycle (cycle.attemptId)}
									{#each cycle.reasons as reason (reason)}
										{@const term = termOfFailure(reason)}
										<Button
											variant="quiet"
											disabled={contestedReasons.includes(`${cycle.attemptId}:${reason}`)}
											onclick={() => contestReason(cycle.attemptId, reason)}
											>{`${t.inPlace} ${GLOSSARY[term][i18n.locale].term}`}</Button
										>
									{/each}
								{/each}
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if development && summary.lastCycle}
				{@const last = summary.lastCycle}
				{@const report = rhythmReportView(last, t.report, i18n.locale)}
				{@const played = last.played}
				{#if played}
					<div class="played-cycle" bind:clientWidth={playedWidth}>
						<PlayedCycle
							figure={played.figure}
							cycleBars={played.cycleBars}
							strips={[{ cycle: 0, report: last.report }]}
							feedback="every-cycle"
							beatMs={60000 / played.tempoBpm}
							maxWidth={playedWidth > 0 ? playedWidth : FALLBACK_WIDTH}
						/>
					</div>
				{/if}
				<div class="report">
					<strong>{report.headline}</strong>
					<span>{report.feedback}</span>
					{#if report.reasons}<span>{report.reasons}</span>{/if}
					<ul>
						{#each report.measures as line (line)}<li>{line}</li>{/each}
						<li>{report.latency}</li>
					</ul>
				</div>
			{/if}
		{/if}
		<nav class="nav">
			<Button onclick={onhome}>{t.home}</Button>
			<Button variant="quiet" onclick={onmap}>{t.map}</Button>
		</nav>
	</div>
</Page>

<style>
	.summary {
		--term-ground: var(--np-ground);
		--term-text: var(--np-text);
		--term-rule: var(--np-rule);
		--term-gap: var(--np-step-1);
		--term-pad: var(--np-step-2);
		display: flex;
		flex-direction: column;
		gap: var(--np-step-4);
	}

	.grade {
		margin: var(--np-step-4) 0 0;
		font-size: var(--np-size-correction);
		font-weight: 300;
		line-height: 1;
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: var(--np-size-body);
	}

	.rows li {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--np-step-3);
		padding-block: var(--np-step-2);
		border-block-end: 1px solid var(--np-rule);
	}

	.rows span {
		flex: 1 1 auto;
		min-width: 0;
	}

	.rows strong {
		flex: 0 0 auto;
	}

	.rows li:not(.exercise):not(.miss) strong {
		font-size: var(--np-size-title);
		font-weight: 300;
		font-variant-numeric: tabular-nums;
	}

	.rows li.exercise,
	.rows li.miss {
		flex-direction: column;
		align-items: flex-start;
		gap: var(--np-step-1);
	}

	.rows li.exercise span,
	.rows li.miss span {
		flex: 0 0 auto;
		font-size: var(--np-size-meta);
		color: var(--np-earth-text);
	}

	.rows li.exercise strong,
	.rows li.miss strong {
		font-weight: 700;
	}

	.phrase-detail {
		display: flex;
		flex-direction: column;
		gap: var(--np-step-1);
		width: 100%;
		font-size: var(--np-size-meta);
		color: var(--np-earth-text);
	}

	.passage-name,
	.phrase-line {
		margin: 0;
	}

	.phrase-attacks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--np-step-1);
	}

	.fatigue.alert {
		font-weight: 700;
		border-inline-start: 4px solid var(--np-text);
		padding-inline-start: var(--np-step-2);
	}

	.played-cycle {
		min-width: 0;
	}

	.report {
		display: flex;
		flex-direction: column;
		gap: var(--np-step-1);
		font-size: var(--np-size-body);
	}

	.report ul {
		list-style: none;
		margin: var(--np-step-1) 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--np-step-1);
		font-size: var(--np-size-meta);
		color: var(--np-earth-text);
	}

	.nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--np-step-2);
	}
</style>
