// Raster image handling in the WebView: decoding (incl. WebP and EXIF
// orientation of phone photos), rotation, downscaling, JPEG encoding and
// signature background removal. SPEC §3.3, §3.5, §4.2.

import { a4For, fitInside, IMAGE_MARGIN, normRotation, targetPixels } from './geometry';

export const JPEG_QUALITY = 0.75;

export type Decoded = HTMLImageElement | ImageBitmap;

export function decodedSize(img: Decoded): { width: number; height: number } {
  return img instanceof HTMLImageElement
    ? { width: img.naturalWidth, height: img.naturalHeight }
    : { width: img.width, height: img.height };
}

/** Decodes an image file. Browsers apply the EXIF orientation of photos automatically. */
export async function decodeImage(blob: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      // fall back to <img> below (older WebKit without options support)
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // The decoded bitmap stays usable after revoking.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

/**
 * Draws `src` rotated clockwise by `rotation` into a new canvas of `outW × outH`
 * (the rotated size). With `whiteBackground`, transparent areas become white.
 */
export function drawRotated(
  src: CanvasImageSource,
  srcW: number,
  srcH: number,
  rotation: number,
  outW: number,
  outH: number,
  whiteBackground: boolean,
): HTMLCanvasElement {
  const canvas = makeCanvas(outW, outH);
  const ctx = canvas.getContext('2d')!;
  if (whiteBackground) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const rot = normRotation(rotation);
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const [dw, dh] = rot % 180 === 0 ? [outW, outH] : [outH, outW];
  ctx.drawImage(src, 0, 0, srcW, srcH, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

/**
 * Step-wise downscaling gives much better quality than one big drawImage jump,
 * which matters for text in scanned documents.
 */
export function downscale(canvas: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  let current = canvas;
  while (current.width / 2 > width && current.height / 2 > height) {
    const half = makeCanvas(Math.round(current.width / 2), Math.round(current.height / 2));
    const ctx = half.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(current, 0, 0, half.width, half.height);
    current = half;
  }
  if (current.width === width && current.height === height) return current;
  const out = makeCanvas(width, height);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(current, 0, 0, width, height);
  return out;
}

export async function canvasToBytes(canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png'): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, JPEG_QUALITY));
  if (!blob) throw new Error('Could not encode image');
  return new Uint8Array(await blob.arrayBuffer());
}

export interface PreparedImage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

/**
 * Prepares a proof photo/scan for an A4 page: applies the user's rotation,
 * reduces it to 200 DPI at its placed size and encodes JPEG q=0.75.
 */
export async function prepareProofImage(blob: Blob, rotation: number): Promise<PreparedImage> {
  const img = await decodeImage(blob);
  const { width: w, height: h } = decodedSize(img);
  const rot = normRotation(rotation);
  const [rw, rh] = rot % 180 === 0 ? [w, h] : [h, w];
  const [pageW, pageH] = a4For(rw, rh);
  const placed = fitInside(rw, rh, pageW - 2 * IMAGE_MARGIN, pageH - 2 * IMAGE_MARGIN);
  const target = targetPixels(rw, rh, placed.width, placed.height);
  const rotated = drawRotated(img, w, h, rot, rw, rh, true);
  const small = downscale(rotated, target.width, target.height);
  if ('close' in img) img.close();
  return { jpeg: await canvasToBytes(small, 'image/jpeg'), width: target.width, height: target.height };
}

/** Rasterised signature at the size it is placed on the form. */
export async function prepareSignature(
  canvas: HTMLCanvasElement,
  transparent: boolean,
  ptW: number,
  ptH: number,
): Promise<{ bytes: Uint8Array; type: 'png' | 'jpg' }> {
  const target = targetPixels(canvas.width, canvas.height, ptW, ptH);
  let src = downscale(canvas, target.width, target.height);
  if (transparent) return { bytes: await canvasToBytes(src, 'image/png'), type: 'png' };
  src = drawRotated(src, src.width, src.height, 0, src.width, src.height, true);
  return { bytes: await canvasToBytes(src, 'image/jpeg'), type: 'jpg' };
}

/**
 * Turns paper-white pixels transparent and darkens the ink (SPEC §4.2), then
 * trims the empty border. Works on photos with grey/uneven paper by measuring
 * the paper brightness instead of assuming pure white.
 */
export function removeWhiteBackground(src: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = src.getContext('2d', { willReadFrequently: true })!;
  const { width, height } = src;
  const data = ctx.getImageData(0, 0, width, height);
  const px = data.data;

  // Paper brightness ≈ 90th percentile of luminance.
  const hist = new Uint32Array(256);
  const lum = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    const l = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    lum[p] = l;
    hist[lum[p]]++;
  }
  let acc = 0;
  let paper = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lum.length * 0.9) {
      paper = v;
      break;
    }
  }
  const clear = paper * 0.88; // at or above: fully transparent
  const solid = paper * 0.55; // at or below: fully opaque

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    const l = lum[p];
    let a = l >= clear ? 0 : l <= solid ? 1 : (clear - l) / (clear - solid);
    a *= px[i + 3] / 255;
    // Boost ink contrast: darken while keeping the hue (blue ink stays blue).
    px[i] = Math.round(px[i] * 0.55);
    px[i + 1] = Math.round(px[i + 1] * 0.55);
    px[i + 2] = Math.round(px[i + 2] * 0.55);
    px[i + 3] = Math.round(a * 255);
    if (a > 0.15) {
      const x = p % width;
      const y = (p - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  ctx.putImageData(data, 0, 0);
  if (maxX < 0) return src; // nothing that looks like ink – keep as is

  const pad = Math.round(Math.max(width, height) * 0.02);
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const out = makeCanvas(maxX - minX + 1, maxY - minY + 1);
  out.getContext('2d')!.drawImage(src, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** Decodes a signature image into a canvas, limited to a sensible working size. */
export async function loadSignatureCanvas(blob: Blob, removeBackground: boolean): Promise<HTMLCanvasElement> {
  const img = await decodeImage(blob);
  const { width, height } = decodedSize(img);
  const max = 1600;
  const s = Math.min(1, max / Math.max(width, height));
  const w = Math.round(width * s);
  const h = Math.round(height * s);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  if ('close' in img) img.close();
  return removeBackground ? removeWhiteBackground(canvas) : canvas;
}
