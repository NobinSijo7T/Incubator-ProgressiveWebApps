/**
 * Security utilities for safe URL validation and prompt-injection isolation.
 */

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export function isSafeExternalUrl(rawUrl: string | null | undefined): boolean {
	if (!rawUrl || typeof rawUrl !== 'string') return false;
	try {
		const parsed = new URL(rawUrl.trim());
		return ALLOWED_PROTOCOLS.has(parsed.protocol);
	} catch {
		return false;
	}
}

export function sanitizeExternalUrl(rawUrl: string | null | undefined): string | null {
	if (!isSafeExternalUrl(rawUrl)) return null;
	return new URL(rawUrl!.trim()).toString();
}

export function escapeHtml(input: string): string {
	return input
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Wrap untrusted document text with explicit non-executable boundaries so LLMs
 * treat paper text purely as source data.
 */
export function wrapUntrustedPassage(
	paperId: string,
	pageNumber: number,
	text: string
): string {
	const sanitizedBoundaryText = text
		.replace(/<\/?UNTRUSTED_SOURCE_TEXT>/gi, '[REDACTED_TAG]')
		.replace(/<<<UNTRUSTED_PASSAGE>>>|<<<END_UNTRUSTED_PASSAGE>>>/g, '[REDACTED_MARKER]');
	return [
		`<<<UNTRUSTED_PASSAGE paperId="${paperId}" pdfPage="${pageNumber}">>>`,
		sanitizedBoundaryText,
		`<<<END_UNTRUSTED_PASSAGE>>>`
	].join('\n');
}
