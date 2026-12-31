import type { LLMProvider } from '$lib/models/types';

export class ProviderRegistry {
	private providers = new Map<string, LLMProvider>();

	register(provider: LLMProvider): void {
		this.providers.set(provider.id, provider);
	}

	get(providerId: string): LLMProvider | undefined {
		return this.providers.get(providerId);
	}

	list(): LLMProvider[] {
		return Array.from(this.providers.values());
	}
}
