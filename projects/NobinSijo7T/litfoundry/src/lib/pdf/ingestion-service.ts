import type { LitFoundryDB } from '$lib/db/database';
import { getDatabase } from '$lib/db/database';
import { savePaperIngestionBundle } from '$lib/db/repositories';
import {
	extractFromProvider,
	extractPdfBytes,
	type ExtractionProgress,
	type PdfPageTextProvider
} from '$lib/pdf/extractor';
import { computeSha256Hex, findDuplicatePaper, validatePdfInput } from '$lib/pdf/validator';
import type { PaperRecord, StoredFileRecord } from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';
import { readBlobAsArrayBuffer } from '$lib/utils/blob';

export interface IngestPdfOptions {
	projectId: string;
	file: {
		name: string;
		size: number;
		type?: string;
		arrayBuffer: () => Promise<ArrayBuffer>;
	};
	signal?: AbortSignal;
	onProgress?: (progress: ExtractionProgress) => void;
	customProvider?: PdfPageTextProvider;
	allowDuplicate?: boolean;
	db?: LitFoundryDB;
}

export interface IngestPdfResult {
	paper: PaperRecord;
	duplicateWarning: string | null;
	warningMessage: string | null;
}

export async function ingestPdfFile(options: IngestPdfOptions): Promise<IngestPdfResult> {
	const db = options.db ?? getDatabase();
	const validation = await validatePdfInput(options.file);
	if (!validation.valid || !validation.buffer) {
		throw new Error(validation.error ?? 'Invalid PDF file.');
	}

	if (options.signal?.aborted) {
		throw new DOMException('PDF import cancelled.', 'AbortError');
	}

	const checksum = await computeSha256Hex(validation.buffer);
	const existingPapers = await db.papers.where('projectId').equals(options.projectId).toArray();
	const duplicate = findDuplicatePaper(existingPapers, { checksum });

	if (duplicate && !options.allowDuplicate) {
		throw new Error(
			`Duplicate PDF detected: "${duplicate.paper.title}" already has matching SHA-256 checksum.`
		);
	}

	const paperId = createId('pap');
	const fileId = createId('file');
	const ts = nowIso();
	const bytes = new Uint8Array(validation.buffer);

	const extraction = options.customProvider
		? await extractFromProvider(paperId, options.customProvider, {
				signal: options.signal,
				onProgress: options.onProgress
			})
		: await extractPdfBytes(paperId, bytes, {
				signal: options.signal,
				onProgress: options.onProgress
			});

	const fallbackTitle = options.file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
	const title = extraction.metadata.title || fallbackTitle || 'Untitled PDF';

	const doiDuplicate = extraction.metadata.doi
		? findDuplicatePaper(existingPapers, { doi: extraction.metadata.doi, title })
		: findDuplicatePaper(existingPapers, { title });

	const duplicateWarning = duplicate
		? `Identical file checksum matches "${duplicate.paper.title}".`
		: doiDuplicate
			? `Possible duplicate (${doiDuplicate.reason}) of "${doiDuplicate.paper.title}".`
			: null;

	const paper: PaperRecord = {
		id: paperId,
		projectId: options.projectId,
		title,
		authors: extraction.metadata.authors,
		year: extraction.metadata.year,
		doi: extraction.metadata.doi,
		abstract: extraction.metadata.abstract,
		journal: null,
		venue: null,
		keywords: extraction.metadata.keywords,
		references: [],
		pageCount: extraction.metadata.pageCount,
		fileId,
		fileName: options.file.name,
		fileSize: options.file.size,
		checksum,
		importStatus: extraction.importStatus,
		importError: extraction.warningMessage,
		metadataStatus: 'extracted',
		metadataSource: 'PDF embedded metadata & page 1 heuristic',
		createdAt: ts,
		updatedAt: ts
	};

	const storedFile: StoredFileRecord = {
		id: fileId,
		paperId,
		filename: options.file.name,
		blob: new Blob([validation.buffer], { type: 'application/pdf' }),
		mimeType: 'application/pdf',
		size: options.file.size,
		checksum,
		createdAt: ts
	};

	await savePaperIngestionBundle(
		{
			paper,
			file: storedFile,
			pages: extraction.pages,
			chunks: extraction.chunks
		},
		db
	);

	return {
		paper,
		duplicateWarning,
		warningMessage: extraction.warningMessage
	};
}

export async function reprocessStoredPaper(
	paperId: string,
	options: {
		signal?: AbortSignal;
		onProgress?: (progress: ExtractionProgress) => void;
		customProvider?: PdfPageTextProvider;
		db?: LitFoundryDB;
	} = {}
): Promise<{ paper: PaperRecord; warningMessage: string | null }> {
	const db = options.db ?? getDatabase();
	const paper = await db.papers.get(paperId);
	if (!paper) {
		throw new Error(`Paper not found: ${paperId}`);
	}
	const fileRecord = await db.files.where('paperId').equals(paperId).first();
	if (!fileRecord) {
		throw new Error('Cannot reprocess paper because no original PDF file is stored locally.');
	}

	const buffer = await readBlobAsArrayBuffer(fileRecord.blob);
	const bytes = new Uint8Array(buffer);
	const extraction = options.customProvider
		? await extractFromProvider(paperId, options.customProvider, {
				signal: options.signal,
				onProgress: options.onProgress
			})
		: await extractPdfBytes(paperId, bytes, {
				signal: options.signal,
				onProgress: options.onProgress
			});

	const updatedPaper: PaperRecord = {
		...paper,
		pageCount: extraction.metadata.pageCount,
		importStatus: extraction.importStatus,
		importError: extraction.warningMessage,
		updatedAt: nowIso()
	};

	await savePaperIngestionBundle(
		{
			paper: updatedPaper,
			pages: extraction.pages,
			chunks: extraction.chunks
		},
		db
	);

	return {
		paper: updatedPaper,
		warningMessage: extraction.warningMessage
	};
}
