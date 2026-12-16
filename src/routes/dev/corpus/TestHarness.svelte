<script lang="ts">
	import type { AppServices } from '$lib/application/app';
	import { provideAppServices } from '$lib/application/app';
	import type { CorpusRecorder } from '$lib/corpus/recorder';
	import Page from './+page.svelte';

	interface Props {
		services: AppServices;
		/** Injectable recorder factory: the tests pass a fake. */
		createRecorder: () => CorpusRecorder;
	}

	const { services, createRecorder }: Props = $props();
	// Test harness: context is provided once at mount with the injected fakes.
	// svelte-ignore state_referenced_locally
	provideAppServices(services);
</script>

<Page {createRecorder} />
