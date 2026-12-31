import { LitFoundryDB } from '$lib/db/database';
import {
	assertSafeSettingKey,
	createProject,
	deleteAllLocalData,
	deleteProjectCascade,
	getSafeSetting,
	listProjects,
	setSafeSetting
} from '$lib/db/repositories';
import { isQuotaExceededError, runStorageWrite, StorageQuotaError } from '$lib/db/storage-utils';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';

describe('IndexedDB schema migrations and repository safety', () => {
	it('upgrades a v1 database to v2 cleanly and preserves existing projects', async () => {
		const dbName = `litfoundry-mig-${Date.now()}`;
		const v1 = new Dexie(dbName);
		v1.version(1).stores({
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
		await v1.open();
		await v1.table('projects').put({
			id: 'proj_legacy',
			title: 'Legacy v1 Project',
			description: 'Migrated',
			researchQuestion: '',
			domain: 'CS',
			createdAt: '2026-01-01T00:00:00Z',
			updatedAt: '2026-01-01T00:00:00Z',
			archivedAt: null
		});
		v1.close();

		const v2 = new LitFoundryDB(dbName);
		await v2.open();
		const migrated = await v2.projects.get('proj_legacy');
		expect(migrated).toBeDefined();
		expect(migrated?.objectives).toEqual([]);
		expect(migrated?.keywords).toEqual([]);
		expect(v2.synthesisRelationships).toBeDefined();
		expect(v2.researchQuestions).toBeDefined();
		v2.close();
	});

	it('refuses to persist sensitive API keys in IndexedDB settings', async () => {
		const db = new LitFoundryDB(`litfoundry-sec-${Date.now()}`);
		expect(() => assertSafeSettingKey('cloudApiKey')).toThrow();
		expect(() => assertSafeSettingKey('gemini_api_key')).toThrow();
		await expect(setSafeSetting('secretToken', 'sk-123', db)).rejects.toThrow();

		await setSafeSetting('theme', 'dark', db);
		expect(await getSafeSetting('theme', 'light', db)).toBe('dark');
		db.close();
	});

	it('wraps IndexedDB quota errors into StorageQuotaError', async () => {
		const quotaErr = new DOMException('Quota exceeded', 'QuotaExceededError');
		expect(isQuotaExceededError(quotaErr)).toBe(true);
		await expect(
			runStorageWrite(async () => {
				throw quotaErr;
			})
		).rejects.toBeInstanceOf(StorageQuotaError);
	});

	it('supports project CRUD, cascade delete, and full wipe', async () => {
		const db = new LitFoundryDB(`litfoundry-crud-${Date.now()}`);
		const p1 = await createProject({ title: 'Project One', domain: 'NLP' }, db);
		const p2 = await createProject({ title: 'Project Two', domain: 'Systems' }, db);

		expect(await listProjects({}, db)).toHaveLength(2);
		await deleteProjectCascade(p1.id, db);
		expect(await listProjects({}, db)).toHaveLength(1);

		await deleteAllLocalData(db);
		expect(await listProjects({}, db)).toHaveLength(0);
		expect(p2.id).toBeTruthy();
		db.close();
	});
});
