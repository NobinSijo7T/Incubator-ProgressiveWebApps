import {
	analyzePaperWithProvider,
	discoverResearchGapsWithProvider,
	synthesizeProjectWithProvider
} from '$lib/analysis/pipeline';
import { LitFoundryDB } from '$lib/db/database';
import { createProject } from '$lib/db/repositories';
import { buildSyntheticPdfBytes } from '$lib/demo/sample-project';
import {
	exportProjectAsZipBlob,
	importValidatedBackup,
	validateBackupJson
} from '$lib/export/exporter';
import { parseStructuredOutput } from '$lib/models/json-extract';
import { ProviderManager } from '$lib/models/provider-manager';
import { OllamaProvider } from '$lib/models/providers/ollama/ollama-provider';
import type { LLMProvider, StructuredRequest, TextRequest } from '$lib/models/types';
import { ingestPdfFile } from '$lib/pdf/ingestion-service';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

function createMockResearchProvider(): LLMProvider {
	return {
		id: 'mock-provider',
		label: 'Mock Research Provider',
		category: 'ollama',
		requiresNetwork: false,
		async checkAvailability() {
			return { available: true, reason: 'Mock ready' };
		},
		async listModels() {
			return [{ id: 'mock-model', label: 'Mock Model', providerId: 'mock-provider' }];
		},
		async generateStructured<T>(request: StructuredRequest<T>) {
			if (request.userPrompt.includes('Analyze agreements')) {
				const rawText = JSON.stringify({
					relationships: [
						{
							topic: 'Evaluation Metric Differences',
							classification: 'different_experimental_setting',
							reason: 'Paper 1 measures citation precision while Paper 2 measures macro-F1.',
							experimentalContextDiffs: ['Citation precision vs macro-F1', 'Different benchmark sizes'],
							citations: [
								{
									paperId: request.userPrompt.match(/"paperId":\s*"([^"]+)"/)?.[1] ?? '',
									pageNumber: 2,
									quote: 'achieved 0.84 citation precision'
								}
							]
						}
					]
				});
				return {
					data: parseStructuredOutput(rawText, request.schema),
					rawText,
					providerId: 'mock-provider',
					model: request.model,
					usage: { totalTokens: 120 }
				};
			}

			if (request.userPrompt.includes('Paper Limitations, Datasets & Future Work')) {
				const pid = request.userPrompt.match(/"paperId":\s*"([^"]+)"/)?.[1] ?? '';
				const rawText = JSON.stringify({
					gaps: [
						{
							title: 'Multilingual evaluation absent across selected papers',
							description: 'Both studies in this collection evaluated English-only datasets.',
							whyItMatters: 'Clinical deployments serve multilingual populations.',
							category: 'population',
							origin: 'author_stated',
							evidenceStrength: 'moderate',
							reasoning: 'Stated explicitly in limitations of Paper 1.',
							supportingCitations: [
								{
									paperId: pid,
									pageNumber: 2,
									quote: 'did not test multilingual or pediatric edge cases'
								}
							],
							counterCitations: [],
							relevantLimitations: ['English-only evaluation'],
							suggestedQuestions: ['How does quantized retrieval perform on non-English clinical guidelines?'],
							suggestedDirections: ['Build a bilingual evaluation subset']
						}
					]
				});
				return {
					data: parseStructuredOutput(rawText, request.schema),
					rawText,
					providerId: 'mock-provider',
					model: request.model
				};
			}

			const isPaperOne = request.userPrompt.includes('Local Retrieval-Augmented Triage');
			const rawText = JSON.stringify({
				objective: {
					value: isPaperOne
						? 'Measure factual faithfulness of local clinical guideline RAG'
						: 'Compare distilled bi-encoders with BioMiniLM on entity extraction',
					status: 'supported',
					evidence: [
						{
							pageNumber: 1,
							quote: isPaperOne
								? 'measure factual faithfulness when passages are constrained'
								: 'compares distilled bi-encoder retrieval with fine-tuned BioMiniLM'
						}
					]
				},
				problemStatement: { value: null, status: 'not_reported', evidence: [] },
				researchQuestions: { value: null, status: 'not_reported', evidence: [] },
				hypothesis: { value: null, status: 'not_reported', evidence: [] },
				methodology: {
					value: isPaperOne ? 'BM25 retrieval with 800-token chunks' : 'Hybrid bi-encoder retrieval',
					status: 'supported',
					evidence: [
						{
							pageNumber: 2,
							quote: isPaperOne
								? 'BM25 keyword retrieval with 800-token chunks'
								: 'Hybrid retrieval improved recall by 6.2 percent'
						}
					]
				},
				models: {
					value: [isPaperOne ? 'Quantized-3B-Instruct' : 'BioMiniLM'],
					status: 'supported',
					evidence: []
				},
				datasets: {
					value: [isPaperOne ? 'SyntheticTriage-420' : 'MedExtract-1200'],
					status: 'supported',
					evidence: []
				},
				datasetSize: { value: isPaperOne ? '420 pages' : '1,200 summaries', status: 'supported', evidence: [] },
				studyPopulation: { value: null, status: 'not_reported', evidence: [] },
				evaluationMetrics: {
					value: [isPaperOne ? 'citation precision' : 'macro-F1'],
					status: 'supported',
					evidence: []
				},
				baselines: { value: null, status: 'not_reported', evidence: [] },
				quantitativeResults: {
					value: [isPaperOne ? '0.84 citation precision' : '0.79 macro-F1'],
					status: 'supported',
					evidence: [
						{
							pageNumber: 2,
							quote: isPaperOne
								? 'achieved 0.84 citation precision'
								: 'achieved 0.79 macro-F1 on MedExtract-1200'
						}
					]
				},
				qualitativeFindings: {
					value: [isPaperOne ? 'Local deployment preserves patient query locality' : 'Hybrid retrieval boosts recall'],
					status: 'supported',
					evidence: []
				},
				limitations: {
					value: [isPaperOne ? 'English outpatient guidelines only' : '1,024-token context limit'],
					status: 'supported',
					evidence: [
						{
							pageNumber: 2,
							quote: isPaperOne
								? 'did not test multilingual or pediatric edge cases'
								: 'limited batch context length to 1,024 tokens'
						}
					]
				},
				futureWork: { value: null, status: 'not_reported', evidence: [] },
				contributions: { value: null, status: 'not_reported', evidence: [] },
				reproducibility: { value: null, status: 'not_reported', evidence: [] }
			});

			return {
				data: parseStructuredOutput(rawText, request.schema),
				rawText,
				providerId: 'mock-provider',
				model: request.model,
				usage: { promptTokens: 200, completionTokens: 150, totalTokens: 350 }
			};
		},
		async *generateText(_req: TextRequest) {
			yield 'mock';
		}
	};
}

describe('End-to-end IndexedDB research synthesis integration', () => {
	it('ingests PDFs, verifies quotes, synthesizes, discovers gaps, builds graph, and restores ZIP backups', async () => {
		const db = new LitFoundryDB(`litfoundry-e2e-int-${Date.now()}`);
		const pm = new ProviderManager();
		pm.registerProvider(createMockResearchProvider());
		pm.activeProviderId = 'mock-provider';
		pm.activeModelId = 'mock-model';

		const project = await createProject(
			{
				title: 'Clinical Retrieval Review',
				researchQuestion: 'How do local models compare on clinical extraction?'
			},
			db
		);

		const pages1 = [
			'Local Retrieval-Augmented Triage on Open Guidelines\nWe measure factual faithfulness when passages are constrained to verified snippets.',
			'Methodology\nWe use BM25 keyword retrieval with 800-token chunks.\nQuantized-3B-Instruct achieved 0.84 citation precision.\nLimitations: did not test multilingual or pediatric edge cases.'
		];
		const pages2 = [
			'Distilled Encoders for Medical Entity Extraction\nThis study compares distilled bi-encoder retrieval with fine-tuned BioMiniLM.',
			'Results\nBioMiniLM achieved 0.79 macro-F1 on MedExtract-1200.\nHybrid retrieval improved recall by 6.2 percent.\nLimitations: limited batch context length to 1,024 tokens.'
		];

		const pdfBytes1 = buildSyntheticPdfBytes(pages1);
		const pdfBytes2 = buildSyntheticPdfBytes(pages2);

		const ing1 = await ingestPdfFile({
			projectId: project.id,
			file: {
				name: 'paper1.pdf',
				size: pdfBytes1.byteLength,
				type: 'application/pdf',
				arrayBuffer: async () => pdfBytes1.buffer.slice(0) as ArrayBuffer
			},
			customProvider: {
				numPages: 2,
				getMetadata: async () => ({ info: { Title: 'Local Retrieval-Augmented Triage' } }),
				getPageText: async (n) => pages1[n - 1]!
			},
			db
		});

		const ing2 = await ingestPdfFile({
			projectId: project.id,
			file: {
				name: 'paper2.pdf',
				size: pdfBytes2.byteLength,
				type: 'application/pdf',
				arrayBuffer: async () => pdfBytes2.buffer.slice(0) as ArrayBuffer
			},
			customProvider: {
				numPages: 2,
				getMetadata: async () => ({ info: { Title: 'Distilled Encoders for Entity Extraction' } }),
				getPageText: async (n) => pages2[n - 1]!
			},
			db
		});

		const res1 = await analyzePaperWithProvider({
			paperId: ing1.paper.id,
			providerManager: pm,
			db
		});
		const res2 = await analyzePaperWithProvider({
			paperId: ing2.paper.id,
			providerManager: pm,
			db
		});

		expect(res1.profile.analysisJSON.objective.evidence[0]!.verificationStatus).toBe('verified');
		expect(res2.profile.analysisJSON.quantitativeResults.evidence[0]!.verificationStatus).toBe(
			'verified'
		);

		const syn = await synthesizeProjectWithProvider({
			projectId: project.id,
			providerManager: pm,
			db
		});
		expect(syn.relationships).toHaveLength(1);
		expect(syn.relationships[0]!.classification).toBe('different_experimental_setting');

		const gapRes = await discoverResearchGapsWithProvider({
			projectId: project.id,
			providerManager: pm,
			db
		});
		expect(gapRes.gaps).toHaveLength(1);
		expect(gapRes.gaps[0]!.origin).toBe('author_stated');

		const graphNodes = await db.graphNodes.where('projectId').equals(project.id).toArray();
		const graphEdges = await db.graphEdges.where('projectId').equals(project.id).toArray();
		expect(graphNodes.length).toBeGreaterThanOrEqual(4);
		expect(graphEdges.length).toBeGreaterThanOrEqual(3);

		// Export ZIP with PDFs, validate, and restore as copy without touching original
		const zipBlob = await exportProjectAsZipBlob(project.id, { includePdfFiles: true }, db);
		const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
		const backupJson = await zip.file('project-backup.json')!.async('string');

		// Ensure no secrets leaked into backup JSON
		expect(backupJson).not.toContain('sk-');

		const validation = await validateBackupJson(backupJson, db);
		expect(validation.valid).toBe(true);
		expect(validation.existingProjectConflict).toBe(true);
		expect(validation.summary?.paperCount).toBe(2);

		const restored = await importValidatedBackup(
			validation.backup!,
			{ conflictStrategy: 'import_as_copy' },
			db
		);
		expect(restored.id).not.toBe(project.id);
		expect(await db.papers.where('projectId').equals(restored.id).count()).toBe(2);
		expect(await db.gaps.where('projectId').equals(restored.id).count()).toBe(1);

		db.close();
	});

	it('handles Ollama model-not-found and request cancellation properly', async () => {
		const ollama = new OllamaProvider({
			getBaseUrl: () => 'http://localhost:11434/api',
			fetchImpl: async () => new Response('model not found', { status: 404 })
		});

		const pm = new ProviderManager();
		pm.registerProvider(ollama);
		pm.activeProviderId = 'ollama';
		pm.activeModelId = 'missing-model';

		const controller = new AbortController();
		controller.abort();
		await expect(
			pm.executeStructured({
				systemPrompt: 'sys',
				userPrompt: 'usr',
				schema: (await import('$lib/schemas/analysis')).rawSynthesisOutputSchema,
				signal: controller.signal
			})
		).rejects.toThrow(/cancelled/i);

		await expect(
			ollama.generateStructured({
				model: 'missing-model',
				systemPrompt: 'sys',
				userPrompt: 'usr',
				schema: (await import('$lib/schemas/analysis')).rawSynthesisOutputSchema
			})
		).rejects.toThrow(/ollama pull missing-model/i);
	});
});
