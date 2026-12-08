import { describe, expect, it } from 'vitest';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import { buildApplicationPdf, canEditPdf } from './exportPdf';
import { fontBytes, metrics, openWithPdfjs, TINY_JPEG } from './testUtils';
import { layoutText, PAD_X, singleLineBoxHeight } from './textLayout';
import type { Overlay, PageGeom } from './types';

async function makePdf(sizes: [number, number][], rotate = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  for (const [w, h] of sizes) {
    const p = doc.addPage([w, h]);
    p.drawText('Név: ........................', { x: 50, y: h - 100, size: 12, font });
    p.setRotation(degrees(rotate));
  }
  return doc.save();
}

async function geomsOf(bytes: Uint8Array): Promise<PageGeom[]> {
  const doc = await openWithPdfjs(bytes);
  const out: PageGeom[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    out.push({ view: p.view as PageGeom['view'], rotate: p.rotate });
  }
  return out;
}

const font = { bytes: fontBytes, metrics };

describe('buildApplicationPdf', () => {
  for (const rotate of [0, 90]) {
    it(`writes overlay text where the preview shows it (page rotation ${rotate})`, async () => {
      const formBytes = await makePdf([[595.28, 841.89]], rotate);
      const pages = await geomsOf(formBytes);
      const text: Overlay = {
        id: 't1',
        kind: 'text',
        page: 0,
        x: 80,
        y: 120,
        w: 300,
        h: singleLineBoxHeight(12),
        text: 'Kőszegi Győző Ű',
        fontSize: 12,
        color: '#1b2a6b',
      };
      const overlays: Overlay[] = [
        text,
        { id: 'x1', kind: 'x', page: 0, x: 200, y: 300, size: 9, color: '#000000' },
        { id: 'u1', kind: 'underline', page: 0, x1: 100, x2: 160, y: 400, color: '#000000' },
      ];
      const out = await buildApplicationPdf({
        form: { bytes: formBytes, pages, overlays, signatures: {} },
        pdfs: {},
        proofPages: [],
        font,
      });

      const doc = await openWithPdfjs(out);
      expect(doc.numPages).toBe(1);
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 1 });
      const items = (await page.getTextContent()).items as { str: string; transform: number[] }[];
      const item = items.find((i) => i.str.includes('Győző'));
      expect(item, 'overlay text present with Hungarian characters').toBeTruthy();
      expect(item!.str).toBe('Kőszegi Győző Ű');
      // Position in viewport space = what the user saw in the preview.
      const [vx, vy] = vp.convertToViewportPoint(item!.transform[4], item!.transform[5]);
      const layout = layoutText(text.text, text.w, text.h, text.fontSize, metrics);
      expect(vx).toBeCloseTo(text.x + PAD_X, 1);
      expect(vy).toBeCloseTo(text.y + layout.baselines[0], 1);
    });
  }

  it('normalises proof pages to A4 and keeps the order', async () => {
    const letter = await makePdf([[612, 792]]);
    const a4landscape = await makePdf([[841.89, 595.28]]);
    const formBytes = await makePdf([[595.28, 841.89]]);
    const out = await buildApplicationPdf({
      form: { bytes: formBytes, pages: await geomsOf(formBytes), overlays: [], signatures: {} },
      pdfs: { letter, land: a4landscape },
      proofPages: [
        { kind: 'image', jpeg: TINY_JPEG, width: 2, height: 1 },
        { kind: 'pdf', docKey: 'letter', index: 0, rotation: 90 },
        { kind: 'pdf', docKey: 'land', index: 0, rotation: 0 },
      ],
      font,
    });
    const doc = await PDFDocument.load(out);
    const sizes = doc.getPages().map((p) => {
      const { width, height } = p.getSize();
      const rot = p.getRotation().angle % 180 === 0;
      return rot ? [Math.round(width), Math.round(height)] : [Math.round(height), Math.round(width)];
    });
    expect(sizes).toEqual([
      [595, 842], // form
      [842, 595], // landscape image
      [842, 595], // letter rotated 90° -> landscape A4
      [842, 595], // A4 landscape kept as is
    ]);
  });

  it('detects PDFs pdf-lib cannot edit', async () => {
    expect(await canEditPdf(await makePdf([[595, 842]]))).toBe(true);
    expect(await canEditPdf(new TextEncoder().encode('not a pdf'))).toBe(false);
  });
});
