import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { detectFillLines, detectLabelLines, textRunsFromItems, type TextRun } from './detect';
import { cellHints, extractSegments, findCells, type Cell, type OpCodes } from './tables';
import { metrics, openWithPdfjs, pdfjs } from './testUtils';

const OPS = pdfjs.OPS as unknown as OpCodes;

async function analyse(bytes: Uint8Array, pageNo = 1) {
  const doc = await openWithPdfjs(bytes);
  const page = await doc.getPage(pageNo);
  const vt = page.getViewport({ scale: 1 }).transform;
  const ops = await page.getOperatorList();
  const { h, v } = extractSegments(ops.fnArray, ops.argsArray, vt, OPS);
  const items = (await page.getTextContent()).items as Parameters<typeof textRunsFromItems>[0];
  const runs = textRunsFromItems(items, vt);
  const cells = findCells(h, v);
  return {
    cells,
    runs,
    hints: cellHints(pageNo - 1, cells, runs, metrics),
    labelLines: detectLabelLines(pageNo - 1, runs, cells),
    fillLines: detectFillLines(pageNo - 1, runs, metrics),
  };
}

const round = (c: Cell) => [c.x, c.y, c.w, c.h].map(Math.round);

describe('findCells', () => {
  it('finds a 2×2 grid and a merged header cell', () => {
    // ┌─────────┐ y=0
    // ├────┬────┤ y=20
    // ├────┼────┤ y=40
    // └────┴────┘ y=60    x = 0, 50, 100
    const h = [0, 20, 40, 60].map((y) => ({ y, x1: 0, x2: 100 }));
    const v = [
      { x: 0, y1: 0, y2: 60 },
      { x: 100, y1: 0, y2: 60 },
      { x: 50, y1: 20, y2: 60 },
    ];
    expect(findCells(h, v).map(round)).toEqual([
      [0, 0, 100, 20],
      [0, 20, 50, 20],
      [50, 20, 50, 20],
      [0, 40, 50, 20],
      [50, 40, 50, 20],
    ]);
  });

  it('ignores lines that do not enclose anything', () => {
    expect(findCells([{ y: 10, x1: 0, x2: 100 }, { y: 30, x1: 0, x2: 100 }], [{ x: 0, y1: 10, y2: 30 }])).toEqual([]);
  });
});

/** A small form with a table, drawn either with stroked lines or with thin filled rectangles (like Word). */
async function tableForm(style: 'stroke' | 'fill', rotate = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([595.28, 841.89]);
  const top = 700;
  const rows = [top, top - 20, top - 40, top - 60, top - 100];
  const cols = [60, 260, 460];
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    if (style === 'stroke') page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.5 });
    else
      page.drawRectangle({
        x: Math.min(x1, x2) - 0.25,
        y: Math.min(y1, y2) - 0.25,
        width: Math.abs(x2 - x1) + 0.5,
        height: Math.abs(y2 - y1) + 0.5,
        color: rgb(0, 0, 0),
      });
  };
  for (const y of rows) line(cols[0], y, cols[2], y);
  for (const x of cols) line(x, rows[0], x, rows[rows.length - 1]);
  const text = (s: string, x: number, y: number) => page.drawText(s, { x, y, size: 11, font });
  text('Name:', 64, top - 15);
  text('Monthly income:', 64, top - 35);
  text('Ft', 440, top - 35);
  text('Travel time:', 64, top - 55);
  text('ora', 360, top - 55); // ASCII stand-ins: standard fonts cannot draw "ó"
  text('perc', 430, top - 55);
  text('Notes:', 64, top - 75);
  page.setRotation(degrees(rotate));
  return doc.save();
}

describe('cellHints', () => {
  for (const style of ['stroke', 'fill'] as const) {
    it(`turns empty and unit cells into fields (${style}d borders)`, async () => {
      const { hints } = await analyse(await tableForm(style));
      const summary = hints.map((h) => [h.label, h.numeric, !!h.box, Math.round(h.w)]);
      expect(summary).toEqual([
        ['Name:', false, true, 196],
        ['Monthly income: [Ft]', true, false, expect.any(Number)],
        ['Notes:', false, true, 196],
      ]);
      // The notes cell is 40pt tall → a multi-line box.
      expect(hints[2].box!.h).toBeGreaterThan(35);
      // The name field shares the baseline of "Name:" (drawn at y = 700 - 15 in PDF space).
      expect(hints[0].y).toBeCloseTo(841.89 - 685, 0);
    });
  }

  it('creates one number field per unit ("óra … perc")', () => {
    const cell: Cell = { x: 300, y: 100, w: 200, h: 20 };
    const label: Cell = { x: 100, y: 100, w: 200, h: 20 };
    const run = (str: string, x: number): TextRun => ({ str, x, y: 114, width: metrics.widthEm(str) * 11, fontSize: 11 });
    const runs = [run('7. Utazás időtartama (óra, perc):', 104), run('óra', 400), run('perc', 460)];
    const hints = cellHints(0, [label, cell], runs, metrics);
    expect(hints.map((h) => [h.label, h.numeric])).toEqual([
      ['7. Utazás időtartama (óra, perc): [óra]', true],
      ['7. Utazás időtartama (óra, perc): [perc]', true],
    ]);
    expect(hints[0].x).toBeCloseTo(302);
    expect(hints[1].x).toBeGreaterThan(400);
    expect(hints[1].x + hints[1].w).toBeLessThan(460);
  });

  it('adds a number field before a unit on its own line in a checkbox cell', () => {
    const label: Cell = { x: 100, y: 100, w: 200, h: 30 };
    const cell: Cell = { x: 300, y: 100, w: 100, h: 30 };
    const runs: TextRun[] = [
      { str: '10. Elhunytak már szülei?', x: 104, y: 112, width: 120, fontSize: 11 },
      { str: '□ Igen □ Nem', x: 304, y: 112, width: 70, fontSize: 11 },
      { str: 'fő', x: 360, y: 125, width: 10, fontSize: 11 },
    ];
    const hints = cellHints(0, [label, cell], runs, metrics);
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ label: '10. Elhunytak már szülei? [fő]', numeric: true, source: 'unit', y: 125 });
    expect(hints[0].x).toBeCloseTo(302);
  });

  it('adds a field after a full-width "label:" row and offers dates for birth dates', () => {
    const row: Cell = { x: 100, y: 100, w: 400, h: 20 };
    const label: Cell = { x: 100, y: 120, w: 200, h: 20 };
    const empty: Cell = { x: 300, y: 120, w: 200, h: 20 };
    const runs: TextRun[] = [
      { str: 'Mellékletek száma:', x: 104, y: 114, width: 90, fontSize: 11 },
      { str: 'Születési ideje:', x: 104, y: 134, width: 70, fontSize: 11 },
    ];
    const hints = cellHints(0, [row, label, empty], runs, metrics);
    expect(hints.map((h) => [h.source, h.label, h.numeric, h.date, !!h.noPlace])).toEqual([
      ['label', 'Mellékletek száma:', true, false, false],
      ['cell', 'Születési ideje:', false, true, true],
    ]);
    expect(hints[0].x).toBeCloseTo(198);
  });

  it('does not add a label field when the answer cell is next to it', () => {
    const label: Cell = { x: 100, y: 100, w: 300, h: 20 };
    const unit: Cell = { x: 400, y: 100, w: 100, h: 20 };
    const runs: TextRun[] = [
      { str: '3. Egy főre eső nettó bevétel:', x: 104, y: 114, width: 140, fontSize: 11 },
      { str: 'Ft', x: 480, y: 114, width: 10, fontSize: 11 },
    ];
    expect(cellHints(0, [label, unit], runs, metrics).map((h) => h.source)).toEqual(['unit']);
  });

  it('leaves cells with other text (e.g. checkboxes) alone', () => {
    const cell: Cell = { x: 300, y: 100, w: 200, h: 20 };
    const runs: TextRun[] = [{ str: '□ Igen □ Nem', x: 310, y: 114, width: 80, fontSize: 11 }];
    expect(cellHints(0, [cell], runs, metrics)).toEqual([]);
  });
});

// Optional: FORM_PDF_DIR=/folder/with/pdfs SHOW_HINTS=1 npm test
const formDir = process.env.FORM_PDF_DIR;
describe.skipIf(!formDir)('real forms with tables', () => {
  it('lists cell fields', async () => {
    for (const name of fs.readdirSync(formDir!).filter((n) => n.endsWith('.pdf'))) {
      const bytes = new Uint8Array(fs.readFileSync(path.join(formDir!, name)));
      const doc = await openWithPdfjs(bytes);
      let total = 0;
      for (let p = 1; p <= doc.numPages; p++) {
        const { hints, cells, labelLines, fillLines } = await analyse(bytes, p);
        total += hints.length;
        if (process.env.SHOW_HINTS) {
          console.log(`${name} p${p}: ${cells.length} cells`);
          for (const h of [...hints, ...labelLines]) {
            console.log(`  ${h.numeric ? 'NUM ' : h.date ? 'DATE' : '    '} ${h.source} ${h.label}`);
          }
          for (const h of fillLines.filter((x) => x.dateGroup)) console.log(`  DATE ${h.datePart} ${h.label}`);
        }
      }
      expect(total).toBeGreaterThanOrEqual(0);
    }
  });
});
