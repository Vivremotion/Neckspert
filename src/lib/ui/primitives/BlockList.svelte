<script module lang="ts">
	export interface Block {
		key: string;
		title: string;
		subtitle?: string;
		why?: string;
		duration?: { text: string; spoken: string };
		href?: string;
		onselect?: () => void;
		/**
		 * A level choice before playing, for an exercise whose levels the player picks:
		 * native radios numbered from 1 in one named group, and the start link that carries
		 * the pick. The title is not a link then (its stretched link would cover the radios).
		 */
		choice?: {
			/** The group's accessible name (« Niveau »). */
			label: string;
			count: number;
			selected: number;
			/** The radios' shared name, unique per exercise. */
			name: string;
			/** A radio's accessible name (« Niveau 2 »). */
			optionLabel: (level: number) => string;
			onpick: (level: number) => void;
			/** The start link's words (« Commencer »). */
			startLabel: string;
			/** The session address with the picked level. */
			href: string;
		};
	}
</script>

<script lang="ts">
	let { label, blocks, current }: { label: string; blocks: readonly Block[]; current?: string } =
		$props();
</script>

<ul class="blocks" aria-label={label}>
	{#each blocks as block (block.key)}
		<li aria-current={block.key === current ? 'true' : undefined}>
			<div class="title">
				{#if block.choice}
					<span>{@render heading(block)}</span>
				{:else if block.href}
					<a href={block.href}>{@render heading(block)}</a>
				{:else if block.onselect}
					<button type="button" onclick={block.onselect}>{@render heading(block)}</button>
				{:else}
					<span>{@render heading(block)}</span>
				{/if}
			</div>
			{#if block.duration}
				<div class="duration">
					<span aria-hidden="true">{block.duration.text}</span>
					<span class="visually-hidden">{block.duration.spoken}</span>
				</div>
			{/if}
			{#if block.why}<p class="why">{block.why}</p>{/if}
			{#if block.choice}
				{@const choice = block.choice}
				<div class="choice" role="radiogroup" aria-label={choice.label}>
					{#each Array.from({ length: choice.count }, (_, i) => i + 1) as level (level)}
						<label>
							<input
								type="radio"
								name={choice.name}
								value={level}
								checked={choice.selected === level}
								aria-label={choice.optionLabel(level)}
								onchange={() => choice.onpick(level)}
							/>
							<span aria-hidden="true">{level}</span>
						</label>
					{/each}
				</div>
				<a class="start" href={choice.href}>{choice.startLabel}</a>
			{/if}
		</li>
	{/each}
</ul>

{#snippet heading(block: Block)}
	<b>{block.title}</b>{#if block.subtitle}<span class="subtitle"
			><span class="sep" aria-hidden="true">{' · '}</span>{block.subtitle}</span
		>{/if}
{/snippet}

<style>
	.blocks {
		list-style: none;
		margin: 0;
		padding: 0;
		font-family: var(--np-font-text);
		color: var(--np-text);
	}

	li {
		position: relative;
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		padding: var(--np-step-3) 0 var(--np-step-2);
		border-bottom: 1px solid var(--np-rule);
		font-size: var(--np-size-title);
	}

	li[aria-current='true'] {
		box-shadow: inset 4px 0 0 var(--np-now);
		padding-left: var(--np-step-2);
	}

	b {
		font-weight: 700;
	}

	.subtitle {
		font-weight: 400;
	}

	@container app (width < 720px) {
		.subtitle {
			display: block;
		}

		.sep {
			display: none;
		}
	}

	.title a,
	.title button {
		color: inherit;
		text-decoration: none;
		font: inherit;
		background: none;
		border: 0;
		padding: 0;
		text-align: left;
		cursor: pointer;
	}

	.title a::after,
	.title button::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.title a:hover,
	.title a:focus-visible,
	.title button:hover,
	.title button:focus-visible {
		text-decoration: underline;
		text-underline-offset: 4px;
	}

	.title a:focus-visible,
	.title button:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 2px;
	}

	.duration {
		font-weight: 300;
		font-variant-numeric: tabular-nums;
	}

	.why {
		grid-column: 1 / -1;
		margin: var(--np-step-1) 0 0;
		font-size: var(--np-size-meta);
		color: var(--np-earth-text);
	}

	.choice {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--np-step-3);
		margin-top: var(--np-step-2);
	}

	.choice label {
		display: inline-flex;
		align-items: center;
		gap: var(--np-step-1);
		font-size: var(--np-size-body);
		cursor: pointer;
	}

	.choice input {
		width: var(--np-step-4);
		height: var(--np-step-4);
		margin: 0;
		accent-color: var(--np-text);
	}

	.start {
		grid-column: 1 / -1;
		justify-self: start;
		margin-top: var(--np-step-2);
		padding: var(--np-step-1) var(--np-step-3);
		border: 1px solid var(--np-rule);
		color: inherit;
		font-size: var(--np-size-body);
		text-decoration: none;
	}

	.start:hover,
	.start:focus-visible {
		text-decoration: underline;
		text-underline-offset: 4px;
	}

	.start:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 2px;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
