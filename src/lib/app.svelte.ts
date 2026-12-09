// Application state and actions. Nothing is persisted between sessions (SPEC §1 "Stateless").

import { detectFillLines, detectLabelLines, type TextRun } from './detect';
import { datePartText } from './dates';
import { buildApplicationPdf, canEditPdf, type OutputPage, type PreparedSignature } from './exportPdf';
import { loadFormFont } from './font';
import { viewportSize, TARGET_DPI } from './geometry';
import { formatSize, t } from './i18n.svelte';
import { canvasToBytes, decodeImage, loadSignatureCanvas, prepareProofImage, prepareSignature, type PreparedImage } from './images';
import { openPdf, pageGeom, PasswordProtectedError, renderPage, tableCells, textRuns, type PDFDocumentProxy } from './pdfjs';
import { cellHints } from './tables';
import { buildFormData, FORM_DATA_FILENAME } from './formData';
import { saveFile } from './save';
import { firstBaselineOffset, PAD_X, singleLineBoxHeight, type FontMetrics } from './textLayout';
import type { FillHint, Overlay, PageGeom, ProofPage, ProofSource, SignatureAsset, TextOverlay } from './types';

/** `number` creates number-only text boxes. */
/** Height of a strikethrough above the baseline, in ems (middle of the x-height of Times-like fonts). */
export const STRIKE_RISE = 0.27;

export type Tool = 'text' | 'number' | 'x' | 'underline' | 'strike';

export const BLUE_INK = '#1b2a6b';
export const BLACK = '#111111';
export const X_SIZE = 9;

let counter = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(++counter).toString(36)}`;

interface SourceRuntime {
  source: ProofSource;
  blob?: Blob;
  pdf?: PDFDocumentProxy;
  editable?: Promise<boolean>;
}

interface Notice {
  kind: 'info' | 'error' | 'warning';
  text: string;
}

type FileTarget = 'auto' | 'form' | 'proof';

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = (f: File) => /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
const isWordLike = (f: File) => /\.(docx?|odt|rtf|pages)$/i.test(f.name);

class AppState {
  // ----- form -----
  formName = $state<string | null>(null);
  formPages = $state.raw<PageGeom[]>([]);
  hints = $state.raw<FillHint[]>([]);
  overlays = $state<Overlay[]>([]);
  formBytes: Uint8Array | null = null;
  formPdf = $state.raw<PDFDocumentProxy | null>(null);
  runs: TextRun[][] = [];

  // ----- editing -----
  tool = $state<Tool>('text');
  selectedId = $state<string | null>(null);
  /** Text box that should receive keyboard focus once rendered. */
  focusId = $state<string | null>(null);
  zoom = $state(1.3);
  color = $state(BLUE_INK);
  fontSize = $state(12);
  showHints = $state(true);
  place = $state('');
  canUndo = $state(false);
  canRedo = $state(false);
  private past: string[] = ['[]'];
  private future: string[] = [];

  // ----- proofs -----
  proofs = $state<ProofPage[]>([]);
  sources = new Map<string, SourceRuntime>();
  signatures = new Map<string, SignatureAsset>();

  // ----- UI -----
  busy = $state<string | null>(null);
  notice = $state<Notice | null>(null);
  confirmText = $state<string | null>(null);
  private confirmResolve: ((ok: boolean) => void) | null = null;
  signatureDialog = $state<{ file: Blob | null; at?: { page: number; x: number; y: number } } | null>(null);
  metrics = $state.raw<FontMetrics | null>(null);

  constructor() {
    void loadFormFont().then((f) => (this.metrics = f.metrics));
  }

  // ================= notices & confirm =================

  notify(kind: Notice['kind'], text: string) {
    this.notice = { kind, text };
  }

  confirm(text: string): Promise<boolean> {
    this.confirmText = text;
    return new Promise((resolve) => (this.confirmResolve = resolve));
  }

  answerConfirm(ok: boolean) {
    this.confirmText = null;
    this.confirmResolve?.(ok);
    this.confirmResolve = null;
  }

  // ================= files =================

  async addFiles(files: File[], target: FileTarget = 'auto') {
    for (const file of files) {
      if (isWordLike(file)) {
        this.notify('warning', t('docxHelp'));
      } else if (isPdf(file)) {
        if (target === 'form' || (target === 'auto' && !this.formName)) {
          await this.loadForm(file);
          target = 'proof'; // further PDFs in the same drop are proofs
        } else {
          await this.addProof(file);
        }
      } else if (isImage(file)) {
        await this.addProof(file);
      } else {
        this.notify('error', t('unsupported', { name: file.name }));
      }
    }
  }

  private async openPdfFile(file: File): Promise<{ bytes: Uint8Array; pdf: PDFDocumentProxy } | null> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      return { bytes, pdf: await openPdf(bytes) };
    } catch (e) {
      this.notify('error', t(e instanceof PasswordProtectedError ? 'passwordPdf' : 'brokenFile', { name: file.name }));
      return null;
    }
  }

  async loadForm(file: File) {
    if (this.formName && this.overlays.length && !(await this.confirm(t('confirmReplace')))) return;
    this.busy = t('working');
    try {
      const opened = await this.openPdfFile(file);
      if (!opened) return;
      const { metrics } = await loadFormFont();
      const pages: PageGeom[] = [];
      const runs: TextRun[][] = [];
      const hints: FillHint[] = [];
      for (let i = 1; i <= opened.pdf.numPages; i++) {
        const page = await opened.pdf.getPage(i);
        pages.push(pageGeom(page));
        const r = await textRuns(page).catch(() => []);
        runs.push(r);
        hints.push(...detectFillLines(i - 1, r, metrics));
        const cells = await tableCells(page).catch(() => []);
        hints.push(...cellHints(i - 1, cells, r, metrics));
        hints.push(...detectLabelLines(i - 1, r, cells));
      }
      void this.formPdf?.loadingTask.destroy();
      this.formBytes = opened.bytes;
      this.formPdf = opened.pdf;
      this.formPages = pages;
      this.runs = runs;
      this.hints = hints;
      this.formName = file.name;
      this.overlays = [];
      this.selectedId = null;
      this.past = ['[]'];
      this.future = [];
      this.syncHistoryFlags();
      this.notice = null;
    } finally {
      this.busy = null;
    }
  }

  async addProof(file: File) {
    const id = newId('s');
    if (isPdf(file)) {
      const opened = await this.openPdfFile(file);
      if (!opened) return;
      const source: ProofSource = { id, name: file.name, kind: 'pdf', bytes: opened.bytes, pageCount: opened.pdf.numPages };
      this.sources.set(id, { source, pdf: opened.pdf, editable: canEditPdf(opened.bytes) });
      for (let i = 0; i < source.pageCount; i++) this.proofs.push({ id: newId('p'), sourceId: id, index: i, rotation: 0 });
    } else {
      try {
        const img = await decodeImage(file);
        if ('close' in img) img.close();
      } catch {
        this.notify('error', t('brokenFile', { name: file.name }));
        return;
      }
      const source: ProofSource = {
        id,
        name: file.name,
        kind: 'image',
        bytes: new Uint8Array(),
        url: URL.createObjectURL(file),
        pageCount: 1,
      };
      this.sources.set(id, { source, blob: file });
      this.proofs.push({ id: newId('p'), sourceId: id, index: 0, rotation: 0 });
    }
  }

  rotateProof(id: string) {
    const p = this.proofs.find((x) => x.id === id);
    if (p) p.rotation = (p.rotation + 90) % 360;
  }

  removeProof(id: string) {
    const i = this.proofs.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [removed] = this.proofs.splice(i, 1);
    if (!this.proofs.some((p) => p.sourceId === removed.sourceId)) {
      const rt = this.sources.get(removed.sourceId);
      if (rt?.source.url) URL.revokeObjectURL(rt.source.url);
      void rt?.pdf?.loadingTask.destroy();
      this.sources.delete(removed.sourceId);
    }
  }

  moveProof(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= this.proofs.length || to >= this.proofs.length) return;
    const [p] = this.proofs.splice(from, 1);
    this.proofs.splice(to, 0, p);
  }

  // ================= overlays & history =================

  pageSize(page: number) {
    return viewportSize(this.formPages[page]);
  }

  /** Records the current overlays as an undo step (no-op if unchanged). */
  commit() {
    const snap = JSON.stringify(this.overlays);
    if (snap === this.past[this.past.length - 1]) return;
    this.past.push(snap);
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    this.syncHistoryFlags();
  }

  undo() {
    if (this.past.length < 2) return;
    this.future.push(this.past.pop()!);
    this.overlays = JSON.parse(this.past[this.past.length - 1]);
    this.selectedId = null;
    this.syncHistoryFlags();
  }

  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(next);
    this.overlays = JSON.parse(next);
    this.selectedId = null;
    this.syncHistoryFlags();
  }

  private syncHistoryFlags() {
    this.canUndo = this.past.length > 1;
    this.canRedo = this.future.length > 0;
  }

  find(id: string | null) {
    return id ? this.overlays.find((o) => o.id === id) : undefined;
  }

  add(o: Overlay, focus = false) {
    this.overlays.push(o);
    this.selectedId = o.id;
    if (focus) this.focusId = o.id;
    if (o.kind !== 'text') this.commit();
  }

  remove(id: string) {
    const i = this.overlays.findIndex((o) => o.id === id);
    if (i < 0) return;
    this.overlays.splice(i, 1);
    if (this.selectedId === id) this.selectedId = null;
    this.commit();
  }

  /** Called when a text box loses focus: drop it if empty, record history. */
  finishText(id: string) {
    const o = this.find(id);
    if (o?.kind === 'text' && !o.text.trim()) {
      const i = this.overlays.indexOf(o);
      this.overlays.splice(i, 1);
      if (this.selectedId === id) this.selectedId = null;
    }
    this.commit();
  }

  /** New text box whose first line sits at `baseline` (viewport space). */
  private textBox(
    page: number,
    x: number,
    baseline: number,
    w: number,
    extra: Partial<Pick<TextOverlay, 'date' | 'numeric' | 'label' | 'fontSize' | 'noPlace' | 'datePart' | 'dateGroup'>> = {},
  ): TextOverlay {
    const fs = extra.fontSize ?? this.fontSize;
    const m = this.metrics!;
    return {
      id: newId('t'),
      kind: 'text',
      page,
      x,
      y: baseline - firstBaselineOffset(fs, m),
      w,
      h: singleLineBoxHeight(fs),
      text: '',
      fontSize: fs,
      color: this.color,
      ...extra,
    };
  }

  addTextAt(page: number, x: number, y: number) {
    if (!this.metrics) return;
    const { width } = this.pageSize(page);
    const left = Math.max(0, x - PAD_X);
    const w = Math.max(40, Math.min(220, width - left - 8));
    this.add(this.textBox(page, left, y + this.fontSize * 0.3, w, { numeric: this.tool === 'number' }), true);
  }

  addTextFromHint(h: FillHint) {
    if (!this.metrics) return;
    const box = this.boxFromHint(h);
    this.add(box, true);
    return box;
  }

  /** The text box a hint turns into (not added yet). */
  private boxFromHint(h: FillHint): TextOverlay {
    // Number tool, or a line whose label/unit suggests a number ("… fő", "átlaga:").
    const numeric = this.tool === 'number' || (h.numeric && !h.date);
    const date = h.date && this.tool !== 'number';
    const extra = {
      date,
      numeric,
      label: h.label || this.labelAbove(h),
      ...(date && h.noPlace ? { noPlace: true } : {}),
      ...(date && h.dateGroup ? { datePart: h.datePart, dateGroup: h.dateGroup } : {}),
    };
    let box: TextOverlay;
    if (h.box) {
      // Empty table cell: one line in the middle of a short cell, or fill a tall cell.
      const fontSize = Math.min(this.fontSize, Math.max(6, (h.box.h - 2) / 1.25));
      box = this.textBox(h.page, h.box.x, h.y, h.box.w, { ...extra, fontSize });
      // Only cells with room for 3+ lines get a multi-line box (e.g. "Notes").
      if (h.box.h >= singleLineBoxHeight(fontSize) * 2.6) {
        box.y = h.box.y;
        box.h = h.box.h;
      }
    } else if (h.source === 'unit' || h.source === 'label') {
      // Same baseline as the unit word ("… Ft") or the label ("Mellékletek száma:").
      box = this.textBox(h.page, h.x, h.y, h.w, extra);
    } else {
      // Sit slightly above the dots so they stay visible as an underline.
      box = this.textBox(h.page, h.x, h.y - 1.5, Math.max(h.w, 30), extra);
    }
    return box;
  }

  /** Fills every part of a split date line ("……év……hónap……nap") from one picked date. */
  fillDateGroup(group: string, iso: string) {
    if (!this.metrics) return;
    for (const h of this.hints.filter((x) => x.dateGroup === group && x.datePart)) {
      const text = datePartText(iso, h.datePart!);
      const existing = this.overlays.find(
        (o): o is TextOverlay => o.kind === 'text' && o.dateGroup === group && o.datePart === h.datePart,
      );
      if (existing) {
        existing.text = text;
        existing.isoDate = iso;
      } else {
        this.overlays.push({ ...this.boxFromHint(h), date: true, datePart: h.datePart, dateGroup: group, text, isoDate: iso });
      }
    }
    this.commit();
  }

  /** For a continuation line without its own label: the label of the closest labelled line above. */
  private labelAbove(h: FillHint): string {
    const above = this.hints
      .filter((o) => o.page === h.page && o.y < h.y && o.y > h.y - h.fontSize * 4 && o.label)
      .sort((a, b) => b.y - a.y)[0];
    return above?.label ?? '';
  }

  /** Hints not already covered by a text box. */
  freeHints(page: number): FillHint[] {
    const boxes = this.overlays.filter((o): o is TextOverlay => o.kind === 'text' && o.page === page);
    return this.hints.filter(
      (h) =>
        h.page === page &&
        // covered = a box overlaps it horizontally and contains its baseline
        !boxes.some((b) => h.x < b.x + b.w - 2 && h.x + h.w > b.x + 2 && h.y > b.y && h.y < b.y + b.h + 2),
    );
  }

  /**
   * Moves focus to the next fill-in field in reading order (Tab / Enter):
   * an existing text box or a free hint, which becomes a new text box.
   */
  focusNextField(fromId: string, backwards = false): boolean {
    const from = this.find(fromId);
    if (!from || from.kind !== 'text' || !this.metrics) return false;
    const fromBaseline = from.y + firstBaselineOffset(from.fontSize, this.metrics);
    type Field = { page: number; x: number; y: number; hint?: FillHint; box?: TextOverlay };
    const fields: Field[] = [];
    for (let p = 0; p < this.formPages.length; p++) {
      for (const h of this.freeHints(p)) fields.push({ page: p, x: h.x, y: h.y, hint: h });
    }
    for (const o of this.overlays) {
      if (o.kind === 'text' && o.id !== fromId) {
        fields.push({ page: o.page, x: o.x, y: o.y + firstBaselineOffset(o.fontSize, this.metrics), box: o });
      }
    }
    const key = (f: { page: number; x: number; y: number }) => [f.page, Math.round(f.y / 4), f.x] as const;
    const cmp = (a: readonly number[], b: readonly number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    const here = key({ page: from.page, x: from.x, y: fromBaseline });
    const sorted = fields.sort((a, b) => cmp(key(a), key(b)));
    const next = backwards
      ? sorted.filter((f) => cmp(key(f), here) < 0).pop()
      : sorted.find((f) => cmp(key(f), here) > 0);
    if (!next) return false;
    if (next.hint) this.addTextFromHint(next.hint);
    else if (next.box) {
      this.selectedId = next.box.id;
      this.focusId = next.box.id;
    }
    return true;
  }

  /**
   * Snaps an underline to just below the baseline of nearby text, or a
   * strikethrough to the middle of its lowercase letters.
   */
  underlineY(page: number, x1: number, x2: number, y: number, strike = false): number {
    let best = y;
    let bestDist = 9;
    for (const r of this.runs[page] ?? []) {
      if (r.x > Math.max(x1, x2) || r.x + r.width < Math.min(x1, x2)) continue;
      const lineY = strike ? r.y - r.fontSize * STRIKE_RISE : r.y + r.fontSize * 0.14;
      const d = Math.abs(lineY - y);
      if (d < bestDist) {
        bestDist = d;
        best = lineY;
      }
    }
    return best;
  }

  // ================= signature =================

  async placeSignature(file: Blob, removeBackground: boolean, at?: { page: number; x: number; y: number }) {
    const canvas = await loadSignatureCanvas(file, removeBackground);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    const asset: SignatureAsset = {
      id: newId('a'),
      canvas,
      transparent: removeBackground,
      url: URL.createObjectURL(blob!),
    };
    this.signatures.set(asset.id, asset);

    const h = 34;
    const w = Math.min(170, (h * canvas.width) / canvas.height);
    const hh = (w * canvas.height) / canvas.width;
    let page = at?.page ?? this.formPages.length - 1;
    let x: number;
    let y: number;
    if (at) {
      x = at.x - w / 2;
      y = at.y - hh / 2;
    } else {
      // Look for the signature label ("aláírás" / "signature") and sit above it.
      const label = this.findSignatureLabel();
      if (label) {
        page = label.page;
        x = label.x + label.width / 2 - w / 2;
        y = label.y - label.fontSize * 1.1 - hh;
      } else {
        const size = this.pageSize(page);
        x = size.width - w - 70;
        y = size.height - hh - 110;
      }
    }
    this.add({ id: newId('g'), kind: 'signature', page, x, y, w, h: hh, assetId: asset.id });
  }

  private findSignatureLabel() {
    for (let p = this.runs.length - 1; p >= 0; p--) {
      const run = this.runs[p].find((r) => /al[áa][íi]r[áa]s|signature/i.test(r.str) && !/al[áa][íi]rott/i.test(r.str));
      if (run) return { page: p, ...run };
    }
    return null;
  }

  // ================= export =================

  async exportPdf() {
    if (!this.formPdf && !this.proofs.length) {
      this.notify('info', t('emptyExport'));
      return;
    }
    try {
      const font = await loadFormFont();
      const overlays = $state.snapshot(this.overlays) as Overlay[];
      const total = this.proofs.length + 1;
      let done = 0;
      const progress = () => (this.busy = t('preparing', { done, total }));
      progress();

      // --- form ---
      let form = null;
      if (this.formPdf && this.formBytes) {
        const editable = await canEditPdf(this.formBytes);
        const signatures: Record<string, PreparedSignature> = {};
        for (const o of overlays) {
          if (o.kind !== 'signature') continue;
          const asset = this.signatures.get(o.assetId);
          if (asset) signatures[o.id] = await prepareSignature(asset.canvas, asset.transparent, o.w, o.h);
        }
        const rasterPages = editable ? undefined : await this.rasterizeAll(this.formPdf);
        form = { bytes: editable ? this.formBytes : null, rasterPages, pages: this.formPages, overlays, signatures };
      }
      done++;
      progress();

      // --- proofs ---
      const pdfs: Record<string, Uint8Array> = {};
      const proofPages: OutputPage[] = [];
      for (const p of this.proofs) {
        const rt = this.sources.get(p.sourceId);
        if (!rt) continue;
        if (rt.source.kind === 'image') {
          const img = await prepareProofImage(rt.blob!, p.rotation);
          proofPages.push({ kind: 'image', jpeg: img.jpeg, width: img.width, height: img.height });
        } else if (await rt.editable) {
          pdfs[rt.source.id] = rt.source.bytes;
          proofPages.push({ kind: 'pdf', docKey: rt.source.id, index: p.index, rotation: p.rotation });
        } else {
          // Encrypted or unusual PDF: include a 200 DPI image of the page instead.
          const img = await this.rasterize(rt.pdf!, p.index, p.rotation);
          proofPages.push({ kind: 'image', ...img });
        }
        done++;
        progress();
        await new Promise((r) => setTimeout(r)); // let the UI update
      }

      const attachments = [];
      if (form) {
        const data = buildFormData({ formName: this.formName, overlays, runs: this.runs, metrics: font.metrics });
        attachments.push({
          name: FORM_DATA_FILENAME,
          bytes: new TextEncoder().encode(JSON.stringify(data, null, 2)),
          mimeType: 'application/json',
          description: 'Filled-in form fields (machine-readable)',
        });
      }
      const bytes = await buildApplicationPdf({ form, pdfs, proofPages, font, attachments });
      this.busy = t('saving');
      const base = (this.formName ?? 'application').replace(/\.pdf$/i, '');
      const name = await saveFile(bytes, `${base} - beadando.pdf`);
      if (name) {
        const size = formatSize(bytes.length);
        if (bytes.length > 20 * 1024 * 1024) this.notify('warning', `${t('savedAs', { name, size })} ${t('tooBig', { size })}`);
        else this.notify('info', t('savedAs', { name, size }));
      }
    } catch (e) {
      console.error(e);
      this.notify('error', String((e as Error)?.message ?? e));
    } finally {
      this.busy = null;
    }
  }

  private async rasterizeAll(pdf: PDFDocumentProxy): Promise<PreparedImage[]> {
    const out: PreparedImage[] = [];
    for (let i = 0; i < pdf.numPages; i++) out.push(await this.rasterize(pdf, i, 0));
    return out;
  }

  private async rasterize(pdf: PDFDocumentProxy, index: number, rotation: number): Promise<PreparedImage> {
    const page = await pdf.getPage(index + 1);
    const canvas = document.createElement('canvas');
    const longest = Math.max(page.view[2] - page.view[0], page.view[3] - page.view[1]);
    const scale = Math.min(TARGET_DPI / 72, 5000 / longest);
    await renderPage(page, canvas, scale, rotation, 1).promise;
    // White background behind transparent areas.
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const ctx = flat.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(canvas, 0, 0);
    return { jpeg: await canvasToBytes(flat, 'image/jpeg'), width: flat.width, height: flat.height };
  }
}

export const app = new AppState();
