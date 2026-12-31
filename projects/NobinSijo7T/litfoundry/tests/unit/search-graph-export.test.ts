import {
	exportComparisonCsv,
	exportProjectMarkdownReport
} from '$lib/export/exporter';
import { buildProjectEvidenceGraph } from '$lib/graph/builder';
import { LocalResearchSearchIndex, reciprocalRankFusion } from '$lib/retrieval/search';
import { cosineSimilarity, hybridSearch } from '$lib/retrieval/semantic';
import type {
	ChunkRecord,
	PaperProfileRecord,
	PaperRecord,
	ResearchGapRecord,
	ResearchProject
} from '$lib/types/domain';
import { describe, expect, it } from 'vitest';

const project: ResearchProject = {
	id: 'proj_1',
	title: 'Clinical QA Synthesis',
	description: 'Test project',
	researchQuestion: 'What datasets are used?',
	domain: 'NLP',
	objectives: [],
	keywords: [],
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z',
	archivedAt: null
};

const papers: PaperRecord[] = [
	{
		id: 'pap_a',
		projectId: 'proj_1',
		title: 'Paper Alpha',
		authors: ['A. Author'],
		year: 2025,
		doi: null,
		abstract: null,
		journal: 'TestConf',
		venue: null,
		keywords: [],
		references: [],
		pageCount: 2,
		fileId: null,
		fileName: null,
		fileSize: null,
		checksum: null,
		importStatus: 'ready',
		importError: null,
		metadataStatus: 'extracted',
		metadataSource: null,
		createdAt: '2026-01-01T00:00:00Z',
		updatedAt: '2026-01-01T00:00:00Z'
	},
	{
		id: 'pap_b',
		projectId: 'proj_1',
		title: 'Paper Beta',
		authors: ['B. Author'],
		year: 2026,
		doi: null,
		abstract: null,
		journal: 'TestConf',
		venue: null,
		keywords: [],
		references: [],
		pageCount: 2,
		fileId: null,
		fileName: null,
		fileSize: null,
		checksum: null,
		importStatus: 'ready',
		importError: null,
		metadataStatus: 'extracted',
		metadataSource: null,
		createdAt: '2026-01-01T00:00:00Z',
		updatedAt: '2026-01-01T00:00:00Z'
	}
];

const chunks: ChunkRecord[] = [
	{
		id: 'chk_1',
		paperId: 'pap_a',
		pageNumber: 1,
		section: 'Methodology',
		text: 'We evaluate sparse BM25 retrieval on the MedCorpus-500 benchmark.',
		tokenEstimate: 14,
		startOffset: 0,
		endOffset: 65,
		chunkIndex: 0
	},
	{
		id: 'chk_2',
		paperId: 'pap_b',
		pageNumber: 2,
		section: 'Limitations',
		text: 'Dense encoders struggled with out-of-domain clinical abbreviations on MedCorpus-500.',
		tokenEstimate: 16,
		startOffset: 0,
		endOffset: 84,
		chunkIndex: 0
	}
];

describe('Search, hybrid RRF, graph generation, and exports', () => {
	it('ranks passages with MiniSearch and filters by paper and section', () => {
		const index = new LocalResearchSearchIndex();
		index.rebuild(papers, chunks);

		const allHits = index.search('MedCorpus-500');
		expect(allHits).toHaveLength(2);

		const filtered = index.search('MedCorpus-500', { section: 'Limitations' });
		expect(filtered).toHaveLength(1);
		expect(filtered[0]!.paperId).toBe('pap_b');
	});

	it('combines keyword and embedding rankings via Reciprocal Rank Fusion', () => {
		const index = new LocalResearchSearchIndex();
		index.rebuild(papers, chunks);

		expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
		const combined = hybridSearch({
			query: 'MedCorpus-500',
			keywordIndex: index,
			papers,
			chunks,
			queryVector: [0, 1],
			embeddings: [
				{ chunkId: 'chk_1', modelVersion: 'test-emb-v1', vector: [0.2, 0.8] },
				{ chunkId: 'chk_2', modelVersion: 'test-emb-v1', vector: [0, 1] }
			]
		});
		expect(combined.length).toBe(2);
		expect(combined[0]!.reason).toContain('Semantic similarity');

		const rrf = reciprocalRankFusion([
			[
				{
					chunkId: 'chk_1',
					paperId: 'pap_a',
					paperTitle: 'Paper Alpha',
					pageNumber: 1,
					section: 'Methodology',
					text: 't1',
					reason: 'k'
				}
			],
			[
				{
					chunkId: 'chk_1',
					paperId: 'pap_a',
					paperTitle: 'Paper Alpha',
					pageNumber: 1,
					section: 'Methodology',
					text: 't1',
					reason: 's'
				}
			]
		]);
		expect(rrf[0]!.reason).toBe('k + s');
	});

	it('builds shared-dataset edges and preserves manual user edges in the graph', () => {
		const emptyField = { value: null, evidence: [], status: 'not_reported' as const };
		const profiles: PaperProfileRecord[] = papers.map((p) => ({
			id: `ana_${p.id}`,
			paperId: p.id,
			schemaVersion: '1.0.0',
			promptVersion: '1.0.0',
			model: 'mock',
			provider: 'mock',
			createdAt: '2026-01-01T00:00:00Z',
			analysisJSON: {
				id: `ana_${p.id}`,
				paperId: p.id,
				objective: { value: 'Evaluate retrieval', evidence: [], status: 'supported' },
				problemStatement: emptyField,
				researchQuestions: emptyField,
				hypothesis: emptyField,
				methodology: { value: 'Hybrid QA', evidence: [], status: 'supported' },
				models: emptyField,
				datasets: { value: ['MedCorpus-500'], evidence: [], status: 'supported' },
				datasetSize: emptyField,
				studyPopulation: emptyField,
				evaluationMetrics: emptyField,
				baselines: emptyField,
				quantitativeResults: emptyField,
				qualitativeFindings: emptyField,
				limitations: emptyField,
				futureWork: emptyField,
				contributions: emptyField,
				reproducibility: emptyField,
				createdAt: '2026-01-01T00:00:00Z',
				promptVersion: '1.0.0',
				schemaVersion: '1.0.0'
			}
		}));

		const graph = buildProjectEvidenceGraph({
			projectId: 'proj_1',
			papers,
			profiles,
			gaps: [],
			questions: [],
			existingNodes: [],
			existingEdges: [
				{
					id: 'ge_usr_1',
					projectId: 'proj_1',
					sourceNodeId: 'gn_paper_pap_a',
					targetNodeId: 'gn_paper_pap_b',
					relationshipType: 'extends',
					evidenceIds: [],
					createdBy: 'user'
				}
			]
		});

		expect(graph.edges.some((e) => e.relationshipType === 'shares_dataset')).toBe(true);
		expect(graph.edges.some((e) => e.id === 'ge_usr_1' && e.createdBy === 'user')).toBe(true);

		const gaps: ResearchGapRecord[] = [
			{
				id: 'gap_1',
				projectId: 'proj_1',
				title: 'Multilingual clinical evaluation missing',
				description: 'Only English corpus evaluated.',
				whyItMatters: 'Limits generalizability.',
				category: 'population',
				origin: 'collection_inferred',
				evidenceStrength: 'moderate',
				status: 'needs_review',
				reasoning: 'Observed in both papers.',
				supportingPaperIds: ['pap_a', 'pap_b'],
				counterEvidencePaperIds: [],
				relevantLimitations: [],
				suggestedQuestions: ['How do models transfer across languages?'],
				suggestedDirections: [],
				createdAt: '2026-01-01T00:00:00Z',
				updatedAt: '2026-01-01T00:00:00Z'
			}
		];

		const csv = exportComparisonCsv(papers, profiles);
		expect(csv).toContain('MedCorpus-500');
		const md = exportProjectMarkdownReport({ project, papers, profiles, gaps });
		expect(md).toContain('Potential Research Gaps Within This Selected Collection');
		expect(md).toContain('Multilingual clinical evaluation missing');
	});
});
