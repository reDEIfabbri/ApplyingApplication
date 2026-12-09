// Table cell detection (SPEC §3.2): finds the cells of tables drawn in the form
// and turns empty cells and unit-only cells ("Ft", "óra", "fő" …) into
// clickable fill-in hints, like dotted lines.

import { charBoxes, dateKind, guessNumeric, type TextRun } from './detect';
import type { FontMetrics } from './textLayout';
import type { FillHint } from './types';

export interface HSeg {
  y: number;
  x1: number;
  x2: number;
}
export interface VSeg {
  x: number;
  y1: number;
  y2: number;
}
export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (m1: Matrix, m2: Matrix): Matrix => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Numeric codes of the pdf.js operators we need (pdfjs `OPS`). */
export interface OpCodes {
  save: number;
  restore: number;
  transform: number;
  constructPath: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  stroke: number;
  closeStroke: number;
  fill: number;
  eoFill: number;
  fillStroke: number;
  eoFillStroke: number;
  closeFillStroke: number;
  closeEOFillStroke: number;
}

/** pdf.js path data opcodes (DrawOPS). */
const MOVE = 0;
const LINE = 1;
const CURVE = 2;
const QUAD = 3;
const CLOSE = 4;

/** Lines thinner than this (points) that are drawn as filled rectangles count as rules. */
const RULE = 2.5;
const AXIS_TOL = 0.6;

/**
 * Collects horizontal and vertical line segments (table borders) from a pdf.js
 * operator list, in viewport space (scale 1).
 * Handles stroked lines/rectangles (LibreOffice) and thin filled rectangles (Word).
 */
export function extractSegments(
  fnArray: ArrayLike<number>,
  argsArray: ArrayLike<unknown>,
  viewportTransform: number[],
  OPS: OpCodes,
): { h: HSeg[]; v: VSeg[] } {
  const strokeOps = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const fillOps = new Set([OPS.fill, OPS.eoFill]);
  const h: HSeg[] = [];
  const v: VSeg[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = IDENTITY;
  const vt = viewportTransform as Matrix;

  const addLine = (ax: number, ay: number, bx: number, by: number) => {
    if (Math.abs(ay - by) <= AXIS_TOL && Math.abs(ax - bx) > AXIS_TOL) {
      h.push({ y: (ay + by) / 2, x1: Math.min(ax, bx), x2: Math.max(ax, bx) });
    } else if (Math.abs(ax - bx) <= AXIS_TOL && Math.abs(ay - by) > AXIS_TOL) {
      v.push({ x: (ax + bx) / 2, y1: Math.min(ay, by), y2: Math.max(ay, by) });
    }
  };

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? IDENTITY;
    else if (fn === OPS.transform) ctm = mul(ctm, args as Matrix);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      const m = args?.[0] as Matrix | null;
      if (m && m.length === 6) ctm = mul(ctm, m);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? IDENTITY;
    else if (fn === OPS.constructPath) {
      const paint = args[0] as number;
      const stroke = strokeOps.has(paint);
      const fill = fillOps.has(paint);
      if (!stroke && !fill) continue;
      const data = (args[1] as ArrayLike<number>[] | undefined)?.[0];
      if (!data) continue;
      const m = mul(vt, ctm);
      // Split into sub-paths of points (curves make the sub-path unusable).
      const subpaths: [number, number][][] = [];
      let cur: [number, number][] = [];
      let curved = false;
      for (let k = 0; k < data.length; ) {
        const op = data[k++];
        if (op === MOVE) {
          if (cur.length) subpaths.push(cur);
          cur = [apply(m, data[k++], data[k++])];
        } else if (op === LINE) {
          cur.push(apply(m, data[k++], data[k++]));
        } else if (op === CURVE) {
          k += 6;
          curved = true;
        } else if (op === QUAD) {
          k += 4;
          curved = true;
        } else if (op === CLOSE) {
          if (cur.length) cur.push(cur[0]);
        } else break;
      }
      if (cur.length) subpaths.push(cur);
      if (curved) continue;

      for (const pts of subpaths) {
        if (stroke) {
          for (let k = 1; k < pts.length; k++) addLine(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]);
        } else {
          // Filled shape: only thin axis-aligned rectangles are rules.
          const xs = pts.map((p) => p[0]);
          const ys = pts.map((p) => p[1]);
          const x1 = Math.min(...xs);
          const x2 = Math.max(...xs);
          const y1 = Math.min(...ys);
          const y2 = Math.max(...ys);
          const axisAligned = pts.every((p) => [x1, x2].some((x) => Math.abs(p[0] - x) < AXIS_TOL) && [y1, y2].some((y) => Math.abs(p[1] - y) < AXIS_TOL));
          if (!axisAligned || pts.length < 4) continue;
          if (y2 - y1 <= RULE && x2 - x1 > RULE) h.push({ y: (y1 + y2) / 2, x1, x2 });
          else if (x2 - x1 <= RULE && y2 - y1 > RULE) v.push({ x: (x1 + x2) / 2, y1, y2 });
        }
      }
    }
  }
  return { h, v };
}

/** Groups nearly equal values; returns sorted representative values. */
function cluster(values: number[], tol: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  let group: number[] = [];
  for (const v of sorted) {
    if (group.length && v - group[group.length - 1] > tol) {
      out.push(group.reduce((a, b) => a + b, 0) / group.length);
      group = [];
    }
    group.push(v);
  }
  if (group.length) out.push(group.reduce((a, b) => a + b, 0) / group.length);
  return out;
}

const SNAP = 1.5;

/**
 * Finds table cells: the smallest rectangles completely enclosed by lines.
 * Works on a grid of all line positions and merges grid squares that are not
 * separated by a line (so merged cells and rows with different columns work).
 */
export function findCells(h: HSeg[], v: VSeg[]): Cell[] {
  if (h.length < 2 || v.length < 2) return [];
  const xs = cluster([...v.map((s) => s.x), ...h.flatMap((s) => [s.x1, s.x2])], SNAP);
  const ys = cluster([...h.map((s) => s.y), ...v.flatMap((s) => [s.y1, s.y2])], SNAP);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  if (nx < 1 || ny < 1 || nx * ny > 40000) return [];

  const hasH = (y: number, xa: number, xb: number) =>
    h.some((s) => Math.abs(s.y - y) <= SNAP && s.x1 <= xa + SNAP && s.x2 >= xb - SNAP);
  const hasV = (x: number, ya: number, yb: number) =>
    v.some((s) => Math.abs(s.x - x) <= SNAP && s.y1 <= ya + SNAP && s.y2 >= yb - SNAP);

  // wallRight[j][i]: line between square (i,j) and (i+1,j); wallBelow likewise.
  const wallV = (i: number, j: number) => hasV(xs[i], ys[j], ys[j + 1]); // left edge of column i
  const wallH = (i: number, j: number) => hasH(ys[j], xs[i], xs[i + 1]); // top edge of row j

  const seen = new Uint8Array(nx * ny);
  const cells: Cell[] = [];
  for (let j0 = 0; j0 < ny; j0++) {
    for (let i0 = 0; i0 < nx; i0++) {
      if (seen[j0 * nx + i0]) continue;
      // Flood fill through squares not separated by a line.
      const queue = [[i0, j0]];
      seen[j0 * nx + i0] = 1;
      let open = false;
      let minI = i0;
      let maxI = i0;
      let minJ = j0;
      let maxJ = j0;
      let count = 0;
      while (queue.length) {
        const [i, j] = queue.pop()!;
        count++;
        minI = Math.min(minI, i);
        maxI = Math.max(maxI, i);
        minJ = Math.min(minJ, j);
        maxJ = Math.max(maxJ, j);
        const steps: [number, number, boolean][] = [
          [i - 1, j, wallV(i, j)],
          [i + 1, j, i + 1 <= nx ? wallV(i + 1, j) : true],
          [i, j - 1, wallH(i, j)],
          [i, j + 1, j + 1 <= ny ? wallH(i, j + 1) : true],
        ];
        for (const [a, b, wall] of steps) {
          if (wall) continue;
          if (a < 0 || b < 0 || a >= nx || b >= ny) {
            open = true; // leaks out of the drawing: not inside a table
            continue;
          }
          if (!seen[b * nx + a]) {
            seen[b * nx + a] = 1;
            queue.push([a, b]);
          }
        }
      }
      const rectangular = count === (maxI - minI + 1) * (maxJ - minJ + 1);
      if (open || !rectangular) continue;
      const cell = { x: xs[minI], y: ys[minJ], w: xs[maxI + 1] - xs[minI], h: ys[maxJ + 1] - ys[minJ] };
      if (cell.w >= 6 && cell.h >= 6) cells.push(cell);
    }
  }
  return cells;
}

/** Measurement units that mark a cell as "write a number before this". */
const UNITS = new Set(
  [
    'ft', 'huf', 'eur', '€', 'forint', 'ft/hó', 'ft/hónap', 'fő', 'db', 'darab', 'óra', 'perc', 'mp', 'másodperc', 'nap',
    'hét', 'hónap', 'év', 'km', 'm', 'cm', 'mm', 'kg', 'g', 'l', 'liter', '%', 'alkalom', 'kredit', 'pont',
  ].map((u) => u.toLowerCase()),
);
const isUnit = (word: string) => UNITS.has(word.toLowerCase().replace(/[.,:;]+$/, ''));

const PAD = 2;

/** Turns empty cells and unit-only cells into fill-in hints. */
export function cellHints(page: number, cells: Cell[], runs: TextRun[], m: FontMetrics): FillHint[] {
  const chars = runs.flatMap((r) => charBoxes(r, m));
  const fontSizes = runs.map((r) => r.fontSize).sort((a, b) => a - b);
  const bodySize = fontSizes.length ? fontSizes[Math.floor(fontSizes.length / 2)] : 11;

  const inside = (c: Cell) =>
    chars.filter((ch) => {
      const mx = (ch.x0 + ch.x1) / 2;
      const my = ch.y - ch.fontSize * 0.3;
      return mx > c.x && mx < c.x + c.w && my > c.y && my < c.y + c.h;
    });
  // Cell text in reading order, with a space at line breaks and wide gaps.
  const textOf = (c: Cell) => {
    let out = '';
    let prev: (typeof chars)[number] | null = null;
    for (const ch of inside(c).sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
      if (prev && (Math.abs(ch.y - prev.y) > 2 || ch.x0 - prev.x1 > ch.fontSize * 0.25)) out += ' ';
      out += ch.ch;
      prev = ch;
    }
    return out.replace(/\s+/g, ' ').trim();
  };

  // Baseline of the last text line in the nearest labelled cell to the left (same row), if any.
  const rowBaseline = (c: Cell) => {
    const mid = c.y + c.h / 2;
    for (const o of cells
      .filter((o) => o !== c && o.x + o.w <= c.x + SNAP && o.y < mid && o.y + o.h > mid)
      .sort((a, b) => b.x - a.x)) {
      const ys = inside(o).filter((ch) => ch.ch.trim()).map((ch) => ch.y);
      if (ys.length) {
        const y = Math.max(...ys);
        return y > c.y && y < c.y + c.h ? y : null;
      }
    }
    return null;
  };

  // Label of a cell: text of the nearest cell to its left in the same row, else the cell above.
  const labelFor = (c: Cell) => {
    const mid = c.y + c.h / 2;
    const left = cells
      .filter((o) => o !== c && o.x + o.w <= c.x + SNAP && o.y < mid && o.y + o.h > mid)
      .sort((a, b) => b.x - a.x);
    for (const o of left) {
      const t = textOf(o);
      if (t) return t.slice(0, 120);
    }
    const above = cells
      .filter((o) => o !== c && o.y + o.h <= c.y + SNAP && o.x < c.x + c.w / 2 && o.x + o.w > c.x + c.w / 2)
      .sort((a, b) => b.y - a.y)[0];
    if (!above) return '';
    // Only a header row names the column below it (all cells of that row have text).
    const aboveMid = above.y + above.h / 2;
    const row = cells.filter((o) => o.y < aboveMid && o.y + o.h > aboveMid);
    return row.every((o) => textOf(o)) ? textOf(above).slice(0, 120) : '';
  };

  const sameRow = (o: Cell, c: Cell) => o.y < c.y + c.h / 2 && o.y + o.h > c.y + c.h / 2;
  const hasRightNeighbour = (c: Cell) => cells.some((o) => o !== c && Math.abs(o.x - (c.x + c.w)) <= SNAP && sameRow(o, c));

  const hints: FillHint[] = [];
  for (const c of cells) {
    const content = inside(c).filter((ch) => ch.ch.trim());
    // Too small to write in, or a whole-page frame.
    if (c.h < 9 || c.w < 18 || c.h > 300) continue;

    if (content.length === 0) {
      const label = labelFor(c);
      const kind = dateKind(label);
      const fs = Math.min(bodySize, (c.h - 2 * PAD) / 1.25);
      hints.push({
        page,
        x: c.x + PAD,
        // Same baseline as the row's label; otherwise vertically centred.
        y: rowBaseline(c) ?? c.y + c.h / 2 + fs * 0.35,
        w: c.w - 2 * PAD,
        fontSize: fs,
        label,
        date: !!kind,
        numeric: !kind && guessNumeric(label, ''),
        ...(kind === 'birth' ? { noPlace: true } : {}),
        source: 'cell',
        box: { x: c.x + PAD, y: c.y + PAD / 2, w: c.w - 2 * PAD, h: c.h - PAD },
      });
      continue;
    }

    // Unit-only cell: one number field in front of each unit word.
    const words: { text: string; x0: number; x1: number; y: number; fontSize: number }[] = [];
    for (const ch of [...inside(c)].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
      const last = words[words.length - 1];
      if (!ch.ch.trim()) {
        if (last && !last.text.endsWith(' ')) last.text += ' ';
        continue;
      }
      const gap = last ? ch.x0 - last.x1 : 0;
      if (last && !last.text.endsWith(' ') && Math.abs(last.y - ch.y) < 2 && gap < ch.fontSize * 0.25) {
        last.text += ch.ch;
        last.x1 = ch.x1;
      } else {
        words.push({ text: ch.ch, x0: ch.x0, x1: ch.x1, y: ch.y, fontSize: ch.fontSize });
      }
    }
    words.forEach((w) => (w.text = w.text.trim()));
    if (!words.length) continue;

    // Lines made only of units ("Ft", "óra … perc", or "fő" under "□ Igen □ Nem"):
    // one number field in front of each unit.
    const lines: (typeof words)[] = [];
    for (const w of words) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(line[0].y - w.y) < 2) line.push(w);
      else lines.push([w]);
    }
    let added = false;
    for (const line of lines) {
      if (!line.every((w) => isUnit(w.text))) continue;
      const rowLabel = labelFor(c);
      let left = c.x + PAD;
      for (const w of line) {
        const right = w.x0 - 2;
        if (right - left >= 9) {
          added = true;
          hints.push({
            page,
            x: left,
            y: w.y,
            w: right - left,
            fontSize: w.fontSize,
            label: rowLabel ? `${rowLabel} [${w.text}]` : w.text,
            date: false,
            numeric: true,
            source: 'unit',
          });
        }
        left = w.x1 + 2;
      }
    }
    if (added) continue;

    // A row that is only a label ending in ":" ("Mellékletek száma:"): the answer goes after it.
    const text = textOf(c);
    const last = lines[lines.length - 1];
    const startsLeft = Math.min(...words.map((w) => w.x0)) - c.x < 14; // not a centred header
    if (/:$/.test(text) && startsLeft && !hasRightNeighbour(c)) {
      const x = Math.max(...last.map((w) => w.x1)) + 4;
      const w = c.x + c.w - PAD - x;
      if (w >= 40) {
        const kind = dateKind(text);
        hints.push({
          page,
          x,
          y: last[0].y,
          w,
          fontSize: last[0].fontSize,
          label: text.slice(0, 120),
          date: !!kind,
          numeric: !kind && guessNumeric(text, ''),
          ...(kind === 'birth' ? { noPlace: true } : {}),
          source: 'label',
        });
      }
    }
  }
  return hints;
}
