import {
	analyzePaperWithProvider,
	discoverResearchGapsWithProvider,
	selectBoundedPaperChunks,
	synthesizeProjectWithProvider
} from '$lib/analysis/pipeline';
import { verifyQuoteAgainstPages } from '$lib/analysis/evidence-verifier';
import { LitFoundryDB } from '$lib/db/database';
import { createProject } from '$lib/db/repositories';
import { isQuotaExceededError, runStorageWrite } from '$lib/db/storage-utils';
import {
	buildProjectBackupPayload,
	exportProjectAsZipBlob,
	importValidatedBackup,
	validateBackupJson
} from '$lib/export/exporter';
import { parseBibtex } from '$lib/metadata/bibtex';
import { resolveDoiMetadata } from '$lib/metadata/doi';
import { ProviderManager } from '$lib/models/provider-manager';
import { GeminiCloudProvider } from '$lib/models/providers/cloud/gemini-provider';
import { OpenAICompatibleProvider } from '$lib/models/providers/cloud/openai-provider';
import { OllamaProvider } from '$lib/models/providers/ollama/ollama-provider';
import type { LLMProvider, StructuredRequest, TextRequest } from '$lib/models/types';
import { extractFromProvider } from '$lib/pdf/extractor';
import { ingestPdfFile, reprocessStoredPaper } from '$lib/pdf/ingestion-service';
import { buildSyntheticPdfBytes } from '$lib/demo/sample-project';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';

const miniSchema = z.object({ ok: z.boolean() });

describe('Edge-case resilience across providers, backup restore, PDF, and pipeline', () => {
	it('covers Gemini & OpenAI error paths, text streaming, and ProviderManager retries', async () => {
		const geminiNoKey = new GeminiCloudProvider({ getApiKey: () => '' });
		await expect(
			geminiNoKey.generateStructured({
				model: 'gemini-2.5-flash',
				systemPrompt: 's',
				userPrompt: 'u',
				schema: miniSchema
			})
		).rejects.toThrow(/Missing Gemini API key/);

		const geminiErr = new GeminiCloudProvider({
			getApiKey: () => 'k',
			fetchImpl: async () => new Response('bad key', { status: 403 })
		});
		expect((await geminiErr.checkAvailability()).available).toBe(false);
		await expect(
			geminiErr.generateStructured({
				model: 'gemini-2.5-flash',
				systemPrompt: 's',
				userPrompt: 'u',
				schema: miniSchema
			})
		).rejects.toThrow(/403/);

		const geminiText = new GeminiCloudProvider({
			getApiKey: () => 'k',
			fetchImpl: async () =>
				new Response(
					JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hello' }] } }] }),
					{ status: 200 }
				)
		});
		let gOut = '';
		for await (const t of geminiText.generateText({
			model: 'gemini-2.5-flash',
			systemPrompt: 's',
			userPrompt: 'u'
		})) {
			gOut += t;
		}
		expect(gOut).toBe('hello');

		const openAiErr = new OpenAICompatibleProvider({
			getApiKey: () => 'k',
			fetchImpl: async () => new Response('unauthorized', { status: 401 })
		});
		expect((await openAiErr.checkAvailability()).available).toBe(false);
		expect((await openAiErr.listModels()).length).toBeGreaterThan(0);
		await expect(
			openAiErr.generateStructured({
				model: 'gpt-4o-mini',
				systemPrompt: 's',
				userPrompt: 'u',
				schema: miniSchema
			})
		).rejects.toThrow(/401/);

		const ollamaErr = new OllamaProvider({
			getBaseUrl: () => '',
			fetchImpl: async () => new Response('server err', { status: 500 })
		});
		expect((await ollamaErr.checkAvailability()).available).toBe(false);
		await expect(ollamaErr.listModels()).rejects.toThrow(/500/);

		let attempts = 0;
		const flakyProvider: LLMProvider = {
			id: 'flaky',
			label: 'Flaky',
			category: 'ollama',
			requiresNetwork: false,
			async checkAvailability() {
				return { available: true, reason: 'ok' };
			},
			async listModels() {
				return [{ id: 'm1', label: 'm1', providerId: 'flaky' }];
			},
			async generateStructured<T>(req: StructuredRequest<T>) {
				attempts++;
				if (attempts === 1) throw new Error('temporary network blip');
				return {
					data: req.schema.parse({ ok: true }),
					rawText: '{"ok":true}',
					providerId: 'flaky',
					model: req.model
				};
			},
			async *generateText(_req: TextRequest) {
				yield '';
			}
		};

		const pm = new ProviderManager();
		pm.registerProvider(flakyProvider);
		pm.activeProviderId = 'flaky';
		pm.activeModelId = 'm1';

		const retried = await pm.executeStructured({
			systemPrompt: 's',
			userPrompt: 'u',
			schema: miniSchema
		});
		expect(retried.data.ok).toBe(true);
		expect(attempts).toBe(2);

		pm.activeModelId = '';
		await expect(
			pm.executeStructured({ systemPrompt: 's', userPrompt: 'u', schema: miniSchema })
		).rejects.toThrow(/No model selected/);
	});

	it('covers backup validation failures, overwrite restore, BibTeX variants, and DOI edge cases', async () => {
		const db = new LitFoundryDB(`litfoundry-edge-${Date.now()}`);
		expect((await validateBackupJson('{bad json', db)).valid).toBe(false);
		expect((await validateBackupJson('{"format":"other"}', db)).valid).toBe(false);

		const proj = await createProject({ title: 'Overwrite Target' }, db);
		const { backup } = await buildProjectBackupPayload(proj.id, {}, db);
		const badVer = await validateBackupJson(JSON.stringify({ ...backup, schemaVersion: '9.9.9' }), db);
		expect(badVer.valid).toBe(false);

		const zipNoPdfs = await exportProjectAsZipBlob(proj.id, { includePdfFiles: false }, db);
		expect(zipNoPdfs.size).toBeGreaterThan(0);

		const overwritten = await importValidatedBackup(
			backup,
			{ conflictStrategy: 'overwrite_existing' },
			db
		);
		expect(overwritten.id).toBe(proj.id);

		const { exportCollectionBibtex } = await import('$lib/export/exporter');
		expect(exportCollectionBibtex([])).toBe('');

		const bib = parseBibtex(`
@comment{ignored}
@article(paren2025, title="Quoted Title", author="Alice and Bob", year=2025)
@misc{notitle, author={Nobody}}`);
		expect(bib).toHaveLength(1);
		expect(bib[0]!.title).toBe('Quoted Title');

		const missingTitleDoi = await resolveDoiMetadata(
			'10.1000/empty',
			async () => new Response(JSON.stringify({ message: {} }), { status: 200 })
		);
		expect(missingTitleDoi.ok).toBe(false);

		const abortedDoi = await resolveDoiMetadata('10.1000/abort', async () => {
			throw new DOMException('Aborted', 'AbortError');
		});
		expect(abortedDoi.ok).toBe(false);
		db.close();
	});

	it('covers pipeline guardrails, duplicate checksum rejection, chunk selection, and verifier boundaries', async () => {
		const db = new LitFoundryDB(`litfoundry-pipe-${Date.now()}`);
		const pm = new ProviderManager();
		pm.activeModelId = 'm';

		await expect(
			analyzePaperWithProvider({ paperId: 'missing', providerManager: pm, db })
		).rejects.toThrow(/not found/);
		await expect(
			synthesizeProjectWithProvider({ projectId: 'missing', providerManager: pm, db })
		).rejects.toThrow(/At least two analyzed papers/);
		await expect(
			discoverResearchGapsWithProvider({ projectId: 'missing', providerManager: pm, db })
		).rejects.toThrow(/not found/);

		const proj = await createProject({ title: 'Guardrails' }, db);
		const bytes = buildSyntheticPdfBytes(['First page text with enough length for extraction checks.']);
		const ing = await ingestPdfFile({
			projectId: proj.id,
			file: {
				name: 'g.pdf',
				size: bytes.byteLength,
				type: 'application/pdf',
				arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer
			},
			customProvider: {
				numPages: 1,
				getMetadata: async () => ({ info: {} }),
				getPageText: async () => 'First page text with enough length for extraction checks.'
			},
			db
		});

		await expect(
			ingestPdfFile({
				projectId: proj.id,
				file: {
					name: 'g-dup.pdf',
					size: bytes.byteLength,
					type: 'application/pdf',
					arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer
				},
				db
			})
		).rejects.toThrow(/Duplicate PDF/);

		await expect(reprocessStoredPaper('missing-paper', { db })).rejects.toThrow(/not found/);

		expect(verifyQuoteAgainstPages(undefined, [], 1, 'anything').status).toBe('rejected');
		expect(verifyQuoteAgainstPages(ing.paper, [], 1, 'anything').status).toBe('rejected');
		expect(
			verifyQuoteAgainstPages(
				ing.paper,
				[
					{
						id: 'p1',
						paperId: ing.paper.id,
						pageNumber: 1,
						text: 'short',
						charCount: 5,
						startOffset: 0,
						endOffset: 5,
						sectionHeading: null,
						extractionStatus: 'extracted',
						extractedAt: '2026-01-01T00:00:00Z'
					}
				],
				1,
				'abc'
			).status
		).toBe('unverified');

		expect(selectBoundedPaperChunks([], 1000)).toEqual([]);

		const abortCtrl = new AbortController();
		abortCtrl.abort();
		await expect(
			extractFromProvider(
				'pap_abort',
				{
					numPages: 2,
					getMetadata: async () => ({ info: {} }),
					getPageText: async () => 'text'
				},
				{ signal: abortCtrl.signal }
			)
		).rejects.toThrow(/cancelled/);

		expect(isQuotaExceededError(new Error('normal error'))).toBe(false);
		await expect(
			runStorageWrite(async () => {
				throw new Error('non-quota');
			})
		).rejects.toThrow('non-quota');

		db.close();
	});
});
