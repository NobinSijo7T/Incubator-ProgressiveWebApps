import { APP_CONFIG } from '$lib/config/app-config';
import { parseStructuredOutput } from '$lib/models/json-extract';
import type {
	LLMProvider,
	ModelInfo,
	ProviderAvailability,
	StructuredRequest,
	StructuredResponse,
	TextRequest
} from '$lib/models/types';

export interface CloudProviderOptions {
	getApiKey: () => string;
	fetchImpl?: typeof fetch;
}

export class GeminiCloudProvider implements LLMProvider {
	readonly id = APP_CONFIG.providers.cloudProviders.gemini.id;
	readonly label = APP_CONFIG.providers.cloudProviders.gemini.label;
	readonly category = 'cloud' as const;
	readonly requiresNetwork = true;

	private getApiKey: () => string;
	private fetchImpl: typeof fetch;

	constructor(options: CloudProviderOptions) {
		this.getApiKey = options.getApiKey;
		this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
	}

	async checkAvailability(signal?: AbortSignal): Promise<ProviderAvailability> {
		const apiKey = this.getApiKey().trim();
		if (!apiKey) {
			return {
				available: false,
				reason: 'Enter a Google Gemini API key (stored in memory for this session only).'
			};
		}
		if (typeof navigator !== 'undefined' && !navigator.onLine) {
			return {
				available: false,
				reason: 'Browser is offline. Cloud AI providers require an internet connection.'
			};
		}
		try {
			const url = `${APP_CONFIG.providers.cloudProviders.gemini.baseUrl}/models?key=${encodeURIComponent(apiKey)}`;
			const res = await this.fetchImpl(url, { method: 'GET', signal });
			if (!res.ok) {
				return {
					available: false,
					reason: `Gemini API rejected verification (HTTP ${res.status}). Check your API key.`
				};
			}
			return { available: true, reason: 'Google Gemini API key verified for this session.' };
		} catch (error) {
			return {
				available: false,
				reason: `Gemini connection check failed: ${error instanceof Error ? error.message : 'Network error'}`
			};
		}
	}

	async listModels(): Promise<ModelInfo[]> {
		return APP_CONFIG.providers.cloudProviders.gemini.defaultModels.map((id) => ({
			id,
			label: id,
			providerId: this.id
		}));
	}

	async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>> {
		const apiKey = this.getApiKey().trim();
		if (!apiKey) {
			throw new Error('Missing Gemini API key. Please enter your session API key in Settings.');
		}

		const url = `${APP_CONFIG.providers.cloudProviders.gemini.baseUrl}/models/${encodeURIComponent(request.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
		const res = await this.fetchImpl(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			signal: request.signal,
			body: JSON.stringify({
				systemInstruction: {
					parts: [{ text: request.systemPrompt }]
				},
				contents: [
					{
						role: 'user',
						parts: [{ text: request.userPrompt }]
					}
				],
				generationConfig: {
					temperature: request.temperature ?? 0.1,
					responseMimeType: 'application/json'
				}
			})
		});

		if (!res.ok) {
			const text = await res.text().catch(() => '');
			throw new Error(`Gemini API error (HTTP ${res.status}): ${text.slice(0, 240) || res.statusText}`);
		}

		const payload = (await res.json()) as {
			candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
			usageMetadata?: {
				promptTokenCount?: number;
				candidatesTokenCount?: number;
				totalTokenCount?: number;
			};
		};

		const rawText = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
		const data = parseStructuredOutput(rawText, request.schema);

		return {
			data,
			rawText,
			providerId: this.id,
			model: request.model,
			usage: payload.usageMetadata
				? {
						promptTokens: payload.usageMetadata.promptTokenCount,
						completionTokens: payload.usageMetadata.candidatesTokenCount,
						totalTokens: payload.usageMetadata.totalTokenCount
					}
				: undefined
		};
	}

	async *generateText(request: TextRequest): AsyncIterable<string> {
		const apiKey = this.getApiKey().trim();
		if (!apiKey) {
			throw new Error('Missing Gemini API key.');
		}
		const url = `${APP_CONFIG.providers.cloudProviders.gemini.baseUrl}/models/${encodeURIComponent(request.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
		const res = await this.fetchImpl(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			signal: request.signal,
			body: JSON.stringify({
				systemInstruction: { parts: [{ text: request.systemPrompt }] },
				contents: [{ role: 'user', parts: [{ text: request.userPrompt }] }],
				generationConfig: { temperature: request.temperature ?? 0.2 }
			})
		});
		if (!res.ok) {
			throw new Error(`Gemini API error (HTTP ${res.status}).`);
		}
		const payload = (await res.json()) as {
			candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
		};
		const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
		if (text) yield text;
	}
}
