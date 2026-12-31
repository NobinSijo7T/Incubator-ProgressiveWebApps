import type { EvidenceRecord, PaperProfileRecord, PaperRecord, ResearchGapRecord } from '$lib/types/domain';

export type ReadinessStatus =
	| 'ready'
	| 'blocked'
	| 'in_progress'
	| 'completed'
	| 'needs_attention'
	| 'planned';

export interface ReadinessResult {
	status: ReadinessStatus;
	reason: string;
	missingPrerequisites: string[];
	recommendedActions: string[];
}

export interface ProjectWorkflowContext {
	projectExists: boolean;
	papers: PaperRecord[];
	profiles: PaperProfileRecord[];
	evidence: EvidenceRecord[];
	gaps: ResearchGapRecord[];
	providerReady?: boolean;
}

export interface ProjectReadiness {
	library: ReadinessResult;
	extraction: ReadinessResult;
	analysis: ReadinessResult;
	evidence: ReadinessResult;
	comparison: ReadinessResult;
	gaps: ReadinessResult;
	'systematic-review': ReadinessResult;
	discovery: ReadinessResult;
}

const extracted = (paper: PaperRecord): boolean =>
	paper.importStatus === 'ready' || paper.importStatus === 'scanned_warning';

export function getProjectReadiness(
	context: ProjectWorkflowContext
): ProjectReadiness {
	const { papers, profiles, evidence } = context;
	const extractedPapers = papers.filter(extracted);
	const failedExtraction = papers.filter((paper) => paper.importStatus === 'error');
	const analyzedIds = new Set(profiles.map((profile) => profile.paperId));
	const eligibleAnalysisCount = extractedPapers.length;
	const analyzedCount = extractedPapers.filter((paper) => analyzedIds.has(paper.id)).length;
	const unanalysedCount = Math.max(eligibleAnalysisCount - analyzedCount, 0);
	const verifiedCount = evidence.filter((item) => item.verificationStatus === 'verified').length;

	const result: ProjectReadiness = {
		library: context.projectExists
			? {
					status: papers.length > 0 ? 'completed' : 'ready',
					reason: papers.length > 0 ? `${papers.length} paper${papers.length === 1 ? '' : 's'} imported.` : 'Import the first paper to begin.',
					missingPrerequisites: [],
					recommendedActions: papers.length > 0 ? ['Process extracted text'] : ['Import a PDF or bibliographic record']
				}
			: {
					status: 'blocked',
					reason: 'Create a research project before importing papers.',
					missingPrerequisites: ['Research project'],
					recommendedActions: ['Create a research project']
				},
		extraction: {
			status: papers.length === 0 ? 'blocked' : failedExtraction.length > 0 ? 'needs_attention' : extractedPapers.length === papers.length ? 'completed' : 'in_progress',
			reason:
				papers.length === 0
					? 'Import papers first.'
					: failedExtraction.length > 0
						? `${failedExtraction.length} paper${failedExtraction.length === 1 ? '' : 's'} failed extraction.`
						: `${extractedPapers.length} of ${papers.length} paper${papers.length === 1 ? '' : 's'} have usable extracted text.`,
			missingPrerequisites: papers.length === 0 ? ['Imported papers'] : [],
			recommendedActions: failedExtraction.length > 0 ? ['Open the Paper Library and retry failed extraction'] : ['Analyse eligible papers']
		},
		analysis: {
			status: extractedPapers.length === 0 ? 'blocked' : unanalysedCount === 0 ? 'completed' : analyzedCount > 0 ? 'in_progress' : 'ready',
			reason:
				extractedPapers.length === 0
					? 'Successful PDF extraction is required before analysis.'
					: `${analyzedCount} of ${eligibleAnalysisCount} extracted paper${eligibleAnalysisCount === 1 ? '' : 's'} analysed${unanalysedCount > 0 ? `; ${unanalysedCount} remaining` : ''}.`,
			missingPrerequisites: extractedPapers.length === 0 ? ['Successfully extracted paper text'] : [],
			recommendedActions: unanalysedCount > 0 ? [`Analyse ${unanalysedCount === 1 ? 'the remaining paper' : `the remaining ${unanalysedCount} papers`}`] : ['Review structured profiles']
		},
		evidence: {
			status: profiles.length === 0 ? 'blocked' : evidence.length > 0 && verifiedCount === evidence.length ? 'completed' : 'ready',
			reason: profiles.length === 0 ? 'Analyse at least one paper first.' : `${verifiedCount} of ${evidence.length} evidence references verified.`,
			missingPrerequisites: profiles.length === 0 ? ['Structured paper analysis'] : [],
			recommendedActions: profiles.length === 0 ? ['Analyse a paper'] : ['Review evidence statuses']
		},
		comparison: {
			status: analyzedCount < 2 ? 'blocked' : analyzedCount === papers.length ? 'ready' : 'needs_attention',
			reason: analyzedCount < 2 ? `Comparison needs at least two analysed papers; ${analyzedCount} available.` : analyzedCount < papers.length ? `${analyzedCount} analysed; ${papers.length - analyzedCount} paper${papers.length - analyzedCount === 1 ? '' : 's'} excluded until analysed.` : `${analyzedCount} papers are ready for comparison.`,
			missingPrerequisites: analyzedCount < 2 ? ['Two structured paper profiles'] : [],
			recommendedActions: analyzedCount < 2 ? ['Analyse at least two papers'] : analyzedCount < papers.length ? ['Analyse remaining papers or use partial comparison'] : ['Open the comparison matrix']
		},
		gaps: {
			status: analyzedCount < 2 ? 'blocked' : 'ready',
			reason: analyzedCount < 2 ? 'Gap discovery needs at least two analysed papers.' : `${analyzedCount} analysed papers can support collection-bounded gap discovery.`,
			missingPrerequisites: analyzedCount < 2 ? ['Two structured paper profiles'] : [],
			recommendedActions: analyzedCount < 2 ? ['Analyse more papers'] : ['Explore candidate research gaps']
		},
		'systematic-review': { status: 'planned', reason: 'This workflow is planned and is not available yet.', missingPrerequisites: [], recommendedActions: [] },
		discovery: { status: 'planned', reason: 'External discovery integrations are planned and are not available yet.', missingPrerequisites: [], recommendedActions: [] }
	};

	return result;
}

export function getRecommendedAction(readiness: ProjectReadiness): { toolId: string; action: string } {
	const order: Array<'library' | 'extraction' | 'analysis' | 'evidence' | 'comparison' | 'gaps'> = [
		'library',
		'extraction',
		'analysis',
		'evidence',
		'comparison',
		'gaps'
	];
	for (const toolId of order) {
		const item = readiness[toolId];
		if (item && item.status !== 'completed' && item.recommendedActions[0]) {
			return { toolId, action: item.recommendedActions[0] };
		}
	}
	return { toolId: 'comparison', action: 'Review the comparison matrix and identify the next research direction.' };
}
