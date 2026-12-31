import { APP_CONFIG } from '$lib/config/app-config';
import { normalizeDoi } from '$lib/metadata/doi';
import { chunkPages, detectSectionHeading } from '$lib/pdf/chunker';
import type { ChunkRecord, PageRecord, PaperImportStatus } from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';
import { cleanExtractedPageText } from '$lib/utils/text';

export interface ExtractionProgress {
	currentPage: number;
	totalPages: number;
	stage: 'loading' | 'extracting' | 'chunking';
}

export interface ExtractedMetadataGuess {
	title: string | null;
	authors: string[];
	year: number | null;
	doi: string | null;
	abstract: string | null;
	keywords: string[];
	pageCount: number;
}

export interface PdfExtractionResult {
	pages: PageRecord[];
	chunks: ChunkRecord[];
	metadata: ExtractedMetadataGuess;
	importStatus: PaperImportStatus;
	isLikelyScanned: boolean;
	warningMessage: string | null;
}

export interface PdfPageTextProvider {
	numPages: number;
	getMetadata(): Promise<{
		info?: Record<string, unknown>;
	}>;
	getPageText(pageNumber: number): Promise<string>;
	destroy?: () => Promise<void> | void;
}

export function isLikelyScannedDocument(pages: PageRecord[]): boolean {
	if (pages.length === 0) return true;
	const substantialPages = pages.filter(
		(p) => p.charCount >= APP_CONFIG.pdf.minTextCharsPerPageForScanWarning
	).length;
	const ratio = substantialPages / pages.length;
	return ratio < APP_CONFIG.pdf.minSubstantialPagesRatio;
}

export function inferMetadataFromFirstPage(
	firstPageText: string,
	pdfInfo: Record<string, unknown> | undefined,
	pageCount: number
): ExtractedMetadataGuess {
	const rawTitle = typeof pdfInfo?.Title === 'string' ? pdfInfo.Title.trim() : '';
	const rawAuthor = typeof pdfInfo?.Author === 'string' ? pdfInfo.Author.trim() : '';
	const rawKeywords = typeof pdfInfo?.Keywords === 'string' ? pdfInfo.Keywords.trim() : '';

	const lines = firstPageText
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);

	// Heuristic title only from first non-trivial header line if PDF metadata lacked one
	const inferredTitle =
		rawTitle.length >= 4
			? rawTitle
			: (lines.find((l) => l.length >= 12 && l.length <= 200 && !/^arxiv:/i.test(l)) ?? null);

	const authors = rawAuthor
		? rawAuthor
				.split(/[;,]|\band\b/i)
				.map((a) => a.trim())
				.filter((a) => a.length > 1)
		: [];

	const keywords = rawKeywords
		? rawKeywords
				.split(/[;,]/)
				.map((k) => k.trim())
				.filter(Boolean)
		: [];

	// Extract DOI if explicitly written on page 1
	const doiMatch = firstPageText.match(/\b(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)\b/i);
	const doi = doiMatch?.[1] ? normalizeDoi(doiMatch[1]) : null;

	// Extract year if explicitly present in PDF CreationDate or page 1 header
	let year: number | null = null;
	const creationDate = typeof pdfInfo?.CreationDate === 'string' ? pdfInfo.CreationDate : '';
	const creationYearMatch = creationDate.match(/D:(\d{4})/);
	if (creationYearMatch?.[1]) {
		const parsed = Number(creationYearMatch[1]);
		if (parsed >= 1950 && parsed <= 2100) year = parsed;
	} else {
		const textYearMatch = firstPageText.slice(0, 1000).match(/\b(19\d{2}|20[0-3]\d)\b/);
		if (textYearMatch?.[1]) {
			year = Number(textYearMatch[1]);
		}
	}

	let abstract: string | null = null;
	const abstractMatch = firstPageText.match(
		/\bAbstract[:.\s\n]+([\s\S]{40,1800}?)(?=\n\s*(?:1\.?\s+Introduction|Keywords|Index Terms|I\.\s+Introduction)\b|\n\n)/i
	);
	if (abstractMatch?.[1]) {
		abstract = cleanExtractedPageText(abstractMatch[1]);
	}

	return {
		title: inferredTitle,
		authors,
		year,
		doi,
		abstract,
		keywords,
		pageCount
	};
}

export async function extractFromProvider(
	paperId: string,
	provider: PdfPageTextProvider,
	options: {
		signal?: AbortSignal;
		onProgress?: (progress: ExtractionProgress) => void;
	} = {}
): Promise<PdfExtractionResult> {
	const totalPages = provider.numPages;
	const pages: PageRecord[] = [];
	let runningOffset = 0;

	const meta = await provider.getMetadata().catch(() => ({ info: undefined }));

	for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
		if (options.signal?.aborted) {
			throw new DOMException('PDF extraction cancelled by user.', 'AbortError');
		}
		options.onProgress?.({ currentPage: pageNumber, totalPages, stage: 'extracting' });

		let text: string;
		let status: PageRecord['extractionStatus'] = 'extracted';
		try {
			const rawText = await provider.getPageText(pageNumber);
			text = cleanExtractedPageText(rawText);
			if (text.length < APP_CONFIG.pdf.minTextCharsPerPageForScanWarning) {
				status = 'low_text';
			}
		} catch {
			status = 'failed';
			text = '';
		}

		const startOffset = runningOffset;
		const endOffset = runningOffset + text.length;
		runningOffset = endOffset + 1;

		pages.push({
			id: createId('pg'),
			paperId,
			pageNumber,
			text,
			charCount: text.length,
			startOffset,
			endOffset,
			sectionHeading: detectSectionHeading(text),
			extractionStatus: status,
			extractedAt: nowIso()
		});
	}

	if (options.signal?.aborted) {
		throw new DOMException('PDF extraction cancelled by user.', 'AbortError');
	}

	options.onProgress?.({ currentPage: totalPages, totalPages, stage: 'chunking' });
	const chunks = chunkPages(paperId, pages);
	const isLikelyScanned = isLikelyScannedDocument(pages);
	const metadata = inferMetadataFromFirstPage(pages[0]?.text ?? '', meta.info, totalPages);

	return {
		pages,
		chunks,
		metadata,
		importStatus: isLikelyScanned ? 'scanned_warning' : 'ready',
		isLikelyScanned,
		warningMessage: isLikelyScanned
			? 'Low extractable text detected across pages. This PDF may contain scanned images without an embedded text layer.'
			: null
	};
}

let workerInitialized = false;

export async function createPdfJsProvider(bytes: Uint8Array): Promise<PdfPageTextProvider> {
	const pdfjsLib = await import('pdfjs-dist');
	if (!workerInitialized && typeof Worker !== 'undefined') {
		const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
		pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
		workerInitialized = true;
	}

	const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
	const pdfDoc = await loadingTask.promise;

	return {
		numPages: pdfDoc.numPages,
		async getMetadata() {
			const meta = await pdfDoc.getMetadata();
			return { info: (meta?.info as Record<string, unknown> | undefined) ?? undefined };
		},
		async getPageText(pageNumber: number) {
			const page = await pdfDoc.getPage(pageNumber);
			const textContent = await page.getTextContent();
			const lines: string[] = [];
			let lastY: number | null = null;
			let lineParts: string[] = [];

			for (const item of textContent.items) {
				if (!('str' in item)) continue;
				const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
				const y = textItem.transform?.[5] ?? null;
				if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
					if (lineParts.length > 0) {
						lines.push(lineParts.join(' ').trim());
						lineParts = [];
					}
					if (Math.abs(y - lastY) > 16) {
						lines.push('');
					}
				}
				if (textItem.str) {
					lineParts.push(textItem.str);
				}
				if (textItem.hasEOL && lineParts.length > 0) {
					lines.push(lineParts.join(' ').trim());
					lineParts = [];
				}
				if (y !== null) lastY = y;
			}
			if (lineParts.length > 0) {
				lines.push(lineParts.join(' ').trim());
			}
			return lines.join('\n');
		},
		async destroy() {
			await loadingTask.destroy();
		}
	};
}

export async function extractPdfBytes(
	paperId: string,
	bytes: Uint8Array,
	options: {
		signal?: AbortSignal;
		onProgress?: (progress: ExtractionProgress) => void;
	} = {}
): Promise<PdfExtractionResult> {
	const provider = await createPdfJsProvider(bytes);
	try {
		return await extractFromProvider(paperId, provider, options);
	} finally {
		await provider.destroy?.();
	}
}
