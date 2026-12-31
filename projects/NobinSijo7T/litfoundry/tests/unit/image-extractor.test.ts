import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	downloadImagesAsZip,
	downloadSingleImage,
	extractImagesFromAllPages,
	extractImagesFromPdfPage,
	type ExtractedPdfImage
} from '$lib/pdf/image-extractor';
import type { PDFDocumentProxy } from 'pdfjs-dist';

vi.mock('pdfjs-dist', () => ({
	OPS: {
		paintImageXObject: 85,
		paintInlineImageXObject: 86,
		paintImageXObjectRepeat: 88
	}
}));

function makeMockCanvas() {
	let lastWidth = 0;
	let lastHeight = 0;
	const ctx = {
		drawImage: vi.fn(),
		createImageData: vi.fn((w: number, h: number) => ({
			width: w,
			height: h,
			data: new Uint8ClampedArray(w * h * 4)
		})),
		putImageData: vi.fn()
	};
	return {
		get width() {
			return lastWidth;
		},
		set width(v: number) {
			lastWidth = v;
		},
		get height() {
			return lastHeight;
		},
		set height(v: number) {
			lastHeight = v;
		},
		getContext: vi.fn(() => ctx),
		toDataURL: vi.fn(() => 'data:image/png;base64,iVBORw0KGgo='),
		toBlob: vi.fn((cb: (blob: Blob | null) => void) =>
			cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }))
		)
	};
}

function makeMockPdfDoc(pages: Array<{ fnArray: number[]; argsArray: unknown[][]; objs: Record<string, unknown>; commonObjs?: Record<string, unknown> }>): PDFDocumentProxy {
	return {
		numPages: pages.length,
		getPage: vi.fn(async (pageNum: number) => {
			const spec = pages[pageNum - 1]!;
			const createStore = (data: Record<string, unknown>) => ({
				has: (name: string) => Object.prototype.hasOwnProperty.call(data, name),
				get: (name: string, cb?: (val: unknown) => void) => {
					const val = data[name];
					if (cb) {
						setTimeout(() => cb(val), 0);
						return undefined;
					}
					return val;
				}
			});
			return {
				getOperatorList: async () => ({
					fnArray: spec.fnArray,
					argsArray: spec.argsArray
				}),
				objs: createStore(spec.objs),
				commonObjs: createStore(spec.commonObjs ?? {})
			};
		})
	} as unknown as PDFDocumentProxy;
}

describe('PDF image extraction', () => {
	const originalCreateElement = document.createElement.bind(document);
	const originalCreateObjectURL = URL.createObjectURL;
	const originalRevokeObjectURL = URL.revokeObjectURL;

	beforeEach(() => {
		vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
			if (tagName.toLowerCase() === 'canvas') {
				return makeMockCanvas() as unknown as HTMLElement;
			}
			const el = originalCreateElement(tagName);
			if (tagName.toLowerCase() === 'a') {
				vi.spyOn(el, 'click').mockImplementation(() => undefined);
			}
			return el;
		});
		URL.createObjectURL = vi.fn(() => 'blob:mock-url');
		URL.revokeObjectURL = vi.fn();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		URL.createObjectURL = originalCreateObjectURL;
		URL.revokeObjectURL = originalRevokeObjectURL;
	});

	it('extracts RGBA, RGB, 8-bit grayscale, and 1bpp images while deduplicating and filtering tiny icons', async () => {
		const w = 64;
		const h = 64;
		const pdfDoc = makeMockPdfDoc([
			{
				fnArray: [85, 85, 85, 85, 86, 85, 85, 10],
				argsArray: [
					['img_rgba'],
					['img_rgba'], // duplicate should be skipped
					['img_rgb'],
					['img_gray8'],
					[{ width: w, height: h, kind: 1, data: new Uint8Array(Math.ceil(w / 8) * h).fill(0xaa) }],
					['img_tiny'], // below minDimension
					['g_common'],
					['ignored_op']
				],
				objs: {
					img_rgba: { width: w, height: h, kind: 3, data: new Uint8ClampedArray(w * h * 4).fill(200) },
					img_rgb: { width: w, height: h, kind: 2, data: new Uint8Array(w * h * 3).fill(128) },
					img_gray8: { width: w, height: h, data: new Uint8Array(w * h).fill(90) },
					img_tiny: { width: 16, height: 16, kind: 3, data: new Uint8ClampedArray(16 * 16 * 4) }
				},
				commonObjs: {
					g_common: { width: w, height: h, kind: 3, data: new Uint8ClampedArray(w * h * 4).fill(255) }
				}
			}
		]);

		const images = await extractImagesFromPdfPage(pdfDoc, 1, 'My Test Paper!');
		expect(images).toHaveLength(5);
		expect(images[0]!.fileName).toBe('my-test-paper-p1-img1.png');
		expect(images[0]!.width).toBe(64);
		expect(images[0]!.height).toBe(64);
	});

	it('handles empty/invalid objects, HTMLCanvasElement inputs, and cancellation', async () => {
		const w = 50;
		const h = 50;
		const canvasInput = makeMockCanvas();
		canvasInput.width = w;
		canvasInput.height = h;
		Object.setPrototypeOf(canvasInput, HTMLCanvasElement.prototype);

		const pdfDoc = makeMockPdfDoc([
			{
				fnArray: [85, 85, 85],
				argsArray: [['missing_obj'], ['unsupported'], ['canvas_img']],
				objs: {
					unsupported: { width: 50, height: 50, data: new Uint8Array(3) },
					canvas_img: canvasInput
				}
			},
			{
				fnArray: [85],
				argsArray: [['p2_img']],
				objs: {
					p2_img: { width: w, height: h, kind: 2, data: new Uint8Array(w * h * 3).fill(10) }
				}
			}
		]);

		const progressCalls: Array<[number, number, number]> = [];
		const all = await extractImagesFromAllPages(pdfDoc, '', {
			onProgress: (cur, total, count) => progressCalls.push([cur, total, count])
		});
		expect(all).toHaveLength(2);
		expect(all[0]!.fileName).toBe('paper-p1-img1.png');
		expect(all[1]!.pageNumber).toBe(2);
		expect(progressCalls).toEqual([
			[1, 2, 1],
			[2, 2, 2]
		]);

		const aborted = new AbortController();
		aborted.abort();
		await expect(extractImagesFromAllPages(pdfDoc, 'Abort Test', { signal: aborted.signal })).rejects.toThrow(
			/cancelled/i
		);
		await expect(extractImagesFromPdfPage(pdfDoc, 1, 'Abort Test', { signal: aborted.signal })).rejects.toThrow(
			/cancelled/i
		);
	});

	it('downloads single image and ZIP archive of images', async () => {
		const sample: ExtractedPdfImage = {
			id: 'p-1',
			pageNumber: 1,
			index: 1,
			width: 64,
			height: 64,
			dataUrl: 'data:image/png;base64,abc',
			blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
			fileName: 'sample-p1-img1.png'
		};

		downloadSingleImage(sample);
		expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

		await downloadImagesAsZip([], 'Sample');
		expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

		await downloadImagesAsZip([sample], 'Sample Paper');
		expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
	});
});
