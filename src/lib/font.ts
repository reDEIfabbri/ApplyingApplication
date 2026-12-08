import * as fontkitModule from '@pdf-lib/fontkit';
import type { FontMetrics } from './textLayout';

/** CSS font-family name under which the bundled font is registered for the preview. */
export const FORM_FONT_FAMILY = 'FormSerif';

// The package's ES build only has a default export while its typings declare
// named exports; this works for both.
export const fontkit = ((fontkitModule as unknown as { default?: typeof fontkitModule }).default ??
  fontkitModule) as typeof fontkitModule;

type FontkitFont = fontkitModule.Font;

/** Builds width/ascent metrics from the font file (same numbers pdf-lib uses). */
export function metricsFromFontBytes(bytes: Uint8Array): FontMetrics {
  const font: FontkitFont = fontkit.create(bytes);
  const upm = font.unitsPerEm;
  const cache = new Map<string, number>();
  const charWidth = (ch: string) => {
    let w = cache.get(ch);
    if (w === undefined) {
      w = font.layout(ch).glyphs.reduce((sum, g) => sum + g.advanceWidth, 0) / upm;
      cache.set(ch, w);
    }
    return w;
  };
  return {
    widthEm: (text: string) => {
      let total = 0;
      for (const ch of text) total += charWidth(ch);
      return total;
    },
    ascent: font.ascent / upm,
    descent: Math.abs(font.descent) / upm,
  };
}

export interface LoadedFont {
  bytes: Uint8Array;
  metrics: FontMetrics;
}

let loading: Promise<LoadedFont> | null = null;

/** Loads the bundled TTF once: registers it for CSS and prepares metrics. */
export function loadFormFont(): Promise<LoadedFont> {
  loading ??= (async () => {
    const url = (await import('../assets/fonts/LiberationSerif-Regular.ttf?url')).default;
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const face = new FontFace(FORM_FONT_FAMILY, bytes.slice().buffer);
    await face.load();
    document.fonts.add(face);
    return { bytes, metrics: metricsFromFontBytes(bytes) };
  })();
  return loading;
}
