import { APP_CONFIG } from '$lib/config/app-config';
import {
	LocalResearchSearchIndex,
	reciprocalRankFusion,
	type RankedPassageResult,
	type SearchFilterOptions
} from '$lib/retrieval/search';
import type { ChunkRecord, PaperRecord } from '$lib/types/domain';

export interface ChunkEmbeddingRecord {
	chunkId: string;
	modelVersion: string;
	vector: number[];
}

export interface SemanticRetrievalConfig {
	enabled: boolean;
	modelId: string;
}

export function cosineSimilarity(a: number[], b: number[]): number {
	if (a.length === 0 || a.length !== b.length) return 0;
	let dot = 0;
	let normA = 0;
	let normB = 0;
	for (let i = 0; i < a.length; i++) {
		const va = a[i] ?? 0;
		const vb = b[i] ?? 0;
		dot += va * vb;
		normA += va * va;
		normB += vb * vb;
	}
	if (normA === 0 || normB === 0) return 0;
	return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function rankByEmbeddings(
	queryVector: number[],
	papers: PaperRecord[],
	chunks: ChunkRecord[],
	embeddings: ChunkEmbeddingRecord[],
	filters: SearchFilterOptions = {}
): RankedPassageResult[] {
	const paperTitleMap = new Map(papers.map((p) => [p.id, p.title]));
	const chunkMap = new Map(chunks.map((c) => [c.id, c]));
	const limit = filters.limit ?? APP_CONFIG.retrieval.defaultTopK;

	const scored: RankedPassageResult[] = [];
	for (const emb of embeddings) {
		const chunk = chunkMap.get(emb.chunkId);
		if (!chunk) continue;
		if (filters.paperId && chunk.paperId !== filters.paperId) continue;
		if (
			filters.section &&
			(chunk.section ?? 'Body').toLowerCase() !== filters.section.toLowerCase()
		) {
			continue;
		}
		const score = cosineSimilarity(queryVector, emb.vector);
		if (score <= 0) continue;
		scored.push({
			chunkId: chunk.id,
			paperId: chunk.paperId,
			paperTitle: paperTitleMap.get(chunk.paperId) ?? 'Untitled Paper',
			pageNumber: chunk.pageNumber,
			section: chunk.section,
			text: chunk.text,
			score: Math.round(score * 10000) / 10000,
			reason: `Semantic similarity (${emb.modelVersion})`
		});
	}

	return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function hybridSearch(params: {
	query: string;
	keywordIndex: LocalResearchSearchIndex;
	papers: PaperRecord[];
	chunks: ChunkRecord[];
	queryVector?: number[];
	embeddings?: ChunkEmbeddingRecord[];
	filters?: SearchFilterOptions;
}): RankedPassageResult[] {
	const keywordResults = params.keywordIndex.search(params.query, params.filters);
	if (!params.queryVector || !params.embeddings || params.embeddings.length === 0) {
		return keywordResults;
	}
	const semanticResults = rankByEmbeddings(
		params.queryVector,
		params.papers,
		params.chunks,
		params.embeddings,
		params.filters
	);
	return reciprocalRankFusion(
		[keywordResults, semanticResults],
		params.filters?.limit ?? APP_CONFIG.retrieval.defaultTopK
	);
}
