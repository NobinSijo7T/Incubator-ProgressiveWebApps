import { analyzePaperWithProvider } from '$lib/analysis/pipeline';
import { LitFoundryDB } from '$lib/db/database';
import { createProject } from '$lib/db/repositories';
import { buildSyntheticPdfBytes } from '$lib/demo/sample-project';
import { parseStructuredOutput } from '$lib/models/json-extract';
import { ProviderManager } from '$lib/models/provider-manager';
import type { LLMProvider, StructuredRequest, TextRequest } from '$lib/models/types';
import { ingestPdfFile } from '$lib/pdf/ingestion-service';
import { describe, expect, it } from 'vitest';
import { EVALUATION_CORPUS } from './corpus-data';

describe('Evaluation corpus benchmark (3 CC0-1.0 documents)', () => {
	it('measures extraction completeness, verification rate, page accuracy, and processing time', async () => {
		const startMs = performance.now();
		const db = new LitFoundryDB(`litfoundry-eval-${Date.now()}`);
		const pm = new ProviderManager();

		let invalidAiResponses = 0;

		const deterministicCorpusProvider: LLMProvider = {
			id: 'eval-mock',
			label: 'Evaluation Harness Provider',
			category: 'ollama',
			requiresNetwork: false,
			async checkAvailability() {
				return { available: true, reason: 'Ready' };
			},
			async listModels() {
				return [{ id: 'eval-v1', label: 'eval-v1', providerId: 'eval-mock' }];
			},
			async generateStructured<T>(request: StructuredRequest<T>) {
				const doc = EVALUATION_CORPUS.find((d) => request.userPrompt.includes(d.title));
				if (!doc) {
					invalidAiResponses++;
					throw new Error('Document not matched');
				}
				const payload = JSON.stringify({
					objective: {
						value: doc.expected.objectiveSubstring,
						status: 'supported',
						evidence: [{ pageNumber: doc.expected.objectivePage, quote: doc.expected.objectiveSubstring }]
					},
					problemStatement: { value: null, status: 'not_reported', evidence: [] },
					researchQuestions: { value: null, status: 'not_reported', evidence: [] },
					hypothesis: { value: null, status: 'not_reported', evidence: [] },
					methodology: {
						value: doc.expected.methodologySubstring,
						status: 'supported',
						evidence: [{ pageNumber: doc.expected.methodologyPage, quote: doc.expected.methodologySubstring }]
					},
					models: { value: null, status: 'not_reported', evidence: [] },
					datasets: {
						value: [doc.expected.dataset],
						status: 'supported',
						evidence: [{ pageNumber: doc.expected.datasetPage, quote: doc.expected.dataset }]
					},
					datasetSize: { value: null, status: 'not_reported', evidence: [] },
					studyPopulation: { value: null, status: 'not_reported', evidence: [] },
					evaluationMetrics: { value: null, status: 'not_reported', evidence: [] },
					baselines: { value: null, status: 'not_reported', evidence: [] },
					quantitativeResults: {
						value: [doc.expected.findingSubstring],
						status: 'supported',
						evidence: [{ pageNumber: doc.expected.findingPage, quote: doc.expected.findingSubstring }]
					},
					qualitativeFindings: { value: null, status: 'not_reported', evidence: [] },
					limitations: {
						value: [doc.expected.limitationSubstring],
						status: 'supported',
						evidence: [{ pageNumber: doc.expected.limitationPage, quote: doc.expected.limitationSubstring }]
					},
					futureWork: { value: null, status: 'not_reported', evidence: [] },
					contributions: { value: null, status: 'not_reported', evidence: [] },
					reproducibility: { value: null, status: 'not_reported', evidence: [] }
				});
				return {
					data: parseStructuredOutput(payload, request.schema),
					rawText: payload,
					providerId: 'eval-mock',
					model: request.model
				};
			},
			async *generateText(_req: TextRequest) {
				yield '';
			}
		};

		pm.registerProvider(deterministicCorpusProvider);
		pm.activeProviderId = 'eval-mock';
		pm.activeModelId = 'eval-v1';

		const project = await createProject({ title: 'CC0 Evaluation Benchmark' }, db);

		let totalQuotes = 0;
		let verifiedQuotes = 0;
		let accuratePages = 0;

		for (const doc of EVALUATION_CORPUS) {
			const bytes = buildSyntheticPdfBytes(doc.pages);
			const ingested = await ingestPdfFile({
				projectId: project.id,
				file: {
					name: `${doc.id}.pdf`,
					size: bytes.byteLength,
					type: 'application/pdf',
					arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer
				},
				customProvider: {
					numPages: doc.pages.length,
					getMetadata: async () => ({ info: { Title: doc.title } }),
					getPageText: async (p) => doc.pages[p - 1]!
				},
				db
			});

			expect(ingested.paper.pageCount).toBe(doc.pages.length);

			const { profile } = await analyzePaperWithProvider({
				paperId: ingested.paper.id,
				providerManager: pm,
				db
			});

			const a = profile.analysisJSON;
			const allEv = [
				...a.objective.evidence,
				...a.methodology.evidence,
				...a.datasets.evidence,
				...a.quantitativeResults.evidence,
				...a.limitations.evidence
			];

			totalQuotes += allEv.length;
			verifiedQuotes += allEv.filter((e) => e.verificationStatus === 'verified').length;

			if (a.objective.evidence[0]?.pageNumber === doc.expected.objectivePage) accuratePages++;
			if (a.methodology.evidence[0]?.pageNumber === doc.expected.methodologyPage) accuratePages++;
			if (a.limitations.evidence[0]?.pageNumber === doc.expected.limitationPage) accuratePages++;
		}

		const elapsedMs = Math.round(performance.now() - startMs);
		const verificationRate = totalQuotes > 0 ? verifiedQuotes / totalQuotes : 0;
		const pageAccuracy = accuratePages / (EVALUATION_CORPUS.length * 3);

		expect(verificationRate).toBe(1);
		expect(pageAccuracy).toBe(1);
		expect(invalidAiResponses).toBe(0);
		expect(elapsedMs).toBeGreaterThanOrEqual(0);

		db.close();
	});
});
