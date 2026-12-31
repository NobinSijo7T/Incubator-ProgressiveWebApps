<script lang="ts">
	import { resolve } from '$app/paths';
	import AppFooter from '$lib/components/AppFooter.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import SiteHeader from '$lib/components/SiteHeader.svelte';
</script>

<SeoHead
	title="Privacy Policy"
	description="How LitFoundry handles your research documents, browser storage, Ollama, WebLLM, and BYOK cloud AI keys."
	path="/privacy/"
/>

<SiteHeader />

<main class="flex-1 bg-[var(--color-canvas)] pt-32 pb-24 text-[var(--foreground)]">
	<div class="mx-auto max-w-[760px] px-6 space-y-10">
		<div class="space-y-4">
			<h1 class="lf-split-title">Privacy Policy</h1>
			<p class="text-[17px] leading-[1.6] text-[var(--color-muted)]">
				LitFoundry is a static, local-first web application incubated at AOSSIE. It has no
				developer-operated backend, user accounts, tracking pixels, or analytics telemetry.
			</p>
		</div>

		<div class="space-y-8 text-[15px] leading-[1.65] text-[var(--color-secondary)]">
			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					1. What stays in your browser
				</h2>
				<p>
					Research projects, imported PDF files, extracted page text, chunks, structured paper
					profiles, evidence quotes, research gaps, graph nodes/edges, and notes are stored locally
					in your browser's IndexedDB using Dexie.js.
				</p>
			</section>

			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					2. Local &amp; Browser AI processing
				</h2>
				<ul class="list-disc space-y-2 pl-5">
					<li>
						<strong class="text-[var(--foreground)]">WebLLM (Browser AI):</strong> When you
						explicitly select and download a WebGPU model, inference runs inside your browser. Model
						weights are fetched from the configured model host and cached locally by your browser.
					</li>
					<li>
						<strong class="text-[var(--foreground)]">Ollama (Local):</strong> Requests go directly
						from your browser to the local Ollama URL you configure (default
						<code class="font-mono-data text-[13px]">http://localhost:11434/api</code>).
					</li>
				</ul>
			</section>

			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					3. Cloud AI (BYOK) &amp; DOI metadata
				</h2>
				<ul class="list-disc space-y-2 pl-5">
					<li>
						If you choose a cloud AI provider (such as Google Gemini, Groq, NVIDIA NIM, or an
						OpenAI-compatible API) and enter an API key, bounded paper passages leave your browser
						directly to that provider when you run an analysis. Your provider's privacy policy
						governs those requests.
					</li>
					<li>
						<strong class="text-[var(--foreground)]">API Keys:</strong> User-entered cloud API keys
						are kept in memory for your active session only and cleared on reload or tab close. Keys
						are never written to IndexedDB, project exports, or console logs.
					</li>
					<li>
						<strong class="text-[var(--foreground)]">Optional DOI Lookup:</strong> When you manually
						request a DOI lookup, only the DOI is sent to the public Crossref REST API
						(<code class="font-mono-data text-[13px]">api.crossref.org</code>).
					</li>
				</ul>
			</section>

			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					4. Exporting &amp; Deleting Data
				</h2>
				<p>
					You can export your complete project as JSON, ZIP, Markdown, CSV, or BibTeX from the
					Export Centre, and permanently delete all local IndexedDB data at any time from Workspace
					Settings. Because browser storage depends on your device and extensions, LitFoundry cannot
					guarantee absolute privacy against compromised local browser extensions or device access.
				</p>
			</section>
		</div>

		<div class="pt-2">
			<a href={resolve('/workspace')} class="lf-capsule-ghost">Back to workspace</a>
		</div>
	</div>
</main>

<AppFooter />
