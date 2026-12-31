import { getDatabase, resetDatabaseInstance } from '$lib/db/database';
import { getProviderManager } from '$lib/models/provider-manager';
import { inferMetadataFromFirstPage } from '$lib/pdf/extractor';
import { appState } from '$lib/stores/app-state.svelte';
import { describe, expect, it } from 'vitest';

describe('AppState reactive store, singleton DB/ProviderManager, and metadata heuristics', () => {
	it('initializes AppState, updates theme, selects project, and navigates evidence to reader', async () => {
		await appState.init();
		await appState.applyTheme('dark');
		expect(appState.theme).toBe('dark');
		expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

		await appState.applyTheme('light');
		expect(appState.theme).toBe('light');

		await appState.applyTheme('system');
		expect(appState.theme).toBe('system');

		await appState.selectProject('proj_test');
		expect(appState.activeProjectId).toBe('proj_test');

		appState.openEvidenceInReader('pap_9', 3, 'verbatim quote');
		expect(appState.selectedPaperId).toBe('pap_9');
		expect(appState.readerPageNumber).toBe(3);
		expect(appState.readerHighlightQuote).toBe('verbatim quote');
		expect(appState.activeTab).toBe('reader');

		await appState.updateProviderSelection('ollama', 'llama3.2');
		expect(appState.activeProviderId).toBe('ollama');
		expect(appState.activeModelId).toBe('llama3.2');

		await appState.updateOllamaUrl('http://localhost:11434/api');
		await appState.updateOpenAiUrl('https://api.openai.com/v1');
		expect(appState.ollamaBaseUrl).toBe('http://localhost:11434/api');
	});

	it('manages singleton database and provider manager instances safely', () => {
		const db1 = getDatabase();
		const db2 = getDatabase();
		expect(db1).toBe(db2);
		resetDatabaseInstance();
		const db3 = getDatabase();
		expect(db3).not.toBe(db1);
		resetDatabaseInstance();

		const pm = getProviderManager();
		expect(pm.getActiveProvider().id).toBe('ollama');
		pm.activeProviderId = 'does-not-exist';
		expect(() => pm.getActiveProvider()).toThrow(/Unknown AI provider/);
		pm.activeProviderId = 'ollama';
	});

	it('extracts heuristic title, authors, year, DOI, keywords, and abstract from page 1 text', () => {
		const text = `Evidence Synthesis in Local Workspaces
DOI: 10.1234/litfoundry.2026
Abstract: This paper studies deterministic verification of research claims in browser environments with full local ownership.

1. Introduction
Background details here.`;

		const meta = inferMetadataFromFirstPage(
			text,
			{
				Author: 'Alice Smith and Bob Jones',
				Keywords: 'local-first, verification',
				CreationDate: 'D:20260401120000'
			},
			4
		);

		expect(meta.title).toBe('Evidence Synthesis in Local Workspaces');
		expect(meta.authors).toEqual(['Alice Smith', 'Bob Jones']);
		expect(meta.keywords).toEqual(['local-first', 'verification']);
		expect(meta.year).toBe(2026);
		expect(meta.doi).toBe('10.1234/litfoundry.2026');
		expect(meta.abstract).toContain('deterministic verification');
		expect(meta.pageCount).toBe(4);
	});
});
