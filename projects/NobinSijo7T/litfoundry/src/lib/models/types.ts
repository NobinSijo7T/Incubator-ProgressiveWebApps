import type { z } from 'zod';

export type ProviderCategory = 'webllm' | 'ollama' | 'cloud';

export interface ModelInfo {
	id: string;
	label: string;
	providerId: string;
	description?: string;
	sizeHint?: string;
	isDownloaded?: boolean;
}

export interface TokenUsage {
	promptTokens?: number;
	completionTokens?: number;
	totalTokens?: number;
}

export interface StructuredRequest<T> {
	model: string;
	systemPrompt: string;
	userPrompt: string;
	schema: z.ZodType<T>;
	signal?: AbortSignal;
	timeoutMs?: number;
	temperature?: number;
	maxTokens?: number;
}

export interface StructuredResponse<T> {
	data: T;
	rawText: string;
	usage?: TokenUsage;
	providerId: string;
	model: string;
}

export interface TextRequest {
	model: string;
	systemPrompt: string;
	userPrompt: string;
	signal?: AbortSignal;
	timeoutMs?: number;
	temperature?: number;
	maxTokens?: number;
}

export interface ProviderAvailability {
	available: boolean;
	reason: string;
	details?: string;
}

export interface LLMProvider {
	id: string;
	label: string;
	category: ProviderCategory;
	requiresNetwork: boolean;

	checkAvailability(signal?: AbortSignal): Promise<ProviderAvailability>;

	listModels(signal?: AbortSignal): Promise<ModelInfo[]>;

	generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>>;

	generateText(request: TextRequest): AsyncIterable<string>;
}
