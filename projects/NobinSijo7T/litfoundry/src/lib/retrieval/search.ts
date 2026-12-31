import MiniSearch from 'minisearch';
import { APP_CONFIG } from '$lib/config/app-config';
import type { ChunkRecord, PaperRecord } from '$lib/types/domain';

export interface IndexedChunkDoc {
	id: string;
	paperId: string;
	paperTitle: string;
	pageNumber: number;
	section: string;
	text: string;
}

export interface SearchFilterOptions {
	paperId?: string;
	section?: string;
	limit?: number;
}

export interface RankedPassageResult {
	chunkId: string;
	paperId: string;
	paperTitle: string;
	pageNumber: number;
	section: string | null;
	text: string;
	score: number;
	reason: string;
}

export class LocalResearchSearchIndex {
	private miniSearch: MiniSearch<IndexedChunkDoc>;
	private docsById = new Map<string, IndexedChunkDoc>();

	constructor() {
		this.miniSearch = new MiniSearch<IndexedChunkDoc>({
			fields: ['paperTitle', 'section', 'text'],
			storeFields: ['paperId', 'paperTitle', 'pageNumber', 'section', 'text'],
			searchOptions: {
				boost: { paperTitle: 2.2, section: 1.5, text: 1 },
				prefix: true,
				fuzzy: 0.15
			}
		});
	}

	rebuild(papers: PaperRecord[], chunks: ChunkRecord[]): void {
		const paperTitleMap = new Map(papers.map((p) => [p.id, p.title]));
		this.miniSearch.removeAll();
		this.docsById.clear();

		const docs: IndexedChunkDoc[] = chunks.map((c) => {
			const doc: IndexedChunkDoc = {
				id: c.id,
				paperId: c.paperId,
				paperTitle: paperTitleMap.get(c.paperId) ?? 'Untitled Paper',
				pageNumber: c.pageNumber,
				section: c.section ?? 'Body',
				text: c.text
			};
			this.docsById.set(doc.id, doc);
			return doc;
		});

		if (docs.length > 0) {
			this.miniSearch.addAll(docs);
		}
	}

	search(query: string, filters: SearchFilterOptions = {}): RankedPassageResult[] {
		const trimmed = query.trim();
		const limit = filters.limit ?? APP_CONFIG.retrieval.defaultTopK;

		if (!trimmed) {
			return [];
		}

		const rawResults = this.miniSearch.search(trimmed, {
			filter: (result) => {
				if (filters.paperId && result.paperId !== filters.paperId) return false;
				if (
					filters.section &&
					String(result.section ?? '').toLowerCase() !== filters.section.toLowerCase()
				) {
					return false;
				}
				return true;
			}
		});

		const normalizedQuery = trimmed.toLowerCase();
		const isPhraseMatch = (text: string) => text.toLowerCase().includes(normalizedQuery);

		return rawResults.slice(0, limit).map((res) => {
			const doc = this.docsById.get(String(res.id));
			const text = doc?.text ?? String(res.text ?? '');
			const terms = Array.isArray(res.terms) ? res.terms.join(', ') : trimmed;
			return {
				chunkId: String(res.id),
				paperId: String(res.paperId),
				paperTitle: String(res.paperTitle),
				pageNumber: Number(res.pageNumber),
				section: doc?.section ?? null,
				text,
				score: res.score + (isPhraseMatch(text) ? 5 : 0),
				reason: isPhraseMatch(text)
					? `Exact phrase & keyword match (${terms})`
					: `Keyword match (${terms})`
			};
		});
	}
}

/**
 * Deterministic Reciprocal Rank Fusion (RRF) for combining keyword and optional semantic rankings.
 */
export function reciprocalRankFusion(
	rankedLists: Array<Array<{ chunkId: string; paperId: string; paperTitle: string; pageNumber: number; section: string | null; text: string; reason: string }>>,
	limit: number = APP_CONFIG.retrieval.defaultTopK,
	k: number = APP_CONFIG.retrieval.rrfConstantK
): RankedPassageResult[] {
	const scoreMap = new Map<
		string,
		{ item: Omit<RankedPassageResult, 'score'>; rrfScore: number; reasons: Set<string> }
	>();

	for (const list of rankedLists) {
		list.forEach((entry, idx) => {
			const rank = idx + 1;
			const contribution = 1 / (k + rank);
			const existing = scoreMap.get(entry.chunkId);
			if (existing) {
				existing.rrfScore += contribution;
				existing.reasons.add(entry.reason);
			} else {
				scoreMap.set(entry.chunkId, {
					item: {
						chunkId: entry.chunkId,
						paperId: entry.paperId,
						paperTitle: entry.paperTitle,
						pageNumber: entry.pageNumber,
						section: entry.section,
						text: entry.text,
						reason: entry.reason
					},
					rrfScore: contribution,
					reasons: new Set([entry.reason])
				});
			}
		});
	}

	return Array.from(scoreMap.values())
		.sort((a, b) => b.rrfScore - a.rrfScore)
		.slice(0, limit)
		.map((entry) => ({
			...entry.item,
			score: Math.round(entry.rrfScore * 10000) / 10000,
			reason: Array.from(entry.reasons).join(' + ')
		}));
}
