import { normalizeDoi, resolveDoiMetadata, type DoiMetadata } from '$lib/metadata/doi';
import type { PageRecord, PaperRecord } from '$lib/types/domain';

export interface CitationPaper {
	doi: string;
	title: string;
	authors: string[];
	year: number | null;
	journal: string | null;
	doiUrl: string;
	landingUrl: string | null;
	pdfUrl: string | null;
	source: DoiMetadata['source'];
}

export interface CitationDiscoveryResult {
	citations: CitationPaper[];
	doiCount: number;
	unresolvedCount: number;
}

const DOI_IN_TEXT = /\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi;
const REFERENCE_HEADING = /(?:^|\n)\s*(?:references|bibliography)\s*:?\s*(?:\n|$)/i;

export function extractCitationDois(paper: PaperRecord, pages: PageRecord[]): string[] {
	const extractedText = [...pages]
		.sort((a, b) => a.pageNumber - b.pageNumber)
		.map((page) => page.text)
		.join('\n');
	const headingMatch = extractedText.match(REFERENCE_HEADING);
	const referenceText = headingMatch?.index !== undefined
		? extractedText.slice(headingMatch.index)
		: paper.references.join('\n');
	const dois = referenceText.match(DOI_IN_TEXT) ?? [];
	const normalized = dois.map((doi) => normalizeDoi(doi)).filter((doi): doi is string => Boolean(doi));
	return [...new Set(normalized)];
}

function toCitationPaper(metadata: DoiMetadata): CitationPaper {
	return {
		doi: metadata.doi,
		title: metadata.title,
		authors: metadata.authors,
		year: metadata.year,
		journal: metadata.journal,
		doiUrl: `https://doi.org/${metadata.doi}`,
		landingUrl: metadata.url,
		pdfUrl: metadata.pdfUrl,
		source: metadata.source
	};
}

export async function discoverCitationPapers(
	paper: PaperRecord,
	pages: PageRecord[],
	fetchImpl: typeof fetch = globalThis.fetch,
	signal?: AbortSignal
): Promise<CitationDiscoveryResult> {
	const dois = extractCitationDois(paper, pages);
	const resolved = await Promise.all(
		dois.map(async (doi) => {
			const result = await resolveDoiMetadata(doi, fetchImpl, signal);
			return result.ok ? toCitationPaper(result.metadata) : null;
		})
	);
	return {
		citations: resolved.filter((citation): citation is CitationPaper => Boolean(citation)),
		doiCount: dois.length,
		unresolvedCount: resolved.filter((citation) => citation === null).length
	};
}
