<script lang="ts">
	import { analyzePaperWithProvider } from '$lib/analysis/pipeline';
	import EvidenceBadge from '$lib/components/EvidenceBadge.svelte';
	import ProviderLogo from '$lib/components/ProviderLogo.svelte';
	import { getDatabase } from '$lib/db/database';
	import { getProviderManager } from '$lib/models/provider-manager';
	import type { ModelInfo } from '$lib/models/types';
	import { appState } from '$lib/stores/app-state.svelte';
	import type {
		AnalysisRunRecord,
		EvidenceReference,
		ExtractedField,
		PaperAnalysis,
		PaperProfileRecord,
		PaperRecord
	} from '$lib/types/domain';
	import { Check, Play, RefreshCw, ShieldAlert, Square, Trash2, X } from '@lucide/svelte';
	import { untrack } from 'svelte';

	interface Props {
		papers: PaperRecord[];
		profiles: PaperProfileRecord[];
		runs: AnalysisRunRecord[];
		onChanged: () => Promise<void>;
	}

	let { papers, profiles, runs, onChanged }: Props = $props();

	let selectedPaperId = $state<string>('');
	let isAnalyzing = $state(false);
	let analysisError = $state<string | null>(null);
	let statusMessage = $state<string | null>(null);
	let abortController = $state<AbortController | null>(null);
	let showCloudConfirm = $state(false);
	let availableModels = $state<ModelInfo[]>([]);
	let loadingModels = $state(false);
	let modelRequestSeq = 0;

	const providerList = $derived.by(() => getProviderManager().registry.list());

	async function loadModelsForProvider(providerId: string, preserveCurrent = true) {
		const seq = ++modelRequestSeq;
		loadingModels = true;
		try {
			const provider = getProviderManager().registry.get(providerId);
			const models = provider ? await provider.listModels().catch(() => []) : [];
			if (seq !== modelRequestSeq) return;
			availableModels = models;
			if (models.length > 0) {
				const stillValid = preserveCurrent && models.some((m) => m.id === appState.activeModelId);
				if (!stillValid) {
					await appState.updateProviderSelection(providerId, models[0]!.id);
				}
			}
		} finally {
			if (seq === modelRequestSeq) {
				loadingModels = false;
			}
		}
	}

	async function handleProviderChange(providerId: string) {
		analysisError = null;
		await appState.updateProviderSelection(providerId, '');
		await loadModelsForProvider(providerId, false);
	}

	async function handleModelChange(modelId: string) {
		analysisError = null;
		await appState.updateProviderSelection(appState.activeProviderId, modelId);
	}

	$effect(() => {
		const providerId = appState.activeProviderId;
		untrack(() => {
			void loadModelsForProvider(providerId, true);
		});
	});

	$effect(() => {
		if (!selectedPaperId && papers[0]) {
			selectedPaperId = papers[0].id;
		} else if (selectedPaperId && !papers.some((p) => p.id === selectedPaperId)) {
			selectedPaperId = papers[0]?.id ?? '';
		}
	});

	const selectedPaper = $derived(papers.find((p) => p.id === selectedPaperId) ?? null);
	const selectedProfile = $derived(
		profiles.find((pr) => pr.paperId === selectedPaperId) ?? null
	);
	const fieldEntries = $derived.by(() => {
		if (!selectedProfile) return [];
		return fieldDefinitions.map((def) => ({
			...def,
			field: selectedProfile.analysisJSON[def.key] as ExtractedField<string | string[]>
		}));
	});

	const activeProvider = $derived.by(() => {
		const pm = getProviderManager();
		return pm.registry.get(appState.activeProviderId);
	});

	const fieldDefinitions: Array<{ key: keyof PaperAnalysis; label: string }> = [
		{ key: 'objective', label: '1. Research Objective' },
		{ key: 'problemStatement', label: '2. Problem Statement' },
		{ key: 'researchQuestions', label: '3. Research Questions' },
		{ key: 'hypothesis', label: '4. Hypothesis' },
		{ key: 'methodology', label: '5. Methodology' },
		{ key: 'models', label: '6. Models & Algorithms' },
		{ key: 'datasets', label: '7. Datasets' },
		{ key: 'datasetSize', label: '8. Dataset Size' },
		{ key: 'studyPopulation', label: '9. Study Population' },
		{ key: 'evaluationMetrics', label: '10. Evaluation Metrics' },
		{ key: 'baselines', label: '11. Baselines' },
		{ key: 'quantitativeResults', label: '12. Quantitative Results' },
		{ key: 'qualitativeFindings', label: '13. Qualitative Findings' },
		{ key: 'limitations', label: '14. Limitations' },
		{ key: 'futureWork', label: '15. Future Work' },
		{ key: 'contributions', label: '16. Contributions' },
		{ key: 'reproducibility', label: '17. Reproducibility Information' }
	];

	function triggerRunAnalysis(runAll: boolean) {
		analysisError = null;
		if (activeProvider?.requiresNetwork && !appState.cloudDisclosureAccepted) {
			showCloudConfirm = true;
			return;
		}
		void executeAnalysis(runAll);
	}

	async function executeAnalysis(runAll: boolean) {
		showCloudConfirm = false;
		const pm = getProviderManager();
		if (!appState.activeModelId) {
			analysisError = 'No model selected. Open Settings to configure and select a model first.';
			return;
		}

		const targets = runAll
			? papers.filter((p) => p.pageCount > 0 && !profiles.some((pr) => pr.paperId === p.id))
			: selectedPaper
				? [selectedPaper]
				: [];

		if (targets.length === 0) {
			analysisError = 'No eligible papers with extracted text selected.';
			return;
		}

		isAnalyzing = true;
		const controller = new AbortController();
		abortController = controller;

		try {
			for (let i = 0; i < targets.length; i++) {
				const target = targets[i]!;
				if (controller.signal.aborted) break;
				statusMessage = `Analyzing (${i + 1}/${targets.length}): ${target.title}`;
				await analyzePaperWithProvider({
					paperId: target.id,
					providerManager: pm,
					providerId: appState.activeProviderId,
					model: appState.activeModelId,
					signal: controller.signal
				});
			}
			statusMessage = 'Analysis completed and evidence independently checked.';
			await onChanged();
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				analysisError = 'Analysis cancelled.';
			} else {
				analysisError = err instanceof Error ? err.message : 'Paper analysis failed.';
			}
			await onChanged();
		} finally {
			isAnalyzing = false;
			abortController = null;
		}
	}

	async function manuallySetEvidenceStatus(
		fieldKey: keyof PaperAnalysis,
		evidenceId: string,
		newStatus: EvidenceReference['verificationStatus']
	) {
		if (!selectedProfile) return;
		const db = getDatabase();
		const rawProfile = $state.snapshot(selectedProfile);
		const updatedAnalysis = structuredClone(rawProfile.analysisJSON);
		const field = updatedAnalysis[fieldKey] as ExtractedField<string | string[]>;
		field.evidence = field.evidence.map((ev) =>
			ev.id === evidenceId
				? {
						...ev,
						verificationStatus: newStatus,
						verificationMessage:
							newStatus === 'verified'
								? 'Manually verified by researcher.'
								: 'Manually rejected by researcher.'
					}
				: ev
		);
		field.status = field.evidence.every((e) => e.verificationStatus === 'verified')
			? 'supported'
			: field.evidence.some((e) => e.verificationStatus === 'verified')
				? 'partially_supported'
				: 'needs_review';

		await db.paperProfiles.put({
			...rawProfile,
			analysisJSON: updatedAnalysis
		});
		await db.evidence.update(evidenceId, {
			verificationStatus: newStatus,
			verificationMessage:
				newStatus === 'verified'
					? 'Manually verified by researcher.'
					: 'Manually rejected by researcher.'
		});
		await onChanged();
	}
	async function clearAnalysisRuns() {
		if (runs.length === 0) return;
		const db = getDatabase();
		await db.analysisRuns.bulkDelete(runs.map((r) => r.id));
		await onChanged();
	}

	async function deleteNoteRunSafe(runId: string) {
		await getDatabase().analysisRuns.delete(runId);
		await onChanged();
	}
</script>

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
		<div>
			<h2 class="font-editorial text-2xl font-semibold">Structured Paper Analysis</h2>
			<p class="mt-1 text-sm text-[var(--muted)]">
				Extracts 17 structured research dimensions per paper. Every quotation is independently checked
				against stored PDF page text before display.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<select
				bind:value={selectedPaperId}
				aria-label="Select paper for analysis"
				class="max-w-xs truncate rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
			>
				{#each papers as p (p.id)}
					<option value={p.id}>{p.title}</option>
				{/each}
			</select>

			{#if isAnalyzing}
				<button
					type="button"
					onclick={() => abortController?.abort()}
					class="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger)] bg-[var(--danger-subtle)] px-3.5 py-2 text-sm font-medium text-[var(--danger)]"
				>
					<Square class="h-4 w-4" />
					Cancel Analysis
				</button>
			{:else}
				<button
					type="button"
					disabled={!selectedPaper || selectedPaper.pageCount === 0}
					onclick={() => triggerRunAnalysis(false)}
					class="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-sm font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
				>
					<Play class="h-4 w-4" />
					Analyze Selected
				</button>
				<button
					type="button"
					disabled={papers.length === 0}
					onclick={() => triggerRunAnalysis(true)}
					class="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium hover:border-[var(--primary)] disabled:opacity-50"
				>
					Analyze Pending
				</button>
			{/if}
		</div>
	</div>

	<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs">
		<div class="flex flex-wrap items-center gap-3">
			<div class="flex items-center gap-2">
				<ProviderLogo providerId={appState.activeProviderId} class="h-6 w-6 shrink-0" />
				<label class="sr-only" for="analysis-provider-select">AI provider</label>
				<select
					id="analysis-provider-select"
					value={appState.activeProviderId}
					onchange={(e) => handleProviderChange(e.currentTarget.value)}
					class="rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)]"
				>
					{#each providerList as p (p.id)}
						<option value={p.id}>{p.label}</option>
					{/each}
				</select>
			</div>

			<span class="hidden h-5 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true"></span>

			<div class="flex items-center gap-2">
				<span class="text-[var(--muted)]">Model:</span>
				{#if availableModels.length > 0}
					<label class="sr-only" for="analysis-model-select">AI model</label>
					<select
						id="analysis-model-select"
						value={appState.activeModelId}
						onchange={(e) => handleModelChange(e.currentTarget.value)}
						class="max-w-[260px] truncate rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data text-xs text-[var(--foreground)]"
					>
						{#each availableModels as m (m.id)}
							<option value={m.id}>{m.label}</option>
						{/each}
					</select>
				{:else}
					<input
						type="text"
						value={appState.activeModelId}
						onchange={(e) => handleModelChange(e.currentTarget.value)}
						placeholder="Enter model name..."
						aria-label="AI model"
						class="w-48 rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data text-xs text-[var(--foreground)]"
					/>
				{/if}

				<button
					type="button"
					disabled={loadingModels}
					onclick={() => loadModelsForProvider(appState.activeProviderId, true)}
					title="Refresh available models"
					aria-label="Refresh available models"
					class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--foreground)] disabled:opacity-40"
				>
					<RefreshCw class={`h-3.5 w-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
				</button>
			</div>
		</div>

		<button
			type="button"
			onclick={() => (appState.activeTab = 'settings')}
			class="font-medium text-[var(--primary)] hover:underline"
		>
			API Keys / Settings
		</button>
	</div>

	{#if showCloudConfirm}
		<div class="rounded-lg border border-[var(--accent)] bg-[var(--accent-subtle)] p-4 text-sm space-y-3">
			<div class="flex items-start gap-2">
				<ShieldAlert class="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
				<div class="space-y-1">
					<p class="font-semibold text-[var(--foreground)]">Cloud AI Data Disclosure</p>
					<p class="text-xs text-[var(--muted)]">
						You selected a cloud BYOK provider ({activeProvider?.label}). Running this analysis will
						send bounded passages from your paper directly from your browser to that provider's API.
						Your API key remains in session memory only.
					</p>
				</div>
			</div>
			<div class="flex gap-2">
				<button
					type="button"
					onclick={() => {
						appState.cloudDisclosureAccepted = true;
						void executeAnalysis(false);
					}}
					class="rounded bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)]"
				>
					I Understand — Proceed with Cloud Analysis
				</button>
				<button
					type="button"
					onclick={() => (showCloudConfirm = false)}
					class="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
				>
					Cancel
				</button>
			</div>
		</div>
	{/if}

	{#if statusMessage && isAnalyzing}
		<p class="text-sm font-medium text-[var(--primary)]">{statusMessage}</p>
	{/if}
	{#if analysisError}
		<div class="rounded-md border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-3 text-sm text-[var(--danger)]">
			{analysisError}
		</div>
	{/if}

	{#if selectedProfile}
		<div class="space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
				<span>
					Analyzed by <strong>{selectedProfile.provider}</strong> ({selectedProfile.model}) · Schema v{selectedProfile.schemaVersion}
				</span>
				<span>{new Date(selectedProfile.createdAt).toLocaleString()}</span>
			</div>

			<div class="space-y-4">
				{#each fieldEntries as entry (entry.key)}
					<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<h3 class="text-sm font-semibold text-[var(--foreground)]">{entry.label}</h3>
							<span class="rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-mono-data text-[var(--muted)]">
								{entry.field.status}
							</span>
						</div>

						{#if entry.field.value === null}
							<p class="text-sm italic text-[var(--muted)]">Not reported in extracted passages.</p>
						{:else if Array.isArray(entry.field.value)}
							<ul class="list-disc space-y-1 pl-5 text-sm text-[var(--foreground)]">
								{#each entry.field.value as item, idx (idx)}
									<li>{item}</li>
								{/each}
							</ul>
						{:else}
							<p class="text-sm leading-relaxed text-[var(--foreground)]">{entry.field.value}</p>
						{/if}

						{#if entry.field.evidence.length > 0}
							<div class="space-y-2 pt-1">
								{#each entry.field.evidence as ev (ev.id)}
									<div class="space-y-1">
										<EvidenceBadge
											evidence={ev}
											paperTitle={selectedPaper?.title}
											onOpenInReader={(pid, page, quote) =>
												appState.openEvidenceInReader(pid, page, quote)}
										/>
										{#if ev.verificationStatus !== 'verified'}
											<div class="flex items-center gap-2 pl-1 text-[11px]">
												<span class="text-[var(--muted)]">Researcher override:</span>
												<button
													type="button"
													onclick={() => manuallySetEvidenceStatus(entry.key, ev.id, 'verified')}
													class="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 text-[var(--success)] hover:border-[var(--success)]"
												>
													<Check class="h-3 w-3" /> Mark Verified
												</button>
												<button
													type="button"
													onclick={() => manuallySetEvidenceStatus(entry.key, ev.id, 'rejected')}
													class="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 text-[var(--danger)] hover:border-[var(--danger)]"
												>
													<X class="h-3 w-3" /> Reject
												</button>
											</div>
										{/if}
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	{:else}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
			No structured profile saved for the selected paper yet. Configure an AI provider in Settings and
			click <strong>Analyze Selected</strong>.
		</div>
	{/if}

	{#if runs.length > 0}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
			<div class="flex items-center justify-between gap-2">
				<h3 class="text-sm font-semibold">Recent Analysis Runs</h3>
				<button
					type="button"
					onclick={clearAnalysisRuns}
					title="Clear all recent analysis runs"
					aria-label="Clear all recent analysis runs"
					class="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)] transition-colors hover:border-[var(--danger)] hover:bg-[var(--danger-subtle)] hover:text-[var(--danger)]"
				>
					<Trash2 class="h-3.5 w-3.5" />
					<span>Clear</span>
				</button>
			</div>
			<div class="divide-y divide-[var(--border)] text-xs">
				{#each runs.slice(0, 8) as run (run.id)}
					<div class="flex flex-wrap items-center justify-between gap-2 py-2">
						<div>
							<span class="font-mono-data font-medium">{run.stage}</span> · {run.provider} ({run.model})
							{#if run.error}
								<span class="ml-2 text-[var(--danger)]">— {run.error}</span>
							{/if}
						</div>
						<div class="flex items-center gap-3 font-mono-data text-[var(--muted)]">
							{#if run.usage?.totalTokens}
								<span>{run.usage.totalTokens} tokens</span>
							{/if}
							<span>{run.status}</span>
							<button
								type="button"
								onclick={() => deleteNoteRunSafe(run.id)}
								title="Remove this run log"
								aria-label="Remove this analysis run"
								class="rounded p-0.5 text-[var(--muted)] hover:text-[var(--danger)]"
							>
								<Trash2 class="h-3.5 w-3.5" />
							</button>
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/if}
</div>
