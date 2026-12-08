import { describe, expect, it } from 'vitest';
import { degrees, PDFDocument } from 'pdf-lib';
import { openWithPdfjs } from './testUtils';
import { isA4, rotatedAnchor, targetPixels, viewportSize, viewportToPdf, viewportXAngle } from './geometry';
import type { PageGeom } from './types';

describe('viewportToPdf', () => {
  const view: PageGeom['view'] = [10, 20, 610, 870]; // offset crop box, 600 × 850
  for (const rotate of [0, 90, 180, 270]) {
    it(`matches pdf.js for rotation ${rotate}`, async () => {
      const doc = await PDFDocument.create();
      const p = doc.addPage([700, 900]);
      p.setCropBox(view[0], view[1], view[2] - view[0], view[3] - view[1]);
      p.setRotation(degrees(rotate));
      const page = await (await openWithPdfjs(await doc.save())).getPage(1);
      expect(page.view).toEqual(view);
      const vp = page.getViewport({ scale: 1 });
      const g = { view, rotate: page.rotate };
      expect(viewportSize(g)).toEqual({ width: vp.width, height: vp.height });
      for (const [x, y] of [
        [0, 0],
        [100, 50],
        [vp.width, vp.height],
        [37.5, 812],
      ]) {
        const [px, py] = viewportToPdf(g, x, y);
        const [ex, ey] = vp.convertToPdfPoint(x, y);
        expect(px).toBeCloseTo(ex, 6);
        expect(py).toBeCloseTo(ey, 6);
      }
    });
  }

  it('gives the text angle that keeps text upright', () => {
    expect(viewportXAngle({ view, rotate: 0 })).toBe(0);
    expect(viewportXAngle({ view, rotate: 90 })).toBe(90);
    expect(viewportXAngle({ view, rotate: 180 })).toBe(180);
    expect(viewportXAngle({ view, rotate: 270 })).toBe(-90);
  });
});

describe('rotatedAnchor', () => {
  for (const cw of [0, 90, 180, 270]) {
    it(`puts the rotated box at the requested corner (${cw}°)`, () => {
      const w = 100;
      const h = 40;
      const a = rotatedAnchor(w, h, cw, 10, 20);
      const r = (a.rotate * Math.PI) / 180;
      const pts = [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
      ].map(([x, y]) => [a.x + x * Math.cos(r) - y * Math.sin(r), a.y + x * Math.sin(r) + y * Math.cos(r)]);
      expect(Math.min(...pts.map((p) => p[0]))).toBeCloseTo(10, 6);
      expect(Math.min(...pts.map((p) => p[1]))).toBeCloseTo(20, 6);
    });
  }
});

describe('misc', () => {
  it('recognises A4 in both orientations', () => {
    expect(isA4(595, 842)).toBe(true);
    expect(isA4(842, 595)).toBe(true);
    expect(isA4(612, 792)).toBe(false); // US Letter
  });

  it('limits images to 200 DPI and never upscales', () => {
    // full A4 width at 200 DPI ≈ 1654 px
    expect(targetPixels(4000, 3000, 595.28, 446.46).width).toBe(1654);
    expect(targetPixels(800, 600, 595.28, 446.46)).toEqual({ width: 800, height: 600 });
  });
});
