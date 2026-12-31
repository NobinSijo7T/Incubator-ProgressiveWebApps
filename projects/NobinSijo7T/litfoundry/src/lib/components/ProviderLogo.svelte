<script lang="ts">
	interface Props {
		providerId: string;
		class?: string;
	}

	let { providerId, class: className = 'h-8 w-8' }: Props = $props();
</script>

{#if providerId === 'ollama'}
	<!-- Ollama silhouette mark -->
	<svg
		viewBox="0 0 32 32"
		class={className}
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<rect width="32" height="32" rx="8" fill="#18181b" />
		<path
			d="M11.6 10.6c-.8-2.3-.5-4.3.7-4.7 1.1-.4 2.4 1 3 3.1.2 0 .5-.1.7-.1s.5 0 .7.1c.6-2.1 1.9-3.5 3-3.1 1.2.4 1.5 2.4.7 4.7 1.9 1.2 3.1 3.3 3.1 5.8 0 1.4-.4 2.8-1 3.9v3.2a2.5 2.5 0 0 1-2.5 2.5h-8a2.5 2.5 0 0 1-2.5-2.5v-3.2c-.6-1.1-1-2.5-1-3.9 0-2.5 1.2-4.6 3.1-5.8Z"
			fill="#ffffff"
		/>
		<circle cx="13.2" cy="16.2" r="1.15" fill="#111111" />
		<circle cx="18.8" cy="16.2" r="1.15" fill="#111111" />
		<path
			d="M14.8 18.6c.4.4.8.6 1.2.6s.8-.2 1.2-.6"
			stroke="#111111"
			stroke-width="1.2"
			stroke-linecap="round"
		/>
	</svg>
{:else if providerId === 'webllm'}
	<!-- Browser AI (WebLLM): browser window + WebGPU globe/spark mark -->
	<svg
		viewBox="0 0 32 32"
		class={className}
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<defs>
			<linearGradient id="webllm-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
				<stop offset="0%" stop-color="#1e293b" />
				<stop offset="100%" stop-color="#4f46e5" />
			</linearGradient>
		</defs>
		<rect width="32" height="32" rx="8" fill="url(#webllm-grad)" />
		<!-- Browser frame -->
		<rect x="6" y="7" width="20" height="18" rx="3" stroke="#ffffff" stroke-width="1.7" />
		<line x1="6" y1="12" x2="26" y2="12" stroke="#ffffff" stroke-width="1.5" />
		<circle cx="9.2" cy="9.5" r="0.9" fill="#93c5fd" />
		<circle cx="12" cy="9.5" r="0.9" fill="#c4b5fd" />
		<!-- AI spark inside browser -->
		<path
			d="M16 14.2c.35 2.4 1.9 3.95 4.3 4.3-2.4.35-3.95 1.9-4.3 4.3-.35-2.4-1.9-3.95-4.3-4.3 2.4-.35 3.95-1.9 4.3-4.3Z"
			fill="#ffffff"
		/>
	</svg>
{:else if providerId === 'cloud-gemini'}
	<!-- Google Gemini canonical four-point star with Google multi-color gradient -->
	<svg
		viewBox="0 0 32 32"
		class={className}
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<defs>
			<radialGradient id="gemini-red" cx="16" cy="21" r="16" gradientUnits="userSpaceOnUse">
				<stop offset="0%" stop-color="#EA4335" />
				<stop offset="100%" stop-color="#EA4335" stop-opacity="0" />
			</radialGradient>
			<radialGradient id="gemini-yellow" cx="7" cy="22" r="13" gradientUnits="userSpaceOnUse">
				<stop offset="0%" stop-color="#FBBC04" />
				<stop offset="100%" stop-color="#FBBC04" stop-opacity="0" />
			</radialGradient>
			<radialGradient id="gemini-green" cx="9" cy="10" r="13" gradientUnits="userSpaceOnUse">
				<stop offset="0%" stop-color="#34A853" />
				<stop offset="100%" stop-color="#34A853" stop-opacity="0" />
			</radialGradient>
			<clipPath id="gemini-star-clip">
				<path
					d="M16 4c-.2 6.6-5.4 11.8-12 12 6.6.2 11.8 5.4 12 12 .2-6.6 5.4-11.8 12-12-6.6-.2-11.8-5.4-12-12Z"
				/>
			</clipPath>
		</defs>
		<rect
			x="0.5"
			y="0.5"
			width="31"
			height="31"
			rx="7.5"
			fill="#ffffff"
			stroke="#e2e8f0"
		/>
		<g clip-path="url(#gemini-star-clip)">
			<rect x="4" y="4" width="24" height="24" fill="#3186FF" />
			<rect x="4" y="4" width="24" height="24" fill="url(#gemini-red)" />
			<rect x="4" y="4" width="24" height="24" fill="url(#gemini-yellow)" />
			<rect x="4" y="4" width="24" height="24" fill="url(#gemini-green)" />
		</g>
	</svg>
{:else if providerId === 'cloud-groq'}
	<!-- Groq crisp geometric lowercase 'q' ring mark -->
	<svg
		viewBox="0 0 32 32"
		class={className}
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<rect width="32" height="32" rx="8" fill="#F55036" />
		<circle cx="15.5" cy="14.5" r="6" stroke="#ffffff" stroke-width="2.9" />
		<path
			d="M21.5 14.5V20.5C21.5 23.2 19.3 25 16.8 25"
			stroke="#ffffff"
			stroke-width="2.9"
			stroke-linecap="round"
		/>
	</svg>
{:else if providerId === 'cloud-nvidia-nim'}
	<!-- NVIDIA canonical geometric eye mark -->
	<svg
		viewBox="0 0 32 32"
		class={className}
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<rect width="32" height="32" rx="8" fill="#76B900" />
		<g transform="translate(4 4)">
			<path
				fill="#ffffff"
				d="M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z"
			/>
		</g>
	</svg>
{:else}
	<!-- OpenAI canonical 6-fold geometric knot mark -->
	<svg
		viewBox="0 0 32 32"
		class={className}
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<rect width="32" height="32" rx="8" fill="#101010" />
		<g transform="translate(5 5) scale(0.9167)">
			<path
				fill="#ffffff"
				d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"
			/>
		</g>
	</svg>
{/if}
