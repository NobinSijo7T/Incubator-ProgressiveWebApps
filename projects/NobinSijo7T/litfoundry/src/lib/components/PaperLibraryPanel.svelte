<script lang="ts">
	import { getDatabase } from '$lib/db/database';
	import { deletePaperCascade, savePaperIngestionBundle } from '$lib/db/repositories';
	import { parseBibtex } from '$lib/metadata/bibtex';
	import { resolveDoiMetadata, type DoiMetadata } from '$lib/metadata/doi';
	import { ingestPdfFile, reprocessStoredPaper } from '$lib/pdf/ingestion-service';
	import { findDuplicatePaper } from '$lib/pdf/validator';
	import type { MetadataReviewStatus, PaperRecord } from '$lib/types/domain';
	import { createId, nowIso } from '$lib/utils/id';
	import { formatBytes } from '$lib/utils/text';
	import {
		AlertTriangle,
		BookOpen,
		Check,
		Edit3,
		FilePlus2,
		Grid,
		List,
		RefreshCw,
		Search,
		Trash2,
		Upload,
		X
	} from '@lucide/svelte';

	interface Props {
		projectId: string;
		papers: PaperRecord[];
		onChanged: () => Promise<void>;
		onOpenPaper: (paperId: string) => void;
	}

	let { projectId, papers, onChanged, onOpenPaper }: Props = $props();

	let viewMode = $state<'list' | 'grid'>('list');
	let searchQuery = $state('');
	let statusFilter = $state<'all' | PaperRecord['importStatus']>('all');
	let sortBy = $state<'recent' | 'year' | 'title'>('recent');
	let selectedPaperIds = $state<string[]>([]);
	let dragOver = $state(false);

	// Import progress & cancellation
	let isImporting = $state(false);
	let importProgressText = $state('');
	let importError = $state<string | null>(null);
	let importWarnings = $state<string[]>([]);
	let importAbortController = $state<AbortController | null>(null);

	// DOI modal/drawer state
	let showDoiPanel = $state(false);
	let doiInput = $state('');
	let doiLoading = $state(false);
	let doiError = $state<string | null>(null);
	let doiPreview = $state<DoiMetadata | null>(null);

	// BibTeX modal/drawer state
	let showBibtexPanel = $state(false);
	let bibtexInput = $state('');
	let bibtexStatus = $state<string | null>(null);

	// Metadata editor
	let editingPaper = $state<PaperRecord | null>(null);
	let editTitle = $state('');
	let editAuthors = $state('');
	let editYear = $state('');
	let editDoi = $state('');
	let editJournal = $state('');
	let editVenue = $state('');
	let editAbstract = $state('');
	let editKeywords = $state('');
	let editMetadataStatus = $state<MetadataReviewStatus>('user_verified');

	const filteredPapers = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const list = papers.filter((p) => {
			if (statusFilter !== 'all' && p.importStatus !== statusFilter) return false;
			if (!q) return true;
			return (
				p.title.toLowerCase().includes(q) ||
				p.authors.some((a) => a.toLowerCase().includes(q)) ||
				(p.doi ?? '').toLowerCase().includes(q) ||
				(p.journal ?? '').toLowerCase().includes(q)
			);
		});

		return [...list].sort((a, b) => {
			if (sortBy === 'title') return a.title.localeCompare(b.title);
			if (sortBy === 'year') return (b.year ?? 0) - (a.year ?? 0);
			return b.createdAt.localeCompare(a.createdAt);
		});
	});

	async function handlePdfFiles(fileList: FileList | File[]) {
		const files = Array.from(fileList);
		if (files.length === 0) return;

		importError = null;
		importWarnings = [];
		isImporting = true;
		const controller = new AbortController();
		importAbortController = controller;

		try {
			for (let idx = 0; idx < files.length; idx++) {
				const file = files[idx]!;
				if (controller.signal.aborted) break;
				importProgressText = `Importing ${idx + 1}/${files.length}: ${file.name}`;
				try {
					const result = await ingestPdfFile({
						projectId,
						file,
						signal: controller.signal,
						onProgress: (p) => {
							importProgressText = `${file.name} — ${p.stage} page ${p.currentPage}/${p.totalPages}`;
						}
					});
					if (result.duplicateWarning) {
						importWarnings = [...importWarnings, result.duplicateWarning];
					}
					if (result.warningMessage) {
						importWarnings = [...importWarnings, `${file.name}: ${result.warningMessage}`];
					}
				} catch (err) {
					if (err instanceof DOMException && err.name === 'AbortError') {
						importError = 'PDF import cancelled.';
						break;
					}
					importError = err instanceof Error ? err.message : `Failed to import ${file.name}`;
				}
			}
			await onChanged();
		} finally {
			isImporting = false;
			importAbortController = null;
			importProgressText = '';
		}
	}

	function cancelImport() {
		importAbortController?.abort();
	}

	async function handleReprocess(paper: PaperRecord) {
		importError = null;
		try {
			const res = await reprocessStoredPaper(paper.id);
			if (res.warningMessage) {
				importWarnings = [...importWarnings, `${paper.title}: ${res.warningMessage}`];
			}
			await onChanged();
		} catch (err) {
			importError = err instanceof Error ? err.message : 'Failed to reprocess paper.';
		}
	}

	async function handleLookupDoi() {
		doiError = null;
		doiPreview = null;
		doiLoading = true;
		try {
			const outcome = await resolveDoiMetadata(doiInput);
			if (!outcome.ok) {
				doiError = outcome.error;
			} else {
				doiPreview = outcome.metadata;
			}
		} finally {
			doiLoading = false;
		}
	}

	async function confirmSaveDoiMetadata() {
		if (!doiPreview) return;
		const dup = findDuplicatePaper(papers, { doi: doiPreview.doi, title: doiPreview.title });
		if (dup) {
			importWarnings = [
				...importWarnings,
				`Possible duplicate detected (${dup.reason}): "${dup.paper.title}".`
			];
		}

		const ts = nowIso();
		const paper: PaperRecord = {
			id: createId('pap'),
			projectId,
			title: doiPreview.title,
			authors: doiPreview.authors,
			year: doiPreview.year,
			doi: doiPreview.doi,
			abstract: doiPreview.abstract,
			journal: doiPreview.journal,
			venue: doiPreview.journal,
			keywords: [],
			references: [],
			pageCount: 0,
			fileId: null,
			fileName: null,
			fileSize: null,
			checksum: null,
			importStatus: 'ready',
			importError: null,
			metadataStatus: 'doi_verified',
			metadataSource: doiPreview.source,
			createdAt: ts,
			updatedAt: ts
		};
		await savePaperIngestionBundle({ paper, pages: [], chunks: [] });
		doiPreview = null;
		doiInput = '';
		showDoiPanel = false;
		await onChanged();
	}

	async function handleImportBibtex() {
		bibtexStatus = null;
		const entries = parseBibtex(bibtexInput);
		if (entries.length === 0) {
			bibtexStatus = 'No valid BibTeX entries with a title field were found.';
			return;
		}
		const ts = nowIso();
		let importedCount = 0;
		for (const entry of entries) {
			const dup = findDuplicatePaper(papers, { doi: entry.doi, title: entry.title });
			if (dup) {
				importWarnings = [
					...importWarnings,
					`Skipped duplicate BibTeX entry "${entry.title}" (${dup.reason} match).`
				];
				continue;
			}
			const paper: PaperRecord = {
				id: createId('pap'),
				projectId,
				title: entry.title,
				authors: entry.authors,
				year: entry.year,
				doi: entry.doi,
				abstract: entry.abstract,
				journal: entry.journal,
				venue: entry.venue,
				keywords: entry.keywords,
				references: [],
				pageCount: 0,
				fileId: null,
				fileName: null,
				fileSize: null,
				checksum: null,
				importStatus: 'ready',
				importError: null,
				metadataStatus: 'extracted',
				metadataSource: `BibTeX (@${entry.entryType})`,
				createdAt: ts,
				updatedAt: ts
			};
			await savePaperIngestionBundle({ paper, pages: [], chunks: [] });
			importedCount++;
		}
		bibtexStatus = `Imported ${importedCount} BibTeX entry(s).`;
		bibtexInput = '';
		await onChanged();
	}

	function startEditMetadata(paper: PaperRecord) {
		editingPaper = paper;
		editTitle = paper.title;
		editAuthors = paper.authors.join(', ');
		editYear = paper.year?.toString() ?? '';
		editDoi = paper.doi ?? '';
		editJournal = paper.journal ?? '';
		editVenue = paper.venue ?? '';
		editAbstract = paper.abstract ?? '';
		editKeywords = paper.keywords.join(', ');
		editMetadataStatus = paper.metadataStatus;
	}

	async function saveMetadataEdit() {
		if (!editingPaper) return;
		const db = getDatabase();
		const rawPaper = $state.snapshot(editingPaper);
		const yearVal = editYear.trim() ? Number.parseInt(editYear.trim(), 10) : null;
		const updated: PaperRecord = {
			...rawPaper,
			title: editTitle.trim() || editingPaper.title,
			authors: editAuthors
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean),
			year: Number.isFinite(yearVal) ? yearVal : null,
			doi: editDoi.trim() || null,
			journal: editJournal.trim() || null,
			venue: editVenue.trim() || null,
			abstract: editAbstract.trim() || null,
			keywords: editKeywords
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean),
			metadataStatus: editMetadataStatus,
			updatedAt: nowIso()
		};
		await db.papers.put(updated);
		editingPaper = null;
		await onChanged();
	}

	function toggleSelect(paperId: string) {
		if (selectedPaperIds.includes(paperId)) {
			selectedPaperIds = selectedPaperIds.filter((id) => id !== paperId);
		} else {
			selectedPaperIds = [...selectedPaperIds, paperId];
		}
	}

	async function handleBulkDelete() {
		for (const id of selectedPaperIds) {
			await deletePaperCascade(id);
		}
		selectedPaperIds = [];
		await onChanged();
	}

	async function handleDeleteSingle(paperId: string) {
		await deletePaperCascade(paperId);
		selectedPaperIds = selectedPaperIds.filter((id) => id !== paperId);
		await onChanged();
	}
</script>

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
		<div>
			<h2 class="font-editorial text-2xl font-semibold text-[var(--foreground)]">Paper Library</h2>
			<p class="mt-1 text-sm text-[var(--muted)]">
				Import PDFs locally (never uploaded to a LitFoundry server), resolve optional DOI metadata, or
				paste BibTeX citations.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<label
				class="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[var(--primary)] px-3.5 py-2 text-sm font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
			>
				<Upload class="h-4 w-4" />
				Import PDF(s)
				<input
					type="file"
					accept="application/pdf,.pdf"
					multiple
					class="sr-only"
					onchange={(e) => {
						const input = e.currentTarget;
						if (input.files) void handlePdfFiles(input.files);
						input.value = '';
					}}
				/>
			</label>
			<button
				type="button"
				onclick={() => {
					showDoiPanel = !showDoiPanel;
					showBibtexPanel = false;
				}}
				class="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:border-[var(--primary)]"
			>
				<FilePlus2 class="h-4 w-4" />
				Add by DOI
			</button>
			<button
				type="button"
				onclick={() => {
					showBibtexPanel = !showBibtexPanel;
					showDoiPanel = false;
				}}
				class="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:border-[var(--primary)]"
			>
				<BookOpen class="h-4 w-4" />
				Import BibTeX
			</button>
		</div>
	</div>

	<!-- Dropzone -->
	<div
		role="region"
		aria-label="PDF file dropzone"
		ondragover={(e) => {
			e.preventDefault();
			dragOver = true;
		}}
		ondragleave={() => {
			dragOver = false;
		}}
		ondrop={(e) => {
			e.preventDefault();
			dragOver = false;
			if (e.dataTransfer?.files) void handlePdfFiles(e.dataTransfer.files);
		}}
		class={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
			dragOver
				? 'border-[var(--primary)] bg-[var(--secondary)]'
				: 'border-[var(--border)] bg-[var(--surface)]'
		}`}
	>
		<p class="text-sm text-[var(--foreground)]">
			Drag and drop academic PDFs here, or use <strong>Import PDF(s)</strong> above.
		</p>
		<p class="mt-1 text-xs text-[var(--muted)]">
			Files are hashed with SHA-256, extracted page-by-page with PDF.js, and persisted locally in
			IndexedDB.
		</p>

		{#if isImporting}
			<div class="mt-4 flex flex-col items-center gap-2">
				<p class="text-xs font-medium text-[var(--primary)]">{importProgressText}</p>
				<button
					type="button"
					onclick={cancelImport}
					class="rounded border border-[var(--danger)] px-2.5 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
				>
					Cancel Import
				</button>
			</div>
		{/if}
	</div>

	{#if importError}
		<div class="flex items-start justify-between gap-2 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-3 text-sm text-[var(--danger)]">
			<span>{importError}</span>
			<button type="button" onclick={() => (importError = null)} aria-label="Dismiss error">
				<X class="h-4 w-4" />
			</button>
		</div>
	{/if}

	{#if importWarnings.length > 0}
		<div class="space-y-1 rounded-md border border-[var(--accent)]/50 bg-[var(--accent-subtle)] p-3 text-xs text-[var(--foreground)]">
			<div class="flex items-center justify-between font-medium">
				<span class="flex items-center gap-1.5">
					<AlertTriangle class="h-4 w-4 text-[var(--accent)]" />
					Ingestion Warnings
				</span>
				<button type="button" onclick={() => (importWarnings = [])} class="text-[var(--muted)] hover:text-[var(--foreground)]">
					Clear
				</button>
			</div>
			{#each importWarnings as w, idx (idx)}
				<p>{w}</p>
			{/each}
		</div>
	{/if}

	{#if showDoiPanel}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold text-[var(--foreground)]">
					Optional Crossref DOI Metadata Lookup
				</h3>
				<button type="button" onclick={() => (showDoiPanel = false)} class="text-[var(--muted)]">
					<X class="h-4 w-4" />
				</button>
			</div>
			<p class="text-xs text-[var(--muted)]">
				Queries public Crossref REST metadata directly from your browser. Does not bypass paywalls or
				download full-text PDFs.
			</p>
			<div class="flex flex-wrap gap-2">
				<input
					type="text"
					bind:value={doiInput}
					placeholder="e.g. 10.1145/3290605.3300233 or https://doi.org/..."
					class="min-w-[260px] flex-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm"
				/>
				<button
					type="button"
					disabled={doiLoading || !doiInput.trim()}
					onclick={handleLookupDoi}
					class="rounded-md bg-[var(--primary)] px-3 py-1.5 text-sm font-medium text-[var(--primary-foreground)] disabled:opacity-50"
				>
					{doiLoading ? 'Looking up...' : 'Lookup Metadata'}
				</button>
			</div>
			{#if doiError}
				<p class="text-xs text-[var(--danger)]">{doiError}</p>
			{/if}
			{#if doiPreview}
				<div class="rounded border border-[var(--border)] bg-[var(--background)] p-3 text-xs space-y-1.5">
					<p class="font-semibold text-sm text-[var(--foreground)]">{doiPreview.title}</p>
					<p class="text-[var(--muted)]">
						{doiPreview.authors.join(', ') || 'Unknown authors'} · {doiPreview.year ?? 'n.d.'} ·
						{doiPreview.journal ?? 'Unknown venue'}
					</p>
					<p class="text-[var(--muted)]">Source: {doiPreview.source}</p>
					<div class="pt-2">
						<button
							type="button"
							onclick={confirmSaveDoiMetadata}
							class="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)]"
						>
							<Check class="h-3.5 w-3.5" />
							Confirm & Save to Library
						</button>
					</div>
				</div>
			{/if}
		</div>
	{/if}

	{#if showBibtexPanel}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold text-[var(--foreground)]">Import BibTeX Entries</h3>
				<button type="button" onclick={() => (showBibtexPanel = false)} class="text-[var(--muted)]">
					<X class="h-4 w-4" />
				</button>
			</div>
			<textarea
				rows={5}
				bind:value={bibtexInput}
				placeholder={'@article{smith2025,\n  title={...},\n  author={Smith, Jane},\n  year={2025}\n}'}
				class="w-full rounded-md border border-[var(--border)] bg-[var(--background)] p-2.5 font-mono-data text-xs"
			></textarea>
			<div class="flex items-center justify-between gap-2">
				<button
					type="button"
					disabled={!bibtexInput.trim()}
					onclick={handleImportBibtex}
					class="rounded-md bg-[var(--primary)] px-3 py-1.5 text-sm font-medium text-[var(--primary-foreground)] disabled:opacity-50"
				>
					Parse & Import Entries
				</button>
				{#if bibtexStatus}
					<span class="text-xs text-[var(--muted)]">{bibtexStatus}</span>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Toolbar: search, filter, sort, view mode, bulk actions -->
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
			<div class="relative flex-1 max-w-sm">
				<Search class="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted)]" />
				<input
					type="search"
					bind:value={searchQuery}
					placeholder="Filter by title, author, DOI, venue..."
					aria-label="Filter papers"
					class="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 py-1.5 text-sm"
				/>
			</div>
			<select
				bind:value={statusFilter}
				aria-label="Filter by import status"
				class="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
			>
				<option value="all">All statuses ({papers.length})</option>
				<option value="ready">Ready</option>
				<option value="scanned_warning">Low text / Scanned</option>
				<option value="error">Errors</option>
			</select>
			<select
				bind:value={sortBy}
				aria-label="Sort papers"
				class="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
			>
				<option value="recent">Newest added</option>
				<option value="year">Publication year</option>
				<option value="title">Title A–Z</option>
			</select>
		</div>

		<div class="flex items-center gap-2">
			{#if selectedPaperIds.length > 0}
				<button
					type="button"
					onclick={handleBulkDelete}
					class="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger)] bg-[var(--danger-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--danger)]"
				>
					<Trash2 class="h-3.5 w-3.5" />
					Remove Selected ({selectedPaperIds.length})
				</button>
			{/if}

			<div class="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
				<button
					type="button"
					onclick={() => (viewMode = 'list')}
					aria-label="List view"
					class={`rounded p-1.5 ${viewMode === 'list' ? 'bg-[var(--secondary)] text-[var(--primary)]' : 'text-[var(--muted)]'}`}
				>
					<List class="h-4 w-4" />
				</button>
				<button
					type="button"
					onclick={() => (viewMode = 'grid')}
					aria-label="Grid view"
					class={`rounded p-1.5 ${viewMode === 'grid' ? 'bg-[var(--secondary)] text-[var(--primary)]' : 'text-[var(--muted)]'}`}
				>
					<Grid class="h-4 w-4" />
				</button>
			</div>
		</div>
	</div>

	{#if filteredPapers.length === 0}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
			<p class="text-sm font-medium text-[var(--foreground)]">No papers in this view yet.</p>
			<p class="mt-1 text-xs text-[var(--muted)]">
				Import one or more PDFs above, or add bibliographic records via DOI or BibTeX.
			</p>
		</div>
	{:else}
		<div class={viewMode === 'grid' ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]'}>
			{#each filteredPapers as paper (paper.id)}
				<div class={viewMode === 'grid' ? 'flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4' : 'flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between'}>
					<div class="flex items-start gap-3 min-w-0">
						<input
							type="checkbox"
							checked={selectedPaperIds.includes(paper.id)}
							onchange={() => toggleSelect(paper.id)}
							aria-label={`Select ${paper.title}`}
							class="mt-1 h-4 w-4 accent-[var(--primary)]"
						/>
						<div class="min-w-0 space-y-1">
							<button
								type="button"
								onclick={() => onOpenPaper(paper.id)}
								class="text-left font-medium text-[var(--foreground)] hover:text-[var(--primary)] hover:underline"
							>
								{paper.title}
							</button>
							<p class="text-xs text-[var(--muted)]">
								{paper.authors.join(', ') || 'Authors not extracted'}
								{#if paper.year} · {paper.year}{/if}
								{#if paper.journal || paper.venue} · {paper.journal ?? paper.venue}{/if}
							</p>
							<div class="flex flex-wrap items-center gap-2 text-[11px] font-mono-data">
								<span
									class={`rounded px-1.5 py-0.5 ${
										paper.importStatus === 'scanned_warning'
											? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
											: paper.importStatus === 'error'
												? 'bg-[var(--danger-subtle)] text-[var(--danger)]'
												: 'bg-[var(--secondary)] text-[var(--primary)]'
									}`}
								>
									{paper.importStatus === 'scanned_warning' ? 'low text / scanned?' : paper.importStatus}
								</span>
								<span class="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[var(--muted)]">
									metadata: {paper.metadataStatus}
								</span>
								{#if paper.pageCount > 0}
									<span class="text-[var(--muted)]">{paper.pageCount} PDF pages</span>
								{/if}
								{#if paper.fileSize}
									<span class="text-[var(--muted)]">{formatBytes(paper.fileSize)}</span>
								{/if}
							</div>
						</div>
					</div>

					<div class="flex flex-wrap items-center gap-1.5 shrink-0">
						<button
							type="button"
							onclick={() => onOpenPaper(paper.id)}
							class="rounded border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:border-[var(--primary)]"
						>
							Open Reader
						</button>
						<button
							type="button"
							onclick={() => startEditMetadata(paper)}
							aria-label={`Edit metadata for ${paper.title}`}
							class="rounded border border-[var(--border)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
						>
							<Edit3 class="h-3.5 w-3.5" />
						</button>
						{#if paper.fileId}
							<button
								type="button"
								onclick={() => handleReprocess(paper)}
								title="Reprocess PDF text extraction"
								aria-label={`Reprocess ${paper.title}`}
								class="rounded border border-[var(--border)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
							>
								<RefreshCw class="h-3.5 w-3.5" />
							</button>
						{/if}
						<button
							type="button"
							onclick={() => handleDeleteSingle(paper.id)}
							aria-label={`Delete ${paper.title}`}
							class="rounded border border-[var(--border)] p-1.5 text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
						>
							<Trash2 class="h-3.5 w-3.5" />
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	<!-- Metadata Editor Modal -->
	{#if editingPaper}
		<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
			<div class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl space-y-4">
				<div class="flex items-center justify-between">
					<h3 class="font-editorial text-lg font-semibold">Edit Paper Metadata</h3>
					<button type="button" onclick={() => (editingPaper = null)} class="text-[var(--muted)]">
						<X class="h-4 w-4" />
					</button>
				</div>

				<div class="space-y-3 text-sm">
					<label class="block space-y-1">
						<span class="text-xs font-medium text-[var(--muted)]">Title</span>
						<input
							type="text"
							bind:value={editTitle}
							class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
						/>
					</label>
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="block space-y-1">
							<span class="text-xs font-medium text-[var(--muted)]">Authors (comma-separated)</span>
							<input
								type="text"
								bind:value={editAuthors}
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
							/>
						</label>
						<label class="block space-y-1">
							<span class="text-xs font-medium text-[var(--muted)]">Publication Year</span>
							<input
								type="text"
								bind:value={editYear}
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
							/>
						</label>
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="block space-y-1">
							<span class="text-xs font-medium text-[var(--muted)]">DOI</span>
							<input
								type="text"
								bind:value={editDoi}
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
							/>
						</label>
						<label class="block space-y-1">
							<span class="text-xs font-medium text-[var(--muted)]">Metadata Review Status</span>
							<select
								bind:value={editMetadataStatus}
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
							>
								<option value="unreviewed">Unreviewed</option>
								<option value="extracted">Extracted (auto)</option>
								<option value="doi_verified">DOI verified</option>
								<option value="user_verified">User verified</option>
							</select>
						</label>
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="block space-y-1">
							<span class="text-xs font-medium text-[var(--muted)]">Journal</span>
							<input
								type="text"
								bind:value={editJournal}
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
							/>
						</label>
						<label class="block space-y-1">
							<span class="text-xs font-medium text-[var(--muted)]">Conference / Venue</span>
							<input
								type="text"
								bind:value={editVenue}
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
							/>
						</label>
					</div>
					<label class="block space-y-1">
						<span class="text-xs font-medium text-[var(--muted)]">Keywords (comma-separated)</span>
						<input
							type="text"
							bind:value={editKeywords}
							class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
						/>
					</label>
					<label class="block space-y-1">
						<span class="text-xs font-medium text-[var(--muted)]">Abstract</span>
						<textarea
							rows={4}
							bind:value={editAbstract}
							class="w-full rounded border border-[var(--border)] bg-[var(--background)] p-2.5"
						></textarea>
					</label>
				</div>

				<div class="flex justify-end gap-2 pt-2">
					<button
						type="button"
						onclick={() => (editingPaper = null)}
						class="rounded border border-[var(--border)] px-3 py-1.5 text-sm"
					>
						Cancel
					</button>
					<button
						type="button"
						onclick={saveMetadataEdit}
						class="rounded bg-[var(--primary)] px-4 py-1.5 text-sm font-medium text-[var(--primary-foreground)]"
					>
						Save Metadata
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>
