<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import AppFooter from '$lib/components/AppFooter.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import SiteHeader from '$lib/components/SiteHeader.svelte';
	import { APP_CONFIG } from '$lib/config/app-config';
</script>

<SeoHead
	title="About LitFoundry"
	description="About LitFoundry, its evidence-traceability architecture, and AOSSIE GSoC 2027 stewardship."
	path="/about/"
/>

<SiteHeader />

<main class="flex-1 bg-[var(--color-canvas)] pt-32 pb-24 text-[var(--foreground)]">
	<div class="mx-auto max-w-[760px] px-6 space-y-12">
		<div class="flex flex-col gap-5 sm:flex-row sm:items-center">
			<img src={asset('litfoundry-logo.svg')} alt="LitFoundry" class="h-14 w-14 rounded-2xl" />
			<div>
				<h1 class="lf-split-title">About {APP_CONFIG.product.name}</h1>
				<p class="mt-2 text-[17px] text-[var(--color-muted)]">{APP_CONFIG.product.tagline}</p>
			</div>
		</div>

		<p class="text-[17px] leading-[1.65] text-[var(--color-secondary)]">
			LitFoundry is a local-first Progressive Web App designed for AOSSIE's Google Summer of Code
			2027 (Idea I1: LLM-powered web app). Unlike opaque PDF chatbots, LitFoundry enforces evidence
			traceability: extracted claims are stored alongside verbatim quotes and 1-based PDF page
			numbers and independently verified against stored page text in your browser.
		</p>

		<section class="lf-panel p-8 space-y-4">
			<h2 class="font-editorial text-[28px] leading-tight text-[var(--foreground)]">
				Architecture Highlights
			</h2>
			<ul class="space-y-3 text-[15px] leading-relaxed text-[var(--color-secondary)]">
				<li class="border-b border-[var(--border)] pb-3">
					Static SvelteKit + TypeScript frontend deployable directly to GitHub Pages.
				</li>
				<li class="border-b border-[var(--border)] pb-3">
					IndexedDB persistence via Dexie.js across 17 structured tables with versioned migrations.
				</li>
				<li class="border-b border-[var(--border)] pb-3">
					PDF.js worker extraction, SHA-256 deduplication, paragraph-aware chunking, and MiniSearch.
				</li>
				<li class="border-b border-[var(--border)] pb-3">
					Unified provider abstraction supporting WebLLM (WebGPU), Ollama, Gemini, Groq, NVIDIA NIM,
					and OpenAI-compatible BYOK endpoints.
				</li>
				<li>
					Interactive evidence graph built with Svelte Flow and persisted locally.
				</li>
			</ul>
		</section>

		<section class="space-y-3">
			<h2 class="font-editorial text-[28px] leading-tight text-[var(--foreground)]">
				AOSSIE Community
			</h2>
			<p class="text-[15px] leading-[1.65] text-[var(--color-secondary)]">
				Incubated under
				<a
					href={APP_CONFIG.product.aossieUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="text-[var(--foreground)] underline hover:opacity-80"
				>
					AOSSIE
				</a>. Join the community on
				<a
					href={APP_CONFIG.product.aossieDiscordUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="text-[var(--foreground)] underline hover:opacity-80"
				>
					Discord
				</a>
				or support open-source mentoring via
				<a
					href={APP_CONFIG.product.aossieDonationUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="text-[var(--foreground)] underline hover:opacity-80"
				>
					Open Collective
				</a>.
			</p>
			<div class="pt-4">
				<a href={resolve('/workspace')} class="lf-capsule-primary">Open workspace</a>
			</div>
		</section>
	</div>
</main>

<AppFooter />
