<script lang="ts">
	import { getDatabase } from '$lib/db/database';
	import { saveGraphForProject } from '$lib/db/repositories';
	import { rebuildAndSaveProjectGraph } from '$lib/analysis/pipeline';
	import { LocalResearchSearchIndex, type RankedPassageResult } from '$lib/retrieval/search';
	import { appState } from '$lib/stores/app-state.svelte';
	import type {
		ChunkRecord,
		GraphEdgeRecord,
		GraphNodeRecord,
		GraphNodeType,
		GraphRelationshipType,
		PaperRecord
	} from '$lib/types/domain';
	import { createId } from '$lib/utils/id';
	import {
		Background,
		Controls,
		MiniMap,
		SvelteFlow,
		type Edge,
		type Node
	} from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import { Download, Link2, RefreshCw, Search, Trash2 } from '@lucide/svelte';

	interface Props {
		projectId: string;
		papers: PaperRecord[];
		onChanged: () => Promise<void>;
	}

	let { projectId, papers, onChanged }: Props = $props();

	let activeSubView = $state<'graph' | 'search'>('graph');

	// Search state
	let chunks = $state<ChunkRecord[]>([]);
	let searchQuery = $state('');
	let filterPaperId = $state('');
	let filterSection = $state('');
	let searchResults = $state<RankedPassageResult[]>([]);

	// Graph state
	let storedNodes = $state<GraphNodeRecord[]>([]);
	let storedEdges = $state<GraphEdgeRecord[]>([]);
	let flowNodes = $state.raw<Node[]>([]);
	let flowEdges = $state.raw<Edge[]>([]);
	let hiddenNodeTypes = $state<GraphNodeType[]>([]);
	let showEdges = $state(true);
	let graphSearchQuery = $state('');
	let focusPaperId = $state('');
	let selectedGraphNode = $state<GraphNodeRecord | null>(null);

	// Manual edge creation
	let manualSourceId = $state('');
	let manualTargetId = $state('');
	let manualRelType = $state<GraphRelationshipType>('related_to');

	const NODE_COLORS: Record<GraphNodeType, string> = {
		paper: '#39776D',
		claim: '#5B626A',
		methodology: '#2D6A8A',
		dataset: '#7D633B',
		finding: '#38866B',
		limitation: '#C65B5B',
		gap: '#D9A76C',
		question: '#6E5694'
	};

	const ALL_NODE_TYPES: GraphNodeType[] = [
		'paper',
		'methodology',
		'dataset',
		'finding',
		'limitation',
		'gap',
		'question',
		'claim'
	];

	const ALL_REL_TYPES: GraphRelationshipType[] = [
		'uses',
		'reports',
		'supports',
		'contradicts',
		'extends',
		'evaluates',
		'shares_dataset',
		'suggests',
		'related_to'
	];

	const searchIndex = new LocalResearchSearchIndex();

	async function loadExplorerData() {
		const db = getDatabase();
		const paperIds = papers.map((p) => p.id);
		const [loadedChunks, gNodes, gEdges] = await Promise.all([
			paperIds.length ? db.chunks.where('paperId').anyOf(paperIds).toArray() : [],
			db.graphNodes.where('projectId').equals(projectId).toArray(),
			db.graphEdges.where('projectId').equals(projectId).toArray()
		]);
		chunks = loadedChunks;
		storedNodes = gNodes;
		storedEdges = gEdges;
		searchIndex.rebuild(papers, loadedChunks);
		runLocalSearch();
		syncFlowVisuals();
	}

	function syncFlowVisuals() {
		const q = graphSearchQuery.trim().toLowerCase();
		let connectedToFocus: string[] | null = null;
		if (focusPaperId) {
			const paperNode = storedNodes.find((n) => n.type === 'paper' && n.entityId === focusPaperId);
			if (paperNode) {
				const ids = [paperNode.id];
				for (const edge of storedEdges) {
					if (edge.sourceNodeId === paperNode.id) ids.push(edge.targetNodeId);
					if (edge.targetNodeId === paperNode.id) ids.push(edge.sourceNodeId);
				}
				connectedToFocus = ids;
			}
		}

		const visibleNodes = storedNodes.filter((n) => {
			if (hiddenNodeTypes.includes(n.type)) return false;
			if (connectedToFocus && !connectedToFocus.includes(n.id)) return false;
			if (q && !n.label.toLowerCase().includes(q) && !n.type.includes(q)) return false;
			return true;
		});

		const visibleIds = visibleNodes.map((n) => n.id);
		flowNodes = visibleNodes.map((n) => ({
			id: n.id,
			position: n.position,
			data: { label: `[${n.type.toUpperCase()}] ${n.label}` },
			style: `border: 2px solid ${NODE_COLORS[n.type]}; background: var(--surface); color: var(--foreground); border-radius: 8px; padding: 8px 10px; font-size: 12px; max-width: 220px;`
		}));

		flowEdges = showEdges
			? storedEdges
					.filter((e) => visibleIds.includes(e.sourceNodeId) && visibleIds.includes(e.targetNodeId))
					.map((e) => ({
						id: e.id,
						source: e.sourceNodeId,
						target: e.targetNodeId,
						label: e.relationshipType.replace(/_/g, ' '),
						animated: e.createdBy === 'user'
					}))
			: [];
	}

	$effect(() => {
		void projectId;
		void papers.length;
		void loadExplorerData();
	});

	$effect(() => {
		void hiddenNodeTypes;
		void showEdges;
		void graphSearchQuery;
		void focusPaperId;
		syncFlowVisuals();
	});

	function runLocalSearch() {
		if (!searchQuery.trim()) {
			searchResults = [];
			return;
		}
		searchResults = searchIndex.search(searchQuery, {
			paperId: filterPaperId || undefined,
			section: filterSection || undefined,
			limit: 20
		});
	}

	function toggleNodeTypeFilter(type: GraphNodeType) {
		if (hiddenNodeTypes.includes(type)) {
			hiddenNodeTypes = hiddenNodeTypes.filter((t) => t !== type);
		} else {
			hiddenNodeTypes = [...hiddenNodeTypes, type];
		}
	}

	async function handleNodeDragStop(event: { targetNode: Node | null }) {
		const dragged = event.targetNode;
		if (!dragged) return;
		const updated = $state.snapshot(storedNodes).map((n) =>
			n.id === dragged.id ? { ...n, position: { x: dragged.position.x, y: dragged.position.y } } : n
		);
		storedNodes = updated;
		await saveGraphForProject(projectId, updated, $state.snapshot(storedEdges));
	}

	async function addManualEdge() {
		if (!manualSourceId || !manualTargetId || manualSourceId === manualTargetId) return;
		const edge: GraphEdgeRecord = {
			id: createId('ge_usr'),
			projectId,
			sourceNodeId: manualSourceId,
			targetNodeId: manualTargetId,
			relationshipType: manualRelType,
			evidenceIds: [],
			createdBy: 'user'
		};
		const updatedEdges = [...storedEdges, edge];
		storedEdges = updatedEdges;
		await saveGraphForProject(projectId, $state.snapshot(storedNodes), updatedEdges);
		syncFlowVisuals();
		await onChanged();
	}

	async function removeManualEdge(edgeId: string) {
		const updatedEdges = storedEdges.filter((e) => e.id !== edgeId);
		storedEdges = updatedEdges;
		await saveGraphForProject(projectId, $state.snapshot(storedNodes), updatedEdges);
		syncFlowVisuals();
		await onChanged();
	}

	async function rebuildGraph() {
		await rebuildAndSaveProjectGraph(projectId);
		await loadExplorerData();
		await onChanged();
	}

	function exportGraphJson() {
		const blob = new Blob(
			[JSON.stringify({ nodes: storedNodes, edges: storedEdges }, null, 2)],
			{ type: 'application/json' }
		);
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'litfoundry-evidence-graph.json';
		a.click();
		URL.revokeObjectURL(url);
	}

	const manualEdges = $derived(storedEdges.filter((e) => e.createdBy === 'user'));
</script>

<div class="space-y-5">
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
		<div>
			<h2 class="font-editorial text-2xl font-semibold">Evidence Explorer & Graph</h2>
			<p class="mt-1 text-sm text-[var(--muted)]">
				Explore validated relationships across papers, datasets, findings, and gaps, or search local
				passages across your collection.
			</p>
		</div>

		<div class="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs">
			<button
				type="button"
				onclick={() => (activeSubView = 'graph')}
				class={`rounded px-3 py-1.5 font-medium ${activeSubView === 'graph' ? 'bg-[var(--secondary)] text-[var(--primary)]' : 'text-[var(--muted)]'}`}
			>
				Evidence Graph ({storedNodes.length})
			</button>
			<button
				type="button"
				onclick={() => (activeSubView = 'search')}
				class={`rounded px-3 py-1.5 font-medium ${activeSubView === 'search' ? 'bg-[var(--secondary)] text-[var(--primary)]' : 'text-[var(--muted)]'}`}
			>
				Passage Search ({chunks.length} chunks)
			</button>
		</div>
	</div>

	{#if activeSubView === 'search'}
		<div class="space-y-4">
			<div class="flex flex-wrap gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
				<div class="relative min-w-[240px] flex-1">
					<Search class="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted)]" />
					<input
						type="search"
						bind:value={searchQuery}
						oninput={runLocalSearch}
						placeholder="Search topic, methodology, dataset, or exact phrase..."
						aria-label="Search extracted passages"
						class="w-full rounded border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 py-1.5 text-sm"
					/>
				</div>
				<select
					bind:value={filterPaperId}
					onchange={runLocalSearch}
					aria-label="Filter search by paper"
					class="max-w-xs rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-sm"
				>
					<option value="">All papers</option>
					{#each papers as p (p.id)}
						<option value={p.id}>{p.title}</option>
					{/each}
				</select>
				<select
					bind:value={filterSection}
					onchange={runLocalSearch}
					aria-label="Filter search by section"
					class="rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-sm"
				>
					<option value="">All sections</option>
					<option value="Abstract">Abstract</option>
					<option value="Introduction">Introduction</option>
					<option value="Methodology">Methodology</option>
					<option value="Evaluation">Evaluation</option>
					<option value="Results">Results</option>
					<option value="Limitations">Limitations</option>
					<option value="Conclusion">Conclusion</option>
				</select>
			</div>

			{#if !searchQuery.trim()}
				<p class="text-sm text-[var(--muted)]">
					Enter keywords or a phrase above to search locally indexed chunks via MiniSearch.
				</p>
			{:else if searchResults.length === 0}
				<p class="text-sm text-[var(--muted)]">No passages matched "{searchQuery}".</p>
			{:else}
				<div class="space-y-3">
					{#each searchResults as hit (hit.chunkId)}
						<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-1.5">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div>
									<strong class="text-sm text-[var(--foreground)]">{hit.paperTitle}</strong>
									<span class="ml-2 font-mono-data text-[var(--muted)]">
										PDF p.{hit.pageNumber} · {hit.section ?? 'Body'}
									</span>
								</div>
								<button
									type="button"
									onclick={() => appState.openEvidenceInReader(hit.paperId, hit.pageNumber)}
									class="rounded border border-[var(--border)] px-2.5 py-1 font-medium text-[var(--primary)] hover:border-[var(--primary)]"
								>
									Open PDF p.{hit.pageNumber}
								</button>
							</div>
							<p class="text-[var(--foreground)] leading-relaxed">{hit.text}</p>
							<p class="text-[11px] text-[var(--muted)]">Retrieval reason: {hit.reason}</p>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{:else}
		<div class="space-y-4">
			<!-- Graph Controls -->
			<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-3 text-xs">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex flex-wrap items-center gap-2">
						<input
							type="search"
							bind:value={graphSearchQuery}
							placeholder="Search graph nodes..."
							class="rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1"
						/>
						<select
							bind:value={focusPaperId}
							aria-label="Focus graph on one paper"
							class="max-w-xs rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1"
						>
							<option value="">All papers (full collection)</option>
							{#each papers as p (p.id)}
								<option value={p.id}>Focus: {p.title}</option>
							{/each}
						</select>
						<label class="inline-flex items-center gap-1.5">
							<input type="checkbox" bind:checked={showEdges} class="accent-[var(--primary)]" />
							Show relationships
						</label>
					</div>

					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={rebuildGraph}
							class="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2.5 py-1 hover:border-[var(--primary)]"
						>
							<RefreshCw class="h-3.5 w-3.5" /> Sync Graph
						</button>
						<button
							type="button"
							onclick={exportGraphJson}
							class="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2.5 py-1 hover:border-[var(--primary)]"
						>
							<Download class="h-3.5 w-3.5" /> Export JSON
						</button>
					</div>
				</div>

				<div class="flex flex-wrap items-center gap-1.5">
					<span class="text-[var(--muted)]">Node types:</span>
					{#each ALL_NODE_TYPES as t (t)}
						<button
							type="button"
							onclick={() => toggleNodeTypeFilter(t)}
							class={`rounded border px-2 py-0.5 capitalize ${
								hiddenNodeTypes.includes(t)
									? 'border-[var(--border)] text-[var(--muted)] opacity-55'
									: 'border-[var(--primary)]/50 bg-[var(--secondary)] text-[var(--foreground)]'
							}`}
						>
							{t}
						</button>
					{/each}
				</div>
			</div>

			{#if storedNodes.length === 0}
				<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
					Import and analyze papers to populate the evidence graph. Only validated entities and
					explicitly created relationships appear here.
				</div>
			{:else}
				<div class="grid gap-4 lg:grid-cols-12">
					<div class="lg:col-span-9 h-[520px] rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
						<SvelteFlow
							bind:nodes={flowNodes}
							bind:edges={flowEdges}
							fitView
							onnodeclick={({ node }) => {
								selectedGraphNode = storedNodes.find((n) => n.id === node.id) ?? null;
							}}
							onnodedragstop={handleNodeDragStop}
						>
							<Background />
							<Controls />
							<MiniMap />
						</SvelteFlow>
					</div>

					<div class="lg:col-span-3 space-y-4">
						<!-- Selected Node Inspector -->
						<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2">
							<h3 class="font-semibold text-[var(--foreground)]">Node Inspector</h3>
							{#if selectedGraphNode}
								<p class="font-mono-data uppercase text-[10px] text-[var(--primary)]">
									{selectedGraphNode.type}
								</p>
								<p class="text-sm font-medium text-[var(--foreground)]">
									{selectedGraphNode.label}
								</p>
								{#if selectedGraphNode.metadata.paperId}
									<button
										type="button"
										onclick={() =>
											selectedGraphNode &&
											appState.openEvidenceInReader(
												String(selectedGraphNode.metadata.paperId),
												Number(selectedGraphNode.metadata.pageNumber ?? 1)
											)}
										class="w-full rounded bg-[var(--primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--primary-foreground)]"
									>
										Jump to Source PDF p.{Number(selectedGraphNode.metadata.pageNumber ?? 1)}
									</button>
								{/if}
							{:else}
								<p class="text-[var(--muted)]">Click any node in the graph to inspect details or jump to its PDF source page.</p>
							{/if}
						</div>

						<!-- Manual Relationship Builder -->
						<div class="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2">
							<h3 class="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
								<Link2 class="h-3.5 w-3.5 text-[var(--primary)]" />
								Add Manual Relationship
							</h3>
							<select
								bind:value={manualSourceId}
								aria-label="Source node"
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
							>
								<option value="">Source node...</option>
								{#each storedNodes as n (n.id)}
									<option value={n.id}>[{n.type}] {n.label.slice(0, 42)}</option>
								{/each}
							</select>
							<select
								bind:value={manualRelType}
								aria-label="Relationship type"
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
							>
								{#each ALL_REL_TYPES as rt (rt)}
									<option value={rt}>{rt.replace(/_/g, ' ')}</option>
								{/each}
							</select>
							<select
								bind:value={manualTargetId}
								aria-label="Target node"
								class="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
							>
								<option value="">Target node...</option>
								{#each storedNodes as n (n.id)}
									<option value={n.id}>[{n.type}] {n.label.slice(0, 42)}</option>
								{/each}
							</select>
							<button
								type="button"
								disabled={!manualSourceId || !manualTargetId || manualSourceId === manualTargetId}
								onclick={addManualEdge}
								class="w-full rounded bg-[var(--primary)] px-2.5 py-1.5 font-medium text-[var(--primary-foreground)] disabled:opacity-50"
							>
								Connect Nodes
							</button>

							{#if manualEdges.length > 0}
								<div class="border-t border-[var(--border)] pt-2 space-y-1">
									<p class="font-medium text-[var(--muted)]">Manual Edges ({manualEdges.length})</p>
									{#each manualEdges as edge (edge.id)}
										<div class="flex items-center justify-between gap-1">
											<span class="truncate">{edge.relationshipType}</span>
											<button
												type="button"
												onclick={() => removeManualEdge(edge.id)}
												aria-label="Remove manual edge"
												class="text-[var(--danger)]"
											>
												<Trash2 class="h-3.5 w-3.5" />
											</button>
										</div>
									{/each}
								</div>
							{/if}
						</div>
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>
