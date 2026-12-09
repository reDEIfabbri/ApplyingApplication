# Project Specification: Dormitory & Scholarship Application Assembler

## 1. Overview & Goals
A cross-platform, self-contained desktop utility designed to automate annual dormitory room reapplications and scholarship forms. Built to be intuitive enough for non-technical students to use without instructions, the app allows users to fill out institutional `.docx` application forms visually, attach scanned or digital proof documents, and export everything into a single, submission-ready multi-page PDF.

### Core Principles
* **Zero External Dependencies:** Ships as a single standalone executable with all required runtime, document, and PDF libraries bundled. No Microsoft Word, LibreOffice, Java, or Python installation required on the user's machine.
* **Cross-Platform from One Repo:** Compiles natively for **Windows**, **macOS**, and **Linux** from a single codebase.
* **100% Local & Offline:** All document parsing, image processing, and PDF assembly happen locally on the user's device—sensitive files (bank statements, IDs, signatures) never leave the computer.
* **WYSIWYG Simplicity:** Users interact directly with a visual preview of the form rather than abstract configuration files or complex field lists.

---

## 2. Recommended Technical Architecture
* **Application Shell:** **Wails** (Go backend + Web frontend) or **Tauri** (Rust backend + Web frontend).
  * Uses the operating system's native WebView for rendering the UI and visual `.docx` preview, keeping bundle sizes small (~10–20 MB).
  * Single-repo CI/CD (e.g., GitHub Actions) builds `.exe`, `.dmg`, and `.AppImage`/`.deb` releases automatically.
* **Backend Document & Image Engine:**
  * **DOCX Parsing & Rendering:** Parses `word/document.xml` structure, tables, and styles to render an accurate visual HTML/CSS preview and locate fillable targets, then converts the populated form via embedded WebView Print-to-PDF.
  * **PDF & Image Processing:** Native pure-Go (`pdfcpu`, `image`) or pure-Rust (`lopdf`, `printpdf`, `image`) libraries to convert images to A4 PDF pages, composite overlays, and merge PDFs.

---

## 3. Functional Requirements (Must-Haves)

### 3.1. Application Form Ingestion & Multi-Pattern Field Detection
* **Selective Triggering:**
  * Automatically triggers when loading a `.docx` file designated as the **Application Form**.
  * Can also be triggered manually via a UI toggle (e.g., *"Detect fillable fields"*) or filename convention (e.g., `form`, `application`, `urlap`, `kerveny`) if a PDF form is used.
  * **Explicitly skipped** for all Proof Documents so already-filled attachments are never altered.
* **Form Element Pattern Recognition (`.docx` & PDF):**
  * **Empty & Unit-Suffixed Table Cells:** Detects empty table cells adjacent to label cells (e.g., `Név:` | `[empty]`) as well as cells containing only unit suffixes (e.g., `[empty] Ft`, `[empty] fő`, `[empty] óra [empty] perc`), spawning fitted input boxes inside those cells.
  * **Inline Dotted / Underscore Runs:** Detects repeated dots (`……`), underscores (`____`), dashes (`----`), and tab dot-leaders (`w:leader="dot"`), spawning inline input overlays directly over them.
  * **Interactive Checkboxes:** Detects Unicode and Wingdings checkbox characters (`□`, `☐`, ``) and converts them into clickable toggle overlays on the visual preview that stamp an `X` (or `☒`) when selected.
  * **Manual Fallback & Annotation Controls:** Users can click anywhere on the form to manually add a text box, drag/resize/delete auto-detected boxes, or use a simple **underline/strikethrough tool** for *"a megfelelő dokumentum aláhúzandó"* (underline the applicable option) paragraphs.

### 3.2. WYSIWYG Visual Preview & Cross-Form Profile Auto-Fill
* **Direct-on-Page Editing:** Renders the `.docx` visually in the main workspace canvas so users click directly into table cells, dotted lines, or checkboxes and type on the page.
* **Label-Based Profile Memory (`profile.json`):**
  * Associates entered values with their adjacent label text (e.g., `Név`, `Anyja leánykori neve`, `Email cím`, `Születési helye`, `Születési ideje`, `Banki adatok`).
  * Automatically pre-fills matching fields across both annual reapplications and different institutional forms (e.g., sharing personal details between a dormitory room form and a scholarship form).

### 3.3. Proof Document Management & Page Ordering
* **Supported Formats:**
  * Multi-page and single-page `.pdf` files (certificates of enrollment, bank statements, official income certificates).
  * Scanned or photographed images: `.jpg`, `.jpeg`, `.png`, `.webp`.
* **Drag-and-Drop Page Tray:**
  * Visual sidebar or bottom strip showing the filled Application Form first, followed by all attached proof files/pages.
  * Users can drag and drop files or individual pages to arrange the exact submission order.
  * Quick-fix controls for scans: **90° rotate** (for sideways phone captures) and **remove page**.
* **A4 Normalization:**
  * Automatically scales and centers mixed image dimensions and non-standard PDF page sizes onto uniform **A4** pages during export.

### 3.4. Single-Click Merged PDF Export
* Flattens the filled Application Form (including typed text, checked boxes, underlines, and signature) and appends all ordered proof pages into one clean, submission-ready multi-page `.pdf` file.

---

## 4. Nice-to-Have Features

### 4.1. Smart Date Selector Inputs
* Recognizes date contexts both in table labels (`Születési ideje:`) and split inline formats (`………..év……………………hónap…………nap` or `202_.__.__.`).
* Renders a native **calendar date picker** (`<input type="date">`) and automatically formats/splits the selected date into the target field(s).

### 4.2. Drag-and-Drop Signature Image Overlay
* Allows users to drag and drop a signature image (`.png` or `.jpg`) directly onto the visual preview over the signature line (`Pályázó aláírása`).
* Supports drag-to-position and corner-handle resizing, and saves the processed signature locally in the user's profile for reuse in future applications.

### 4.3. Automatic White-Background Removal for Signatures
* Provides an automatic (or one-click) threshold filter when importing a photo/scan of a handwritten signature on white paper, converting near-white pixels to **alpha transparency** and boosting ink contrast so the signature blends cleanly over dotted lines without a white rectangular box.

---

## 5. Suggested User Flow
1. **Load Form:** User drops the institutional `.docx` application form into the app; personal fields matching their saved profile auto-populate immediately.
2. **Fill & Annotate Visually:** User clicks directly onto empty table cells, checkboxes, date pickers, or dotted lines to complete the form, underlines applicable options if needed, and drops/positions their signature.
3. **Attach Proofs:** User drags and drops bank statements, enrollment certificates, and scanned photos into the attachment tray and arranges their exact page order.
4. **Export:** User clicks **"Generate Application PDF"** to output the final combined A4 PDF[cite: 3, 4].