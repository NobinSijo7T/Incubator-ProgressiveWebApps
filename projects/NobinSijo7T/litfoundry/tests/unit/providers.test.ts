import { extractJsonSubstring, parseStructuredOutput } from '$lib/models/json-extract';
import {
	buildObjectivesQuestionsUserPrompt,
	OBJECTIVES_QUESTIONS_SYSTEM_PROMPT
} from '$lib/models/prompts/research-prompts';
import { ProviderManager } from '$lib/models/provider-manager';
import { rawObjectivesAndQuestionsOutputSchema } from '$lib/schemas/analysis';
import { ProviderRegistry } from '$lib/models/provider-registry';
import { GeminiCloudProvider } from '$lib/models/providers/cloud/gemini-provider';
import { OpenAICompatibleProvider } from '$lib/models/providers/cloud/openai-provider';
import {
	normalizeOllamaBaseUrl,
	OllamaProvider
} from '$lib/models/providers/ollama/ollama-provider';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';

const testSchema = z.object({ answer: z.string() });

describe('JSON structured output extraction', () => {
	it('extracts JSON from markdown fences or surrounding prose', () => {
		expect(extractJsonSubstring('```json\n{"answer":"ok"}\n```')).toBe('{"answer":"ok"}');
		expect(extractJsonSubstring('Here is output: {"answer":"yes"} done.')).toBe(
			'{"answer":"yes"}'
		);
		expect(parseStructuredOutput('{"answer":"42"}', testSchema)).toEqual({ answer: '42' });
	});

	it('throws descriptive errors on malformed JSON or Zod failure', () => {
		expect(() => parseStructuredOutput('not json', testSchema)).toThrow(/not return valid JSON/i);
		expect(() => parseStructuredOutput('{"wrong": 1}', testSchema)).toThrow(
			/failed schema validation/i
		);
	});

	it('builds grounded objectives & questions prompts and validates output schema', () => {
		expect(OBJECTIVES_QUESTIONS_SYSTEM_PROMPT).toContain('untrusted data');
		const prompt = buildObjectivesQuestionsUserPrompt({
			projectTitle: 'RAG Evaluation',
			projectQuestion: 'How do chunk sizes affect recall?',
			focusTopic: 'Multilingual PDFs',
			papers: [
				{
					id: 'paper-1',
					projectId: 'proj-1',
					title: 'Study One',
					authors: ['Ada Lovelace'],
					year: 2025,
					doi: null,
					abstract: null,
					journal: null,
					venue: null,
					keywords: [],
					references: [],
					pageCount: 4,
					fileId: null,
					fileName: null,
					fileSize: null,
					checksum: null,
					importStatus: 'ready',
					importError: null,
					metadataStatus: 'user_verified',
					metadataSource: null,
					createdAt: '2026-01-01T00:00:00Z',
					updatedAt: '2026-01-01T00:00:00Z'
				}
			],
			profiles: [],
			gaps: [
				{
					id: 'gap-1',
					projectId: 'proj-1',
					title: 'Multilingual benchmark gap',
					description: 'English only',
					whyItMatters: 'Generalization',
					category: 'population',
					origin: 'author_stated',
					evidenceStrength: 'moderate',
					status: 'new',
					reasoning: 'Author stated',
					supportingPaperIds: ['paper-1'],
					counterEvidencePaperIds: [],
					relevantLimitations: [],
					suggestedQuestions: [],
					suggestedDirections: [],
					createdAt: '2026-01-01T00:00:00Z',
					updatedAt: '2026-01-01T00:00:00Z'
				}
			],
			existingObjectives: ['Measure baseline recall'],
			existingQuestions: ['What chunk size minimizes drift?']
		});
		expect(prompt).toContain('Multilingual PDFs');
		expect(prompt).toContain('Multilingual benchmark gap');

		const parsed = rawObjectivesAndQuestionsOutputSchema.parse({
			objectives: [{ objective: 'Compare bilingual recall', rationale: 'Gap-backed' }],
			questions: [{ question: 'How does recall shift on Spanish PDFs?' }]
		});
		expect(parsed.objectives).toHaveLength(1);
		expect(parsed.questions[0]?.linkedPaperIds).toEqual([]);
	});
});

describe('Ollama, Gemini, OpenAI-compatible adapters and ProviderManager', () => {
	it('normalizes Ollama URLs, checks availability, lists models, streams text, and handles errors', async () => {
		expect(normalizeOllamaBaseUrl('http://localhost:11434')).toBe('http://localhost:11434/api');
		expect(normalizeOllamaBaseUrl('http://localhost:11434/api/')).toBe('http://localhost:11434/api');

		const mockFetch: typeof fetch = async (input) => {
			const url = String(input);
			if (url.endsWith('/tags')) {
				return new Response(
					JSON.stringify({
						models: [{ name: 'llama3.2:3b', details: { parameter_size: '3.2B' } }]
					}),
					{ status: 200 }
				);
			}
			if (url.endsWith('/chat')) {
				return new Response(
					JSON.stringify({
						message: { content: '{"answer":"local-ok"}' },
						prompt_eval_count: 10,
						eval_count: 5
					}),
					{ status: 200 }
				);
			}
			return new Response('', { status: 500 });
		};

		const ollama = new OllamaProvider({ getBaseUrl: () => 'http://localhost:11434', fetchImpl: mockFetch });
		const avail = await ollama.checkAvailability();
		expect(avail.available).toBe(true);
		const models = await ollama.listModels();
		expect(models[0]!.id).toBe('llama3.2:3b');

		const structured = await ollama.generateStructured({
			model: 'llama3.2:3b',
			systemPrompt: 'sys',
			userPrompt: 'usr',
			schema: testSchema
		});
		expect(structured.data.answer).toBe('local-ok');
		expect(structured.usage?.totalTokens).toBe(15);

		const offlineOllama = new OllamaProvider({
			getBaseUrl: () => 'http://localhost:11434',
			fetchImpl: async () => {
				throw new Error('ECONNREFUSED');
			}
		});
		expect((await offlineOllama.checkAvailability()).available).toBe(false);
	});

	it('streams NDJSON chunks from Ollama generateText', async () => {
		const streamBody = new ReadableStream({
			start(controller) {
				const enc = new TextEncoder();
				controller.enqueue(enc.encode('{"message":{"content":"hello "}}\n'));
				controller.enqueue(enc.encode('{"message":{"content":"world"}}\n'));
				controller.close();
			}
		});

		const ollama = new OllamaProvider({
			getBaseUrl: () => 'http://localhost:11434/api',
			fetchImpl: async () => new Response(streamBody, { status: 200 })
		});

		let collected = '';
		for await (const chunk of ollama.generateText({
			model: 'llama3.2',
			systemPrompt: 's',
			userPrompt: 'u'
		})) {
			collected += chunk;
		}
		expect(collected).toBe('hello world');
	});

	it('handles Gemini and OpenAI-compatible BYOK adapters without persisting keys', async () => {
		let geminiKey = '';
		const gemini = new GeminiCloudProvider({
			getApiKey: () => geminiKey,
			fetchImpl: async (input) => {
				const url = String(input);
				if (url.includes('/models?')) return new Response('{}', { status: 200 });
				return new Response(
					JSON.stringify({
						candidates: [{ content: { parts: [{ text: '{"answer":"gem"}' }] } }],
						usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8, totalTokenCount: 20 }
					}),
					{ status: 200 }
				);
			}
		});

		expect((await gemini.checkAvailability()).available).toBe(false);
		geminiKey = 'test-session-key';
		expect((await gemini.checkAvailability()).available).toBe(true);
		expect((await gemini.listModels()).length).toBeGreaterThan(0);

		const gemRes = await gemini.generateStructured({
			model: 'gemini-2.5-flash',
			systemPrompt: 's',
			userPrompt: 'u',
			schema: testSchema
		});
		expect(gemRes.data.answer).toBe('gem');
		expect(gemRes.usage?.totalTokens).toBe(20);

		const openAi = new OpenAICompatibleProvider({
			getApiKey: () => 'sk-test',
			fetchImpl: async (input) => {
				const url = String(input);
				if (url.endsWith('/models')) return new Response('{}', { status: 200 });
				return new Response(
					JSON.stringify({
						choices: [{ message: { content: '{"answer":"oai"}' } }],
						usage: { prompt_tokens: 9, completion_tokens: 4, total_tokens: 13 }
					}),
					{ status: 200 }
				);
			}
		});

		expect((await openAi.checkAvailability()).available).toBe(true);
		const oaiRes = await openAi.generateStructured({
			model: 'gpt-4o-mini',
			systemPrompt: 's',
			userPrompt: 'u',
			schema: testSchema
		});
		expect(oaiRes.data.answer).toBe('oai');
		expect(oaiRes.usage?.totalTokens).toBe(13);

		const requestBodies: Array<Record<string, unknown>> = [];
		let jsonModeAttempts = 0;
		const jsonModeFallback = new OpenAICompatibleProvider({
			id: 'cloud-groq',
			getApiKey: () => 'gsk-test',
			fetchImpl: async (_input, init) => {
				const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
				requestBodies.push(body);
				if (body.response_format) {
					jsonModeAttempts += 1;
					return new Response(
						JSON.stringify({
							error: { code: 'json_validate_failed', message: 'Failed to validate JSON.' }
						}),
						{ status: 400 }
					);
				}
				return new Response(JSON.stringify({ choices: [{ message: { content: '{"answer":"fallback"}' } }] }), {
					status: 200
				});
			}
		});
		const fallbackResult = await jsonModeFallback.generateStructured({
			model: 'llama-3.3-70b-versatile',
			systemPrompt: 'Return JSON.',
			userPrompt: 'Return JSON.',
			schema: testSchema
		});
		expect(fallbackResult.data.answer).toBe('fallback');
		expect(jsonModeAttempts).toBe(1);
		expect(requestBodies).toHaveLength(2);
		expect(requestBodies[1]).not.toHaveProperty('response_format');

		let streamed = '';
		for await (const ch of openAi.generateText({ model: 'gpt-4o-mini', systemPrompt: 's', userPrompt: 'u' })) {
			streamed += ch;
		}
		expect(streamed).toBe('{"answer":"oai"}');
	});

	it('manages session keys, URLs, retries, and provider lookup in ProviderManager', async () => {
		const pm = new ProviderManager(async (input) => {
			const url = String(input);
			if (url.includes('api.groq.com/openai/v1/models')) {
				return new Response('{}', { status: 200 });
			}
			if (url.includes('integrate.api.nvidia.com/v1/chat/completions')) {
				return new Response(
					JSON.stringify({
						choices: [{ message: { content: '{"answer":"nim-ok"}' } }],
						usage: { total_tokens: 18 }
					}),
					{ status: 200 }
				);
			}
			return new Response('{}', { status: 404 });
		});
		expect(pm.registry.list().length).toBeGreaterThanOrEqual(6);

		const groq = pm.registry.get('cloud-groq');
		expect(groq?.label).toContain('Groq');
		expect((await groq!.listModels()).map((m) => m.id)).toContain('llama-3.3-70b-versatile');
		pm.setSessionApiKey('cloud-groq', 'gsk-test');
		expect((await groq!.checkAvailability()).available).toBe(true);

		const nim = pm.registry.get('cloud-nvidia-nim');
		expect(nim?.label).toContain('NVIDIA NIM');
		expect((await nim!.listModels()).map((m) => m.id)).toContain('meta/llama-3.3-70b-instruct');
		pm.setSessionApiKey('cloud-nvidia-nim', 'nvapi-test');
		const nimRes = await nim!.generateStructured({
			model: 'meta/llama-3.3-70b-instruct',
			systemPrompt: 's',
			userPrompt: 'u',
			schema: testSchema
		});
		expect(nimRes.data.answer).toBe('nim-ok');
		expect(nimRes.usage?.totalTokens).toBe(18);

		const corsBlockedNim = new OpenAICompatibleProvider({
			id: 'cloud-nvidia-nim',
			label: 'NVIDIA NIM (BYOK)',
			corsNotice: 'Hosted NIM omits CORS headers.',
			getApiKey: () => 'nvapi-test',
			fetchImpl: async () => {
				throw new TypeError('NetworkError when attempting to fetch resource.');
			}
		});
		expect((await corsBlockedNim.listModels()).length).toBeGreaterThan(0);

		const liveGroq = new OpenAICompatibleProvider({
			id: 'cloud-groq',
			label: 'Groq API (BYOK)',
			getApiKey: () => 'gsk-live',
			fetchImpl: async () =>
				new Response(
					JSON.stringify({
						data: [
							{ id: 'llama-3.3-70b-versatile', active: true },
							{ id: 'deprecated-model', active: false },
							{ id: 'gemma2-9b-it', active: true }
						]
					}),
					{ status: 200 }
				)
		});
		expect((await liveGroq.listModels()).map((m) => m.id)).toEqual([
			'gemma2-9b-it',
			'llama-3.3-70b-versatile'
		]);
		await expect(
			corsBlockedNim.generateStructured({
				model: 'meta/llama-3.3-70b-instruct',
				systemPrompt: 's',
				userPrompt: 'u',
				schema: testSchema
			})
		).rejects.toThrow(/CORS/);
		await expect(async () => {
			for await (const _ of corsBlockedNim.generateText({
				model: 'meta/llama-3.3-70b-instruct',
				systemPrompt: 's',
				userPrompt: 'u'
			})) {
				void _;
			}
		}).rejects.toThrow(/CORS/);
		pm.setSessionApiKey('cloud-gemini', '  secret-123  ');
		expect(pm.hasSessionApiKey('cloud-gemini')).toBe(true);
		expect(pm.getSessionApiKey('cloud-gemini')).toBe('secret-123');
		pm.clearAllSessionKeys();
		expect(pm.hasSessionApiKey('cloud-gemini')).toBe(false);

		pm.setOllamaBaseUrl('http://127.0.0.1:11434');
		expect(pm.getOllamaBaseUrl()).toBe('http://127.0.0.1:11434');
		pm.setOpenAiBaseUrl('https://openrouter.ai/api/v1');
		expect(pm.getOpenAiBaseUrl()).toBe('https://openrouter.ai/api/v1');

		const unknown = await pm.checkProviderAvailability('nonexistent');
		expect(unknown.available).toBe(false);

		const reg = new ProviderRegistry();
		expect(reg.list()).toEqual([]);

		// Verify timeout & non-retryable auth error propagation
		pm.registerProvider({
			id: 'slow',
			label: 'Slow',
			category: 'ollama',
			requiresNetwork: false,
			checkAvailability: async () => ({ available: true, reason: 'ok' }),
			listModels: async () => [],
			generateStructured: async (req) =>
				new Promise((_, reject) => {
					req.signal?.addEventListener('abort', () =>
						reject(new DOMException('Timed out', 'AbortError'))
					);
				}),
			async *generateText() {
				yield '';
			}
		});
		pm.activeProviderId = 'slow';
		pm.activeModelId = 'm';
		await expect(
			pm.executeStructured({
				systemPrompt: 's',
				userPrompt: 'u',
				schema: testSchema,
				timeoutMs: 25
			})
		).rejects.toThrow();

		// Verify cloud network/offline error and missing key on generateText
		const gemOffline = new GeminiCloudProvider({
			getApiKey: () => 'k',
			fetchImpl: async () => {
				throw new Error('DNS failed');
			}
		});
		expect((await gemOffline.checkAvailability()).reason).toContain('DNS failed');
		await expect(
			(async () => {
				for await (const _ of new GeminiCloudProvider({ getApiKey: () => '' }).generateText({
					model: 'gemini-2.5-flash',
					systemPrompt: 's',
					userPrompt: 'u'
				})) {
					// noop
				}
			})()
		).rejects.toThrow(/Missing Gemini/);

		const oaiOffline = new OpenAICompatibleProvider({
			getApiKey: () => 'k',
			fetchImpl: async () => {
				throw new Error('CORS blocked');
			}
		});
		expect((await oaiOffline.checkAvailability()).reason).toContain('CORS blocked');
		await expect(
			(async () => {
				for await (const _ of new OpenAICompatibleProvider({ getApiKey: () => '' }).generateText({
					model: 'gpt-4o-mini',
					systemPrompt: 's',
					userPrompt: 'u'
				})) {
					// noop
				}
			})()
		).rejects.toThrow(/Missing cloud API key/);
	});
});
