import { formatPaperAsBibtex, parseBibtex } from '$lib/metadata/bibtex';
import { extractCitationDois } from '$lib/metadata/citations';
import { normalizeDoi, resolveDoiMetadata } from '$lib/metadata/doi';
import type { PageRecord, PaperRecord } from '$lib/types/domain';
import { describe, expect, it } from 'vitest';

describe('DOI normalization and Crossref lookup', () => {
	it('normalizes URL, prefix, and trailing punctuation', () => {
		expect(normalizeDoi('https://doi.org/10.1145/3290605.3300233.')).toBe(
			'10.1145/3290605.3300233'
		);
		expect(normalizeDoi('doi: 10.1000/XYZ123;')).toBe('10.1000/xyz123');
		expect(normalizeDoi('http://dx.doi.org/10.1038/s41586-021-03819-2')).toBe(
			'10.1038/s41586-021-03819-2'
		);
		expect(normalizeDoi('not-a-doi')).toBeNull();
	});

	it('parses Crossref metadata cleanly and attributes source', async () => {
		const mockFetch: typeof fetch = async () =>
			new Response(
				JSON.stringify({
					message: {
						title: ['Evidence Traceability in Research Synthesis'],
						author: [{ given: 'Ada', family: 'Lovelace' }],
						published: { 'date-parts': [[2025]] },
						'container-title': ['Journal of Open Research'],
						abstract: '<jats:p>A reproducible study.</jats:p>',
						URL: 'https://doi.org/10.1000/test',
						link: [{ URL: 'https://publisher.example/paper.pdf', 'content-type': 'application/pdf' }]
					}
				}),
				{ status: 200 }
			);

		const res = await resolveDoiMetadata('10.1000/test', mockFetch);
		expect(res.ok).toBe(true);
		if (res.ok) {
			expect(res.metadata.title).toBe('Evidence Traceability in Research Synthesis');
			expect(res.metadata.authors).toEqual(['Ada Lovelace']);
			expect(res.metadata.year).toBe(2025);
			expect(res.metadata.abstract).toBe('A reproducible study.');
			expect(res.metadata.source).toContain('Crossref');
			expect(res.metadata.pdfUrl).toBe('https://publisher.example/paper.pdf');
		}
	});

	it('extracts unique DOI citations from a references section only', () => {
		const paper = { references: ['10.5555/from-paper-record'] } as PaperRecord;
		const pages = [
			{ text: 'DOI 10.1111/not-a-reference', pageNumber: 1 },
			{
				text: 'References\n[1] Study A. https://doi.org/10.1000/ABC.\n[2] Study A again, 10.1000/abc',
				pageNumber: 2
			}
		] as PageRecord[];
		expect(extractCitationDois(paper, pages)).toEqual(['10.1000/abc']);
	});

	it('reports 404, 429 rate limits, and CORS/network failures honestly', async () => {
		const notFound = await resolveDoiMetadata(
			'10.1000/missing',
			async () => new Response('', { status: 404 })
		);
		expect(notFound.ok).toBe(false);
		if (!notFound.ok) expect(notFound.statusCode).toBe(404);

		const rateLimited = await resolveDoiMetadata(
			'10.1000/limit',
			async () => new Response('', { status: 429 })
		);
		expect(rateLimited.ok).toBe(false);
		if (!rateLimited.ok) expect(rateLimited.statusCode).toBe(429);

		const corsBlocked = await resolveDoiMetadata('10.1000/cors', async () => {
			throw new TypeError('Failed to fetch');
		});
		expect(corsBlocked.ok).toBe(false);
		if (!corsBlocked.ok) expect(corsBlocked.error).toContain('Network or CORS');
	});
});

describe('BibTeX parsing and formatting', () => {
	it('parses balanced braces and nested fields accurately', () => {
		const bib = `
@inproceedings{smith2025local,
  title = {Local-First {LLM} Literature Synthesis},
  author = {Smith, Jane and Doe, John},
  year = {2025},
  booktitle = {Proceedings of Open Scholarly Systems},
  doi = {https://doi.org/10.5555/12345},
  keywords = {local-first, pwa, evidence}
}`;
		const parsed = parseBibtex(bib);
		expect(parsed).toHaveLength(1);
		expect(parsed[0]!.title).toBe('Local-First LLM Literature Synthesis');
		expect(parsed[0]!.authors).toEqual(['Smith, Jane', 'Doe, John']);
		expect(parsed[0]!.year).toBe(2025);
		expect(parsed[0]!.doi).toBe('10.5555/12345');
		expect(parsed[0]!.keywords).toEqual(['local-first', 'pwa', 'evidence']);
	});

	it('formats PaperRecord back to valid BibTeX', () => {
		const paper: PaperRecord = {
			id: 'pap_1234',
			projectId: 'proj_1',
			title: 'Verifiable Claims',
			authors: ['Grace Hopper'],
			year: 2024,
			doi: '10.1000/vc',
			abstract: null,
			journal: 'Open Systems',
			venue: null,
			keywords: ['verification'],
			references: [],
			pageCount: 4,
			fileId: null,
			fileName: null,
			fileSize: null,
			checksum: null,
			importStatus: 'ready',
			importError: null,
			metadataStatus: 'user_verified',
			metadataSource: null,
			createdAt: '2026-01-01T00:00:00.000Z',
			updatedAt: '2026-01-01T00:00:00.000Z'
		};
		const out = formatPaperAsBibtex(paper);
		expect(out).toContain('@article{hopper2024_1234');
		expect(out).toContain('title = {Verifiable Claims}');
		expect(out).toContain('doi = {10.1000/vc}');
	});
});
