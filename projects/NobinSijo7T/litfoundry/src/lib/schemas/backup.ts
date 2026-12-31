import { z } from 'zod';
import { APP_CONFIG } from '$lib/config/app-config';

export const projectInputSchema = z.object({
	title: z.string().trim().min(2, 'Project title must be at least 2 characters.').max(180),
	description: z.string().trim().max(2000).default(''),
	researchQuestion: z.string().trim().max(600).default(''),
	domain: z.string().trim().max(160).default(''),
	objectives: z.array(z.string().trim().min(1)).default([]),
	keywords: z.array(z.string().trim().min(1)).default([])
});

export const evidenceRefSchema = z.object({
	id: z.string().min(1),
	paperId: z.string().min(1),
	pageNumber: z.number().int().min(1),
	quote: z.string(),
	startOffset: z.number().int().nonnegative().optional(),
	endOffset: z.number().int().nonnegative().optional(),
	verificationStatus: z.enum(['verified', 'unverified', 'rejected']),
	verificationMessage: z.string().optional()
});

const backupProjectSchema = z.object({
	id: z.string().min(1),
	title: z.string().min(1),
	description: z.string(),
	researchQuestion: z.string(),
	domain: z.string(),
	objectives: z.array(z.string()),
	keywords: z.array(z.string()),
	isSampleDemo: z.boolean().optional(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullable()
});

const backupPaperSchema = z.object({
	id: z.string().min(1),
	projectId: z.string().min(1),
	title: z.string().min(1),
	authors: z.array(z.string()),
	year: z.number().int().nullable(),
	doi: z.string().nullable(),
	abstract: z.string().nullable(),
	journal: z.string().nullable(),
	venue: z.string().nullable(),
	keywords: z.array(z.string()),
	references: z.array(z.string()),
	pageCount: z.number().int().nonnegative(),
	fileId: z.string().nullable(),
	fileName: z.string().nullable(),
	fileSize: z.number().int().nonnegative().nullable(),
	checksum: z.string().nullable(),
	importStatus: z.enum(['pending', 'extracting', 'ready', 'scanned_warning', 'error']),
	importError: z.string().nullable(),
	metadataStatus: z.enum(['unreviewed', 'extracted', 'doi_verified', 'user_verified']),
	metadataSource: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string()
});

export const projectBackupSchema = z.object({
	format: z.literal('litfoundry-project-backup'),
	schemaVersion: z.string().min(1),
	exportedAt: z.string().min(1),
	includesPdfFiles: z.boolean(),
	project: backupProjectSchema,
	papers: z.array(backupPaperSchema),
	pages: z.array(
		z.object({
			id: z.string(),
			paperId: z.string(),
			pageNumber: z.number().int().min(1),
			text: z.string(),
			charCount: z.number().int().nonnegative(),
			startOffset: z.number().int().nonnegative(),
			endOffset: z.number().int().nonnegative(),
			sectionHeading: z.string().nullable(),
			extractionStatus: z.enum(['extracted', 'low_text', 'failed']),
			extractedAt: z.string()
		})
	),
	chunks: z.array(
		z.object({
			id: z.string(),
			paperId: z.string(),
			pageNumber: z.number().int().min(1),
			section: z.string().nullable(),
			text: z.string(),
			tokenEstimate: z.number().int().nonnegative(),
			startOffset: z.number().int().nonnegative(),
			endOffset: z.number().int().nonnegative(),
			chunkIndex: z.number().int().nonnegative()
		})
	),
	paperProfiles: z.array(
		z.object({
			id: z.string(),
			paperId: z.string(),
			analysisJSON: z.record(z.string(), z.unknown()),
			schemaVersion: z.string(),
			promptVersion: z.string(),
			model: z.string(),
			provider: z.string(),
			createdAt: z.string()
		})
	),
	claims: z.array(
		z.object({
			id: z.string(),
			paperId: z.string(),
			category: z.string(),
			statement: z.string(),
			status: z.enum(['supported', 'partially_supported', 'not_reported', 'needs_review']),
			createdAt: z.string()
		})
	),
	evidence: z.array(
		z.object({
			id: z.string(),
			claimId: z.string(),
			paperId: z.string(),
			pageNumber: z.number().int().min(1),
			quote: z.string(),
			startOffset: z.number().int().nullable(),
			endOffset: z.number().int().nullable(),
			verificationStatus: z.enum(['verified', 'unverified', 'rejected']),
			verificationMessage: z.string()
		})
	),
	gaps: z.array(
		z.object({
			id: z.string(),
			projectId: z.string(),
			title: z.string(),
			description: z.string(),
			whyItMatters: z.string(),
			category: z.string(),
			origin: z.enum(['author_stated', 'collection_inferred', 'ai_suggested', 'user_verified']),
			evidenceStrength: z.enum(['strong', 'moderate', 'preliminary', 'insufficient']),
			status: z.enum(['new', 'needs_review', 'accepted', 'rejected', 'saved_for_later']),
			reasoning: z.string(),
			supportingPaperIds: z.array(z.string()),
			counterEvidencePaperIds: z.array(z.string()),
			relevantLimitations: z.array(z.string()),
			suggestedQuestions: z.array(z.string()),
			suggestedDirections: z.array(z.string()),
			createdAt: z.string(),
			updatedAt: z.string()
		})
	),
	gapEvidence: z.array(
		z.object({
			id: z.string(),
			gapId: z.string(),
			evidenceId: z.string(),
			relationshipType: z.enum(['supports', 'contradicts', 'limitation', 'future_work'])
		})
	),
	graphNodes: z.array(
		z.object({
			id: z.string(),
			projectId: z.string(),
			type: z.string(),
			entityId: z.string(),
			label: z.string(),
			position: z.object({ x: z.number(), y: z.number() }),
			metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
		})
	),
	graphEdges: z.array(
		z.object({
			id: z.string(),
			projectId: z.string(),
			sourceNodeId: z.string(),
			targetNodeId: z.string(),
			relationshipType: z.string(),
			evidenceIds: z.array(z.string()),
			createdBy: z.enum(['system', 'user']),
			note: z.string().optional()
		})
	),
	notes: z.array(
		z.object({
			id: z.string(),
			projectId: z.string(),
			paperId: z.string().nullable(),
			pageNumber: z.number().int().nullable(),
			title: z.string(),
			content: z.string(),
			linkedEvidenceIds: z.array(z.string()),
			createdAt: z.string(),
			updatedAt: z.string()
		})
	),
	synthesisRelationships: z
		.array(
			z.object({
				id: z.string(),
				projectId: z.string(),
				topic: z.string(),
				classification: z.string(),
				reason: z.string(),
				paperIds: z.array(z.string()),
				evidenceRefs: z.array(
					z.object({
						paperId: z.string(),
						pageNumber: z.number().int().min(1),
						quote: z.string(),
						verificationStatus: z.enum(['verified', 'unverified', 'rejected'])
					})
				),
				experimentalContextDiffs: z.array(z.string()),
				createdAt: z.string()
			})
		)
		.optional()
		.default([]),
	researchQuestions: z
		.array(
			z.object({
				id: z.string(),
				projectId: z.string(),
				question: z.string(),
				rationale: z.string(),
				linkedGapIds: z.array(z.string()),
				linkedPaperIds: z.array(z.string()),
				linkedEvidenceIds: z.array(z.string()),
				status: z.enum(['draft', 'shortlisted', 'approved', 'archived']),
				createdAt: z.string(),
				updatedAt: z.string()
			})
		)
		.optional()
		.default([])
});

export type ProjectBackupPayload = z.infer<typeof projectBackupSchema>;

export function isSupportedBackupVersion(version: string): boolean {
	return version === APP_CONFIG.schemas.backupVersion;
}
