<script lang="ts">
	import { APP_CONFIG } from '$lib/config/app-config';
	import { deleteAllLocalData } from '$lib/db/repositories';
	import { getProviderManager } from '$lib/models/provider-manager';
	import { OLLAMA_CORS_GUIDANCE } from '$lib/models/providers/ollama/ollama-provider';
	import {
		checkWebGPUEnvironment,
		type WebLLMProgress
	} from '$lib/models/providers/webllm/webllm-provider';
	import type { ModelInfo, ProviderAvailability } from '$lib/models/types';
	import { appState } from '$lib/stores/app-state.svelte';
	import type { ThemeMode } from '$lib/types/domain';
	import { formatBytes } from '$lib/utils/text';
	import { AlertTriangle, CheckCircle2, ExternalLink, Trash2 } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import ProviderLogo from './ProviderLogo.svelte';

	interface Props {
		onDataReset: () => Promise<void>;
	}

	let { onDataReset }: Props = $props();

	const pm = getProviderManager();

	let selectedProviderId = $state(appState.activeProviderId);
	let selectedModelId = $state(appState.activeModelId);
	let ollamaUrlInput = $state(appState.ollamaBaseUrl);
	let cloudBaseUrlInput = $state(appState.openAiBaseUrl);
	let sessionApiKeyInput = $state('');

	const CLOUD_COMPAT_DEFAULTS: Record<string, string> = {
		[APP_CONFIG.providers.cloudProviders.groq.id]: APP_CONFIG.providers.cloudProviders.groq.baseUrl,
		[APP_CONFIG.providers.cloudProviders.nvidiaNim.id]:
			APP_CONFIG.providers.cloudProviders.nvidiaNim.baseUrl,
		[APP_CONFIG.providers.cloudProviders.openaiCompatible.id]:
			APP_CONFIG.providers.cloudProviders.openaiCompatible.baseUrl
	};

	const CLOUD_PROVIDER_CARDS = [
		{
			id: APP_CONFIG.providers.cloudProviders.gemini.id,
			title: 'Google Gemini',
			subtitle: 'BYOK · Cloud',
			defaultModel: APP_CONFIG.providers.cloudProviders.gemini.defaultModels[0],
			apiKeyUrl: 'https://aistudio.google.com/apikey',
			apiKeyLabel: 'Get Gemini API key'
		},
		{
			id: APP_CONFIG.providers.cloudProviders.groq.id,
			title: 'Groq API',
			subtitle: 'BYOK · Fast Inference',
			defaultModel: APP_CONFIG.providers.cloudProviders.groq.defaultModels[0],
			apiKeyUrl: 'https://console.groq.com/keys',
			apiKeyLabel: 'Get Groq API key'
		},
		{
			id: APP_CONFIG.providers.cloudProviders.nvidiaNim.id,
			title: 'NVIDIA NIM',
			subtitle: 'BYOK · Cloud / Self-Hosted',
			defaultModel: APP_CONFIG.providers.cloudProviders.nvidiaNim.defaultModels[0],
			apiKeyUrl: 'https://build.nvidia.com/explore/discover',
			apiKeyLabel: 'Get NVIDIA NIM key'
		},
		{
			id: APP_CONFIG.providers.cloudProviders.openaiCompatible.id,
			title: 'OpenAI-Compatible',
			subtitle: 'BYOK · Custom URL',
			defaultModel: APP_CONFIG.providers.cloudProviders.openaiCompatible.defaultModels[0],
			apiKeyUrl: 'https://platform.openai.com/api-keys',
			apiKeyLabel: 'Get OpenAI API key'
		}
	];

	const selectedCloudCard = $derived(
		CLOUD_PROVIDER_CARDS.find((card) => card.id === selectedProviderId) ?? null
	);

	let availableModels = $state<ModelInfo[]>([]);
	let availability = $state<ProviderAvailability | null>(null);
	let checking = $state(false);
	let checkRequestId = 0;
	let checkAbort: AbortController | null = null;

	// WebLLM download state
	let webllmProgress = $state<WebLLMProgress | null>(null);
	let webllmLoading = $state(false);
	let webllmError = $state<string | null>(null);
	let webllmAbort = $state<AbortController | null>(null);

	let confirmDeleteAll = $state(false);

	const webgpuEnv = $derived(checkWebGPUEnvironment());

	async function refreshProviderStatus() {
		const requestId = ++checkRequestId;
		checkAbort?.abort();
		const controller = new AbortController();
		checkAbort = controller;

		const targetProviderId = selectedProviderId;
		const targetModelId = selectedModelId;

		checking = true;
		availability = null;
		try {
			await appState.updateProviderSelection(targetProviderId, targetModelId);
			const provider = pm.registry.get(targetProviderId);
			const models = provider ? await provider.listModels().catch(() => []) : [];
			if (requestId !== checkRequestId) return;

			availableModels = models;
			if (!selectedModelId && models[0]) {
				selectedModelId = models[0].id;
				await appState.updateProviderSelection(targetProviderId, selectedModelId);
			}

			const result = await pm.checkProviderAvailability(targetProviderId, controller.signal);
			if (requestId !== checkRequestId) return;
			availability = result;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			if (requestId !== checkRequestId) return;
			availability = {
				available: false,
				reason: err instanceof Error ? err.message : 'Unable to check provider availability.'
			};
		} finally {
			if (requestId === checkRequestId) {
				checking = false;
			}
		}
	}

	function selectProvider(providerId: string, defaultModel: string) {
		selectedProviderId = providerId;
		selectedModelId = defaultModel;
		sessionApiKeyInput = pm.getSessionApiKey(providerId);
		const defaultBase = CLOUD_COMPAT_DEFAULTS[providerId];
		if (defaultBase) {
			cloudBaseUrlInput = pm.getProviderBaseUrl(providerId, defaultBase);
		}
		availableModels = [];
		availability = null;
		void refreshProviderStatus();
	}

	$effect(() => {
		const initialProvider = appState.activeProviderId;
		untrack(() => {
			selectedProviderId = initialProvider;
			selectedModelId = appState.activeModelId;
			sessionApiKeyInput = pm.getSessionApiKey(initialProvider);
			const defaultBase = CLOUD_COMPAT_DEFAULTS[initialProvider];
			if (defaultBase) {
				cloudBaseUrlInput = pm.getProviderBaseUrl(initialProvider, defaultBase);
			}
			void refreshProviderStatus();
		});
		return () => {
			checkAbort?.abort();
		};
	});

	async function saveSessionKey() {
		pm.setSessionApiKey(selectedProviderId, sessionApiKeyInput);
		await refreshProviderStatus();
	}

	function clearSessionKey() {
		sessionApiKeyInput = '';
		pm.setSessionApiKey(selectedProviderId, '');
		void refreshProviderStatus();
	}

	async function handleWebllmDownload() {
		if (!selectedModelId) return;
		webllmError = null;
		webllmLoading = true;
		webllmProgress = { progress: 0, text: 'Initializing WebGPU runtime...' };
		const controller = new AbortController();
		webllmAbort = controller;

		try {
			await pm.webllmProvider.loadModel(
				selectedModelId,
				(p) => {
					webllmProgress = p;
				},
				controller.signal
			);
			await appState.updateProviderSelection('webllm', selectedModelId);
			await refreshProviderStatus();
		} catch (err) {
			webllmError = err instanceof Error ? err.message : 'WebLLM initialization failed.';
		} finally {
			webllmLoading = false;
			webllmAbort = null;
		}
	}

	async function handleWebllmRemove(modelId: string) {
		await pm.webllmProvider.removeCachedModel(modelId);
		await refreshProviderStatus();
	}

	async function handleDeleteEverything() {
		await deleteAllLocalData();
		pm.clearAllSessionKeys();
		confirmDeleteAll = false;
		await appState.selectProject(null);
		await appState.refreshStorageEstimate();
		await onDataReset();
	}
</script>

<div class="space-y-6">
	<div class="border-b border-[var(--border)] pb-4">
		<h2 class="font-editorial text-2xl font-semibold">Workspace & AI Settings</h2>
		<p class="mt-1 text-sm text-[var(--muted)]">
			Switch seamlessly between local Ollama, in-browser WebLLM (WebGPU), or BYOK cloud adapters.
		</p>
	</div>

	<!-- Provider Configuration -->
	<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-5">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h3 class="font-editorial text-lg font-semibold">AI Provider Configuration</h3>
			<button
				type="button"
				disabled={checking}
				onclick={refreshProviderStatus}
				class="rounded border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:border-[var(--primary)]"
			>
				{checking ? 'Checking...' : 'Test Connection'}
			</button>
		</div>

		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
			<div
				class={`relative flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors ${
					selectedProviderId === 'ollama'
						? 'border-[var(--primary)] bg-[var(--secondary)]'
						: 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)]'
				}`}
			>
				<button
					type="button"
					aria-pressed={selectedProviderId === 'ollama'}
					onclick={() => selectProvider('ollama', '')}
					class="flex w-full cursor-pointer items-center gap-3 text-left after:absolute after:inset-0 after:rounded-xl after:content-['']"
				>
					<ProviderLogo providerId="ollama" class="h-8 w-8 shrink-0" />
					<div>
						<div class="font-semibold text-[var(--foreground)]">Ollama (Local)</div>
						<div class="text-[var(--muted)]">localhost:11434</div>
					</div>
				</button>
				<a
					href="https://ollama.com/download"
					target="_blank"
					rel="noopener noreferrer"
					class="relative z-10 inline-flex w-fit items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
				>
					Download Ollama
					<ExternalLink class="h-3 w-3" />
				</a>
			</div>

			<div
				class={`relative flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors ${
					selectedProviderId === 'webllm'
						? 'border-[var(--primary)] bg-[var(--secondary)]'
						: 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)]'
				}`}
			>
				<button
					type="button"
					aria-pressed={selectedProviderId === 'webllm'}
					onclick={() => selectProvider('webllm', APP_CONFIG.providers.webllmRecommendedModels[0].id)}
					class="flex w-full cursor-pointer items-center gap-3 text-left after:absolute after:inset-0 after:rounded-xl after:content-['']"
				>
					<ProviderLogo providerId="webllm" class="h-8 w-8 shrink-0" />
					<div>
						<div class="font-semibold text-[var(--foreground)]">Browser AI (WebLLM)</div>
						<div class="text-[var(--muted)]">{webgpuEnv.supported ? 'WebGPU ready' : 'No WebGPU'}</div>
					</div>
				</button>
				<a
					href="https://webllm.mlc.ai/"
					target="_blank"
					rel="noopener noreferrer"
					class="relative z-10 inline-flex w-fit items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
				>
					WebLLM Docs
					<ExternalLink class="h-3 w-3" />
				</a>
			</div>

			{#each CLOUD_PROVIDER_CARDS as card (card.id)}
				<div
					class={`relative flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors ${
						selectedProviderId === card.id
							? 'border-[var(--primary)] bg-[var(--secondary)]'
							: 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)]'
					}`}
				>
					<button
						type="button"
						aria-pressed={selectedProviderId === card.id}
						onclick={() => selectProvider(card.id, card.defaultModel)}
						class="flex w-full cursor-pointer items-center gap-3 text-left after:absolute after:inset-0 after:rounded-xl after:content-['']"
					>
						<ProviderLogo providerId={card.id} class="h-8 w-8 shrink-0" />
						<div>
							<div class="font-semibold text-[var(--foreground)]">{card.title}</div>
							<div class="text-[var(--muted)]">{card.subtitle}</div>
						</div>
					</button>
					<a
						href={card.apiKeyUrl}
						target="_blank"
						rel="noopener noreferrer"
						class="relative z-10 inline-flex w-fit items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
					>
						{card.apiKeyLabel}
						<ExternalLink class="h-3 w-3" />
					</a>
				</div>
			{/each}
		</div>

		{#if availability}
			<div
				class={`rounded-md border p-3 text-xs ${
					availability.available
						? 'border-[var(--success)]/40 bg-[var(--success-subtle)] text-[var(--foreground)]'
						: 'border-[var(--accent)]/50 bg-[var(--accent-subtle)] text-[var(--foreground)]'
				}`}
			>
				<div class="flex items-center gap-2 font-medium">
					{#if availability.available}
						<CheckCircle2 class="h-4 w-4 text-[var(--success)]" />
					{:else}
						<AlertTriangle class="h-4 w-4 text-[var(--accent)]" />
					{/if}
					<span>{availability.reason}</span>
				</div>
				{#if availability.details}
					<p class="mt-1 text-[11px] text-[var(--muted)]">{availability.details}</p>
				{/if}
			</div>
		{/if}

		<!-- Provider-specific settings -->
		{#if selectedProviderId === 'ollama'}
			<div class="space-y-3 text-sm">
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Ollama API Base URL</span>
					<div class="flex gap-2">
						<input
							type="url"
							bind:value={ollamaUrlInput}
							class="flex-1 rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data text-xs"
						/>
						<button
							type="button"
							onclick={async () => {
								await appState.updateOllamaUrl(ollamaUrlInput);
								await refreshProviderStatus();
							}}
							class="rounded border border-[var(--border)] px-3 py-1.5 text-xs font-medium"
						>
							Save Endpoint
						</button>
					</div>
				</label>
				<p class="rounded border border-[var(--border)] bg-[var(--background)] p-2.5 text-xs text-[var(--muted)]">
					{OLLAMA_CORS_GUIDANCE}
				</p>
			</div>
		{:else if selectedProviderId === 'webllm'}
			<div class="space-y-3 text-xs">
				<p class="text-[var(--muted)]">
					{webgpuEnv.reason}
					{#if webgpuEnv.deviceMemoryGb}
						Reported device memory: <strong>{webgpuEnv.deviceMemoryGb} GB</strong>.
					{/if}
				</p>
				<div class="flex flex-wrap gap-2">
					<button
						type="button"
						disabled={!webgpuEnv.supported || webllmLoading || !selectedModelId}
						onclick={handleWebllmDownload}
						class="rounded bg-[var(--primary)] px-3 py-1.5 font-medium text-[var(--primary-foreground)] disabled:opacity-50"
					>
						{webllmLoading ? 'Downloading & Loading...' : 'Download & Load Selected Model'}
					</button>
					{#if webllmLoading}
						<button
							type="button"
							onclick={() => webllmAbort?.abort()}
							class="rounded border border-[var(--danger)] px-3 py-1.5 text-[var(--danger)]"
						>
							Cancel Download
						</button>
					{/if}
					{#if selectedModelId}
						<button
							type="button"
							onclick={() => handleWebllmRemove(selectedModelId)}
							class="rounded border border-[var(--border)] px-3 py-1.5 text-[var(--muted)] hover:text-[var(--danger)]"
						>
							Remove Cached Model
						</button>
					{/if}
				</div>
				{#if webllmProgress}
					<div class="space-y-1">
						<div class="h-2 w-full overflow-hidden rounded bg-[var(--surface-subtle)]">
							<div
								class="h-full bg-[var(--primary)] transition-all"
								style={`width: ${Math.round(webllmProgress.progress * 100)}%`}
							></div>
						</div>
						<p class="text-[11px] text-[var(--muted)]">
							{Math.round(webllmProgress.progress * 100)}% — {webllmProgress.text}
						</p>
					</div>
				{/if}
				{#if webllmError}
					<p class="text-[var(--danger)]">{webllmError}</p>
				{/if}
			</div>
		{:else}
			<div class="space-y-3 text-xs">
				<div class="rounded border border-[var(--accent)]/50 bg-[var(--accent-subtle)] p-2.5 text-[var(--foreground)]">
					<strong>Session-Only Key Handling:</strong> Cloud API keys remain in browser memory only and
					are automatically cleared when you close or reload the tab. Keys are never stored in
					IndexedDB, exported files, or logs. Selected document passages leave your browser only when
					you run cloud analysis.
				</div>

				{#if selectedProviderId === APP_CONFIG.providers.cloudProviders.nvidiaNim.id}
					<div class="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-subtle)] p-3 text-[var(--foreground)] space-y-1.5">
						<div class="flex items-center gap-1.5 font-semibold text-[var(--danger)]">
							<AlertTriangle class="h-3.5 w-3.5" />
							<span>Browser CORS Limitation on Hosted NVIDIA NIM</span>
						</div>
						<p class="leading-relaxed">
							NVIDIA's hosted endpoint (<code class="font-mono-data">https://integrate.api.nvidia.com/v1</code>)
							does not send the <code class="font-mono-data">Access-Control-Allow-Origin</code> header, so
							browsers block direct requests from static web apps. LitFoundry has no developer backend
							proxy.
						</p>
						<p class="text-[var(--muted)]">
							To use NVIDIA NIM in the browser, point the base URL below to a self-hosted NIM instance or
							your own CORS-enabled gateway. For direct browser use without a gateway, choose
							<strong>Groq API</strong>, <strong>Google Gemini</strong>, <strong>Ollama (Local)</strong>,
							or <strong>Browser AI (WebLLM)</strong>.
						</p>
					</div>
				{/if}

				{#if CLOUD_COMPAT_DEFAULTS[selectedProviderId]}
					<label class="block space-y-1">
						<span class="font-medium text-[var(--muted)]">API Base URL (OpenAI-Compatible)</span>
						<div class="flex gap-2">
							<input
								type="url"
								bind:value={cloudBaseUrlInput}
								class="flex-1 rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data"
							/>
							<button
								type="button"
								onclick={async () => {
									await appState.updateProviderBaseUrl(
										selectedProviderId,
										cloudBaseUrlInput,
										CLOUD_COMPAT_DEFAULTS[selectedProviderId] ?? ''
									);
									await refreshProviderStatus();
								}}
								class="rounded border border-[var(--border)] px-3 py-1.5 font-medium"
							>
								Save URL
							</button>
						</div>
					</label>
				{/if}

				<label class="block space-y-1">
					<span class="flex flex-wrap items-center justify-between gap-2 font-medium text-[var(--muted)]">
						<span>API Key (Session Memory Only)</span>
						{#if selectedCloudCard}
							<a
								href={selectedCloudCard.apiKeyUrl}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
							>
								{selectedCloudCard.apiKeyLabel}
								<ExternalLink class="h-3 w-3" />
							</a>
						{/if}
					</span>
					<div class="flex flex-wrap gap-2">
						<input
							type="password"
							bind:value={sessionApiKeyInput}
							placeholder="Paste your API key for this session..."
							autocomplete="off"
							class="min-w-[240px] flex-1 rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono-data"
						/>
						<button
							type="button"
							onclick={saveSessionKey}
							class="rounded bg-[var(--primary)] px-3 py-1.5 font-medium text-[var(--primary-foreground)]"
						>
							Set Session Key
						</button>
						<button
							type="button"
							onclick={clearSessionKey}
							class="rounded border border-[var(--border)] px-3 py-1.5"
						>
							Clear
						</button>
					</div>
				</label>
			</div>
		{/if}

		<!-- Model selector -->
		<label class="block space-y-1 text-sm">
			<span class="text-xs font-medium text-[var(--muted)]">Active Model</span>
			{#if availableModels.length > 0}
				<select
					bind:value={selectedModelId}
					onchange={() => appState.updateProviderSelection(selectedProviderId, selectedModelId)}
					class="w-full max-w-md rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm"
				>
					{#each availableModels as m (m.id)}
						<option value={m.id}>
							{m.label}{m.isDownloaded ? ' [Local/Cached]' : ''}
						</option>
					{/each}
				</select>
			{:else}
				<input
					type="text"
					bind:value={selectedModelId}
					onblur={() => appState.updateProviderSelection(selectedProviderId, selectedModelId)}
					placeholder="Enter model name (e.g. llama3.2, gemini-2.5-flash)"
					class="w-full max-w-md rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm"
				/>
			{/if}
		</label>
	</div>

	<!-- Appearance & Local Storage -->
	<div class="grid gap-4 md:grid-cols-2">
		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
			<h3 class="font-editorial text-lg font-semibold">Appearance</h3>
			<div class="flex gap-2 text-xs">
				{#each ['light', 'dark', 'system'] as mode (mode)}
					<button
						type="button"
						onclick={() => appState.applyTheme(mode as ThemeMode)}
						class={`rounded border px-3 py-1.5 capitalize ${
							appState.theme === mode
								? 'border-[var(--primary)] bg-[var(--secondary)] font-medium text-[var(--primary)]'
								: 'border-[var(--border)]'
						}`}
					>
						{mode}
					</button>
				{/each}
			</div>
		</div>

		<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
			<h3 class="font-editorial text-lg font-semibold">Local Browser Storage</h3>
			{#if appState.storageInfo.supported}
				<p class="text-xs text-[var(--muted)]">
					Used: <strong class="font-mono-data text-[var(--foreground)]">{formatBytes(appState.storageInfo.usageBytes)}</strong>
					{#if appState.storageInfo.quotaBytes}
						of <span class="font-mono-data">{formatBytes(appState.storageInfo.quotaBytes)}</span>
						({appState.storageInfo.usagePercent}%)
					{/if}
				</p>
			{:else}
				<p class="text-xs text-[var(--muted)]">Storage quota estimation is unavailable in this browser.</p>
			{/if}

			{#if !confirmDeleteAll}
				<button
					type="button"
					onclick={() => (confirmDeleteAll = true)}
					class="inline-flex items-center gap-1.5 rounded border border-[var(--danger)]/60 px-3 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
				>
					<Trash2 class="h-3.5 w-3.5" /> Delete All Local Data
				</button>
			{:else}
				<div class="rounded border border-[var(--danger)] bg-[var(--danger-subtle)] p-3 text-xs space-y-2">
					<p class="font-medium text-[var(--danger)]">
						Permanently erase all local projects, PDFs, notes, and analyses?
					</p>
					<div class="flex gap-2">
						<button
							type="button"
							onclick={handleDeleteEverything}
							class="rounded bg-[var(--danger)] px-3 py-1 font-medium text-white"
						>
							Confirm Delete Everything
						</button>
						<button
							type="button"
							onclick={() => (confirmDeleteAll = false)}
							class="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1"
						>
							Cancel
						</button>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>
