import { expect, test } from '@playwright/test';

function buildMinimalPdfBuffer(pagesText: string[]): Buffer {
	const escapePdfStr = (s: string) =>
		s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

	const objects: string[] = [];
	const pageObjNums: number[] = [];
	objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
	objects.push('');
	objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

	let nextObj = 4;
	for (const pageText of pagesText) {
		const pageObj = nextObj++;
		const contentObj = nextObj++;
		pageObjNums.push(pageObj);
		const lines = pageText.split('\n').slice(0, 36);
		const textOps = lines
			.map((line, i) => `1 0 0 1 54 ${740 - i * 16} Tm (${escapePdfStr(line.slice(0, 92))}) Tj`)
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
	return Buffer.from(pdf, 'utf-8');
}

test('full research workflow: create, import PDF, analyze with mocked Ollama, verify, compare, gap review, export & restore', async ({
	page
}) => {
	// Intercept local Ollama REST API requests cleanly in browser
	await page.route('http://localhost:11434/api/tags', async (route) => {
		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				models: [{ name: 'llama3.2:3b', details: { parameter_size: '3.2B' } }]
			})
		});
	});

	await page.route('http://localhost:11434/api/chat', async (route) => {
		const postData = route.request().postDataJSON() as {
			messages?: Array<{ content?: string }>;
		};
		const userPrompt = postData.messages?.[1]?.content ?? '';

		let contentObj: Record<string, unknown>;
		if (userPrompt.includes('Analyze agreements')) {
			const paperIdMatch = userPrompt.match(/"paperId":\s*"([^"]+)"/);
			contentObj = {
				relationships: [
					{
						topic: 'Evaluation Metric Differences',
						classification: 'different_experimental_setting',
						reason: 'Study 1 reports accuracy while Study 2 reports macro-F1.',
						experimentalContextDiffs: ['Different metrics (accuracy vs macro-F1)'],
						citations: [
							{
								paperId: paperIdMatch?.[1] ?? '',
								pageNumber: 2,
								quote: 'achieved 0.88 accuracy on OpenMed-100'
							}
						]
					}
				]
			};
		} else if (userPrompt.includes('Paper Limitations, Datasets & Future Work')) {
			const paperIdMatch = userPrompt.match(/"paperId":\s*"([^"]+)"/);
			contentObj = {
				gaps: [
					{
						title: 'Cross-lingual clinical evaluation absent in selected collection',
						description: 'Both studies in this collection evaluated English-only corpora.',
						whyItMatters: 'Generalizability across languages remains untested.',
						category: 'population',
						origin: 'author_stated',
						evidenceStrength: 'moderate',
						reasoning: 'Explicitly noted in limitations.',
						supportingCitations: [
							{
								paperId: paperIdMatch?.[1] ?? '',
								pageNumber: 2,
								quote: 'evaluated strictly on English clinical notes'
							}
						],
						counterCitations: [],
						relevantLimitations: ['English-only evaluation'],
						suggestedQuestions: ['How does local retrieval perform on Spanish clinical notes?'],
						suggestedDirections: ['Create a bilingual evaluation benchmark']
					}
				]
			};
		} else {
			const isStudyOne = userPrompt.includes('study-one.pdf') || userPrompt.includes('OpenMed-100');
			contentObj = {
				objective: {
					value: isStudyOne
						? 'Evaluate local retrieval precision on OpenMed-100'
						: 'Evaluate distilled encoders on ClinicalSpan-200',
					status: 'supported',
					evidence: [
						{
							pageNumber: 1,
							quote: isStudyOne
								? 'evaluate local retrieval precision for guideline lookup'
								: 'compare distilled encoders for clinical entity extraction'
						}
					]
				},
				problemStatement: { value: null, status: 'not_reported', evidence: [] },
				researchQuestions: { value: null, status: 'not_reported', evidence: [] },
				hypothesis: { value: null, status: 'not_reported', evidence: [] },
				methodology: {
					value: isStudyOne ? 'BM25 chunk retrieval' : 'Distilled bi-encoder ranking',
					status: 'supported',
					evidence: []
				},
				models: {
					value: [isStudyOne ? 'Llama-Local-3B' : 'DistilClin-Encoder'],
					status: 'supported',
					evidence: []
				},
				datasets: {
					value: [isStudyOne ? 'OpenMed-100' : 'ClinicalSpan-200'],
					status: 'supported',
					evidence: []
				},
				datasetSize: { value: null, status: 'not_reported', evidence: [] },
				studyPopulation: { value: 'Outpatient clinical guidelines', status: 'supported', evidence: [] },
				evaluationMetrics: {
					value: [isStudyOne ? 'accuracy' : 'macro-F1'],
					status: 'supported',
					evidence: []
				},
				baselines: { value: null, status: 'not_reported', evidence: [] },
				quantitativeResults: {
					value: [isStudyOne ? '0.88 accuracy' : '0.81 macro-F1'],
					status: 'supported',
					evidence: [
						{
							pageNumber: 2,
							quote: isStudyOne
								? 'achieved 0.88 accuracy on OpenMed-100'
								: 'achieved 0.81 macro-F1 on ClinicalSpan-200'
						}
					]
				},
				qualitativeFindings: {
					value: [isStudyOne ? 'Grounded chunks lowered citation errors' : 'Hybrid ranking improved recall'],
					status: 'supported',
					evidence: []
				},
				limitations: {
					value: ['English-only evaluation'],
					status: 'supported',
					evidence: [
						{
							pageNumber: 2,
							quote: 'evaluated strictly on English clinical notes'
						}
					]
				},
				futureWork: { value: ['Multilingual validation'], status: 'supported', evidence: [] },
				contributions: { value: null, status: 'not_reported', evidence: [] },
				reproducibility: { value: null, status: 'not_reported', evidence: [] }
			};
		}

		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				message: { content: JSON.stringify(contentObj) },
				prompt_eval_count: 150,
				eval_count: 110
			})
		});
	});

	// 1. Application starts on landing page and opens Workspace
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /Verify evidence/i })).toBeVisible();
	await page.getByRole('link', { name: /Open workspace/i }).first().click();
	await expect(page).toHaveURL(/\/workspace\/?$/);

	// 2. Create a research project
	await page.getByRole('button', { name: /Create Research Project/i }).click();
	await page.getByPlaceholder(/Federated Learning/i).fill('E2E Clinical Synthesis');
	await page.getByPlaceholder(/What gap or synthesis question/i).fill('How do local models compare?');
	await page.getByRole('button', { name: /^Create Project$/i }).click();
	await expect(page.getByRole('heading', { name: 'E2E Clinical Synthesis' })).toBeVisible();

	// 3. Import two valid PDFs and verify text extraction completes
	await page.getByRole('button', { name: 'Paper Library' }).click();
	const pdf1 = buildMinimalPdfBuffer([
		'Abstract\nWe evaluate local retrieval precision for guideline lookup in primary care.',
		'Results\nOur pipeline achieved 0.88 accuracy on OpenMed-100.\nLimitations: evaluated strictly on English clinical notes.'
	]);
	const pdf2 = buildMinimalPdfBuffer([
		'Abstract\nWe compare distilled encoders for clinical entity extraction.',
		'Results\nOur encoder achieved 0.81 macro-F1 on ClinicalSpan-200.\nLimitations: evaluated strictly on English clinical notes.'
	]);

	const fileInput = page.locator('input[type="file"][accept*="pdf"]');
	await fileInput.setInputFiles([
		{ name: 'study-one.pdf', mimeType: 'application/pdf', buffer: pdf1 },
		{ name: 'study-two.pdf', mimeType: 'application/pdf', buffer: pdf2 }
	]);

	await expect(page.getByText('2 PDF pages').first()).toBeVisible({ timeout: 20000 });

	// 4. Edit paper metadata
	await page.locator('button[aria-label^="Edit metadata for"]').first().click();
	const titleInput = page.locator('label:has-text("Title") input');
	await titleInput.fill('Local Retrieval Precision Study');
	await page.getByRole('button', { name: 'Save Metadata' }).click();
	await expect(page.getByText('Local Retrieval Precision Study')).toBeVisible();

	// 5. Open Settings, verify switching across providers works, then select Ollama model
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await expect(page.getByText(/Connected to Ollama/i)).toBeVisible();
	await page.getByRole('button', { name: /Groq API/i }).click();
	await expect(page.getByRole('button', { name: /Groq API/i })).toHaveAttribute('aria-pressed', 'true');
	await page.getByRole('button', { name: /Google Gemini/i }).click();
	await expect(page.getByRole('button', { name: /Google Gemini/i })).toHaveAttribute('aria-pressed', 'true');
	await page.getByRole('button', { name: /Ollama \(Local\)/i }).click();
	await expect(page.getByRole('button', { name: /Ollama \(Local\)/i })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByText(/Connected to Ollama/i)).toBeVisible();
	await expect(page.locator('select option[value="llama3.2:3b"]')).toBeAttached();

	// 6. Run Analysis against mocked Ollama and verify structured findings & verified quotes
	await page.getByRole('button', { name: 'Analysis' }).click();
	await page.getByRole('button', { name: 'Analyze Pending' }).click();
	await expect(page.getByText('Verified Quote').first()).toBeVisible({ timeout: 15000 });

	// 7. Click verified evidence to jump to exact PDF page in Reader
	await page.getByRole('button', { name: /Inspect PDF p\.2/i }).first().click();
	await expect(page.getByText('PDF Page 2 / 2')).toBeVisible();
	await expect(page.locator('canvas')).toBeVisible();

	// 8. Compare multiple papers
	await page.getByRole('button', { name: 'Comparison Matrix' }).click();
	await expect(page.getByText('Experimental Context Notice:')).toBeVisible();
	await page.getByRole('button', { name: 'Synthesize Papers' }).click();
	await expect(page.getByText('Evaluation Metric Differences')).toBeVisible({ timeout: 10000 });

	// 9. Discover and accept research gaps
	await page.getByRole('button', { name: 'Research Gaps' }).click();
	await page.getByRole('button', { name: 'Discover Candidate Gaps' }).click();
	await expect(
		page.getByText('Cross-lingual clinical evaluation absent in selected collection')
	).toBeVisible({ timeout: 10000 });
	await page.getByRole('button', { name: 'Accept' }).first().click();

	// 10. Export JSON backup and restore as copy
	await page.getByRole('button', { name: 'Export Centre' }).click();
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Export JSON Backup' }).click()
	]);
	const backupPath = await download.path();
	expect(backupPath).toBeTruthy();

	const backupInput = page.locator('input[type="file"][accept*=".json"]');
	await backupInput.setInputFiles(backupPath!);
	await expect(page.getByText(/Validated Backup: E2E Clinical Synthesis/i)).toBeVisible();
	await page.getByRole('button', { name: 'Import as New Copy' }).click();
	await expect(page.getByText(/Restored project/i)).toBeVisible();

	// 11. Reload page and verify persistence in IndexedDB
	await page.reload();
	await expect(page.locator('select[aria-label="Active research project"]')).toContainText(
		'E2E Clinical Synthesis'
	);
});
