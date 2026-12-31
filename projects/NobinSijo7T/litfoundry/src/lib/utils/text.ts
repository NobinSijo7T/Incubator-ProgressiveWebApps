/**
 * Normalize Unicode whitespace, soft hyphens, ligatures, and line breaks
 * for deterministic evidence quote verification and PDF text cleaning.
 */
export function normalizeForVerification(input: string): string {
	return input
		.normalize('NFKC')
		.replace(/\u00AD/g, '') // soft hyphen
		.replace(/[\u200B-\u200D\uFEFF]/g, '') // zero-width characters
		.replace(/-\s*\r?\n\s*/g, '') // hyphenated line breaks in PDF columns
		.replace(/\r?\n+/g, ' ')
		.replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

export function cleanExtractedPageText(raw: string): string {
	return raw
		.normalize('NFKC')
		.replace(/\u00AD/g, '')
		.replace(/[\u200B-\u200D\uFEFF]/g, '')
		.replace(/\r\n/g, '\n')
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.replace(/[ \t]{2,}/g, ' ')
		.trim();
}

export function estimateTokens(text: string, charsPerToken = 4): number {
	const cleaned = text.trim();
	if (!cleaned) return 0;
	return Math.max(1, Math.ceil(cleaned.length / charsPerToken));
}

export function formatBytes(bytes: number | null | undefined): string {
	if (bytes == null || bytes < 0) return '0 B';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
