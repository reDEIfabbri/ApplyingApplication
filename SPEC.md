# Project Specification: Dormitory Application Assembler

## 1. Overview & Goals
A cross-platform, self-contained desktop utility that automates the dormitory application process. Built to be intuitive enough for non-technical students to use without instructions, the app lets users fill out their dormitory's **PDF** application form visually, place their scanned signature on it, attach scanned or digital proof documents, and export everything into a single, submission-ready, size-optimized multi-page PDF.

It works for any form (e.g. both the new-applicant and the returning-applicant forms), since it does not depend on the form's specific fields.

### Core Principles
* **No Manual Installs:** Ships as a single standalone executable with all PDF/image libraries and fonts bundled. No Word, LibreOffice, Java, or Python installation required. The only runtime requirement is the OS's built-in WebView (WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux), which is preinstalled on current systems or pulled in automatically by the Linux package.
* **Cross-Platform from One Repo:** Compiles natively for **Windows**, **macOS**, and **Linux** from a single codebase.
* **100% Local & Offline:** All PDF parsing, image processing, and PDF assembly happen locally on the user's device. Sensitive files (income certificates, IDs, signatures) never touch an external server.
* **WYSIWYG Simplicity:** Users interact directly with a visual preview of the form rather than abstract configuration files or field lists.
* **Stateless:** No user data is stored between sessions or years. Each application is assembled from scratch.

---

## 2. Technical Architecture
All app logic lives in the **TypeScript frontend**. The native shell only provides the window, file open/save dialogs, and file reading/writing. This keeps the codebase in one language and makes the PDF/image pipeline testable in a plain browser.

* **Application Shell:** **Tauri v2** (minimal Rust side; use the official `dialog` and `fs` plugins, no custom Rust logic unless unavoidable).
  * Uses the OS's native WebView for the UI, keeping bundle sizes small (~10–20 MB).
  * Single-repo CI/CD with GitHub Actions (`tauri-apps/tauri-action`) builds `.exe`/`.msi`, `.dmg`, and `.AppImage`/`.deb` releases automatically.
* **Frontend:** TypeScript + Vite + **Svelte 5**. Keep dependencies minimal.
* **PDF Rendering (preview):** **pdf.js** (`pdfjs-dist`), bundled, renders form and proof pages to canvas.
* **PDF Export:** **pdf-lib** (+ `@pdf-lib/fontkit` for embedding the TTF font) to:
  * Draw overlays (text, X marks, underlines, strikethroughs, signature image) onto the original form PDF.
  * Place images and non-A4 PDF pages onto A4 pages (`embedPage` for vector pages, so they are not rasterized), rotate pages, and merge everything into one PDF.
* **Image Processing:** Browser canvas APIs (`createImageBitmap`, `OffscreenCanvas`/`canvas.toBlob('image/jpeg', 0.75)`) for decoding (incl. WebP), **applying EXIF orientation** of phone photos, downscaling, JPEG encoding, and signature background removal.
* **Coordinate Model:** All overlay positions are stored in **PDF page coordinates (points)**, not screen pixels. Preview and export use the same coordinates, so what the user sees is exactly what gets written.
* **Fonts:** A bundled TrueType font (e.g. a Times New Roman–metric-compatible serif such as Liberation Serif or DejaVu Serif) is embedded into the exported PDF. It must cover Hungarian characters (**ő, ű, Ő, Ű**, accented vowels).

---

## 3. Functional Requirements (Must-Haves)

### 3.1. Application Form Input
* **PDF only.** The application form must be supplied as a `.pdf`. If a user drops a `.docx`, the app shows a short instruction: *"Open the form in Word / Google Docs / LibreOffice and use 'Save as PDF', then drop the PDF here."*
* The first PDF loaded (or one explicitly marked via a toggle) is treated as the **Application Form**. All other files are **Proof Documents** and are never edited.

### 3.2. Form Filling Tools
The form is rendered page by page in the main workspace. The user fills it in with five tools that work **anywhere on the page**:

| Tool | Interaction | Purpose |
|---|---|---|
| **Text** | Click to place a text box; type. Drag to move, drag corner to resize. Text wraps inside the box; font size auto-shrinks if the text does not fit. | Dotted-line fields, multi-line free-text answers |
| **Number** | Like Text, but only digits and `+ - . , /` can be typed. Lines whose label/unit asks for a number ("… fő", "… forint", "átlaga:") become number fields automatically; a toggle switches a box between text and number. | Counts, income, averages, phone numbers |
| **X mark** | Click to place an "X"; click again to remove. | Checkboxes (☐), Igen/Nem, religion options, etc. |
| **Underline** | Drag horizontally across a word/phrase. | "A megfelelő aláhúzandó!" choices (e.g. *Államilag finanszírozott / költségtérítéses*, *egész tanév / első félév / második félév*) |
| **Strikethrough** | Drag horizontally across a word/phrase; the line snaps to the middle of the printed letters. | "A nem kívánt rész törlendő" choices |

* Every placed element can be selected, moved, and deleted. Undo/redo is supported.
* Default text size and color match the form (e.g. 12 pt, dark blue or black, user-selectable).
* **Optional assist: Fill-line detection.** Extract runs of `.`, `…` (U+2026), `_`, and `-` from the PDF's text layer, including mixed runs such as `…….…..….`, and show subtle clickable hints over them. Clicking a hint creates a text box aligned to that line. This is a convenience only. Manual placement must always work.
* **Optional assist: Table cell detection.** Table borders are read from the PDF's vector graphics (stroked lines and thin filled rectangles), and cells are the smallest closed rectangles between them. **Empty cells** become text fields (aligned with the label in the same row; tall cells become multi-line boxes). **Unit-only cells** ("Ft", "fő", "óra", "perc", …) get a number field in front of each unit; so does a unit on its own line inside another cell (e.g. "fő" under "□ Igen □ Nem"). A full-width row that only holds a label ending in ":" (e.g. "Mellékletek száma:") gets a field after the label. Other content (e.g. "□ Igen □ Nem") is left alone. The label of a cell field is the text of the cell to its left, or of a header cell above.

* **Optional assist: Label lines.** Outside tables, a short line at the left margin that ends in ":" and is followed by empty space (e.g. "Mellékletek száma:") gets a field after the colon.

### 3.3. Signature Overlay
* The user signs on paper once, scans or photographs the signature, and drops the image (`.png`, `.jpg`, `.jpeg`, `.webp`) onto the form preview.
* Supports drag-to-position and corner-handle resizing (aspect ratio locked) over the signature line.
* The signature is **not** saved after the session ends (see *Stateless*).

### 3.4. Proof Document Management & Page Ordering
* **Supported Formats:**
  * Single- and multi-page `.pdf` files (enrollment certificates, income certificates, transcripts).
  * Scanned or photographed images: `.jpg`, `.jpeg`, `.png`, `.webp`.
* **Drag-and-Drop Page Tray:**
  * Sidebar or bottom strip showing the Application Form first, followed by all attached proof files/pages.
  * Users can drag and drop files or individual pages to set the submission order.
  * Quick-fix controls for scans: **90° rotate** and **remove page**.
* **A4 Normalization:** Images and non-A4 PDF pages are scaled (aspect ratio preserved) and centered onto uniform **A4 portrait** pages (landscape if the content is landscape) during export. Vector PDF pages are scaled with a page transform, not rasterized.

### 3.5. Image Compression
Applied to every raster image during export (photos/scans of proofs, signature):
* **Downscale to 200 DPI** at its placed size on the A4 page (≈1654 × 2339 px for a full page). Images that are already smaller are never upscaled.
* **Re-encode as JPEG at 75% quality.** (PDF cannot embed WebP; WebP is accepted as *input* only.)
* **Exception:** images with transparency (e.g. a background-removed signature) are stored as Flate-compressed PNG-style data with an alpha mask so transparency is preserved.
* Existing PDF proof pages are copied as-is (no re-compression) in the first version.

### 3.6. PDF Export
* **"Generate Application PDF"** writes the filled form (overlays drawn permanently into the page content) followed by all ordered proof pages into one multi-page `.pdf`.
* After export, the app shows the final **file size** and warns if it exceeds **20 MB**, a common email attachment limit.

### 3.7. Machine-Readable Field Data
* The exported PDF embeds `form-fields.json` (PDF file attachment) listing every filled field with its **type** (`text` / `number` / `date`), detected **label**, **value**, parsed **number** / **ISO date**, page and position, plus X marks, underlines and strikethroughs with the printed text next to / under them, and signature positions.
* Purpose: submissions can be processed automatically without OCR or guessing.

### 3.8. Touch Screens (2-in-1 Laptops, Tablets)
The app must be fully usable with a finger only, without a mouse or physical keyboard (e.g. a Windows 2-in-1 in tablet mode, using the on-screen keyboard).
* **Taps, not presses:** with touch or pen, fields, X marks and text boxes are created (or opened for editing) only on a **tap**, i.e. lifting the finger without moving it (about 10 px of tolerance). A finger that starts scrolling or pinching never creates anything. With a mouse they still react immediately on press.
* **Scrolling vs. dragging:** a finger drag on empty paper scrolls the form. A drag that starts on a placed mark, a text box's move grip, or a resize handle moves/resizes it instead of scrolling. With the Underline / Strikethrough tool a **horizontal** drag draws the line while a vertical one still scrolls.
* **Pinch to zoom:** two fingers zoom the form (0.5×–3×), keeping the point between the fingers in place. The window itself never pinch-zooms, so the toolbar keeps its size.
* **Finger-sized targets** on touch screens (`pointer: coarse`): buttons at least about 40 px high, resize handles and the move grip about 30–40 px, invisible enlarged hit areas around small marks (X, underlines). Mouse screens keep the compact look.
* **No browser long-press menu:** a long press (or right click) does not open the WebView's context menu, whose *Reload* would discard the filled form. Text fields keep it for copy/paste.
* Every action has an on-screen control, so no physical keys are required: tools, undo/redo, zoom, delete (✕ on the selected item), page order (↑ / ↓), text/number toggle and date picker. Number fields request the on-screen number pad (`inputmode="decimal"`); Enter jumps to the next field.
* Dragging pages in the page tray uses the system's drag-and-drop, which may be unreliable with touch; the ↑ / ↓ buttons are the touch-friendly way to reorder.
* Not yet: taking the signature photo directly with the tablet's camera (the photo is taken with the Camera app and then chosen as a file).


---

## 4. Nice-to-Have Features

### 4.1. Smart Date Field
* When fill-line detection finds a line preceded by a date label (`Kelt:`, `Kelt.:`, `Dátum:`, `Date:`), the created box offers a **calendar picker**.
* Output uses Hungarian format with an optional place prefix, e.g. `Pécs, 2026. június 10.` The place is typed once per session.
* **Birth dates** (`Születési ideje:`, `Születési dátum:`, also in table cells) get the picker without the place prefix.
* **Split date lines** (`………..év……………hónap…………nap`): the three blanks form one date; picking a date in any of them fills all three (`2026` / `június` / `9`). `form-fields.json` records each part with `datePart` and the shared `isoDate`.
* Not yet supported: digit-template dates such as `202_.__.__.`.

### 4.2. Automatic White-Background Removal for Signatures
* One-click (or automatic) threshold filter that turns near-white pixels **transparent** and boosts ink contrast, so the signature sits naturally over the dotted line without a white rectangle.

### 4.3. Same-Value Linking
* The user can link two text boxes so they share a value (e.g. *Jelentkező neve* and *Alulírott ……* in the declaration paragraph).

---

## 5. Non-Goals (for now)
* **DOCX (or any non-PDF) form input / rendering.** Users convert forms to PDF themselves.
* **Saving data between sessions or years** (profiles, remembered fields, saved signatures).
* **Preserving digital signatures** on proof PDFs. Merging will invalidate them. This is acceptable because institutions provide ink-signed versions, and authenticity can be verified with the issuing university.
* **Recognizing form-specific input types** (checkbox fonts, underline-choice text, etc.). The generic X-mark, underline and strikethrough tools cover these.
* Cropping, deskewing, or perspective correction of photographed documents.

---

## 6. User Flow
1. **Load Form:** User drops the dormitory's application form (`.pdf`) into the app.
2. **Fill Visually:** User clicks on the page to add text, X marks, underlines and strikethroughs.
3. **Sign:** User drops a scan or photo of their ink signature onto the signature line and positions/resizes it.
4. **Attach Proofs:** User drops income certificates, enrollment certificates, and scanned photos into the page tray and drags them into the required order, rotating or removing pages as needed.
5. **Export:** User clicks **"Generate Application PDF"**, picks a save location, and checks the file size before emailing it.
