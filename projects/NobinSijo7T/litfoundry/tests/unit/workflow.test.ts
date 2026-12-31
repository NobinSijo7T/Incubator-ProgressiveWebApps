import { describe, expect, it } from 'vitest';
import { getProjectReadiness, getRecommendedAction } from '$lib/workflow/readiness-engine';
import { getResearchTool, RESEARCH_TOOLS } from '$lib/workflow/tool-registry';
import type { PaperRecord, PaperProfileRecord } from '$lib/types/domain';

const paper = (id: string, importStatus: PaperRecord['importStatus']): PaperRecord =>
	({ id, importStatus, title: id } as PaperRecord);

const profile = (paperId: string): PaperProfileRecord => ({ paperId } as PaperProfileRecord);

describe('research workflow registry and readiness', () => {
	it('registers available and explicitly planned tools', () => {
		expect(getResearchTool('comparison')?.availability).toBe('available');
		expect(getResearchTool('systematic-review')?.availability).toBe('planned');
		expect(RESEARCH_TOOLS.every((tool) => tool.name && tool.shortDescription)).toBe(true);
	});

	it('blocks analysis and comparison when extraction or profiles are missing', () => {
		const readiness = getProjectReadiness({
			projectExists: true,
			papers: [paper('p1', 'pending'), paper('p2', 'error')],
			profiles: [],
			evidence: [],
			gaps: []
		});
		expect(readiness.extraction.status).toBe('needs_attention');
		expect(readiness.analysis.status).toBe('blocked');
		expect(readiness.comparison.status).toBe('blocked');
		expect(getRecommendedAction(readiness).toolId).toBe('extraction');
	});

	it('reports partial analysis instead of silently treating all papers as comparable', () => {
		const readiness = getProjectReadiness({
			projectExists: true,
			papers: [paper('p1', 'ready'), paper('p2', 'ready'), paper('p3', 'ready')],
			profiles: [profile('p1'), profile('p2')],
			evidence: [],
			gaps: []
		});
		expect(readiness.analysis.reason).toContain('2 of 3');
		expect(readiness.comparison.status).toBe('needs_attention');
		expect(readiness.comparison.reason).toContain('1 paper');
	});
});
