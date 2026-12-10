# Application Assembler

A desktop app for filling in a dormitory application form (PDF), signing it with
a scanned signature, attaching proof documents, and exporting everything as one
A4 PDF ready to e-mail. Everything runs locally and offline; nothing is saved
between sessions. See [SPEC.md](SPEC.md) for the full specification.

## Download

**[⬇ Download the latest version](../../releases/latest)** – pick the file for
your computer under *Assets*:

| System | File to download |
|---|---|
| Windows | `ApplicationAssembler_<version>_Windows_x64-setup.exe` (or the `.msi`) |
| macOS, Apple chip (M1/M2/M3…) | `ApplicationAssembler_<version>_macOS_Apple-Silicon.dmg` |
| macOS, older Intel Macs | `ApplicationAssembler_<version>_macOS_Intel.dmg` |
| Linux | `ApplicationAssembler_<version>_Linux_x64.AppImage` (any distro) or `….deb` (Ubuntu/Debian) |

Not sure which Mac you have? Apple menu → *About This Mac*: "Chip: Apple M…" means
Apple chip, "Processor: Intel" means Intel.

The app is not code-signed yet, so the first start shows a warning: on Windows
click *More info → Run anyway*; on macOS right-click the app → *Open*.

## Using the app

1. **Open the form** – drop the application form PDF onto the window (or click
   *Open form…*). Word files have to be saved as PDF first.
2. **Fill it in**
   - **Text (T):** click a highlighted dotted line and type. *Tab* / *Enter*
     jump to the next line, *Shift+Tab* goes back, *Shift+Enter* adds a new line
     inside a box. Click anywhere else on the page to put text there.
     Long text shrinks automatically to fit the box; drag the corner to resize.
   - **Tables:** empty table cells are highlighted too (text fields, aligned
     with the row's label). Cells that only contain a unit such as *Ft*, *fő*,
     *óra*, *perc* get a number field in front of each unit.
   - **Number (N):** like Text, but only digits and `+ - . , /` can be typed.
     Lines that ask for a number (e.g. *… fő*, *… forint*, *átlaga:*) are
     highlighted in orange and become number fields automatically. The
     *123 / Abc* button on a selected box switches its type.
   - **X mark (X):** click to put an X into a checkbox; click it again to remove.
   - **Underline (U):** drag across a word ("underline the correct one").
   - **Strikethrough (S):** drag across a word to cross it out ("cross out what
     does not apply"). The line snaps to the middle of the printed letters.
   - Green highlighted lines (e.g. *Kelt:*, *Születési ideje:*) offer a 📅 date
     picker. On *……év……hónap……nap* lines one picked date fills all three blanks.
   - A line or table row that is only a label ending in ":" (e.g. *Mellékletek
     száma:*) gets a field right after the label.
3. **Sign** – *Signature…*: choose a photo/scan of your signature on white
   paper. The white background is removed and the signature is placed above the
   signature line; drag/resize it if needed.
4. **Attach proofs** – drop PDFs or photos (JPG, PNG, WebP) onto the right-hand
   panel. Reorder by dragging or with ↑/↓, rotate sideways photos with ⟳.
5. **Generate Application PDF** – choose where to save. The final size is shown;
   a warning appears above 20 MB (a common e-mail limit).

Shortcuts: *Ctrl+Z* / *Ctrl+Y* undo/redo, *Delete* removes the selected mark,
*Ctrl+mouse wheel* or *+*/*−* zooms.

**Touch screens** (e.g. a 2-in-1 laptop in tablet mode) work without mouse or
keyboard: tap a highlighted field to write (the on-screen keyboard opens), drag
with one finger to scroll, pinch with two fingers to zoom the form, and drag a
mark or a box's ⠿ grip to move it. Underlines and strikethroughs are drawn with
a horizontal finger swipe. Reorder pages with the ↑ / ↓ buttons.

## Reading submissions automatically

Every exported PDF contains an embedded file, **`form-fields.json`**, with
everything written on the form, so submissions can be processed without OCR:

```json
{
  "format": "application-assembler/form-fields",
  "version": 1,
  "form": "Jelentkezési lap_Régieknek_2026.pdf",
  "fields": [
    { "page": 1, "type": "text",   "label": "Jelentkező neve:", "value": "Kovács Anna", "rect": {…} },
    { "page": 1, "type": "number", "label": "A jelentkezővel egy háztartásban élők:", "value": "4", "number": 4, "rect": {…} },
    { "page": 1, "type": "date",   "label": "Kelt.:", "value": "Pécs, 2026. június 10.", "isoDate": "2026-06-10", "rect": {…} }
  ],
  "marks": [
    { "page": 1, "type": "x", "text": "Szakkollégista státuszba jelentkezem", "textAfter": "vagy", "rect": {…} },
    { "page": 1, "type": "underline", "text": "Államilag finanszírozott", "rect": {…} },
    { "page": 1, "type": "strikethrough", "text": "költségtérítéses", "rect": {…} }
  ],
  "signatures": [{ "page": 1, "rect": {…} }]
}
```

- `type` is `text`, `number` or `date`. `number` holds the parsed value
  (Hungarian `3,85` and English `3.85` both work), or `null` if it is not a plain number.
- `label` is the printed text before the field on the form (`null` if none was found).
- Marks: for an X, `text` / `textAfter` are the printed words next to it (e.g. *Igen*);
  for an underline or strikethrough, `text` is the marked words.
- `rect` is in PDF points from the top-left corner of the page; `page` is 1-based.

Extract it with e.g. `pdfdetach -save 1 -o form-fields.json submission.pdf`
(poppler-utils) or in Python:

```python
from pypdf import PdfReader
data = PdfReader("submission.pdf").attachments["form-fields.json"][0]
```

## Development

Requirements: Node.js 22+, Rust (stable), and on Linux the WebKitGTK
development packages (`libwebkit2gtk-4.1-dev` or `webkit2gtk-4.1`), see
<https://tauri.app/start/prerequisites/>.

```sh
npm install
npm run tauri dev     # run the desktop app with hot reload
npm run dev           # or: run only the web UI in a browser (http://localhost:1420)
npm test              # unit tests
npm run check         # type check
npm run tauri build   # build installers for the current OS
```

Optional: `FORM_PDF_DIR=/folder/with/form/pdfs npm test` also runs the
dotted-line detection against real forms.

Releases for Windows, macOS and Linux are built by GitHub Actions
([.github/workflows/release.yml](.github/workflows/release.yml)) when a tag like
`v0.1.0` is pushed; the installers are published as a release (see [Download](#download)).

### Project layout

| Path | What it does |
|---|---|
| `src/lib/app.svelte.ts` | App state and actions (load form, add proofs, undo, export) |
| `src/lib/exportPdf.ts` | Builds the final PDF with pdf-lib (overlays, A4 normalisation, merge) |
| `src/lib/textLayout.ts` | Text wrapping/shrinking shared by preview and export (WYSIWYG) |
| `src/lib/geometry.ts` | Coordinate conversion (screen ↔ PDF), A4 fitting, 200 DPI sizing |
| `src/lib/detect.ts` | Finds dotted/underscored fill-in lines in the form's text |
| `src/lib/images.ts` | Image decoding, rotation, JPEG compression, signature background removal |
| `src/components/` | Svelte UI |
| `src-tauri/` | Native shell (window, save dialog, file writing only) |

### Note: projects on a `noexec` drive

If the repository lives on a drive mounted with `noexec` (common for NTFS/exFAT
drives on Linux), native tools inside `node_modules` and Rust build scripts
cannot run there. Keep them on another disk:

```sh
C=~/.cache/applyingapplication
mkdir -p $C && cp package.json package-lock.json $C/ && (cd $C && npm ci)
rm -rf node_modules && ln -s $C/node_modules node_modules
export CARGO_TARGET_DIR=$C/target   # before running `npm run tauri ...`
```

## Licences

The bundled font *Liberation Serif* is licensed under the SIL Open Font License
([src/assets/fonts/LiberationSerif-LICENSE.txt](src/assets/fonts/LiberationSerif-LICENSE.txt)).
The UI heading font *Oswald* is also licensed under the SIL Open Font License
([src/assets/fonts/Oswald-LICENSE.txt](src/assets/fonts/Oswald-LICENSE.txt)).
The title font *Libel Suit* (© Typodermic Fonts Inc.) is a free font, used under
Typodermic's licence, as on the Collegium Seraphicum website.
The colours, fonts and the Tau emblem come from the Collegium Seraphicum website
(<https://seraphicum.hu>).
