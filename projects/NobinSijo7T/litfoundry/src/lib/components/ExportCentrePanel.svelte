<script lang="ts">
	import {
		buildProjectBackupPayload,
		exportCollectionBibtex,
		exportComparisonCsv,
		exportProjectAsZipBlob,
		exportProjectMarkdownReport,
		importValidatedBackup,
		validateBackupJson,
		type BackupValidationSummary
	} from '$lib/export/exporter';
	import { getDatabase } from '$lib/db/database';
	import type {
		PaperProfileRecord,
		PaperRecord,
		ResearchGapRecord,
		ResearchProject
	} from '$lib/types/domain';
	import JSZip from 'jszip';
	import { SvelteMap } from 'svelte/reactivity';
	import { AlertTriangle, CheckCircle2, Download, Upload } from '@lucide/svelte';

	interface Props {
		project: ResearchProject;
		papers: PaperRecord[];
		profiles: PaperProfileRecord[];
		gaps: ResearchGapRecord[];
		onRestored: (restoredProjectId: string) => Promise<void>;
	}

	let { project, papers, profiles, gaps, onRestored }: Props = $props();

	let includePdfFilesInZip = $state(false);
	let exportStatus = $state<string | null>(null);
	let importValidation = $state<BackupValidationSummary | null>(null);
	let attachedZipPdfs = $state<SvelteMap<string, Blob>>(new SvelteMap());
	let importError = $state<string | null>(null);
	let importSuccess = $state<string | null>(null);

	function triggerDownload(filename: string, content: Blob | string, mimeType: string) {
		const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
	}

	function safeSlug(name: string): string {
		return name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') || 'project';
	}

	async function exportMarkdown() {
		const md = exportProjectMarkdownReport({ project, papers, profiles, gaps });
		triggerDownload(`${safeSlug(project.title)}-review.md`, md, 'text/markdown;charset=utf-8');
		exportStatus = 'Exported Markdown literature review.';
	}

	async function exportCsv() {
		const csv = exportComparisonCsv(papers, profiles);
		triggerDownload(`${safeSlug(project.title)}-comparison.csv`, csv, 'text/csv;charset=utf-8');
		exportStatus = 'Exported CSV comparison matrix.';
	}

	async function exportBibtex() {
		const bib = exportCollectionBibtex(papers);
		triggerDownload(`${safeSlug(project.title)}.bib`, bib, 'application/x-bibtex;charset=utf-8');
		exportStatus = 'Exported BibTeX bibliography.';
	}

	async function exportGraphJson() {
		const db = getDatabase();
		const [nodes, edges] = await Promise.all([
			db.graphNodes.where('projectId').equals(project.id).toArray(),
			db.graphEdges.where('projectId').equals(project.id).toArray()
		]);
		triggerDownload(
			`${safeSlug(project.title)}-graph.json`,
			JSON.stringify({ nodes, edges }, null, 2),
			'application/json'
		);
		exportStatus = 'Exported Evidence Graph JSON.';
	}

	async function exportBackupJson() {
		const { backup } = await buildProjectBackupPayload(project.id, { includePdfFiles: false });
		triggerDownload(
			`${safeSlug(project.title)}-backup.json`,
			JSON.stringify(backup, null, 2),
			'application/json'
		);
		exportStatus = 'Exported JSON project backup (no API keys included).';
	}

	async function exportZipArchive() {
		const zipBlob = await exportProjectAsZipBlob(project.id, {
			includePdfFiles: includePdfFilesInZip
		});
		triggerDownload(`${safeSlug(project.title)}-archive.zip`, zipBlob, 'application/zip');
		exportStatus = includePdfFilesInZip
			? 'Exported ZIP project backup including stored PDFs (no API keys included).'
			: 'Exported ZIP project backup (no API keys included).';
	}

	async function handleBackupFileSelection(file: File) {
		importError = null;
		importSuccess = null;
		importValidation = null;
		attachedZipPdfs = new SvelteMap();

		try {
			if (file.name.toLowerCase().endsWith('.zip')) {
				const zip = await JSZip.loadAsync(await file.arrayBuffer());
				const jsonFile = zip.file('project-backup.json');
				if (!jsonFile) {
					importError = 'ZIP archive is missing "project-backup.json".';
					return;
				}
				const rawJson = await jsonFile.async('string');
				const validation = await validateBackupJson(rawJson);
				if (!validation.valid || !validation.backup) {
					importError = validation.error ?? 'Backup validation failed.';
					return;
				}
				const pdfMap = new SvelteMap<string, Blob>();
				for (const p of validation.backup.papers) {
					if (!p.fileName) continue;
					const candidate = zip.file(`pdfs/${p.id}-${p.fileName}`);
					if (candidate) {
						const bytes = await candidate.async('arraybuffer');
						pdfMap.set(p.id, new Blob([bytes], { type: 'application/pdf' }));
					}
				}
				attachedZipPdfs = pdfMap;
				importValidation = validation;
			} else {
				const rawJson = await file.text();
				const validation = await validateBackupJson(rawJson);
				if (!validation.valid) {
					importError = validation.error ?? 'Backup validation failed.';
					return;
				}
				importValidation = validation;
			}
		} catch (err) {
			importError = err instanceof Error ? err.message : 'Unable to inspect backup file.';
		}
	}

	async function confirmImport(strategy: 'import_as_copy' | 'overwrite_existing') {
		if (!importValidation?.backup) return;
		importError = null;
		try {
			const restored = await importValidatedBackup($state.snapshot(importValidation.backup), {
				conflictStrategy: strategy,
				attachedPdfs: new Map(attachedZipPdfs.entries())
			});
			importSuccess = `Restored project "${restored.title}".`;
			importValidation = null;
			attachedZipPdfs = new SvelteMap();
			await onRestored(restored.id);
		} catch (err) {
			importError = err instanceof Error ? err.message : 'Import failed; existing data preserved.';
		}
	}
</script>

<div class="space-y-6">
	<div class="border-b border-[var(--border)] pb-4">
		<h2 class="font-editorial text-2xl font-semibold">Export & Backup Centre</h2>
		<p class="mt-1 text-sm text-[var(--muted)]">
			Export literature-review artifacts or full portable project backups. Cloud API keys are never
			written to exports or IndexedDB backups.
		</p>
	</div>

	<div class="grid gap-4 md:grid-cols-2">
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
			<h3 class="font-semibold text-[var(--foreground)]">Literature Review & Data Exports</h3>
			<div class="grid gap-2 sm:grid-cols-2 text-xs">
				<button
					type="button"
					onclick={exportMarkdown}
					class="inline-flex items-center justify-center gap-1.5 rounded border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--primary)]"
				>
					<Download class="h-3.5 w-3.5" /> Markdown Report
				</button>
				<button
					type="button"
					onclick={exportCsv}
					class="inline-flex items-center justify-center gap-1.5 rounded border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--primary)]"
				>
					<Download class="h-3.5 w-3.5" /> Comparison CSV
				</button>
				<button
					type="button"
					onclick={exportBibtex}
					class="inline-flex items-center justify-center gap-1.5 rounded border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--primary)]"
				>
					<Download class="h-3.5 w-3.5" /> BibTeX (.bib)
				</button>
				<button
					type="button"
					onclick={exportGraphJson}
					class="inline-flex items-center justify-center gap-1.5 rounded border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--primary)]"
				>
					<Download class="h-3.5 w-3.5" /> Graph JSON
				</button>
			</div>

			<div class="border-t border-[var(--border)] pt-3 space-y-2.5">
				<label class="flex items-center gap-2 text-xs text-[var(--foreground)]">
					<input type="checkbox" bind:checked={includePdfFilesInZip} class="accent-[var(--primary)]" />
					Include original stored PDF binaries inside ZIP backup
				</label>
				<div class="flex flex-wrap gap-2 text-xs">
					<button
						type="button"
						onclick={exportBackupJson}
						class="inline-flex items-center gap-1.5 rounded bg-[var(--secondary)] px-3 py-2 font-medium text-[var(--primary)] hover:border-[var(--primary)]"
					>
						<Download class="h-3.5 w-3.5" /> Export JSON Backup
					</button>
					<button
						type="button"
						onclick={exportZipArchive}
						class="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3 py-2 font-medium text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
					>
						<Download class="h-3.5 w-3.5" /> Export ZIP Archive
					</button>
				</div>
			</div>

			{#if exportStatus}
				<p class="text-xs text-[var(--success)]">{exportStatus}</p>
			{/if}
		</div>

		<!-- Restore / Import Backup -->
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
			<h3 class="font-semibold text-[var(--foreground)]">Import / Restore Project Backup</h3>
			<p class="text-xs text-[var(--muted)]">
				Select a previously exported <code>.json</code> or <code>.zip</code> LitFoundry backup.
				Format and schema version are validated before modifying local storage.
			</p>

			<label class="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-medium hover:border-[var(--primary)]">
				<Upload class="h-3.5 w-3.5" />
				Choose Backup File (.json / .zip)
				<input
					type="file"
					accept=".json,.zip,application/json,application/zip"
					class="sr-only"
					onchange={(e) => {
						const f = e.currentTarget.files?.[0];
						if (f) void handleBackupFileSelection(f);
						e.currentTarget.value = '';
					}}
				/>
			</label>

			{#if importError}
				<div class="rounded border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-2.5 text-xs text-[var(--danger)]">
					{importError}
				</div>
			{/if}

			{#if importSuccess}
				<div class="flex items-center gap-1.5 rounded border border-[var(--success)]/40 bg-[var(--success-subtle)] p-2.5 text-xs text-[var(--success)]">
					<CheckCircle2 class="h-4 w-4" />
					{importSuccess}
				</div>
			{/if}

			{#if importValidation?.valid && importValidation.summary}
				<div class="rounded border border-[var(--border)] bg-[var(--background)] p-3 text-xs space-y-2">
					<p class="font-semibold text-[var(--foreground)]">
						Validated Backup: {importValidation.summary.projectTitle}
					</p>
					<p class="text-[var(--muted)]">
						{importValidation.summary.paperCount} papers · {importValidation.summary.profileCount} profiles ·
						{importValidation.summary.gapCount} gaps · {importValidation.summary.noteCount} notes
						{#if attachedZipPdfs.size > 0}
							· {attachedZipPdfs.size} PDF file(s) included
						{/if}
					</p>

					{#if importValidation.existingProjectConflict}
						<div class="flex items-start gap-1.5 rounded bg-[var(--accent-subtle)] p-2 text-[var(--foreground)]">
							<AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
							<span>A project with this ID already exists locally. Choose how to proceed:</span>
						</div>
					{/if}

					<div class="flex flex-wrap gap-2 pt-1">
						<button
							type="button"
							onclick={() => confirmImport('import_as_copy')}
							class="rounded bg-[var(--primary)] px-3 py-1.5 font-medium text-[var(--primary-foreground)]"
						>
							Import as New Copy
						</button>
						{#if importValidation.existingProjectConflict}
							<button
								type="button"
								onclick={() => confirmImport('overwrite_existing')}
								class="rounded border border-[var(--danger)] px-3 py-1.5 font-medium text-[var(--danger)]"
							>
								Overwrite Existing Project
							</button>
						{/if}
						<button
							type="button"
							onclick={() => (importValidation = null)}
							class="rounded border border-[var(--border)] px-3 py-1.5"
						>
							Cancel
						</button>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>
