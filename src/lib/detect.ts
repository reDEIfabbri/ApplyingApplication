// Optional assist (SPEC §3.2): find dotted / underscored fill-in lines in the
// form's text layer so the user can click them to create aligned text boxes.

import type { FillHint } from './types';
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

interface Hit {
  x: number;
  x2: number;
  y: number;
  fontSize: number;
  label: string;
}

/**
 * @param runs text runs of one page, in reading order as pdf.js returns them
 * @param m metrics used to estimate where inside a run the dots start
 *          (form fonts are mostly Times New Roman, which our font matches)
 */
export function detectFillLines(page: number, runs: TextRun[], m: FontMetrics): FillHint[] {
  const hits: Hit[] = [];
  // Text that precedes each run on the same line, for recognising date labels.
  let lineText = '';
  let lineY = Number.NaN;
  for (const run of runs) {
    if (!run.str) continue;
    if (Math.abs(run.y - lineY) > run.fontSize * 0.5) {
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
      });
    }
    lineText += run.str;
  }

  // Merge pieces of one visual line (e.g. "…….…..…." split into several runs).
  hits.sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: Hit[] = [];
  for (const h of hits) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.y - h.y) < 2 && h.x - last.x2 < h.fontSize * 0.6) {
      last.x2 = Math.max(last.x2, h.x2);
      continue;
    }
    merged.push({ ...h });
  }

  return merged
    .filter((h) => h.x2 - h.x >= 8)
    .map((h) => ({
      page,
      x: h.x,
      y: h.y,
      w: h.x2 - h.x,
      fontSize: h.fontSize,
      date: DATE_LABEL.test(h.label.trim()),
    }));
}
