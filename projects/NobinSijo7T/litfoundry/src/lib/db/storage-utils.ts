export interface StorageEstimateInfo {
	supported: boolean;
	usageBytes: number | null;
	quotaBytes: number | null;
	usagePercent: number | null;
}

export class StorageQuotaError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'StorageQuotaError';
	}
}

export function isQuotaExceededError(error: unknown): boolean {
	if (!error || typeof error !== 'object') return false;
	const err = error as { name?: string; message?: string; code?: number };
	return (
		err.name === 'QuotaExceededError' ||
		err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
		err.code === 22 ||
		(err.message ? /quota\s*(?:exceeded|reached)|exceeded.*quota/i.test(err.message) : false)
	);
}

export async function runStorageWrite<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (error) {
		if (isQuotaExceededError(error)) {
			throw new StorageQuotaError(
				'Browser storage quota exceeded. Export a backup and remove unused PDFs or projects to free local space.'
			);
		}
		throw error;
	}
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
	if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
		return { supported: false, usageBytes: null, quotaBytes: null, usagePercent: null };
	}
	try {
		const estimate = await navigator.storage.estimate();
		const usageBytes = typeof estimate.usage === 'number' ? estimate.usage : null;
		const quotaBytes = typeof estimate.quota === 'number' ? estimate.quota : null;
		const usagePercent =
			usageBytes !== null && quotaBytes !== null && quotaBytes > 0
				? Math.round((usageBytes / quotaBytes) * 1000) / 10
				: null;
		return {
			supported: true,
			usageBytes,
			quotaBytes,
			usagePercent
		};
	} catch {
		return { supported: false, usageBytes: null, quotaBytes: null, usagePercent: null };
	}
}
