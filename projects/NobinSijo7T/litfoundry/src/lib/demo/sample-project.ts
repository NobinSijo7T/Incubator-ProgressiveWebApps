import type { LitFoundryDB } from '$lib/db/database';
import { getDatabase } from '$lib/db/database';
import { createProject, savePaperIngestionBundle } from '$lib/db/repositories';
import { chunkPages } from '$lib/pdf/chunker';
import type { PageRecord, PaperRecord, ResearchProject } from '$lib/types/domain';
import { createId, nowIso } from '$lib/utils/id';

/**
 * Generate a valid minimal multi-page PDF binary in pure TypeScript so optional
 * synthetic demonstration data has a real renderable PDF without bundling binaries.
 */
export function buildSyntheticPdfBytes(pagesText: string[]): Uint8Array {
	const escapePdfStr = (s: string) =>
		s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

	const objects: string[] = [];
	const pageObjNums: number[] = [];

	// 1: Catalog, 2: Pages, 3: Font
	objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
	objects.push(''); // placeholder for Pages object (index 1)
	objects.push(
		'3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
	);

	let nextObj = 4;
	for (const pageText of pagesText) {
		const pageObj = nextObj++;
		const contentObj = nextObj++;
		pageObjNums.push(pageObj);

		const wrapLine = (text: string, maxLen = 78): string[] => {
			if (!text.trim()) return [''];
			const words = text.split(/\s+/);
			const out: string[] = [];
			let cur = '';
			for (const w of words) {
				if (cur && cur.length + w.length + 1 > maxLen) {
					out.push(cur);
					cur = w;
				} else {
					cur = cur ? `${cur} ${w}` : w;
				}
			}
			if (cur) out.push(cur);
			return out;
		};

		const lines = pageText.split('\n').flatMap((l) => wrapLine(l)).slice(0, 38);
		const textOps = lines
			.map((line, i) => `1 0 0 1 54 ${740 - i * 16} Tm (${escapePdfStr(line)}) Tj`)
			.join('\n');
		const stream = `BT\n/F1 11 Tf\n${textOps}\nET`;

		objects.push(
			`${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
		);
		objects.push(
			`${contentObj} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
		);
	}

	const kids = pageObjNums.map((n) => `${n} 0 R`).join(' ');
	objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageObjNums.length} >>\nendobj\n`;

	let pdf = '%PDF-1.4\n';
	const offsets: number[] = [0];
	for (const obj of objects) {
		offsets.push(pdf.length);
		pdf += obj;
	}
	const xrefPos = pdf.length;
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (let i = 1; i <= objects.length; i++) {
		pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
	}
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

	return new TextEncoder().encode(pdf);
}

/**
 * Load an explicitly-labelled synthetic demonstration project when requested by the user.
 * Never loaded automatically on startup.
 */
export async function loadSyntheticDemoProject(
	db: LitFoundryDB = getDatabase()
): Promise<ResearchProject> {
	const project = await createProject(
		{
			title: '[Synthetic Demo] Compact Retrieval for Clinical Guidelines',
			description:
				'Clearly labelled synthetic demonstration workspace with two fabricated sample papers for exploring PDF reading, local search, evidence verification, and comparison workflows.',
			researchQuestion:
				'How do compact retrieval-augmented language models perform on localized clinical guideline synthesis compared to fine-tuned baselines?',
			domain: 'Biomedical NLP (Synthetic Sample)',
			objectives: [
				'Compare dataset sizes and evaluation metrics across compact clinical QA systems',
				'Inspect verbatim evidence verification across PDF pages'
			],
			keywords: ['synthetic-demo', 'retrieval', 'clinical-nlp', 'evaluation'],
			isSampleDemo: true
		},
		db
	);

	const ts = nowIso();

	const demoSpecs = [
		{
			title: '[Synthetic Sample] Local Retrieval-Augmented Triage on Open Guidelines',
			authors: ['A. Researcher', 'B. Scientist'],
			year: 2025,
			venue: 'Synthetic Workshop on Local NLP',
			pages: [
				'Abstract\nWe evaluate a lightweight retrieval-augmented generation pipeline for answering primary-care triage questions locally.\nOur objective is to measure factual faithfulness when passages are constrained to verified guideline snippets.\n\n1. Introduction\nLocal deployment avoids sending sensitive patient queries to external servers.',
				'2. Methodology and Datasets\nWe index 420 open primary-care guideline pages using BM25 keyword retrieval with 800-token chunks.\nModels evaluated include Quantized-3B-Instruct against a BM25-only extractive baseline.\nOn the SyntheticTriage-420 dataset, Quantized-3B-Instruct achieved 0.84 citation precision.\n\n3. Limitations\nEvaluation was restricted to English outpatient guidelines and did not test multilingual or pediatric edge cases.'
			]
		},
		{
			title: '[Synthetic Sample] Distilled Encoders for Structured Medical Entity Extraction',
			authors: ['C. Analyst', 'D. Engineer'],
			year: 2026,
			venue: 'Synthetic Journal of Applied Evidence',
			pages: [
				'Abstract\nThis synthetic study compares distilled bi-encoder retrieval with fine-tuned BioMiniLM classifiers on structured entity extraction.\nThe primary research question asks whether hybrid ranking improves recall of contraindication warnings.\n\n1. Dataset\nWe benchmarked on MedExtract-1200 covering 1,200 annotated discharge summaries.',
				'2. Results and Discussion\nThe fine-tuned BioMiniLM model achieved 0.79 macro-F1 on MedExtract-1200 across five diagnostic categories.\nHybrid retrieval improved recall by 6.2 percent over pure lexical search.\n\n3. Limitations and Future Work\nHardware constraints limited batch context length to 1,024 tokens, and temporal drift across guideline revisions remains untested.'
			]
		}
	];

	for (const spec of demoSpecs) {
		const paperId = createId('pap');
		const fileId = createId('file');
		const pdfBytes = buildSyntheticPdfBytes(spec.pages);
		const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

		const pageRecords: PageRecord[] = spec.pages.map((text, idx) => ({
			id: createId('pg'),
			paperId,
			pageNumber: idx + 1,
			text,
			charCount: text.length,
			startOffset: 0,
			endOffset: text.length,
			sectionHeading: idx === 0 ? 'Abstract' : 'Methodology',
			extractionStatus: 'extracted',
			extractedAt: ts
		}));

		const chunks = chunkPages(paperId, pageRecords);

		const paper: PaperRecord = {
			id: paperId,
			projectId: project.id,
			title: spec.title,
			authors: spec.authors,
			year: spec.year,
			doi: null,
			abstract: spec.pages[0]?.split('\n')[1] ?? null,
			journal: spec.venue,
			venue: spec.venue,
			keywords: ['synthetic-demo'],
			references: [],
			pageCount: spec.pages.length,
			fileId,
			fileName: `${paperId}.pdf`,
			fileSize: pdfBytes.byteLength,
			checksum: `synthetic-${paperId}`,
			importStatus: 'ready',
			importError: null,
			metadataStatus: 'user_verified',
			metadataSource: 'Synthetic demonstration sample (not real literature)',
			createdAt: ts,
			updatedAt: ts
		};

		await savePaperIngestionBundle(
			{
				paper,
				file: {
					id: fileId,
					paperId,
					filename: `${paperId}.pdf`,
					blob,
					mimeType: 'application/pdf',
					size: pdfBytes.byteLength,
					checksum: `synthetic-${paperId}`,
					createdAt: ts
				},
				pages: pageRecords,
				chunks
			},
			db
		);
	}

	return project;
}
