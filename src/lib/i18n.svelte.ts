// UI strings. Hungarian is the default for Hungarian systems, English otherwise.

const en = {
  appTitle: 'Application Assembler',
  openForm: 'Open form…',
  replaceForm: 'Replace form…',
  toolText: 'Text',
  toolTextHint: 'Click on the form to write. Tip: click a highlighted dotted line or table cell, then use Tab / Enter to jump to the next one.',
  toolNumber: 'Number',
  toolNumberHint:
    'Click on the form to write a number (only digits and + - . , / can be typed). Lines asking for a number are highlighted in orange.',
  toNumber: 'Make it a number field',
  toText: 'Make it a text field',
  toolX: 'X mark',
  toolXHint: 'Click to put an X (e.g. into a checkbox). Click an X again to remove it.',
  toolUnderline: 'Underline',
  toolUnderlineHint: 'Drag across a word to underline it (for "underline the correct one" choices).',
  toolStrike: 'Strikethrough',
  toolStrikeHint: 'Drag across a word to cross it out (for "cross out what does not apply" choices).',
  fontSize: 'Size',
  color: 'Colour',
  colorBlue: 'Blue ink',
  colorBlack: 'Black',
  addSignature: 'Signature…',
  undo: 'Undo',
  redo: 'Redo',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  showHints: 'Highlight fields to fill in',
  generate: 'Generate Application PDF',
  language: 'Magyar',
  dropFormTitle: 'Drop the application form here',
  dropFormBody: 'The form must be a PDF file.',
  dropFormButton: 'Choose PDF…',
  docxHelp:
    'Word documents can not be opened directly. Open the form in Word, Google Docs or LibreOffice, choose "Save as" / "Download" → PDF, then drop the PDF here.',
  unsupported: 'This file type is not supported: {name}',
  passwordPdf: '"{name}" is password protected. Please open it and save/print it as a PDF without a password.',
  brokenFile: '"{name}" could not be opened. Is it a valid PDF or image?',
  pagesTitle: 'Pages in submission order',
  formPage: 'Form – page {n}',
  addProofs: 'Add proof documents…',
  dropProofs: 'Drop PDFs or photos/scans here',
  rotate: 'Rotate 90°',
  remove: 'Remove page',
  moveUp: 'Move up',
  moveDown: 'Move down',
  pageOf: 'page {n}/{total}',
  delete: 'Delete',
  move: 'Drag to move',
  resize: 'Drag to resize',
  insertDate: 'Insert date',
  place: 'Place (e.g. Pécs)',
  insert: 'Insert',
  cancel: 'Cancel',
  signatureTitle: 'Add your signature',
  signatureHelp:
    'Sign a white sheet of paper with a pen, then take a photo or scan of it. After placing it you can drag it onto the signature line and resize it with the corner handle.',
  signatureChoose: 'Choose image…',
  removeBackground: 'Remove white background',
  place_it: 'Place on form',
  working: 'Working…',
  preparing: 'Preparing pages ({done}/{total})…',
  saving: 'Saving…',
  savedAs: 'Saved: {name} ({size})',
  tooBig: 'The file is {size}. Many e-mail services only accept attachments up to about 20 MB – consider removing or re-scanning large pages.',
  confirmReplace: 'Replace the form? Everything you wrote on the current form will be removed.',
  ok: 'OK',
  noForm: 'Open the application form first.',
  emptyExport: 'Nothing to export yet.',
  close: 'Close',
};

export type StringKey = keyof typeof en;

const hu: Record<StringKey, string> = {
  appTitle: 'Jelentkezés-összeállító',
  openForm: 'Űrlap megnyitása…',
  replaceForm: 'Űrlap cseréje…',
  toolText: 'Szöveg',
  toolTextHint:
    'Kattints az űrlapra az íráshoz. Tipp: kattints egy kiemelt pontozott vonalra vagy táblázatcellára, majd a Tab / Enter billentyűvel ugorj a következőre.',
  toolNumber: 'Szám',
  toolNumberHint:
    'Kattints az űrlapra egy szám beírásához (csak számjegyek és + - . , / írhatók). A számot kérő sorok narancssárgával vannak kiemelve.',
  toNumber: 'Legyen számmező',
  toText: 'Legyen szövegmező',
  toolX: 'X jel',
  toolXHint: 'Kattints, hogy X-et tegyél (pl. egy négyzetbe). Az X-re újra kattintva törlöd.',
  toolUnderline: 'Aláhúzás',
  toolUnderlineHint: 'Húzd végig az egeret egy szón az aláhúzáshoz („a megfelelő aláhúzandó” kérdésekhez).',
  toolStrike: 'Áthúzás',
  toolStrikeHint: 'Húzd végig az egeret egy szón az áthúzáshoz („a nem kívánt rész törlendő” kérdésekhez).',
  fontSize: 'Méret',
  color: 'Szín',
  colorBlue: 'Kék tinta',
  colorBlack: 'Fekete',
  addSignature: 'Aláírás…',
  undo: 'Visszavonás',
  redo: 'Újra',
  zoomIn: 'Nagyítás',
  zoomOut: 'Kicsinyítés',
  showHints: 'Kitöltendő helyek kiemelése',
  generate: 'Jelentkezési PDF készítése',
  language: 'English',
  dropFormTitle: 'Húzd ide a jelentkezési lapot',
  dropFormBody: 'Az űrlapnak PDF fájlnak kell lennie.',
  dropFormButton: 'PDF kiválasztása…',
  docxHelp:
    'Word dokumentumot nem lehet közvetlenül megnyitni. Nyisd meg az űrlapot Wordben, Google Dokumentumokban vagy LibreOffice-ban, válaszd a „Mentés másként” / „Letöltés” → PDF lehetőséget, majd húzd ide a PDF-et.',
  unsupported: 'Ez a fájltípus nem támogatott: {name}',
  passwordPdf: 'A(z) „{name}” jelszóval védett. Nyisd meg, és mentsd/nyomtasd PDF-be jelszó nélkül.',
  brokenFile: 'A(z) „{name}” nem nyitható meg. Biztosan érvényes PDF vagy kép?',
  pagesTitle: 'Oldalak a beadás sorrendjében',
  formPage: 'Űrlap – {n}. oldal',
  addProofs: 'Igazolások hozzáadása…',
  dropProofs: 'Húzd ide a PDF-eket vagy a fotókat/szkenneléseket',
  rotate: 'Forgatás 90°-kal',
  remove: 'Oldal eltávolítása',
  moveUp: 'Feljebb',
  moveDown: 'Lejjebb',
  pageOf: '{n}/{total}. oldal',
  delete: 'Törlés',
  move: 'Húzd az áthelyezéshez',
  resize: 'Húzd az átméretezéshez',
  insertDate: 'Dátum beszúrása',
  place: 'Hely (pl. Pécs)',
  insert: 'Beszúrás',
  cancel: 'Mégse',
  signatureTitle: 'Aláírás hozzáadása',
  signatureHelp:
    'Írd alá tollal egy fehér papírlapon, majd fényképezd vagy szkenneld be. Elhelyezés után ráhúzhatod az aláírás vonalára, és a sarkánál fogva átméretezheted.',
  signatureChoose: 'Kép kiválasztása…',
  removeBackground: 'Fehér háttér eltávolítása',
  place_it: 'Elhelyezés az űrlapon',
  working: 'Dolgozom…',
  preparing: 'Oldalak előkészítése ({done}/{total})…',
  saving: 'Mentés…',
  savedAs: 'Elmentve: {name} ({size})',
  tooBig:
    'A fájl mérete {size}. Sok levelezőrendszer csak kb. 20 MB-os mellékletet fogad el – érdemes a nagy oldalakat eltávolítani vagy újraszkennelni.',
  confirmReplace: 'Lecseréled az űrlapot? Minden, amit a jelenlegi űrlapra írtál, törlődik.',
  ok: 'OK',
  noForm: 'Előbb nyisd meg a jelentkezési lapot.',
  emptyExport: 'Még nincs mit menteni.',
  close: 'Bezárás',
};

const dictionaries = { en, hu };
export type Lang = keyof typeof dictionaries;

const initial: Lang =
  typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('hu') ? 'hu' : 'en';

export const i18n = $state({ lang: initial as Lang });

export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  let s: string = dictionaries[i18n.lang][key] ?? en[key];
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
