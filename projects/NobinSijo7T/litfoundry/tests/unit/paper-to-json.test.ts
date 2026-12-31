import { describe, expect, it } from 'vitest';
import {
	buildCompactPaperJson,
	compactTextForModel,
	isContextLengthError
} from '$lib/pdf/paper-to-json';
import { buildPaperAnalysisUserPrompt } from '$lib/models/prompts/research-prompts';
import type { ChunkRecord, PageRecord, PaperRecord } from '$lib/types/domain';

const samplePaper: PaperRecord = {
	id: 'paper-1',
	projectId: 'proj-1',
	title: 'Compact Synthesis of Scholarly PDFs',
	authors: ['Ada Lovelace', 'Grace Hopper'],
	year: 2025,
	doi: null,
	abstract: null,
	journal: null,
	venue: null,
	keywords: [],
	references: [],
	pageCount: 5,
	fileId: 'file-1',
	fileName: 'paper.pdf',
	fileSize: 1024,
	checksum: 'abc',
	importStatus: 'ready',
	importError: null,
	metadataStatus: 'extracted',
	metadataSource: null,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
};

describe('PDF-to-compact-JSON pre-extractor', () => {
	it('compacts hyphenated PDF line wraps and excess whitespace', () => {
		const raw = 'Multi-\ncolumn   extraction\n\nimproves   recall.';
		expect(compactTextForModel(raw)).toBe('Multicolumn extraction improves recall.');
	});

	it('drops References/Acknowledgments, prioritizes key sections, and respects budget', () => {
		const chunks: ChunkRecord[] = [
			{
				id: 'c1',
				paperId: 'paper-1',
				pageNumber: 1,
				section: 'Abstract',
				text: 'We evaluate compact JSON preprocessing for faster LLM synthesis.',
				startOffset: 0,
				endOffset: 64,
				tokenEstimate: 16,
				chunkIndex: 0
			},
			{
				id: 'c2',
				paperId: 'paper-1',
				pageNumber: 2,
				section: 'Related Work',
				text: 'Prior work. '.repeat(200),
				startOffset: 0,
				endOffset: 2400,
				tokenEstimate: 600,
				chunkIndex: 1
			},
			{
				id: 'c3',
				paperId: 'paper-1',
				pageNumber: 3,
				section: 'Methodology',
				text: 'Method details. '.repeat(120),
				startOffset: 0,
				endOffset: 1920,
				tokenEstimate: 480,
				chunkIndex: 2
			},
			{
				id: 'c4',
				paperId: 'paper-1',
				pageNumber: 4,
				section: 'Limitations',
				text: 'Evaluated strictly on English papers.',
				startOffset: 0,
				endOffset: 37,
				tokenEstimate: 10,
				chunkIndex: 3
			},
			{
				id: 'c5',
				paperId: 'paper-1',
				pageNumber: 5,
				section: 'References',
				text: '[1] Someone 2020. [2] Another 2021.',
				startOffset: 0,
				endOffset: 35,
				tokenEstimate: 9,
				chunkIndex: 4
			}
		];

		const compact = buildCompactPaperJson(samplePaper, [], chunks, 2400);
		const sectionNames = compact.sections.map((s) => s.sec);
		expect(sectionNames).toContain('Abstract');
		expect(sectionNames).toContain('Methodology');
		expect(sectionNames).toContain('Limitations');
		expect(sectionNames).not.toContain('References');
		expect(JSON.stringify(compact).length).toBeLessThanOrEqual(2700);

		const prompt = buildPaperAnalysisUserPrompt(samplePaper, chunks, compact);
		expect(prompt).toContain('<<<UNTRUSTED_PAPER_JSON>>>');
		expect(prompt).toContain('"sec":"Abstract"');

		const legacyPrompt = buildPaperAnalysisUserPrompt(samplePaper, chunks);
		expect(legacyPrompt).toContain('Source Passages:');
	});

	it('merges multiple chunks in the same page section without duplicating overlap', () => {
		const sameSectionChunks: ChunkRecord[] = [
			{
				id: 'm1',
				paperId: 'paper-1',
				pageNumber: 1,
				section: 'Introduction',
				text: 'First paragraph explaining the background problem clearly in detail.',
				startOffset: 0,
				endOffset: 68,
				tokenEstimate: 17,
				chunkIndex: 0
			},
			{
				id: 'm2',
				paperId: 'paper-1',
				pageNumber: 1,
				section: 'Introduction',
				text: 'Second distinct paragraph adding dataset context and experimental scope.',
				startOffset: 69,
				endOffset: 141,
				tokenEstimate: 18,
				chunkIndex: 1
			}
		];
		const compact = buildCompactPaperJson(samplePaper, [], sameSectionChunks, 2000);
		expect(compact.sections).toHaveLength(1);
		expect(compact.sections[0]?.text).toContain('First paragraph');
		expect(compact.sections[0]?.text).toContain('Second distinct paragraph');
	});

	it('falls back cleanly to page records when chunks are empty', () => {
		const pages: PageRecord[] = [
			{
				id: 'p1',
				paperId: 'paper-1',
				pageNumber: 1,
				text: 'Abstract content here.',
				sectionHeading: 'Abstract',
				charCount: 22,
				startOffset: 0,
				endOffset: 22,
				extractionStatus: 'extracted',
				extractedAt: '2026-01-01T00:00:00Z'
			},
			{
				id: 'p2',
				paperId: 'paper-1',
				pageNumber: 2,
				text: '[1] Reference entry',
				sectionHeading: 'References',
				charCount: 19,
				startOffset: 0,
				endOffset: 19,
				extractionStatus: 'extracted',
				extractedAt: '2026-01-01T00:00:00Z'
			}
		];
		const compact = buildCompactPaperJson(samplePaper, pages, [], 2000);
		expect(compact.sections).toHaveLength(1);
		expect(compact.sections[0]?.text).toBe('Abstract content here.');
	});

	it('detects provider context-length errors accurately', () => {
		expect(
			isContextLengthError(
				new Error('Cloud API error (HTTP 400): Please reduce the length of the messages or completion.')
			)
		).toBe(true);
		expect(isContextLengthError(new Error('HTTP 413 Request Entity Too Large'))).toBe(true);
		expect(isContextLengthError(new Error('Invalid API key'))).toBe(false);
	});
});
