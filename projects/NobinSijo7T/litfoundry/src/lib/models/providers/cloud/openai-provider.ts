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

function isJsonValidationFailure(text: string): boolean {
	try {
		const payload = JSON.parse(text) as { error?: { code?: string } };
		return payload.error?.code === 'json_validate_failed';
	} catch {
		return /json_validate_failed/i.test(text);
	}
}

export interface OpenAICompatibleProviderOptions {
	id?: string;
	label?: string;
	defaultModels?: readonly string[];
	corsNotice?: string;
	getApiKey: () => string;
	getBaseUrl?: () => string;
	fetchImpl?: typeof fetch;
}

export class OpenAICompatibleProvider implements LLMProvider {
	readonly id: string;
	readonly label: string;
	readonly category = 'cloud' as const;
	readonly requiresNetwork = true;

	private defaultModels: readonly string[];
	private corsNotice?: string;
	private getApiKey: () => string;
	private getBaseUrl: () => string;
	private fetchImpl: typeof fetch;

	constructor(options: OpenAICompatibleProviderOptions) {
		this.id = options.id ?? APP_CONFIG.providers.cloudProviders.openaiCompatible.id;
		this.label = options.label ?? APP_CONFIG.providers.cloudProviders.openaiCompatible.label;
		this.defaultModels =
			options.defaultModels ?? APP_CONFIG.providers.cloudProviders.openaiCompatible.defaultModels;
		this.corsNotice = options.corsNotice;
		this.getApiKey = options.getApiKey;
		this.getBaseUrl =
			options.getBaseUrl ?? (() => APP_CONFIG.providers.cloudProviders.openaiCompatible.baseUrl);
		this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
	}

	private endpoint(path: string): string {
		return `${this.getBaseUrl().trim().replace(/\/+$/, '')}${path}`;
	}

	async checkAvailability(signal?: AbortSignal): Promise<ProviderAvailability> {
		const apiKey = this.getApiKey().trim();
		if (!apiKey) {
			return {
				available: false,
				reason: `Enter a ${this.label} API key (stored in memory for this session only).`,
				details: this.corsNotice
			};
		}
		if (typeof navigator !== 'undefined' && !navigator.onLine) {
			return {
				available: false,
				reason: 'Browser is offline. Cloud AI providers require an internet connection.'
			};
		}
		try {
			const res = await this.fetchImpl(this.endpoint('/models'), {
				method: 'GET',
				headers: { Authorization: `Bearer ${apiKey}` },
				signal
			});
			if (!res.ok) {
				return {
					available: false,
					reason: `Provider returned HTTP ${res.status}. Verify API key and CORS support for this endpoint.`
				};
			}
			return {
				available: true,
				reason: `${this.label} endpoint verified for this session.`
			};
		} catch (error) {
			return {
				available: false,
				reason: `Connection or CORS check failed: ${error instanceof Error ? error.message : 'Network error'}`,
				details: this.corsNotice
			};
		}
	}

	async listModels(): Promise<ModelInfo[]> {
		const fallback = () =>
			this.defaultModels.map((id) => ({
				id,
				label: id,
				providerId: this.id
			}));

		const apiKey = this.getApiKey().trim();
		if (!apiKey || (typeof navigator !== 'undefined' && !navigator.onLine)) {
			return fallback();
		}

		try {
			const res = await this.fetchImpl(this.endpoint('/models'), {
				method: 'GET',
				headers: { Authorization: `Bearer ${apiKey}` }
			});
			if (!res.ok) return fallback();
			const payload = (await res.json()) as {
				data?: Array<{ id?: string; active?: boolean }>;
			};
			const ids = (payload.data ?? [])
				.filter((m) => typeof m.id === 'string' && m.id.trim().length > 0 && m.active !== false)
				.map((m) => m.id!.trim())
				.sort((a, b) => a.localeCompare(b));
			if (ids.length === 0) return fallback();
			return ids.map((id) => ({
				id,
				label: id,
				providerId: this.id
			}));
		} catch {
			return fallback();
		}
	}

	async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>> {
		const apiKey = this.getApiKey().trim();
		if (!apiKey) {
			throw new Error('Missing cloud API key. Please enter your session API key in Settings.');
		}

		let res: Response;
		let jsonModeFallback = false;
		let responseErrorText = '';
		const sendRequest = (useJsonMode: boolean): Promise<Response> =>
			this.fetchImpl(this.endpoint('/chat/completions'), {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${apiKey}`
				},
				signal: request.signal,
				body: JSON.stringify({
					model: request.model,
					temperature: request.temperature ?? 0.1,
					...(request.maxTokens ? { max_tokens: request.maxTokens } : {}),
					...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
					messages: [
						{ role: 'system', content: request.systemPrompt },
						{ role: 'user', content: request.userPrompt }
					]
				})
			});

		try {
			res = await sendRequest(true);
			if (!res.ok) {
				responseErrorText = await res.text().catch(() => '');
				if (isJsonValidationFailure(responseErrorText)) {
					// Groq and some compatible gateways can reject an otherwise usable
					// generation with a transient JSON-mode validation failure. The prompt
					// still requires JSON, and parseStructuredOutput remains the final guard.
					jsonModeFallback = true;
					res = await sendRequest(false);
				}
			}
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') throw error;
			const baseMsg = error instanceof Error ? error.message : 'Network error';
			const hint = this.corsNotice ? ` ${this.corsNotice}` : '';
			throw new Error(
				`${this.label} request blocked or failed (${baseMsg}). The endpoint may omit browser CORS headers (Access-Control-Allow-Origin).${hint}`,
				{ cause: error }
			);
		}

		if (!res.ok) {
			const text = responseErrorText || (await res.text().catch(() => ''));
			throw new Error(
				`Cloud API error (HTTP ${res.status}${jsonModeFallback ? ', JSON mode fallback' : ''}): ${text.slice(0, 240) || res.statusText}`
			);
		}

		const payload = (await res.json()) as {
			choices?: Array<{ message?: { content?: string } }>;
			usage?: {
				prompt_tokens?: number;
				completion_tokens?: number;
				total_tokens?: number;
			};
		};

		const rawText = payload.choices?.[0]?.message?.content ?? '';
		const data = parseStructuredOutput(rawText, request.schema);

		return {
			data,
			rawText,
			providerId: this.id,
			model: request.model,
			usage: payload.usage
				? {
						promptTokens: payload.usage.prompt_tokens,
						completionTokens: payload.usage.completion_tokens,
						totalTokens: payload.usage.total_tokens
					}
				: undefined
		};
	}

	async *generateText(request: TextRequest): AsyncIterable<string> {
		const apiKey = this.getApiKey().trim();
		if (!apiKey) throw new Error('Missing cloud API key.');
		let res: Response;
		try {
			res = await this.fetchImpl(this.endpoint('/chat/completions'), {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${apiKey}`
				},
				signal: request.signal,
				body: JSON.stringify({
					model: request.model,
					temperature: request.temperature ?? 0.2,
					messages: [
						{ role: 'system', content: request.systemPrompt },
						{ role: 'user', content: request.userPrompt }
					]
				})
			});
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') throw error;
			const baseMsg = error instanceof Error ? error.message : 'Network error';
			const hint = this.corsNotice ? ` ${this.corsNotice}` : '';
			throw new Error(
				`${this.label} request blocked or failed (${baseMsg}). The endpoint may omit browser CORS headers (Access-Control-Allow-Origin).${hint}`,
				{ cause: error }
			);
		}
		if (!res.ok) throw new Error(`Cloud API error (HTTP ${res.status}).`);
		const payload = (await res.json()) as {
			choices?: Array<{ message?: { content?: string } }>;
		};
		const content = payload.choices?.[0]?.message?.content ?? '';
		if (content) yield content;
	}
}
