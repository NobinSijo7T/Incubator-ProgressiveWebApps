<script lang="ts">
	import { synthesizeProjectWithProvider } from '$lib/analysis/pipeline';
	import { exportComparisonCsv } from '$lib/export/exporter';
	import { getProviderManager } from '$lib/models/provider-manager';
	import { appState } from '$lib/stores/app-state.svelte';
import { getProjectReadiness } from '$lib/workflow/readiness-engine';
	import type {
		EvidenceReference,
		ExtractedField,
		PaperAnalysis,
		PaperProfileRecord,
		PaperRecord,
		SynthesisRelationship
	} from '$lib/types/domain';
	import {
		AlertTriangle,
		ArrowLeft,
		ArrowRight,
		Download,
		GitCompare,
		Square
	} from '@lucide/svelte';

	interface Props {
		projectId: string;
		papers: PaperRecord[];
		profiles: PaperProfileRecord[];
		synthesis: SynthesisRelationship[];
		onChanged: () => Promise<void>;
	}

	let { projectId, papers, profiles, synthesis, onChanged }: Props = $props();

	interface ColumnDef {
		id: string;
		label: string;
		fieldKey?: keyof PaperAnalysis;
	}

	const ALL_COLUMNS: ColumnDef[] = [
		{ id: 'paper', label: 'Paper' },
		{ id: 'year', label: 'Year' },
		{ id: 'objective', label: 'Research Objective', fieldKey: 'objective' },
		{ id: 'methodology', label: 'Methodology', fieldKey: 'methodology' },
		{ id: 'models', label: 'Model', fieldKey: 'models' },
		{ id: 'datasets', label: 'Dataset', fieldKey: 'datasets' },
		{ id: 'population', label: 'Population', fieldKey: 'studyPopulation' },
		{ id: 'metrics', label: 'Evaluation Metrics', fieldKey: 'evaluationMetrics' },
		{ id: 'results', label: 'Quantitative Results', fieldKey: 'quantitativeResults' },
		{ id: 'findings', label: 'Key Findings', fieldKey: 'qualitativeFindings' },
		{ id: 'limitations', label: 'Limitations', fieldKey: 'limitations' },
		{ id: 'futureWork', label: 'Future Work', fieldKey: 'futureWork' }
	];

	let activeColumnIds = $state<string[]>([
		'paper',
		'year',
		'objective',
		'methodology',
		'models',
		'datasets',
		'population',
		'metrics',
		'findings',
		'limitations',
		'futureWork'
	]);
	let filterText = $state('');
	let expandedCells = $state<Record<string, boolean>>({});
	let isSynthesizing = $state(false);
	let synthesisError = $state<string | null>(null);
	let synthesisTopic = $state('');
	let abortController = $state<AbortController | null>(null);
	let inspectedEvidence = $state<{ paperTitle: string; evidence: EvidenceReference[] } | null>(null);
	let comparisonMode = $state<'complete' | 'partial'>('complete');

	const visibleColumns = $derived(
		activeColumnIds
			.map((id) => ALL_COLUMNS.find((c) => c.id === id))
			.filter((c): c is ColumnDef => Boolean(c))
	);

	const analyzedPapers = $derived(papers.filter((paper) => profiles.some((profile) => profile.paperId === paper.id)));
	const omittedPapers = $derived(papers.filter((paper) => !profiles.some((profile) => profile.paperId === paper.id)));
	const comparisonReadiness = $derived(
		getProjectReadiness({ projectExists: true, papers, profiles, evidence: [], gaps: [] }).comparison
	);
	const comparisonPapers = $derived(comparisonMode === 'partial' ? analyzedPapers : analyzedPapers);
	const filteredPapers = $derived.by(() => {
		const q = filterText.trim().toLowerCase();
		if (!q) return comparisonPapers;
		return comparisonPapers.filter(
			(p) =>
				p.title.toLowerCase().includes(q) ||
				p.authors.some((a) => a.toLowerCase().includes(q)) ||
				String(p.year ?? '').includes(q)
		);
	});
	const matrixRows = $derived(
		filteredPapers.map((paper) => ({
			paper,
			cells: visibleColumns.map((col) => {
				const cell = getFieldCell(paper, col);
				const cellKey = `${paper.id}_${col.id}`;
				const isLong = cell.text.length > 140;
				const isExpanded = Boolean(expandedCells[cellKey]);
				return { col, cell, cellKey, isLong, isExpanded };
			})
		}))
	);

	const hasMixedExperimentalSettings = $derived.by(() => {
		const datasetSets = new Set<string>();
		const metricSets = new Set<string>();
		for (const prof of profiles) {
			const ds = (prof.analysisJSON.datasets.value ?? []).join(',').toLowerCase();
			const m = (prof.analysisJSON.evaluationMetrics.value ?? []).join(',').toLowerCase();
			if (ds) datasetSets.add(ds);
			if (m) metricSets.add(m);
		}
		return datasetSets.size > 1 || metricSets.size > 1;
	});

	function toggleColumn(colId: string) {
		if (colId === 'paper') return;
		if (activeColumnIds.includes(colId)) {
			activeColumnIds = activeColumnIds.filter((id) => id !== colId);
		} else {
			activeColumnIds = [...activeColumnIds, colId];
		}
	}

	function moveColumn(colId: string, dir: -1 | 1) {
		const idx = activeColumnIds.indexOf(colId);
		if (idx < 0) return;
		const target = idx + dir;
		if (target < 0 || target >= activeColumnIds.length) return;
		const next = [...activeColumnIds];
		const [item] = next.splice(idx, 1);
		next.splice(target, 0, item!);
		activeColumnIds = next;
	}

	function getFieldCell(paper: PaperRecord, col: ColumnDef): {
		text: string;
		evidence: EvidenceReference[];
		status?: string;
	} {
		if (col.id === 'paper') return { text: paper.title, evidence: [] };
		if (col.id === 'year') return { text: paper.year?.toString() ?? 'n.d.', evidence: [] };
		const prof = profiles.find((p) => p.paperId === paper.id);
		if (!prof || !col.fieldKey) return { text: 'Not analyzed', evidence: [] };
		const field = prof.analysisJSON[col.fieldKey] as ExtractedField<string | string[]>;
		if (field.value === null) return { text: 'Not reported', evidence: field.evidence, status: field.status };
		const formatted = Array.isArray(field.value) ? field.value.join('; ') : field.value;
		return { text: formatted || 'Not reported', evidence: field.evidence, status: field.status };
	}

	function downloadCsv() {
		const csv = exportComparisonCsv(filteredPapers, profiles);
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'litfoundry-comparison-matrix.csv';
		a.click();
		URL.revokeObjectURL(url);
	}

	async function runSynthesis() {
		synthesisError = null;
		const pm = getProviderManager();
		if (!appState.activeModelId) {
			synthesisError = 'Select an AI provider and model in Settings before running synthesis.';
			return;
		}
		isSynthesizing = true;
		const controller = new AbortController();
		abortController = controller;
		try {
			await synthesizeProjectWithProvider({
				projectId,
				providerManager: pm,
				providerId: appState.activeProviderId,
				model: appState.activeModelId,
				topicQuery: synthesisTopic,
				signal: controller.signal
			});
			await onChanged();
		} catch (err) {
			synthesisError = err instanceof Error ? err.message : 'Cross-paper synthesis failed.';
		} finally {
			isSynthesizing = false;
			abortController = null;
		}
	}
</script>

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
		<div>
			<h2 class="font-editorial text-2xl font-semibold">Comparison Matrix & Synthesis</h2>
			<p class="mt-1 text-sm text-[var(--muted)]">
				Compare methodologies, datasets, populations, metrics, and limitations across papers with
				traceable source citations.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				onclick={downloadCsv}
				disabled={filteredPapers.length === 0}
				class="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium hover:border-[var(--primary)] disabled:opacity-50"
			>
				<Download class="h-4 w-4" />
				Export CSV
			</button>
		</div>
	</div>

	{#if comparisonReadiness.status !== 'ready' || omittedPapers.length > 0}
		<div class="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-subtle)] p-4 text-sm">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h3 class="font-semibold">Comparison readiness</h3>
					<p class="mt-1 text-xs text-[var(--muted)]">
						{papers.length} selected paper{papers.length === 1 ? '' : 's'}: {analyzedPapers.length} analysed, {omittedPapers.length} awaiting analysis.
					</p>
					{#if omittedPapers.length > 0}
						<p class="mt-1 text-xs text-[var(--foreground)]">
							Incomplete papers are excluded from this matrix: {omittedPapers.map((paper) => paper.title).join('; ')}.
						</p>
					{/if}
				</div>
				<div class="flex gap-2 text-xs">
					<button
						type="button"
						onclick={() => (comparisonMode = 'complete')}
						class={`rounded border px-2.5 py-1.5 ${comparisonMode === 'complete' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'}`}
					>
						Complete comparison
					</button>
					<button
						type="button"
						disabled={analyzedPapers.length < 2}
						onclick={() => (comparisonMode = 'partial')}
						class={`rounded border px-2.5 py-1.5 disabled:opacity-40 ${comparisonMode === 'partial' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'}`}
					>
						Partial comparison
					</button>
				</div>
			</div>
			{#if analyzedPapers.length < 2}
				<p class="mt-2 text-xs font-medium text-[var(--danger)]">Analyse at least two papers before comparing them.</p>
			{/if}
		</div>
	{/if}

	{#if hasMixedExperimentalSettings}
		<div class="flex items-start gap-2.5 rounded-md border border-[var(--accent)]/50 bg-[var(--accent-subtle)] p-3 text-xs text-[var(--foreground)]">
			<AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
			<div>
				<strong>Experimental Context Notice:</strong> Analyzed papers in this collection report
				different datasets or evaluation metrics. Do not treat numeric scores across distinct setups as
				directly comparable without inspecting the experimental settings.
			</div>
		</div>
	{/if}

	<!-- Column Controls & Filter -->
	<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<input
				type="search"
				bind:value={filterText}
				placeholder="Filter papers in matrix..."
				aria-label="Filter comparison matrix papers"
				class="w-full max-w-xs rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm"
			/>
			<span class="text-xs text-[var(--muted)]">
				Showing {filteredPapers.length} paper(s) · {visibleColumns.length} column(s)
			</span>
		</div>

		<div class="flex flex-wrap items-center gap-1.5 text-xs">
			<span class="mr-1 font-medium text-[var(--muted)]">Columns:</span>
			{#each ALL_COLUMNS as col (col.id)}
				<div class="inline-flex items-center rounded border border-[var(--border)] bg-[var(--background)]">
					<button
						type="button"
						onclick={() => toggleColumn(col.id)}
						class={`px-2 py-1 ${activeColumnIds.includes(col.id) ? 'font-medium text-[var(--primary)]' : 'text-[var(--muted)]'}`}
					>
						{activeColumnIds.includes(col.id) ? '✓ ' : '+ '}{col.label}
					</button>
					{#if activeColumnIds.includes(col.id) && col.id !== 'paper'}
						<button
							type="button"
							onclick={() => moveColumn(col.id, -1)}
							aria-label={`Move ${col.label} left`}
							class="border-l border-[var(--border)] px-1 py-1 text-[var(--muted)] hover:text-[var(--foreground)]"
						>
							<ArrowLeft class="h-3 w-3" />
						</button>
						<button
							type="button"
							onclick={() => moveColumn(col.id, 1)}
							aria-label={`Move ${col.label} right`}
							class="border-l border-[var(--border)] px-1 py-1 text-[var(--muted)] hover:text-[var(--foreground)]"
						>
							<ArrowRight class="h-3 w-3" />
						</button>
					{/if}
				</div>
			{/each}
		</div>
	</div>

	<!-- Comparison Table -->
	{#if filteredPapers.length === 0}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
			No papers to compare yet.
		</div>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
			<table class="min-w-full border-collapse text-left text-xs">
				<thead class="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)]">
					<tr>
						{#each visibleColumns as col (col.id)}
							<th class="px-3.5 py-2.5 font-semibold whitespace-nowrap">{col.label}</th>
						{/each}
					</tr>
				</thead>
				<tbody class="divide-y divide-[var(--border)] align-top">
					{#each matrixRows as row (row.paper.id)}
						<tr class="hover:bg-[var(--background)]/60">
							{#each row.cells as c (c.cellKey)}
								<td class="max-w-[260px] px-3.5 py-3">
									<div class="space-y-1.5">
										<p class={c.col.id === 'paper' ? 'font-medium text-[var(--foreground)]' : 'text-[var(--foreground)]'}>
											{c.isLong && !c.isExpanded ? `${c.cell.text.slice(0, 140)}…` : c.cell.text}
										</p>
										<div class="flex flex-wrap items-center gap-2">
											{#if c.isLong}
												<button
													type="button"
													onclick={() =>
														(expandedCells = { ...expandedCells, [c.cellKey]: !c.isExpanded })}
													class="text-[11px] font-medium text-[var(--primary)] hover:underline"
												>
													{c.isExpanded ? 'Collapse' : 'Expand'}
												</button>
											{/if}
											{#if c.cell.evidence.length > 0}
												<button
													type="button"
													onclick={() =>
														(inspectedEvidence = {
															paperTitle: row.paper.title,
															evidence: c.cell.evidence
														})}
													class="rounded bg-[var(--secondary)] px-1.5 py-0.5 font-mono-data text-[10px] text-[var(--primary)] hover:underline"
												>
													{c.cell.evidence.length} source{c.cell.evidence.length === 1 ? '' : 's'}
												</button>
											{/if}
										</div>
									</div>
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	{#if inspectedEvidence}
		<div class="rounded-lg border border-[var(--primary)]/40 bg-[var(--surface)] p-4 space-y-2.5">
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold">Source Evidence · {inspectedEvidence.paperTitle}</h3>
				<button
					type="button"
					onclick={() => (inspectedEvidence = null)}
					class="text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
				>
					Close
				</button>
			</div>
			{#each inspectedEvidence.evidence as ev (ev.id)}
				<div class="rounded border border-[var(--border)] bg-[var(--background)] p-2.5 text-xs space-y-1">
					<div class="flex items-center justify-between">
						<span class="font-mono-data font-medium">
							{ev.verificationStatus.toUpperCase()} · PDF p.{ev.pageNumber}
						</span>
						<button
							type="button"
							onclick={() => appState.openEvidenceInReader(ev.paperId, ev.pageNumber, ev.quote)}
							class="text-[var(--primary)] hover:underline"
						>
							Open in Reader
						</button>
					</div>
					<p class="italic text-[var(--foreground)]">“{ev.quote}”</p>
				</div>
			{/each}
		</div>
	{/if}

	<!-- Stage C & D: Cross-Paper Agreement & Contradiction Synthesis -->
	<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h3 class="font-editorial text-lg font-semibold">Cross-Paper Agreement & Contradiction Analysis</h3>
				<p class="text-xs text-[var(--muted)]">
					Identifies agreements, contradictions, methodological differences, and experimental setting
					differences across analyzed papers.
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-2">
				<input
					type="text"
					bind:value={synthesisTopic}
					placeholder="Optional topic focus (e.g. F1, generalization)..."
					class="rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs"
				/>
				{#if isSynthesizing}
					<button
						type="button"
						onclick={() => abortController?.abort()}
						class="inline-flex items-center gap-1.5 rounded bg-[var(--danger-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--danger)]"
					>
						<Square class="h-3.5 w-3.5" /> Cancel
					</button>
				{:else}
					<button
						type="button"
						disabled={profiles.length < 2}
						onclick={runSynthesis}
						class="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--primary-foreground)] disabled:opacity-50"
					>
						<GitCompare class="h-3.5 w-3.5" />
						Synthesize Papers
					</button>
				{/if}
			</div>
		</div>

		{#if synthesisError}
			<p class="text-xs text-[var(--danger)]">{synthesisError}</p>
		{/if}

		{#if synthesis.length === 0}
			<p class="text-xs text-[var(--muted)]">
				Analyze at least two papers first, then click <strong>Synthesize Papers</strong> to identify
				documented agreements and divergences.
			</p>
		{:else}
			<div class="space-y-3">
				{#each synthesis as item (item.id)}
					<div class="rounded border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2 text-xs">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<strong class="text-sm text-[var(--foreground)]">{item.topic}</strong>
							<span class="rounded bg-[var(--secondary)] px-2 py-0.5 font-mono-data text-[var(--primary)]">
								{item.classification.replace(/_/g, ' ')}
							</span>
						</div>
						<p class="text-[var(--foreground)]">{item.reason}</p>
						{#if item.experimentalContextDiffs.length > 0}
							<p class="text-[var(--muted)]">
								<strong>Experimental Differences:</strong> {item.experimentalContextDiffs.join('; ')}
							</p>
						{/if}
						{#if item.evidenceRefs.length > 0}
							<div class="space-y-1 pt-1">
								{#each item.evidenceRefs as ref, rIdx (rIdx)}
									<div class="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
										<span class="italic">“{ref.quote}”</span>
										<button
											type="button"
											onclick={() => appState.openEvidenceInReader(ref.paperId, ref.pageNumber, ref.quote)}
											class="font-mono-data text-[11px] text-[var(--primary)] hover:underline"
										>
											[{ref.verificationStatus}] PDF p.{ref.pageNumber}
										</button>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>
</div>
