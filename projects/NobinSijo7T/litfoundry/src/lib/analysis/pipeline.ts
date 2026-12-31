import { buildVerifiedPaperAnalysis, verifyQuoteAgainstPages } from '$lib/analysis/evidence-verifier';
import { APP_CONFIG } from '$lib/config/app-config';
import type { LitFoundryDB } from '$lib/db/database';
import { getDatabase } from '$lib/db/database';
import {
	saveGapsBundle,
	saveGraphForProject,
	savePaperAnalysisBundle
} from '$lib/db/repositories';
import { buildProjectEvidenceGraph } from '$lib/graph/builder';
import type { ProviderManager } from '$lib/models/provider-manager';
import {
	buildGapDiscoveryUserPrompt,
	buildPaperAnalysisUserPrompt,
	buildSynthesisUserPrompt,
	GAP_DISCOVERY_SYSTEM_PROMPT,
	PAPER_ANALYSIS_SYSTEM_PROMPT,
	SYNTHESIS_SYSTEM_PROMPT
} from '$lib/models/prompts/research-prompts';
import { LocalResearchSearchIndex } from '$lib/retrieval/search';
import { buildCompactPaperJson, isContextLengthError } from '$lib/pdf/paper-to-json';
import {
	rawGapDiscoveryOutputSchema,
	rawPaperAnalysisOutputSchema,
	rawSynthesisOutputSchema
} from '$lib/schemas/analysis';
import type {
	AnalysisRunRecord,
	ChunkRecord,
	GapEvidenceRecord,
	PaperProfileRecord,
	ResearchGapRecord,
	SynthesisRelationship
} from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';

export function selectBoundedPaperChunks(
	chunks: ChunkRecord[],
	maxChars: number = APP_CONFIG.retrieval.maxContextCharsPerPaper
): ChunkRecord[] {
	const sorted = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
	if (sorted.length === 0) return [];

	const prioritySections = new Set([
		'Abstract',
		'Introduction',
		'Methodology',
		'Evaluation',
		'Results',
		'Limitations',
		'Conclusion'
	]);

	const selected: ChunkRecord[] = [];
	const seenIds = new Set<string>();
	let usedChars = 0;

	// First pass: always include early overview + section-labelled chunks
	for (const chunk of sorted) {
		if (usedChars + chunk.text.length > maxChars) continue;
		if (chunk.chunkIndex < 2 || (chunk.section && prioritySections.has(chunk.section))) {
			selected.push(chunk);
			seenIds.add(chunk.id);
			usedChars += chunk.text.length;
		}
	}

	// Second pass: fill remaining budget in document order
	for (const chunk of sorted) {
		if (seenIds.has(chunk.id)) continue;
		if (usedChars + chunk.text.length > maxChars) continue;
		selected.push(chunk);
		seenIds.add(chunk.id);
		usedChars += chunk.text.length;
	}

	return selected.sort((a, b) => a.chunkIndex - b.chunkIndex);
}

export async function analyzePaperWithProvider(params: {
	paperId: string;
	providerManager: ProviderManager;
	providerId?: string;
	model?: string;
	signal?: AbortSignal;
	db?: LitFoundryDB;
}): Promise<{ profile: PaperProfileRecord; run: AnalysisRunRecord }> {
	const db = params.db ?? getDatabase();
	const paper = await db.papers.get(params.paperId);
	if (!paper) {
		throw new Error(`Paper not found: ${params.paperId}`);
	}

	const pages = await db.pages.where('paperId').equals(paper.id).toArray();
	const allChunks = await db.chunks.where('paperId').equals(paper.id).toArray();
	if (pages.length === 0 || allChunks.length === 0) {
		throw new Error(
			`Paper "${paper.title}" has no extracted text chunks to analyze. Reprocess the PDF first.`
		);
	}

	const boundedChunks = selectBoundedPaperChunks(allChunks);
	const compactJson = buildCompactPaperJson(
		paper,
		pages,
		allChunks,
		APP_CONFIG.retrieval.maxContextCharsPerPaper
	);
	const providerId = params.providerId ?? params.providerManager.activeProviderId;
	const model = params.model ?? params.providerManager.activeModelId;

	const run: AnalysisRunRecord = {
		id: createId('run'),
		projectId: paper.projectId,
		paperId: paper.id,
		provider: providerId,
		model: model || 'unselected',
		status: 'running',
		stage: 'paper_analysis',
		promptVersion: APP_CONFIG.schemas.promptVersion,
		schemaVersion: APP_CONFIG.schemas.paperAnalysisVersion,
		retrievedChunkIds: boundedChunks.map((c) => c.id),
		error: null,
		createdAt: nowIso(),
		completedAt: null
	};
	await db.analysisRuns.put(run);

	try {
		let response;
		try {
			response = await params.providerManager.executeStructured({
				providerId,
				model,
				systemPrompt: PAPER_ANALYSIS_SYSTEM_PROMPT,
				userPrompt: buildPaperAnalysisUserPrompt(paper, boundedChunks, compactJson),
				schema: rawPaperAnalysisOutputSchema,
				signal: params.signal
			});
		} catch (firstError) {
			if (!isContextLengthError(firstError)) {
				throw firstError;
			}
			// Automatic fallback: retry once with an ultra-compact JSON digest for tight-context models
			const ultraCompactJson = buildCompactPaperJson(
				paper,
				pages,
				allChunks,
				APP_CONFIG.retrieval.ultraCompactContextCharsPerPaper
			);
			response = await params.providerManager.executeStructured({
				providerId,
				model,
				systemPrompt: PAPER_ANALYSIS_SYSTEM_PROMPT,
				userPrompt: buildPaperAnalysisUserPrompt(paper, boundedChunks, ultraCompactJson),
				schema: rawPaperAnalysisOutputSchema,
				signal: params.signal
			});
		}

		const verified = buildVerifiedPaperAnalysis({
			paper,
			pages,
			rawOutput: response.data,
			promptVersion: APP_CONFIG.schemas.promptVersion,
			schemaVersion: APP_CONFIG.schemas.paperAnalysisVersion
		});

		const profile: PaperProfileRecord = {
			id: verified.analysis.id,
			paperId: paper.id,
			analysisJSON: verified.analysis,
			schemaVersion: APP_CONFIG.schemas.paperAnalysisVersion,
			promptVersion: APP_CONFIG.schemas.promptVersion,
			model: response.model,
			provider: response.providerId,
			createdAt: verified.analysis.createdAt
		};

		await savePaperAnalysisBundle(
			{
				profile,
				claims: verified.claims,
				evidence: verified.evidenceRecords
			},
			db
		);

		await rebuildAndSaveProjectGraph(paper.projectId, db);

		const completedRun: AnalysisRunRecord = {
			...run,
			status: 'completed',
			usage: response.usage,
			completedAt: nowIso()
		};
		await db.analysisRuns.put(completedRun);
		return { profile, run: completedRun };
	} catch (error) {
		const isCancelled = error instanceof DOMException && error.name === 'AbortError';
		const failedRun: AnalysisRunRecord = {
			...run,
			status: isCancelled ? 'cancelled' : 'failed',
			error: error instanceof Error ? error.message : 'Analysis failed',
			completedAt: nowIso()
		};
		await db.analysisRuns.put(failedRun);
		throw error;
	}
}

export async function synthesizeProjectWithProvider(params: {
	projectId: string;
	providerManager: ProviderManager;
	providerId?: string;
	model?: string;
	topicQuery?: string;
	signal?: AbortSignal;
	db?: LitFoundryDB;
}): Promise<{ relationships: SynthesisRelationship[]; run: AnalysisRunRecord }> {
	const db = params.db ?? getDatabase();
	const papers = await db.papers.where('projectId').equals(params.projectId).toArray();
	const paperIds = papers.map((p) => p.id);
	const profiles = paperIds.length
		? await db.paperProfiles.where('paperId').anyOf(paperIds).toArray()
		: [];

	if (profiles.length < 2) {
		throw new Error('At least two analyzed papers are needed for cross-paper synthesis.');
	}

	const pages = await db.pages.where('paperId').anyOf(paperIds).toArray();
	const chunks = await db.chunks.where('paperId').anyOf(paperIds).toArray();

	const search = new LocalResearchSearchIndex();
	search.rebuild(papers, chunks);
	const query = params.topicQuery?.trim() || 'methodology dataset evaluation results limitations';
	const retrieved = search.search(query, { limit: 12 });
	const retrievedChunks: ChunkRecord[] = retrieved
		.map((r) => chunks.find((c) => c.id === r.chunkId))
		.filter((c): c is ChunkRecord => Boolean(c));

	const selectedChunks =
		retrievedChunks.length > 0
			? retrievedChunks
			: papers.flatMap((p) =>
					selectBoundedPaperChunks(
						chunks.filter((c) => c.paperId === p.id),
						3500
					)
				);

	const providerId = params.providerId ?? params.providerManager.activeProviderId;
	const model = params.model ?? params.providerManager.activeModelId;
	const run: AnalysisRunRecord = {
		id: createId('run'),
		projectId: params.projectId,
		paperId: null,
		provider: providerId,
		model: model || 'unselected',
		status: 'running',
		stage: 'synthesis',
		promptVersion: APP_CONFIG.schemas.promptVersion,
		schemaVersion: APP_CONFIG.schemas.synthesisVersion,
		retrievedChunkIds: selectedChunks.map((c) => c.id),
		error: null,
		createdAt: nowIso(),
		completedAt: null
	};
	await db.analysisRuns.put(run);

	try {
		const response = await params.providerManager.executeStructured({
			providerId,
			model,
			systemPrompt: SYNTHESIS_SYSTEM_PROMPT,
			userPrompt: buildSynthesisUserPrompt(papers, profiles, selectedChunks),
			schema: rawSynthesisOutputSchema,
			signal: params.signal
		});

		const createdAt = nowIso();
		const relationships: SynthesisRelationship[] = response.data.relationships.map((rel) => {
			const verifiedRefs = rel.citations.map((cit) => {
				const targetPaper = papers.find((p) => p.id === cit.paperId);
				const check = verifyQuoteAgainstPages(targetPaper, pages, cit.pageNumber, cit.quote);
				return {
					paperId: cit.paperId,
					pageNumber: cit.pageNumber,
					quote: cit.quote,
					verificationStatus: check.status
				};
			});
			const paperSet = Array.from(new Set(verifiedRefs.map((r) => r.paperId)));
			return {
				id: createId('syn'),
				projectId: params.projectId,
				topic: rel.topic,
				classification: rel.classification,
				reason: rel.reason,
				paperIds: paperSet,
				evidenceRefs: verifiedRefs,
				experimentalContextDiffs: rel.experimentalContextDiffs,
				createdAt
			};
		});

		await db.transaction('rw', [db.synthesisRelationships], async () => {
			await db.synthesisRelationships.where('projectId').equals(params.projectId).delete();
			if (relationships.length > 0) {
				await db.synthesisRelationships.bulkPut(relationships);
			}
		});

		const completedRun: AnalysisRunRecord = {
			...run,
			status: 'completed',
			usage: response.usage,
			completedAt: nowIso()
		};
		await db.analysisRuns.put(completedRun);
		return { relationships, run: completedRun };
	} catch (error) {
		const isCancelled = error instanceof DOMException && error.name === 'AbortError';
		await db.analysisRuns.put({
			...run,
			status: isCancelled ? 'cancelled' : 'failed',
			error: error instanceof Error ? error.message : 'Synthesis failed',
			completedAt: nowIso()
		});
		throw error;
	}
}

export async function discoverResearchGapsWithProvider(params: {
	projectId: string;
	providerManager: ProviderManager;
	providerId?: string;
	model?: string;
	signal?: AbortSignal;
	db?: LitFoundryDB;
}): Promise<{ gaps: ResearchGapRecord[]; run: AnalysisRunRecord }> {
	const db = params.db ?? getDatabase();
	const project = await db.projects.get(params.projectId);
	if (!project) throw new Error(`Project not found: ${params.projectId}`);

	const papers = await db.papers.where('projectId').equals(params.projectId).toArray();
	const paperIds = papers.map((p) => p.id);
	const profiles = paperIds.length
		? await db.paperProfiles.where('paperId').anyOf(paperIds).toArray()
		: [];
	if (profiles.length === 0) {
		throw new Error('Analyze at least one paper before discovering research gaps.');
	}

	const pages = await db.pages.where('paperId').anyOf(paperIds).toArray();
	const chunks = await db.chunks.where('paperId').anyOf(paperIds).toArray();

	const search = new LocalResearchSearchIndex();
	search.rebuild(papers, chunks);
	const retrieved = search.search('limitations future work challenge dataset gap', { limit: 12 });
	const selectedChunks: ChunkRecord[] = retrieved
		.map((r) => chunks.find((c) => c.id === r.chunkId))
		.filter((c): c is ChunkRecord => Boolean(c));

	const providerId = params.providerId ?? params.providerManager.activeProviderId;
	const model = params.model ?? params.providerManager.activeModelId;
	const run: AnalysisRunRecord = {
		id: createId('run'),
		projectId: params.projectId,
		paperId: null,
		provider: providerId,
		model: model || 'unselected',
		status: 'running',
		stage: 'gap_discovery',
		promptVersion: APP_CONFIG.schemas.promptVersion,
		schemaVersion: APP_CONFIG.schemas.gapDiscoveryVersion,
		retrievedChunkIds: selectedChunks.map((c) => c.id),
		error: null,
		createdAt: nowIso(),
		completedAt: null
	};
	await db.analysisRuns.put(run);

	try {
		const response = await params.providerManager.executeStructured({
			providerId,
			model,
			systemPrompt: GAP_DISCOVERY_SYSTEM_PROMPT,
			userPrompt: buildGapDiscoveryUserPrompt(
				project.researchQuestion,
				papers,
				profiles,
				selectedChunks
			),
			schema: rawGapDiscoveryOutputSchema,
			signal: params.signal
		});

		const ts = nowIso();
		const gaps: ResearchGapRecord[] = [];
		const gapEvidenceLinks: GapEvidenceRecord[] = [];
		const extraEvidenceToStore = [] as Array<{
			id: string;
			claimId: string;
			paperId: string;
			pageNumber: number;
			quote: string;
			startOffset: number | null;
			endOffset: number | null;
			verificationStatus: 'verified' | 'unverified' | 'rejected';
			verificationMessage: string;
		}>;

		for (const item of response.data.gaps) {
			const gapId = createId('gap');
			const supportingPaperIds = new Set<string>();
			const counterPaperIds = new Set<string>();

			for (const cit of item.supportingCitations) {
				const targetPaper = papers.find((p) => p.id === cit.paperId);
				const check = verifyQuoteAgainstPages(targetPaper, pages, cit.pageNumber, cit.quote);
				const evId = createId('ev');
				if (targetPaper) supportingPaperIds.add(targetPaper.id);
				extraEvidenceToStore.push({
					id: evId,
					claimId: gapId,
					paperId: cit.paperId,
					pageNumber: cit.pageNumber,
					quote: cit.quote,
					startOffset: check.startOffset ?? null,
					endOffset: check.endOffset ?? null,
					verificationStatus: check.status,
					verificationMessage: check.message
				});
				gapEvidenceLinks.push({
					id: createId('ge'),
					gapId,
					evidenceId: evId,
					relationshipType: 'supports'
				});
			}

			for (const cit of item.counterCitations) {
				const targetPaper = papers.find((p) => p.id === cit.paperId);
				const check = verifyQuoteAgainstPages(targetPaper, pages, cit.pageNumber, cit.quote);
				const evId = createId('ev');
				if (targetPaper) counterPaperIds.add(targetPaper.id);
				extraEvidenceToStore.push({
					id: evId,
					claimId: gapId,
					paperId: cit.paperId,
					pageNumber: cit.pageNumber,
					quote: cit.quote,
					startOffset: check.startOffset ?? null,
					endOffset: check.endOffset ?? null,
					verificationStatus: check.status,
					verificationMessage: check.message
				});
				gapEvidenceLinks.push({
					id: createId('ge'),
					gapId,
					evidenceId: evId,
					relationshipType: 'contradicts'
				});
			}

			gaps.push({
				id: gapId,
				projectId: params.projectId,
				title: item.title,
				description: item.description,
				whyItMatters: item.whyItMatters,
				category: item.category,
				origin: item.origin,
				evidenceStrength: item.evidenceStrength,
				status: 'needs_review',
				reasoning: item.reasoning,
				supportingPaperIds: Array.from(supportingPaperIds),
				counterEvidencePaperIds: Array.from(counterPaperIds),
				relevantLimitations: item.relevantLimitations,
				suggestedQuestions: item.suggestedQuestions,
				suggestedDirections: item.suggestedDirections,
				createdAt: ts,
				updatedAt: ts
			});
		}

		if (extraEvidenceToStore.length > 0) {
			await db.evidence.bulkPut(extraEvidenceToStore);
		}
		await saveGapsBundle(params.projectId, gaps, gapEvidenceLinks, db);
		await rebuildAndSaveProjectGraph(params.projectId, db);

		const completedRun: AnalysisRunRecord = {
			...run,
			status: 'completed',
			usage: response.usage,
			completedAt: nowIso()
		};
		await db.analysisRuns.put(completedRun);
		return { gaps, run: completedRun };
	} catch (error) {
		const isCancelled = error instanceof DOMException && error.name === 'AbortError';
		await db.analysisRuns.put({
			...run,
			status: isCancelled ? 'cancelled' : 'failed',
			error: error instanceof Error ? error.message : 'Gap discovery failed',
			completedAt: nowIso()
		});
		throw error;
	}
}

export async function rebuildAndSaveProjectGraph(
	projectId: string,
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	const papers = await db.papers.where('projectId').equals(projectId).toArray();
	const paperIds = papers.map((p) => p.id);
	const [profiles, gaps, questions, existingNodes, existingEdges] = await Promise.all([
		paperIds.length ? db.paperProfiles.where('paperId').anyOf(paperIds).toArray() : [],
		db.gaps.where('projectId').equals(projectId).toArray(),
		db.researchQuestions.where('projectId').equals(projectId).toArray(),
		db.graphNodes.where('projectId').equals(projectId).toArray(),
		db.graphEdges.where('projectId').equals(projectId).toArray()
	]);

	const { nodes, edges } = buildProjectEvidenceGraph({
		projectId,
		papers,
		profiles,
		gaps,
		questions,
		existingNodes,
		existingEdges
	});

	await saveGraphForProject(projectId, nodes, edges, db);
}
