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

export interface WebLLMProgress {
	progress: number;
	text: string;
	timeElapsed?: number;
}

export interface WebLLMHardwareStatus {
	webGpuSupported: boolean;
	deviceMemoryGb: number | null;
	loadedModelId: string | null;
	isDownloading: boolean;
}

type WebLLMEngineInstance = {
	chat: {
		completions: {
			create: (params: Record<string, unknown>) => Promise<unknown>;
		};
	};
	unload?: () => Promise<void>;
	interruptGenerate?: () => void;
};

export function checkWebGPUEnvironment(): { supported: boolean; reason: string; deviceMemoryGb: number | null } {
	if (typeof navigator === 'undefined') {
		return { supported: false, reason: 'Browser runtime required for WebGPU.', deviceMemoryGb: null };
	}
	const nav = navigator as Navigator & { gpu?: unknown; deviceMemory?: number };
	const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
	if (!nav.gpu) {
		return {
			supported: false,
			reason:
				'WebGPU is not available in this browser or device. Use Ollama or a BYOK cloud provider instead; all PDF reading and local search features remain available.',
			deviceMemoryGb
		};
	}
	if (deviceMemoryGb !== null && deviceMemoryGb < 4) {
		return {
			supported: true,
			reason: `WebGPU is present, but reported device memory (${deviceMemoryGb} GB) is low. Smaller 1B quantized models are recommended.`,
			deviceMemoryGb
		};
	}
	return {
		supported: true,
		reason: 'WebGPU is supported. Select a model to download and cache it locally in the browser.',
		deviceMemoryGb
	};
}

export class WebLLMProvider implements LLMProvider {
	readonly id = 'webllm';
	readonly label = 'Browser AI (WebLLM / WebGPU)';
	readonly category = 'webllm' as const;
	readonly requiresNetwork = false;

	private engine: WebLLMEngineInstance | null = null;
	private loadedModelId: string | null = null;
	private loadingAbortRequested = false;
	private isDownloading = false;

	getHardwareStatus(): WebLLMHardwareStatus {
		const env = checkWebGPUEnvironment();
		return {
			webGpuSupported: env.supported,
			deviceMemoryGb: env.deviceMemoryGb,
			loadedModelId: this.loadedModelId,
			isDownloading: this.isDownloading
		};
	}

	async checkAvailability(): Promise<ProviderAvailability> {
		const env = checkWebGPUEnvironment();
		if (!env.supported) {
			return { available: false, reason: env.reason };
		}
		if (this.loadedModelId) {
			return {
				available: true,
				reason: `WebLLM ready with cached model "${this.loadedModelId}". Works offline once cached.`
			};
		}
		return {
			available: true,
			reason: env.reason
		};
	}

	async listModels(): Promise<ModelInfo[]> {
		const webllm = await import('@mlc-ai/web-llm').catch(() => null);
		const results: ModelInfo[] = [];

		for (const m of APP_CONFIG.providers.webllmRecommendedModels) {
			let isDownloaded = this.loadedModelId === m.id;
			if (webllm?.hasModelInCache) {
				isDownloaded = await webllm.hasModelInCache(m.id).catch(() => isDownloaded);
			}
			results.push({
				id: m.id,
				label: m.label,
				providerId: this.id,
				sizeHint: `~${Math.round(m.vramMb / 100) / 10} GB VRAM`,
				isDownloaded
			});
		}
		return results;
	}

	async loadModel(
		modelId: string,
		onProgress?: (progress: WebLLMProgress) => void,
		signal?: AbortSignal
	): Promise<void> {
		const env = checkWebGPUEnvironment();
		if (!env.supported) {
			throw new Error(env.reason);
		}
		if (this.loadedModelId === modelId && this.engine) {
			return;
		}

		this.loadingAbortRequested = false;
		this.isDownloading = true;
		const onAbort = () => {
			this.loadingAbortRequested = true;
		};
		signal?.addEventListener('abort', onAbort, { once: true });

		try {
			const webllm = await import('@mlc-ai/web-llm');
			if (this.engine?.unload) {
				await this.engine.unload().catch(() => undefined);
			}

			const engine = await webllm.CreateMLCEngine(modelId, {
				initProgressCallback: (report) => {
					if (this.loadingAbortRequested) {
						throw new DOMException('Model download cancelled by user.', 'AbortError');
					}
					onProgress?.({
						progress: report.progress,
						text: report.text,
						timeElapsed: report.timeElapsed
					});
				}
			});

			if (this.loadingAbortRequested) {
				await engine.unload?.().catch(() => undefined);
				throw new DOMException('Model download cancelled by user.', 'AbortError');
			}

			this.engine = engine as unknown as WebLLMEngineInstance;
			this.loadedModelId = modelId;
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') {
				throw error;
			}
			const msg = error instanceof Error ? error.message : String(error);
			if (/memory|oom|allocation|buffer/i.test(msg)) {
				throw new Error(
					`Insufficient GPU or browser memory to load "${modelId}". Try a smaller model or use Ollama/Cloud BYOK.`,
					{ cause: error }
				);
			}
			throw new Error(`Failed to initialize WebLLM model "${modelId}": ${msg}`, { cause: error });
		} finally {
			this.isDownloading = false;
			signal?.removeEventListener('abort', onAbort);
		}
	}

	async unloadModel(): Promise<void> {
		if (this.engine?.unload) {
			await this.engine.unload().catch(() => undefined);
		}
		this.engine = null;
		this.loadedModelId = null;
	}

	async removeCachedModel(modelId: string): Promise<void> {
		if (this.loadedModelId === modelId) {
			await this.unloadModel();
		}
		const webllm = await import('@mlc-ai/web-llm');
		if (webllm.deleteModelAllInfoInCache) {
			await webllm.deleteModelAllInfoInCache(modelId);
		}
	}

	async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>> {
		if (!this.engine || this.loadedModelId !== request.model) {
			throw new Error(
				`WebLLM model "${request.model}" is not loaded yet. Download and load it explicitly in Settings or the Analysis bar first.`
			);
		}

		const abortHandler = () => {
			this.engine?.interruptGenerate?.();
		};
		request.signal?.addEventListener('abort', abortHandler, { once: true });

		try {
			const response = (await this.engine.chat.completions.create({
				messages: [
					{ role: 'system', content: request.systemPrompt },
					{ role: 'user', content: request.userPrompt }
				],
				temperature: request.temperature ?? 0.1,
				response_format: { type: 'json_object' }
			})) as {
				choices?: Array<{ message?: { content?: string } }>;
				usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
			};

			const rawText = response.choices?.[0]?.message?.content ?? '';
			const data = parseStructuredOutput(rawText, request.schema);
			return {
				data,
				rawText,
				providerId: this.id,
				model: request.model,
				usage: response.usage
					? {
							promptTokens: response.usage.prompt_tokens,
							completionTokens: response.usage.completion_tokens,
							totalTokens: response.usage.total_tokens
						}
					: undefined
			};
		} finally {
			request.signal?.removeEventListener('abort', abortHandler);
		}
	}

	async *generateText(request: TextRequest): AsyncIterable<string> {
		if (!this.engine || this.loadedModelId !== request.model) {
			throw new Error(`WebLLM model "${request.model}" is not loaded.`);
		}
		const response = (await this.engine.chat.completions.create({
			messages: [
				{ role: 'system', content: request.systemPrompt },
				{ role: 'user', content: request.userPrompt }
			],
			temperature: request.temperature ?? 0.2
		})) as { choices?: Array<{ message?: { content?: string } }> };
		const text = response.choices?.[0]?.message?.content ?? '';
		if (text) yield text;
	}
}
