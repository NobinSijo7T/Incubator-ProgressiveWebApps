import JSZip from 'jszip';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

export interface ExtractedPdfImage {
	id: string;
	pageNumber: number;
	index: number;
	width: number;
	height: number;
	dataUrl: string;
	blob: Blob;
	fileName: string;
}

export interface ExtractImagesOptions {
	minDimension?: number;
	signal?: AbortSignal;
	onProgress?: (currentPage: number, totalPages: number, extractedCount: number) => void;
}

interface RawPdfImage {
	width?: number;
	height?: number;
	data?: Uint8Array | Uint8ClampedArray;
	kind?: number; // 1 = GRAYSCALE_1BPP, 2 = RGB_24BPP, 3 = RGBA_32BPP
	bitmap?: ImageBitmap;
}

function slugifyFileName(value: string): string {
	const cleaned = value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
	return cleaned || 'paper';
}

function getPdfObject(
	page: PDFPageProxy,
	objName: string
): Promise<unknown> {
	return new Promise((resolve) => {
		const store = objName.startsWith('g_') ? page.commonObjs : page.objs;
		if (!store) {
			resolve(null);
			return;
		}
		try {
			if (store.has(objName)) {
				resolve(store.get(objName));
				return;
			}
			// Wait briefly for lazily resolved image object
			let settled = false;
			const timer = setTimeout(() => {
				if (!settled) {
					settled = true;
					resolve(null);
				}
			}, 1500);
			store.get(objName, (data: unknown) => {
				if (!settled) {
					settled = true;
					clearTimeout(timer);
					resolve(data);
				}
			});
		} catch {
			resolve(null);
		}
	});
}

async function rawImageToPng(
	imgObj: unknown
): Promise<{ width: number; height: number; dataUrl: string; blob: Blob } | null> {
	if (!imgObj || typeof imgObj !== 'object') return null;

	const candidate = imgObj as RawPdfImage;
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	// Case 1: ImageBitmap (modern PDF.js output)
	if (typeof ImageBitmap !== 'undefined' && imgObj instanceof ImageBitmap) {
		canvas.width = imgObj.width;
		canvas.height = imgObj.height;
		ctx.drawImage(imgObj, 0, 0);
	} else if (candidate.bitmap && typeof ImageBitmap !== 'undefined' && candidate.bitmap instanceof ImageBitmap) {
		canvas.width = candidate.bitmap.width;
		canvas.height = candidate.bitmap.height;
		ctx.drawImage(candidate.bitmap, 0, 0);
	} else if (typeof HTMLCanvasElement !== 'undefined' && imgObj instanceof HTMLCanvasElement) {
		canvas.width = imgObj.width;
		canvas.height = imgObj.height;
		ctx.drawImage(imgObj, 0, 0);
	} else if (typeof HTMLImageElement !== 'undefined' && imgObj instanceof HTMLImageElement) {
		canvas.width = imgObj.naturalWidth || imgObj.width;
		canvas.height = imgObj.naturalHeight || imgObj.height;
		ctx.drawImage(imgObj, 0, 0);
	} else if (candidate.data && candidate.width && candidate.height) {
		const { width, height, data, kind } = candidate;
		canvas.width = width;
		canvas.height = height;
		const imageData = ctx.createImageData(width, height);
		const dest = imageData.data;
		const pixelCount = width * height;

		if (data.length === pixelCount * 4 || kind === 3) {
			dest.set(data.subarray(0, pixelCount * 4));
		} else if (data.length === pixelCount * 3 || kind === 2) {
			let srcIdx = 0;
			let dstIdx = 0;
			for (let i = 0; i < pixelCount; i++) {
				dest[dstIdx++] = data[srcIdx++] ?? 0;
				dest[dstIdx++] = data[srcIdx++] ?? 0;
				dest[dstIdx++] = data[srcIdx++] ?? 0;
				dest[dstIdx++] = 255;
			}
		} else if (data.length === pixelCount) {
			let dstIdx = 0;
			for (let i = 0; i < pixelCount; i++) {
				const v = data[i] ?? 0;
				dest[dstIdx++] = v;
				dest[dstIdx++] = v;
				dest[dstIdx++] = v;
				dest[dstIdx++] = 255;
			}
		} else if (kind === 1) {
			// GRAYSCALE_1BPP packed bits
			let dstIdx = 0;
			const rowBytes = Math.ceil(width / 8);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const byte = data[y * rowBytes + (x >> 3)] ?? 0;
					const bit = (byte >> (7 - (x & 7))) & 1;
					const v = bit ? 255 : 0;
					dest[dstIdx++] = v;
					dest[dstIdx++] = v;
					dest[dstIdx++] = v;
					dest[dstIdx++] = 255;
				}
			}
		} else {
			return null;
		}
		ctx.putImageData(imageData, 0, 0);
	} else {
		return null;
	}

	if (canvas.width <= 0 || canvas.height <= 0) return null;

	const dataUrl = canvas.toDataURL('image/png');
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
	if (!blob) return null;

	return {
		width: canvas.width,
		height: canvas.height,
		dataUrl,
		blob
	};
}

export async function extractImagesFromPdfPage(
	pdfDoc: PDFDocumentProxy,
	pageNumber: number,
	paperTitle: string,
	options: ExtractImagesOptions = {}
): Promise<ExtractedPdfImage[]> {
	const minDimension = options.minDimension ?? 48;
	const slug = slugifyFileName(paperTitle);
	const clampedPage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
	const pdfjsLib = await import('pdfjs-dist');
	const OPS = pdfjsLib.OPS;

	const page = await pdfDoc.getPage(clampedPage);
	const opList = await page.getOperatorList();
	const seenNames = new Set<string>();
	const results: ExtractedPdfImage[] = [];
	let imgIndex = 0;

	const imageOpCodes = new Set<number>(
		[
			OPS.paintImageXObject,
			OPS.paintInlineImageXObject,
			OPS.paintImageXObjectRepeat
		].filter((code): code is number => typeof code === 'number')
	);

	for (let i = 0; i < opList.fnArray.length; i++) {
		if (options.signal?.aborted) {
			throw new DOMException('Image extraction cancelled.', 'AbortError');
		}
		const fn = opList.fnArray[i];
		if (fn === undefined || !imageOpCodes.has(fn)) continue;

		const args = opList.argsArray[i];
		const rawArg = args?.[0];
		let imgObj: unknown = null;

		if (typeof rawArg === 'string') {
			if (seenNames.has(rawArg)) continue;
			seenNames.add(rawArg);
			imgObj = await getPdfObject(page, rawArg);
		} else if (rawArg && typeof rawArg === 'object') {
			imgObj = rawArg;
		}

		if (!imgObj) continue;

		const converted = await rawImageToPng(imgObj);
		if (!converted) continue;
		if (converted.width < minDimension || converted.height < minDimension) continue;

		imgIndex += 1;
		results.push({
			id: `${slug}-p${clampedPage}-img${imgIndex}`,
			pageNumber: clampedPage,
			index: imgIndex,
			width: converted.width,
			height: converted.height,
			dataUrl: converted.dataUrl,
			blob: converted.blob,
			fileName: `${slug}-p${clampedPage}-img${imgIndex}.png`
		});
	}

	return results;
}

export async function extractImagesFromAllPages(
	pdfDoc: PDFDocumentProxy,
	paperTitle: string,
	options: ExtractImagesOptions = {}
): Promise<ExtractedPdfImage[]> {
	const allImages: ExtractedPdfImage[] = [];
	const totalPages = pdfDoc.numPages;

	for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
		if (options.signal?.aborted) {
			throw new DOMException('Image extraction cancelled.', 'AbortError');
		}
		const pageImages = await extractImagesFromPdfPage(pdfDoc, pageNumber, paperTitle, options);
		allImages.push(...pageImages);
		options.onProgress?.(pageNumber, totalPages, allImages.length);
	}

	return allImages;
}

export function downloadSingleImage(image: ExtractedPdfImage): void {
	const url = URL.createObjectURL(image.blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = image.fileName;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadImagesAsZip(
	images: ExtractedPdfImage[],
	paperTitle: string
): Promise<void> {
	if (images.length === 0) return;
	const zip = new JSZip();
	for (const image of images) {
		zip.file(image.fileName, image.blob);
	}
	const zipBlob = await zip.generateAsync({ type: 'blob' });
	const url = URL.createObjectURL(zipBlob);
	const link = document.createElement('a');
	link.href = url;
	link.download = `${slugifyFileName(paperTitle)}-images.zip`;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
