import { APP_CONFIG } from '$lib/config/app-config';
import type { ChunkRecord, PageRecord } from '$lib/types/domain';
import { createId } from '$lib/utils/id';
import { estimateTokens } from '$lib/utils/text';

const SECTION_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
	{ pattern: /^(?:\d+\.?\s+)?abstract\b/i, label: 'Abstract' },
	{ pattern: /^(?:\d+\.?\s+|I\.?\s+)?introduction\b/i, label: 'Introduction' },
	{ pattern: /^(?:\d+\.?\s+|II\.?\s+)?(?:related work|background|literature review)\b/i, label: 'Related Work' },
	{ pattern: /^(?:\d+\.?\s+|III\.?\s+)?(?:methods?|methodology|approach|materials and methods)\b/i, label: 'Methodology' },
	{ pattern: /^(?:\d+\.?\s+|IV\.?\s+)?(?:experiments?|experimental setup|evaluation)\b/i, label: 'Evaluation' },
	{ pattern: /^(?:\d+\.?\s+|V\.?\s+)?results?\b/i, label: 'Results' },
	{ pattern: /^(?:\d+\.?\s+|VI\.?\s+)?discussion\b/i, label: 'Discussion' },
	{ pattern: /^(?:\d+\.?\s+)?limitations?\b/i, label: 'Limitations' },
	{ pattern: /^(?:\d+\.?\s+)?(?:future work|conclusion|conclusions)\b/i, label: 'Conclusion' },
	{ pattern: /^(?:\d+\.?\s+)?(?:references|bibliography)\b/i, label: 'References' },
	{ pattern: /^appendix\b/i, label: 'Appendix' }
];

export function detectSectionHeading(text: string): string | null {
	const lines = text
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.slice(0, 8);
	for (const line of lines) {
		if (line.length > 80) continue;
		for (const { pattern, label } of SECTION_PATTERNS) {
			if (pattern.test(line)) return label;
		}
	}
	return null;
}

export interface ChunkingOptions {
	targetTokensEstimate?: number;
	maxTokensEstimate?: number;
	overlapRatio?: number;
	charsPerTokenEstimate?: number;
}

interface ParagraphUnit {
	text: string;
	startOffset: number;
	endOffset: number;
	section: string | null;
}

function splitPageIntoParagraphs(
	page: PageRecord,
	inheritedSection: string | null
): { units: ParagraphUnit[]; lastSection: string | null } {
	const text = page.text;
	if (!text.trim()) return { units: [], lastSection: inheritedSection };

	const rawParts = text.split(/\n{2,}/);
	const units: ParagraphUnit[] = [];
	let cursor = 0;
	let currentSection = inheritedSection;

	for (const part of rawParts) {
		const trimmed = part.trim();
		if (!trimmed) continue;
		const idx = text.indexOf(part, cursor);
		const startOffset = idx >= 0 ? idx : cursor;
		const endOffset = startOffset + part.length;
		cursor = endOffset;

		const heading = detectSectionHeading(trimmed);
		if (heading) {
			currentSection = heading;
		}

		units.push({
			text: trimmed,
			startOffset,
			endOffset,
			section: currentSection
		});
	}

	return { units, lastSection: currentSection };
}

function splitOversizedParagraph(
	unit: ParagraphUnit,
	maxChars: number
): ParagraphUnit[] {
	if (unit.text.length <= maxChars) return [unit];
	// Split on sentence boundaries while avoiding breaking citations like [12] or (Smith, 2023)
	const sentences = unit.text.split(/(?<=[.!?])\s+(?=[A-Z0-9([])/);
	const parts: ParagraphUnit[] = [];
	let buffer = '';
	let currentStart = unit.startOffset;

	for (const sentence of sentences) {
		if (buffer.length + sentence.length + 1 > maxChars && buffer.length > 0) {
			parts.push({
				text: buffer.trim(),
				startOffset: currentStart,
				endOffset: currentStart + buffer.length,
				section: unit.section
			});
			currentStart += buffer.length + 1;
			buffer = sentence;
		} else {
			buffer = buffer ? `${buffer} ${sentence}` : sentence;
		}
	}
	if (buffer.trim()) {
		parts.push({
			text: buffer.trim(),
			startOffset: currentStart,
			endOffset: Math.min(unit.endOffset, currentStart + buffer.length),
			section: unit.section
		});
	}
	return parts;
}

export function chunkPages(
	paperId: string,
	pages: PageRecord[],
	options: ChunkingOptions = {}
): ChunkRecord[] {
	const targetTokens = options.targetTokensEstimate ?? APP_CONFIG.chunking.targetTokensEstimate;
	const maxTokens = options.maxTokensEstimate ?? APP_CONFIG.chunking.maxTokensEstimate;
	const overlapRatio = options.overlapRatio ?? APP_CONFIG.chunking.overlapRatio;
	const charsPerToken = options.charsPerTokenEstimate ?? APP_CONFIG.chunking.charsPerTokenEstimate;

	const maxChars = maxTokens * charsPerToken;
	const targetChars = targetTokens * charsPerToken;
	const overlapChars = Math.round(targetChars * overlapRatio);

	const chunks: ChunkRecord[] = [];
	let chunkIndex = 0;
	let activeSection: string | null = null;

	const sortedPages = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);

	for (const page of sortedPages) {
		const { units: rawUnits, lastSection } = splitPageIntoParagraphs(page, activeSection);
		activeSection = lastSection;
		if (rawUnits.length === 0) continue;

		const units = rawUnits.flatMap((u) => splitOversizedParagraph(u, maxChars));

		let bufferUnits: ParagraphUnit[] = [];
		let bufferLength = 0;
		let bufferSection = units[0]?.section ?? activeSection;

		const flushBuffer = () => {
			if (bufferUnits.length === 0) return;
			const first = bufferUnits[0]!;
			const last = bufferUnits[bufferUnits.length - 1]!;
			const combined = bufferUnits.map((u) => u.text).join('\n\n').trim();
			if (!combined) return;
			chunks.push({
				id: createId('chk'),
				paperId,
				pageNumber: page.pageNumber,
				section: bufferSection,
				text: combined,
				tokenEstimate: estimateTokens(combined, charsPerToken),
				startOffset: first.startOffset,
				endOffset: last.endOffset,
				chunkIndex
			});
			chunkIndex += 1;
		};

		for (const unit of units) {
			const sectionChanged = bufferUnits.length > 0 && unit.section !== bufferSection;
			const wouldExceed = bufferLength + unit.text.length + 2 > targetChars;

			if ((sectionChanged && bufferLength >= maxChars * 0.35) || (wouldExceed && bufferUnits.length > 0)) {
				flushBuffer();

				// Build overlap tail from previous units if section did not change
				if (!sectionChanged && overlapChars > 0) {
					const overlapTail: ParagraphUnit[] = [];
					let tailLen = 0;
					for (let i = bufferUnits.length - 1; i >= 0; i--) {
						const prev = bufferUnits[i]!;
						if (tailLen + prev.text.length <= overlapChars || overlapTail.length === 0) {
							if (prev.text.length <= overlapChars * 1.5) {
								overlapTail.unshift(prev);
								tailLen += prev.text.length;
							} else {
								break;
							}
						} else {
							break;
						}
					}
					bufferUnits = overlapTail;
					bufferLength = tailLen;
				} else {
					bufferUnits = [];
					bufferLength = 0;
				}
				bufferSection = unit.section;
			}

			bufferUnits.push(unit);
			bufferLength += unit.text.length + 2;
		}

		flushBuffer();
	}

	return chunks;
}
