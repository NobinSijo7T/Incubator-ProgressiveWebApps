<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import AnalysisPanel from '$lib/components/AnalysisPanel.svelte';
	import AppFooter from '$lib/components/AppFooter.svelte';
	import ComparisonMatrixPanel from '$lib/components/ComparisonMatrixPanel.svelte';
	import EvidenceExplorerPanel from '$lib/components/EvidenceExplorerPanel.svelte';
	import ExportCentrePanel from '$lib/components/ExportCentrePanel.svelte';
	import PaperLibraryPanel from '$lib/components/PaperLibraryPanel.svelte';
	import PaperReaderPanel from '$lib/components/PaperReaderPanel.svelte';
	import ProviderLogo from '$lib/components/ProviderLogo.svelte';
	import ResearchGapsPanel from '$lib/components/ResearchGapsPanel.svelte';
	import ResearchQuestionsPanel from '$lib/components/ResearchQuestionsPanel.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';
	import SettingsPanel from '$lib/components/SettingsPanel.svelte';
	import StorageManagerModal from '$lib/components/StorageManagerModal.svelte';
	import { getProjectReadiness, getRecommendedAction } from '$lib/workflow/readiness-engine';
	import { getResearchTool } from '$lib/workflow/tool-registry';
	import {
		createProject,
		deleteProjectCascade,
		duplicateProject,
		listProjectOverviewData,
		listProjects,
		updateProject
	} from '$lib/db/repositories';
	import { loadSyntheticDemoProject } from '$lib/demo/sample-project';
	import { appState } from '$lib/stores/app-state.svelte';
	import type {
		AnalysisRunRecord,
		ClaimRecord,
		EvidenceRecord,
		NoteRecord,
		PaperProfileRecord,
		PaperRecord,
		ResearchGapRecord,
		ResearchProject,
		ResearchQuestionRecord,
		SynthesisRelationship,
		WorkspaceTab
	} from '$lib/types/domain';
	import { formatBytes } from '$lib/utils/text';
	import {
		Archive,
		BookOpen,
		Compass,
		Copy,
		Download,
		Edit3,
		FileText,
		FlaskConical,
		FolderPlus,
		GitCompare,
		HelpCircle,
		LayoutDashboard,
		Library,
		Loader2,
		Moon,
		Network,
		PanelLeftClose,
		PanelLeftOpen,
		Search,
		Settings,
		Sparkles,
		Sun,
		Trash2,
		WifiOff,
		X
	} from '@lucide/svelte';
	import { onMount } from 'svelte';

	let projects = $state<ResearchProject[]>([]);
	let projectSearch = $state('');
	let showArchived = $state(false);
	let loadingWorkspace = $state(true);

	// Active project detail state
	let activeProject = $state<ResearchProject | null>(null);
	let papers = $state<PaperRecord[]>([]);
	let profiles = $state<PaperProfileRecord[]>([]);
	let claims = $state<ClaimRecord[]>([]);
	let evidence = $state<EvidenceRecord[]>([]);
	let gaps = $state<ResearchGapRecord[]>([]);
	let notes = $state<NoteRecord[]>([]);
	let runs = $state<AnalysisRunRecord[]>([]);
	let synthesis = $state<SynthesisRelationship[]>([]);
	let questions = $state<ResearchQuestionRecord[]>([]);

	// Project modal state
	let showProjectModal = $state(false);
	let editingProjectId = $state<string | null>(null);
	let projTitle = $state('');
	let projDescription = $state('');
	let projQuestion = $state('');
	let projDomain = $state('');
	let projObjectives = $state('');
	let projKeywords = $state('');
	let projectFormError = $state<string | null>(null);
	let demoLoading = $state(false);
	let showStorageModal = $state(false);

	const PROVIDER_SHORT_LABELS: Record<string, string> = {
		ollama: 'Ollama',
		webllm: 'WebLLM',
		'cloud-gemini': 'Gemini',
		'cloud-groq': 'Groq',
		'cloud-nvidia-nim': 'NVIDIA NIM',
		'cloud-openai': 'OpenAI'
	};

	function formatShortModelName(providerId: string, modelId: string): string {
		const raw = modelId.trim();
		if (!raw) {
			return PROVIDER_SHORT_LABELS[providerId] ?? providerId;
		}
		// Strip org/namespace prefixes like "meta/", "qwen/", "models/"
		const base = raw.split('/').pop() ?? raw;
		// Strip noisy deployment/quant suffixes while keeping version & size clear
		const shortened = base
			.replace(/-q\df\d+_\d+-MLC$/i, '')
			.replace(/-instruct$/i, '')
			.replace(/-versatile$/i, '')
			.replace(/-instant$/i, '');
		return shortened || base;
	}

	const activeAiTitle = $derived(
		appState.activeModelId
			? `${PROVIDER_SHORT_LABELS[appState.activeProviderId] ?? appState.activeProviderId} · ${appState.activeModelId}`
			: (PROVIDER_SHORT_LABELS[appState.activeProviderId] ?? appState.activeProviderId)
	);

	const activeAiShortLabel = $derived(
		formatShortModelName(appState.activeProviderId, appState.activeModelId)
	);

	const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
		{ id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
		{ id: 'library', label: 'Paper Library', shortLabel: 'Library', icon: Library },
		{ id: 'reader', label: 'Paper Reader', shortLabel: 'Reader', icon: BookOpen },
		{ id: 'analysis', label: 'Analysis', shortLabel: 'Analysis', icon: Sparkles },
		{ id: 'compare', label: 'Comparison Matrix', shortLabel: 'Compare', icon: GitCompare },
		{ id: 'evidence', label: 'Evidence Explorer', shortLabel: 'Evidence', icon: Network },
		{ id: 'gaps', label: 'Research Gaps', shortLabel: 'Gaps', icon: Compass },
		{ id: 'research-studio', label: 'Research Studio', shortLabel: 'Studio', icon: FlaskConical },
		{ id: 'questions', label: 'Research Questions', shortLabel: 'Questions', icon: HelpCircle },
		{ id: 'export', label: 'Export Centre', shortLabel: 'Export', icon: Download },
		{ id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings }
	];

	async function refreshProjectsAndData() {
		projects = await listProjects({
			includeArchived: showArchived,
			query: projectSearch
		});

		const targetId =
			appState.activeProjectId && projects.some((p) => p.id === appState.activeProjectId)
				? appState.activeProjectId
				: (projects[0]?.id ?? null);

		if (targetId !== appState.activeProjectId) {
			await appState.selectProject(targetId);
		}

		if (targetId) {
			const data = await listProjectOverviewData(targetId);
			activeProject = data.project ?? null;
			papers = data.papers;
			profiles = data.profiles;
			claims = data.claims;
			evidence = data.evidence;
			gaps = data.gaps;
			notes = data.notes;
			runs = data.runs;
			synthesis = data.synthesis;
			questions = data.questions;
		} else {
			activeProject = null;
			papers = [];
			profiles = [];
			claims = [];
			evidence = [];
			gaps = [];
			notes = [];
			runs = [];
			synthesis = [];
			questions = [];
		}
		await appState.refreshStorageEstimate();
	}

	onMount(async () => {
		await appState.init();
		await refreshProjectsAndData();
		loadingWorkspace = false;
	});

	function openCreateProjectModal() {
		editingProjectId = null;
		projTitle = '';
		projDescription = '';
		projQuestion = '';
		projDomain = '';
		projObjectives = '';
		projKeywords = '';
		projectFormError = null;
		showProjectModal = true;
	}

	function openEditProjectModal(proj: ResearchProject) {
		editingProjectId = proj.id;
		projTitle = proj.title;
		projDescription = proj.description;
		projQuestion = proj.researchQuestion;
		projDomain = proj.domain;
		projObjectives = proj.objectives.join('\n');
		projKeywords = proj.keywords.join(', ');
		projectFormError = null;
		showProjectModal = true;
	}

	async function saveProjectForm() {
		projectFormError = null;
		if (projTitle.trim().length < 2) {
			projectFormError = 'Project title must be at least 2 characters.';
			return;
		}
		const objectives = projObjectives
			.split('\n')
			.map((s) => s.trim())
			.filter(Boolean);
		const keywords = projKeywords
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);

		if (editingProjectId) {
			await updateProject(editingProjectId, {
				title: projTitle.trim(),
				description: projDescription.trim(),
				researchQuestion: projQuestion.trim(),
				domain: projDomain.trim(),
				objectives,
				keywords
			});
		} else {
			const created = await createProject({
				title: projTitle.trim(),
				description: projDescription.trim(),
				researchQuestion: projQuestion.trim(),
				domain: projDomain.trim(),
				objectives,
				keywords
			});
			await appState.selectProject(created.id);
		}
		showProjectModal = false;
		await refreshProjectsAndData();
	}

	async function handleDuplicateProject() {
		if (!activeProject) return;
		const copy = await duplicateProject(activeProject.id);
		await appState.selectProject(copy.id);
		await refreshProjectsAndData();
	}

	async function handleArchiveToggle() {
		if (!activeProject) return;
		await updateProject(activeProject.id, {
			archivedAt: activeProject.archivedAt ? null : new Date().toISOString()
		});
		await refreshProjectsAndData();
	}

	async function handleDeleteActiveProject() {
		if (!activeProject) return;
		await deleteProjectCascade(activeProject.id);
		await appState.selectProject(null);
		await refreshProjectsAndData();
	}

	async function handleLoadSyntheticDemo() {
		demoLoading = true;
		try {
			const demo = await loadSyntheticDemoProject();
			await appState.selectProject(demo.id);
			appState.activeTab = 'library';
			await refreshProjectsAndData();
		} finally {
			demoLoading = false;
		}
	}

	const verifiedEvidenceCount = $derived(
		evidence.filter((e) => e.verificationStatus === 'verified').length
	);
	const workflowStepIds = ['library', 'extraction', 'analysis', 'evidence', 'comparison', 'gaps'] as const;
	const workflowReadiness = $derived(
		getProjectReadiness({
			projectExists: Boolean(activeProject),
			papers,
			profiles,
			evidence,
			gaps,
			providerReady: Boolean(appState.activeModelId)
		})
	);
	const nextWorkflowAction = $derived(getRecommendedAction(workflowReadiness));
</script>

<SeoHead
	title="Workspace"
	description="Local-first academic research synthesis workspace."
	path="/workspace/"
/>

<!-- Top Toolbar -->
<header class="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-2">
			<button
				type="button"
				onclick={() => (appState.sidebarCollapsed = !appState.sidebarCollapsed)}
				aria-label="Toggle navigation sidebar"
				class="hidden rounded p-1.5 text-[var(--muted)] hover:bg-[var(--surface-subtle)] lg:inline-flex"
			>
				{#if appState.sidebarCollapsed}
					<PanelLeftOpen class="h-4 w-4" />
				{:else}
					<PanelLeftClose class="h-4 w-4" />
				{/if}
			</button>

			<a href={resolve('/')} class="flex items-center gap-2 pr-2">
				<img src={asset('litfoundry-logo.svg')} alt="LitFoundry" class="h-7 w-7 rounded-md" />
				<span class="text-[15px] font-medium tracking-tight hidden sm:inline">LitFoundry</span>
			</a>

			<select
				value={activeProject?.id ?? ''}
				aria-label="Active research project"
				onchange={async (e) => {
					await appState.selectProject(e.currentTarget.value || null);
					await refreshProjectsAndData();
				}}
				class="max-w-[220px] truncate rounded-full border border-[var(--border)] bg-[var(--background)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)]"
			>
				{#if projects.length === 0}
					<option value="">No projects yet</option>
				{:else}
					{#each projects as proj (proj.id)}
						<option value={proj.id}>{proj.title}{proj.archivedAt ? ' [Archived]' : ''}</option>
					{/each}
				{/if}
			</select>

			<button
				type="button"
				onclick={openCreateProjectModal}
				class="lf-capsule-sm text-xs"
			>
				<FolderPlus class="h-3.5 w-3.5" />
				<span class="hidden sm:inline">New Project</span>
			</button>
		</div>

		<div class="flex flex-wrap items-center gap-2 text-xs">
			{#if !appState.isOnline}
				<span class="inline-flex items-center gap-1 rounded-full bg-[var(--accent-subtle)] px-2.5 py-1 text-[var(--accent)]">
					<WifiOff class="h-3.5 w-3.5" /> Offline (Local mode)
				</span>
			{/if}

			<button
				type="button"
				onclick={() => (appState.activeTab = 'settings')}
				title={activeAiTitle}
				aria-label={`AI provider settings: ${activeAiTitle}`}
				class="hidden md:inline-flex items-center gap-2 rounded-full bg-[var(--ghost-bg)] py-1 pl-1.5 pr-3 text-[var(--foreground)] transition-colors hover:bg-[var(--ghost-hover)]"
			>
				<ProviderLogo providerId={appState.activeProviderId} class="h-5 w-5 shrink-0" />
				<span class="max-w-[160px] truncate font-mono-data text-xs">{activeAiShortLabel}</span>
			</button>

			{#if appState.storageInfo.usageBytes !== null}
				<button
					type="button"
					onclick={() => (showStorageModal = true)}
					title="Manage local browser storage"
					aria-label={`Manage local browser storage (${formatBytes(appState.storageInfo.usageBytes)} used)`}
					class="hidden sm:inline-flex cursor-pointer items-center rounded-full bg-[var(--ghost-bg)] px-3 py-1.5 font-mono-data text-[var(--muted)] transition-colors hover:bg-[var(--ghost-hover)] hover:text-[var(--foreground)]"
				>
					{formatBytes(appState.storageInfo.usageBytes)} local
				</button>
			{/if}

			<button
				type="button"
				onclick={() => appState.applyTheme(appState.theme === 'dark' ? 'light' : 'dark')}
				aria-label="Toggle light or dark theme"
				class="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ghost-bg)] text-[var(--muted)] transition-colors hover:bg-[var(--ghost-hover)] hover:text-[var(--foreground)]"
			>
				{#if appState.theme === 'dark'}
					<Sun class="h-4 w-4" />
				{:else}
					<Moon class="h-4 w-4" />
				{/if}
			</button>
		</div>
	</div>
</header>

<div class="flex flex-1 min-h-0">
	<!-- Desktop Left Navigation -->
	<aside
		class={`hidden lg:flex shrink-0 flex-col overflow-hidden border-r border-[var(--border)] bg-[var(--surface)] transition-[width] duration-200 ${
			appState.sidebarCollapsed ? 'w-16' : 'w-60'
		}`}
	>
		<nav
			aria-label="Workspace navigation"
			class={`flex-1 space-y-1 ${appState.sidebarCollapsed ? 'p-2 flex flex-col items-center' : 'p-3'}`}
		>
			{#each NAV_ITEMS as item (item.id)}
				<button
					type="button"
					onclick={() => (appState.activeTab = item.id)}
					title={item.label}
					aria-label={item.label}
					class={`flex items-center rounded-full transition-colors ${
						appState.sidebarCollapsed
							? 'h-10 w-10 justify-center p-0'
							: 'w-full gap-2.5 px-3.5 py-2 text-[14px]'
					} ${
						appState.activeTab === item.id
							? 'bg-[var(--ghost-hover)] font-medium text-[var(--foreground)]'
							: 'text-[var(--muted)] hover:bg-[var(--ghost-bg)] hover:text-[var(--foreground)]'
					}`}
				>
					<item.icon class="h-4 w-4 shrink-0 opacity-85" strokeWidth={1.6} />
					{#if !appState.sidebarCollapsed}
						<span class="truncate">{item.label}</span>
					{/if}
				</button>
			{/each}
		</nav>
	</aside>

	<!-- Main Workspace Canvas -->
	<main class="flex-1 overflow-y-auto px-4 py-8 pb-20 lg:px-10 lg:pb-10">
		<div class="mx-auto max-w-6xl">
			{#if loadingWorkspace}
				<div
					role="status"
					aria-live="polite"
					aria-label="Loading workspace"
					class="flex min-h-[52vh] flex-col items-center justify-center gap-3"
				>
					<Loader2 class="h-7 w-7 animate-spin text-[var(--primary)]" />
					<span class="sr-only">Loading workspace</span>
				</div>
			{:else if appState.activeTab === 'settings'}
				<SettingsPanel onDataReset={refreshProjectsAndData} />
			{:else if !activeProject}
				<!-- Empty Workspace State -->
				<div class="mx-auto max-w-2xl lf-panel p-10 md:p-14 text-center space-y-6">
					<img src={asset('litfoundry-logo.svg')} alt="LitFoundry" class="mx-auto h-12 w-12 rounded-xl" />
					<div class="space-y-3">
						<h1 class="font-editorial text-4xl text-[var(--foreground)]">
							Create Your First Research Project
						</h1>
						<p class="mx-auto max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
							Your workspace starts empty with zero fabricated projects. Create a project to import
							academic PDFs, search passages locally, and synthesize evidence.
						</p>
					</div>

					<div class="flex flex-wrap justify-center gap-3 pt-1">
						<button
							type="button"
							onclick={openCreateProjectModal}
							class="lf-capsule-primary text-[15px]"
						>
							<FolderPlus class="h-4 w-4" />
							Create Research Project
						</button>
						<button
							type="button"
							disabled={demoLoading}
							onclick={handleLoadSyntheticDemo}
							class="lf-capsule-ghost text-[15px] disabled:opacity-50"
						>
							{demoLoading ? 'Loading Demo...' : 'Load Synthetic Sample Project'}
						</button>
					</div>
					<p class="text-xs text-[var(--muted)]">
						The optional sample project contains clearly labelled synthetic demonstration papers so
						you can inspect the PDF viewer, search, and verification pipeline before importing real
						papers.
					</p>
				</div>
			{:else}
				{#if activeProject.isSampleDemo}
					<div class="mb-4 rounded-md border border-[var(--accent)]/50 bg-[var(--accent-subtle)] px-3.5 py-2 text-xs text-[var(--foreground)]">
						<strong>Synthetic Demonstration Project:</strong> Papers in this sample workspace are
						clearly labelled synthetic data for workflow exploration, not real scientific literature.
					</div>
				{/if}

				{#if appState.activeTab === 'overview'}
					<div class="space-y-6">
						<div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
							<div class="space-y-1 max-w-2xl">
								<h1 class="font-editorial text-2xl font-semibold text-[var(--foreground)]">
									{activeProject.title}
								</h1>
								{#if activeProject.domain}
									<p class="text-xs font-mono-data text-[var(--primary)]">{activeProject.domain}</p>
								{/if}
								{#if activeProject.description}
									<p class="text-sm text-[var(--muted)]">{activeProject.description}</p>
								{/if}
							</div>

							<div class="flex flex-wrap items-center gap-1.5 text-xs">
								<button
									type="button"
									onclick={() => activeProject && openEditProjectModal(activeProject)}
									class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 hover:border-[var(--primary)]"
								>
									<Edit3 class="h-3.5 w-3.5" /> Edit
								</button>
								<button
									type="button"
									onclick={handleDuplicateProject}
									class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 hover:border-[var(--primary)]"
								>
									<Copy class="h-3.5 w-3.5" /> Duplicate
								</button>
								<button
									type="button"
									onclick={handleArchiveToggle}
									class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 hover:border-[var(--primary)]"
								>
									<Archive class="h-3.5 w-3.5" /> {activeProject.archivedAt ? 'Unarchive' : 'Archive'}
								</button>
								<button
									type="button"
									onclick={handleDeleteActiveProject}
									class="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[var(--danger)] hover:border-[var(--danger)]"
								>
									<Trash2 class="h-3.5 w-3.5" /> Delete
								</button>
							</div>
						</div>

						<!-- Project search & archive filter -->
						<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
							<div class="relative max-w-xs flex-1">
								<Search class="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted)]" />
								<input
									type="search"
									bind:value={projectSearch}
									oninput={refreshProjectsAndData}
									placeholder="Search all projects..."
									class="w-full rounded border border-[var(--border)] bg-[var(--surface)] pl-8 pr-2.5 py-1.5"
								/>
							</div>
							<label class="inline-flex items-center gap-1.5 text-[var(--muted)]">
								<input
									type="checkbox"
									bind:checked={showArchived}
									onchange={refreshProjectsAndData}
									class="accent-[var(--primary)]"
								/>
								Show archived projects
							</label>
						</div>

						{#if activeProject.researchQuestion}
							<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
								<h2 class="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
									Main Research Question
								</h2>
								<p class="mt-1 font-editorial text-base text-[var(--foreground)]">
									{activeProject.researchQuestion}
								</p>
							</div>
						{/if}

						<div class="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 class="text-sm font-semibold">Research workflow</h2>
									<p class="mt-1 text-xs text-[var(--muted)]">Each step reflects the current records in this project.</p>
								</div>
								<div class="rounded-lg border border-[var(--primary)]/40 bg-[var(--secondary)] px-3 py-2 text-xs">
									<span class="font-medium text-[var(--primary)]">Next:</span>
									{getResearchTool(nextWorkflowAction.toolId)?.name} — {nextWorkflowAction.action}
								</div>
							</div>
							<div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
								{#each workflowStepIds as stepId, index (stepId)}
									<div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3">
										<div class="flex items-start justify-between gap-2">
											<span class="font-mono-data text-[10px] text-[var(--muted)]">STEP {index + 1}</span>
											<span class={`text-[10px] font-semibold uppercase tracking-wide ${workflowReadiness[stepId].status === 'blocked' ? 'text-[var(--danger)]' : workflowReadiness[stepId].status === 'completed' ? 'text-[var(--primary)]' : 'text-[var(--accent)]'}`}>
												{workflowReadiness[stepId].status.replace('_', ' ')}
											</span>
										</div>
										<h3 class="mt-1 text-sm font-medium">{getResearchTool(stepId)?.name}</h3>
										<p class="mt-1 text-xs text-[var(--muted)]">{workflowReadiness[stepId].reason}</p>
										{#if workflowReadiness[stepId].recommendedActions[0]}
											<button
												type="button"
												onclick={() => (appState.activeTab = getResearchTool(stepId)?.route as WorkspaceTab)}
												title={getResearchTool(stepId)?.detailedDescription}
												class="mt-2 text-xs font-medium text-[var(--primary)] hover:underline"
											>
												{workflowReadiness[stepId].recommendedActions[0]} →
											</button>
										{/if}
									</div>
								{/each}
							</div>
						</div>

						<!-- Real stored project counts -->
						<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
							<button
								type="button"
								onclick={() => (appState.activeTab = 'library')}
								class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-left hover:border-[var(--primary)]"
							>
								<div class="text-xs text-[var(--muted)]">Imported Papers</div>
								<div class="mt-1 font-mono-data text-2xl font-semibold">{papers.length}</div>
							</button>
							<button
								type="button"
								onclick={() => (appState.activeTab = 'analysis')}
								class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-left hover:border-[var(--primary)]"
							>
								<div class="text-xs text-[var(--muted)]">Analyzed Profiles</div>
								<div class="mt-1 font-mono-data text-2xl font-semibold">{profiles.length}</div>
							</button>
							<button
								type="button"
								onclick={() => (appState.activeTab = 'evidence')}
								class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-left hover:border-[var(--primary)]"
							>
								<div class="text-xs text-[var(--muted)]">Verified Citations</div>
								<div class="mt-1 font-mono-data text-2xl font-semibold">
									{verifiedEvidenceCount} / {evidence.length}
								</div>
							</button>
							<button
								type="button"
								onclick={() => (appState.activeTab = 'gaps')}
								class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-left hover:border-[var(--primary)]"
							>
								<div class="text-xs text-[var(--muted)]">Candidate Gaps</div>
								<div class="mt-1 font-mono-data text-2xl font-semibold">{gaps.length}</div>
							</button>
						</div>

						{#if activeProject.objectives.length > 0 || activeProject.keywords.length > 0}
							<div class="grid gap-4 md:grid-cols-2">
								{#if activeProject.objectives.length > 0}
									<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
										<h3 class="text-sm font-semibold">Objectives</h3>
										<ul class="list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
											{#each activeProject.objectives as obj, idx (idx)}
												<li>{obj}</li>
											{/each}
										</ul>
									</div>
								{/if}
								{#if activeProject.keywords.length > 0}
									<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
										<h3 class="text-sm font-semibold">Keywords</h3>
										<div class="flex flex-wrap gap-1.5">
											{#each activeProject.keywords as kw, idx (idx)}
												<span class="rounded bg-[var(--secondary)] px-2.5 py-0.5 text-xs text-[var(--primary)]">
													{kw}
												</span>
											{/each}
										</div>
									</div>
								{/if}
							</div>
						{/if}

						<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
							<h3 class="text-sm font-semibold">Workflow Quick Jump</h3>
							<div class="flex flex-wrap gap-2 text-xs">
								<button
									type="button"
									onclick={() => (appState.activeTab = 'library')}
									class="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3 py-1.5 font-medium text-[var(--primary-foreground)]"
								>
									<FileText class="h-3.5 w-3.5" /> Import Papers
								</button>
								<button
									type="button"
									onclick={() => (appState.activeTab = 'analysis')}
									class="rounded border border-[var(--border)] px-3 py-1.5 hover:border-[var(--primary)]"
								>
									Run Analysis ({claims.length} claims)
								</button>
								<button
									type="button"
									onclick={() => (appState.activeTab = 'compare')}
									class="rounded border border-[var(--border)] px-3 py-1.5 hover:border-[var(--primary)]"
								>
									Compare Studies
								</button>
								<button
									type="button"
									onclick={() => (appState.activeTab = 'export')}
									class="rounded border border-[var(--border)] px-3 py-1.5 hover:border-[var(--primary)]"
								>
									Export / Backup
								</button>
							</div>
						</div>
					</div>
				{:else if appState.activeTab === 'library'}
					<PaperLibraryPanel
						projectId={activeProject.id}
						{papers}
						onChanged={refreshProjectsAndData}
						onOpenPaper={(pid) => appState.openEvidenceInReader(pid, 1)}
					/>
				{:else if appState.activeTab === 'reader'}
					<PaperReaderPanel
						projectId={activeProject.id}
						{papers}
						{notes}
						onNotesChanged={refreshProjectsAndData}
					/>
				{:else if appState.activeTab === 'analysis'}
					<AnalysisPanel
						{papers}
						{profiles}
						{runs}
						onChanged={refreshProjectsAndData}
					/>
				{:else if appState.activeTab === 'compare'}
					<ComparisonMatrixPanel
						projectId={activeProject.id}
						{papers}
						{profiles}
						{synthesis}
						onChanged={refreshProjectsAndData}
					/>
				{:else if appState.activeTab === 'evidence'}
					<EvidenceExplorerPanel
						projectId={activeProject.id}
						{papers}
						onChanged={refreshProjectsAndData}
					/>
				{:else if appState.activeTab === 'gaps'}
					<ResearchGapsPanel
						projectId={activeProject.id}
						{papers}
						{profiles}
						{gaps}
						{evidence}
						onChanged={refreshProjectsAndData}
					/>
				{:else if appState.activeTab === 'research-studio'}
					<ResearchQuestionsPanel
						projectId={activeProject.id}
						project={activeProject}
						{papers}
						{profiles}
						{gaps}
						{questions}
						onChanged={refreshProjectsAndData}
						standalone
					/>
				{:else if appState.activeTab === 'questions'}
					<ResearchQuestionsPanel
						projectId={activeProject.id}
						project={activeProject}
						{papers}
						{profiles}
						{gaps}
						{questions}
						onChanged={refreshProjectsAndData}
					/>
				{:else if appState.activeTab === 'export'}
					<ExportCentrePanel
						project={activeProject}
						{papers}
						{profiles}
						{gaps}
						onRestored={async (restoredId) => {
							await appState.selectProject(restoredId);
							await refreshProjectsAndData();
						}}
					/>
				{/if}
			{/if}
		</div>
	</main>
</div>

<!-- Mobile Bottom Navigation -->
<nav
	aria-label="Mobile workspace navigation"
	class="fixed bottom-0 left-0 right-0 z-30 flex overflow-x-auto border-t border-[var(--border)] bg-[var(--surface)] px-1 py-1 lg:hidden"
>
	{#each NAV_ITEMS as item (item.id)}
		<button
			type="button"
			onclick={() => (appState.activeTab = item.id)}
			class={`flex shrink-0 flex-col items-center gap-0.5 rounded px-2.5 py-1 text-[10px] ${
				appState.activeTab === item.id ? 'text-[var(--primary)] font-semibold' : 'text-[var(--muted)]'
			}`}
		>
			<item.icon class="h-4 w-4" />
			<span>{item.shortLabel}</span>
		</button>
	{/each}
</nav>

<div class="hidden lg:block">
	<AppFooter />

<StorageManagerModal
	open={showStorageModal}
	onClose={() => (showStorageModal = false)}
	onDataChanged={refreshProjectsAndData}
/>
</div>

<!-- Create / Edit Project Modal -->
{#if showProjectModal}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
		<div class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl space-y-4">
			<div class="flex items-center justify-between">
				<h2 class="font-editorial text-lg font-semibold">
					{editingProjectId ? 'Edit Research Project' : 'New Research Project'}
				</h2>
				<button type="button" onclick={() => (showProjectModal = false)} class="text-[var(--muted)]">
					<X class="h-4 w-4" />
				</button>
			</div>

			<div class="space-y-3 text-sm">
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Project Title *</span>
					<input
						type="text"
						bind:value={projTitle}
						placeholder="e.g. Federated Learning for Clinical NLP"
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
					/>
				</label>
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Research Domain</span>
					<input
						type="text"
						bind:value={projDomain}
						placeholder="e.g. Biomedical NLP, HCI, Distributed Systems"
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
					/>
				</label>
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Main Research Question</span>
					<input
						type="text"
						bind:value={projQuestion}
						placeholder="What gap or synthesis question drives this review?"
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
					/>
				</label>
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Description</span>
					<textarea
						rows={2}
						bind:value={projDescription}
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] p-2.5"
					></textarea>
				</label>
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Objectives (one per line)</span>
					<textarea
						rows={2}
						bind:value={projObjectives}
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] p-2.5"
					></textarea>
				</label>
				<label class="block space-y-1">
					<span class="text-xs font-medium text-[var(--muted)]">Keywords (comma-separated)</span>
					<input
						type="text"
						bind:value={projKeywords}
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
					/>
				</label>

				{#if projectFormError}
					<p class="text-xs text-[var(--danger)]">{projectFormError}</p>
				{/if}
			</div>

			<div class="flex justify-end gap-2 pt-2">
				<button
					type="button"
					onclick={() => (showProjectModal = false)}
					class="rounded border border-[var(--border)] px-3 py-1.5 text-sm"
				>
					Cancel
				</button>
				<button
					type="button"
					onclick={saveProjectForm}
					class="rounded bg-[var(--primary)] px-4 py-1.5 text-sm font-medium text-[var(--primary-foreground)]"
				>
					{editingProjectId ? 'Save Changes' : 'Create Project'}
				</button>
			</div>
		</div>
	</div>
{/if}
