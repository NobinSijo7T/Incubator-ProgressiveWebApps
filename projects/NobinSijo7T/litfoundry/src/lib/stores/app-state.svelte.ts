import { browser } from '$app/env';
import { getSafeSetting, setSafeSetting } from '$lib/db/repositories';
import { getStorageEstimate, type StorageEstimateInfo } from '$lib/db/storage-utils';
import { getProviderManager } from '$lib/models/provider-manager';
import type { ThemeMode, WorkspaceTab } from '$lib/types/domain';

class AppState {
	theme = $state<ThemeMode>('dark');
	activeProjectId = $state<string | null>(null);
	activeTab = $state<WorkspaceTab>('overview');
	selectedPaperId = $state<string | null>(null);
	readerPageNumber = $state<number>(1);
	readerHighlightQuote = $state<string | null>(null);
	sidebarCollapsed = $state<boolean>(false);
	isOnline = $state<boolean>(true);
	storageInfo = $state<StorageEstimateInfo>({
		supported: false,
		usageBytes: null,
		quotaBytes: null,
		usagePercent: null
	});
	activeProviderId = $state<string>('ollama');
	activeModelId = $state<string>('');
	ollamaBaseUrl = $state<string>('http://localhost:11434/api');
	openAiBaseUrl = $state<string>('https://api.openai.com/v1');
	cloudDisclosureAccepted = $state<boolean>(false);

	private initialized = false;

	async init(): Promise<void> {
		if (!browser || this.initialized) return;
		this.initialized = true;

		this.isOnline = navigator.onLine;
		window.addEventListener('online', () => {
			this.isOnline = true;
		});
		window.addEventListener('offline', () => {
			this.isOnline = false;
		});

		const savedTheme = await getSafeSetting<ThemeMode>('theme', 'light');
		this.applyTheme(savedTheme);

		const savedProjectId = await getSafeSetting<string | null>('activeProjectId', null);
		this.activeProjectId = savedProjectId;

		const savedProvider = await getSafeSetting<string>('activeProviderId', 'ollama');
		const savedModel = await getSafeSetting<string>('activeModelId', '');
		const savedOllamaUrl = await getSafeSetting<string>('ollamaBaseUrl', 'http://localhost:11434/api');
		const savedOpenAiUrl = await getSafeSetting<string>(
			'openAiBaseUrl',
			'https://api.openai.com/v1'
		);
		const savedGroqUrl = await getSafeSetting<string>(
			'groqBaseUrl',
			'https://api.groq.com/openai/v1'
		);
		const savedNimUrl = await getSafeSetting<string>(
			'nvidiaNimBaseUrl',
			'https://integrate.api.nvidia.com/v1'
		);

		this.activeProviderId = savedProvider;
		this.activeModelId = savedModel;
		this.ollamaBaseUrl = savedOllamaUrl;
		this.openAiBaseUrl = savedOpenAiUrl;

		const pm = getProviderManager();
		pm.activeProviderId = savedProvider;
		pm.activeModelId = savedModel;
		pm.setOllamaBaseUrl(savedOllamaUrl);
		pm.setOpenAiBaseUrl(savedOpenAiUrl);
		pm.setProviderBaseUrl('cloud-groq', savedGroqUrl, 'https://api.groq.com/openai/v1');
		pm.setProviderBaseUrl(
			'cloud-nvidia-nim',
			savedNimUrl,
			'https://integrate.api.nvidia.com/v1'
		);

		await this.refreshStorageEstimate();
	}

	async applyTheme(mode: ThemeMode): Promise<void> {
		this.theme = mode;
		if (browser) {
			const resolved =
				mode === 'system'
					? window.matchMedia('(prefers-color-scheme: dark)').matches
						? 'dark'
						: 'light'
					: mode;
			document.documentElement.setAttribute('data-theme', resolved);
			await setSafeSetting('theme', mode).catch(() => undefined);
		}
	}

	async selectProject(projectId: string | null): Promise<void> {
		this.activeProjectId = projectId;
		this.selectedPaperId = null;
		this.readerPageNumber = 1;
		this.readerHighlightQuote = null;
		if (browser) {
			await setSafeSetting('activeProjectId', projectId).catch(() => undefined);
		}
	}

	openEvidenceInReader(paperId: string, pageNumber: number, quote?: string): void {
		this.selectedPaperId = paperId;
		this.readerPageNumber = Math.max(1, pageNumber);
		this.readerHighlightQuote = quote ?? null;
		this.activeTab = 'reader';
	}

	async updateProviderSelection(providerId: string, modelId: string): Promise<void> {
		this.activeProviderId = providerId;
		this.activeModelId = modelId;
		const pm = getProviderManager();
		pm.activeProviderId = providerId;
		pm.activeModelId = modelId;
		if (browser) {
			await setSafeSetting('activeProviderId', providerId).catch(() => undefined);
			await setSafeSetting('activeModelId', modelId).catch(() => undefined);
		}
	}

	async updateOllamaUrl(url: string): Promise<void> {
		this.ollamaBaseUrl = url;
		getProviderManager().setOllamaBaseUrl(url);
		if (browser) {
			await setSafeSetting('ollamaBaseUrl', url).catch(() => undefined);
		}
	}

	async updateProviderBaseUrl(providerId: string, url: string, fallback: string): Promise<void> {
		getProviderManager().setProviderBaseUrl(providerId, url, fallback);
		if (providerId === 'cloud-openai') {
			this.openAiBaseUrl = url;
			if (browser) await setSafeSetting('openAiBaseUrl', url).catch(() => undefined);
		} else if (providerId === 'cloud-groq') {
			if (browser) await setSafeSetting('groqBaseUrl', url).catch(() => undefined);
		} else if (providerId === 'cloud-nvidia-nim') {
			if (browser) await setSafeSetting('nvidiaNimBaseUrl', url).catch(() => undefined);
		}
	}

	async updateOpenAiUrl(url: string): Promise<void> {
		await this.updateProviderBaseUrl('cloud-openai', url, 'https://api.openai.com/v1');
	}

	async refreshStorageEstimate(): Promise<void> {
		this.storageInfo = await getStorageEstimate();
	}
}

export const appState = new AppState();
