import { z } from 'zod';

export const verificationStatusSchema = z.enum(['verified', 'unverified', 'rejected']);

export const fieldSupportStatusSchema = z.enum([
	'supported',
	'partially_supported',
	'not_reported',
	'needs_review'
]);

export const rawEvidenceQuoteSchema = z.object({
	pageNumber: z.number().int().min(1),
	quote: z.string().min(1).max(1500)
});

export function createRawExtractedFieldSchema<T extends z.ZodTypeAny>(valueSchema: T) {
	return z.object({
		value: valueSchema.nullable(),
		evidence: z.array(rawEvidenceQuoteSchema).default([]),
		status: fieldSupportStatusSchema.default('not_reported')
	});
}

/**
 * Models sometimes collapse a one-item list into a scalar string. Normalize
 * that narrow shape mismatch before strict validation; all persisted values
 * remain arrays, and empty strings are still rejected by the item schema.
 */
function createRawExtractedListFieldSchema() {
	return createRawExtractedFieldSchema(
		z.preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(z.string()))
	);
}

export const rawPaperAnalysisOutputSchema = z.object({
	objective: createRawExtractedFieldSchema(z.string()),
	problemStatement: createRawExtractedFieldSchema(z.string()),
	researchQuestions: createRawExtractedListFieldSchema(),
	hypothesis: createRawExtractedFieldSchema(z.string()),
	methodology: createRawExtractedFieldSchema(z.string()),
	models: createRawExtractedListFieldSchema(),
	datasets: createRawExtractedListFieldSchema(),
	datasetSize: createRawExtractedFieldSchema(z.string()),
	studyPopulation: createRawExtractedFieldSchema(z.string()),
	evaluationMetrics: createRawExtractedListFieldSchema(),
	baselines: createRawExtractedListFieldSchema(),
	quantitativeResults: createRawExtractedListFieldSchema(),
	qualitativeFindings: createRawExtractedListFieldSchema(),
	limitations: createRawExtractedListFieldSchema(),
	futureWork: createRawExtractedListFieldSchema(),
	contributions: createRawExtractedListFieldSchema(),
	reproducibility: createRawExtractedFieldSchema(z.string())
});

export type RawPaperAnalysisOutput = z.infer<typeof rawPaperAnalysisOutputSchema>;

export const synthesisRelationshipClassificationSchema = z.enum([
	'agreement',
	'contradiction',
	'partial_agreement',
	'methodological_difference',
	'different_experimental_setting',
	'inconclusive'
]);

export const rawSynthesisOutputSchema = z.object({
	relationships: z
		.array(
			z.object({
				topic: z.string().min(1),
				classification: synthesisRelationshipClassificationSchema,
				reason: z.string().min(1),
				experimentalContextDiffs: z.array(z.string()).default([]),
				citations: z
					.array(
						z.object({
							paperId: z.string().min(1),
							pageNumber: z.number().int().min(1),
							quote: z.string().min(1)
						})
					)
					.default([])
			})
		)
		.default([])
});

export type RawSynthesisOutput = z.infer<typeof rawSynthesisOutputSchema>;

export const gapCategorySchema = z.enum([
	'dataset',
	'methodological',
	'population',
	'evaluation',
	'reproducibility',
	'application_domain',
	'temporal',
	'contradictory_evidence',
	'underexplored_combination',
	'author_future_work'
]);

export const rawGapDiscoveryOutputSchema = z.object({
	gaps: z
		.array(
			z.object({
				title: z.string().min(1),
				description: z.string().min(1),
				whyItMatters: z.string().min(1),
				category: gapCategorySchema,
				origin: z.enum(['author_stated', 'collection_inferred', 'ai_suggested']),
				evidenceStrength: z.enum(['strong', 'moderate', 'preliminary', 'insufficient']),
				reasoning: z.string().min(1),
				supportingCitations: z
					.array(
						z.object({
							paperId: z.string().min(1),
							pageNumber: z.number().int().min(1),
							quote: z.string().min(1)
						})
					)
					.default([]),
				counterCitations: z
					.array(
						z.object({
							paperId: z.string().min(1),
							pageNumber: z.number().int().min(1),
							quote: z.string().min(1)
						})
					)
					.default([]),
				relevantLimitations: z.array(z.string()).default([]),
				suggestedQuestions: z.array(z.string()).default([]),
				suggestedDirections: z.array(z.string()).default([])
			})
		)
		.default([])
});

export type RawGapDiscoveryOutput = z.infer<typeof rawGapDiscoveryOutputSchema>;

export const rawObjectivesAndQuestionsOutputSchema = z.object({
	objectives: z
		.array(
			z.object({
				objective: z.string().min(1),
				rationale: z.string().default(''),
				linkedPaperIds: z.array(z.string()).default([]),
				linkedGapTitles: z.array(z.string()).default([])
			})
		)
		.default([]),
	questions: z
		.array(
			z.object({
				question: z.string().min(1),
				rationale: z.string().default(''),
				linkedPaperIds: z.array(z.string()).default([]),
				linkedGapTitles: z.array(z.string()).default([])
			})
		)
		.default([])
});

export type RawObjectivesAndQuestionsOutput = z.infer<
	typeof rawObjectivesAndQuestionsOutputSchema
>;
