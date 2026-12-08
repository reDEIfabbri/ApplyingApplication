// Text box layout shared by the on-screen preview and the PDF export, so that
// wrapping, auto-shrinking and baseline positions are identical in both.

export interface FontMetrics {
  /** Advance width of `text` at font size 1 (in em). */
  widthEm(text: string): number;
  /** Ascent / descent as fractions of the em (both positive). */
  ascent: number;
  descent: number;
}

export const LINE_HEIGHT = 1.2;
/** Inner padding of text boxes, in points. */
export const PAD_X = 2;
export const PAD_Y = 1;
export const MIN_FONT_SIZE = 5;
/** Below this, a one-line box wraps onto several lines instead of shrinking further. */
export const SINGLE_LINE_MIN_SIZE = 6.5;

export interface TextLayout {
  fontSize: number;
  lineHeight: number;
  lines: string[];
  /** Top of each line box, relative to the text box's top. */
  lineTops: number[];
  /** Baseline of each line, relative to the text box's top. */
  baselines: number[];
  /** True if even the minimum size could not fit everything. */
  overflow: boolean;
}

function wrapParagraph(par: string, maxW: number, size: number, m: FontMetrics): string[] {
  const width = (s: string) => m.widthEm(s) * size;
  if (par === '') return [''];
  const words = par.split(/(\s+)/); // keep whitespace tokens
  const lines: string[] = [];
  let line = '';
  const pushLongWord = (word: string) => {
    // Break a word that is wider than the box character by character.
    let chunk = '';
    for (const ch of word) {
      if (chunk && width(chunk + ch) > maxW) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    return chunk;
  };
  for (const token of words) {
    if (token === '') continue;
    const isSpace = /^\s+$/.test(token);
    const candidate = line + token;
    if (width(candidate) <= maxW || (isSpace && line !== '')) {
      line = candidate;
      continue;
    }
    if (isSpace) continue; // leading space on a fresh line
    if (line.trim() !== '') lines.push(line.trimEnd());
    line = width(token) > maxW ? pushLongWord(token) : token;
  }
  lines.push(line.trimEnd());
  return lines;
}

export function wrapText(text: string, maxW: number, size: number, m: FontMetrics): string[] {
  return text.split('\n').flatMap((p) => wrapParagraph(p, Math.max(maxW, size), size, m));
}

/** Baseline offset inside a line box, matching how browsers place text with `line-height`. */
export function baselineInLine(size: number, m: FontMetrics): number {
  const lh = size * LINE_HEIGHT;
  return (lh - (m.ascent + m.descent) * size) / 2 + m.ascent * size;
}

export function layoutText(text: string, boxW: number, boxH: number, fontSize: number, m: FontMetrics): TextLayout {
  const innerW = boxW - 2 * PAD_X;
  const innerH = boxH - 2 * PAD_Y;
  const lh0 = fontSize * LINE_HEIGHT;

  // Box made for one line (e.g. a dotted line): keep the text on one line and
  // shrink it to fit the width, as long as it stays readable.
  if (innerH < 2 * lh0 && !text.includes('\n')) {
    const fitting = Math.floor((innerW / Math.max(m.widthEm(text), 1e-6)) * 2) / 2;
    const size = Math.min(fontSize, fitting);
    if (size >= SINGLE_LINE_MIN_SIZE) {
      const lh = size * LINE_HEIGHT;
      // Keep the baseline where it was for the preferred size (text stays on the line).
      const top = PAD_Y + baselineInLine(fontSize, m) - baselineInLine(size, m);
      return { fontSize: size, lineHeight: lh, lines: [text], lineTops: [top], baselines: [top + baselineInLine(size, m)], overflow: false };
    }
  }

  let size = fontSize;
  let lines = wrapText(text, innerW, size, m);
  let overflow = false;
  while (lines.length * size * LINE_HEIGHT > innerH + 0.01 || hasBrokenWord(text, lines)) {
    if (size <= MIN_FONT_SIZE) {
      overflow = lines.length * size * LINE_HEIGHT > innerH + 0.01;
      break;
    }
    size = Math.max(MIN_FONT_SIZE, Math.round((size - 0.5) * 2) / 2);
    lines = wrapText(text, innerW, size, m);
  }
  const lh = size * LINE_HEIGHT;
  const bl = baselineInLine(size, m);
  const lineTops = lines.map((_, i) => PAD_Y + i * lh);
  return { fontSize: size, lineHeight: lh, lines, lineTops, baselines: lineTops.map((t) => t + bl), overflow };
}

/** A single-line box whose text had to be split mid-word should rather shrink. */
function hasBrokenWord(text: string, lines: string[]): boolean {
  const words = new Set(text.split(/\s+/).filter(Boolean));
  return lines.some((l) => l !== '' && !l.split(/\s+/).every((w) => w === '' || words.has(w)));
}

/** Height of a text box that holds exactly one line at `fontSize`. */
export function singleLineBoxHeight(fontSize: number): number {
  return fontSize * LINE_HEIGHT + 2 * PAD_Y;
}

/** Offset from the box top to the first baseline (used to sit text on a dotted line). */
export function firstBaselineOffset(fontSize: number, m: FontMetrics): number {
  return PAD_Y + baselineInLine(fontSize, m);
}
