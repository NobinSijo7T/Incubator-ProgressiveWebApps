import { buildSyntheticPdfBytes } from '$lib/demo/sample-project';
import { chunkPages, detectSectionHeading } from '$lib/pdf/chunker';
import { extractFromProvider, isLikelyScannedDocument } from '$lib/pdf/extractor';
import {
	computeSha256Hex,
	findDuplicatePaper,
	hasPdfMagicHeader,
	validatePdfInput
} from '$lib/pdf/validator';
import type { PageRecord, PaperRecord } from '$lib/types/domain';
import { cleanExtractedPageText } from '$lib/utils/text';
import { describe, expect, it } from 'vitest';

describe('PDF validation and deduplication', () => {
	it('accepts valid PDF signature and rejects non-PDF bytes', async () => {
		const validBytes = buildSyntheticPdfBytes(['Page 1 research content']);
		expect(hasPdfMagicHeader(validBytes)).toBe(true);

		const ok = await validatePdfInput({
			name: 'sample.pdf',
			size: validBytes.byteLength,
			type: 'application/pdf',
			arrayBuffer: async () => validBytes.buffer.slice(0) as ArrayBuffer
		});
		expect(ok.valid).toBe(true);

		const badBytes = new TextEncoder().encode('NOT A PDF DOCUMENT');
		const bad = await validatePdfInput({
			name: 'fake.pdf',
			size: badBytes.byteLength,
			type: 'application/pdf',
			arrayBuffer: async () => badBytes.buffer.slice(0) as ArrayBuffer
		});
		expect(bad.valid).toBe(false);
		expect(bad.error).toContain('signature');
	});

	it('computes deterministic SHA-256 checksums and detects duplicates', async () => {
		const bytes = new TextEncoder().encode('%PDF-1.4 sample').buffer as ArrayBuffer;
		const hash1 = await computeSha256Hex(bytes);
		const hash2 = await computeSha256Hex(bytes);
		expect(hash1).toBe(hash2);
		expect(hash1).toHaveLength(64);

		const existing: PaperRecord[] = [
			{
				id: 'pap_1',
				projectId: 'proj_1',
				title: 'A Study on Local Retrieval',
				authors: ['Alice'],
				year: 2025,
				doi: '10.1000/abc',
				abstract: null,
				journal: null,
				venue: null,
				keywords: [],
				references: [],
				pageCount: 5,
				fileId: 'f_1',
				fileName: 'a.pdf',
				fileSize: 100,
				checksum: hash1,
				importStatus: 'ready',
				importError: null,
				metadataStatus: 'extracted',
				metadataSource: null,
				createdAt: '2026-01-01T00:00:00Z',
				updatedAt: '2026-01-01T00:00:00Z'
			}
		];

		expect(findDuplicatePaper(existing, { checksum: hash1 })?.reason).toBe('checksum');
		expect(findDuplicatePaper(existing, { doi: '10.1000/ABC' })?.reason).toBe('doi');
		expect(
			findDuplicatePaper(existing, { title: '  a study on local retrieval  ' })?.reason
		).toBe('title');
		expect(findDuplicatePaper(existing, { title: 'Different Paper Title' })).toBeNull();
	});
});

describe('Text cleaning, scanned PDF detection, and chunking', () => {
	it('cleans soft hyphens and detects academic section headings', () => {
		expect(cleanExtractedPageText('re\u00ADsearch   syn\u200Bthesis\r\n\r\n\r\nend')).toBe(
			'research synthesis\n\nend'
		);
		expect(detectSectionHeading('1. Introduction\nThis paper explores...')).toBe('Introduction');
		expect(detectSectionHeading('3.2 Methodology\nWe trained...')).toBeNull();
		expect(detectSectionHeading('Methodology\nWe trained...')).toBe('Methodology');
	});

	it('preserves 1-based page numbers and creates bounded overlapping chunks', () => {
		const longPara =
			'Sentence one describes the methodology in detail with citation [1]. '.repeat(35);
		const pages: PageRecord[] = [
			{
				id: 'pg_1',
				paperId: 'pap_1',
				pageNumber: 1,
				text: `Abstract\nShort overview.\n\nMethodology\n${longPara}`,
				charCount: longPara.length + 40,
				startOffset: 0,
				endOffset: longPara.length + 40,
				sectionHeading: 'Abstract',
				extractionStatus: 'extracted',
				extractedAt: '2026-01-01T00:00:00Z'
			}
		];

		const chunks = chunkPages('pap_1', pages, {
			targetTokensEstimate: 200,
			maxTokensEstimate: 250,
			overlapRatio: 0.15,
			charsPerTokenEstimate: 4
		});

		expect(chunks.length).toBeGreaterThan(1);
		expect(chunks.every((c) => c.pageNumber === 1)).toBe(true);
		expect(chunks.every((c) => c.tokenEstimate > 0)).toBe(true);
		expect(chunks[0]!.chunkIndex).toBe(0);
		expect(chunks[1]!.chunkIndex).toBe(1);
	});

	it('flags scanned PDFs when extractable text is sparse', async () => {
		const result = await extractFromProvider('pap_scan', {
			numPages: 3,
			getMetadata: async () => ({ info: {} }),
			getPageText: async () => '   '
		});
		expect(isLikelyScannedDocument(result.pages)).toBe(true);
		expect(result.importStatus).toBe('scanned_warning');
		expect(result.warningMessage).toContain('scanned');
	});
});
