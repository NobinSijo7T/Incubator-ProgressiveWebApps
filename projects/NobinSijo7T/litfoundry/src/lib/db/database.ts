import Dexie, { type Table } from 'dexie';
import { APP_CONFIG } from '$lib/config/app-config';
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
	SettingRecord,
	StoredFileRecord,
	SynthesisRelationship
} from '$lib/types/domain';

export class LitFoundryDB extends Dexie {
	projects!: Table<ResearchProject, string>;
	papers!: Table<PaperRecord, string>;
	files!: Table<StoredFileRecord, string>;
	pages!: Table<PageRecord, string>;
	chunks!: Table<ChunkRecord, string>;
	paperProfiles!: Table<PaperProfileRecord, string>;
	claims!: Table<ClaimRecord, string>;
	evidence!: Table<EvidenceRecord, string>;
	gaps!: Table<ResearchGapRecord, string>;
	gapEvidence!: Table<GapEvidenceRecord, string>;
	graphNodes!: Table<GraphNodeRecord, string>;
	graphEdges!: Table<GraphEdgeRecord, string>;
	analysisRuns!: Table<AnalysisRunRecord, string>;
	notes!: Table<NoteRecord, string>;
	settings!: Table<SettingRecord, string>;
	synthesisRelationships!: Table<SynthesisRelationship, string>;
	researchQuestions!: Table<ResearchQuestionRecord, string>;

	constructor(dbName: string = APP_CONFIG.database.name) {
		super(dbName);

		this.version(1).stores({
			projects: 'id, title, domain, createdAt, updatedAt, archivedAt',
			papers: 'id, projectId, title, year, doi, checksum, importStatus, createdAt, updatedAt',
			files: 'id, paperId, checksum, createdAt',
			pages: 'id, paperId, pageNumber, [paperId+pageNumber], extractionStatus',
			chunks: 'id, paperId, pageNumber, chunkIndex, [paperId+pageNumber]',
			paperProfiles: 'id, paperId, schemaVersion, createdAt',
			claims: 'id, paperId, category, status, createdAt',
			evidence: 'id, claimId, paperId, pageNumber, verificationStatus',
			gaps: 'id, projectId, category, status, createdAt, updatedAt',
			gapEvidence: 'id, gapId, evidenceId, relationshipType',
			graphNodes: 'id, projectId, type, entityId',
			graphEdges: 'id, projectId, sourceNodeId, targetNodeId, relationshipType, createdBy',
			analysisRuns: 'id, projectId, paperId, status, stage, createdAt',
			notes: 'id, projectId, paperId, pageNumber, createdAt, updatedAt',
			settings: 'key'
		});

		this.version(2)
			.stores({
				projects: 'id, title, domain, createdAt, updatedAt, archivedAt',
				papers: 'id, projectId, title, year, doi, checksum, importStatus, createdAt, updatedAt',
				files: 'id, paperId, checksum, createdAt',
				pages: 'id, paperId, pageNumber, [paperId+pageNumber], extractionStatus',
				chunks: 'id, paperId, pageNumber, chunkIndex, [paperId+pageNumber]',
				paperProfiles: 'id, paperId, schemaVersion, createdAt',
				claims: 'id, paperId, category, status, createdAt',
				evidence: 'id, claimId, paperId, pageNumber, verificationStatus',
				gaps: 'id, projectId, category, status, createdAt, updatedAt',
				gapEvidence: 'id, gapId, evidenceId, relationshipType',
				graphNodes: 'id, projectId, type, entityId',
				graphEdges: 'id, projectId, sourceNodeId, targetNodeId, relationshipType, createdBy',
				analysisRuns: 'id, projectId, paperId, status, stage, createdAt',
				notes: 'id, projectId, paperId, pageNumber, createdAt, updatedAt',
				settings: 'key',
				synthesisRelationships: 'id, projectId, classification, createdAt',
				researchQuestions: 'id, projectId, status, createdAt, updatedAt'
			})
			.upgrade(async (tx) => {
				// Ensure older v1 project records have objectives array normalized
				await tx
					.table('projects')
					.toCollection()
					.modify((proj: Partial<ResearchProject>) => {
						if (!Array.isArray(proj.objectives)) {
							proj.objectives = [];
						}
						if (!Array.isArray(proj.keywords)) {
							proj.keywords = [];
						}
					});
			});
	}
}

let dbInstance: LitFoundryDB | null = null;

export function getDatabase(dbName?: string): LitFoundryDB {
	if (dbName) {
		return new LitFoundryDB(dbName);
	}
	if (!dbInstance) {
		dbInstance = new LitFoundryDB();
	}
	return dbInstance;
}

export function resetDatabaseInstance(): void {
	if (dbInstance) {
		dbInstance.close();
		dbInstance = null;
	}
}
