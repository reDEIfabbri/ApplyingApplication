// Builds the final submission PDF (SPEC §3.4–3.6) with pdf-lib.
// Pure with respect to the DOM: raster work (image compression, rasterising
// PDFs pdf-lib cannot read) is done by the caller and passed in prepared.

import { degrees, LineCapStyle, PDFDocument, PDFPage, rgb, type PDFFont, type PDFImage } from 'pdf-lib';
import { fontkit } from './font';
import {
  A4_H,
  A4_W,
  a4For,
  fitInside,
  IMAGE_MARGIN,
  isA4,
  normRotation,
  rotatedAnchor,
  viewportToPdf,
  viewportXAngle,
} from './geometry';
import { layoutText, PAD_X, type FontMetrics } from './textLayout';
import type { Overlay, PageGeom } from './types';

/** A page that goes into the output as-is or normalised to A4. */
export type OutputPage =
  | { kind: 'pdf'; docKey: string; index: number; rotation: number }
  | { kind: 'image'; jpeg: Uint8Array; width: number; height: number };

export interface PreparedSignature {
  bytes: Uint8Array;
  type: 'png' | 'jpg';
}

export interface FormInput {
  /** Original form PDF, or null if it had to be rasterised. */
  bytes: Uint8Array | null;
  /** Used instead of `bytes` when the form PDF cannot be edited (e.g. encrypted). */
  rasterPages?: { jpeg: Uint8Array; width: number; height: number }[];
  pages: PageGeom[];
  overlays: Overlay[];
  signatures: Record<string, PreparedSignature>;
}

export interface ExportInput {
  form: FormInput | null;
  /** Proof PDFs pdf-lib can read, by key. */
  pdfs: Record<string, Uint8Array>;
  /** Proof pages in submission order. */
  proofPages: OutputPage[];
  font: { bytes: Uint8Array; metrics: FontMetrics };
  /** Files embedded into the PDF (e.g. the machine-readable form data). */
  attachments?: { name: string; bytes: Uint8Array; mimeType: string; description: string }[];
}

function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return rgb(0, 0, 0);
  return rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255);
}

/** True if pdf-lib can load and modify the PDF (not encrypted, not broken). */
export async function canEditPdf(bytes: Uint8Array): Promise<boolean> {
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    return !doc.isEncrypted && doc.getPageCount() > 0;
  } catch {
    return false;
  }
}

/** Draws all overlays of one form page onto `page`, whose geometry is `geom`. */
export function drawOverlays(
  page: PDFPage,
  geom: PageGeom,
  overlays: Overlay[],
  font: PDFFont,
  metrics: FontMetrics,
  images: Record<string, PDFImage>,
) {
  const at = (x: number, y: number) => {
    const [px, py] = viewportToPdf(geom, x, y);
    return { x: px, y: py };
  };
  const angle = viewportXAngle(geom);
  for (const o of overlays) {
    switch (o.kind) {
      case 'text': {
        if (!o.text.trim()) break;
        const layout = layoutText(o.text, o.w, o.h, o.fontSize, metrics);
        layout.lines.forEach((line, i) => {
          if (!line) return;
          page.drawText(line, {
            ...at(o.x + PAD_X, o.y + layout.baselines[i]),
            size: layout.fontSize,
            font,
            color: hexToRgb(o.color),
            rotate: degrees(angle),
          });
        });
        break;
      }
      case 'x': {
        const h = o.size / 2;
        const thickness = Math.max(0.9, o.size * 0.12);
        for (const [a, b] of [
          [at(o.x - h, o.y - h), at(o.x + h, o.y + h)],
          [at(o.x - h, o.y + h), at(o.x + h, o.y - h)],
        ]) {
          page.drawLine({ start: a, end: b, thickness, color: hexToRgb(o.color), lineCap: LineCapStyle.Round });
        }
        break;
      }
      case 'underline':
        page.drawLine({
          start: at(o.x1, o.y),
          end: at(o.x2, o.y),
          thickness: 1,
          color: hexToRgb(o.color),
          lineCap: LineCapStyle.Round,
        });
        break;
      case 'signature': {
        const img = images[o.id];
        if (!img) break;
        // Anchor at the visual bottom-left corner, rotate with the page.
        page.drawImage(img, { ...at(o.x, o.y + o.h), width: o.w, height: o.h, rotate: degrees(angle) });
        break;
      }
    }
  }
}

/** Creates the filled form as its own PDF (overlays flattened into page content). */
async function buildFilledForm(form: FormInput, fontInput: ExportInput['font']): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontInput.bytes, { subset: false });

  let pages: PDFPage[];
  let geoms: PageGeom[];
  if (form.bytes) {
    const src = await PDFDocument.load(form.bytes, { updateMetadata: false });
    pages = await doc.copyPages(src, src.getPageIndices());
    pages.forEach((p) => doc.addPage(p));
    geoms = form.pages;
  } else {
    // Rasterised fallback: one image per page, already in viewport orientation.
    pages = [];
    geoms = [];
    for (const r of form.rasterPages ?? []) {
      const g = form.pages[pages.length];
      const vw = g.rotate % 180 === 0 ? g.view[2] - g.view[0] : g.view[3] - g.view[1];
      const vh = g.rotate % 180 === 0 ? g.view[3] - g.view[1] : g.view[2] - g.view[0];
      const page = doc.addPage([vw, vh]);
      page.drawImage(await doc.embedJpg(r.jpeg), { x: 0, y: 0, width: vw, height: vh });
      pages.push(page);
      geoms.push({ view: [0, 0, vw, vh], rotate: 0 });
    }
  }

  const images: Record<string, PDFImage> = {};
  for (const o of form.overlays) {
    if (o.kind !== 'signature') continue;
    const s = form.signatures[o.id];
    if (s) images[o.id] = s.type === 'png' ? await doc.embedPng(s.bytes) : await doc.embedJpg(s.bytes);
  }
  pages.forEach((page, i) => {
    const own = form.overlays.filter((o) => o.page === i);
    if (own.length) drawOverlays(page, geoms[i], own, font, fontInput.metrics, images);
  });
  return doc;
}

/** Appends page `index` of `src` to `out`, normalised to A4 (SPEC §3.4). */
async function appendPdfPage(out: PDFDocument, src: PDFDocument, index: number, extraRotation: number) {
  const page = src.getPage(index);
  const crop = page.getCropBox();
  const rot = normRotation(page.getRotation().angle + extraRotation);
  const [dispW, dispH] = rot % 180 === 0 ? [crop.width, crop.height] : [crop.height, crop.width];

  if (isA4(dispW, dispH)) {
    const [copy] = await out.copyPages(src, [index]);
    copy.setRotation(degrees(rot));
    out.addPage(copy);
    return;
  }
  // Non-A4: embed as vector XObject, scale to fit and centre on a fresh A4 page.
  const embedded = await out.embedPage(page, {
    left: crop.x,
    bottom: crop.y,
    right: crop.x + crop.width,
    top: crop.y + crop.height,
  });
  const [pw, ph] = a4For(dispW, dispH);
  const fit = fitInside(dispW, dispH, pw, ph);
  const target = out.addPage([pw, ph]);
  const x = (pw - fit.width) / 2;
  const y = (ph - fit.height) / 2;
  const anchor = rotatedAnchor(crop.width * fit.scale, crop.height * fit.scale, rot, x, y);
  target.drawPage(embedded, {
    x: anchor.x,
    y: anchor.y,
    width: crop.width * fit.scale,
    height: crop.height * fit.scale,
    rotate: degrees(anchor.rotate),
  });
}

async function appendImagePage(out: PDFDocument, jpeg: Uint8Array, width: number, height: number) {
  const [pw, ph] = a4For(width, height);
  const fit = fitInside(width, height, pw - 2 * IMAGE_MARGIN, ph - 2 * IMAGE_MARGIN);
  const page = out.addPage([pw, ph]);
  page.drawImage(await out.embedJpg(jpeg), {
    x: (pw - fit.width) / 2,
    y: (ph - fit.height) / 2,
    width: fit.width,
    height: fit.height,
  });
}

export async function buildApplicationPdf(input: ExportInput): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setTitle('Application');
  out.setCreator('Application Assembler');
  out.setProducer('Application Assembler');

  if (input.form) {
    const filled = await buildFilledForm(input.form, input.font);
    // Round-trip so the filled form behaves like any other source PDF.
    const filledDoc = await PDFDocument.load(await filled.save());
    for (const i of filledDoc.getPageIndices()) await appendPdfPage(out, filledDoc, i, 0);
  }

  const loaded = new Map<string, PDFDocument>();
  for (const p of input.proofPages) {
    if (p.kind === 'image') {
      await appendImagePage(out, p.jpeg, p.width, p.height);
      continue;
    }
    let src = loaded.get(p.docKey);
    if (!src) {
      src = await PDFDocument.load(input.pdfs[p.docKey], { updateMetadata: false });
      loaded.set(p.docKey, src);
    }
    await appendPdfPage(out, src, p.index, p.rotation);
  }

  if (out.getPageCount() === 0) out.addPage([A4_W, A4_H]);
  const now = new Date();
  for (const a of input.attachments ?? []) {
    await out.attach(a.bytes, a.name, {
      mimeType: a.mimeType,
      description: a.description,
      creationDate: now,
      modificationDate: now,
    });
  }
  return out.save({ useObjectStreams: true });
}
