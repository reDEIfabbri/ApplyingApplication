import type { PageGeom } from './types';

export const A4_W = 595.28;
export const A4_H = 841.89;
/** Resolution raster images are reduced to (SPEC §3.5). */
export const TARGET_DPI = 200;
/** Margin around photos/scans placed on an A4 page, in points (≈5 mm). */
export const IMAGE_MARGIN = 14;

export function normRotation(deg: number): number {
  return ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
}

/** Size of the page as displayed (rotation applied). */
export function viewportSize(g: PageGeom): { width: number; height: number } {
  const w = g.view[2] - g.view[0];
  const h = g.view[3] - g.view[1];
  return normRotation(g.rotate) % 180 === 0 ? { width: w, height: h } : { width: h, height: w };
}

/**
 * Converts a viewport point (scale 1, top-left origin, y down, rotation applied)
 * into PDF user space of the page. Mirrors pdf.js' PageViewport.convertToPdfPoint.
 */
export function viewportToPdf(g: PageGeom, vx: number, vy: number): [number, number] {
  const [x1, y1, x2, y2] = g.view;
  const W = x2 - x1;
  const H = y2 - y1;
  // (ux, uy): position on the unrotated page, top-left origin, y down.
  let ux: number;
  let uy: number;
  switch (normRotation(g.rotate)) {
    case 90:
      ux = vy;
      uy = H - vx;
      break;
    case 180:
      ux = W - vx;
      uy = H - vy;
      break;
    case 270:
      ux = W - vy;
      uy = vx;
      break;
    default:
      ux = vx;
      uy = vy;
  }
  return [x1 + ux, y2 - uy];
}

/**
 * Counter-clockwise angle (degrees, PDF space) of the viewport's +x direction.
 * Text and images drawn with this rotation appear upright to the user.
 */
export function viewportXAngle(g: PageGeom): number {
  const [ax, ay] = viewportToPdf(g, 0, 0);
  const [bx, by] = viewportToPdf(g, 1, 0);
  return Math.round((Math.atan2(by - ay, bx - ax) * 180) / Math.PI);
}

export function isA4(width: number, height: number, tolerance = 3): boolean {
  const a = Math.min(width, height);
  const b = Math.max(width, height);
  return Math.abs(a - A4_W) <= tolerance && Math.abs(b - A4_H) <= tolerance;
}

/** A4 page size with the orientation that suits content of the given size. */
export function a4For(width: number, height: number): [number, number] {
  return width > height ? [A4_H, A4_W] : [A4_W, A4_H];
}

/** Largest size (aspect preserved) of `width × height` fitting inside the box. */
export function fitInside(width: number, height: number, boxW: number, boxH: number) {
  const s = Math.min(boxW / width, boxH / height);
  return { width: width * s, height: height * s, scale: s };
}

/**
 * Where to anchor a drawing call so that content of unrotated size w×h, rotated
 * clockwise by `cwDeg`, ends up with its bounding box's lower-left at (x, y).
 * pdf-lib rotates around the anchor, counter-clockwise, so the returned angle is
 * the pdf-lib `rotate` value.
 */
export function rotatedAnchor(w: number, h: number, cwDeg: number, x: number, y: number) {
  const ccw = -normRotation(cwDeg);
  const r = (ccw * Math.PI) / 180;
  const cos = Math.round(Math.cos(r));
  const sin = Math.round(Math.sin(r));
  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([cx, cy]) => [cx * cos - cy * sin, cx * sin + cy * cos]);
  const minX = Math.min(...corners.map((c) => c[0]));
  const minY = Math.min(...corners.map((c) => c[1]));
  return { x: x - minX, y: y - minY, rotate: ((ccw % 360) + 360) % 360 };
}

/** Pixel size for an image displayed at `ptW × ptH` points, never upscaling. */
export function targetPixels(pxW: number, pxH: number, ptW: number, ptH: number, dpi = TARGET_DPI) {
  const scale = Math.min(1, (ptW * dpi) / 72 / pxW, (ptH * dpi) / 72 / pxH);
  return { width: Math.max(1, Math.round(pxW * scale)), height: Math.max(1, Math.round(pxH * scale)) };
}
