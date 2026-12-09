// Shared data model.
//
// Coordinate convention for everything placed on the form ("overlays"):
// PDF points in the page's *viewport space at scale 1*, i.e. exactly what the
// user sees: origin at the top-left corner of the displayed page, x to the
// right, y downwards, page rotation already applied. Preview multiplies by the
// zoom factor; export converts to PDF user space with `viewportToPdf`.

/** Geometry of one PDF page as pdf.js reports it. */
export interface PageGeom {
  /** Visible box (CropBox) in PDF user space: [x1, y1, x2, y2]. */
  view: [number, number, number, number];
  /** /Rotate of the page in degrees clockwise: 0, 90, 180 or 270. */
  rotate: number;
}

export type Rgb = string; // '#rrggbb'

interface OverlayBase {
  id: string;
  /** 0-based page index of the form. */
  page: number;
}

export interface TextOverlay extends OverlayBase {
  kind: 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  /** Preferred size; the layout may shrink it to fit the box. */
  fontSize: number;
  color: Rgb;
  /** Created from a date line ("Kelt:", "Dátum:") – offers a date picker. */
  date?: boolean;
  /** Number field: only digits and number punctuation can be typed. */
  numeric?: boolean;
  /** Label printed before the field on the form (from fill-line detection). */
  label?: string;
  /** ISO date chosen in the date picker, if the text still shows it. */
  isoDate?: string;
  /** Date field without a place prefix (e.g. "Születési ideje:"). */
  noPlace?: boolean;
  /** Part of a split date line ("……év……hónap……nap"); the parts share `dateGroup`. */
  datePart?: DatePart;
  dateGroup?: string;
}

export type DatePart = 'year' | 'month' | 'day';

export interface XOverlay extends OverlayBase {
  kind: 'x';
  /** Centre of the mark. */
  x: number;
  y: number;
  size: number;
  color: Rgb;
}

/** A line under (or, with `strike`, through) printed text. */
export interface UnderlineOverlay extends OverlayBase {
  kind: 'underline';
  /** Strikethrough: the line goes through the middle of the letters ("a nem kívánt rész törlendő"). */
  strike?: boolean;
  x1: number;
  x2: number;
  y: number;
  color: Rgb;
}

export interface SignatureOverlay extends OverlayBase {
  kind: 'signature';
  x: number;
  y: number;
  w: number;
  h: number;
  assetId: string;
}

export type Overlay = TextOverlay | XOverlay | UnderlineOverlay | SignatureOverlay;

/** A signature image prepared in the browser (EXIF applied, optionally background-removed). */
export interface SignatureAsset {
  id: string;
  /** Processed image as a canvas, kept in full resolution until export. */
  canvas: HTMLCanvasElement;
  /** True when the background was removed (image has transparency). */
  transparent: boolean;
  url: string; // object URL for the preview
}

/** A file the user attached as proof. */
export interface ProofSource {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  bytes: Uint8Array;
  /** For images: object URL used for thumbnails and decoding. */
  url?: string;
  pageCount: number;
}

/** One page in the submission order (after the form pages). */
export interface ProofPage {
  id: string;
  sourceId: string;
  /** Page index inside the source PDF (0 for images). */
  index: number;
  /** Extra clockwise rotation chosen by the user: 0, 90, 180, 270. */
  rotation: number;
}

/** A detected fill-in line ("……", "____") the user can click to create a text box. */
export interface FillHint {
  page: number;
  x: number;
  /** Baseline of the dotted line (viewport space). */
  y: number;
  w: number;
  /** Font size of the dots, used to size the text box. */
  fontSize: number;
  /** Text printed before the line on the form, e.g. "Jelentkező neve:". */
  label: string;
  date: boolean;
  /** The label/unit suggests a number ("... fő", "átlaga:", "Évfolyam:"). */
  numeric: boolean;
  /** Date without a place prefix (birth date). */
  noPlace?: boolean;
  /** Part of a split date line ("……év……hónap……nap"), see TextOverlay. */
  datePart?: DatePart;
  dateGroup?: string;
  /**
   * Where it came from: a dotted line, an empty table cell, the space before a
   * unit in a cell, or the free space after a label ending in ":".
   */
  source?: 'line' | 'cell' | 'unit' | 'label';
  /** Empty table cell: the whole writable area of the cell. */
  box?: { x: number; y: number; w: number; h: number };
}
