import { APP_CONFIG } from '$lib/config/app-config';
import { ProviderRegistry } from '$lib/models/provider-registry';
import { GeminiCloudProvider } from '$lib/models/providers/cloud/gemini-provider';
import { OpenAICompatibleProvider } from '$lib/models/providers/cloud/openai-provider';
import { OllamaProvider } from '$lib/models/providers/ollama/ollama-provider';
import { WebLLMProvider } from '$lib/models/providers/webllm/webllm-provider';
import type {
	LLMProvider,
	ProviderAvailability,
	StructuredRequest,
	StructuredResponse
} from '$lib/models/types';

/**
 * Coordinates provider selection, in-memory-only API key lifecycle,
 * request timeouts, and bounded retries.
 */
export class ProviderManager {
	readonly registry = new ProviderRegistry();
	readonly webllmProvider: WebLLMProvider;

	// Session-only volatile memory for user BYOK keys; never written to IndexedDB or backups.
	private sessionApiKeys = new Map<string, string>();
	private ollamaBaseUrl: string = APP_CONFIG.providers.defaultOllamaBaseUrl;
	private customBaseUrls = new Map<string, string>([
		[
			APP_CONFIG.providers.cloudProviders.openaiCompatible.id,
			APP_CONFIG.providers.cloudProviders.openaiCompatible.baseUrl
		],
		[APP_CONFIG.providers.cloudProviders.groq.id, APP_CONFIG.providers.cloudProviders.groq.baseUrl],
		[
			APP_CONFIG.providers.cloudProviders.nvidiaNim.id,
			APP_CONFIG.providers.cloudProviders.nvidiaNim.baseUrl
		]
	]);

	activeProviderId = 'ollama';
	activeModelId = '';

	constructor(fetchImpl?: typeof fetch) {
		this.webllmProvider = new WebLLMProvider();

		this.registry.register(this.webllmProvider);
		this.registry.register(
			new OllamaProvider({
				getBaseUrl: () => this.ollamaBaseUrl,
				fetchImpl
			})
		);
		this.registry.register(
			new GeminiCloudProvider({
				getApiKey: () => this.getSessionApiKey(APP_CONFIG.providers.cloudProviders.gemini.id),
				fetchImpl
			})
		);

		const openAiVariants = [
			{
				...APP_CONFIG.providers.cloudProviders.groq,
				corsNotice: 'Groq OpenAI-compatible endpoint (api.groq.com/openai/v1).'
			},
			{
				...APP_CONFIG.providers.cloudProviders.nvidiaNim,
				corsNotice:
					'NVIDIA NIM endpoint (integrate.api.nvidia.com/v1). Some browser origins may encounter CORS restrictions on hosted NIM endpoints; you can also point this URL to a self-hosted NIM with CORS enabled.'
			},
			{
				...APP_CONFIG.providers.cloudProviders.openaiCompatible,
				corsNotice: undefined
			}
		];

		for (const cfg of openAiVariants) {
			this.registry.register(
				new OpenAICompatibleProvider({
					id: cfg.id,
					label: cfg.label,
					defaultModels: cfg.defaultModels,
					corsNotice: cfg.corsNotice,
					getApiKey: () => this.getSessionApiKey(cfg.id),
					getBaseUrl: () => this.getProviderBaseUrl(cfg.id, cfg.baseUrl),
					fetchImpl
				})
			);
		}
	}

	registerProvider(provider: LLMProvider): void {
		this.registry.register(provider);
	}

	setSessionApiKey(providerId: string, key: string): void {
		const trimmed = key.trim();
		if (!trimmed) {
			this.sessionApiKeys.delete(providerId);
		} else {
			this.sessionApiKeys.set(providerId, trimmed);
		}
	}

	getSessionApiKey(providerId: string): string {
		return this.sessionApiKeys.get(providerId) ?? '';
	}

	hasSessionApiKey(providerId: string): boolean {
		return Boolean(this.sessionApiKeys.get(providerId));
	}

	clearAllSessionKeys(): void {
		this.sessionApiKeys.clear();
	}

	setOllamaBaseUrl(url: string): void {
		this.ollamaBaseUrl = url.trim() || APP_CONFIG.providers.defaultOllamaBaseUrl;
	}

	getOllamaBaseUrl(): string {
		return this.ollamaBaseUrl;
	}

	setProviderBaseUrl(providerId: string, url: string, fallback = ''): void {
		const trimmed = url.trim() || fallback;
		if (trimmed) {
			this.customBaseUrls.set(providerId, trimmed);
		}
	}

	getProviderBaseUrl(providerId: string, fallback = ''): string {
		return this.customBaseUrls.get(providerId) ?? fallback;
	}

	setOpenAiBaseUrl(url: string): void {
		this.setProviderBaseUrl(
			APP_CONFIG.providers.cloudProviders.openaiCompatible.id,
			url,
			APP_CONFIG.providers.cloudProviders.openaiCompatible.baseUrl
		);
	}

	getOpenAiBaseUrl(): string {
		return this.getProviderBaseUrl(
			APP_CONFIG.providers.cloudProviders.openaiCompatible.id,
			APP_CONFIG.providers.cloudProviders.openaiCompatible.baseUrl
		);
	}

	getActiveProvider(): LLMProvider {
		const provider = this.registry.get(this.activeProviderId);
		if (!provider) {
			throw new Error(`Unknown AI provider "${this.activeProviderId}".`);
		}
		return provider;
	}

	async checkProviderAvailability(
		providerId = this.activeProviderId,
		signal?: AbortSignal
	): Promise<ProviderAvailability> {
		const provider = this.registry.get(providerId);
		if (!provider) {
			return { available: false, reason: `Unknown provider "${providerId}".` };
		}
		return provider.checkAvailability(signal);
	}

	async executeStructured<T>(
		request: Omit<StructuredRequest<T>, 'model'> & { model?: string; providerId?: string }
	): Promise<StructuredResponse<T>> {
		const providerId = request.providerId ?? this.activeProviderId;
		const provider = this.registry.get(providerId);
		if (!provider) {
			throw new Error(`Unknown AI provider "${providerId}".`);
		}
		const model = request.model ?? this.activeModelId;
		if (!model) {
			throw new Error(`No model selected for provider "${provider.label}".`);
		}

		const timeoutMs = request.timeoutMs ?? APP_CONFIG.providers.defaultTimeoutMs;
		const maxAttempts = APP_CONFIG.providers.maxRetries + 1;
		let lastError: unknown;

		for (let attempt = 1; attempt <= maxAttempts; attempt++) {
			if (request.signal?.aborted) {
				throw new DOMException('Analysis cancelled by user.', 'AbortError');
			}

			const timeoutController = new AbortController();
			const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
			const forwardAbort = () => timeoutController.abort();
			request.signal?.addEventListener('abort', forwardAbort, { once: true });

			try {
				return await provider.generateStructured({
					...request,
					model,
					signal: timeoutController.signal
				});
			} catch (error) {
				lastError = error;
				if (request.signal?.aborted) {
					throw new DOMException('Analysis cancelled by user.', 'AbortError');
				}
				const message = error instanceof Error ? error.message : String(error);
				// Do not retry auth, missing model, or user aborts
				if (/key|401|403|not found|not loaded/i.test(message) || attempt >= maxAttempts) {
					throw error;
				}
				await new Promise((r) => setTimeout(r, APP_CONFIG.providers.retryDelayMs));
			} finally {
				clearTimeout(timer);
				request.signal?.removeEventListener('abort', forwardAbort);
			}
		}

		throw lastError instanceof Error ? lastError : new Error('Structured generation failed.');
	}
}

let sharedManager: ProviderManager | null = null;

export function getProviderManager(): ProviderManager {
	if (!sharedManager) {
		sharedManager = new ProviderManager();
		if (typeof window !== 'undefined') {
			window.addEventListener('beforeunload', () => {
				sharedManager?.clearAllSessionKeys();
			});
		}
	}
	return sharedManager;
}
