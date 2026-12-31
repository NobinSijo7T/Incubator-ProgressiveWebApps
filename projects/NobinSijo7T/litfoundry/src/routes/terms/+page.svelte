<script lang="ts">
	import { resolve } from '$app/paths';
	import AppFooter from '$lib/components/AppFooter.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import SiteHeader from '$lib/components/SiteHeader.svelte';
</script>

<SeoHead
	title="Terms of Use"
	description="Terms of use, GNU GPL v3 licensing, and scholarly verification responsibilities for LitFoundry."
	path="/terms/"
/>

<SiteHeader />

<main class="flex-1 bg-[var(--color-canvas)] pt-32 pb-24 text-[var(--foreground)]">
	<div class="mx-auto max-w-[760px] px-6 space-y-10">
		<div class="space-y-4">
			<h1 class="lf-split-title">Terms of Use</h1>
			<p class="text-[17px] leading-[1.6] text-[var(--color-muted)]">
				Open-source licensing and scholarly verification responsibilities for using LitFoundry.
			</p>
		</div>

		<div class="space-y-8 text-[15px] leading-[1.65] text-[var(--color-secondary)]">
			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					1. Open-Source License (GPL v3)
				</h2>
				<p>
					LitFoundry is open-source software licensed under the GNU General Public License v3.0 (GPL
					v3) and contributed to AOSSIE. The software is provided "as is", without warranty of any
					kind.
				</p>
			</section>

			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					2. Research Verification Responsibility
				</h2>
				<p>
					AI language models can misinterpret technical claims or omit nuance. While LitFoundry
					independently checks extracted quotes against stored PDF page text and labels unverified
					or out-of-range references, you remain solely responsible for inspecting primary sources
					and verifying all citations, comparisons, and research gaps before publication or
					clinical/policy decisions.
				</p>
			</section>

			<section class="lf-panel p-8 space-y-3">
				<h2 class="font-editorial text-[24px] text-[var(--foreground)]">
					3. Copyright &amp; Third-Party APIs
				</h2>
				<p>
					You are responsible for ensuring you have the legal right to import and process any PDFs
					you load into your browser, and for complying with the terms of any external BYOK cloud AI
					provider or metadata service you choose to connect.
				</p>
			</section>
		</div>

		<div class="pt-2">
			<a href={resolve('/workspace')} class="lf-capsule-ghost">Back to workspace</a>
		</div>
	</div>
</main>

<AppFooter />
