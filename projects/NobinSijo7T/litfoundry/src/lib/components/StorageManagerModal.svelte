<script lang="ts">
	import {
		deleteStorageCategories,
		getStorageBreakdown,
		type StorageCategoryId,
		type StorageCategoryInfo
	} from '$lib/db/storage-manager';
	import { appState } from '$lib/stores/app-state.svelte';
	import { formatBytes } from '$lib/utils/text';
	import { Database, Trash2, X } from '@lucide/svelte';

	interface Props {
		open: boolean;
		onClose: () => void;
		onDataChanged: () => Promise<void>;
	}

	let { open, onClose, onDataChanged }: Props = $props();

	let categories = $state<StorageCategoryInfo[]>([]);
	// Checked = retain, Unchecked = delete
	let retained = $state<Record<StorageCategoryId, boolean>>({
		pdfFiles: true,
		pagesAndChunks: true,
		analysesAndEvidence: true,
		gapsAndGraph: true,
		researchQuestions: true,
		notes: true,
		analysisRuns: true,
		projectsAndPapers: true,
		settings: true
	});
	let loading = $state(false);
	let deleting = $state(false);
	let resultMessage = $state<string | null>(null);
	let errorMessage = $state<string | null>(null);

	const categoriesToDelete = $derived(
		categories.filter((c) => !retained[c.id]).map((c) => c.id)
	);

	const projectsWillDelete = $derived(!retained.projectsAndPapers);

	async function loadBreakdown() {
		loading = true;
		errorMessage = null;
		resultMessage = null;
		try {
			categories = await getStorageBreakdown();
			retained = {
				pdfFiles: true,
				pagesAndChunks: true,
				analysesAndEvidence: true,
				gapsAndGraph: true,
				researchQuestions: true,
				notes: true,
				analysisRuns: true,
				projectsAndPapers: true,
				settings: true
			};
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Unable to inspect local storage.';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (open) {
			void loadBreakdown();
		}
	});

	function setAll(retainValue: boolean) {
		retained = {
			pdfFiles: retainValue,
			pagesAndChunks: retainValue,
			analysesAndEvidence: retainValue,
			gapsAndGraph: retainValue,
			researchQuestions: retainValue,
			notes: retainValue,
			analysisRuns: retainValue,
			projectsAndPapers: retainValue,
			settings: retainValue
		};
	}

	function toggleCategory(id: StorageCategoryId, checked: boolean) {
		const next = { ...retained, [id]: checked };
		// Unchecking projects & metadata cascades to dependent research records
		if (id === 'projectsAndPapers' && !checked) {
			next.pdfFiles = false;
			next.pagesAndChunks = false;
			next.analysesAndEvidence = false;
			next.gapsAndGraph = false;
			next.researchQuestions = false;
			next.notes = false;
			next.analysisRuns = false;
		}
		retained = next;
	}

	async function applyRetention() {
		if (categoriesToDelete.length === 0 || deleting) return;
		deleting = true;
		errorMessage = null;
		resultMessage = null;
		try {
			const res = await deleteStorageCategories(categoriesToDelete);
			if (res.deletedCategories.includes('projectsAndPapers')) {
				await appState.selectProject(null);
			}
			await appState.refreshStorageEstimate();
			await onDataChanged();
			categories = await getStorageBreakdown();
			setAll(true);
			resultMessage = `Removed ${res.deletedRecords} record${res.deletedRecords === 1 ? '' : 's'} across ${res.deletedCategories.length} categor${res.deletedCategories.length === 1 ? 'y' : 'ies'}.`;
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Failed to clear selected local data.';
		} finally {
			deleting = false;
		}
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
		aria-labelledby="storage-manager-title"
	>
		<div class="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
			<div class="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
				<div class="space-y-1">
					<h2 id="storage-manager-title" class="flex items-center gap-2 font-editorial text-xl text-[var(--foreground)]">
						<Database class="h-5 w-5 text-[var(--primary)]" />
						Manage Local Browser Storage
					</h2>
					<p class="text-xs text-[var(--muted)]">
						Keep a box <strong>checked to retain</strong> that data. <strong>Uncheck</strong> any category to permanently delete it from IndexedDB.
					</p>
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Close storage manager"
					class="rounded-full p-1 text-[var(--muted)] hover:bg-[var(--ghost-bg)] hover:text-[var(--foreground)]"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<div class="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-2 text-xs">
				<span class="font-mono-data text-[var(--muted)]">
					{#if appState.storageInfo.usageBytes !== null}
						Using {formatBytes(appState.storageInfo.usageBytes)} local
					{:else}
						Local IndexedDB breakdown
					{/if}
				</span>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => setAll(true)}
						class="font-medium text-[var(--primary)] hover:underline"
					>
						Retain all
					</button>
					<span class="text-[var(--border-strong)]">|</span>
					<button
						type="button"
						onclick={() => setAll(false)}
						class="font-medium text-[var(--danger)] hover:underline"
					>
						Uncheck all
					</button>
				</div>
			</div>

			<div class="flex-1 space-y-2 overflow-y-auto px-5 py-4">
				{#if loading}
					<p class="text-xs text-[var(--muted)]">Inspecting IndexedDB tables...</p>
				{:else}
					{#each categories as cat (cat.id)}
						<label
							class={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition-colors ${
								retained[cat.id]
									? 'border-[var(--border)] bg-[var(--background)]'
									: 'border-[var(--danger)]/50 bg-[var(--danger-subtle)]'
							}`}
						>
							<input
								type="checkbox"
								checked={retained[cat.id]}
								onchange={(e) => toggleCategory(cat.id, e.currentTarget.checked)}
								class="mt-0.5 accent-[var(--primary)]"
							/>
							<div class="min-w-0 flex-1 space-y-0.5">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="font-semibold text-[var(--foreground)]">{cat.label}</span>
									<span class="font-mono-data text-[11px] text-[var(--muted)]">
										{cat.count} item{cat.count === 1 ? '' : 's'}{cat.bytes !== null
											? ` · ${formatBytes(cat.bytes)}`
											: ''}
									</span>
								</div>
								<p class="text-[11px] text-[var(--muted)]">{cat.description}</p>
								{#if !retained[cat.id]}
									<span class="inline-block pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--danger)]">
										Will be deleted
									</span>
								{/if}
							</div>
						</label>
					{/each}
				{/if}

				{#if projectsWillDelete}
					<p class="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-subtle)] px-3 py-2 text-[11px] text-[var(--danger)]">
						Unchecking <strong>Projects &amp; Paper Metadata</strong> also removes dependent PDFs, extracted text, analyses, gaps, graph records, questions, notes, and run logs.
					</p>
				{/if}
				{#if resultMessage}
					<p class="rounded-lg border border-[var(--success)]/40 bg-[var(--success-subtle)] px-3 py-2 text-xs text-[var(--foreground)]">
						{resultMessage}
					</p>
				{/if}
				{#if errorMessage}
					<p class="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-subtle)] px-3 py-2 text-xs text-[var(--danger)]">
						{errorMessage}
					</p>
				{/if}
			</div>

			<div class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3.5 text-xs">
				<span class="text-[var(--muted)]">
					{categories.length - categoriesToDelete.length} retained · {categoriesToDelete.length} marked for deletion
				</span>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={onClose}
						class="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 font-medium text-[var(--foreground)]"
					>
						Close
					</button>
					<button
						type="button"
						disabled={categoriesToDelete.length === 0 || deleting}
						onclick={applyRetention}
						class="inline-flex items-center gap-1.5 rounded-full bg-[var(--danger)] px-4 py-1.5 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
					>
						<Trash2 class="h-3.5 w-3.5" />
						{deleting ? 'Deleting...' : `Delete Unchecked (${categoriesToDelete.length})`}
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}
