<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { APP_CONFIG } from '$lib/config/app-config';
	import { ArrowUpRight, Check, Copy, ExternalLink, Heart, Share2 } from '@lucide/svelte';

	let shareOpen = $state(false);
	let copied = $state(false);

	async function handleShare() {
		const url = typeof window !== 'undefined' ? window.location.href : APP_CONFIG.product.siteUrl;
		const shareData = {
			title: APP_CONFIG.product.name,
			text: APP_CONFIG.product.tagline,
			url
		};

		if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
			try {
				await navigator.share(shareData);
				return;
			} catch {
				// User cancelled or native share unsupported; fall back to popover
			}
		}
		shareOpen = !shareOpen;
	}

	async function copyLink() {
		const url = typeof window !== 'undefined' ? window.location.href : APP_CONFIG.product.siteUrl;
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => {
				copied = false;
			}, 2000);
		} catch {
			// Clipboard API blocked
		}
	}

	function shareHref(platform: 'x' | 'linkedin'): string {
		const url = encodeURIComponent(
			typeof window !== 'undefined' ? window.location.href : APP_CONFIG.product.siteUrl
		);
		const text = encodeURIComponent(`${APP_CONFIG.product.name} — ${APP_CONFIG.product.tagline}`);
		if (platform === 'x') {
			return `https://twitter.com/intent/tweet?text=${text}&url=${url}`;
		}
		return `https://www.linkedin.com/sharing/share-offsite/?url=${url}`;
	}
</script>

<footer
	class="border-t border-[var(--border)] bg-[var(--color-panel)] text-[var(--color-footer-text)]"
>
	<div class="mx-auto max-w-[1200px] px-6 py-20 md:py-24">
		<div class="grid grid-cols-2 gap-x-8 gap-y-12 md:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
			<div class="col-span-2 flex items-center gap-5 md:col-span-1 md:items-start md:pt-1">
				<a
					href={resolve('/')}
					class="inline-flex shrink-0 items-center transition-opacity hover:opacity-90"
					aria-label="LitFoundry home"
				>
					<img src={asset('litfoundry-logo.svg')} alt="LitFoundry" class="h-16 w-16 rounded-2xl" />
				</a>
				<span class="h-12 w-px shrink-0 bg-[var(--border-strong)] self-center md:mt-2 md:self-start" aria-hidden="true"></span>
				<a
					href={APP_CONFIG.product.aossieUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex shrink-0 items-center opacity-95 transition-opacity hover:opacity-100"
					aria-label="AOSSIE official website"
				>
					<img src={asset('aossie-logo.svg')} alt="AOSSIE" class="h-16 w-auto" />
				</a>
			</div>

			<div class="space-y-3">
				<h3 class="text-[16px] font-medium leading-[21px] text-[var(--foreground)]">Product</h3>
				<ul class="space-y-2.5 text-[15px]">
					<li><a href={resolve('/')} class="hover:text-[var(--foreground)] hover:underline">Overview</a></li>
					<li><a href={resolve('/workspace')} class="hover:text-[var(--foreground)] hover:underline">Workspace</a></li>
					<li><a href={resolve('/about')} class="hover:text-[var(--foreground)] hover:underline">Architecture</a></li>
				</ul>
			</div>

			<div class="space-y-3">
				<h3 class="text-[16px] font-medium leading-[21px] text-[var(--foreground)]">Standards</h3>
				<ul class="space-y-2.5 text-[15px]">
					<li><a href={resolve('/privacy')} class="hover:text-[var(--foreground)] hover:underline">Privacy policy</a></li>
					<li><a href={resolve('/terms')} class="hover:text-[var(--foreground)] hover:underline">Terms of use</a></li>
				</ul>
			</div>

			<div class="space-y-3">
				<h3 class="text-[16px] font-medium leading-[21px] text-[var(--foreground)]">Community</h3>
				<ul class="space-y-2.5 text-[15px]">
					<li>
						<a
							href={APP_CONFIG.product.aossieUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1 hover:text-[var(--foreground)] hover:underline"
						>
							AOSSIE
							<ArrowUpRight class="h-3.5 w-3.5 opacity-70" />
						</a>
					</li>
					<li>
						<a
							href={APP_CONFIG.product.aossieDiscordUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1 hover:text-[var(--foreground)] hover:underline"
						>
							Discord
							<ArrowUpRight class="h-3.5 w-3.5 opacity-70" />
						</a>
					</li>
					<li>
						<a
							href={APP_CONFIG.product.aossieDonationUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1 hover:text-[var(--foreground)] hover:underline"
						>
							Open Collective
							<ArrowUpRight class="h-3.5 w-3.5 opacity-70" />
						</a>
					</li>
				</ul>
			</div>

			<div class="space-y-3">
				<h3 class="text-[16px] font-medium leading-[21px] text-[var(--foreground)]">Actions</h3>
				<div class="flex flex-col items-start gap-2.5">
					<div class="relative">
						<button
							type="button"
							onclick={handleShare}
							class="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--ghost-bg)] px-3 text-[14px] text-[var(--foreground)] transition-colors hover:bg-[var(--ghost-hover)]"
						>
							<Share2 class="h-3.5 w-3.5" />
							Share
						</button>

						{#if shareOpen}
							<div
								class="absolute left-0 bottom-10 z-30 w-52 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl md:right-0 md:left-auto"
							>
								<button
									type="button"
									onclick={copyLink}
									class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--ghost-bg)]"
								>
									{#if copied}
										<Check class="h-3.5 w-3.5 text-[var(--success)]" />
										<span>Link copied</span>
									{:else}
										<Copy class="h-3.5 w-3.5" />
										<span>Copy page link</span>
									{/if}
								</button>
								<a
									href={shareHref('x')}
									target="_blank"
									rel="noopener noreferrer"
									class="flex items-center justify-between rounded-xl px-3 py-2 text-xs text-[var(--foreground)] hover:bg-[var(--ghost-bg)]"
								>
									<span>Share on X</span>
									<ExternalLink class="h-3 w-3 text-[var(--muted)]" />
								</a>
								<a
									href={shareHref('linkedin')}
									target="_blank"
									rel="noopener noreferrer"
									class="flex items-center justify-between rounded-xl px-3 py-2 text-xs text-[var(--foreground)] hover:bg-[var(--ghost-bg)]"
								>
									<span>Share on LinkedIn</span>
									<ExternalLink class="h-3 w-3 text-[var(--muted)]" />
								</a>
							</div>
						{/if}
					</div>

					<a
						href={APP_CONFIG.product.aossieDonationUrl}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--ghost-bg)] px-3 text-[14px] text-[var(--foreground)] transition-colors hover:bg-[var(--ghost-hover)]"
					>
						<Heart class="h-3.5 w-3.5 text-[var(--accent)]" />
						Support AOSSIE
					</a>
				</div>
			</div>
		</div>

		<div
			class="mt-16 border-t border-[var(--border)] pt-6 text-[13px] text-[var(--muted-dim)]"
		>
			<p>
				{APP_CONFIG.product.name} · Local-first research synthesis under GNU GPL v3 · Incubated at
				<a
					href={APP_CONFIG.product.aossieUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="underline hover:text-[var(--foreground)]"
				>
					AOSSIE
				</a>
			</p>
		</div>
	</div>
</footer>
