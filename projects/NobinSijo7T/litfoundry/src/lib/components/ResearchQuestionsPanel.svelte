<script lang="ts">
	import { rebuildAndSaveProjectGraph } from '$lib/analysis/pipeline';
	import ProviderLogo from '$lib/components/ProviderLogo.svelte';
	import { getDatabase } from '$lib/db/database';
	import {
		discoverCitationPapers,
		type CitationDiscoveryResult
	} from '$lib/metadata/citations';
	import { updateProject } from '$lib/db/repositories';
	import {
		OBJECTIVES_QUESTIONS_SYSTEM_PROMPT,
		buildObjectivesQuestionsUserPrompt
	} from '$lib/models/prompts/research-prompts';
	import { getProviderManager } from '$lib/models/provider-manager';
	import type { ModelInfo } from '$lib/models/types';
	import {
		rawObjectivesAndQuestionsOutputSchema,
		type RawObjectivesAndQuestionsOutput
	} from '$lib/schemas/analysis';
	import { appState } from '$lib/stores/app-state.svelte';
	import type {
		PaperProfileRecord,
		PaperRecord,
		ResearchGapRecord,
		ResearchProject,
		ResearchQuestionRecord
	} from '$lib/types/domain';
	import { createId, nowIso } from '$lib/utils/id';
	import {
		Check,
		Download,
		ExternalLink,
		Plus,
		RefreshCw,
		ShieldAlert,
		Sparkles,
		Square,
		Target,
		Trash2,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';

	interface Props {
		projectId: string;
		project?: ResearchProject | null;
		papers: PaperRecord[];
		profiles?: PaperProfileRecord[];
		gaps: ResearchGapRecord[];
		questions: ResearchQuestionRecord[];
		onChanged: () => Promise<void>;
		standalone?: boolean;
	}

	let {
		projectId,
		project = null,
		papers,
		profiles = [],
		gaps,
		questions,
		onChanged,
		standalone = false
	}: Props = $props();

	let newObjective = $state('');
	let newQuestion = $state('');
	let newRationale = $state('');
	let selectedGapId = $state('');
	let selectedPaperId = $state('');
	let citationResult = $state<CitationDiscoveryResult | null>(null);
	let citationLoading = $state(false);
	let citationError = $state<string | null>(null);

	// AI formulation state
	let aiFocusTopic = $state('');
	let isGenerating = $state(false);
	let aiError = $state<string | null>(null);
	let aiStatus = $state<string | null>(null);
	let aiAbort = $state<AbortController | null>(null);
	let showCloudConfirm = $state(false);
	let proposedObjectives = $state<RawObjectivesAndQuestionsOutput['objectives']>([]);
	let proposedQuestions = $state<RawObjectivesAndQuestionsOutput['questions']>([]);

	// Inline model selector state
	let availableModels = $state<ModelInfo[]>([]);
	let loadingModels = $state(false);
	let modelRequestSeq = 0;

	const providerList = $derived.by(() => getProviderManager().registry.list());
	const activeProvider = $derived.by(() =>
		getProviderManager().registry.get(appState.activeProviderId)
	);
	const savedObjectives = $derived(project?.objectives ?? []);
	const uploadedPapers = $derived(
		papers.filter((paper) => paper.importStatus === 'ready' || paper.importStatus === 'scanned_warning')
	);
	const selectedPaper = $derived(uploadedPapers.find((paper) => paper.id === selectedPaperId) ?? null);
	const selectedProfile = $derived(
		selectedPaper ? profiles.find((profile) => profile.paperId === selectedPaper.id) ?? null : null
	);
	const formulationPapers = $derived(selectedPaper ? [selectedPaper] : papers);
	const formulationProfiles = $derived(
		selectedPaper ? profiles.filter((profile) => profile.paperId === selectedPaper.id) : profiles
	);
	const formulationGaps = $derived(
		selectedPaper
			? gaps.filter(
					(gap) =>
						gap.supportingPaperIds.includes(selectedPaper.id) ||
						gap.counterEvidencePaperIds.includes(selectedPaper.id)
				  )
			: gaps
	);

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
		aiError = null;
		await appState.updateProviderSelection(providerId, '');
		await loadModelsForProvider(providerId, false);
	}

	async function handleModelChange(modelId: string) {
		aiError = null;
		await appState.updateProviderSelection(appState.activeProviderId, modelId);
	}

	$effect(() => {
		const providerId = appState.activeProviderId;
		untrack(() => {
			void loadModelsForProvider(providerId, true);
		});
	});

	function triggerGenerate() {
		aiError = null;
		if (activeProvider?.requiresNetwork && !appState.cloudDisclosureAccepted) {
			showCloudConfirm = true;
			return;
		}
		void runGenerateObjectivesAndQuestions();
	}

	async function runGenerateObjectivesAndQuestions() {
		showCloudConfirm = false;
		const pm = getProviderManager();
		if (!appState.activeModelId) {
			aiError = 'No model selected. Pick a model above or configure one in Settings.';
			return;
		}
		if (papers.length === 0 && gaps.length === 0 && !aiFocusTopic.trim()) {
			aiError = 'Add papers, candidate gaps, or a focus topic before generating suggestions.';
			return;
		}

		isGenerating = true;
		aiError = null;
		aiStatus = `Formulating objectives & questions with ${appState.activeModelId}...`;
		const controller = new AbortController();
		aiAbort = controller;

		try {
			const userPrompt = buildObjectivesQuestionsUserPrompt({
				projectTitle: project?.title ?? 'Research Project',
				projectQuestion: project?.researchQuestion ?? '',
				focusTopic: aiFocusTopic.trim(),
				papers: formulationPapers,
				profiles: formulationProfiles,
				gaps: formulationGaps,
				existingObjectives: savedObjectives,
				existingQuestions: questions.map((q) => q.question),
				selectedPaperMode: Boolean(selectedPaper)
			});

			const res = await pm.executeStructured({
				providerId: appState.activeProviderId,
				model: appState.activeModelId,
				systemPrompt: OBJECTIVES_QUESTIONS_SYSTEM_PROMPT,
				userPrompt,
				schema: rawObjectivesAndQuestionsOutputSchema,
				temperature: 0.3,
				signal: controller.signal
			});

			const validPaperIds = new Set(papers.map((p) => p.id));
			proposedObjectives = res.data.objectives.map((o) => ({
				...o,
				linkedPaperIds: o.linkedPaperIds.filter((id) => validPaperIds.has(id))
			}));
			proposedQuestions = res.data.questions.map((q) => ({
				...q,
				linkedPaperIds: q.linkedPaperIds.filter((id) => validPaperIds.has(id))
			}));
			aiStatus = `Generated ${proposedObjectives.length} objective${proposedObjectives.length === 1 ? '' : 's'} and ${proposedQuestions.length} question${proposedQuestions.length === 1 ? '' : 's'} for your review.`;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				aiStatus = 'Generation cancelled.';
			} else {
				aiError = err instanceof Error ? err.message : 'Failed to formulate objectives and questions.';
				aiStatus = null;
			}
		} finally {
			isGenerating = false;
			aiAbort = null;
		}
	}

	async function findCitations() {
		if (!selectedPaper) {
			citationError = 'Select an uploaded paper first.';
			return;
		}
		citationLoading = true;
		citationError = null;
		citationResult = null;
		try {
			const pages = await getDatabase().pages.where('paperId').equals(selectedPaper.id).toArray();
			citationResult = await discoverCitationPapers(selectedPaper, pages);
		} catch (error) {
			citationError = error instanceof Error ? error.message : 'Could not find cited papers.';
		} finally {
			citationLoading = false;
		}
	}

	async function saveObjectiveText(objectiveText: string) {
		const trimmed = objectiveText.trim();
		if (!trimmed) return;
		const existing = savedObjectives;
		if (existing.some((o) => o.toLowerCase() === trimmed.toLowerCase())) return;
		await updateProject(projectId, { objectives: [...existing, trimmed] });
		await onChanged();
	}

	async function addManualObjective() {
		if (!newObjective.trim()) return;
		await saveObjectiveText(newObjective);
		newObjective = '';
	}

	async function removeObjective(index: number) {
		const updated = savedObjectives.filter((_, i) => i !== index);
		await updateProject(projectId, { objectives: updated });
		await onChanged();
	}

	async function acceptProposedObjective(index: number) {
		const item = proposedObjectives[index];
		if (!item) return;
		await saveObjectiveText(item.objective);
		proposedObjectives = proposedObjectives.filter((_, i) => i !== index);
	}

	async function acceptAllObjectives() {
		if (proposedObjectives.length === 0) return;
		const merged = [...savedObjectives];
		for (const item of proposedObjectives) {
			const trimmed = item.objective.trim();
			if (trimmed && !merged.some((o) => o.toLowerCase() === trimmed.toLowerCase())) {
				merged.push(trimmed);
			}
		}
		await updateProject(projectId, { objectives: merged });
		proposedObjectives = [];
		await onChanged();
	}

	function resolveGapIdsFromTitles(titles: string[]): string[] {
		const lower = new Set(titles.map((t) => t.trim().toLowerCase()));
		return gaps.filter((g) => lower.has(g.title.trim().toLowerCase())).map((g) => g.id);
	}

	async function acceptProposedQuestion(index: number) {
		const item = proposedQuestions[index];
		if (!item) return;
		const db = getDatabase();
		const ts = nowIso();
		await db.researchQuestions.put({
			id: createId('rq'),
			projectId,
			question: item.question.trim(),
			rationale: item.rationale.trim(),
			linkedGapIds: resolveGapIdsFromTitles(item.linkedGapTitles),
			linkedPaperIds: item.linkedPaperIds,
			linkedEvidenceIds: [],
			status: 'draft',
			createdAt: ts,
			updatedAt: ts
		});
		proposedQuestions = proposedQuestions.filter((_, i) => i !== index);
		await rebuildAndSaveProjectGraph(projectId);
		await onChanged();
	}

	async function acceptAllQuestions() {
		if (proposedQuestions.length === 0) return;
		const db = getDatabase();
		const ts = nowIso();
		for (const item of proposedQuestions) {
			await db.researchQuestions.put({
				id: createId('rq'),
				projectId,
				question: item.question.trim(),
				rationale: item.rationale.trim(),
				linkedGapIds: resolveGapIdsFromTitles(item.linkedGapTitles),
				linkedPaperIds: item.linkedPaperIds,
				linkedEvidenceIds: [],
				status: 'draft',
				createdAt: ts,
				updatedAt: ts
			});
		}
		proposedQuestions = [];
		await rebuildAndSaveProjectGraph(projectId);
		await onChanged();
	}

	async function addQuestion() {
		if (!newQuestion.trim()) return;
		const db = getDatabase();
		const ts = nowIso();
		await db.researchQuestions.put({
			id: createId('rq'),
			projectId,
			question: newQuestion.trim(),
			rationale: newRationale.trim(),
			linkedGapIds: selectedGapId ? [selectedGapId] : [],
			linkedPaperIds: [],
			linkedEvidenceIds: [],
			status: 'draft',
			createdAt: ts,
			updatedAt: ts
		});
		newQuestion = '';
		newRationale = '';
		selectedGapId = '';
		await rebuildAndSaveProjectGraph(projectId);
		await onChanged();
	}

	async function updateStatus(q: ResearchQuestionRecord, status: ResearchQuestionRecord['status']) {
		const rawQ = $state.snapshot(q);
		await getDatabase().researchQuestions.put({
			...rawQ,
			status,
			updatedAt: nowIso()
		});
		await onChanged();
	}

	async function deleteQuestion(id: string) {
		await getDatabase().researchQuestions.delete(id);
		await rebuildAndSaveProjectGraph(projectId);
		await onChanged();
	}
</script>

<div class="space-y-6">
	<div class="border-b border-[var(--border)] pb-4">
		<h2 class="font-editorial text-2xl font-semibold">
			{standalone ? 'Research Studio' : 'Research Objectives &amp; Questions'}
		</h2>
		<p class="mt-1 text-sm text-[var(--muted)]">
			{standalone
				? 'Turn an uploaded paper into an original follow-up study and discover its cited literature.'
				: 'Develop and shortlist research objectives and questions anchored to candidate gaps and verified evidence in your workspace.'}
		</p>
	</div>

	<!-- Selected paper workflow -->
	<div class="rounded-xl border border-[var(--primary)]/40 bg-[var(--surface)] p-5 space-y-3 text-sm">
		<div>
			<h3 class="font-semibold text-[var(--foreground)]">Build a new study from one uploaded paper</h3>
			<p class="mt-1 text-xs text-[var(--muted)]">
				Select a paper to limit AI formulation to that study's extracted objective, questions, methods,
				limitations, and future work. The result is a proposed original follow-up, not a copy of the paper.
			</p>
		</div>
		<select
			value={selectedPaperId}
			aria-label="Paper to use as the basis for a new study"
			onchange={(event) => {
				selectedPaperId = event.currentTarget.value;
				citationResult = null;
				citationError = null;
			}}
			class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
		>
			<option value="">Use the full uploaded collection</option>
			{#each uploadedPapers as paper (paper.id)}
				<option value={paper.id}>{paper.title}{paper.year ? ` (${paper.year})` : ''}</option>
			{/each}
		</select>
		{#if selectedPaper}
			<div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs space-y-1.5">
				<p class="font-medium text-[var(--foreground)]">Selected: {selectedPaper.title}</p>
				{#if selectedProfile?.analysisJSON.objective.value}
					<p><span class="text-[var(--muted)]">Current objective:</span> {selectedProfile.analysisJSON.objective.value}</p>
				{/if}
				{#if selectedProfile?.analysisJSON.researchQuestions.value?.length}
					<p><span class="text-[var(--muted)]">Extracted questions:</span> {selectedProfile.analysisJSON.researchQuestions.value.join(' · ')}</p>
				{/if}
				{#if !selectedProfile}
					<p class="text-[var(--muted)]">Analyze this paper first for the strongest paper-specific formulation.</p>
				{/if}
			</div>
		{/if}
	</div>

	<!-- AI Formulation Card -->
	<div class="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-sm">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="space-y-0.5">
				<h3 class="flex items-center gap-2 font-semibold text-[var(--foreground)]">
					<Sparkles class="h-4 w-4 text-[var(--primary)]" />
					Formulate with AI
				</h3>
				<p class="text-xs text-[var(--muted)]">
					Proposals are grounded in your selected collection and staged for your review before
					saving.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2 text-xs">
				<ProviderLogo providerId={appState.activeProviderId} class="h-6 w-6 shrink-0" />
				<select
					value={appState.activeProviderId}
					aria-label="AI provider for formulation"
					onchange={(e) => handleProviderChange(e.currentTarget.value)}
					class="rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-medium text-[var(--foreground)]"
				>
					{#each providerList as p (p.id)}
						<option value={p.id}>{p.label}</option>
					{/each}
				</select>

				{#if availableModels.length > 0}
					<select
						value={appState.activeModelId}
						aria-label="AI model for formulation"
						onchange={(e) => handleModelChange(e.currentTarget.value)}
						class="max-w-[220px] truncate rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data text-[var(--foreground)]"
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
						placeholder="Model ID..."
						aria-label="AI model for formulation"
						class="w-40 rounded-full border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data text-[var(--foreground)]"
					/>
				{/if}

				<button
					type="button"
					disabled={loadingModels}
					onclick={() => loadModelsForProvider(appState.activeProviderId, true)}
					title="Refresh available models"
					aria-label="Refresh available models"
					class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--foreground)] disabled:opacity-40"
				>
					<RefreshCw class={`h-3.5 w-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
				</button>
			</div>
		</div>

		<div class="flex flex-wrap gap-2">
			<input
				type="text"
				bind:value={aiFocusTopic}
				placeholder="Optional focus or constraint (e.g. multilingual evaluation, edge latency, reproducibility)..."
				class="min-w-[240px] flex-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs text-[var(--foreground)]"
			/>
			{#if isGenerating}
				<button
					type="button"
					onclick={() => aiAbort?.abort()}
					class="inline-flex items-center gap-1.5 rounded-full border border-[var(--danger)] bg-[var(--danger-subtle)] px-4 py-2 text-xs font-medium text-[var(--danger)]"
				>
					<Square class="h-3.5 w-3.5" />
					Cancel
				</button>
			{:else}
				<button
					type="button"
					onclick={triggerGenerate}
					class="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
				>
					<Sparkles class="h-3.5 w-3.5" />
					Generate Objectives &amp; Questions
				</button>
			{/if}
		</div>

		{#if showCloudConfirm}
			<div class="rounded-lg border border-[var(--accent)] bg-[var(--accent-subtle)] p-3.5 text-xs space-y-2.5">
				<div class="flex items-start gap-2">
					<ShieldAlert class="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
					<p class="text-[var(--foreground)]">
						Running formulation with <strong>{activeProvider?.label}</strong> will send project
						metadata, analyzed paper summaries, and candidate gap titles directly from your browser
						to that provider. API keys stay in session memory only.
					</p>
				</div>
				<div class="flex gap-2">
					<button
						type="button"
						onclick={() => {
							appState.cloudDisclosureAccepted = true;
							void runGenerateObjectivesAndQuestions();
						}}
						class="rounded-full bg-[var(--primary)] px-3 py-1 font-medium text-[var(--primary-foreground)]"
					>
						I understand, proceed
					</button>
					<button
						type="button"
						onclick={() => (showCloudConfirm = false)}
						class="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1"
					>
						Cancel
					</button>
				</div>
			</div>
		{/if}

		{#if aiStatus}
			<p class="text-xs text-[var(--muted)]">{aiStatus}</p>
		{/if}
		{#if aiError}
			<p class="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-3 text-xs text-[var(--danger)]">
				{aiError}
			</p>
		{/if}

		<!-- Staged AI Proposals for Human Review -->
		{#if proposedObjectives.length > 0 || proposedQuestions.length > 0}
			<div class="space-y-4 border-t border-[var(--border)] pt-4">
				{#if proposedObjectives.length > 0}
					<div class="space-y-2">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<h4 class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
								AI-Proposed Objectives ({proposedObjectives.length})
							</h4>
							<button
								type="button"
								onclick={acceptAllObjectives}
								class="inline-flex items-center gap-1 rounded-full border border-[var(--primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--secondary)]"
							>
								<Check class="h-3 w-3" /> Save All Objectives
							</button>
						</div>
						<div class="space-y-2">
							{#each proposedObjectives as item, idx (item.objective)}
								<div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs space-y-1.5">
									<div class="flex items-start justify-between gap-3">
										<p class="font-medium text-[var(--foreground)]">{item.objective}</p>
										<div class="flex shrink-0 items-center gap-1">
											<button
												type="button"
												onclick={() => acceptProposedObjective(idx)}
												class="inline-flex items-center gap-1 rounded-full bg-[var(--primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary-foreground)]"
											>
												<Check class="h-3 w-3" /> Save
											</button>
											<button
												type="button"
												onclick={() =>
													(proposedObjectives = proposedObjectives.filter((_, i) => i !== idx))}
												aria-label="Dismiss proposed objective"
												class="rounded-full p-1 text-[var(--muted)] hover:text-[var(--danger)]"
											>
												<X class="h-3.5 w-3.5" />
											</button>
										</div>
									</div>
									{#if item.rationale}
										<p class="text-[var(--muted)]">{item.rationale}</p>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/if}

				{#if proposedQuestions.length > 0}
					<div class="space-y-2">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<h4 class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
								AI-Proposed Research Questions ({proposedQuestions.length})
							</h4>
							<button
								type="button"
								onclick={acceptAllQuestions}
								class="inline-flex items-center gap-1 rounded-full border border-[var(--primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--secondary)]"
							>
								<Check class="h-3 w-3" /> Save All Questions
							</button>
						</div>
						<div class="space-y-2">
							{#each proposedQuestions as item, idx (item.question)}
								<div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs space-y-1.5">
									<div class="flex items-start justify-between gap-3">
										<p class="font-medium text-[var(--foreground)]">{item.question}</p>
										<div class="flex shrink-0 items-center gap-1">
											<button
												type="button"
												onclick={() => acceptProposedQuestion(idx)}
												class="inline-flex items-center gap-1 rounded-full bg-[var(--primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary-foreground)]"
											>
												<Check class="h-3 w-3" /> Save Draft
											</button>
											<button
												type="button"
												onclick={() =>
													(proposedQuestions = proposedQuestions.filter((_, i) => i !== idx))}
												aria-label="Dismiss proposed question"
												class="rounded-full p-1 text-[var(--muted)] hover:text-[var(--danger)]"
											>
												<X class="h-3.5 w-3.5" />
											</button>
										</div>
									</div>
									{#if item.rationale}
										<p class="text-[var(--muted)]">{item.rationale}</p>
									{/if}
									{#if item.linkedPaperIds.length > 0}
										<p class="text-[11px] text-[var(--muted)]">
											Grounded in: {item.linkedPaperIds
												.map((pid) => papers.find((p) => p.id === pid)?.title ?? pid)
												.join('; ')}
										</p>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/if}
			</div>
		{/if}
	</div>

	<!-- Citation discovery -->
	<div class="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-sm">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<h3 class="flex items-center gap-2 font-semibold text-[var(--foreground)]">
					<ExternalLink class="h-4 w-4 text-[var(--primary)]" />
					Find cited papers and available PDF links
				</h3>
				<p class="mt-1 text-xs text-[var(--muted)]">
					Reads DOI citations from the selected paper's extracted References/Bibliography section and
					looks up public metadata. PDF links are shown only when the publisher supplies one.
				</p>
			</div>
			<button
				type="button"
				disabled={!selectedPaper || citationLoading}
				onclick={findCitations}
				class="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] disabled:opacity-50"
			>
				<ExternalLink class="h-3.5 w-3.5" />
				{citationLoading ? 'Finding citations...' : 'Find cited papers'}
			</button>
		</div>
		{#if !selectedPaper}
			<p class="text-xs text-[var(--muted)]">Select an uploaded paper above to inspect its citations.</p>
		{/if}
		{#if citationError}
			<p class="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-3 text-xs text-[var(--danger)]">{citationError}</p>
		{/if}
		{#if citationResult}
			<p class="text-xs text-[var(--muted)]">
				Resolved {citationResult.citations.length} of {citationResult.doiCount} DOI citation{citationResult.doiCount === 1 ? '' : 's'}.
				{#if citationResult.unresolvedCount > 0}{citationResult.unresolvedCount} could not be resolved.{/if}
			</p>
			{#if citationResult.citations.length > 0}
				<div class="grid gap-3 lg:grid-cols-2">
					{#each citationResult.citations as citation (citation.doi)}
						<article class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 space-y-2">
							<h4 class="font-medium text-[var(--foreground)]">{citation.title}</h4>
							<p class="text-xs text-[var(--muted)]">
								{citation.authors.join(', ') || 'Unknown authors'} · {citation.year ?? 'n.d.'}
								{citation.journal ? ` · ${citation.journal}` : ''}
							</p>
							<div class="flex flex-wrap gap-2 text-xs">
								{#if citation.pdfUrl}
									<a href={citation.pdfUrl} target="_blank" rel="noreferrer" class="inline-flex items-center gap-1 rounded bg-[var(--primary)] px-2.5 py-1 font-medium text-[var(--primary-foreground)]">
										<Download class="h-3 w-3" /> Open PDF
									</a>
								{/if}
								<a href={citation.landingUrl ?? citation.doiUrl} target="_blank" rel="noreferrer" class="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2.5 py-1 text-[var(--foreground)]">
									<ExternalLink class="h-3 w-3" /> DOI / landing page
								</a>
							</div>
							<p class="font-mono-data text-[10px] text-[var(--muted)]">{citation.doi}</p>
						</article>
					{/each}
				</div>
			{:else}
				<p class="text-xs text-[var(--muted)]">No DOI citations were found in the extracted References section.</p>
			{/if}
		{/if}
	</div>

	{#if !standalone}
	<!-- Saved Project Research Objectives -->
	<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-sm">
		<h3 class="flex items-center gap-2 font-semibold">
			<Target class="h-4 w-4 text-[var(--primary)]" />
			Research Objectives ({savedObjectives.length})
		</h3>
		<div class="flex flex-wrap gap-2">
			<input
				type="text"
				bind:value={newObjective}
				placeholder="Add a research objective manually..."
				class="min-w-[220px] flex-1 rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
			/>
			<button
				type="button"
				disabled={!newObjective.trim()}
				onclick={addManualObjective}
				class="inline-flex items-center gap-1 rounded bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] disabled:opacity-50"
			>
				<Plus class="h-3.5 w-3.5" /> Add Objective
			</button>
		</div>
		{#if savedObjectives.length === 0}
			<p class="text-xs text-[var(--muted)]">
				No research objectives saved yet. Generate proposals with AI above or add one manually.
			</p>
		{:else}
			<ul class="space-y-2">
				{#each savedObjectives as obj, idx (obj)}
					<li class="flex items-start justify-between gap-2 rounded border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs">
						<span class="text-[var(--foreground)]">{obj}</span>
						<button
							type="button"
							onclick={() => removeObjective(idx)}
							aria-label="Remove research objective"
							class="shrink-0 text-[var(--muted)] hover:text-[var(--danger)]"
						>
							<Trash2 class="h-3.5 w-3.5" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<!-- Manual Research Question Entry -->
	<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-sm">
		<h3 class="font-semibold">Formulate a Research Question Manually</h3>
		<input
			type="text"
			bind:value={newQuestion}
			placeholder="e.g. How does retrieval chunk overlap affect verbatim quote verification in multi-column PDFs?"
			class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-2"
		/>
		<div class="grid gap-3 sm:grid-cols-2">
			<input
				type="text"
				bind:value={newRationale}
				placeholder="Rationale / expected contribution..."
				class="rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
			/>
			<select
				bind:value={selectedGapId}
				aria-label="Link to candidate gap"
				class="rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
			>
				<option value="">Link to optional candidate gap...</option>
				{#each gaps as g (g.id)}
					<option value={g.id}>{g.title}</option>
				{/each}
			</select>
		</div>
		<button
			type="button"
			disabled={!newQuestion.trim()}
			onclick={addQuestion}
			class="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3.5 py-1.5 text-sm font-medium text-[var(--primary-foreground)] disabled:opacity-50"
		>
			<Plus class="h-4 w-4" /> Save Research Question
		</button>
	</div>

	{#if questions.length === 0}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
			No research questions saved yet. Generate suggestions with AI above, formulate one manually,
			or promote a suggestion from the Research Gap Explorer.
		</div>
	{:else}
		<div class="space-y-3">
			{#each questions as rq (rq.id)}
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
					<div class="flex flex-wrap items-start justify-between gap-2">
						<p class="font-medium text-[var(--foreground)]">{rq.question}</p>
						<div class="flex items-center gap-2 text-xs">
							<select
								value={rq.status}
								aria-label="Question status"
								onchange={(e) =>
									updateStatus(rq, e.currentTarget.value as ResearchQuestionRecord['status'])}
								class="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
							>
								<option value="draft">Draft</option>
								<option value="shortlisted">Shortlisted</option>
								<option value="approved">Approved</option>
								<option value="archived">Archived</option>
							</select>
							<button
								type="button"
								onclick={() => deleteQuestion(rq.id)}
								aria-label="Delete research question"
								class="text-[var(--muted)] hover:text-[var(--danger)]"
							>
								<Trash2 class="h-4 w-4" />
							</button>
						</div>
					</div>
					{#if rq.rationale}
						<p class="text-xs text-[var(--muted)]">{rq.rationale}</p>
					{/if}
					{#if rq.linkedPaperIds.length > 0}
						<p class="text-[11px] text-[var(--muted)]">
							Linked studies: {rq.linkedPaperIds
								.map((pid) => papers.find((p) => p.id === pid)?.title ?? pid)
								.join('; ')}
						</p>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
	{/if}
</div>
