import {
	analyzePaperWithProvider,
	discoverResearchGapsWithProvider,
	selectBoundedPaperChunks,
	synthesizeProjectWithProvider
} from '$lib/analysis/pipeline';
import { verifyQuoteAgainstPages } from '$lib/analysis/evidence-verifier';
import { LitFoundryDB } from '$lib/db/database';
import { createProject, deleteProjectCascade, listProjects } from '$lib/db/repositories';
import { getStorageEstimate } from '$lib/db/storage-utils';
import { buildSyntheticPdfBytes } from '$lib/demo/sample-project';
import { buildProjectBackupPayload, importValidatedBackup } from '$lib/export/exporter';
import { ProviderManager } from '$lib/models/provider-manager';
import { chunkPages } from '$lib/pdf/chunker';
import { extractFromProvider } from '$lib/pdf/extractor';
import { ingestPdfFile, reprocessStoredPaper } from '$lib/pdf/ingestion-service';
import { validatePdfInput } from '$lib/pdf/validator';
import { LocalResearchSearchIndex } from '$lib/retrieval/search';
import { hybridSearch, rankByEmbeddings } from '$lib/retrieval/semantic';
import type { ChunkRecord, PageRecord } from '$lib/types/domain';
import { readBlobAsArrayBuffer } from '$lib/utils/blob';
import { normalizeForVerification } from '$lib/utils/text';
import { describe, expect, it } from 'vitest';

describe('Property-style invariants and pipeline failure handling', () => {
	it('maintains chunk ordering, non-empty text, and valid 1-based page invariant across varying page sizes', () => {
		for (const repeatCount of [1, 10, 45]) {
			const pages: PageRecord[] = [
				{
					id: 'pg_1',
					paperId: 'pap_prop',
					pageNumber: 1,
					text: 'Paragraph one alpha beta gamma.\n\n'.repeat(repeatCount),
					charCount: 33 * repeatCount,
					startOffset: 0,
					endOffset: 33 * repeatCount,
					sectionHeading: 'Introduction',
					extractionStatus: 'extracted',
					extractedAt: '2026-01-01T00:00:00Z'
				},
				{
					id: 'pg_2',
					paperId: 'pap_prop',
					pageNumber: 2,
					text: 'Results\nOutcome delta epsilon zeta.\n\n'.repeat(repeatCount),
					charCount: 36 * repeatCount,
					startOffset: 33 * repeatCount,
					endOffset: 69 * repeatCount,
					sectionHeading: 'Results',
					extractionStatus: 'extracted',
					extractedAt: '2026-01-01T00:00:00Z'
				}
			];

			const chunks = chunkPages('pap_prop', pages, {
				targetTokensEstimate: 120,
				maxTokensEstimate: 180,
				overlapRatio: 0.12
			});

			expect(chunks.length).toBeGreaterThanOrEqual(2);
			for (let i = 0; i < chunks.length; i++) {
				expect(chunks[i]!.chunkIndex).toBe(i);
				expect(chunks[i]!.pageNumber).toBeGreaterThanOrEqual(1);
				expect(chunks[i]!.text.trim().length).toBeGreaterThan(0);
			}
		}
	});

	it('normalizes idempotently and rejects empty or oversized PDF inputs cleanly', async () => {
		const samples = [
			'  re\u00ADsearch\n\nline\u200Bbreak  ',
			'Multi-\nline hyphenated   token',
			'Normal ASCII text'
		];
		for (const s of samples) {
			const once = normalizeForVerification(s);
			const twice = normalizeForVerification(once);
			expect(twice).toBe(once);
		}

		const emptyCheck = await validatePdfInput({
			name: 'empty.pdf',
			size: 0,
			type: 'application/pdf',
			arrayBuffer: async () => new ArrayBuffer(0)
		});
		expect(emptyCheck.valid).toBe(false);

		const bigCheck = await validatePdfInput({
			name: 'huge.pdf',
			size: 60 * 1024 * 1024,
			type: 'application/pdf',
			arrayBuffer: async () => new ArrayBuffer(8)
		});
		expect(bigCheck.valid).toBe(false);

		const badMime = await validatePdfInput({
			name: 'notes.txt',
			size: 10,
			type: 'text/plain',
			arrayBuffer: async () => new ArrayBuffer(10)
		});
		expect(badMime.valid).toBe(false);
	});

	it('bounds chunk context budget and records failed/cancelled AnalysisRunRecords', async () => {
		const chunks: ChunkRecord[] = Array.from({ length: 12 }, (_, idx) => ({
			id: `c_${idx}`,
			paperId: 'pap_b',
			pageNumber: idx + 1,
			section: idx === 0 ? 'Abstract' : idx === 3 ? 'Methodology' : null,
			text: 'X'.repeat(500),
			tokenEstimate: 125,
			startOffset: 0,
			endOffset: 500,
			chunkIndex: idx
		}));
		const bounded = selectBoundedPaperChunks(chunks, 1600);
		const totalChars = bounded.reduce((acc, c) => acc + c.text.length, 0);
		expect(totalChars).toBeLessThanOrEqual(1600);
		expect(bounded[0]!.chunkIndex).toBe(0);

		const db = new LitFoundryDB(`litfoundry-fail-${Date.now()}`);
		const pm = new ProviderManager();
		pm.activeProviderId = 'ollama';
		pm.activeModelId = '';

		const proj = await createProject({ title: 'Archive Filter Check', keywords: ['nlp'] }, db);
		await createProject({ title: 'Second Project', domain: 'Security' }, db);
		expect(await listProjects({ query: 'nlp' }, db)).toHaveLength(1);

		const bytes = buildSyntheticPdfBytes(['Page 1 content exceeding minimum extraction length.']);
		const ing = await ingestPdfFile({
			projectId: proj.id,
			file: {
				name: 'fail-run.pdf',
				size: bytes.byteLength,
				type: 'application/pdf',
				arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer
			},
			customProvider: {
				numPages: 1,
				getMetadata: async () => ({ info: {} }),
				getPageText: async () => 'Page 1 content exceeding minimum extraction length.'
			},
			db
		});

		await expect(
			analyzePaperWithProvider({ paperId: ing.paper.id, providerManager: pm, db })
		).rejects.toThrow(/No model selected/);

		const runs = await db.analysisRuns.where('projectId').equals(proj.id).toArray();
		expect(runs).toHaveLength(1);
		expect(runs[0]!.status).toBe('failed');

		await expect(
			discoverResearchGapsWithProvider({ projectId: proj.id, providerManager: pm, db })
		).rejects.toThrow(/Analyze at least one paper/);

		// Synthesis with 2 analyzed papers failing provider records failed run cleanly
		await db.paperProfiles.put({
			id: 'p1',
			paperId: ing.paper.id,
			schemaVersion: '1.0.0',
			promptVersion: '1.0.0',
			model: 'm',
			provider: 'p',
			createdAt: '2026-01-01T00:00:00Z',
			analysisJSON: (await import('$lib/analysis/evidence-verifier')).buildVerifiedPaperAnalysis({
				paper: ing.paper,
				pages: [],
				rawOutput: (await import('$lib/schemas/analysis')).rawPaperAnalysisOutputSchema.parse({
					objective: { value: null, status: 'not_reported', evidence: [] },
					problemStatement: { value: null, status: 'not_reported', evidence: [] },
					researchQuestions: { value: null, status: 'not_reported', evidence: [] },
					hypothesis: { value: null, status: 'not_reported', evidence: [] },
					methodology: { value: null, status: 'not_reported', evidence: [] },
					models: { value: null, status: 'not_reported', evidence: [] },
					datasets: { value: null, status: 'not_reported', evidence: [] },
					datasetSize: { value: null, status: 'not_reported', evidence: [] },
					studyPopulation: { value: null, status: 'not_reported', evidence: [] },
					evaluationMetrics: { value: null, status: 'not_reported', evidence: [] },
					baselines: { value: null, status: 'not_reported', evidence: [] },
					quantitativeResults: { value: null, status: 'not_reported', evidence: [] },
					qualitativeFindings: { value: null, status: 'not_reported', evidence: [] },
					limitations: { value: null, status: 'not_reported', evidence: [] },
					futureWork: { value: null, status: 'not_reported', evidence: [] },
					contributions: { value: null, status: 'not_reported', evidence: [] },
					reproducibility: { value: null, status: 'not_reported', evidence: [] }
				}),
				promptVersion: '1.0.0',
				schemaVersion: '1.0.0'
			}).analysis
		});
		await db.paperProfiles.put({
			id: 'p2',
			paperId: 'pap_other',
			schemaVersion: '1.0.0',
			promptVersion: '1.0.0',
			model: 'm',
			provider: 'p',
			createdAt: '2026-01-01T00:00:00Z',
			analysisJSON: (await db.paperProfiles.get('p1'))!.analysisJSON
		});
		// Ensure second paper belongs to project
		await db.papers.put({ ...ing.paper, id: 'pap_other', checksum: 'other' });
		await expect(
			synthesizeProjectWithProvider({ projectId: proj.id, providerManager: pm, db })
		).rejects.toThrow(/No model selected/);

		// Cover gap discovery failed run & cancellation recording
		await expect(
			discoverResearchGapsWithProvider({ projectId: proj.id, providerManager: pm, db })
		).rejects.toThrow(/No model selected/);

		// Cover verifier empty-page and case-normalized match branches
		const emptyPage: PageRecord = {
			id: 'pg_empty',
			paperId: ing.paper.id,
			pageNumber: 1,
			text: '   ',
			charCount: 0,
			startOffset: 0,
			endOffset: 0,
			sectionHeading: null,
			extractionStatus: 'low_text',
			extractedAt: '2026-01-01T00:00:00Z'
		};
		expect(
			verifyQuoteAgainstPages(ing.paper, [emptyPage], 1, 'long enough quote text').status
		).toBe('unverified');

		const upperPage: PageRecord = {
			...emptyPage,
			text: 'WE EVALUATE CASE NORMALIZED MATCHING HERE',
			charCount: 41,
			extractionStatus: 'extracted'
		};
		expect(
			verifyQuoteAgainstPages(ing.paper, [upperPage], 1, 'evaluate case normalized matching').status
		).toBe('verified');

		// Cover backup import with attached PDFs
		const { backup } = await buildProjectBackupPayload(proj.id, { includePdfFiles: false }, db);
		const attachedPdfs = new Map<string, Blob>([
			[ing.paper.id, new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })]
		]);
		const restoredCopy = await importValidatedBackup(
			backup,
			{ conflictStrategy: 'import_as_copy', attachedPdfs },
			db
		);
		expect(await db.files.count()).toBeGreaterThanOrEqual(2);
		expect(restoredCopy.id).not.toBe(proj.id);

		// Cover storage estimate calculation branch
		const originalStorage = navigator.storage;
		Object.defineProperty(navigator, 'storage', {
			configurable: true,
			value: { estimate: async () => ({ usage: 512, quota: 1024 }) }
		});
		const est = await getStorageEstimate();
		expect(est.supported).toBe(true);
		expect(est.usagePercent).toBe(50);
		Object.defineProperty(navigator, 'storage', {
			configurable: true,
			value: originalStorage
		});

		const rawBuf = await readBlobAsArrayBuffer(new Blob(['abc']));
		expect(rawBuf.byteLength).toBe(3);

		// Cover extractor failed-page catch & allowDuplicate ingestion + missing file reprocess
		const partialExtract = await extractFromProvider('pap_err', {
			numPages: 2,
			getMetadata: async () => {
				throw new Error('Metadata unreadable');
			},
			getPageText: async (n) => {
				if (n === 1) throw new Error('Corrupt page stream');
				return 'Page 2 readable content in 2025 without metadata block.';
			}
		});
		expect(partialExtract.pages[0]!.extractionStatus).toBe('failed');
		expect(partialExtract.pages[1]!.extractionStatus).toBe('extracted');

		const dupAllowed = await ingestPdfFile({
			projectId: proj.id,
			file: {
				name: 'g-dup-ok.pdf',
				size: bytes.byteLength,
				type: 'application/pdf',
				arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer
			},
			customProvider: {
				numPages: 1,
				getMetadata: async () => ({ info: {} }),
				getPageText: async () => 'Page 1 content exceeding minimum extraction length.'
			},
			allowDuplicate: true,
			db
		});
		expect(dupAllowed.duplicateWarning).toContain('checksum');

		await db.files.where('paperId').equals(dupAllowed.paper.id).delete();
		await expect(reprocessStoredPaper(dupAllowed.paper.id, { db })).rejects.toThrow(
			/no original PDF file/
		);

		// Cover gap discovery counterCitations & cascade delete with gaps
		pm.registerProvider({
			id: 'gap-counter',
			label: 'Gap Counter',
			category: 'ollama',
			requiresNetwork: false,
			checkAvailability: async () => ({ available: true, reason: 'ok' }),
			listModels: async () => [{ id: 'm', label: 'm', providerId: 'gap-counter' }],
			async generateStructured(req) {
				const raw = JSON.stringify({
					gaps: [
						{
							title: 'Counter-cited gap',
							description: 'Desc',
							whyItMatters: 'Why',
							category: 'evaluation',
							origin: 'collection_inferred',
							evidenceStrength: 'preliminary',
							reasoning: 'Reason',
							supportingCitations: [],
							counterCitations: [
								{
									paperId: ing.paper.id,
									pageNumber: 1,
									quote: 'Page 1 content exceeding minimum extraction length'
								}
							],
							relevantLimitations: [],
							suggestedQuestions: [],
							suggestedDirections: []
						}
					]
				});
				return {
					data: req.schema.parse(JSON.parse(raw)),
					rawText: raw,
					providerId: 'gap-counter',
					model: req.model
				};
			},
			async *generateText() {
				yield '';
			}
		});
		pm.activeProviderId = 'gap-counter';
		pm.activeModelId = 'm';
		const gapOut = await discoverResearchGapsWithProvider({
			projectId: proj.id,
			providerManager: pm,
			db
		});
		expect(gapOut.gaps[0]!.counterEvidencePaperIds).toEqual([ing.paper.id]);

		await deleteProjectCascade(proj.id, db);
		expect(await db.gaps.where('projectId').equals(proj.id).count()).toBe(0);

		// Cover semantic filter branches and keyword-only fallback
		const idx = new LocalResearchSearchIndex();
		const samplePapers = [ing.paper];
		const sampleChunks: ChunkRecord[] = [
			{
				id: 'chk_s1',
				paperId: ing.paper.id,
				pageNumber: 1,
				section: 'Results',
				text: 'Sample result passage',
				tokenEstimate: 4,
				startOffset: 0,
				endOffset: 21,
				chunkIndex: 0
			}
		];
		idx.rebuild(samplePapers, sampleChunks);
		expect(hybridSearch({ query: 'Sample', keywordIndex: idx, papers: samplePapers, chunks: sampleChunks })).toHaveLength(1);
		expect(
			rankByEmbeddings(
				[1, 0],
				samplePapers,
				sampleChunks,
				[{ chunkId: 'chk_s1', modelVersion: 'v1', vector: [1, 0] }],
				{ paperId: 'other-paper' }
			)
		).toEqual([]);
		expect(
			rankByEmbeddings(
				[1, 0],
				samplePapers,
				sampleChunks,
				[{ chunkId: 'chk_s1', modelVersion: 'v1', vector: [1, 0] }],
				{ section: 'Abstract' }
			)
		).toEqual([]);

		db.close();
	});
});
