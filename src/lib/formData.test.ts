import { describe, expect, it } from 'vitest';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream } from 'pdf-lib';
import type { TextRun } from './detect';
import { detectFillLines, guessNumeric } from './detect';
import { buildApplicationPdf } from './exportPdf';
import { buildFormData, FORM_DATA_FILENAME, parseNumber, sanitizeNumber } from './formData';
import { fontBytes, metrics } from './testUtils';
import type { Overlay } from './types';

describe('parseNumber', () => {
  it.each([
    ['3,85', 3.85],
    ['4.5', 4.5],
    ['1 234 567', 1234567],
    ['1.234.567', 1234567],
    ['1.234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['-4', -4],
    [' 12 ', 12],
  ])('%s → %d', (text, value) => expect(parseNumber(text)).toBe(value));

  it.each(['', 'abc', '3 fő', '12/3', '1.2.3,4,5'])('rejects %j', (text) => expect(parseNumber(text)).toBeNull());
});

describe('sanitizeNumber', () => {
  it('keeps only number characters', () => {
    expect(sanitizeNumber('+36 (30) 123-4567 abc')).toBe('+36 30 123-4567 ');
    expect(sanitizeNumber('3,85 átlag')).toBe('3,85 ');
  });
});

describe('number guessing', () => {
  it('recognises labels and units that ask for numbers', () => {
    expect(guessNumeric('Előző lezárt félév átlaga:', '')).toBe(true);
    expect(guessNumeric('Évfolyam:', '')).toBe(true);
    expect(guessNumeric('A jelentkezővel egy háztartásban élők:', ' fő, ebből')).toBe(true);
    expect(guessNumeric('Egy főre eső nettó jövedelem:', ' forint.')).toBe(true);
    expect(guessNumeric('Hányadik tanéve lesz ez a kollégiumban?', '')).toBe(true);
  });

  it('does not mark names, addresses or lists as numbers', () => {
    expect(guessNumeric('Jelentkező neve:', '')).toBe(false);
    expect(guessNumeric('Állandó lakcím (irányítószámmal):', '')).toBe(false);
    expect(guessNumeric('Jelenlegi tanulmányok (kar, szak, évfolyam):', '')).toBe(false);
    expect(guessNumeric('A jelentkező NEPTUN kódja:', '')).toBe(false);
  });

  it('reports label and number guess on detected lines', () => {
    const str = 'A jelentkezővel egy háztartásban élők: ...... fő, ebből eltartott: .... fő.';
    const hints = detectFillLines(0, [{ str, x: 0, y: 100, width: metrics.widthEm(str) * 12, fontSize: 12 }], metrics);
    expect(hints.map((h) => [h.label, h.numeric])).toEqual([
      ['A jelentkezővel egy háztartásban élők:', true],
      ['ebből eltartott:', true],
    ]);
  });
});

describe('buildFormData', () => {
  const line = (str: string, x: number, y: number): TextRun => ({ str, x, y, width: metrics.widthEm(str) * 12, fontSize: 12 });
  const runs: TextRun[][] = [[line('Igen □   Nem □', 100, 200), line('Államilag finanszírozott vagy költségtérítéses', 50, 300)]];
  const boxX = (label: string) => 100 + metrics.widthEm(label) * 12 + metrics.widthEm('□') * 6;

  const overlays: Overlay[] = [
    { id: 'a', kind: 'text', page: 0, x: 10, y: 50, w: 100, h: 16, text: 'Kovács Anna', fontSize: 12, color: '#000000', label: 'Név:' },
    { id: 'b', kind: 'text', page: 0, x: 10, y: 70, w: 100, h: 16, text: '3,85', fontSize: 12, color: '#000000', numeric: true, label: 'átlaga:' },
    { id: 'c', kind: 'text', page: 0, x: 10, y: 90, w: 100, h: 16, text: 'Pécs, 2026. június 10.', fontSize: 12, color: '#000000', date: true, isoDate: '2026-06-10' },
    { id: 'd', kind: 'text', page: 0, x: 10, y: 110, w: 100, h: 16, text: '   ', fontSize: 12, color: '#000000' },
    { id: 'x', kind: 'x', page: 0, x: boxX('Igen '), y: 196, size: 9, color: '#000000' },
    {
      id: 'u',
      kind: 'underline',
      page: 0,
      x1: 50,
      x2: 50 + metrics.widthEm('Államilag finanszírozott') * 12,
      y: 301.7,
      color: '#000000',
    },
    { id: 's', kind: 'signature', page: 0, x: 300, y: 700, w: 120, h: 40, assetId: 'z' },
  ];

  const data = buildFormData({ formName: 'form.pdf', overlays, runs, metrics, now: new Date('2026-06-10T10:00:00Z') });

  it('lists filled fields with their type, label and parsed value', () => {
    expect(data.fields.map((f) => [f.type, f.label, f.value])).toEqual([
      ['text', 'Név:', 'Kovács Anna'],
      ['number', 'átlaga:', '3,85'],
      ['date', null, 'Pécs, 2026. június 10.'],
    ]);
    expect(data.fields[1].number).toBe(3.85);
    expect(data.fields[2].isoDate).toBe('2026-06-10');
    expect(data.fields[0].page).toBe(1);
  });

  it('takes the label of a manually placed field from the printed text on its left', () => {
    const r: TextRun[][] = [[line('Mobil száma: ………………', 50, 400)]];
    const x = 50 + metrics.widthEm('Mobil száma: ') * 12;
    const o: Overlay = { id: 'm', kind: 'text', page: 0, x, y: 388, w: 90, h: 16.4, text: '+36 30 123 4567', fontSize: 12, color: '#000000', numeric: true };
    const d = buildFormData({ formName: null, overlays: [o], runs: r, metrics });
    expect(d.fields[0].label).toBe('Mobil száma:');
  });

  it('describes marks with the printed text around them', () => {
    const x = data.marks.find((m) => m.type === 'x')!;
    expect(x.text).toBe('Igen');
    expect(x.textAfter).toBe('Nem');
    const u = data.marks.find((m) => m.type === 'underline')!;
    expect(u.text).toBe('Államilag finanszírozott');
    expect(data.signatures).toHaveLength(1);
  });

  it('reports a strikethrough with the crossed-out words', () => {
    const start = 50 + metrics.widthEm('Államilag finanszírozott vagy ') * 12;
    const o: Overlay = {
      id: 'st',
      kind: 'underline',
      strike: true,
      page: 0,
      x1: start,
      x2: start + metrics.widthEm('költségtérítéses') * 12,
      y: 300 - 12 * 0.27, // STRIKE_RISE above the baseline
      color: '#000000',
    };
    const d = buildFormData({ formName: null, overlays: [o], runs, metrics });
    expect(d.marks).toEqual([expect.objectContaining({ type: 'strikethrough', text: 'költségtérítéses' })]);
  });

  it('is embedded into the exported PDF', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595.28, 841.89]);
    const formBytes = await doc.save();
    const json = new TextEncoder().encode(JSON.stringify(data));
    const out = await buildApplicationPdf({
      form: { bytes: formBytes, pages: [{ view: [0, 0, 595.28, 841.89], rotate: 0 }], overlays: [], signatures: {} },
      pdfs: {},
      proofPages: [],
      font: { bytes: fontBytes, metrics },
      attachments: [{ name: FORM_DATA_FILENAME, bytes: json, mimeType: 'application/json', description: 'fields' }],
    });

    // Read the embedded file back: Catalog → Names → EmbeddedFiles → [name, filespec] → EF → F
    const saved = await PDFDocument.load(out);
    const names = saved.catalog.lookup(PDFName.of('Names'), PDFDict);
    const files = names.lookup(PDFName.of('EmbeddedFiles'), PDFDict).lookup(PDFName.of('Names'), PDFArray);
    expect(files.lookup(0, PDFHexString).decodeText()).toBe(FORM_DATA_FILENAME);
    const spec = files.lookup(1, PDFDict);
    const stream = spec.lookup(PDFName.of('EF'), PDFDict).lookup(PDFName.of('F')) as PDFRawStream;
    const content = JSON.parse(new TextDecoder().decode(decodePDFRawStream(stream).decode()));
    expect(content.fields[1].number).toBe(3.85);
  });
});
