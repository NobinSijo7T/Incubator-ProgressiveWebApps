import type { z } from 'zod';

export function extractJsonSubstring(rawText: string): string {
	const trimmed = rawText.trim();
	const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
	if (fencedMatch?.[1]) {
		return fencedMatch[1].trim();
	}

	const firstBrace = trimmed.indexOf('{');
	const lastBrace = trimmed.lastIndexOf('}');
	if (firstBrace !== -1 && lastBrace > firstBrace) {
		return trimmed.slice(firstBrace, lastBrace + 1);
	}

	return trimmed;
}

export function parseStructuredOutput<T>(rawText: string, schema: z.ZodType<T>): T {
	const jsonStr = extractJsonSubstring(rawText);
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(jsonStr);
	} catch (error) {
		throw new Error(
			`Model did not return valid JSON: ${error instanceof Error ? error.message : 'Parse failure'}`,
			{ cause: error }
		);
	}

	const result = schema.safeParse(parsedJson);
	if (!result.success) {
		const issues = result.error.issues
			.slice(0, 5)
			.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
			.join('; ');
		throw new Error(`Model JSON failed schema validation: ${issues}`);
	}
	return result.data;
}
