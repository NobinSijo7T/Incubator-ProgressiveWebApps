<script lang="ts">
	import { onMount } from 'svelte';
	import '../app.css';
	import { appState } from '$lib/stores/app-state.svelte';

	let { children } = $props();

	onMount(() => {
		void appState.init();
	});
</script>

<div class="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
	{@render children()}
</div>
