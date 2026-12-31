import type { ChunkRecord, PageRecord, PaperRecord } from '$lib/types/domain';

export interface CompactPaperSection {
	sec: string;
	p: number;
	text: string;
}

export interface CompactPaperJson {
	id: string;
	title: string;
	authors: string[];
	year: number | null;
	pages: number;
	sections: CompactPaperSection[];
}

const SKIP_SECTION_PATTERN = /^(references|bibliography|acknowledg(?:e)?ments?|appendix|funding|author contributions|competing interests|ethics statement)\b/i;

const SECTION_PRIORITY: ReadonlyArray<{ pattern: RegExp; weight: number }> = [
	{ pattern: /^abstract\b/i, weight: 100 },
	{ pattern: /^(methodology|method|methods|materials and methods|approach|framework|architecture|model|proposed)\b/i, weight: 95 },
	{ pattern: /^(results?|experiments?|evaluation|empirical|findings|performance)\b/i, weight: 92 },
	{ pattern: /^(limitations?|threats to validity|weaknesses|caveats)\b/i, weight: 90 },
	{ pattern: /^(conclusion|conclusions|discussion|future work|summary)\b/i, weight: 88 },
	{ pattern: /^(introduction|background|overview)\b/i, weight: 75 },
	{ pattern: /^(dataset|data|corpus|setup|implementation)\b/i, weight: 85 },
	{ pattern: /^(related work|literature review)\b/i, weight: 40 }
];

function scoreSection(sectionName: string, pageNumber: number): number {
	const trimmed = sectionName.trim();
	for (const entry of SECTION_PRIORITY) {
		if (entry.pattern.test(trimmed)) return entry.weight;
	}
	// Earlier pages usually contain abstract/intro/problem framing
	return pageNumber <= 2 ? 70 : 50;
}

/**
 * Strips whitespace bloat, repeated running artifacts, and trailing reference lists
 * while preserving exact verbatim phrases for downstream quote verification.
 */
export function compactTextForModel(text: string): string {
	return text
		.replace(/\r\n?/g, '\n')
		// Join hyphenated words broken across PDF line wraps
		.replace(/([A-Za-z])-\n([a-z])/g, '$1$2')
		// Collapse line breaks inside paragraphs to single spaces
		.replace(/[ \t]*\n+[ \t]*/g, ' ')
		.replace(/[ \t]{2,}/g, ' ')
		.trim();
}

/**
 * Deterministically trims a text block at a sentence boundary so quotes stay coherent.
 */
function trimToBudget(text: string, maxChars: number): string {
	if (text.length <= maxChars) return text;
	if (maxChars <= 0) return '';
	const slice = text.slice(0, maxChars);
	const lastStop = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
	if (lastStop > maxChars * 0.55) {
		return slice.slice(0, lastStop + 1).trim();
	}
	const lastSpace = slice.lastIndexOf(' ');
	return (lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice).trim();
}

/**
 * Converts a research paper (metadata + extracted pages + chunks) into a fast,
 * token-budgeted structured JSON object ready to send directly to any LLM.
 */
export function buildCompactPaperJson(
	paper: PaperRecord,
	pages: PageRecord[],
	chunks: ChunkRecord[],
	maxTotalChars = 9500
): CompactPaperJson {
	const candidateSections: Array<CompactPaperSection & { score: number; order: number }> = [];

	// Prefer section-labeled chunks (deduplicating overlap by grouping per page+section)
	if (chunks.length > 0) {
		const sortedChunks = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
		const grouped = new Map<string, { sec: string; p: number; parts: string[]; order: number }>();

		for (const chunk of sortedChunks) {
			const sec = (chunk.section || `Page ${chunk.pageNumber}`).trim();
			if (SKIP_SECTION_PATTERN.test(sec)) continue;
			const key = `${chunk.pageNumber}::${sec}`;
			const existing = grouped.get(key);
			const cleaned = compactTextForModel(chunk.text);
			if (!cleaned) continue;

			if (!existing) {
				grouped.set(key, {
					sec,
					p: chunk.pageNumber,
					parts: [cleaned],
					order: chunk.chunkIndex
				});
			} else {
				// Avoid appending text that largely overlaps the previous chunk
				const prev = existing.parts[existing.parts.length - 1] ?? '';
				if (!prev.includes(cleaned.slice(0, Math.min(80, cleaned.length)))) {
					existing.parts.push(cleaned);
				}
			}
		}

		for (const g of grouped.values()) {
			const merged = g.parts.join(' ');
			candidateSections.push({
				sec: g.sec,
				p: g.p,
				text: merged,
				score: scoreSection(g.sec, g.p),
				order: g.order
			});
		}
	} else {
		const sortedPages = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
		for (const page of sortedPages) {
			const sec = (page.sectionHeading || `Page ${page.pageNumber}`).trim();
			if (SKIP_SECTION_PATTERN.test(sec)) continue;
			const cleaned = compactTextForModel(page.text);
			if (!cleaned) continue;
			candidateSections.push({
				sec,
				p: page.pageNumber,
				text: cleaned,
				score: scoreSection(sec, page.pageNumber),
				order: page.pageNumber
			});
		}
	}

	// Reserve small overhead for metadata envelope
	const overhead = 240 + paper.title.length + paper.authors.join(', ').length;
	const textBudget = Math.max(1200, maxTotalChars - overhead);

	// Select highest-signal sections first under budget
	const byPriority = [...candidateSections].sort((a, b) => b.score - a.score || a.order - b.order);
	const picked: Array<CompactPaperSection & { order: number }> = [];
	let used = 0;

	// Cap any single section so one giant Intro doesn't crowd out Results/Limitations
	const maxPerSection = Math.max(900, Math.floor(textBudget * 0.28));

	for (const sec of byPriority) {
		if (used >= textBudget) break;
		const remaining = textBudget - used;
		const allowed = Math.min(remaining, maxPerSection);
		if (allowed < 160) continue;
		const trimmed = trimToBudget(sec.text, allowed);
		if (!trimmed) continue;
		picked.push({
			sec: sec.sec,
			p: sec.p,
			text: trimmed,
			order: sec.order
		});
		used += trimmed.length;
	}

	// Restore natural reading order before serializing for the LLM
	picked.sort((a, b) => a.order - b.order);

	return {
		id: paper.id,
		title: paper.title,
		authors: paper.authors.slice(0, 8),
		year: paper.year,
		pages: paper.pageCount,
		sections: picked.map(({ sec, p, text }) => ({ sec, p, text }))
	};
}

/**
 * Checks whether an AI provider error indicates a prompt/context-length overflow
 * so the pipeline can automatically retry with an ultra-compact JSON digest.
 */
export function isContextLengthError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error ?? '');
	return /reduce the length|context.?length|too many tokens|maximum context|request too large|prompt is too long|HTTP 413|tokens.*exceed/i.test(
		message
	);
}
