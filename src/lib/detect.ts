// Optional assist (SPEC §3.2): find dotted / underscored fill-in lines in the
// form's text layer so the user can click them to create aligned text boxes.

import type { DatePart, FillHint } from './types';
import type { FontMetrics } from './textLayout';

/** A text run in viewport space (scale 1): baseline-left origin, horizontal text only. */
export interface TextRun {
  str: string;
  x: number;
  /** Baseline, y down. */
  y: number;
  width: number;
  fontSize: number;
}

// '…' (U+2026) counts as three dots. Runs need a "weight" of at least 4 so that
// a normal ellipsis ("...") or "…" inside a sentence is not treated as a blank.
const FILL_RUN = /[.…_․‥]{2,}|-{4,}/g;
const weight = (s: string) => [...s].reduce((n, ch) => n + (ch === '…' || ch === '‥' ? 3 : 1), 0);
const DATE_LABEL = /(kelt|d[áa]tum|date|id[őo]pont)\s*[.:]*\s*$/i;
/** Birth date labels: a date picker without the place prefix. */
const BIRTH_LABEL = /(születési\s*(idő|ideje|dátum\w*)|date of birth|birth\s*date)\s*[.:]*\s*$/i;

export type DateKind = 'signed' | 'birth' | null;
/** Whether a label asks for a date: "Kelt:" (with place) or "Születési ideje:" (without). */
export function dateKind(label: string): DateKind {
  const l = label.trim();
  if (BIRTH_LABEL.test(l)) return 'birth';
  if (DATE_LABEL.test(l)) return 'signed';
  return null;
}
// "Hungarian-aware" word end: \b does not work after letters like "ő".
const END = String.raw`(?=[\s.,;:)!?]|$)`;
/** Labels before a blank that asks for a number. */
const NUMBER_LABEL = new RegExp(
  // No ")" allowed before the end: "(kar, szak, évfolyam):" or "lakcím (irányítószámmal):" are not numbers.
  // "Mellékletek száma:", "testvérek száma" – a plural noun + "száma" is a count.
  String.raw`(\S+k\s+száma|átlag\w*|évfolyam|irányítószám|mobil\s*szám\w*|telefon\w*|tel\.|életkor|average|year of study|phone( number)?|zip( code)?|postcode)\s*[.:?]*\s*$`,
  'i',
);
const NUMBER_QUESTION = /hányadik|hány\s|how many/i;
/** Units right after a blank ("...... fő", "...... forint"). */
const NUMBER_UNIT = new RegExp(String.raw`^\s*[.,]?\s*(fő|forint|ft|huf|%|db|eur|€|kg|cm)` + END, 'i');

/** Text of the label that belongs to a blank: the part after any earlier blank on the line. */
function cleanLabel(raw: string): string {
  const parts = raw.split(FILL_RUN);
  return (parts[parts.length - 1] ?? '')
    .replace(/\s+/g, ' ')
    .replace(new RegExp(String.raw`^\s*(fő|forint|ft)` + END + String.raw`[.,]?`, 'i'), '') // unit of the previous blank
    .trim();
}

/** Guess whether a blank expects a number, from its label and the text that follows it. */
export function guessNumeric(label: string, after: string): boolean {
  return NUMBER_LABEL.test(label) || NUMBER_QUESTION.test(label) || NUMBER_UNIT.test(after);
}

type Matrix = number[];
const mul = (m1: Matrix, m2: Matrix): Matrix => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

/**
 * Converts pdf.js text content items into viewport-space runs (horizontal text only).
 * @param viewportTransform `page.getViewport({ scale: 1 }).transform`
 */
export function textRunsFromItems(
  items: ReadonlyArray<{ str?: string; transform?: Matrix; width?: number; height?: number }>,
  viewportTransform: Matrix,
): TextRun[] {
  const runs: TextRun[] = [];
  for (const item of items) {
    if (!item.str || !item.transform) continue;
    const [a, b, c, d, e, f] = mul(viewportTransform, item.transform);
    if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01 || a <= 0) continue; // rotated text
    runs.push({ str: item.str, x: e, y: f, width: item.width ?? 0, fontSize: Math.abs(d) || item.height || 10 });
  }
  return runs;
}

/** Characters of a run with their estimated horizontal extent (viewport space). */
export function charBoxes(run: TextRun, m: FontMetrics) {
  const total = m.widthEm(run.str) || 1;
  let pos = 0;
  return [...run.str].map((ch) => {
    const w = (m.widthEm(ch) / total) * run.width;
    const box = { ch, x0: run.x + pos, x1: run.x + pos + w, y: run.y, fontSize: run.fontSize };
    pos += w;
    return box;
  });
}

interface Hit {
  x: number;
  x2: number;
  y: number;
  fontSize: number;
  label: string;
  /** Line index and character offset where the blank ends, to read the text after it. */
  line: number;
  end: number;
}

/**
 * @param runs text runs of one page, in reading order as pdf.js returns them
 * @param m metrics used to estimate where inside a run the dots start
 *          (form fonts are mostly Times New Roman, which our font matches)
 */
export function detectFillLines(page: number, runs: TextRun[], m: FontMetrics): FillHint[] {
  const hits: Hit[] = [];
  // Full text of each visual line, for reading labels and units around a blank.
  const lines: string[] = [];
  let lineText = '';
  let lineY = Number.NaN;
  for (const run of runs) {
    if (!run.str) continue;
    if (Number.isNaN(lineY) || Math.abs(run.y - lineY) > run.fontSize * 0.5) {
      if (lineText) lines.push(lineText);
      lineText = '';
      lineY = run.y;
    }
    const total = m.widthEm(run.str) || 1;
    for (const match of run.str.matchAll(FILL_RUN)) {
      if (weight(match[0]) < 4) continue;
      const start = match.index ?? 0;
      const before = m.widthEm(run.str.slice(0, start)) / total;
      const len = m.widthEm(match[0]) / total;
      hits.push({
        x: run.x + before * run.width,
        x2: run.x + (before + len) * run.width,
        y: run.y,
        fontSize: run.fontSize,
        label: lineText + run.str.slice(0, start),
        line: lines.length,
        end: lineText.length + start + match[0].length,
      });
    }
    lineText += run.str;
  }
  lines.push(lineText);

  // Merge pieces of one visual line (e.g. "…….…..…." split into several runs).
  hits.sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: Hit[] = [];
  for (const h of hits) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.y - h.y) < 2 && h.x - last.x2 < h.fontSize * 0.6) {
      last.x2 = Math.max(last.x2, h.x2);
      last.line = h.line;
      last.end = h.end;
      continue;
    }
    merged.push({ ...h });
  }

  const hints: FillHint[] = merged
    .filter((h) => h.x2 - h.x >= 8)
    .map((h) => {
      const label = cleanLabel(h.label);
      const after = (lines[h.line] ?? '').slice(h.end).split(FILL_RUN)[0] ?? '';
      const kind = dateKind(h.label);
      const part = DATE_PART.exec(after)?.[1].toLowerCase();
      return {
        page,
        x: h.x,
        y: h.y,
        w: h.x2 - h.x,
        fontSize: h.fontSize,
        label,
        date: !!kind,
        numeric: !kind && guessNumeric(label, after),
        ...(kind === 'birth' ? { noPlace: true } : {}),
        ...(part ? { datePart: PARTS[part] } : {}),
      };
    });
  groupSplitDates(hints);
  return hints;
}

/** "……év……hónap……nap": the word after a blank names the date part. */
const DATE_PART = new RegExp(String.raw`^\s*(év|hónap|hó|nap)` + END, 'i');
const PARTS: Record<string, DatePart> = { év: 'year', hónap: 'month', hó: 'month', nap: 'day' };

/**
 * Turns "……év……hónap……nap" on one line into a date group: one picked date
 * fills all three parts. Lone "… év" blanks ("… év tanulmányi átlaga") stay normal.
 */
function groupSplitDates(hints: FillHint[]) {
  for (let i = 0; i < hints.length; i++) {
    const [y, mo, d] = [hints[i], hints[i + 1], hints[i + 2]];
    const sameLine = mo && d && Math.abs(y.y - mo.y) < 2 && Math.abs(y.y - d.y) < 2;
    if (!sameLine || y.datePart !== 'year' || mo.datePart !== 'month' || d.datePart !== 'day') continue;
    const group = `date-${y.page}-${Math.round(y.x)}-${Math.round(y.y)}`;
    const label = y.label || 'dátum';
    for (const h of [y, mo, d]) Object.assign(h, { date: true, numeric: false, noPlace: true, dateGroup: group, label });
    i += 2;
  }
  for (const h of hints) if (!h.dateGroup) delete h.datePart;
}

/**
 * A short line ending in ":" with nothing after it and empty space below it
 * (e.g. "Mellékletek száma:") – the answer goes after the colon.
 * Text inside table cells is handled by the table detection.
 */
export function detectLabelLines(
  page: number,
  runs: TextRun[],
  cells: { x: number; y: number; w: number; h: number }[] = [],
): FillHint[] {
  const visible = runs.filter((r) => r.str.trim());
  if (!visible.length) return [];
  const right = Math.max(...visible.map((r) => r.x + r.width));
  const inCell = (x: number, y: number) => cells.some((c) => x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h);

  // Group runs into visual lines.
  const lines: { y: number; x0: number; x1: number; text: string; fontSize: number }[] = [];
  for (const r of [...visible].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(r.y - last.y) < r.fontSize * 0.5) {
      last.text += (r.x - last.x1 > r.fontSize * 0.2 ? ' ' : '') + r.str;
      last.x1 = Math.max(last.x1, r.x + r.width);
    } else {
      lines.push({ y: r.y, x0: r.x, x1: r.x + r.width, text: r.str, fontSize: r.fontSize });
    }
  }

  const leftMargin = Math.min(...lines.map((l) => l.x0));
  const hints: FillHint[] = [];
  lines.forEach((l, i) => {
    const text = l.text.replace(/\s+/g, ' ').trim();
    if (l.x0 - leftMargin > 20) return; // centred titles, indented text
    if (!/:$/.test(text) || text.length > 40 || new RegExp(FILL_RUN.source).test(text)) return;
    if (inCell(l.x0 + 1, l.y - l.fontSize * 0.3)) return;
    // Must be followed by empty space (not a list or paragraph that continues the label).
    const next = lines[i + 1];
    if (next && next.y - l.y < l.fontSize * 2.5) return;
    const x = l.x1 + 4;
    const w = Math.min(220, right - x);
    if (w < 60) return;
    const kind = dateKind(text);
    hints.push({
      page,
      x,
      y: l.y,
      w,
      fontSize: l.fontSize,
      label: text,
      date: !!kind,
      numeric: !kind && guessNumeric(text, ''),
      ...(kind === 'birth' ? { noPlace: true } : {}),
      source: 'label',
    });
  });
  return hints;
}
