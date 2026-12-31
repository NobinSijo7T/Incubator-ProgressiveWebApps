import { normalizeDoi } from '$lib/metadata/doi';
import type { PaperRecord } from '$lib/types/domain';

export interface BibtexEntry {
	entryType: string;
	citationKey: string;
	title: string;
	authors: string[];
	year: number | null;
	doi: string | null;
	journal: string | null;
	venue: string | null;
	abstract: string | null;
	keywords: string[];
}

function unbrace(val: string): string {
	let out = val.trim();
	if (
		(out.startsWith('{') && out.endsWith('}')) ||
		(out.startsWith('"') && out.endsWith('"'))
	) {
		out = out.slice(1, -1);
	}
	return out.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

function parseFields(body: string): Record<string, string> {
	const fields: Record<string, string> = {};
	let i = 0;
	const len = body.length;

	while (i < len) {
		while (i < len && /[\s,]/.test(body[i]!)) i++;
		if (i >= len) break;

		const keyStart = i;
		while (i < len && /[a-zA-Z0-9_-]/.test(body[i]!)) i++;
		const key = body.slice(keyStart, i).toLowerCase();
		while (i < len && /\s/.test(body[i]!)) i++;
		if (body[i] !== '=') {
			while (i < len && body[i] !== ',') i++;
			continue;
		}
		i++; // skip '='
		while (i < len && /\s/.test(body[i]!)) i++;
		if (i >= len) break;

		let value: string;
		const opener = body[i];
		if (opener === '{') {
			let depth = 0;
			const start = i;
			while (i < len) {
				if (body[i] === '{') depth++;
				else if (body[i] === '}') {
					depth--;
					if (depth === 0) {
						i++;
						break;
					}
				}
				i++;
			}
			value = body.slice(start, i);
		} else if (opener === '"') {
			const start = i;
			i++;
			while (i < len) {
				if (body[i] === '"' && body[i - 1] !== '\\') {
					i++;
					break;
				}
				i++;
			}
			value = body.slice(start, i);
		} else {
			const start = i;
			while (i < len && body[i] !== ',') i++;
			value = body.slice(start, i);
		}

		if (key) {
			fields[key] = unbrace(value);
		}
	}

	return fields;
}

export function parseBibtex(input: string): BibtexEntry[] {
	const entries: BibtexEntry[] = [];
	let i = 0;
	const len = input.length;

	while (i < len) {
		const atIdx = input.indexOf('@', i);
		if (atIdx === -1) break;
		let cursor = atIdx + 1;
		while (cursor < len && /[a-zA-Z]/.test(input[cursor]!)) cursor++;
		const entryType = input.slice(atIdx + 1, cursor).toLowerCase();
		while (cursor < len && /\s/.test(input[cursor]!)) cursor++;
		if (input[cursor] !== '{' && input[cursor] !== '(') {
			i = cursor + 1;
			continue;
		}
		const openChar = input[cursor]!;
		const closeChar = openChar === '{' ? '}' : ')';
		cursor++;
		let depth = 1;
		const bodyStart = cursor;
		while (cursor < len && depth > 0) {
			if (input[cursor] === openChar) depth++;
			else if (input[cursor] === closeChar) depth--;
			cursor++;
		}
		const rawBody = input.slice(bodyStart, cursor - 1);
		i = cursor;

		if (!entryType || entryType === 'comment' || entryType === 'preamble' || entryType === 'string') {
			continue;
		}

		const firstComma = rawBody.indexOf(',');
		if (firstComma === -1) continue;
		const citationKey = rawBody.slice(0, firstComma).trim();
		const fields = parseFields(rawBody.slice(firstComma + 1));
		const title = fields.title?.trim();
		if (!title) continue;

		const authors = (fields.author ?? '')
			.split(/\s+and\s+/i)
			.map((a) => a.trim())
			.filter(Boolean);

		const yearNum = fields.year ? Number.parseInt(fields.year, 10) : NaN;
		const keywords = (fields.keywords ?? '')
			.split(/[,;]/)
			.map((k) => k.trim())
			.filter(Boolean);

		entries.push({
			entryType,
			citationKey,
			title,
			authors,
			year: Number.isFinite(yearNum) ? yearNum : null,
			doi: fields.doi ? normalizeDoi(fields.doi) : null,
			journal: fields.journal ?? null,
			venue: fields.booktitle ?? fields.journal ?? null,
			abstract: fields.abstract ?? null,
			keywords
		});
	}

	return entries;
}

export function formatPaperAsBibtex(paper: PaperRecord): string {
	const firstAuthorLast = (paper.authors[0] ?? 'unknown')
		.split(/\s+/)
		.pop()
		?.toLowerCase()
		.replace(/[^a-z0-9]/g, '') || 'paper';
	const yearPart = paper.year ?? 'nd';
	const key = `${firstAuthorLast}${yearPart}_${paper.id.slice(-4)}`;
	const entryType = paper.venue && !paper.journal ? 'inproceedings' : 'article';

	const lines: string[] = [`@${entryType}{${key},`];
	lines.push(`  title = {${paper.title}},`);
	if (paper.authors.length > 0) {
		lines.push(`  author = {${paper.authors.join(' and ')}},`);
	}
	if (paper.year !== null) {
		lines.push(`  year = {${paper.year}},`);
	}
	if (paper.journal) {
		lines.push(`  journal = {${paper.journal}},`);
	} else if (paper.venue) {
		lines.push(`  booktitle = {${paper.venue}},`);
	}
	if (paper.doi) {
		lines.push(`  doi = {${paper.doi}},`);
	}
	if (paper.keywords.length > 0) {
		lines.push(`  keywords = {${paper.keywords.join(', ')}},`);
	}
	lines.push('}');
	return lines.join('\n');
}
