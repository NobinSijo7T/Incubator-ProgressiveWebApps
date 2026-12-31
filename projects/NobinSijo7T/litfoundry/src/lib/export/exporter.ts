import JSZip from 'jszip';
import { APP_CONFIG } from '$lib/config/app-config';
import type { LitFoundryDB } from '$lib/db/database';
import { getDatabase } from '$lib/db/database';
import { runStorageWrite } from '$lib/db/storage-utils';
import { formatPaperAsBibtex } from '$lib/metadata/bibtex';
import {
	isSupportedBackupVersion,
	projectBackupSchema,
	type ProjectBackupPayload
} from '$lib/schemas/backup';
import type {
	PaperProfileRecord,
	PaperRecord,
	ResearchGapRecord,
	ResearchProject,
	StoredFileRecord
} from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';
import { readBlobAsArrayBuffer } from '$lib/utils/blob';

export function exportComparisonCsv(
	papers: PaperRecord[],
	profiles: PaperProfileRecord[]
): string {
	const headers = [
		'Title',
		'Authors',
		'Year',
		'DOI',
		'Objective',
		'Methodology',
		'Models',
		'Datasets',
		'Study Population',
		'Evaluation Metrics',
		'Quantitative Results',
		'Qualitative Findings',
		'Limitations',
		'Future Work'
	];

	const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

	const rows = papers.map((paper) => {
		const prof = profiles.find((p) => p.paperId === paper.id)?.analysisJSON;
		const joinOrMissing = (v: string[] | string | null | undefined) => {
			if (!v) return 'Not reported';
			return Array.isArray(v) ? (v.length ? v.join('; ') : 'Not reported') : v;
		};
		return [
			paper.title,
			paper.authors.join('; '),
			paper.year?.toString() ?? '',
			paper.doi ?? '',
			joinOrMissing(prof?.objective.value),
			joinOrMissing(prof?.methodology.value),
			joinOrMissing(prof?.models.value),
			joinOrMissing(prof?.datasets.value),
			joinOrMissing(prof?.studyPopulation.value),
			joinOrMissing(prof?.evaluationMetrics.value),
			joinOrMissing(prof?.quantitativeResults.value),
			joinOrMissing(prof?.qualitativeFindings.value),
			joinOrMissing(prof?.limitations.value),
			joinOrMissing(prof?.futureWork.value)
		]
			.map(escapeCsv)
			.join(',');
	});

	return [headers.map(escapeCsv).join(','), ...rows].join('\n');
}

export function exportProjectMarkdownReport(params: {
	project: ResearchProject;
	papers: PaperRecord[];
	profiles: PaperProfileRecord[];
	gaps: ResearchGapRecord[];
}): string {
	const { project, papers, profiles, gaps } = params;
	const lines: string[] = [
		`# ${project.title}`,
		'',
		project.description || '_No project description provided._',
		'',
		`- **Domain:** ${project.domain || 'Unspecified'}`,
		`- **Research Question:** ${project.researchQuestion || 'Unspecified'}`,
		`- **Exported:** ${nowIso()}`,
		'',
		'## Papers & Verified Evidence Summaries',
		''
	];

	for (const paper of papers) {
		const prof = profiles.find((p) => p.paperId === paper.id)?.analysisJSON;
		lines.push(`### ${paper.title}`);
		lines.push(
			`- **Authors:** ${paper.authors.join(', ') || 'Unknown'} | **Year:** ${paper.year ?? 'n.d.'} | **PDF Pages:** ${paper.pageCount}`
		);
		if (paper.doi) lines.push(`- **DOI:** ${paper.doi}`);
		if (!prof) {
			lines.push('- _Not analyzed yet._');
		} else {
			const emitField = (label: string, val: string | string[] | null, ev: typeof prof.objective.evidence) => {
				const formatted = Array.isArray(val) ? val.join('; ') : val;
				lines.push(`- **${label}:** ${formatted ?? 'Not reported'}`);
				for (const item of ev) {
					lines.push(
						`  - [${item.verificationStatus.toUpperCase()} | PDF p.${item.pageNumber}] "${item.quote}"`
					);
				}
			};
			emitField('Objective', prof.objective.value, prof.objective.evidence);
			emitField('Methodology', prof.methodology.value, prof.methodology.evidence);
			emitField('Datasets', prof.datasets.value, prof.datasets.evidence);
			emitField('Findings', prof.qualitativeFindings.value, prof.qualitativeFindings.evidence);
			emitField('Limitations', prof.limitations.value, prof.limitations.evidence);
		}
		lines.push('');
	}

	lines.push('## Potential Research Gaps Within This Selected Collection');
	lines.push('');
	if (gaps.length === 0) {
		lines.push('_No candidate research gaps recorded._');
	} else {
		for (const gap of gaps) {
			lines.push(`### ${gap.title}`);
			lines.push(
				`- **Category:** ${gap.category} | **Origin:** ${gap.origin} | **Evidence Strength:** ${gap.evidenceStrength} | **Status:** ${gap.status}`
			);
			lines.push(`- **Explanation:** ${gap.description}`);
			lines.push(`- **Why It Matters:** ${gap.whyItMatters}`);
			if (gap.suggestedQuestions.length > 0) {
				lines.push(`- **Suggested Research Questions:**`);
				for (const q of gap.suggestedQuestions) lines.push(`  - ${q}`);
			}
			lines.push('');
		}
	}

	return lines.join('\n');
}

export function exportCollectionBibtex(papers: PaperRecord[]): string {
	return papers.map(formatPaperAsBibtex).join('\n\n');
}

export async function buildProjectBackupPayload(
	projectId: string,
	options: { includePdfFiles?: boolean } = {},
	db: LitFoundryDB = getDatabase()
): Promise<{ backup: ProjectBackupPayload; files: StoredFileRecord[] }> {
	const project = await db.projects.get(projectId);
	if (!project) throw new Error(`Project not found: ${projectId}`);

	const papers = await db.papers.where('projectId').equals(projectId).toArray();
	const paperIds = papers.map((p) => p.id);

	const [
		pages,
		chunks,
		paperProfiles,
		claims,
		evidence,
		gaps,
		graphNodes,
		graphEdges,
		notes,
		synthesisRelationships,
		researchQuestions,
		files
	] = await Promise.all([
		paperIds.length ? db.pages.where('paperId').anyOf(paperIds).toArray() : [],
		paperIds.length ? db.chunks.where('paperId').anyOf(paperIds).toArray() : [],
		paperIds.length ? db.paperProfiles.where('paperId').anyOf(paperIds).toArray() : [],
		paperIds.length ? db.claims.where('paperId').anyOf(paperIds).toArray() : [],
		paperIds.length ? db.evidence.where('paperId').anyOf(paperIds).toArray() : [],
		db.gaps.where('projectId').equals(projectId).toArray(),
		db.graphNodes.where('projectId').equals(projectId).toArray(),
		db.graphEdges.where('projectId').equals(projectId).toArray(),
		db.notes.where('projectId').equals(projectId).toArray(),
		db.synthesisRelationships.where('projectId').equals(projectId).toArray(),
		db.researchQuestions.where('projectId').equals(projectId).toArray(),
		options.includePdfFiles && paperIds.length
			? db.files.where('paperId').anyOf(paperIds).toArray()
			: []
	]);

	const gapIds = gaps.map((g) => g.id);
	const gapEvidence = gapIds.length
		? await db.gapEvidence.where('gapId').anyOf(gapIds).toArray()
		: [];

	const backup: ProjectBackupPayload = {
		format: 'litfoundry-project-backup',
		schemaVersion: APP_CONFIG.schemas.backupVersion,
		exportedAt: nowIso(),
		includesPdfFiles: Boolean(options.includePdfFiles),
		project,
		papers,
		pages,
		chunks,
		paperProfiles: paperProfiles.map((p) => ({
			...p,
			analysisJSON: p.analysisJSON as unknown as Record<string, unknown>
		})),
		claims,
		evidence,
		gaps,
		gapEvidence,
		graphNodes,
		graphEdges,
		notes,
		synthesisRelationships,
		researchQuestions
	};

	return { backup, files };
}

export async function exportProjectAsZipBlob(
	projectId: string,
	options: { includePdfFiles?: boolean } = {},
	db: LitFoundryDB = getDatabase()
): Promise<Blob> {
	const { backup, files } = await buildProjectBackupPayload(projectId, options, db);
	const zip = new JSZip();
	zip.file('project-backup.json', JSON.stringify(backup, null, 2));
	zip.file(
		'report.md',
		exportProjectMarkdownReport({
			project: backup.project,
			papers: backup.papers,
			profiles: backup.paperProfiles as unknown as PaperProfileRecord[],
			gaps: backup.gaps as ResearchGapRecord[]
		})
	);
	zip.file('references.bib', exportCollectionBibtex(backup.papers));

	if (options.includePdfFiles && files.length > 0) {
		const pdfDir = zip.folder('pdfs');
		for (const file of files) {
			const buf = await readBlobAsArrayBuffer(file.blob);
			pdfDir?.file(`${file.paperId}-${file.filename}`, buf);
		}
	}

	return zip.generateAsync({ type: 'blob' });
}

export interface BackupValidationSummary {
	valid: boolean;
	error?: string;
	backup?: ProjectBackupPayload;
	existingProjectConflict: boolean;
	summary?: {
		projectTitle: string;
		paperCount: number;
		profileCount: number;
		gapCount: number;
		noteCount: number;
		includesPdfFiles: boolean;
	};
}

export async function validateBackupJson(
	rawJson: string,
	db: LitFoundryDB = getDatabase()
): Promise<BackupValidationSummary> {
	let parsedRaw: unknown;
	try {
		parsedRaw = JSON.parse(rawJson);
	} catch {
		return {
			valid: false,
			error: 'Backup file is not valid JSON.',
			existingProjectConflict: false
		};
	}

	const parsed = projectBackupSchema.safeParse(parsedRaw);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		return {
			valid: false,
			error: `Invalid LitFoundry backup structure: ${issue ? `${issue.path.join('.')} ${issue.message}` : 'Schema mismatch'}`,
			existingProjectConflict: false
		};
	}

	if (!isSupportedBackupVersion(parsed.data.schemaVersion)) {
		return {
			valid: false,
			error: `Unsupported backup schema version "${parsed.data.schemaVersion}".`,
			existingProjectConflict: false
		};
	}

	const existing = await db.projects.get(parsed.data.project.id);
	return {
		valid: true,
		backup: parsed.data,
		existingProjectConflict: Boolean(existing),
		summary: {
			projectTitle: parsed.data.project.title,
			paperCount: parsed.data.papers.length,
			profileCount: parsed.data.paperProfiles.length,
			gapCount: parsed.data.gaps.length,
			noteCount: parsed.data.notes.length,
			includesPdfFiles: parsed.data.includesPdfFiles
		}
	};
}

export async function importValidatedBackup(
	backup: ProjectBackupPayload,
	options: {
		conflictStrategy: 'import_as_copy' | 'overwrite_existing';
		attachedPdfs?: Map<string, Blob>;
	},
	db: LitFoundryDB = getDatabase()
): Promise<ResearchProject> {
	const existing = await db.projects.get(backup.project.id);
	if (existing && options.conflictStrategy !== 'overwrite_existing' && options.conflictStrategy !== 'import_as_copy') {
		throw new Error('Explicit conflict resolution required before importing an existing project.');
	}

	const makeCopy = options.conflictStrategy === 'import_as_copy';
	const targetProjectId = makeCopy ? createId('proj') : backup.project.id;
	const paperIdMap = new Map<string, string>();
	const gapIdMap = new Map<string, string>();
	const claimIdMap = new Map<string, string>();
	const evidenceIdMap = new Map<string, string>();
	const nodeIdMap = new Map<string, string>();

	for (const p of backup.papers) {
		paperIdMap.set(p.id, makeCopy ? createId('pap') : p.id);
	}
	for (const g of backup.gaps) {
		gapIdMap.set(g.id, makeCopy ? createId('gap') : g.id);
	}
	for (const c of backup.claims) {
		claimIdMap.set(c.id, makeCopy ? createId('clm') : c.id);
	}
	for (const e of backup.evidence) {
		evidenceIdMap.set(e.id, makeCopy ? createId('ev') : e.id);
	}
	for (const n of backup.graphNodes) {
		nodeIdMap.set(n.id, makeCopy ? createId('gn') : n.id);
	}

	const projectToSave: ResearchProject = {
		...backup.project,
		id: targetProjectId,
		title: makeCopy && existing ? `${backup.project.title} (Imported)` : backup.project.title,
		updatedAt: nowIso()
	};

	await runStorageWrite(() =>
		db.transaction(
			'rw',
			[
				db.projects,
				db.papers,
				db.files,
				db.pages,
				db.chunks,
				db.paperProfiles,
				db.claims,
				db.evidence,
				db.gaps,
				db.gapEvidence,
				db.graphNodes,
				db.graphEdges,
				db.notes,
				db.synthesisRelationships,
				db.researchQuestions
			],
			async () => {
				if (!makeCopy && existing) {
					const oldPapers = await db.papers.where('projectId').equals(targetProjectId).toArray();
					const oldPaperIds = oldPapers.map((p) => p.id);
					if (oldPaperIds.length) {
						await db.files.where('paperId').anyOf(oldPaperIds).delete();
						await db.pages.where('paperId').anyOf(oldPaperIds).delete();
						await db.chunks.where('paperId').anyOf(oldPaperIds).delete();
						await db.paperProfiles.where('paperId').anyOf(oldPaperIds).delete();
						await db.claims.where('paperId').anyOf(oldPaperIds).delete();
						await db.evidence.where('paperId').anyOf(oldPaperIds).delete();
						await db.papers.where('projectId').equals(targetProjectId).delete();
					}
					await db.gaps.where('projectId').equals(targetProjectId).delete();
					await db.graphNodes.where('projectId').equals(targetProjectId).delete();
					await db.graphEdges.where('projectId').equals(targetProjectId).delete();
					await db.notes.where('projectId').equals(targetProjectId).delete();
					await db.synthesisRelationships.where('projectId').equals(targetProjectId).delete();
					await db.researchQuestions.where('projectId').equals(targetProjectId).delete();
				}

				await db.projects.put(projectToSave);

				if (backup.papers.length > 0) {
					await db.papers.bulkPut(
						backup.papers.map((p) => ({
							...p,
							id: paperIdMap.get(p.id)!,
							projectId: targetProjectId
						}))
					);
				}

				if (options.attachedPdfs && options.attachedPdfs.size > 0) {
					const fileRecords: StoredFileRecord[] = [];
					for (const origPaper of backup.papers) {
						const blob = options.attachedPdfs.get(origPaper.id);
						if (!blob) continue;
						fileRecords.push({
							id: createId('file'),
							paperId: paperIdMap.get(origPaper.id)!,
							filename: origPaper.fileName ?? 'document.pdf',
							blob,
							mimeType: 'application/pdf',
							size: blob.size,
							checksum: origPaper.checksum ?? '',
							createdAt: nowIso()
						});
					}
					if (fileRecords.length > 0) {
						await db.files.bulkPut(fileRecords);
					}
				}

				if (backup.pages.length > 0) {
					await db.pages.bulkPut(
						backup.pages.map((pg) => ({
							...pg,
							id: makeCopy ? createId('pg') : pg.id,
							paperId: paperIdMap.get(pg.paperId) ?? pg.paperId
						}))
					);
				}
				if (backup.chunks.length > 0) {
					await db.chunks.bulkPut(
						backup.chunks.map((c) => ({
							...c,
							id: makeCopy ? createId('chk') : c.id,
							paperId: paperIdMap.get(c.paperId) ?? c.paperId
						}))
					);
				}
				if (backup.paperProfiles.length > 0) {
					await db.paperProfiles.bulkPut(
						backup.paperProfiles.map((pr) => ({
							...pr,
							id: makeCopy ? createId('ana') : pr.id,
							paperId: paperIdMap.get(pr.paperId) ?? pr.paperId,
							analysisJSON: pr.analysisJSON as unknown as PaperProfileRecord['analysisJSON']
						}))
					);
				}
				if (backup.claims.length > 0) {
					await db.claims.bulkPut(
						backup.claims.map((cl) => ({
							...cl,
							id: claimIdMap.get(cl.id) ?? cl.id,
							paperId: paperIdMap.get(cl.paperId) ?? cl.paperId
						}))
					);
				}
				if (backup.evidence.length > 0) {
					await db.evidence.bulkPut(
						backup.evidence.map((ev) => ({
							...ev,
							id: evidenceIdMap.get(ev.id) ?? ev.id,
							claimId: claimIdMap.get(ev.claimId) ?? ev.claimId,
							paperId: paperIdMap.get(ev.paperId) ?? ev.paperId
						}))
					);
				}
				if (backup.gaps.length > 0) {
					await db.gaps.bulkPut(
						backup.gaps.map((g) => ({
							...g,
							id: gapIdMap.get(g.id) ?? g.id,
							projectId: targetProjectId,
							category: g.category as ResearchGapRecord['category'],
							supportingPaperIds: g.supportingPaperIds.map((pid) => paperIdMap.get(pid) ?? pid),
							counterEvidencePaperIds: g.counterEvidencePaperIds.map(
								(pid) => paperIdMap.get(pid) ?? pid
							)
						}))
					);
				}
				if (backup.gapEvidence.length > 0) {
					await db.gapEvidence.bulkPut(
						backup.gapEvidence.map((ge) => ({
							...ge,
							id: makeCopy ? createId('ge') : ge.id,
							gapId: gapIdMap.get(ge.gapId) ?? ge.gapId,
							evidenceId: evidenceIdMap.get(ge.evidenceId) ?? ge.evidenceId
						}))
					);
				}
				if (backup.graphNodes.length > 0) {
					await db.graphNodes.bulkPut(
						backup.graphNodes.map((n) => ({
							...n,
							id: nodeIdMap.get(n.id) ?? n.id,
							projectId: targetProjectId,
							type: n.type as Parameters<typeof db.graphNodes.put>[0]['type']
						}))
					);
				}
				if (backup.graphEdges.length > 0) {
					await db.graphEdges.bulkPut(
						backup.graphEdges.map((e) => ({
							...e,
							id: makeCopy ? createId('gedge') : e.id,
							projectId: targetProjectId,
							sourceNodeId: nodeIdMap.get(e.sourceNodeId) ?? e.sourceNodeId,
							targetNodeId: nodeIdMap.get(e.targetNodeId) ?? e.targetNodeId,
							relationshipType: e.relationshipType as Parameters<typeof db.graphEdges.put>[0]['relationshipType'],
							evidenceIds: e.evidenceIds.map((eid) => evidenceIdMap.get(eid) ?? eid)
						}))
					);
				}
				if (backup.notes.length > 0) {
					await db.notes.bulkPut(
						backup.notes.map((n) => ({
							...n,
							id: makeCopy ? createId('note') : n.id,
							projectId: targetProjectId,
							paperId: n.paperId ? (paperIdMap.get(n.paperId) ?? n.paperId) : null
						}))
					);
				}
				if (backup.synthesisRelationships.length > 0) {
					await db.synthesisRelationships.bulkPut(
						backup.synthesisRelationships.map((s) => ({
							...s,
							id: makeCopy ? createId('syn') : s.id,
							projectId: targetProjectId,
							classification: s.classification as Parameters<typeof db.synthesisRelationships.put>[0]['classification'],
							paperIds: s.paperIds.map((pid) => paperIdMap.get(pid) ?? pid),
							evidenceRefs: s.evidenceRefs.map((ref) => ({
								...ref,
								paperId: paperIdMap.get(ref.paperId) ?? ref.paperId
							}))
						}))
					);
				}
				if (backup.researchQuestions.length > 0) {
					await db.researchQuestions.bulkPut(
						backup.researchQuestions.map((rq) => ({
							...rq,
							id: makeCopy ? createId('rq') : rq.id,
							projectId: targetProjectId,
							linkedGapIds: rq.linkedGapIds.map((gid) => gapIdMap.get(gid) ?? gid),
							linkedPaperIds: rq.linkedPaperIds.map((pid) => paperIdMap.get(pid) ?? pid)
						}))
					);
				}
			}
		)
	);

	return projectToSave;
}
