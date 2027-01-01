<script lang="ts">
	import { resolve } from '$app/paths';
	import type { LibraryEntry } from '$lib/application/app';
	import { SESSION_MS } from '$lib/domain/session/policy';
	import { i18n } from '$lib/i18n/index.svelte';
	import BlockList from '$lib/ui/primitives/BlockList.svelte';
	import type { Block } from '$lib/ui/primitives/BlockList.svelte';
	import Page from '$lib/ui/primitives/Page.svelte';
	import { formatMinutes } from '../home/duration';
	import { homeMessages } from '../home/messages';
	import { libraryMessages } from './messages';

	let {
		entries
	}: {
		/**
		 * Every exercise of the registry, the routines' as they are read, then the rest
		 * (`libraryOrder`): shown as given (D5).
		 */
		entries: readonly LibraryEntry[];
	} = $props();

	const t = $derived(libraryMessages());
	// The minutes in the home's words: one source.
	const home = $derived(homeMessages());
	const words = $derived({ short: home.minutes, spoken: home.minutesSpoken });

	/**
	 * The level picked for each exercise with a choice, counted from 1, the first by default.
	 * Component state only: nothing is written to the preferences, and coming back to the
	 * Library resets the pick. The session address carries the level, so the session starts at
	 * the chosen one and the browser's back and forward to that address keep it.
	 */
	let picks = $state<Readonly<Record<string, number>>>({});

	/** The routines that list it, and that it has nothing to play now. */
	function whyOf(entry: LibraryEntry): string | undefined {
		const routines = entry.routines.map((title) => title[i18n.locale]).join(', ');
		const lines = [
			routines === '' ? null : routines,
			entry.playable ? null : t.nothingToPlay
		].filter((line) => line !== null);
		return lines.length > 0 ? lines.join(' · ') : undefined;
	}

	const blocks = $derived(
		entries.map((entry): Block => {
			const base = {
				key: entry.exerciseId,
				title: entry.title[i18n.locale],
				why: whyOf(entry)
			};
			if (!entry.playable) return base;
			// Played alone, as every session, for one session length.
			const duration = formatMinutes(SESSION_MS, words);
			const session = (level: number | null) =>
				`${resolve('/session')}?exercise=${encodeURIComponent(entry.exerciseId)}${level === null ? '' : `&level=${level}`}`;
			// No choice but on an exercise whose levels the player picks.
			if (entry.selectableLevels === null) return { ...base, duration, href: session(null) };
			const selected = picks[entry.exerciseId] ?? 1;
			return {
				...base,
				duration,
				choice: {
					label: t.level,
					count: entry.selectableLevels,
					selected,
					name: `level-${entry.exerciseId}`,
					optionLabel: (level: number) => t.levelN(level),
					onpick: (level: number) => {
						picks = { ...picks, [entry.exerciseId]: level };
					},
					startLabel: t.start,
					href: session(selected)
				}
			};
		})
	);
</script>

<Page title={t.title}>
	{#if blocks.length > 0}
		<BlockList label={t.exercises} {blocks} />
	{:else}
		<p class="none">{t.none}</p>
	{/if}
</Page>

<style>
	.none {
		margin: 0;
	}
</style>
