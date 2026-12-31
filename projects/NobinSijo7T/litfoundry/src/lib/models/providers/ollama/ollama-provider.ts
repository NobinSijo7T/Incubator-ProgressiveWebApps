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

export interface OllamaProviderOptions {
	getBaseUrl: () => string;
	fetchImpl?: typeof fetch;
}

export function normalizeOllamaBaseUrl(rawUrl: string): string {
	const trimmed = rawUrl.trim().replace(/\/+$/, '');
	if (!trimmed) return APP_CONFIG.providers.defaultOllamaBaseUrl;
	return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

export const OLLAMA_CORS_GUIDANCE =
	'If running LitFoundry from GitHub Pages (HTTPS) or a non-localhost origin, start Ollama with OLLAMA_ORIGINS="https://aossie-org.github.io,http://localhost:*" and note that browsers may block HTTPS-to-HTTP localhost requests depending on local network permissions.';

export class OllamaProvider implements LLMProvider {
	readonly id = 'ollama';
	readonly label = 'Ollama (Local)';
	readonly category = 'ollama' as const;
	readonly requiresNetwork = false;

	private getBaseUrl: () => string;
	private fetchImpl: typeof fetch;

	constructor(options: OllamaProviderOptions) {
		this.getBaseUrl = options.getBaseUrl;
		this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
	}

	private endpoint(path: string): string {
		const base = normalizeOllamaBaseUrl(this.getBaseUrl());
		return `${base}${path.startsWith('/') ? path : `/${path}`}`;
	}

	async checkAvailability(signal?: AbortSignal): Promise<ProviderAvailability> {
		try {
			const res = await this.fetchImpl(this.endpoint('/tags'), {
				method: 'GET',
				signal
			});
			if (!res.ok) {
				return {
					available: false,
					reason: `Ollama endpoint responded with HTTP ${res.status}.`,
					details: OLLAMA_CORS_GUIDANCE
				};
			}
			const data = (await res.json()) as { models?: Array<{ name: string }> };
			const count = data.models?.length ?? 0;
			return {
				available: true,
				reason:
					count > 0
						? `Connected to Ollama (${count} local model${count === 1 ? '' : 's'} available).`
						: 'Connected to Ollama, but no models are pulled yet (run `ollama pull <model>`).'
			};
		} catch (error) {
			return {
				available: false,
				reason: `Could not reach Ollama at ${normalizeOllamaBaseUrl(this.getBaseUrl())}: ${error instanceof Error ? error.message : 'Connection failed'}`,
				details: OLLAMA_CORS_GUIDANCE
			};
		}
	}

	async listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
		const res = await this.fetchImpl(this.endpoint('/tags'), {
			method: 'GET',
			signal
		});
		if (!res.ok) {
			throw new Error(`Failed to list Ollama models (HTTP ${res.status}).`);
		}
		const data = (await res.json()) as {
			models?: Array<{ name: string; size?: number; details?: { parameter_size?: string } }>;
		};
		return (data.models ?? []).map((m) => ({
			id: m.name,
			label: m.details?.parameter_size ? `${m.name} (${m.details.parameter_size})` : m.name,
			providerId: this.id,
			isDownloaded: true
		}));
	}

	async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>> {
		const res = await this.fetchImpl(this.endpoint('/chat'), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			signal: request.signal,
			body: JSON.stringify({
				model: request.model,
				stream: false,
				format: 'json',
				options: {
					temperature: request.temperature ?? 0.1
				},
				messages: [
					{ role: 'system', content: request.systemPrompt },
					{ role: 'user', content: request.userPrompt }
				]
			})
		});

		if (res.status === 404) {
			throw new Error(
				`Ollama model "${request.model}" was not found. Pull it locally with: ollama pull ${request.model}`
			);
		}
		if (!res.ok) {
			const msg = await res.text().catch(() => '');
			throw new Error(`Ollama generation failed (HTTP ${res.status}): ${msg || res.statusText}`);
		}

		const json = (await res.json()) as {
			message?: { content?: string };
			prompt_eval_count?: number;
			eval_count?: number;
		};

		const rawText = json.message?.content ?? '';
		const data = parseStructuredOutput(rawText, request.schema);

		return {
			data,
			rawText,
			providerId: this.id,
			model: request.model,
			usage: {
				promptTokens: json.prompt_eval_count,
				completionTokens: json.eval_count,
				totalTokens:
					typeof json.prompt_eval_count === 'number' && typeof json.eval_count === 'number'
						? json.prompt_eval_count + json.eval_count
						: undefined
			}
		};
	}

	async *generateText(request: TextRequest): AsyncIterable<string> {
		const res = await this.fetchImpl(this.endpoint('/chat'), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			signal: request.signal,
			body: JSON.stringify({
				model: request.model,
				stream: true,
				options: { temperature: request.temperature ?? 0.2 },
				messages: [
					{ role: 'system', content: request.systemPrompt },
					{ role: 'user', content: request.userPrompt }
				]
			})
		});

		if (!res.ok || !res.body) {
			throw new Error(`Ollama streaming request failed (HTTP ${res.status}).`);
		}

		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed) continue;
				try {
					const chunk = JSON.parse(trimmed) as { message?: { content?: string } };
					if (chunk.message?.content) {
						yield chunk.message.content;
					}
				} catch {
					// Skip incomplete JSON frame
				}
			}
		}
	}
}
