export const base = '';
export const assets = '';
export function asset(file: string): string {
	return `/${file.replace(/^\/+/, '')}`;
}
export function resolve(path: string): string {
	return path;
}
