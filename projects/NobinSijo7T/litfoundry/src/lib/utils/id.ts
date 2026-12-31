export function createId(prefix = ''): string {
	const raw =
		typeof globalThis.crypto?.randomUUID === 'function'
			? globalThis.crypto.randomUUID()
			: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
	return prefix ? `${prefix}_${raw}` : raw;
}

export function nowIso(): string {
	return new Date().toISOString();
}
