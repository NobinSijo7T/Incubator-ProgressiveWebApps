export type ToolAvailability = 'available' | 'beta' | 'planned';

export interface ResearchTool {
	id: string;
	name: string;
	category: string;
	shortDescription: string;
	detailedDescription: string;
	requiredInputs: string[];
	prerequisites: string[];
	outputs: string[];
	privacyInformation: string;
	limitations: string[];
	availability: ToolAvailability;
	route: string;
	readinessCheck: string;
	nextActions: string[];
}

export const RESEARCH_TOOLS: readonly ResearchTool[] = [
	{
		id: 'library',
		name: 'Paper Library',
		category: 'Document management',
		shortDescription: 'Import and organise papers in a local project.',
		detailedDescription: 'Imports PDFs and bibliographic records while keeping original files in browser storage.',
		requiredInputs: ['A research project', 'PDF, DOI, BibTeX, or RIS input'],
		prerequisites: ['A research project'],
		outputs: ['Paper records', 'Original PDFs', 'Metadata and import status'],
		privacyInformation: 'Imported files stay in this browser unless you explicitly send selected text to an AI provider.',
		limitations: ['Metadata may be incomplete when a PDF has no embedded metadata.'],
		availability: 'available',
		route: 'library',
		readinessCheck: 'projectExists',
		nextActions: ['Process extracted text', 'Analyse eligible papers']
	},
	{
		id: 'extraction',
		name: 'PDF Extraction',
		category: 'Document management',
		shortDescription: 'Convert PDFs into page-aware searchable text.',
		detailedDescription: 'Uses PDF.js to preserve physical page numbers, detect sections, chunk text, and identify scanned documents.',
		requiredInputs: ['Imported PDF'],
		prerequisites: ['Paper imported'],
		outputs: ['Page text', 'Search chunks', 'Extraction status'],
		privacyInformation: 'PDF extraction runs locally in the browser.',
		limitations: ['Scanned PDFs may have little or no extractable text.'],
		availability: 'available',
		route: 'library',
		readinessCheck: 'extractionStatus',
		nextActions: ['Analyse extracted papers']
	},
	{
		id: 'analysis',
		name: 'Paper Analysis',
		category: 'AI research analysis',
		shortDescription: 'Build structured profiles with evidence-backed fields.',
		detailedDescription: 'Extracts objectives, methods, datasets, results, limitations, future work, and reproducibility information.',
		requiredInputs: ['Extracted paper text', 'Available AI provider and model'],
		prerequisites: ['Successful PDF extraction'],
		outputs: ['Structured profile', 'Claims', 'Evidence references'],
		privacyInformation: 'Local WebLLM/Ollama can keep processing local; cloud providers receive bounded paper passages after confirmation.',
		limitations: ['AI output requires review and exact evidence verification.'],
		availability: 'available',
		route: 'analysis',
		readinessCheck: 'analysisStatus',
		nextActions: ['Verify evidence', 'Compare analysed papers']
	},
	{
		id: 'evidence',
		name: 'Evidence Verification',
		category: 'AI research analysis',
		shortDescription: 'Check extracted quotations against page text.',
		detailedDescription: 'Matches each evidence quote to stored page text and keeps verified, unverified, and rejected evidence distinct.',
		requiredInputs: ['Structured paper analysis', 'Stored page text'],
		prerequisites: ['Paper analysis completed'],
		outputs: ['Verification status', 'Evidence review report'],
		privacyInformation: 'Verification is deterministic and local.',
		limitations: ['A correct paraphrase is not treated as a verified direct quotation.'],
		availability: 'available',
		route: 'evidence',
		readinessCheck: 'evidenceStatus',
		nextActions: ['Review rejected evidence', 'Compare papers']
	},
	{
		id: 'comparison',
		name: 'Comparison Matrix',
		category: 'AI research analysis',
		shortDescription: 'Compare fields across analysed papers without hiding omissions.',
		detailedDescription: 'Shows structured fields, context differences, and source evidence across a selected collection.',
		requiredInputs: ['At least two analysed papers'],
		prerequisites: ['Successful extraction', 'Structured analysis profiles'],
		outputs: ['Comparison matrix', 'CSV export', 'Cross-paper synthesis'],
		privacyInformation: 'Matrix rendering and exports are local; synthesis may use the selected AI provider.',
		limitations: ['Different datasets and metrics must not be treated as directly equivalent.'],
		availability: 'available',
		route: 'compare',
		readinessCheck: 'comparisonStatus',
		nextActions: ['Analyse remaining papers', 'Review experimental context']
	},
	{
		id: 'gaps',
		name: 'Research Gap Explorer',
		category: 'AI research analysis',
		shortDescription: 'Identify candidate gaps inside the imported collection.',
		detailedDescription: 'Finds collection-bounded dataset, methodology, population, evaluation, and reproducibility gaps.',
		requiredInputs: ['At least two analysed papers'],
		prerequisites: ['Structured profiles and evidence'],
		outputs: ['Candidate gaps', 'Supporting and counter-evidence', 'Suggested questions'],
		privacyInformation: 'Selected summaries/passages are sent only to the chosen provider after confirmation.',
		limitations: ['A collection gap is not proof that the entire literature lacks the topic.'],
		availability: 'available',
		route: 'gaps',
		readinessCheck: 'gapStatus',
		nextActions: ['Review candidate gaps', 'Formulate research questions']
	},
	{
		id: 'systematic-review',
		name: 'Systematic Review Workspace',
		category: 'Literature review',
		shortDescription: 'Guided protocol, screening, appraisal, and synthesis workflow.',
		detailedDescription: 'Planned structured review workflow with explicit inclusion and exclusion decisions.',
		requiredInputs: ['Review protocol', 'Eligibility criteria'],
		prerequisites: ['A research question'],
		outputs: ['Screening decisions', 'PRISMA counts', 'Review report'],
		privacyInformation: 'Not available in this release.',
		limitations: ['This workflow is not yet implemented.'],
		availability: 'planned',
		route: 'questions',
		readinessCheck: 'planned',
		nextActions: []
	},
	{
		id: 'discovery',
		name: 'Paper Discovery',
		category: 'Research discovery',
		shortDescription: 'Search public scholarly metadata providers.',
		detailedDescription: 'Planned OpenAlex and Crossref discovery with transparent provider attribution.',
		requiredInputs: ['Search topic, question, title, author, or DOI'],
		prerequisites: [],
		outputs: ['Attributed metadata results', 'Optional project imports'],
		privacyInformation: 'Not available in this release.',
		limitations: ['Metadata access does not guarantee lawful full-text access.'],
		availability: 'planned',
		route: 'library',
		readinessCheck: 'planned',
		nextActions: []
	}
];

export function getResearchTool(id: string): ResearchTool | undefined {
	return RESEARCH_TOOLS.find((tool) => tool.id === id);
}
