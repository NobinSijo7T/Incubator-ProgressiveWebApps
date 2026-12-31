import type { RawPaperAnalysisOutput } from '$lib/schemas/analysis';
import type {
	ClaimRecord,
	EvidenceRecord,
	EvidenceReference,
	ExtractedField,
	PageRecord,
	PaperAnalysis,
	PaperRecord,
	VerificationStatus
} from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';
import { normalizeForVerification } from '$lib/utils/text';

export interface VerificationResult {
	status: VerificationStatus;
	message: string;
	startOffset?: number;
	endOffset?: number;
}

const MIN_VERIFIABLE_QUOTE_LENGTH = 8;

/**
 * Independently verify an AI-generated quote against the stored extracted text of the referenced PDF page.
 * - Never trusts invented or out-of-range page numbers.
 * - Never marks approximate/semantic similarity as verified.
 * - Normalizes Unicode whitespace, line breaks, and soft hyphens before exact substring checking.
 */
export function verifyQuoteAgainstPages(
	paper: PaperRecord | undefined,
	pages: PageRecord[],
	pageNumber: number,
	quote: string
): VerificationResult {
	if (!paper) {
		return {
			status: 'rejected',
			message: 'Referenced paper does not exist in this project.'
		};
	}

	if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > paper.pageCount) {
		return {
			status: 'rejected',
			message: `Rejected: PDF page ${pageNumber} is outside valid page range (1–${paper.pageCount}).`
		};
	}

	const page = pages.find((p) => p.paperId === paper.id && p.pageNumber === pageNumber);
	if (!page) {
		return {
			status: 'rejected',
			message: `Rejected: No extracted text exists for PDF page ${pageNumber}.`
		};
	}

	const normQuote = normalizeForVerification(quote);
	if (normQuote.length < MIN_VERIFIABLE_QUOTE_LENGTH) {
		return {
			status: 'unverified',
			message: `Quote is too short (${normQuote.length} chars) for reliable verbatim verification.`
		};
	}

	const normPageText = normalizeForVerification(page.text);
	if (!normPageText) {
		return {
			status: 'unverified',
			message: `PDF page ${pageNumber} has no extractable text to verify against.`
		};
	}

	const exactIndex = normPageText.indexOf(normQuote);
	if (exactIndex !== -1) {
		return {
			status: 'verified',
			message: `Verified verbatim match on PDF page ${pageNumber}.`,
			startOffset: exactIndex,
			endOffset: exactIndex + normQuote.length
		};
	}

	// Case-insensitive exact normalized match is still exact text, just case-folded
	const lowerIndex = normPageText.toLowerCase().indexOf(normQuote.toLowerCase());
	if (lowerIndex !== -1) {
		return {
			status: 'verified',
			message: `Verified case-normalized verbatim match on PDF page ${pageNumber}.`,
			startOffset: lowerIndex,
			endOffset: lowerIndex + normQuote.length
		};
	}

	return {
		status: 'unverified',
		message: `Unverified: Quote was not found verbatim on PDF page ${pageNumber}. Inspect the original page.`
	};
}

function verifyExtractedField<T>(
	paper: PaperRecord,
	pages: PageRecord[],
	rawField: {
		value: T | null;
		evidence: Array<{ pageNumber: number; quote: string }>;
		status: ExtractedField<T>['status'];
	}
): ExtractedField<T> {
	const verifiedEvidence: EvidenceReference[] = rawField.evidence.map((ev) => {
		const check = verifyQuoteAgainstPages(paper, pages, ev.pageNumber, ev.quote);
		return {
			id: createId('ev'),
			paperId: paper.id,
			pageNumber: ev.pageNumber,
			quote: ev.quote,
			startOffset: check.startOffset,
			endOffset: check.endOffset,
			verificationStatus: check.status,
			verificationMessage: check.message
		};
	});

	let status: ExtractedField<T>['status'];
	const hasValue =
		rawField.value !== null &&
		!(Array.isArray(rawField.value) && rawField.value.length === 0) &&
		!(typeof rawField.value === 'string' && rawField.value.trim() === '');

	if (!hasValue) {
		status = 'not_reported';
	} else if (verifiedEvidence.length === 0) {
		status = 'needs_review';
	} else if (verifiedEvidence.every((e) => e.verificationStatus === 'verified')) {
		status = 'supported';
	} else if (verifiedEvidence.some((e) => e.verificationStatus === 'verified')) {
		status = 'partially_supported';
	} else {
		status = 'needs_review';
	}

	return {
		value: hasValue ? rawField.value : null,
		evidence: verifiedEvidence,
		status
	};
}

export function buildVerifiedPaperAnalysis(params: {
	paper: PaperRecord;
	pages: PageRecord[];
	rawOutput: RawPaperAnalysisOutput;
	promptVersion: string;
	schemaVersion: string;
}): {
	analysis: PaperAnalysis;
	claims: ClaimRecord[];
	evidenceRecords: EvidenceRecord[];
} {
	const { paper, pages, rawOutput, promptVersion, schemaVersion } = params;
	const createdAt = nowIso();

	const analysis: PaperAnalysis = {
		id: createId('ana'),
		paperId: paper.id,
		objective: verifyExtractedField(paper, pages, rawOutput.objective),
		problemStatement: verifyExtractedField(paper, pages, rawOutput.problemStatement),
		researchQuestions: verifyExtractedField(paper, pages, rawOutput.researchQuestions),
		hypothesis: verifyExtractedField(paper, pages, rawOutput.hypothesis),
		methodology: verifyExtractedField(paper, pages, rawOutput.methodology),
		models: verifyExtractedField(paper, pages, rawOutput.models),
		datasets: verifyExtractedField(paper, pages, rawOutput.datasets),
		datasetSize: verifyExtractedField(paper, pages, rawOutput.datasetSize),
		studyPopulation: verifyExtractedField(paper, pages, rawOutput.studyPopulation),
		evaluationMetrics: verifyExtractedField(paper, pages, rawOutput.evaluationMetrics),
		baselines: verifyExtractedField(paper, pages, rawOutput.baselines),
		quantitativeResults: verifyExtractedField(paper, pages, rawOutput.quantitativeResults),
		qualitativeFindings: verifyExtractedField(paper, pages, rawOutput.qualitativeFindings),
		limitations: verifyExtractedField(paper, pages, rawOutput.limitations),
		futureWork: verifyExtractedField(paper, pages, rawOutput.futureWork),
		contributions: verifyExtractedField(paper, pages, rawOutput.contributions),
		reproducibility: verifyExtractedField(paper, pages, rawOutput.reproducibility),
		createdAt,
		promptVersion,
		schemaVersion
	};

	const claims: ClaimRecord[] = [];
	const evidenceRecords: EvidenceRecord[] = [];

	const fieldEntries: Array<[string, ExtractedField<string | string[]>]> = [
		['objective', analysis.objective],
		['problemStatement', analysis.problemStatement],
		['researchQuestions', analysis.researchQuestions],
		['hypothesis', analysis.hypothesis],
		['methodology', analysis.methodology],
		['models', analysis.models],
		['datasets', analysis.datasets],
		['datasetSize', analysis.datasetSize],
		['studyPopulation', analysis.studyPopulation],
		['evaluationMetrics', analysis.evaluationMetrics],
		['baselines', analysis.baselines],
		['quantitativeResults', analysis.quantitativeResults],
		['qualitativeFindings', analysis.qualitativeFindings],
		['limitations', analysis.limitations],
		['futureWork', analysis.futureWork],
		['contributions', analysis.contributions],
		['reproducibility', analysis.reproducibility]
	];

	for (const [category, field] of fieldEntries) {
		if (field.value === null) continue;
		const statement = Array.isArray(field.value) ? field.value.join('; ') : field.value;
		const claimId = createId('clm');
		claims.push({
			id: claimId,
			paperId: paper.id,
			category,
			statement,
			status: field.status,
			createdAt
		});
		for (const ev of field.evidence) {
			evidenceRecords.push({
				id: ev.id,
				claimId,
				paperId: paper.id,
				pageNumber: ev.pageNumber,
				quote: ev.quote,
				startOffset: ev.startOffset ?? null,
				endOffset: ev.endOffset ?? null,
				verificationStatus: ev.verificationStatus,
				verificationMessage: ev.verificationMessage ?? ''
			});
		}
	}

	return { analysis, claims, evidenceRecords };
}
