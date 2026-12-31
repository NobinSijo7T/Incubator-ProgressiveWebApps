<script lang="ts">
	import { getDatabase } from '$lib/db/database';
	import {
		downloadImagesAsZip,
		downloadSingleImage,
		extractImagesFromAllPages,
		extractImagesFromPdfPage,
		type ExtractedPdfImage
	} from '$lib/pdf/image-extractor';
	import { openPdfDocumentForViewer, renderPdfPageToCanvas, type OpenedPdfViewerDoc } from '$lib/pdf/renderer';
	import { appState } from '$lib/stores/app-state.svelte';
	import type { NoteRecord, PageRecord, PaperRecord } from '$lib/types/domain';
	import { createId, nowIso } from '$lib/utils/id';
	import { normalizeForVerification } from '$lib/utils/text';
	import {
		ChevronLeft,
		ChevronRight,
		Download,
		FileWarning,
		Images,
		Loader2,
		Maximize2,
		Search,
		StickyNote,
		X,
		ZoomIn,
		ZoomOut
	} from '@lucide/svelte';
	import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

	interface Props {
		projectId: string;
		papers: PaperRecord[];
		notes: NoteRecord[];
		onNotesChanged: () => Promise<void>;
	}

	let { projectId, papers, notes, onNotesChanged }: Props = $props();

	let pages = $state<PageRecord[]>([]);
	let hasPdfBlob = $state(false);
	let pdfHandle = $state<OpenedPdfViewerDoc | null>(null);
	let pdfDoc = $state<PDFDocumentProxy | null>(null);
	let renderError = $state<string | null>(null);
	let loadingDoc = $state(false);
	let renderingPage = $state(false);
	let renderSeq = 0;
	let canvasEl = $state<HTMLCanvasElement | null>(null);
	let containerEl = $state<HTMLDivElement | null>(null);
	let zoomScale = $state(1.15);
	let activeRenderTask: RenderTask | null = null;

	let docSearchQuery = $state('');
	let noteTitle = $state('');
	let noteContent = $state('');

	// Image extraction state
	let autoExtractOnPageTurn = $state(true);
	let imageViewScope = $state<'page' | 'all'>('page');
	let imagesByPage = $state<Record<number, ExtractedPdfImage[]>>({});
	let extractingImages = $state(false);
	let extractProgressText = $state<string | null>(null);
	let extractError = $state<string | null>(null);
	let extractAbort = $state<AbortController | null>(null);
	let previewImage = $state<ExtractedPdfImage | null>(null);

	const currentPageImages = $derived(imagesByPage[appState.readerPageNumber] ?? []);
	const allExtractedImages = $derived(
		Object.keys(imagesByPage)
			.map(Number)
			.sort((a, b) => a - b)
			.flatMap((pageNum) => imagesByPage[pageNum] ?? [])
	);
	const displayedImages = $derived(
		imageViewScope === 'page' ? currentPageImages : allExtractedImages
	);

	const selectedPaper = $derived(
		papers.find((p) => p.id === appState.selectedPaperId) ?? papers[0] ?? null
	);

	const totalPages = $derived(
		Math.max(selectedPaper?.pageCount ?? 0, pages.length, 1)
	);

	const currentPageRecord = $derived(
		pages.find((p) => p.pageNumber === appState.readerPageNumber) ?? null
	);

	const pageNotes = $derived(
		notes.filter(
			(n) =>
				n.paperId === selectedPaper?.id &&
				(n.pageNumber === appState.readerPageNumber || n.pageNumber === null)
		)
	);

	const docSearchMatches = $derived.by(() => {
		const q = docSearchQuery.trim().toLowerCase();
		if (!q) return [];
		return pages
			.filter((p) => p.text.toLowerCase().includes(q))
			.map((p) => {
				const idx = p.text.toLowerCase().indexOf(q);
				const start = Math.max(0, idx - 50);
				const end = Math.min(p.text.length, idx + q.length + 70);
				return {
					pageNumber: p.pageNumber,
					snippet: p.text.slice(start, end)
				};
			});
	});

	const highlightedQuoteMatchedOnPage = $derived.by(() => {
		const quote = appState.readerHighlightQuote;
		const text = currentPageRecord?.text;
		if (!quote || !text) return false;
		return normalizeForVerification(text)
			.toLowerCase()
			.includes(normalizeForVerification(quote).toLowerCase());
	});

	$effect(() => {
		const paper = selectedPaper;
		if (!paper) {
			pages = [];
			hasPdfBlob = false;
			return;
		}

		if (appState.selectedPaperId !== paper.id) {
			appState.selectedPaperId = paper.id;
		}

		let cancelled = false;
		loadingDoc = true;
		renderingPage = false;
		(async () => {
			try {
				const db = getDatabase();
				const loadedPages = await db.pages.where('paperId').equals(paper.id).sortBy('pageNumber');
				const fileRec = await db.files.where('paperId').equals(paper.id).first();
				if (cancelled) return;

				pages = loadedPages;
				hasPdfBlob = Boolean(fileRec);
				renderError = null;
				imagesByPage = {};
				extractProgressText = null;
				extractError = null;
				previewImage = null;

				if (pdfHandle) {
					await pdfHandle.close().catch(() => undefined);
					pdfHandle = null;
					pdfDoc = null;
				}

				if (fileRec) {
					try {
						const handle = await openPdfDocumentForViewer(fileRec.blob);
						if (cancelled) {
							await handle.close().catch(() => undefined);
							return;
						}
						pdfHandle = handle;
						pdfDoc = handle.doc;
					} catch (err) {
						renderError =
							err instanceof Error ? err.message : 'Unable to render stored PDF binary.';
					}
				}
			} finally {
				if (!cancelled) {
					loadingDoc = false;
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const doc = pdfDoc;
		const canvas = canvasEl;
		const pageNum = appState.readerPageNumber;
		const scale = zoomScale;
		if (!doc || !canvas) return;
		const clamped = Math.min(Math.max(1, pageNum), doc.numPages);
		const seq = ++renderSeq;
		renderingPage = true;

		(async () => {
			try {
				activeRenderTask = await renderPdfPageToCanvas(
					doc,
					clamped,
					canvas,
					scale,
					activeRenderTask
				);
			} catch (err) {
				if (err && typeof err === 'object' && 'name' in err && err.name === 'RenderingCancelledException') {
					return;
				}
				renderError = err instanceof Error ? err.message : 'Page render failed.';
			} finally {
				if (seq === renderSeq) {
					renderingPage = false;
				}
			}
		})();
	});

	async function fitToWidth() {
		if (!pdfDoc || !containerEl) return;
		const page = await pdfDoc.getPage(Math.min(appState.readerPageNumber, pdfDoc.numPages));
		const baseViewport = page.getViewport({ scale: 1 });
		const available = Math.max(320, containerEl.clientWidth - 32);
		zoomScale = Math.round((available / baseViewport.width) * 100) / 100;
	}

	async function savePageNote() {
		if (!selectedPaper || !noteContent.trim()) return;
		const db = getDatabase();
		const ts = nowIso();
		await db.notes.put({
			id: createId('note'),
			projectId,
			paperId: selectedPaper.id,
			pageNumber: appState.readerPageNumber,
			title: noteTitle.trim() || `Note on PDF p.${appState.readerPageNumber}`,
			content: noteContent.trim(),
			linkedEvidenceIds: [],
			createdAt: ts,
			updatedAt: ts
		});
		noteTitle = '';
		noteContent = '';
		await onNotesChanged();
	}

	async function extractCurrentPageImages() {
		if (!pdfDoc || !selectedPaper || extractingImages) return;
		const pageNum = Math.min(Math.max(1, appState.readerPageNumber), pdfDoc.numPages);
		extractingImages = true;
		extractError = null;
		extractProgressText = `Scanning PDF page ${pageNum}...`;
		try {
			const found = await extractImagesFromPdfPage(pdfDoc, pageNum, selectedPaper.title);
			imagesByPage = { ...imagesByPage, [pageNum]: found };
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			extractError = err instanceof Error ? err.message : 'Failed to extract images from page.';
		} finally {
			extractingImages = false;
			extractProgressText = null;
		}
	}

	async function extractAllPaperImages() {
		if (!pdfDoc || !selectedPaper || extractingImages) return;
		extractingImages = true;
		extractError = null;
		imageViewScope = 'all';
		const controller = new AbortController();
		extractAbort = controller;
		extractProgressText = `Scanning PDF page 1 / ${pdfDoc.numPages}...`;

		try {
			const found = await extractImagesFromAllPages(pdfDoc, selectedPaper.title, {
				signal: controller.signal,
				onProgress: (current, total, count) => {
					extractProgressText = `Scanned PDF page ${current} / ${total} (${count} image${count === 1 ? '' : 's'} found)`;
				}
			});
			const grouped: Record<number, ExtractedPdfImage[]> = {};
			for (let p = 1; p <= pdfDoc.numPages; p++) {
				grouped[p] = [];
			}
			for (const img of found) {
				const bucket = grouped[img.pageNumber] ?? [];
				bucket.push(img);
				grouped[img.pageNumber] = bucket;
			}
			imagesByPage = grouped;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				extractProgressText = 'Extraction cancelled.';
			} else {
				extractError = err instanceof Error ? err.message : 'Failed to extract paper images.';
			}
		} finally {
			extractingImages = false;
			extractAbort = null;
			if (extractProgressText?.startsWith('Scanned')) {
				extractProgressText = null;
			}
		}
	}

	$effect(() => {
		const doc = pdfDoc;
		const pageNum = appState.readerPageNumber;
		const auto = autoExtractOnPageTurn;
		const paper = selectedPaper;
		if (!doc || !paper || !auto) return;
		const clamped = Math.min(Math.max(1, pageNum), doc.numPages);
		if (Object.prototype.hasOwnProperty.call(imagesByPage, clamped)) return;

		let cancelled = false;
		(async () => {
			try {
				const found = await extractImagesFromPdfPage(doc, clamped, paper.title);
				if (cancelled) return;
				imagesByPage = { ...imagesByPage, [clamped]: found };
			} catch {
				// Auto-extraction errors stay quiet; user can trigger manual scan
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	async function deleteNote(noteId: string) {
		await getDatabase().notes.delete(noteId);
		await onNotesChanged();
	}
</script>

<div class="space-y-4">
	{#if papers.length === 0}
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
			Import a paper in the Paper Library first to open the PDF Reader.
		</div>
	{:else if selectedPaper}
		<!-- Top reader controls -->
		<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
			<div class="flex flex-wrap items-center gap-2 min-w-0">
				<select
					value={selectedPaper.id}
					aria-label="Select paper to read"
					onchange={(e) => {
						appState.selectedPaperId = e.currentTarget.value;
						appState.readerPageNumber = 1;
						appState.readerHighlightQuote = null;
					}}
					class="max-w-xs truncate rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-sm font-medium"
				>
					{#each papers as p (p.id)}
						<option value={p.id}>{p.title}</option>
					{/each}
				</select>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<div class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-1 text-xs">
					<button
						type="button"
						disabled={appState.readerPageNumber <= 1}
						onclick={() => (appState.readerPageNumber = Math.max(1, appState.readerPageNumber - 1))}
						aria-label="Previous PDF page"
						class="p-1 disabled:opacity-40"
					>
						<ChevronLeft class="h-4 w-4" />
					</button>
					<span class="font-mono-data px-2">
						PDF Page {appState.readerPageNumber} / {totalPages}
					</span>
					<button
						type="button"
						disabled={appState.readerPageNumber >= totalPages}
						onclick={() =>
							(appState.readerPageNumber = Math.min(totalPages, appState.readerPageNumber + 1))}
						aria-label="Next PDF page"
						class="p-1 disabled:opacity-40"
					>
						<ChevronRight class="h-4 w-4" />
					</button>
				</div>

				<div class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-1 text-xs">
					<button
						type="button"
						onclick={() => (zoomScale = Math.max(0.5, Math.round((zoomScale - 0.15) * 100) / 100))}
						aria-label="Zoom out"
						class="p-1"
					>
						<ZoomOut class="h-4 w-4" />
					</button>
					<span class="font-mono-data px-1.5">{Math.round(zoomScale * 100)}%</span>
					<button
						type="button"
						onclick={() => (zoomScale = Math.min(2.5, Math.round((zoomScale + 0.15) * 100) / 100))}
						aria-label="Zoom in"
						class="p-1"
					>
						<ZoomIn class="h-4 w-4" />
					</button>
					<button
						type="button"
						onclick={fitToWidth}
						title="Fit page to container width"
						class="inline-flex items-center gap-1 border-l border-[var(--border)] pl-2 pr-1 text-[11px]"
					>
						<Maximize2 class="h-3.5 w-3.5" />
						Fit
					</button>
				</div>
			</div>
		</div>

		{#if appState.readerHighlightQuote}
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--primary)]/40 bg-[var(--secondary)] px-3 py-2 text-xs">
				<div>
					<span class="font-semibold text-[var(--primary)]">Inspecting Source Quote (PDF p.{appState.readerPageNumber}):</span>
					<span class="italic text-[var(--foreground)]"> “{appState.readerHighlightQuote}”</span>
					<span class="ml-2 font-mono-data text-[var(--muted)]">
						({highlightedQuoteMatchedOnPage ? 'Matched in extracted page text' : 'Not matched on this page'})
					</span>
				</div>
				<button
					type="button"
					onclick={() => (appState.readerHighlightQuote = null)}
					class="text-[var(--muted)] hover:text-[var(--foreground)]"
				>
					Clear highlight
				</button>
			</div>
		{/if}

		<!-- Split PDF Canvas + Extracted Text & Notes -->
		<div class="grid gap-4 lg:grid-cols-12">
			<!-- PDF Canvas Pane -->
			<div
				bind:this={containerEl}
				class="relative lg:col-span-7 min-h-[420px] rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4 overflow-auto max-h-[76vh] flex flex-col items-center"
			>
				{#if loadingDoc || (hasPdfBlob && renderingPage && !renderError)}
					<div
						role="status"
						aria-live="polite"
						class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[var(--surface-subtle)]/90 text-xs text-[var(--muted)] backdrop-blur-[2px]"
					>
						<Loader2 class="h-6 w-6 animate-spin text-[var(--primary)]" />
						<span>
							{loadingDoc
								? 'Loading PDF document...'
								: `Rendering PDF page ${appState.readerPageNumber}...`}
						</span>
					</div>
				{/if}

				{#if hasPdfBlob && !renderError}
					<canvas
						bind:this={canvasEl}
						class={`rounded shadow-sm bg-white transition-opacity duration-150 ${
							loadingDoc ? 'opacity-0' : 'opacity-100'
						}`}
					></canvas>
				{:else if renderError}
					<div class="flex flex-col items-center gap-2 py-12 text-center text-sm text-[var(--danger)]">
						<FileWarning class="h-6 w-6" />
						<p>{renderError}</p>
					</div>
				{:else if !loadingDoc}
					<div class="max-w-md py-12 text-center text-sm text-[var(--muted)] space-y-2">
						<p class="font-medium text-[var(--foreground)]">No local PDF file attached to this entry.</p>
						<p class="text-xs">
							This paper was added via {selectedPaper.metadataSource ?? 'bibliographic metadata'}. Attach a
							PDF in the Paper Library to view rendered pages.
						</p>
					</div>
				{/if}
			</div>

			<!-- Right Pane: Extracted Text, In-Document Search, Page Notes -->
			<div class="lg:col-span-5 space-y-4">
				<!-- Search within document -->
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
					<div class="relative">
						<Search class="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[var(--muted)]" />
						<input
							type="search"
							bind:value={docSearchQuery}
							placeholder="Search inside this paper..."
							aria-label="Search inside current paper"
							class="w-full rounded border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 py-1 text-sm"
						/>
					</div>
					{#if docSearchQuery.trim()}
						<div class="max-h-36 overflow-y-auto space-y-1.5 text-xs">
							{#if docSearchMatches.length === 0}
								<p class="text-[var(--muted)]">No matching passages found.</p>
							{:else}
								{#each docSearchMatches as m (m.pageNumber)}
									<button
										type="button"
										onclick={() => (appState.readerPageNumber = m.pageNumber)}
										class="block w-full rounded border border-[var(--border)] bg-[var(--background)] p-2 text-left hover:border-[var(--primary)]"
									>
										<span class="font-mono-data font-semibold text-[var(--primary)]">PDF p.{m.pageNumber}:</span>
										<span class="text-[var(--muted)]"> ...{m.snippet}...</span>
									</button>
								{/each}
							{/if}
						</div>
					{/if}
				</div>

				<!-- Extracted Page Text -->
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
					<div class="flex items-center justify-between text-xs">
						<span class="font-semibold text-[var(--foreground)]">
							Extracted Text · PDF Page {appState.readerPageNumber}
						</span>
						{#if currentPageRecord?.sectionHeading}
							<span class="rounded bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--primary)]">
								{currentPageRecord.sectionHeading}
							</span>
						{/if}
					</div>
					<div class="max-h-60 overflow-y-auto whitespace-pre-wrap rounded border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--foreground)]">
						{currentPageRecord?.text || 'No extracted text available for this page.'}
					</div>
				</div>

				<!-- Extracted Images & Figures -->
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h3 class="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
							<Images class="h-3.5 w-3.5 text-[var(--primary)]" />
							Extracted Images
						</h3>
						<label class="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--muted)]">
							<input
								type="checkbox"
								bind:checked={autoExtractOnPageTurn}
								class="accent-[var(--primary)]"
							/>
							Auto on page turn
						</label>
					</div>

					<div class="flex flex-wrap items-center gap-1.5 text-[11px]">
						<button
							type="button"
							disabled={!pdfDoc || extractingImages}
							onclick={extractCurrentPageImages}
							class="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 font-medium text-[var(--foreground)] hover:border-[var(--primary)] disabled:opacity-40"
						>
							Extract This Page
						</button>
						<button
							type="button"
							disabled={!pdfDoc || extractingImages}
							onclick={extractAllPaperImages}
							class="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 font-medium text-[var(--foreground)] hover:border-[var(--primary)] disabled:opacity-40"
						>
							Extract Whole Paper
						</button>
						{#if extractingImages && extractAbort}
							<button
								type="button"
								onclick={() => extractAbort?.abort()}
								class="rounded-full border border-[var(--danger)] px-2.5 py-1 text-[var(--danger)]"
							>
								Cancel
							</button>
						{/if}
						{#if displayedImages.length > 0 && selectedPaper}
							<button
								type="button"
								onclick={() => downloadImagesAsZip(displayedImages, selectedPaper.title)}
								class="ml-auto inline-flex items-center gap-1 rounded-full bg-[var(--primary)] px-2.5 py-1 font-medium text-[var(--primary-foreground)]"
							>
								<Download class="h-3 w-3" />
								ZIP ({displayedImages.length})
							</button>
						{/if}
					</div>

					<div class="flex gap-1 border-b border-[var(--border)] text-[11px]">
						<button
							type="button"
							onclick={() => (imageViewScope = 'page')}
							class={`px-2.5 py-1.5 transition-colors ${
								imageViewScope === 'page'
									? 'border-b-2 border-[var(--primary)] font-medium text-[var(--foreground)]'
									: 'text-[var(--muted)] hover:text-[var(--foreground)]'
							}`}
						>
							Page {appState.readerPageNumber} ({currentPageImages.length})
						</button>
						<button
							type="button"
							onclick={() => (imageViewScope = 'all')}
							class={`px-2.5 py-1.5 transition-colors ${
								imageViewScope === 'all'
									? 'border-b-2 border-[var(--primary)] font-medium text-[var(--foreground)]'
									: 'text-[var(--muted)] hover:text-[var(--foreground)]'
							}`}
						>
							Whole Paper ({allExtractedImages.length})
						</button>
					</div>

					{#if extractProgressText}
						<p class="text-[11px] font-mono-data text-[var(--muted)]">{extractProgressText}</p>
					{/if}
					{#if extractError}
						<p class="text-[11px] text-[var(--danger)]">{extractError}</p>
					{/if}

					{#if displayedImages.length === 0}
						<p class="rounded border border-dashed border-[var(--border)] bg-[var(--background)] p-3 text-[11px] text-[var(--muted)]">
							{#if !hasPdfBlob}
								Attach a PDF file to extract embedded images.
							{:else if imageViewScope === 'page'}
								No embedded raster images found on PDF page {appState.readerPageNumber}. Vector
								diagrams are rendered directly inside the page canvas.
							{:else}
								Click "Extract Whole Paper" to scan every page for embedded figures and images.
							{/if}
						</p>
					{:else}
						<div class="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1">
							{#each displayedImages as img (img.id)}
								<div class="group overflow-hidden rounded-md border border-[var(--border)] bg-[var(--background)]">
									<button
										type="button"
										onclick={() => (previewImage = img)}
										class="block w-full bg-white p-1"
										aria-label={`Preview image ${img.index} from PDF page ${img.pageNumber}`}
									>
										<img
											src={img.dataUrl}
											alt={`Extracted figure from PDF page ${img.pageNumber}`}
											class="h-24 w-full object-contain"
										/>
									</button>
									<div class="flex items-center justify-between gap-1 px-2 py-1 text-[10px] text-[var(--muted)]">
										<span class="font-mono-data">p.{img.pageNumber} · {img.width}×{img.height}</span>
										<button
											type="button"
											onclick={() => downloadSingleImage(img)}
											title="Download PNG"
											aria-label={`Download ${img.fileName}`}
											class="rounded p-0.5 text-[var(--foreground)] hover:text-[var(--primary)]"
										>
											<Download class="h-3 w-3" />
										</button>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Page Notes -->
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-3">
					<h3 class="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
						<StickyNote class="h-3.5 w-3.5 text-[var(--primary)]" />
						Notes on PDF Page {appState.readerPageNumber}
					</h3>
					<div class="space-y-2">
						<input
							type="text"
							bind:value={noteTitle}
							placeholder="Note title (optional)"
							class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs"
						/>
						<textarea
							rows={3}
							bind:value={noteContent}
							placeholder="Record observations, methodological caveats, or page quotes..."
							class="w-full rounded border border-[var(--border)] bg-[var(--background)] p-2 text-xs"
						></textarea>
						<button
							type="button"
							disabled={!noteContent.trim()}
							onclick={savePageNote}
							class="rounded bg-[var(--primary)] px-3 py-1 text-xs font-medium text-[var(--primary-foreground)] disabled:opacity-50"
						>
							Save Page Note
						</button>
					</div>

					{#if pageNotes.length > 0}
						<div class="space-y-2 border-t border-[var(--border)] pt-2">
							{#each pageNotes as note (note.id)}
								<div class="rounded border border-[var(--border)] bg-[var(--background)] p-2 text-xs">
									<div class="flex items-center justify-between gap-2">
										<span class="font-medium text-[var(--foreground)]">{note.title}</span>
										<button
											type="button"
											onclick={() => deleteNote(note.id)}
											class="text-[11px] text-[var(--muted)] hover:text-[var(--danger)]"
										>
											Delete
										</button>
									</div>
									<p class="mt-1 whitespace-pre-wrap text-[var(--muted)]">{note.content}</p>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>

{#if previewImage}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
		aria-label={`Image preview from PDF page ${previewImage.pageNumber}`}
	>
		<div class="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
			<div class="flex items-center justify-between border-b border-[var(--border)] px-4 py-3 text-xs">
				<span class="font-mono-data text-[var(--foreground)]">
					{previewImage.fileName} · PDF p.{previewImage.pageNumber} ({previewImage.width}×{previewImage.height}px)
				</span>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => previewImage && downloadSingleImage(previewImage)}
						class="inline-flex items-center gap-1 rounded-full bg-[var(--primary)] px-3 py-1 font-medium text-[var(--primary-foreground)]"
					>
						<Download class="h-3.5 w-3.5" />
						Download PNG
					</button>
					<button
						type="button"
						onclick={() => (previewImage = null)}
						aria-label="Close image preview"
						class="rounded-full p-1 text-[var(--muted)] hover:bg-[var(--ghost-bg)] hover:text-[var(--foreground)]"
					>
						<X class="h-4 w-4" />
					</button>
				</div>
			</div>
			<div class="flex max-h-[75vh] items-center justify-center overflow-auto bg-white p-6">
				<img
					src={previewImage.dataUrl}
					alt={`Full preview from PDF page ${previewImage.pageNumber}`}
					class="max-h-[68vh] w-auto object-contain"
				/>
			</div>
		</div>
	</div>
{/if}
