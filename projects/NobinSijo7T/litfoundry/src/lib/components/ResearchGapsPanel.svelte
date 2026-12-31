<script lang="ts">
	import { discoverResearchGapsWithProvider, rebuildAndSaveProjectGraph } from '$lib/analysis/pipeline';
	import { getDatabase } from '$lib/db/database';
	import { getProviderManager } from '$lib/models/provider-manager';
	import { appState } from '$lib/stores/app-state.svelte';
	import type {
		EvidenceRecord,
		GapCategory,
		GapReviewStatus,
		PaperProfileRecord,
		PaperRecord,
		ResearchGapRecord
	} from '$lib/types/domain';
	import { createId, nowIso } from '$lib/utils/id';
	import { AlertCircle, Check, Compass, Plus, Square, X } from '@lucide/svelte';

	interface Props {
		projectId: string;
		papers: PaperRecord[];
		profiles: PaperProfileRecord[];
		gaps: ResearchGapRecord[];
		evidence: EvidenceRecord[];
		onChanged: () => Promise<void>;
	}

	let { projectId, papers, profiles, gaps, evidence, onChanged }: Props = $props();

	let categoryFilter = $state<'all' | GapCategory>('all');
	let statusFilter = $state<'all' | GapReviewStatus>('all');
	let isDiscovering = $state(false);
	let gapError = $state<string | null>(null);
	let abortController = $state<AbortController | null>(null);

	let editingGap = $state<ResearchGapRecord | null>(null);
	let editTitle = $state('');
	let editDescription = $state('');

	const filteredGapsWithEvidence = $derived(
		gaps
			.filter((g) => {
				if (categoryFilter !== 'all' && g.category !== categoryFilter) return false;
				if (statusFilter !== 'all' && g.status !== statusFilter) return false;
				return true;
			})
			.map((gap) => ({
				gap,
				gapEv: evidence.filter((e) => e.claimId === gap.id)
			}))
	);

	async function runGapDiscovery() {
		gapError = null;
		const pm = getProviderManager();
		if (!appState.activeModelId) {
			gapError = 'Configure an AI provider and select a model in Settings first.';
			return;
		}
		isDiscovering = true;
		const controller = new AbortController();
		abortController = controller;
		try {
			await discoverResearchGapsWithProvider({
				projectId,
				providerManager: pm,
				providerId: appState.activeProviderId,
				model: appState.activeModelId,
				signal: controller.signal
			});
			await onChanged();
		} catch (err) {
			gapError = err instanceof Error ? err.message : 'Gap discovery failed.';
		} finally {
			isDiscovering = false;
			abortController = null;
		}
	}

	async function updateGapStatus(gap: ResearchGapRecord, newStatus: GapReviewStatus) {
		const db = getDatabase();
		const rawGap = $state.snapshot(gap);
		await db.gaps.put({
			...rawGap,
			status: newStatus,
			origin: newStatus === 'accepted' ? 'user_verified' : rawGap.origin,
			updatedAt: nowIso()
		});
		await rebuildAndSaveProjectGraph(projectId);
		await onChanged();
	}

	async function saveGapEdit() {
		if (!editingGap) return;
		const db = getDatabase();
		const rawGap = $state.snapshot(editingGap);
		await db.gaps.put({
			...rawGap,
			title: editTitle.trim() || rawGap.title,
			description: editDescription.trim() || rawGap.description,
			updatedAt: nowIso()
		});
		editingGap = null;
		await onChanged();
	}

	async function promoteQuestion(gap: ResearchGapRecord, questionText: string) {
		const db = getDatabase();
		const rawGap = $state.snapshot(gap);
		const ts = nowIso();
		await db.researchQuestions.put({
			id: createId('rq'),
			projectId,
			question: questionText,
			rationale: `Derived from candidate collection gap: ${rawGap.title}`,
			linkedGapIds: [rawGap.id],
			linkedPaperIds: [...rawGap.supportingPaperIds],
			linkedEvidenceIds: evidence.filter((e) => e.claimId === gap.id).map((e) => e.id),
			status: 'draft',
			createdAt: ts,
			updatedAt: ts
		});
		await rebuildAndSaveProjectGraph(projectId);
		await onChanged();
		appState.activeTab = 'questions';
	}
</script>

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
		<div>
			<h2 class="font-editorial text-2xl font-semibold">Research Gap Explorer</h2>
			<p class="mt-1 text-sm text-[var(--muted)]">
				Explore, audit, accept, or reject candidate gaps synthesized from limitations, datasets, and
				contradictions across your collection.
			</p>
		</div>

		{#if isDiscovering}
			<button
				type="button"
				onclick={() => abortController?.abort()}
				class="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger)] bg-[var(--danger-subtle)] px-3.5 py-2 text-sm font-medium text-[var(--danger)]"
			>
				<Square class="h-4 w-4" /> Cancel Discovery
			</button>
		{:else}
			<button
				type="button"
				disabled={profiles.length === 0}
				onclick={runGapDiscovery}
				class="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-sm font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
			>
				<Compass class="h-4 w-4" /> Discover Candidate Gaps
			</button>
		{/if}
	</div>

	<div class="flex items-start gap-2.5 rounded-md border border-[var(--primary)]/30 bg-[var(--secondary)] p-3 text-xs text-[var(--foreground)]">
		<AlertCircle class="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
		<div>
			<strong>Scope & Research Integrity:</strong> Any candidate listed below is a
			<em>potential gap within your selected collection</em>. It is not proof that the gap exists
			across the entire scientific literature; final research conclusions remain yours.
		</div>
	</div>

	{#if gapError}
		<div class="rounded-md border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-3 text-sm text-[var(--danger)]">
			{gapError}
		</div>
	{/if}

	<div class="flex flex-wrap gap-2 text-sm">
		<select
			bind:value={categoryFilter}
			aria-label="Filter by gap category"
			class="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
		>
			<option value="all">All categories ({gaps.length})</option>
			<option value="dataset">Dataset gaps</option>
			<option value="methodological">Methodological gaps</option>
			<option value="population">Population gaps</option>
			<option value="evaluation">Evaluation gaps</option>
			<option value="reproducibility">Reproducibility gaps</option>
			<option value="application_domain">Application-domain gaps</option>
			<option value="temporal">Temporal gaps</option>
			<option value="contradictory_evidence">Contradictory evidence</option>
			<option value="underexplored_combination">Underexplored combinations</option>
			<option value="author_future_work">Author-identified future work</option>
		</select>
		<select
			bind:value={statusFilter}
			aria-label="Filter by review status"
			class="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
		>
			<option value="all">All review statuses</option>
			<option value="new">New</option>
			<option value="needs_review">Needs review</option>
			<option value="accepted">Accepted by user</option>
			<option value="saved_for_later">Saved for later</option>
			<option value="rejected">Rejected</option>
		</select>
	</div>

	{#if filteredGapsWithEvidence.length === 0}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
			No candidate gaps match this filter yet. Analyze your papers and click
			<strong>Discover Candidate Gaps</strong>.
		</div>
	{:else}
		<div class="space-y-4">
			{#each filteredGapsWithEvidence as item (item.gap.id)}
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
					<div class="flex flex-wrap items-start justify-between gap-2">
						<div class="space-y-1">
							<p class="text-[11px] font-mono-data uppercase text-[var(--muted)]">
								Potential gap within your selected collection · {item.gap.category.replace(/_/g, ' ')}
							</p>
							<h3 class="font-editorial text-lg font-semibold text-[var(--foreground)]">
								{item.gap.title}
							</h3>
						</div>
						<div class="flex flex-wrap gap-1.5 text-[11px] font-mono-data">
							<span class="rounded bg-[var(--surface-subtle)] px-2 py-0.5">
								origin: {item.gap.origin.replace(/_/g, ' ')}
							</span>
							<span class="rounded bg-[var(--secondary)] px-2 py-0.5 text-[var(--primary)]">
								strength: {item.gap.evidenceStrength}
							</span>
							<span class="rounded border border-[var(--border)] px-2 py-0.5">
								{item.gap.status.replace(/_/g, ' ')}
							</span>
						</div>
					</div>

					<p class="text-sm text-[var(--foreground)]">{item.gap.description}</p>
					<p class="text-xs text-[var(--muted)]">
						<strong>Why it may matter:</strong> {item.gap.whyItMatters}
					</p>
					<p class="text-xs text-[var(--muted)]">
						<strong>Reasoning:</strong> {item.gap.reasoning}
					</p>

					{#if item.gap.supportingPaperIds.length > 0}
						<p class="text-xs text-[var(--muted)]">
							<strong>Supporting studies:</strong>
							{item.gap.supportingPaperIds
								.map((pid) => papers.find((p) => p.id === pid)?.title ?? pid)
								.join('; ')}
						</p>
					{/if}

					{#if item.gapEv.length > 0}
						<div class="space-y-1.5">
							{#each item.gapEv as ev (ev.id)}
								<div class="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs">
									<span class="italic">“{ev.quote}”</span>
									<button
										type="button"
										onclick={() => appState.openEvidenceInReader(ev.paperId, ev.pageNumber, ev.quote)}
										class="font-mono-data text-[var(--primary)] hover:underline"
									>
										[{ev.verificationStatus}] PDF p.{ev.pageNumber}
									</button>
								</div>
							{/each}
						</div>
					{/if}

					{#if item.gap.suggestedQuestions.length > 0}
						<div class="rounded border border-[var(--border)] bg-[var(--background)] p-3 space-y-2 text-xs">
							<p class="font-semibold text-[var(--foreground)]">AI-Suggested Research Questions</p>
							{#each item.gap.suggestedQuestions as sq, idx (idx)}
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span>{sq}</span>
									<button
										type="button"
										onclick={() => promoteQuestion(item.gap, sq)}
										class="inline-flex items-center gap-1 rounded border border-[var(--primary)]/40 px-2 py-0.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--secondary)]"
									>
										<Plus class="h-3 w-3" /> Save Question
									</button>
								</div>
							{/each}
						</div>
					{/if}

					<div class="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3 text-xs">
						<button
							type="button"
							onclick={() => updateGapStatus(item.gap, 'accepted')}
							class="inline-flex items-center gap-1 rounded border border-[var(--success)] px-2.5 py-1 text-[var(--success)] hover:bg-[var(--success-subtle)]"
						>
							<Check class="h-3.5 w-3.5" /> Accept
						</button>
						<button
							type="button"
							onclick={() => updateGapStatus(item.gap, 'saved_for_later')}
							class="rounded border border-[var(--border)] px-2.5 py-1 hover:border-[var(--primary)]"
						>
							Save for Later
						</button>
						<button
							type="button"
							onclick={() => updateGapStatus(item.gap, 'rejected')}
							class="inline-flex items-center gap-1 rounded border border-[var(--danger)]/50 px-2.5 py-1 text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
						>
							<X class="h-3.5 w-3.5" /> Reject
						</button>
						<button
							type="button"
							onclick={() => {
								editingGap = item.gap;
								editTitle = item.gap.title;
								editDescription = item.gap.description;
							}}
							class="rounded border border-[var(--border)] px-2.5 py-1 text-[var(--muted)] hover:text-[var(--foreground)]"
						>
							Edit
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	{#if editingGap}
		<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
			<div class="w-full max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 shadow-xl">
				<h3 class="font-editorial text-lg font-semibold">Edit Candidate Gap</h3>
				<input
					type="text"
					bind:value={editTitle}
					class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm"
				/>
				<textarea
					rows={4}
					bind:value={editDescription}
					class="w-full rounded border border-[var(--border)] bg-[var(--background)] p-2.5 text-sm"
				></textarea>
				<div class="flex justify-end gap-2">
					<button
						type="button"
						onclick={() => (editingGap = null)}
						class="rounded border border-[var(--border)] px-3 py-1.5 text-sm"
					>
						Cancel
					</button>
					<button
						type="button"
						onclick={saveGapEdit}
						class="rounded bg-[var(--primary)] px-4 py-1.5 text-sm font-medium text-[var(--primary-foreground)]"
					>
						Save Changes
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>
