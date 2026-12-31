import { getDatabase, type LitFoundryDB } from '$lib/db/database';

export type StorageCategoryId =
	| 'projectsAndPapers'
	| 'pdfFiles'
	| 'pagesAndChunks'
	| 'analysesAndEvidence'
	| 'gapsAndGraph'
	| 'researchQuestions'
	| 'notes'
	| 'analysisRuns'
	| 'settings';

export interface StorageCategoryInfo {
	id: StorageCategoryId;
	label: string;
	description: string;
	count: number;
	bytes: number | null;
}

export interface StorageDeletionResult {
	deletedCategories: StorageCategoryId[];
	deletedRecords: number;
}

export async function getStorageBreakdown(
	db: LitFoundryDB = getDatabase()
): Promise<StorageCategoryInfo[]> {
	const [
		projectCount,
		paperCount,
		filesList,
		pageCount,
		chunkCount,
		profileCount,
		claimCount,
		evidenceCount,
		synthCount,
		gapCount,
		gapEvidenceCount,
		nodeCount,
		edgeCount,
		questionCount,
		noteCount,
		runCount,
		settingCount
	] = await Promise.all([
		db.projects.count(),
		db.papers.count(),
		db.files.toArray(),
		db.pages.count(),
		db.chunks.count(),
		db.paperProfiles.count(),
		db.claims.count(),
		db.evidence.count(),
		db.synthesisRelationships.count(),
		db.gaps.count(),
		db.gapEvidence.count(),
		db.graphNodes.count(),
		db.graphEdges.count(),
		db.researchQuestions.count(),
		db.notes.count(),
		db.analysisRuns.count(),
		db.settings.count()
	]);

	const pdfBytes = filesList.reduce((acc, f) => acc + (f.size || 0), 0);

	return [
		{
			id: 'pdfFiles',
			label: 'Original PDF Files',
			description: 'Stored PDF binaries for rendering and image extraction. Unchecking frees the most space while keeping extracted text.',
			count: filesList.length,
			bytes: pdfBytes
		},
		{
			id: 'pagesAndChunks',
			label: 'Extracted Page Text & Chunks',
			description: 'Per-page extracted text and search chunks indexed by MiniSearch.',
			count: pageCount + chunkCount,
			bytes: null
		},
		{
			id: 'analysesAndEvidence',
			label: 'AI Analyses, Claims & Evidence',
			description: 'Structured paper profiles, extracted claims, verified quotes, and cross-paper synthesis.',
			count: profileCount + claimCount + evidenceCount + synthCount,
			bytes: null
		},
		{
			id: 'gapsAndGraph',
			label: 'Research Gaps & Evidence Graph',
			description: 'Candidate gaps, gap evidence links, and persisted graph nodes/edges.',
			count: gapCount + gapEvidenceCount + nodeCount + edgeCount,
			bytes: null
		},
		{
			id: 'researchQuestions',
			label: 'Research Questions',
			description: 'Drafted, shortlisted, and approved research questions.',
			count: questionCount,
			bytes: null
		},
		{
			id: 'notes',
			label: 'Page Notes',
			description: 'Personal reading notes attached to paper pages.',
			count: noteCount,
			bytes: null
		},
		{
			id: 'analysisRuns',
			label: 'Analysis Run Logs',
			description: 'History of completed, failed, and cancelled AI runs.',
			count: runCount,
			bytes: null
		},
		{
			id: 'projectsAndPapers',
			label: 'Projects & Paper Metadata',
			description: 'Project records, objectives, and bibliographic paper entries. Deleting removes dependent records too.',
			count: projectCount + paperCount,
			bytes: null
		},
		{
			id: 'settings',
			label: 'Workspace Preferences',
			description: 'Theme, active provider/model ID, and custom endpoint URLs (never stores API keys).',
			count: settingCount,
			bytes: null
		}
	];
}

export async function deleteStorageCategories(
	categoriesToDelete: StorageCategoryId[],
	db: LitFoundryDB = getDatabase()
): Promise<StorageDeletionResult> {
	const toDelete = new Set<StorageCategoryId>(categoriesToDelete);
	if (toDelete.size === 0) {
		return { deletedCategories: [], deletedRecords: 0 };
	}

	// Removing projects & paper metadata cascades to dependent research records.
	if (toDelete.has('projectsAndPapers')) {
		toDelete.add('pdfFiles');
		toDelete.add('pagesAndChunks');
		toDelete.add('analysesAndEvidence');
		toDelete.add('gapsAndGraph');
		toDelete.add('researchQuestions');
		toDelete.add('notes');
		toDelete.add('analysisRuns');
	}

	let deletedRecords = 0;

	await db.transaction('rw', db.tables, async () => {
		if (toDelete.has('pdfFiles')) {
			deletedRecords += await db.files.count();
			await db.files.clear();
			if (!toDelete.has('projectsAndPapers')) {
				await db.papers.toCollection().modify({ fileId: null });
			}
		}

		if (toDelete.has('pagesAndChunks')) {
			deletedRecords += (await db.pages.count()) + (await db.chunks.count());
			await Promise.all([db.pages.clear(), db.chunks.clear()]);
		}

		if (toDelete.has('analysesAndEvidence')) {
			deletedRecords +=
				(await db.paperProfiles.count()) +
				(await db.claims.count()) +
				(await db.evidence.count()) +
				(await db.synthesisRelationships.count());
			await Promise.all([
				db.paperProfiles.clear(),
				db.claims.clear(),
				db.evidence.clear(),
				db.synthesisRelationships.clear()
			]);
		}

		if (toDelete.has('gapsAndGraph')) {
			deletedRecords +=
				(await db.gaps.count()) +
				(await db.gapEvidence.count()) +
				(await db.graphNodes.count()) +
				(await db.graphEdges.count());
			await Promise.all([
				db.gaps.clear(),
				db.gapEvidence.clear(),
				db.graphNodes.clear(),
				db.graphEdges.clear()
			]);
		}

		if (toDelete.has('researchQuestions')) {
			deletedRecords += await db.researchQuestions.count();
			await db.researchQuestions.clear();
		}

		if (toDelete.has('notes')) {
			deletedRecords += await db.notes.count();
			await db.notes.clear();
		}

		if (toDelete.has('analysisRuns')) {
			deletedRecords += await db.analysisRuns.count();
			await db.analysisRuns.clear();
		}

		if (toDelete.has('projectsAndPapers')) {
			deletedRecords += (await db.projects.count()) + (await db.papers.count());
			await Promise.all([db.projects.clear(), db.papers.clear()]);
		}

		if (toDelete.has('settings')) {
			deletedRecords += await db.settings.count();
			await db.settings.clear();
		}
	});

	return {
		deletedCategories: Array.from(toDelete),
		deletedRecords
	};
}
