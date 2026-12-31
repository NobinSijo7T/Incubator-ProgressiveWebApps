import type {
	GraphEdgeRecord,
	GraphNodeRecord,
	GraphNodeType,
	PaperProfileRecord,
	PaperRecord,
	ResearchGapRecord,
	ResearchQuestionRecord
} from '$lib/types/domain';
import { createId } from '$lib/utils/id';

export interface BuildGraphInput {
	projectId: string;
	papers: PaperRecord[];
	profiles: PaperProfileRecord[];
	gaps: ResearchGapRecord[];
	questions: ResearchQuestionRecord[];
	existingNodes: GraphNodeRecord[];
	existingEdges: GraphEdgeRecord[];
}

function makeDeterministicNodeId(type: GraphNodeType, entityKey: string): string {
	const safe = entityKey
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_|_$/g, '')
		.slice(0, 48);
	return `gn_${type}_${safe || 'node'}`;
}

export function buildProjectEvidenceGraph(input: BuildGraphInput): {
	nodes: GraphNodeRecord[];
	edges: GraphEdgeRecord[];
} {
	const existingPositionMap = new Map(
		input.existingNodes.map((n) => [n.id, n.position])
	);

	const nodesMap = new Map<string, GraphNodeRecord>();
	const edgesMap = new Map<string, GraphEdgeRecord>();

	const addNode = (
		type: GraphNodeType,
		entityId: string,
		label: string,
		defaultPos: { x: number; y: number },
		metadata: GraphNodeRecord['metadata'] = {}
	): string => {
		const id = makeDeterministicNodeId(type, entityId);
		if (!nodesMap.has(id)) {
			nodesMap.set(id, {
				id,
				projectId: input.projectId,
				type,
				entityId,
				label,
				position: existingPositionMap.get(id) ?? defaultPos,
				metadata
			});
		}
		return id;
	};

	const addEdge = (
		sourceNodeId: string,
		targetNodeId: string,
		relationshipType: GraphEdgeRecord['relationshipType'],
		evidenceIds: string[]
	) => {
		const edgeKey = `${sourceNodeId}::${relationshipType}::${targetNodeId}`;
		if (!edgesMap.has(edgeKey)) {
			edgesMap.set(edgeKey, {
				id: createId('ge_sys'),
				projectId: input.projectId,
				sourceNodeId,
				targetNodeId,
				relationshipType,
				evidenceIds,
				createdBy: 'system'
			});
		}
	};

	const datasetUsageCount = new Map<string, string[]>();

	input.papers.forEach((paper, idx) => {
		const paperNodeId = addNode(
			'paper',
			paper.id,
			paper.title,
			{ x: 60, y: idx * 210 + 40 },
			{
				paperId: paper.id,
				year: paper.year,
				pageCount: paper.pageCount
			}
		);

		const profile = input.profiles.find((p) => p.paperId === paper.id);
		if (!profile) return;
		const a = profile.analysisJSON;

		if (a.methodology.value) {
			const methodNodeId = addNode(
				'methodology',
				`${paper.id}_method`,
				a.methodology.value.slice(0, 72),
				{ x: 340, y: idx * 210 + 10 },
				{
					paperId: paper.id,
					pageNumber: a.methodology.evidence[0]?.pageNumber ?? 1,
					status: a.methodology.status
				}
			);
			addEdge(
				paperNodeId,
				methodNodeId,
				'uses',
				a.methodology.evidence.map((e) => e.id)
			);
		}

		for (const ds of a.datasets.value ?? []) {
			const dsKey = ds.trim().toLowerCase();
			const dsNodeId = addNode(
				'dataset',
				`ds_${dsKey}`,
				ds,
				{ x: 340, y: idx * 210 + 95 },
				{
					paperId: paper.id,
					pageNumber: a.datasets.evidence[0]?.pageNumber ?? 1
				}
			);
			addEdge(
				paperNodeId,
				dsNodeId,
				'evaluates',
				a.datasets.evidence.map((e) => e.id)
			);
			const list = datasetUsageCount.get(dsNodeId) ?? [];
			list.push(paperNodeId);
			datasetUsageCount.set(dsNodeId, list);
		}

		(a.qualitativeFindings.value ?? []).slice(0, 2).forEach((finding, fIdx) => {
			const fNodeId = addNode(
				'finding',
				`${paper.id}_finding_${fIdx}`,
				finding.slice(0, 78),
				{ x: 630, y: idx * 210 + fIdx * 65 },
				{
					paperId: paper.id,
					pageNumber: a.qualitativeFindings.evidence[0]?.pageNumber ?? 1,
					status: a.qualitativeFindings.status
				}
			);
			addEdge(
				paperNodeId,
				fNodeId,
				'reports',
				a.qualitativeFindings.evidence.map((e) => e.id)
			);
		});

		(a.limitations.value ?? []).slice(0, 1).forEach((lim, lIdx) => {
			const lNodeId = addNode(
				'limitation',
				`${paper.id}_lim_${lIdx}`,
				lim.slice(0, 78),
				{ x: 630, y: idx * 210 + 135 },
				{
					paperId: paper.id,
					pageNumber: a.limitations.evidence[0]?.pageNumber ?? 1
				}
			);
			addEdge(
				paperNodeId,
				lNodeId,
				'reports',
				a.limitations.evidence.map((e) => e.id)
			);
		});
	});

	// Shared dataset links between papers when validated in both
	for (const [, paperNodeIds] of datasetUsageCount.entries()) {
		if (paperNodeIds.length >= 2) {
			for (let i = 0; i < paperNodeIds.length - 1; i++) {
				addEdge(paperNodeIds[i]!, paperNodeIds[i + 1]!, 'shares_dataset', []);
			}
		}
	}

	input.gaps.forEach((gap, gIdx) => {
		const gapNodeId = addNode(
			'gap',
			gap.id,
			gap.title,
			{ x: 930, y: gIdx * 170 + 60 },
			{
				category: gap.category,
				status: gap.status
			}
		);
		for (const pId of gap.supportingPaperIds) {
			const pNodeId = makeDeterministicNodeId('paper', pId);
			if (nodesMap.has(pNodeId)) {
				addEdge(pNodeId, gapNodeId, 'suggests', []);
			}
		}
	});

	input.questions.forEach((q, qIdx) => {
		const qNodeId = addNode(
			'question',
			q.id,
			q.question.slice(0, 80),
			{ x: 1210, y: qIdx * 140 + 60 },
			{ status: q.status }
		);
		for (const gId of q.linkedGapIds) {
			const gNodeId = makeDeterministicNodeId('gap', gId);
			if (nodesMap.has(gNodeId)) {
				addEdge(gNodeId, qNodeId, 'suggests', q.linkedEvidenceIds);
			}
		}
	});

	// Preserve manually created edges whose endpoints still exist
	const manualEdges = input.existingEdges.filter(
		(e) =>
			e.createdBy === 'user' &&
			nodesMap.has(e.sourceNodeId) &&
			nodesMap.has(e.targetNodeId)
	);

	return {
		nodes: Array.from(nodesMap.values()),
		edges: [...Array.from(edgesMap.values()), ...manualEdges]
	};
}
