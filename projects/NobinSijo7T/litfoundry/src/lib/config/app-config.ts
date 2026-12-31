/**
 * Centralized application configuration for LitFoundry.
 * Adjustable operational thresholds, endpoints, and metadata live here rather than inline.
 */
export const APP_CONFIG = {
	product: {
		name: 'LitFoundry',
		tagline: 'Explore literature. Connect evidence. Find research directions.',
		description:
			'An open-source, local-first AI research synthesis workspace with independent evidence verification.',
		version: '0.1.0',
		repositoryUrl: 'https://github.com/AOSSIE-Org/Incubator-ProgressiveWebApps',
		projectSubpath: 'projects/NobinSijo7T/litfoundry',
		siteUrl: 'https://aossie-org.github.io/Incubator-ProgressiveWebApps',
		aossieUrl: 'https://aossie.org/',
		aossieDonationUrl: 'https://opencollective.com/aossie',
		aossieDiscordUrl: 'https://discord.gg/hjUhu33uAn'
	},
	database: {
		name: 'litfoundry-db',
		currentVersion: 2
	},
	schemas: {
		paperAnalysisVersion: '1.0.0',
		synthesisVersion: '1.0.0',
		gapDiscoveryVersion: '1.0.0',
		backupVersion: '1.0.0',
		promptVersion: '1.0.0'
	},
	pdf: {
		maxFileSizeBytes: 50 * 1024 * 1024, // 50 MB
		minTextCharsPerPageForScanWarning: 50,
		minSubstantialPagesRatio: 0.4,
		batchSizePages: 10
	},
	chunking: {
		targetTokensEstimate: 750,
		minTokensEstimate: 600,
		maxTokensEstimate: 1000,
		overlapRatio: 0.12,
		charsPerTokenEstimate: 4
	},
	retrieval: {
		defaultTopK: 8,
		maxContextCharsPerPaper: 9500,
		ultraCompactContextCharsPerPaper: 4500,
		rrfConstantK: 60
	},
	metadata: {
		crossrefBaseUrl: 'https://api.crossref.org/works/',
		requestTimeoutMs: 12000
	},
	providers: {
		defaultOllamaBaseUrl: 'http://localhost:11434/api',
		defaultTimeoutMs: 90000,
		maxRetries: 1,
		retryDelayMs: 800,
		cloudProviders: {
			gemini: {
				id: 'cloud-gemini',
				label: 'Google Gemini (BYOK)',
				baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
				defaultModels: ['gemini-2.5-flash', 'gemini-2.5-pro']
			},
			openaiCompatible: {
				id: 'cloud-openai',
				label: 'OpenAI-Compatible (BYOK)',
				baseUrl: 'https://api.openai.com/v1',
				defaultModels: ['gpt-4o-mini', 'gpt-4.1-mini']
			},
			groq: {
				id: 'cloud-groq',
				label: 'Groq API (BYOK)',
				baseUrl: 'https://api.groq.com/openai/v1',
				defaultModels: [
					'llama-3.3-70b-versatile',
					'llama-3.1-8b-instant',
					'qwen/qwen3-32b'
				]
			},
			nvidiaNim: {
				id: 'cloud-nvidia-nim',
				label: 'NVIDIA NIM (BYOK)',
				baseUrl: 'https://integrate.api.nvidia.com/v1',
				defaultModels: [
					'meta/llama-3.3-70b-instruct',
					'nvidia/llama-3.1-nemotron-70b-instruct',
					'meta/llama-3.1-8b-instruct'
				]
			}
		},
		webllmRecommendedModels: [
			{
				id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
				label: 'Llama 3.2 1B Instruct (q4f16, ~0.9 GB)',
				vramMb: 1200
			},
			{
				id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
				label: 'Qwen 2.5 1.5B Instruct (q4f16, ~1.2 GB)',
				vramMb: 1600
			},
			{
				id: 'Phi-3.5-mini-instruct-q4f16_1-MLC',
				label: 'Phi 3.5 Mini Instruct (q4f16, ~2.5 GB)',
				vramMb: 3000
			}
		]
	}
} as const;
