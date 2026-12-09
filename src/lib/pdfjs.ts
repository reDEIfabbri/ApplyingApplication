// pdf.js setup and helpers for rendering pages and reading the text layer.
// The legacy build is used for compatibility with older macOS WebViews.

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/types/src/display/api';
import type { PageGeom } from './types';
import { textRunsFromItems, type TextRun } from './detect';
import { extractSegments, findCells, type Cell, type OpCodes } from './tables';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

export type { PDFDocumentProxy, PDFPageProxy };

export class PasswordProtectedError extends Error {}

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js transfers (detaches) the buffer it gets
    enableXfa: false,
    wasmUrl: `${ASSETS}wasm/`,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    iccUrl: `${ASSETS}iccs/`,
  });
  task.onPassword = () => {
    task.destroy();
  };
  try {
    return await task.promise;
  } catch (e) {
    if ((e as { name?: string })?.name === 'PasswordException') throw new PasswordProtectedError('password');
    throw e;
  }
}

export function pageGeom(page: PDFPageProxy): PageGeom {
  const [x1, y1, x2, y2] = page.view;
  return { view: [x1, y1, x2, y2], rotate: page.rotate };
}

/**
 * Renders a page into `canvas`. `scale` is CSS pixels per point; the canvas is
 * sized for the device pixel ratio. `extraRotation` is added to the page's own.
 */
export function renderPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  extraRotation = 0,
  pixelRatio = window.devicePixelRatio || 1,
): { promise: Promise<void>; cancel(): void } {
  const viewport = page.getViewport({ scale: scale * pixelRatio, rotation: (page.rotate + extraRotation) % 360 });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const task = page.render({ canvas, viewport });
  return { promise: task.promise, cancel: () => task.cancel() };
}

/** Text runs of a page in viewport space (scale 1), horizontal text only. */
export async function textRuns(page: PDFPageProxy): Promise<TextRun[]> {
  const content = await page.getTextContent();
  return textRunsFromItems(content.items as Parameters<typeof textRunsFromItems>[0], page.getViewport({ scale: 1 }).transform);
}

/** Table cells drawn on a page (viewport space, scale 1). */
export async function tableCells(page: PDFPageProxy): Promise<Cell[]> {
  const ops = await page.getOperatorList();
  const { h, v } = extractSegments(ops.fnArray, ops.argsArray, page.getViewport({ scale: 1 }).transform, pdfjs.OPS as unknown as OpCodes);
  return findCells(h, v);
}
