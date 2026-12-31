<script lang="ts">
	import { resolve } from '$app/paths';
	import AppFooter from '$lib/components/AppFooter.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import SiteHeader from '$lib/components/SiteHeader.svelte';
	import { APP_CONFIG } from '$lib/config/app-config';
	import {
		ArrowRight,
		CheckCircle2,
		Compass,
		Database,
		FileSearch,
		GitCompare,
		Lock,
		Network,
		ShieldCheck
	} from '@lucide/svelte';
</script>

<SeoHead
	title={APP_CONFIG.product.name}
	description={APP_CONFIG.product.description}
	path="/"
/>

<SiteHeader />

<main class="flex-1 bg-[var(--color-canvas)] text-[var(--foreground)]">
	<!-- ================================================================
	     1. First Screen: Dark Promise Over Working Object (PRODUCT.md)
	     ================================================================ -->
	<section class="lf-opening-stage relative overflow-hidden pt-[180px] md:pt-[224px] pb-24 md:pb-32">
		<div class="lf-atmosphere-glow" aria-hidden="true"></div>

		<div class="relative z-10 mx-auto max-w-[1360px] px-6 md:px-20">
			<div class="mx-auto max-w-[680px] text-center">
				<h1 class="lf-hero-title">
					<span class="block">Verify evidence,</span>
					<span class="block">not summaries</span>
				</h1>
				<p
					class="mx-auto mt-6 max-w-[488px] text-[19px] leading-[1.5] text-[var(--color-muted)] md:text-[22px]"
				>
					Explore academic PDFs, trace every claim to its exact page, and map research gaps
					locally in your browser.
				</p>
			</div>

			<!-- 80px separation before the 1200px working interface stage -->
			<div class="relative mx-auto mt-16 max-w-[1200px] md:mt-20">
				<div class="lf-interface-stage overflow-hidden">
					<!-- Native-dark chrome top bar -->
					<div
						class="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3 text-[12px] text-[var(--color-muted)]"
					>
						<div class="flex items-center gap-2">
							<span class="h-2.5 w-2.5 rounded-full bg-white/15"></span>
							<span class="h-2.5 w-2.5 rounded-full bg-white/15"></span>
							<span class="h-2.5 w-2.5 rounded-full bg-white/15"></span>
							<span class="ml-3 font-medium text-[var(--foreground)]">
								LitFoundry · Retrieval &amp; Citation Audit
							</span>
						</div>
						<span class="rounded-full bg-[var(--ghost-bg)] px-2.5 py-0.5 text-[11px]">
							Synthetic interface preview
						</span>
					</div>

					<!-- Authentic 3-column workspace preview -->
					<div class="grid min-h-[420px] grid-cols-1 md:grid-cols-[220px_1fr_320px]">
						<!-- Left navigation rail -->
						<div
							class="hidden flex-col gap-1 border-r border-[var(--border)] bg-[var(--background)]/40 p-4 text-[13px] md:flex"
						>
							<div class="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--muted-dim)]">
								Project
							</div>
							<div class="rounded-lg bg-[var(--ghost-bg)] px-2.5 py-2 text-[var(--foreground)]">
								Clinical RAG Synthesis
							</div>
							<div class="mt-4 mb-1 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--muted-dim)]">
								Workspace
							</div>
							<div class="px-2.5 py-1.5 text-[var(--color-muted)]">Paper Library</div>
							<div class="rounded-lg bg-[var(--secondary)] px-2.5 py-1.5 text-[var(--primary)]">
								Evidence Audit
							</div>
							<div class="px-2.5 py-1.5 text-[var(--color-muted)]">Comparison Matrix</div>
							<div class="px-2.5 py-1.5 text-[var(--color-muted)]">Research Gaps</div>
							<div class="px-2.5 py-1.5 text-[var(--color-muted)]">Evidence Graph</div>
							<div class="mt-auto rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-[11px] text-[var(--color-muted)]">
								<div class="font-medium text-[var(--foreground)]">Local storage</div>
								<div class="mt-0.5">IndexedDB · No server upload</div>
							</div>
						</div>

						<!-- Center extracted profile -->
						<div class="space-y-5 p-6 md:p-8">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 class="font-editorial text-[24px] leading-tight text-[var(--foreground)]">
										Structured Paper Profile
									</h2>
									<p class="mt-1 text-[13px] text-[var(--color-muted)]">
										Synthetic sample · 17 extracted fields · Schema v1
									</p>
								</div>
								<span
									class="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-subtle)] px-3 py-1 text-[12px] font-medium text-[var(--success)]"
								>
									<CheckCircle2 class="h-3.5 w-3.5" />
									Quote verified
								</span>
							</div>

							<div class="space-y-3 border-t border-[var(--border)] pt-5 text-[14px]">
								<div class="flex items-center justify-between">
									<span class="font-medium text-[var(--foreground)]">Quantitative findings</span>
									<span class="font-mono-data text-[12px] text-[var(--color-muted)]">PDF p. 2</span>
								</div>
								<p class="leading-relaxed text-[var(--color-secondary)]">
									Hybrid lexical retrieval paired with page-level verification achieved stronger
									citation precision on structured note extraction tasks than ungrounded decoding.
								</p>
								<blockquote
									class="rounded-2xl border border-[var(--border)] bg-[var(--background)]/70 p-4 font-mono-data text-[12px] leading-relaxed text-[var(--color-secondary)]"
								>
									"Exact passage matching eliminated fabricated page references across the evaluated
									benchmark split."
								</blockquote>
							</div>

							<div class="space-y-2 border-t border-[var(--border)] pt-5 text-[14px]">
								<div class="flex items-center justify-between">
									<span class="font-medium text-[var(--foreground)]">Reported limitation</span>
									<span
										class="rounded-full bg-[var(--accent-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]"
									>
										Needs review
									</span>
								</div>
								<p class="text-[13px] text-[var(--color-muted)]">
									Evaluated strictly on English-language documents; multilingual generalization is
									not reported in this study.
								</p>
							</div>
						</div>

						<!-- Right source inspector -->
						<div
							class="border-t border-[var(--border)] bg-[var(--background)]/50 p-6 md:border-t-0 md:border-l"
						>
							<div class="flex items-center justify-between text-[12px] text-[var(--color-muted)]">
								<span class="font-medium text-[var(--foreground)]">Source inspector</span>
								<span class="font-mono-data">PDF p. 2 of 9</span>
							</div>
							<div
								class="mt-4 space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[12px] leading-relaxed text-[var(--color-muted)]"
							>
								<div class="h-2 w-24 rounded bg-white/10"></div>
								<div class="h-2 w-full rounded bg-white/8"></div>
								<div class="h-2 w-11/12 rounded bg-white/8"></div>
								<p
									class="my-2 rounded-lg bg-[var(--success-subtle)] px-2.5 py-2 text-[var(--foreground)]"
								>
									Exact passage matching eliminated fabricated page references across the evaluated
									benchmark split.
								</p>
								<div class="h-2 w-full rounded bg-white/8"></div>
								<div class="h-2 w-4/5 rounded bg-white/8"></div>
								<div class="h-2 w-3/4 rounded bg-white/8"></div>
							</div>
						</div>
					</div>
				</div>

				<!-- Glass callout overlapping the broad working object (PRODUCT.md) -->
				<div
					class="lf-glass-callout mt-6 p-7 md:absolute md:right-8 md:-bottom-10 md:mt-0 md:max-w-[380px] md:p-8"
				>
					<h3 class="text-[20px] font-medium leading-[1.3] text-[var(--foreground)]">
						Evidence before explanation
					</h3>
					<p class="mt-2.5 text-[15px] leading-[1.5] text-[var(--color-secondary)]">
						Every extracted field links back to normalized text on its exact 1-based PDF page.
						Mismatched or invented references are flagged honestly instead of repaired silently.
					</p>
				</div>
			</div>
		</div>
	</section>

	<!-- ================================================================
	     2. System Explanation: Illustrated Panel with Foundations
	     ================================================================ -->
	<section class="mx-auto max-w-[1360px] px-6 py-28 md:px-20 md:py-40">
		<div class="mx-auto max-w-[580px] text-center">
			<h2 class="lf-chapter-title">Built for verifiable research</h2>
			<p class="mt-5 text-[19px] leading-[1.45] text-[var(--color-muted)] md:text-[22px]">
				A local-first synthesis pipeline that separates extraction, verification, and cross-paper
				comparison.
			</p>
		</div>

		<div class="lf-panel mt-16 overflow-hidden p-8 md:mt-20 md:p-16">
			<div class="grid items-center gap-12 lg:grid-cols-[1fr_1.15fr]">
				<div class="max-w-[400px] space-y-4">
					<h3 class="text-[28px] font-medium leading-[1.25] text-[var(--foreground)]">
						From raw PDF to traceable evidence
					</h3>
					<p class="text-[17px] leading-[1.55] text-[var(--color-secondary)]">
						Documents stay in IndexedDB on your device. Papers are chunked with page-level offsets,
						indexed with MiniSearch, and analyzed against versioned Zod schemas.
					</p>
					<div class="pt-2">
						<a href={resolve('/workspace')} class="lf-capsule-ghost">
							Launch workspace
							<ArrowRight class="h-4 w-4" />
						</a>
					</div>
				</div>

				<!-- Crisp geometric isometric wireframe construction (PRODUCT.md) -->
				<div class="flex justify-center lg:justify-end" aria-hidden="true">
					<svg
						viewBox="0 0 460 300"
						class="h-auto w-full max-w-[460px]"
						fill="none"
						xmlns="http://www.w3.org/2000/svg"
					>
						<defs>
							<linearGradient id="lf-plane-glow" x1="0" y1="0" x2="1" y2="1">
								<stop offset="0%" stop-color="#8b6de8" stop-opacity="0.72" />
								<stop offset="55%" stop-color="#6a5acd" stop-opacity="0.34" />
								<stop offset="100%" stop-color="#d9a76c" stop-opacity="0.58" />
							</linearGradient>
							<radialGradient id="lf-halo" cx="50%" cy="50%" r="50%">
								<stop offset="0%" stop-color="#8b6de8" stop-opacity="0.28" />
								<stop offset="100%" stop-color="#8b6de8" stop-opacity="0" />
							</radialGradient>
						</defs>

						<ellipse cx="242" cy="146" rx="138" ry="96" fill="url(#lf-halo)" />

						<!-- Back isometric prism wireframe -->
						<polygon
							points="146,196 230,242 314,196 230,150"
							stroke="rgba(255,255,255,0.22)"
							stroke-width="1"
						/>
						<line x1="146" y1="196" x2="146" y2="112" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
						<line x1="314" y1="196" x2="314" y2="112" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
						<polygon
							points="146,112 230,158 314,112 230,66"
							stroke="rgba(255,255,255,0.42)"
							stroke-width="1"
						/>

						<!-- Illuminated vertical plane representing verified evidence slice -->
						<polygon
							points="230,158 314,112 314,196 230,242"
							fill="url(#lf-plane-glow)"
							stroke="rgba(255,255,255,0.68)"
							stroke-width="1"
						/>

						<!-- Offset front wireframe plate (PDF source page) -->
						<polygon
							points="96,174 180,220 180,118 96,72"
							stroke="rgba(255,255,255,0.48)"
							stroke-width="1"
						/>
						<line x1="114" y1="104" x2="162" y2="130" stroke="rgba(255,255,255,0.28)" stroke-width="1" />
						<line x1="114" y1="122" x2="162" y2="148" stroke="rgba(255,255,255,0.28)" stroke-width="1" />
						<line x1="114" y1="140" x2="152" y2="161" stroke="rgba(255,255,255,0.28)" stroke-width="1" />

						<!-- Connector lines between source page and structured node -->
						<line x1="180" y1="138" x2="230" y2="158" stroke="rgba(255,255,255,0.38)" stroke-width="1" stroke-dasharray="3 3" />
						<line x1="180" y1="194" x2="230" y2="214" stroke="rgba(255,255,255,0.24)" stroke-width="1" stroke-dasharray="3 3" />

						<!-- Output diamond node -->
						<polygon
							points="358,108 398,130 358,152 318,130"
							stroke="rgba(255,255,255,0.46)"
							stroke-width="1"
						/>

						<!-- Restrained four-ray starbursts -->
						<path
							d="M230 36 L232 45 L241 47 L232 49 L230 58 L228 49 L219 47 L228 45 Z"
							fill="rgba(255,255,255,0.88)"
						/>
						<path
							d="M368 68 L369.5 74 L375.5 75.5 L369.5 77 L368 83 L366.5 77 L360.5 75.5 L366.5 74 Z"
							fill="rgba(255,255,255,0.65)"
						/>
						<circle cx="80" cy="212" r="1.5" fill="rgba(255,255,255,0.5)" />
						<circle cx="388" cy="218" r="1.5" fill="rgba(255,255,255,0.4)" />
					</svg>
				</div>
			</div>

			<!-- Four-column foundations row with hairline dividers -->
			<div
				class="mt-14 grid grid-cols-1 gap-8 border-t border-[var(--border)] pt-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[var(--border)]"
			>
				<div class="space-y-2 lg:pr-8">
					<FileSearch class="h-5 w-5 text-[var(--foreground)] opacity-80" strokeWidth={1.5} />
					<h4 class="text-[16px] font-medium text-[var(--foreground)]">PDF.js Ingestion</h4>
					<p class="text-[14px] leading-relaxed text-[var(--color-muted)]">
						Worker extraction, SHA-256 deduplication, and 1-based page provenance stored in
						IndexedDB.
					</p>
				</div>

				<div class="space-y-2 lg:px-8">
					<CheckCircle2 class="h-5 w-5 text-[var(--foreground)] opacity-80" strokeWidth={1.5} />
					<h4 class="text-[16px] font-medium text-[var(--foreground)]">Quote Verification</h4>
					<p class="text-[14px] leading-relaxed text-[var(--color-muted)]">
						Every citation is checked verbatim against normalized page text before being marked
						verified.
					</p>
				</div>

				<div class="space-y-2 lg:px-8">
					<GitCompare class="h-5 w-5 text-[var(--foreground)] opacity-80" strokeWidth={1.5} />
					<h4 class="text-[16px] font-medium text-[var(--foreground)]">Cross-Paper Matrix</h4>
					<p class="text-[14px] leading-relaxed text-[var(--color-muted)]">
						Compare objectives, datasets, metrics, and limitations while flagging differing setups.
					</p>
				</div>

				<div class="space-y-2 lg:pl-8">
					<Network class="h-5 w-5 text-[var(--foreground)] opacity-80" strokeWidth={1.5} />
					<h4 class="text-[16px] font-medium text-[var(--foreground)]">Evidence Graph</h4>
					<p class="text-[14px] leading-relaxed text-[var(--color-muted)]">
						Explore claims, methodologies, datasets, and candidate gaps tied to persisted edges.
					</p>
				</div>
			</div>
		</div>
	</section>

	<!-- ================================================================
	     3. Working Proof: Asymmetric Split Chapter (PRODUCT.md)
	     ================================================================ -->
	<section class="mx-auto max-w-[1360px] px-6 py-20 md:px-20 md:py-28">
		<div class="grid items-start gap-10 lg:grid-cols-[1fr_1.9fr] lg:gap-12">
			<div class="space-y-5 lg:pt-10">
				<h2 class="lf-split-title">Compare studies without flattening nuance</h2>
				<p class="text-[18px] leading-[1.5] text-[var(--color-muted)]">
					Numeric results from different datasets or populations are never merged silently.
					LitFoundry highlights methodological divergence alongside supporting quotes.
				</p>
				<ul class="space-y-3 pt-2 text-[15px] text-[var(--color-secondary)]">
					<li class="flex items-center gap-2.5">
						<Compass class="h-4 w-4 text-[var(--primary)]" strokeWidth={1.5} />
						Collection-scoped research gap exploration
					</li>
					<li class="flex items-center gap-2.5">
						<ShieldCheck class="h-4 w-4 text-[var(--primary)]" strokeWidth={1.5} />
						Distinguishes author-stated vs. inferred gaps
					</li>
					<li class="flex items-center gap-2.5">
						<Lock class="h-4 w-4 text-[var(--primary)]" strokeWidth={1.5} />
						Human accept, reject, and review states
					</li>
				</ul>
			</div>

			<div class="lf-interface-stage overflow-hidden">
				<div
					class="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3 text-[12px] text-[var(--color-muted)]"
				>
					<span class="font-medium text-[var(--foreground)]">Comparison Matrix</span>
					<span class="text-[11px]">Synthetic preview</span>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full min-w-[560px] border-collapse text-left text-[13px]">
						<thead>
							<tr class="border-b border-[var(--border)] text-[12px] text-[var(--color-muted)]">
								<th class="px-5 py-3 font-medium">Dimension</th>
								<th class="px-5 py-3 font-medium">Study A (2024)</th>
								<th class="px-5 py-3 font-medium">Study B (2025)</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-[var(--border)] text-[var(--color-secondary)]">
							<tr>
								<td class="px-5 py-4 font-medium text-[var(--foreground)]">Dataset</td>
								<td class="px-5 py-4">OpenMed-100 (English notes)</td>
								<td class="px-5 py-4">ClinicalSpan-200 (English notes)</td>
							</tr>
							<tr>
								<td class="px-5 py-4 font-medium text-[var(--foreground)]">Metric</td>
								<td class="px-5 py-4 font-mono-data">Accuracy: 0.88</td>
								<td class="px-5 py-4 font-mono-data">Macro-F1: 0.84</td>
							</tr>
							<tr>
								<td class="px-5 py-4 font-medium text-[var(--foreground)]">Comparability</td>
								<td colspan="2" class="px-5 py-4">
									<span
										class="inline-flex rounded-full bg-[var(--accent-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]"
									>
										Different experimental setting — metrics not directly equivalent
									</span>
								</td>
							</tr>
							<tr>
								<td class="px-5 py-4 font-medium text-[var(--foreground)]">Shared gap</td>
								<td colspan="2" class="px-5 py-4">
									Cross-lingual evaluation absent across the selected collection (author-stated
									limitation, PDF p. 2).
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</section>

	<!-- ================================================================
	     4. Unboxed Capability Trio (PRODUCT.md)
	     ================================================================ -->
	<section class="mx-auto max-w-[1360px] px-6 py-20 md:px-20 md:py-32">
		<div class="grid gap-10 md:grid-cols-3">
			<div class="space-y-4">
				<div
					class="flex h-40 items-center justify-center rounded-3xl border border-[var(--border)] bg-[var(--color-panel)]"
				>
					<Database class="h-9 w-9 text-[var(--foreground)] opacity-85" strokeWidth={1.35} />
				</div>
				<h3 class="text-[20px] font-medium leading-[1.35] text-[var(--foreground)]">
					Local-first ownership
				</h3>
				<p class="text-[16px] leading-[1.55] text-[var(--color-secondary)]">
					PDFs, extracted pages, structured profiles, notes, and evidence graphs stay in your
					browser's IndexedDB. No accounts or telemetry.
				</p>
			</div>

			<div class="space-y-4">
				<div
					class="flex h-40 items-center justify-center rounded-3xl border border-[var(--border)] bg-[var(--color-panel)]"
				>
					<ShieldCheck class="h-9 w-9 text-[var(--foreground)] opacity-85" strokeWidth={1.35} />
				</div>
				<h3 class="text-[20px] font-medium leading-[1.35] text-[var(--foreground)]">
					Your choice of AI runtime
				</h3>
				<p class="text-[16px] leading-[1.55] text-[var(--color-secondary)]">
					Run locally with Ollama or WebLLM (WebGPU), or bring your own key for Gemini, Groq,
					NVIDIA NIM, or OpenAI-compatible endpoints—kept in memory only.
				</p>
			</div>

			<div class="space-y-4">
				<div
					class="flex h-40 items-center justify-center rounded-3xl border border-[var(--border)] bg-[var(--color-panel)]"
				>
					<FileSearch class="h-9 w-9 text-[var(--foreground)] opacity-85" strokeWidth={1.35} />
				</div>
				<h3 class="text-[20px] font-medium leading-[1.35] text-[var(--foreground)]">
					Portable open formats
				</h3>
				<p class="text-[16px] leading-[1.55] text-[var(--color-secondary)]">
					Export and restore complete workspaces as ZIP, JSON, Markdown, CSV, or BibTeX with
					schema validation before overwriting local data.
				</p>
			</div>
		</div>
	</section>

	<!-- ================================================================
	     5. Illustrated Closing Invitation (PRODUCT.md Threshold)
	     ================================================================ -->
	<section class="mx-auto max-w-[1200px] px-6 pt-24 pb-32 md:pt-32 md:pb-48">
		<div class="grid items-center gap-12 md:grid-cols-[1.2fr_0.8fr] md:gap-16">
			<div class="space-y-6">
				<h2 class="lf-chapter-title">
					<span class="block">Begin your next</span>
					<span class="block">literature review</span>
				</h2>
				<p class="max-w-[460px] text-[19px] leading-[1.45] text-[var(--color-muted)]">
					Free, open-source under GNU GPL v3, and ready to install offline as a Progressive Web
					App.
				</p>
				<div class="flex flex-wrap items-center gap-4 pt-2">
					<a href={resolve('/workspace')} class="lf-capsule-primary">
						Open workspace
					</a>
					<a href={resolve('/about')} class="lf-capsule-ghost">
						Read architecture
						<ArrowRight class="h-4 w-4" />
					</a>
				</div>
			</div>

			<!-- Thin line-drawn threshold open-door illustration (PRODUCT.md) -->
			<div class="flex justify-center md:justify-end" aria-hidden="true">
				<svg
					viewBox="0 0 380 280"
					class="h-auto w-full max-w-[360px]"
					fill="none"
					xmlns="http://www.w3.org/2000/svg"
				>
					<defs>
						<linearGradient id="lf-door-light" x1="0" y1="0" x2="1" y2="0">
							<stop offset="0%" stop-color="rgba(255,255,255,0.14)" />
							<stop offset="100%" stop-color="rgba(255,255,255,0.01)" />
						</linearGradient>
					</defs>

					<!-- Opening light wedge -->
					<polygon points="150,48 228,48 228,232 150,232" fill="url(#lf-door-light)" />

					<!-- Outer doorframe -->
					<polyline
						points="146,232 146,44 232,44 232,232"
						stroke="currentColor"
						stroke-opacity="0.72"
						stroke-width="1.2"
					/>

					<!-- Perspective open door leaf -->
					<polygon
						points="150,48 206,66 206,246 150,232"
						fill="var(--color-canvas)"
						stroke="currentColor"
						stroke-opacity="0.9"
						stroke-width="1.2"
					/>
					<!-- Door handle -->
					<circle cx="195" cy="154" r="2.2" fill="currentColor" fill-opacity="0.85" />

					<!-- Horizontal ground line -->
					<line
						x1="28"
						y1="232"
						x2="352"
						y2="232"
						stroke="currentColor"
						stroke-opacity="0.35"
						stroke-width="1"
					/>

					<!-- Distant points of light through the threshold -->
					<circle cx="218" cy="96" r="1.5" fill="currentColor" fill-opacity="0.75" />
					<circle cx="223" cy="128" r="1.2" fill="currentColor" fill-opacity="0.55" />
					<circle cx="216" cy="176" r="1.2" fill="currentColor" fill-opacity="0.45" />
					<path
						d="M276 82 L277.5 88 L283.5 89.5 L277.5 91 L276 97 L274.5 91 L268.5 89.5 L274.5 88 Z"
						fill="currentColor"
						fill-opacity="0.65"
					/>
				</svg>
			</div>
		</div>
	</section>
</main>

<AppFooter />
