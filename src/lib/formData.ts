// Machine-readable copy of what the user filled in, embedded into the exported
// PDF as the attachment `form-fields.json`, so submissions can be processed
// automatically without guessing from the page image.

import { datePartText, formatHungarianDate } from './dates';
import { charBoxes, type TextRun } from './detect';
import { firstBaselineOffset, type FontMetrics } from './textLayout';
import type { Overlay } from './types';

export const FORM_DATA_FILENAME = 'form-fields.json';
export const FORM_DATA_FORMAT = 'application-assembler/form-fields';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FieldRecord {
  page: number;
  type: 'text' | 'number' | 'date';
  /** Label printed before the field on the form, if it was detected. */
  label: string | null;
  /** What was written on the form (leading/trailing spaces removed). */
  value: string;
  /** Number fields: the value parsed as a number (Hungarian or English notation), or null. */
  number?: number | null;
  /** Date fields: the date picked in the date picker (YYYY-MM-DD), if the text still shows it. */
  isoDate?: string | null;
  /** Split date lines ("……év……hónap……nap"): which part this field holds; all parts share `isoDate`. */
  datePart?: 'year' | 'month' | 'day';
  rect: Rect;
}

export interface MarkRecord {
  page: number;
  type: 'x' | 'underline' | 'strikethrough';
  /** X: printed text just before the mark (e.g. "Igen"); underline / strikethrough: the marked text. */
  text: string | null;
  /** X only: printed text just after the mark. */
  textAfter?: string | null;
  rect: Rect;
}

export interface FormData {
  format: typeof FORM_DATA_FORMAT;
  version: 1;
  form: string | null;
  createdAt: string;
  /** Coordinate system of every `rect`. */
  coordinates: 'PDF points, origin at the top-left corner of the page as displayed, y downwards';
  /** 1-based page numbers of the form inside the exported PDF. */
  formPages: number[];
  fields: FieldRecord[];
  marks: MarkRecord[];
  signatures: { page: number; rect: Rect }[];
}

/** Characters a number field accepts. */
export const NUMBER_CHARS = /[0-9 +\-.,/]/;

export function sanitizeNumber(text: string): string {
  return [...text].filter((ch) => NUMBER_CHARS.test(ch) || ch === '\n').join('');
}

/**
 * Parses "3,85", "1 234 567", "1.234.567", "12.5", "-4" → number; anything else → null.
 * A single "." or "," is taken as the decimal separator.
 */
export function parseNumber(text: string): number | null {
  let t = text.trim().replace(/[\s ]/g, '');
  if (!/^[+-]?\d+([.,]\d+)*$/.test(t)) return null;
  const commas = (t.match(/,/g) ?? []).length;
  const dots = (t.match(/\./g) ?? []).length;
  if (commas && dots) {
    // The last separator is the decimal one, the other groups thousands.
    const decimal = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    t = t.replaceAll(decimal === ',' ? '.' : ',', '').replace(',', '.');
  } else if (commas > 1 || dots > 1) {
    t = t.replace(/[.,]/g, '');
  } else {
    t = t.replace(',', '.');
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const round = (n: number) => Math.round(n * 100) / 100;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: round(x), y: round(y), w: round(w), h: round(h) });

function lineChars(runs: TextRun[], m: FontMetrics, y: number, tolerance: (r: TextRun) => number) {
  return runs
    .filter((r) => Math.abs(r.y - y) < tolerance(r))
    .flatMap((r) => charBoxes(r, m))
    .sort((a, b) => a.x0 - b.x0);
}

const tidy = (s: string) => s.replace(/[.…_]{2,}/g, ' ').replace(/\s+/g, ' ').trim() || null;

/** Printed text left and right of an X mark on the same line. */
export function textAroundMark(runs: TextRun[], m: FontMetrics, x: number, y: number, size: number) {
  // A checkbox's centre sits about a third of the font size above the baseline.
  const chars = lineChars(runs, m, y, (r) => r.fontSize * 0.9).filter((c) => !/[□☐-]/.test(c.ch));
  const before = chars.filter((c) => (c.x0 + c.x1) / 2 < x - size / 2).map((c) => c.ch).join('');
  const after = chars.filter((c) => (c.x0 + c.x1) / 2 > x + size / 2).map((c) => c.ch).join('');
  return { before: tidy(before.slice(-40)), after: tidy(after.slice(0, 40)) };
}

/** Printed label to the left of a manually placed field, on the line of its first baseline. */
export function labelLeftOf(runs: TextRun[], m: FontMetrics, x: number, baseline: number) {
  const chars = lineChars(runs, m, baseline, (r) => r.fontSize * 0.6).filter((c) => (c.x0 + c.x1) / 2 < x);
  const text = chars.map((c) => c.ch).join('');
  const parts = text.split(/[.…_]{2,}/); // only the part after the previous blank
  return tidy((parts[parts.length - 1] ?? '').slice(-60));
}

/** Printed text above an underline, or under a strikethrough (`strike`). */
export function underlinedText(runs: TextRun[], m: FontMetrics, x1: number, x2: number, y: number, strike = false) {
  // A strikethrough sits ~0.27 em above the baseline; an underline just below it.
  const baseline = strike ? y + 3 : y - 2;
  const chars = lineChars(runs, m, baseline, (r) => r.fontSize * 0.5).filter((c) => {
    const mid = (c.x0 + c.x1) / 2;
    return mid >= x1 && mid <= x2;
  });
  return tidy(chars.map((c) => c.ch).join(''));
}

export function buildFormData(params: {
  formName: string | null;
  overlays: Overlay[];
  runs: TextRun[][];
  metrics: FontMetrics;
  now?: Date;
}): FormData {
  const { overlays, runs, metrics } = params;
  const order = (a: { page: number; rect: Rect }, b: { page: number; rect: Rect }) =>
    a.page - b.page || a.rect.y - b.rect.y || a.rect.x - b.rect.x;

  const fields: FieldRecord[] = [];
  const marks: MarkRecord[] = [];
  const signatures: FormData['signatures'] = [];
  for (const o of overlays) {
    const page = o.page + 1;
    if (o.kind === 'text') {
      if (!o.text.trim()) continue;
      const type = o.numeric ? 'number' : o.date ? 'date' : 'text';
      const baseline = o.y + firstBaselineOffset(o.fontSize, metrics);
      const label = o.label?.trim() || labelLeftOf(runs[o.page] ?? [], metrics, o.x + 2, baseline);
      const field: FieldRecord = { page, type, label, value: o.text.trim(), rect: rect(o.x, o.y, o.w, o.h) };
      if (type === 'number') field.number = parseNumber(o.text);
      if (type === 'date') {
        const shown = o.isoDate && (o.datePart ? datePartText(o.isoDate, o.datePart) : formatHungarianDate(o.isoDate));
        field.isoDate = o.isoDate && shown && o.text.includes(shown) ? o.isoDate : null;
        if (o.datePart) field.datePart = o.datePart;
      }
      fields.push(field);
    } else if (o.kind === 'x') {
      const around = textAroundMark(runs[o.page] ?? [], metrics, o.x, o.y, o.size);
      marks.push({
        page,
        type: 'x',
        text: around.before,
        textAfter: around.after,
        rect: rect(o.x - o.size / 2, o.y - o.size / 2, o.size, o.size),
      });
    } else if (o.kind === 'underline') {
      marks.push({
        page,
        type: o.strike ? 'strikethrough' : 'underline',
        text: underlinedText(runs[o.page] ?? [], metrics, o.x1, o.x2, o.y, o.strike),
        rect: rect(o.x1, o.y, o.x2 - o.x1, 0),
      });
    } else {
      signatures.push({ page, rect: rect(o.x, o.y, o.w, o.h) });
    }
  }

  return {
    format: FORM_DATA_FORMAT,
    version: 1,
    form: params.formName,
    createdAt: (params.now ?? new Date()).toISOString(),
    coordinates: 'PDF points, origin at the top-left corner of the page as displayed, y downwards',
    formPages: runs.map((_, i) => i + 1),
    fields: fields.sort(order),
    marks: marks.sort(order),
    signatures: signatures.sort(order),
  };
}
