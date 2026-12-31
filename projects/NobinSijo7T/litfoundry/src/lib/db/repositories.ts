import type { LitFoundryDB } from '$lib/db/database';
import { getDatabase } from '$lib/db/database';
import { runStorageWrite } from '$lib/db/storage-utils';
import { projectInputSchema } from '$lib/schemas/backup';
import type {
	AnalysisRunRecord,
	ChunkRecord,
	ClaimRecord,
	EvidenceRecord,
	GapEvidenceRecord,
	GraphEdgeRecord,
	GraphNodeRecord,
	NoteRecord,
	PageRecord,
	PaperProfileRecord,
	PaperRecord,
	ResearchGapRecord,
	ResearchProject,
	ResearchQuestionRecord,
	StoredFileRecord,
	SynthesisRelationship
} from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';

const FORBIDDEN_SETTING_KEYS = new Set(['apikey', 'cloudapikey', 'secret', 'token', 'password']);

export function assertSafeSettingKey(key: string): void {
	const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
	for (const forbidden of FORBIDDEN_SETTING_KEYS) {
		if (normalized.includes(forbidden)) {
			throw new Error(
				`Refusing to persist sensitive key "${key}" in IndexedDB settings. Cloud API keys remain in memory only.`
			);
		}
	}
}

export async function createProject(
	input: {
		title: string;
		description?: string;
		researchQuestion?: string;
		domain?: string;
		objectives?: string[];
		keywords?: string[];
		isSampleDemo?: boolean;
	},
	db: LitFoundryDB = getDatabase()
): Promise<ResearchProject> {
	const parsed = projectInputSchema.parse(input);
	const ts = nowIso();
	const project: ResearchProject = {
		id: createId('proj'),
		title: parsed.title,
		description: parsed.description,
		researchQuestion: parsed.researchQuestion,
		domain: parsed.domain,
		objectives: parsed.objectives,
		keywords: parsed.keywords,
		isSampleDemo: input.isSampleDemo ?? false,
		createdAt: ts,
		updatedAt: ts,
		archivedAt: null
	};
	await runStorageWrite(() => db.projects.add(project));
	return project;
}

export async function listProjects(
	options: { includeArchived?: boolean; query?: string } = {},
	db: LitFoundryDB = getDatabase()
): Promise<ResearchProject[]> {
	const all = await db.projects.orderBy('updatedAt').reverse().toArray();
	const q = options.query?.trim().toLowerCase() ?? '';
	return all.filter((proj) => {
		if (!options.includeArchived && proj.archivedAt !== null) return false;
		if (!q) return true;
		return (
			proj.title.toLowerCase().includes(q) ||
			proj.description.toLowerCase().includes(q) ||
			proj.domain.toLowerCase().includes(q) ||
			proj.researchQuestion.toLowerCase().includes(q) ||
			proj.keywords.some((k) => k.toLowerCase().includes(q))
		);
	});
}

export async function updateProject(
	id: string,
	patch: Partial<
		Pick<
			ResearchProject,
			'title' | 'description' | 'researchQuestion' | 'domain' | 'objectives' | 'keywords' | 'archivedAt'
		>
	>,
	db: LitFoundryDB = getDatabase()
): Promise<ResearchProject> {
	const existing = await db.projects.get(id);
	if (!existing) throw new Error(`Project not found: ${id}`);
	const updated: ResearchProject = {
		...existing,
		...patch,
		updatedAt: nowIso()
	};
	await runStorageWrite(() => db.projects.put(updated));
	return updated;
}

export async function duplicateProject(
	projectId: string,
	db: LitFoundryDB = getDatabase()
): Promise<ResearchProject> {
	const source = await db.projects.get(projectId);
	if (!source) throw new Error(`Project not found: ${projectId}`);
	return createProject(
		{
			title: `${source.title} (Copy)`,
			description: source.description,
			researchQuestion: source.researchQuestion,
			domain: source.domain,
			objectives: [...source.objectives],
			keywords: [...source.keywords]
		},
		db
	);
}

export async function deleteProjectCascade(
	projectId: string,
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	await db.transaction(
		'rw',
		[
			db.projects,
			db.papers,
			db.files,
			db.pages,
			db.chunks,
			db.paperProfiles,
			db.claims,
			db.evidence,
			db.gaps,
			db.gapEvidence,
			db.graphNodes,
			db.graphEdges,
			db.analysisRuns,
			db.notes,
			db.synthesisRelationships,
			db.researchQuestions
		],
		async () => {
			const papers = await db.papers.where('projectId').equals(projectId).toArray();
			const paperIds = papers.map((p) => p.id);
			if (paperIds.length > 0) {
				await db.files.where('paperId').anyOf(paperIds).delete();
				await db.pages.where('paperId').anyOf(paperIds).delete();
				await db.chunks.where('paperId').anyOf(paperIds).delete();
				await db.paperProfiles.where('paperId').anyOf(paperIds).delete();
				await db.claims.where('paperId').anyOf(paperIds).delete();
				await db.evidence.where('paperId').anyOf(paperIds).delete();
				await db.papers.where('projectId').equals(projectId).delete();
			}
			const gaps = await db.gaps.where('projectId').equals(projectId).toArray();
			const gapIds = gaps.map((g) => g.id);
			if (gapIds.length > 0) {
				await db.gapEvidence.where('gapId').anyOf(gapIds).delete();
			}
			await db.gaps.where('projectId').equals(projectId).delete();
			await db.graphNodes.where('projectId').equals(projectId).delete();
			await db.graphEdges.where('projectId').equals(projectId).delete();
			await db.analysisRuns.where('projectId').equals(projectId).delete();
			await db.notes.where('projectId').equals(projectId).delete();
			await db.synthesisRelationships.where('projectId').equals(projectId).delete();
			await db.researchQuestions.where('projectId').equals(projectId).delete();
			await db.projects.delete(projectId);
		}
	);
}

export async function deletePaperCascade(
	paperId: string,
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	await db.transaction(
		'rw',
		[
			db.papers,
			db.files,
			db.pages,
			db.chunks,
			db.paperProfiles,
			db.claims,
			db.evidence,
			db.notes,
			db.analysisRuns
		],
		async () => {
			await db.files.where('paperId').equals(paperId).delete();
			await db.pages.where('paperId').equals(paperId).delete();
			await db.chunks.where('paperId').equals(paperId).delete();
			await db.paperProfiles.where('paperId').equals(paperId).delete();
			await db.claims.where('paperId').equals(paperId).delete();
			await db.evidence.where('paperId').equals(paperId).delete();
			await db.notes.where('paperId').equals(paperId).delete();
			await db.analysisRuns.where('paperId').equals(paperId).delete();
			await db.papers.delete(paperId);
		}
	);
}

export async function savePaperIngestionBundle(
	bundle: {
		paper: PaperRecord;
		file?: StoredFileRecord;
		pages: PageRecord[];
		chunks: ChunkRecord[];
	},
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	await runStorageWrite(() =>
		db.transaction('rw', [db.papers, db.files, db.pages, db.chunks], async () => {
			await db.papers.put(bundle.paper);
			if (bundle.file) {
				await db.files.put(bundle.file);
			}
			await db.pages.where('paperId').equals(bundle.paper.id).delete();
			await db.chunks.where('paperId').equals(bundle.paper.id).delete();
			if (bundle.pages.length > 0) {
				await db.pages.bulkPut(bundle.pages);
			}
			if (bundle.chunks.length > 0) {
				await db.chunks.bulkPut(bundle.chunks);
			}
		})
	);
}

export async function savePaperAnalysisBundle(
	bundle: {
		profile: PaperProfileRecord;
		claims: ClaimRecord[];
		evidence: EvidenceRecord[];
	},
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	await runStorageWrite(() =>
		db.transaction('rw', [db.paperProfiles, db.claims, db.evidence], async () => {
			await db.paperProfiles.where('paperId').equals(bundle.profile.paperId).delete();
			await db.claims.where('paperId').equals(bundle.profile.paperId).delete();
			await db.evidence.where('paperId').equals(bundle.profile.paperId).delete();
			await db.paperProfiles.put(bundle.profile);
			if (bundle.claims.length > 0) {
				await db.claims.bulkPut(bundle.claims);
			}
			if (bundle.evidence.length > 0) {
				await db.evidence.bulkPut(bundle.evidence);
			}
		})
	);
}

export async function saveGapsBundle(
	projectId: string,
	gaps: ResearchGapRecord[],
	gapEvidence: GapEvidenceRecord[],
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	await runStorageWrite(() =>
		db.transaction('rw', [db.gaps, db.gapEvidence], async () => {
			const existingGaps = await db.gaps.where('projectId').equals(projectId).toArray();
			const existingIds = existingGaps.map((g) => g.id);
			if (existingIds.length > 0) {
				await db.gapEvidence.where('gapId').anyOf(existingIds).delete();
			}
			await db.gaps.where('projectId').equals(projectId).delete();
			if (gaps.length > 0) await db.gaps.bulkPut(gaps);
			if (gapEvidence.length > 0) await db.gapEvidence.bulkPut(gapEvidence);
		})
	);
}

export async function saveGraphForProject(
	projectId: string,
	nodes: GraphNodeRecord[],
	edges: GraphEdgeRecord[],
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	await runStorageWrite(() =>
		db.transaction('rw', [db.graphNodes, db.graphEdges], async () => {
			await db.graphNodes.where('projectId').equals(projectId).delete();
			await db.graphEdges.where('projectId').equals(projectId).delete();
			if (nodes.length > 0) await db.graphNodes.bulkPut(nodes);
			if (edges.length > 0) await db.graphEdges.bulkPut(edges);
		})
	);
}

export async function setSafeSetting<T>(
	key: string,
	value: T,
	db: LitFoundryDB = getDatabase()
): Promise<void> {
	assertSafeSettingKey(key);
	await runStorageWrite(() => db.settings.put({ key, value }));
}

export async function getSafeSetting<T>(
	key: string,
	fallback: T,
	db: LitFoundryDB = getDatabase()
): Promise<T> {
	const rec = await db.settings.get(key);
	return rec ? (rec.value as T) : fallback;
}

export async function deleteAllLocalData(db: LitFoundryDB = getDatabase()): Promise<void> {
	await db.transaction(
		'rw',
		[
			db.projects,
			db.papers,
			db.files,
			db.pages,
			db.chunks,
			db.paperProfiles,
			db.claims,
			db.evidence,
			db.gaps,
			db.gapEvidence,
			db.graphNodes,
			db.graphEdges,
			db.analysisRuns,
			db.notes,
			db.settings,
			db.synthesisRelationships,
			db.researchQuestions
		],
		async () => {
			await Promise.all(db.tables.map((t) => t.clear()));
		}
	);
}

export async function listProjectOverviewData(
	projectId: string,
	db: LitFoundryDB = getDatabase()
): Promise<{
	project: ResearchProject | undefined;
	papers: PaperRecord[];
	profiles: PaperProfileRecord[];
	claims: ClaimRecord[];
	evidence: EvidenceRecord[];
	gaps: ResearchGapRecord[];
	notes: NoteRecord[];
	runs: AnalysisRunRecord[];
	synthesis: SynthesisRelationship[];
	questions: ResearchQuestionRecord[];
}> {
	const project = await db.projects.get(projectId);
	const papers = await db.papers.where('projectId').equals(projectId).toArray();
	const paperIds = papers.map((p) => p.id);
	const [profiles, claims, evidence, gaps, notes, runs, synthesis, questions] = await Promise.all([
		paperIds.length ? db.paperProfiles.where('paperId').anyOf(paperIds).toArray() : [],
		paperIds.length ? db.claims.where('paperId').anyOf(paperIds).toArray() : [],
		paperIds.length ? db.evidence.where('paperId').anyOf(paperIds).toArray() : [],
		db.gaps.where('projectId').equals(projectId).toArray(),
		db.notes.where('projectId').equals(projectId).toArray(),
		db.analysisRuns.where('projectId').equals(projectId).reverse().sortBy('createdAt'),
		db.synthesisRelationships.where('projectId').equals(projectId).toArray(),
		db.researchQuestions.where('projectId').equals(projectId).toArray()
	]);
	return { project, papers, profiles, claims, evidence, gaps, notes, runs, synthesis, questions };
}
