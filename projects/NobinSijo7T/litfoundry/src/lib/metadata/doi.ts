import { APP_CONFIG } from '$lib/config/app-config';

export interface DoiMetadata {
	doi: string;
	title: string;
	authors: string[];
	year: number | null;
	journal: string | null;
	abstract: string | null;
	source: string;
	retrievedAt: string;
	url: string | null;
	pdfUrl: string | null;
}

export type DoiResolutionOutcome =
	| { ok: true; metadata: DoiMetadata }
	| { ok: false; error: string; statusCode?: number };

const DOI_REGEX = /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i;

export function normalizeDoi(input: string): string | null {
	if (!input || typeof input !== 'string') return null;
	let cleaned = input.trim();
	cleaned = cleaned
		.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
		.replace(/^doi:\s*/i, '')
		.replace(/[.,;)\]]+$/, '')
		.trim();
	if (!DOI_REGEX.test(cleaned)) return null;
	return cleaned.toLowerCase();
}

function stripJatsXml(raw: string | undefined): string | null {
	if (!raw) return null;
	const stripped = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
	return stripped || null;
}

export async function resolveDoiMetadata(
	rawDoi: string,
	fetchImpl: typeof fetch = globalThis.fetch,
	signal?: AbortSignal
): Promise<DoiResolutionOutcome> {
	const doi = normalizeDoi(rawDoi);
	if (!doi) {
		return { ok: false, error: 'Invalid DOI format. Expected something like 10.1000/xyz123.' };
	}

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), APP_CONFIG.metadata.requestTimeoutMs);
	const onAbort = () => controller.abort();
	signal?.addEventListener('abort', onAbort, { once: true });

	try {
		const endpoint = `${APP_CONFIG.metadata.crossrefBaseUrl}${encodeURIComponent(doi)}`;
		const response = await fetchImpl(endpoint, {
			method: 'GET',
			headers: { Accept: 'application/json' },
			signal: controller.signal
		});

		if (response.status === 404) {
			return { ok: false, statusCode: 404, error: `DOI "${doi}" was not found in Crossref.` };
		}
		if (response.status === 429) {
			return {
				ok: false,
				statusCode: 429,
				error: 'Crossref rate limit reached (HTTP 429). Please wait and try again.'
			};
		}
		if (!response.ok) {
			return {
				ok: false,
				statusCode: response.status,
				error: `Crossref returned HTTP ${response.status}.`
			};
		}

		const data = (await response.json()) as {
			message?: {
				title?: string[];
				author?: Array<{ given?: string; family?: string; name?: string }>;
				published?: { 'date-parts'?: number[][] };
				'published-print'?: { 'date-parts'?: number[][] };
				'published-online'?: { 'date-parts'?: number[][] };
				'container-title'?: string[];
				abstract?: string;
				URL?: string;
				link?: Array<{ URL?: string; 'content-type'?: string; 'intended-application'?: string }>;
			};
		};

		const msg = data.message;
		if (!msg) {
			return { ok: false, error: 'Unexpected empty metadata payload from Crossref.' };
		}

		const title = msg.title?.[0]?.trim() ?? '';
		if (!title) {
			return { ok: false, error: 'Crossref record did not include a paper title.' };
		}

		const authors = (msg.author ?? [])
			.map((a) => {
				if (a.name) return a.name.trim();
				return [a.given, a.family].filter(Boolean).join(' ').trim();
			})
			.filter(Boolean);

		const year =
			msg.published?.['date-parts']?.[0]?.[0] ??
			msg['published-print']?.['date-parts']?.[0]?.[0] ??
			msg['published-online']?.['date-parts']?.[0]?.[0] ??
			null;

		return {
			ok: true,
			metadata: {
				doi,
				title,
				authors,
				year: typeof year === 'number' ? year : null,
				journal: msg['container-title']?.[0]?.trim() ?? null,
				abstract: stripJatsXml(msg.abstract),
				source: 'Crossref Public REST API (api.crossref.org)',
				retrievedAt: new Date().toISOString(),
				url: msg.URL ?? `https://doi.org/${doi}`,
				pdfUrl:
					msg.link?.find((link) => link['content-type']?.toLowerCase() === 'application/pdf')?.URL ?? null
			}
		};
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') {
			return { ok: false, error: 'DOI lookup timed out or was cancelled.' };
		}
		return {
			ok: false,
			error: `Network or CORS restriction prevented Crossref lookup: ${error instanceof Error ? error.message : 'Unknown error'}`
		};
	} finally {
		clearTimeout(timeoutId);
		signal?.removeEventListener('abort', onAbort);
	}
}
