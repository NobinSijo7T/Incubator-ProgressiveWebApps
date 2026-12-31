export interface CorpusDocument {
	id: string;
	license: string;
	provenance: string;
	title: string;
	authors: string[];
	year: number;
	pages: string[];
	expected: {
		objectiveSubstring: string;
		objectivePage: number;
		methodologySubstring: string;
		methodologyPage: number;
		dataset: string;
		datasetPage: number;
		findingSubstring: string;
		findingPage: number;
		limitationSubstring: string;
		limitationPage: number;
	};
}

/**
 * Small, legally reusable evaluation corpus authored originally for LitFoundry under CC0-1.0 (Public Domain).
 * Corpus size: 3 synthetic-academic evaluation papers (see corpus.test.ts for documented limitations).
 */
export const EVALUATION_CORPUS: CorpusDocument[] = [
	{
		id: 'cc0-eval-01',
		license: 'CC0-1.0 (Public Domain Dedication)',
		provenance: 'Original evaluation fixture authored for LitFoundry',
		title: 'Deterministic Quote Alignment for Browser-Local Literature Audits',
		authors: ['LitFoundry Evaluation Authors'],
		year: 2026,
		pages: [
			'Abstract\nOur objective is to verify every LLM-extracted research claim directly against PDF page text in the browser.\n\n1. Introduction\nUngrounded summaries introduce silent citation errors.',
			'2. Methodology\nWe apply Unicode NFKC normalization and hyphenation repair before exact substring matching.\nWe evaluated on the OpenQuote-150 benchmark.\n\n3. Results and Limitations\nExact normalization raised verifiable recall from 71% to 94%.\nA primary limitation is that paraphrased claims cannot be auto-verified.'
		],
		expected: {
			objectiveSubstring: 'verify every LLM-extracted research claim directly against PDF page text',
			objectivePage: 1,
			methodologySubstring: 'Unicode NFKC normalization and hyphenation repair',
			methodologyPage: 2,
			dataset: 'OpenQuote-150',
			datasetPage: 2,
			findingSubstring: 'Exact normalization raised verifiable recall from 71% to 94%',
			findingPage: 2,
			limitationSubstring: 'paraphrased claims cannot be auto-verified',
			limitationPage: 2
		}
	},
	{
		id: 'cc0-eval-02',
		license: 'CC0-1.0 (Public Domain Dedication)',
		provenance: 'Original evaluation fixture authored for LitFoundry',
		title: 'Memory-Bounded Chunking for Multi-Page Technical PDFs on Consumer Laptops',
		authors: ['LitFoundry Evaluation Authors'],
		year: 2026,
		pages: [
			'Abstract\nThis study investigates paragraph-aware chunking windows for client-side retrieval on 8 GB RAM laptops.\n\n1. Dataset\nExperiments used the TechManual-80 collection.',
			'2. Methodology\nWe compare fixed 500-character windows against section-aware 750-token estimate chunks with 12% overlap.\n\n3. Findings and Limitations\nSection-aware chunking preserved 91% of complete citation spans.\nLimitation: scanned image PDFs without OCR layers produced zero text chunks.'
		],
		expected: {
			objectiveSubstring: 'paragraph-aware chunking windows for client-side retrieval',
			objectivePage: 1,
			methodologySubstring: 'section-aware 750-token estimate chunks with 12% overlap',
			methodologyPage: 2,
			dataset: 'TechManual-80',
			datasetPage: 1,
			findingSubstring: 'Section-aware chunking preserved 91% of complete citation spans',
			findingPage: 2,
			limitationSubstring: 'scanned image PDFs without OCR layers produced zero text chunks',
			limitationPage: 2
		}
	},
	{
		id: 'cc0-eval-03',
		license: 'CC0-1.0 (Public Domain Dedication)',
		provenance: 'Original evaluation fixture authored for LitFoundry',
		title: 'Separating Experimental Settings in Cross-Paper Synthesis',
		authors: ['LitFoundry Evaluation Authors'],
		year: 2026,
		pages: [
			'Abstract\nThe goal of this work is to prevent false contradiction flags when studies evaluate different datasets or metrics.\n\n1. Background\nComparing raw accuracy with macro-F1 causes misleading rankings.',
			'2. Approach and Results\nWe introduce explicit experimental-context diffs prior to relationship classification on SynthBench-60.\nExplicit context separation reduced false contradiction labels by 68%.\nLimitations include reliance on author-reported dataset descriptions.'
		],
		expected: {
			objectiveSubstring: 'prevent false contradiction flags when studies evaluate different datasets',
			objectivePage: 1,
			methodologySubstring: 'explicit experimental-context diffs prior to relationship classification',
			methodologyPage: 2,
			dataset: 'SynthBench-60',
			datasetPage: 2,
			findingSubstring: 'Explicit context separation reduced false contradiction labels by 68%',
			findingPage: 2,
			limitationSubstring: 'reliance on author-reported dataset descriptions',
			limitationPage: 2
		}
	}
];
