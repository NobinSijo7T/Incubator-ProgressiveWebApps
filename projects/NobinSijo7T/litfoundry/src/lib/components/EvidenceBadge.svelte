<script lang="ts">
	import type { EvidenceReference } from '$lib/types/domain';
	import { AlertTriangle, CheckCircle2, FileText, XCircle } from '@lucide/svelte';

	interface Props {
		evidence: EvidenceReference;
		paperTitle?: string;
		onOpenInReader?: (paperId: string, pageNumber: number, quote: string) => void;
	}

	let { evidence, paperTitle, onOpenInReader }: Props = $props();

	const badgeConfig = $derived.by(() => {
		switch (evidence.verificationStatus) {
			case 'verified':
				return {
					label: 'Verified Quote',
					bg: 'bg-[var(--success-subtle)]',
					text: 'text-[var(--success)]',
					border: 'border-[var(--success)]/30'
				};
			case 'rejected':
				return {
					label: 'Rejected Reference',
					bg: 'bg-[var(--danger-subtle)]',
					text: 'text-[var(--danger)]',
					border: 'border-[var(--danger)]/30'
				};
			default:
				return {
					label: 'Unverified Quote',
					bg: 'bg-[var(--accent-subtle)]',
					text: 'text-[var(--accent)]',
					border: 'border-[var(--accent)]/40'
				};
		}
	});
</script>

<div class={`rounded-md border p-2.5 text-xs ${badgeConfig.bg} ${badgeConfig.border}`}>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-1.5 font-medium">
			{#if evidence.verificationStatus === 'verified'}
				<CheckCircle2 class={`h-3.5 w-3.5 ${badgeConfig.text}`} />
			{:else if evidence.verificationStatus === 'rejected'}
				<XCircle class={`h-3.5 w-3.5 ${badgeConfig.text}`} />
			{:else}
				<AlertTriangle class={`h-3.5 w-3.5 ${badgeConfig.text}`} />
			{/if}
			<span class={badgeConfig.text}>{badgeConfig.label}</span>
			<span class="font-mono-data text-[var(--muted)]">· PDF p.{evidence.pageNumber}</span>
			{#if paperTitle}
				<span class="truncate max-w-[14rem] text-[var(--muted)]">· {paperTitle}</span>
			{/if}
		</div>

		{#if onOpenInReader && evidence.verificationStatus !== 'rejected'}
			<button
				type="button"
				onclick={() => onOpenInReader(evidence.paperId, evidence.pageNumber, evidence.quote)}
				class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--primary)]"
			>
				<FileText class="h-3 w-3" />
				Inspect PDF p.{evidence.pageNumber}
			</button>
		{/if}
	</div>

	<blockquote class="mt-1.5 border-l-2 border-[var(--border)] pl-2.5 italic text-[var(--foreground)]">
		“{evidence.quote}”
	</blockquote>

	{#if evidence.verificationMessage}
		<p class="mt-1 text-[11px] text-[var(--muted)]">{evidence.verificationMessage}</p>
	{/if}
</div>
