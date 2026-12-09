import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dateKind, detectFillLines, detectLabelLines, textRunsFromItems, type TextRun } from './detect';
import { datePartText } from './dates';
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

describe('dates', () => {
  it('tells signing dates from birth dates', () => {
    expect(dateKind('Kelt.:')).toBe('signed');
    expect(dateKind('Születési ideje:')).toBe('birth');
    expect(dateKind('Születési helye:')).toBe(null);
  });

  it('groups "……év……hónap……nap" into one date', () => {
    const hints = detectFillLines(
      0,
      [run('……….', 50, 500, 40), run('év', 90, 500, 12), run('…………………', 102, 500, 80), run('hónap', 182, 500, 30), run('…………', 212, 500, 50), run('nap', 262, 500, 18)],
      metrics,
    );
    expect(hints.map((h) => [h.datePart, h.date, h.numeric])).toEqual([
      ['year', true, false],
      ['month', true, false],
      ['day', true, false],
    ]);
    expect(new Set(hints.map((h) => h.dateGroup)).size).toBe(1);
    expect(hints[0].noPlace).toBe(true);
    expect(['year', 'month', 'day'].map((p) => datePartText('2026-06-09', p as 'year'))).toEqual(['2026', 'június', '9']);
  });

  it('leaves a lone "… év" blank alone', () => {
    const [h] = detectFillLines(0, [run('Tanulmányi átlag ', 50, 500, 80), run('…………', 130, 500, 50), run(' év', 180, 500, 15)], metrics);
    expect(h.dateGroup).toBeUndefined();
    expect(h.datePart).toBeUndefined();
  });
});

describe('detectLabelLines', () => {
  it('adds a field after a lone "label:" line followed by empty space', () => {
    const hints = detectLabelLines(0, [
      run('Some paragraph text that is long enough to set the right margin.', 50, 100, 450),
      run('Mellékletek száma:', 50, 140, 100),
      run('Alulírott, kijelentem …', 50, 200, 300),
    ]);
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ label: 'Mellékletek száma:', numeric: true, source: 'label', y: 140 });
    expect(hints[0].x).toBeCloseTo(154);
  });

  it('ignores list headings, centred titles and labels inside tables', () => {
    const body = run('Some paragraph text that is long enough to set the right margin.', 50, 100, 450);
    // a list follows directly
    expect(detectLabelLines(0, [body, run('Csatolandó dokumentumok:', 50, 140, 130), run('- igazolás', 60, 154, 60)])).toEqual([]);
    // centred
    expect(detectLabelLines(0, [body, run('2026-2027 tanévre:', 220, 140, 100)])).toEqual([]);
    // inside a table cell
    expect(detectLabelLines(0, [body, run('Mellékletek száma:', 50, 140, 100)], [{ x: 45, y: 120, w: 460, h: 30 }])).toEqual([]);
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
        if (process.env.SHOW_HINTS) {
          for (const h of hints) console.log(`${h.numeric ? 'NUM ' : h.date ? 'DATE' : '    '} ${h.label}`);
        }
        dates += hints.filter((h) => h.date).length;
      }
      console.log(`${name}: ${total} fill lines, ${dates} date lines`);
      if (total === 0) continue; // not a form (e.g. a proof document in the same folder)
      expect(total).toBeGreaterThan(15);
      expect(dates).toBeGreaterThanOrEqual(1);
    }
  });
});
