<script lang="ts">
	import { APP_CONFIG } from '$lib/config/app-config';

	interface Props {
		title: string;
		description?: string;
		path?: string;
	}

	let {
		title,
		description = APP_CONFIG.product.description,
		path = '/'
	}: Props = $props();

	const fullTitle = $derived(
		title === APP_CONFIG.product.name ? `${title} — ${APP_CONFIG.product.tagline}` : `${title} | ${APP_CONFIG.product.name}`
	);
	const canonicalUrl = $derived(`${APP_CONFIG.product.siteUrl}${path}`);
	const ogImageUrl = `${APP_CONFIG.product.siteUrl}/og-image.png`;
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={canonicalUrl} />
	<meta property="og:image" content={ogImageUrl} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={ogImageUrl} />
</svelte:head>
