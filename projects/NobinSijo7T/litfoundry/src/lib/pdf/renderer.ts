import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { readBlobAsArrayBuffer } from '$lib/utils/blob';

let rendererWorkerInit = false;

export interface OpenedPdfViewerDoc {
	doc: PDFDocumentProxy;
	close: () => Promise<void>;
}

export async function openPdfDocumentForViewer(blob: Blob): Promise<OpenedPdfViewerDoc> {
	const pdfjsLib = await import('pdfjs-dist');
	if (!rendererWorkerInit && typeof window !== 'undefined') {
		const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
		pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
		rendererWorkerInit = true;
	}
	const buffer = await readBlobAsArrayBuffer(blob);
	const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
	const doc = await task.promise;
	return {
		doc,
		close: () => task.destroy()
	};
}

export async function renderPdfPageToCanvas(
	pdfDoc: PDFDocumentProxy,
	pageNumber: number,
	canvas: HTMLCanvasElement,
	scale: number,
	activeRenderTask?: RenderTask | null
): Promise<RenderTask> {
	if (activeRenderTask) {
		try {
			activeRenderTask.cancel();
		} catch {
			// Ignore cancellation errors on superseded render tasks
		}
	}

	const page = await pdfDoc.getPage(pageNumber);
	const devicePixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
	const viewport = page.getViewport({ scale });

	canvas.width = Math.floor(viewport.width * devicePixelRatio);
	canvas.height = Math.floor(viewport.height * devicePixelRatio);
	canvas.style.width = `${Math.floor(viewport.width)}px`;
	canvas.style.height = `${Math.floor(viewport.height)}px`;

	const context = canvas.getContext('2d');
	if (!context) {
		throw new Error('Could not initialize 2D canvas context for PDF rendering.');
	}

	context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
	const task = page.render({
		canvas,
		canvasContext: context,
		viewport
	});
	await task.promise;
	return task;
}
