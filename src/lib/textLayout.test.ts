import { describe, expect, it } from 'vitest';
import { metrics } from './testUtils';
import { layoutText, singleLineBoxHeight, wrapText, LINE_HEIGHT, MIN_FONT_SIZE } from './textLayout';

describe('wrapText', () => {
  it('keeps short text on one line', () => {
    expect(wrapText('Kovács Anna', 200, 12, metrics)).toEqual(['Kovács Anna']);
  });

  it('wraps at word boundaries and respects explicit newlines', () => {
    const lines = wrapText('Szeretnék a kollégiumban lakni, mert közel van az egyetemhez.\nMásodik bekezdés', 150, 12, metrics);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines[lines.length - 1]).toBe('Második bekezdés');
    for (const l of lines) expect(metrics.widthEm(l) * 12).toBeLessThanOrEqual(150);
  });
});

describe('layoutText', () => {
  it('uses the preferred size when the text fits', () => {
    const l = layoutText('Pécs', 100, singleLineBoxHeight(12), 12, metrics);
    expect(l.fontSize).toBe(12);
    expect(l.lines).toEqual(['Pécs']);
    expect(l.overflow).toBe(false);
  });

  it('shrinks the font so the text fits a one-line box instead of overflowing', () => {
    const text = 'hosszu.email.cim.peldaul@egyetem.example.com';
    const l = layoutText(text, 120, singleLineBoxHeight(12), 12, metrics);
    expect(l.fontSize).toBeLessThan(12);
    expect(l.lines).toEqual([text]);
  });

  it('keeps one-line fields on one line with the baseline unchanged', () => {
    const h = singleLineBoxHeight(12);
    const normal = layoutText('Pécs', 150, h, 12, metrics);
    const long = layoutText('7621 Pécs, Király utca 12., második emelet 3.', 150, h, 12, metrics);
    expect(long.lines).toHaveLength(1);
    expect(long.fontSize).toBeLessThan(12);
    expect(long.fontSize).toBeGreaterThanOrEqual(6.5);
    expect(metrics.widthEm(long.lines[0]) * long.fontSize).toBeLessThanOrEqual(150 - 4);
    expect(long.baselines[0]).toBeCloseTo(normal.baselines[0], 6);
  });

  it('uses several lines in a tall box', () => {
    const text = 'Miért szeretne ebben a kollégiumban lakni? Mert jó a közösség és közel van.';
    const l = layoutText(text, 200, 12 * LINE_HEIGHT * 4 + 2, 12, metrics);
    expect(l.fontSize).toBe(12);
    expect(l.lines.length).toBeGreaterThan(1);
    expect(l.baselines[1] - l.baselines[0]).toBeCloseTo(12 * LINE_HEIGHT);
  });

  it('reports overflow at the minimum size', () => {
    const l = layoutText('x '.repeat(500), 50, 10, 12, metrics);
    expect(l.fontSize).toBe(MIN_FONT_SIZE);
    expect(l.overflow).toBe(true);
  });
});
