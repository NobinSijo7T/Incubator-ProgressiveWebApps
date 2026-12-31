export type ThemeMode = 'light' | 'dark' | 'system';

export type WorkspaceTab =
	| 'overview'
	| 'library'
	| 'reader'
	| 'analysis'
	| 'compare'
	| 'evidence'
	| 'gaps'
	| 'research-studio'
	| 'questions'
	| 'export'
	| 'settings';

export type PaperImportStatus =
	| 'pending'
	| 'extracting'
	| 'ready'
	| 'scanned_warning'
	| 'error';

export type MetadataReviewStatus = 'unreviewed' | 'extracted' | 'doi_verified' | 'user_verified';

export type VerificationStatus = 'verified' | 'unverified' | 'rejected';

export type FieldSupportStatus =
	| 'supported'
	| 'partially_supported'
	| 'not_reported'
	| 'needs_review';

export type GapCategory =
	| 'dataset'
	| 'methodological'
	| 'population'
	| 'evaluation'
	| 'reproducibility'
	| 'application_domain'
	| 'temporal'
	| 'contradictory_evidence'
	| 'underexplored_combination'
	| 'author_future_work';

export type GapReviewStatus =
	| 'new'
	| 'needs_review'
	| 'accepted'
	| 'rejected'
	| 'saved_for_later';

export type GapEvidenceStrength = 'strong' | 'moderate' | 'preliminary' | 'insufficient';

export type GapOrigin = 'author_stated' | 'collection_inferred' | 'ai_suggested' | 'user_verified';

export type RelationshipClassification =
	| 'agreement'
	| 'contradiction'
	| 'partial_agreement'
	| 'methodological_difference'
	| 'different_experimental_setting'
	| 'inconclusive';

export type GraphNodeType =
	| 'paper'
	| 'claim'
	| 'methodology'
	| 'dataset'
	| 'finding'
	| 'limitation'
	| 'gap'
	| 'question';

export type GraphRelationshipType =
	| 'uses'
	| 'reports'
	| 'supports'
	| 'contradicts'
	| 'extends'
	| 'evaluates'
	| 'shares_dataset'
	| 'suggests'
	| 'related_to';

export interface ResearchProject {
	id: string;
	title: string;
	description: string;
	researchQuestion: string;
	domain: string;
	objectives: string[];
	keywords: string[];
	isSampleDemo?: boolean;
	createdAt: string;
	updatedAt: string;
	archivedAt: string | null;
}

export interface PaperRecord {
	id: string;
	projectId: string;
	title: string;
	authors: string[];
	year: number | null;
	doi: string | null;
	abstract: string | null;
	journal: string | null;
	venue: string | null;
	keywords: string[];
	references: string[];
	pageCount: number;
	fileId: string | null;
	fileName: string | null;
	fileSize: number | null;
	checksum: string | null;
	importStatus: PaperImportStatus;
	importError: string | null;
	metadataStatus: MetadataReviewStatus;
	metadataSource: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface StoredFileRecord {
	id: string;
	paperId: string;
	filename: string;
	blob: Blob;
	mimeType: string;
	size: number;
	checksum: string;
	createdAt: string;
}

export interface PageRecord {
	id: string;
	paperId: string;
	pageNumber: number; // 1-based physical PDF page number
	text: string;
	charCount: number;
	startOffset: number;
	endOffset: number;
	sectionHeading: string | null;
	extractionStatus: 'extracted' | 'low_text' | 'failed';
	extractedAt: string;
}

export interface ChunkRecord {
	id: string;
	paperId: string;
	pageNumber: number; // 1-based PDF page number
	section: string | null;
	text: string;
	tokenEstimate: number;
	startOffset: number;
	endOffset: number;
	chunkIndex: number;
}

export interface EvidenceReference {
	id: string;
	paperId: string;
	pageNumber: number;
	quote: string;
	startOffset?: number;
	endOffset?: number;
	verificationStatus: VerificationStatus;
	verificationMessage?: string;
}

export interface ExtractedField<T> {
	value: T | null;
	evidence: EvidenceReference[];
	status: FieldSupportStatus;
}

export interface PaperAnalysis {
	id: string;
	paperId: string;
	objective: ExtractedField<string>;
	problemStatement: ExtractedField<string>;
	researchQuestions: ExtractedField<string[]>;
	hypothesis: ExtractedField<string>;
	methodology: ExtractedField<string>;
	models: ExtractedField<string[]>;
	datasets: ExtractedField<string[]>;
	datasetSize: ExtractedField<string>;
	studyPopulation: ExtractedField<string>;
	evaluationMetrics: ExtractedField<string[]>;
	baselines: ExtractedField<string[]>;
	quantitativeResults: ExtractedField<string[]>;
	qualitativeFindings: ExtractedField<string[]>;
	limitations: ExtractedField<string[]>;
	futureWork: ExtractedField<string[]>;
	contributions: ExtractedField<string[]>;
	reproducibility: ExtractedField<string>;
	createdAt: string;
	promptVersion: string;
	schemaVersion: string;
}

export interface PaperProfileRecord {
	id: string;
	paperId: string;
	analysisJSON: PaperAnalysis;
	schemaVersion: string;
	promptVersion: string;
	model: string;
	provider: string;
	createdAt: string;
}

export interface ClaimRecord {
	id: string;
	paperId: string;
	category: string;
	statement: string;
	status: FieldSupportStatus;
	createdAt: string;
}

export interface EvidenceRecord {
	id: string;
	claimId: string;
	paperId: string;
	pageNumber: number;
	quote: string;
	startOffset: number | null;
	endOffset: number | null;
	verificationStatus: VerificationStatus;
	verificationMessage: string;
}

export interface ResearchGapRecord {
	id: string;
	projectId: string;
	title: string;
	description: string;
	whyItMatters: string;
	category: GapCategory;
	origin: GapOrigin;
	evidenceStrength: GapEvidenceStrength;
	status: GapReviewStatus;
	reasoning: string;
	supportingPaperIds: string[];
	counterEvidencePaperIds: string[];
	relevantLimitations: string[];
	suggestedQuestions: string[];
	suggestedDirections: string[];
	createdAt: string;
	updatedAt: string;
}

export interface GapEvidenceRecord {
	id: string;
	gapId: string;
	evidenceId: string;
	relationshipType: 'supports' | 'contradicts' | 'limitation' | 'future_work';
}

export interface GraphNodeRecord {
	id: string;
	projectId: string;
	type: GraphNodeType;
	entityId: string;
	label: string;
	position: { x: number; y: number };
	metadata: Record<string, string | number | boolean | null>;
}

export interface GraphEdgeRecord {
	id: string;
	projectId: string;
	sourceNodeId: string;
	targetNodeId: string;
	relationshipType: GraphRelationshipType;
	evidenceIds: string[];
	createdBy: 'system' | 'user';
	note?: string;
}

export interface AnalysisRunRecord {
	id: string;
	projectId: string;
	paperId: string | null;
	provider: string;
	model: string;
	status: 'running' | 'completed' | 'failed' | 'cancelled';
	stage: 'paper_analysis' | 'synthesis' | 'gap_discovery';
	promptVersion: string;
	schemaVersion: string;
	retrievedChunkIds?: string[];
	usage?: {
		promptTokens?: number;
		completionTokens?: number;
		totalTokens?: number;
	};
	error: string | null;
	createdAt: string;
	completedAt: string | null;
}

export interface NoteRecord {
	id: string;
	projectId: string;
	paperId: string | null;
	pageNumber: number | null;
	title: string;
	content: string;
	linkedEvidenceIds: string[];
	createdAt: string;
	updatedAt: string;
}

export interface SettingRecord {
	key: string;
	value: unknown;
}

export interface SynthesisRelationship {
	id: string;
	projectId: string;
	topic: string;
	classification: RelationshipClassification;
	reason: string;
	paperIds: string[];
	evidenceRefs: Array<{
		paperId: string;
		pageNumber: number;
		quote: string;
		verificationStatus: VerificationStatus;
	}>;
	experimentalContextDiffs: string[];
	createdAt: string;
}

export interface ResearchQuestionRecord {
	id: string;
	projectId: string;
	question: string;
	rationale: string;
	linkedGapIds: string[];
	linkedPaperIds: string[];
	linkedEvidenceIds: string[];
	status: 'draft' | 'shortlisted' | 'approved' | 'archived';
	createdAt: string;
	updatedAt: string;
}
