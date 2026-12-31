import {
	buildVerifiedPaperAnalysis,
	verifyQuoteAgainstPages
} from '$lib/analysis/evidence-verifier';
import { rawPaperAnalysisOutputSchema } from '$lib/schemas/analysis';
import type { PageRecord, PaperRecord } from '$lib/types/domain';
import { describe, expect, it } from 'vitest';

const samplePaper: PaperRecord = {
	id: 'pap_eval',
	projectId: 'proj_1',
	title: 'Structured Verification Study',
	authors: ['E. Vance'],
	year: 2025,
	doi: '10.1000/verify',
	abstract: null,
	journal: null,
	venue: null,
	keywords: [],
	references: [],
	pageCount: 2,
	fileId: 'file_1',
	fileName: 'verify.pdf',
	fileSize: 1024,
	checksum: 'abc',
	importStatus: 'ready',
	importError: null,
	metadataStatus: 'extracted',
	metadataSource: null,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
};

const samplePages: PageRecord[] = [
	{
		id: 'pg_1',
		paperId: 'pap_eval',
		pageNumber: 1,
		text: 'Our primary objective is to reduce unsupported claims in automated literature reviews.\nWe evaluate a two-stage veri-\nfication pipeline.',
		charCount: 130,
		startOffset: 0,
		endOffset: 130,
		sectionHeading: 'Abstract',
		extractionStatus: 'extracted',
		extractedAt: '2026-01-01T00:00:00Z'
	},
	{
		id: 'pg_2',
		paperId: 'pap_eval',
		pageNumber: 2,
		text: 'Experiments ran on the PubVerify-300 corpus using macro-F1.\nA key limitation is English-only coverage.',
		charCount: 101,
		startOffset: 131,
		endOffset: 232,
		sectionHeading: 'Evaluation',
		extractionStatus: 'extracted',
		extractedAt: '2026-01-01T00:00:00Z'
	}
];

describe('Evidence quote verification engine', () => {
	it('verifies exact quotes including hyphenated PDF line breaks', () => {
		const exact = verifyQuoteAgainstPages(
			samplePaper,
			samplePages,
			1,
			'reduce unsupported claims in automated literature reviews'
		);
		expect(exact.status).toBe('verified');
		expect(exact.startOffset).toBeTypeOf('number');

		const lineBroken = verifyQuoteAgainstPages(
			samplePaper,
			samplePages,
			1,
			'two-stage verification pipeline'
		);
		expect(lineBroken.status).toBe('verified');
	});

	it('rejects invented page numbers and never auto-repairs them', () => {
		const outOfRange = verifyQuoteAgainstPages(
			samplePaper,
			samplePages,
			9,
			'Experiments ran on the PubVerify-300 corpus'
		);
		expect(outOfRange.status).toBe('rejected');
		expect(outOfRange.message).toContain('outside valid page range');
	});

	it('marks paraphrased or mismatched quotes as unverified', () => {
		const paraphrase = verifyQuoteAgainstPages(
			samplePaper,
			samplePages,
			2,
			'The authors tested on 500 multilingual papers with BLEU score'
		);
		expect(paraphrase.status).toBe('unverified');
	});

	it('validates raw LLM JSON via Zod and downgrades fields lacking verified evidence', () => {
		const raw = rawPaperAnalysisOutputSchema.parse({
			objective: {
				value: 'Reduce unsupported claims in automated literature reviews',
				status: 'supported',
				evidence: [
					{
						pageNumber: 1,
						quote: 'reduce unsupported claims in automated literature reviews'
					}
				]
			},
			problemStatement: { value: null, status: 'not_reported', evidence: [] },
			researchQuestions: { value: null, status: 'not_reported', evidence: [] },
			hypothesis: { value: null, status: 'not_reported', evidence: [] },
			methodology: {
				value: 'Two-stage verification pipeline',
				status: 'supported',
				evidence: [{ pageNumber: 1, quote: 'completely fabricated quote not on page' }]
			},
			models: { value: null, status: 'not_reported', evidence: [] },
			datasets: {
				value: ['PubVerify-300'],
				status: 'supported',
				evidence: [{ pageNumber: 2, quote: 'PubVerify-300 corpus using macro-F1' }]
			},
			datasetSize: { value: null, status: 'not_reported', evidence: [] },
			studyPopulation: { value: null, status: 'not_reported', evidence: [] },
			evaluationMetrics: { value: ['macro-F1'], status: 'supported', evidence: [] },
			baselines: { value: null, status: 'not_reported', evidence: [] },
			quantitativeResults: { value: null, status: 'not_reported', evidence: [] },
			qualitativeFindings: { value: null, status: 'not_reported', evidence: [] },
			limitations: {
				value: 'English-only coverage',
				status: 'supported',
				evidence: [{ pageNumber: 99, quote: 'English-only coverage' }]
			},
			futureWork: { value: null, status: 'not_reported', evidence: [] },
			contributions: { value: 'A verified extraction workflow', status: 'supported', evidence: [] },
			reproducibility: { value: null, status: 'not_reported', evidence: [] }
		});

		const built = buildVerifiedPaperAnalysis({
			paper: samplePaper,
			pages: samplePages,
			rawOutput: raw,
			promptVersion: '1.0.0',
			schemaVersion: '1.0.0'
		});

		expect(built.analysis.objective.status).toBe('supported');
		expect(built.analysis.methodology.status).toBe('needs_review');
		expect(built.analysis.methodology.evidence[0]!.verificationStatus).toBe('unverified');
		expect(built.analysis.limitations.evidence[0]!.verificationStatus).toBe('rejected');
		expect(built.analysis.limitations.value).toEqual(['English-only coverage']);
		expect(built.analysis.contributions.value).toEqual(['A verified extraction workflow']);
		expect(built.analysis.evaluationMetrics.status).toBe('needs_review');
		expect(built.claims.length).toBe(6);
	});
});
