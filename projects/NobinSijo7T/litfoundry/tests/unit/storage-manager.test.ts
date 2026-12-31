import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LitFoundryDB } from '$lib/db/database';
import { deleteStorageCategories, getStorageBreakdown } from '$lib/db/storage-manager';

describe('Local storage manager breakdown & selective deletion', () => {
	let db: LitFoundryDB;

	beforeEach(async () => {
		db = new LitFoundryDB(`litfoundry-storage-test-${crypto.randomUUID()}`);
		await db.open();
		const ts = '2026-01-01T00:00:00Z';
		await db.projects.put({
			id: 'proj-1',
			title: 'Test Project',
			description: '',
			researchQuestion: '',
			domain: '',
			objectives: [],
			keywords: [],
			createdAt: ts,
			updatedAt: ts,
			archivedAt: null
		});
		await db.papers.put({
			id: 'paper-1',
			projectId: 'proj-1',
			title: 'Paper One',
			authors: [],
			year: 2025,
			doi: null,
			abstract: null,
			journal: null,
			venue: null,
			keywords: [],
			references: [],
			pageCount: 2,
			fileId: 'file-1',
			fileName: 'p.pdf',
			fileSize: 2048,
			checksum: 'abc',
			importStatus: 'ready',
			importError: null,
			metadataStatus: 'extracted',
			metadataSource: null,
			createdAt: ts,
			updatedAt: ts
		});
		await db.files.put({
			id: 'file-1',
			paperId: 'paper-1',
			filename: 'p.pdf',
			blob: new Blob(['pdf'], { type: 'application/pdf' }),
			mimeType: 'application/pdf',
			size: 2048,
			checksum: 'abc',
			createdAt: ts
		});
		await db.analysisRuns.put({
			id: 'run-1',
			projectId: 'proj-1',
			paperId: 'paper-1',
			provider: 'ollama',
			model: 'm',
			status: 'completed',
			stage: 'paper_analysis',
			promptVersion: '1',
			schemaVersion: '1',
			error: null,
			createdAt: ts,
			completedAt: ts
		});
		await db.notes.put({
			id: 'note-1',
			projectId: 'proj-1',
			paperId: 'paper-1',
			pageNumber: 1,
			title: 'Note',
			content: 'Text',
			linkedEvidenceIds: [],
			createdAt: ts,
			updatedAt: ts
		});
		await db.settings.put({ key: 'theme', value: 'dark' });
	});

	afterEach(async () => {
		const name = db.name;
		db.close();
		await LitFoundryDB.delete(name);
	});

	it('reports real counts and PDF byte totals across categories', async () => {
		const breakdown = await getStorageBreakdown(db);
		const pdfCat = breakdown.find((c) => c.id === 'pdfFiles');
		expect(pdfCat?.count).toBe(1);
		expect(pdfCat?.bytes).toBe(2048);

		const projCat = breakdown.find((c) => c.id === 'projectsAndPapers');
		expect(projCat?.count).toBe(2);
	});

	it('deletes only unchecked categories and clears dangling paper.fileId safely', async () => {
		const emptyRes = await deleteStorageCategories([], db);
		expect(emptyRes.deletedRecords).toBe(0);

		const res = await deleteStorageCategories(['pdfFiles', 'analysisRuns'], db);
		expect(res.deletedRecords).toBe(2);
		expect(await db.files.count()).toBe(0);
		expect(await db.analysisRuns.count()).toBe(0);
		expect((await db.papers.get('paper-1'))?.fileId).toBeNull();
		expect(await db.notes.count()).toBe(1);
		expect(await db.settings.count()).toBe(1);
	});

	it('cascades dependent records when projectsAndPapers is unchecked and removes settings when requested', async () => {
		const res = await deleteStorageCategories(
			['projectsAndPapers', 'pagesAndChunks', 'analysesAndEvidence', 'gapsAndGraph', 'researchQuestions', 'notes', 'settings'],
			db
		);
		expect(res.deletedCategories).toContain('projectsAndPapers');
		expect(await db.projects.count()).toBe(0);
		expect(await db.papers.count()).toBe(0);
		expect(await db.notes.count()).toBe(0);
		expect(await db.settings.count()).toBe(0);
	});
});
