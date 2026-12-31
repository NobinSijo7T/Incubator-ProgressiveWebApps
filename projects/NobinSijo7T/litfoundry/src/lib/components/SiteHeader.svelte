<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import { APP_CONFIG } from '$lib/config/app-config';
	import { appState } from '$lib/stores/app-state.svelte';
	import { Moon, Sun } from '@lucide/svelte';

	const links = [
		{ href: '/', label: 'Overview' },
		{ href: '/about', label: 'About' },
		{ href: '/privacy', label: 'Privacy' },
		{ href: '/terms', label: 'Terms' }
	] as const;

	function isActive(target: string): boolean {
		const pathname = page.url.pathname.replace(/\/$/, '') || '/';
		const normalizedTarget = target === '/' ? '/' : target.replace(/\/$/, '');
		if (normalizedTarget === '/') {
			return pathname === '/' || pathname.endsWith('/litfoundry');
		}
		return pathname.endsWith(normalizedTarget);
	}

	function toggleTheme() {
		const next = appState.theme === 'dark' ? 'light' : 'dark';
		void appState.applyTheme(next);
	}
</script>

<header
	class="fixed inset-x-0 top-0 z-50 h-16 px-5 transition-all duration-500"
	style="background: var(--color-header-bg); backdrop-filter: blur(15.6px); -webkit-backdrop-filter: blur(15.6px); border-bottom: 1px solid var(--border);"
>
	<div class="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4">
		<a
			href={resolve('/')}
			class="flex shrink-0 items-center gap-2.5 text-[var(--foreground)] transition-opacity hover:opacity-90"
		>
			<img src={asset('litfoundry-logo.svg')} alt="LitFoundry" class="h-7 w-7 rounded-md" />
			<span class="text-[15px] font-medium tracking-tight">{APP_CONFIG.product.name}</span>
		</a>

		<nav aria-label="Primary navigation" class="hidden items-center gap-1 sm:flex">
			{#each links as link (link.href)}
				<a
					href={resolve(link.href)}
					class="rounded-full px-3.5 py-1.5 text-[15px] transition-colors duration-150 {isActive(
						link.href
					)
						? 'bg-[var(--ghost-bg)] text-[var(--foreground)]'
						: 'text-[var(--muted)] hover:text-[var(--foreground)]'}"
				>
					{link.label}
				</a>
			{/each}
		</nav>

		<div class="flex shrink-0 items-center gap-2.5">
			<button
				type="button"
				onclick={toggleTheme}
				aria-label={appState.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
				class="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ghost-bg)] text-[var(--muted)] transition-colors hover:bg-[var(--ghost-hover)] hover:text-[var(--foreground)]"
			>
				{#if appState.theme === 'dark'}
					<Sun class="h-4 w-4" />
				{:else}
					<Moon class="h-4 w-4" />
				{/if}
			</button>

			<a href={resolve('/workspace')} class="lf-capsule-sm">
				Open workspace
			</a>
		</div>
	</div>
</header>
