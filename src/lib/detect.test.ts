import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectFillLines, textRunsFromItems, type TextRun } from './detect';
import { metrics, openWithPdfjs } from './testUtils';

const run = (str: string, x: number, y: number, width: number, fontSize = 12): TextRun => ({ str, x, y, width, fontSize });

describe('detectFillLines', () => {
  it('finds ellipsis-character lines and places them after the label', () => {
    const label = 'Jelentkező neve: ';
    const dots = '…………………………';
    const str = label + dots;
    const width = metrics.widthEm(str) * 12;
    const [hint] = detectFillLines(0, [run(str, 50, 100, width)], metrics);
    expect(hint.x).toBeCloseTo(50 + metrics.widthEm(label) * 12, 3);
    expect(hint.x + hint.w).toBeCloseTo(50 + width, 3);
    expect(hint.date).toBe(false);
  });

  it('merges mixed dot runs split over several text items', () => {
    const hints = detectFillLines(0, [run('1.) ', 50, 100, 15), run('…….…..', 65, 100, 40), run('….', 105, 100, 15)], metrics);
    expect(hints).toHaveLength(1);
    expect(hints[0].x + hints[0].w).toBeCloseTo(120, 3);
  });

  it('ignores normal punctuation', () => {
    const str = 'Kijelentem... hogy 2026-2027 tanévre. Kelt.:';
    expect(detectFillLines(0, [run(str, 0, 10, 300)], metrics)).toEqual([]);
  });

  it('recognises date lines', () => {
    const hints = detectFillLines(0, [run('Kelt.: ', 50, 700, 30), run('……………………', 80, 700, 100)], metrics);
    expect(hints[0].date).toBe(true);
  });
});

// Optional: run against the real forms converted to PDF.
// FORM_PDF_DIR=/path/to/pdfs npm test
const formDir = process.env.FORM_PDF_DIR;
describe.skipIf(!formDir)('real forms', () => {
  it('detects many fill lines in every form', async () => {
    for (const name of fs.readdirSync(formDir!).filter((n: string) => n.endsWith('.pdf'))) {
      const doc = await openWithPdfjs(new Uint8Array(fs.readFileSync(path.join(formDir!, name))));
      let total = 0;
      let dates = 0;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const items = (await page.getTextContent()).items as Parameters<typeof textRunsFromItems>[0];
        const runs = textRunsFromItems(items, page.getViewport({ scale: 1 }).transform);
        const hints = detectFillLines(i - 1, runs, metrics);
        total += hints.length;
        dates += hints.filter((h) => h.date).length;
      }
      console.log(`${name}: ${total} fill lines, ${dates} date lines`);
      expect(total).toBeGreaterThan(15);
      expect(dates).toBeGreaterThanOrEqual(1);
    }
  });
});
