import { APP_CONFIG } from '$lib/config/app-config';
import type { PaperRecord } from '$lib/types/domain';
import { formatBytes } from '$lib/utils/text';

export interface FileValidationResult {
	valid: boolean;
	error?: string;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

export function hasPdfMagicHeader(bytes: Uint8Array): boolean {
	const searchLimit = Math.min(bytes.length, 1024);
	for (let i = 0; i <= searchLimit - PDF_MAGIC.length; i++) {
		let matched = true;
		for (let j = 0; j < PDF_MAGIC.length; j++) {
			if (bytes[i + j] !== PDF_MAGIC[j]) {
				matched = false;
				break;
			}
		}
		if (matched) return true;
	}
	return false;
}

export async function validatePdfInput(file: {
	name: string;
	size: number;
	type?: string;
	arrayBuffer: () => Promise<ArrayBuffer>;
}): Promise<{ valid: boolean; error?: string; buffer?: ArrayBuffer }> {
	const lowerName = file.name.toLowerCase();
	const mimeOk = !file.type || file.type === 'application/pdf' || file.type === 'application/x-pdf';
	if (!lowerName.endsWith('.pdf') && !mimeOk) {
		return { valid: false, error: `Unsupported file type for "${file.name}". Please select a PDF file.` };
	}
	if (file.size <= 0) {
		return { valid: false, error: `"${file.name}" is empty (0 bytes).` };
	}
	if (file.size > APP_CONFIG.pdf.maxFileSizeBytes) {
		return {
			valid: false,
			error: `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(APP_CONFIG.pdf.maxFileSizeBytes)} limit.`
		};
	}
	try {
		const buffer = await file.arrayBuffer();
		const bytes = new Uint8Array(buffer);
		if (!hasPdfMagicHeader(bytes)) {
			return {
				valid: false,
				error: `"${file.name}" does not contain a valid PDF (%PDF-) file signature.`
			};
		}
		return { valid: true, buffer };
	} catch (error) {
		return {
			valid: false,
			error: `Unable to read "${file.name}": ${error instanceof Error ? error.message : 'Unknown read error'}`
		};
	}
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
	const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', buffer);
	const hashArray = Array.from(new Uint8Array(hashBuffer));
	return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface DuplicateMatch {
	paper: PaperRecord;
	reason: 'checksum' | 'doi' | 'title';
}

export function findDuplicatePaper(
	existingPapers: PaperRecord[],
	candidate: { checksum?: string | null; doi?: string | null; title?: string | null }
): DuplicateMatch | null {
	if (candidate.checksum) {
		const match = existingPapers.find((p) => p.checksum && p.checksum === candidate.checksum);
		if (match) return { paper: match, reason: 'checksum' };
	}
	if (candidate.doi) {
		const normDoi = candidate.doi.trim().toLowerCase();
		const match = existingPapers.find((p) => p.doi && p.doi.trim().toLowerCase() === normDoi);
		if (match) return { paper: match, reason: 'doi' };
	}
	if (candidate.title && candidate.title.trim().length > 10) {
		const normTitle = candidate.title.trim().toLowerCase().replace(/\s+/g, ' ');
		const match = existingPapers.find(
			(p) => p.title.trim().toLowerCase().replace(/\s+/g, ' ') === normTitle
		);
		if (match) return { paper: match, reason: 'title' };
	}
	return null;
}
