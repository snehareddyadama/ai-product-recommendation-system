# Convertly — All-in-One File Converter

A privacy-first Chrome extension that converts files **100% locally in your browser**. No files are ever uploaded to any server. No API keys or backend services required.

![Convertly](icons/icon128.png)

## Supported Conversions

| Conversion | Input | Output | Notes |
|---|---|---|---|
| **PDF to Word** | `.pdf` | `.docx` | Extracts text and creates an editable Word document. Complex formatting, images, and tables may not be preserved. |
| **PDF to Excel** | `.pdf` | `.xlsx` | Extracts text and attempts to detect tabular structure. Works best with text-based PDFs that have clear table layouts. |
| **PPTX to PDF** | `.pptx` | `.pdf` | Extracts text and images from slides and renders a basic PDF. Complex formatting, charts, SmartArt, and animations will not be faithfully reproduced. |
| **Images to PDF** | `.jpg` `.png` `.webp` | `.pdf` | Combines one or more images into a single PDF document. Supports multiple page sizes. |
| **PDF to Images** | `.pdf` | `.jpg` `.png` | Renders each PDF page as a high-quality image. Configurable DPI and format. |
| **Image Converter** | `.jpg` `.png` `.webp` | `.jpg` `.png` `.webp` | Converts between image formats with quality control. |

## Known Limitations

> **PDF to Word / Excel**: Only text is extracted from the PDF. Scanned PDFs (images of text) cannot be processed without OCR. No OCR engine is bundled. Complex multi-column layouts, tables, headers/footers, and embedded images are not preserved in the output.

> **PPTX to PDF**: This is a **basic local conversion** that extracts text and images. It does NOT faithfully reproduce complex PowerPoint formatting. For production-quality PPTX→PDF conversion, a full rendering engine (e.g., LibreOffice) is typically required. This converter provides best-effort output suitable for content review.

> **Scanned PDFs**: This extension does not include OCR (Optical Character Recognition). Scanned PDFs containing only images of text will produce empty or minimal output when converted to Word or Excel.

## Privacy

🔒 **All conversions happen entirely within your browser.** No files are transmitted to any server, API, or cloud service. Your documents never leave your machine.

## Installation

### From Source (Developer Mode)

1. **Clone or download** this repository to a local folder.

2. **Download libraries** (if not already bundled):
   The `libs/` folder should contain the following bundled open-source libraries:
   - `pdf.min.js` — [Mozilla pdf.js](https://github.com/nicolo-ribaudo/pdfjs-dist) (Apache 2.0)
   - `pdf.worker.min.js` — pdf.js Web Worker
   - `pdf-lib.min.js` — [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT)
   - `xlsx.mini.min.js` — [SheetJS Community Edition](https://github.com/SheetJS/sheetjs) (Apache 2.0)
   - `jszip.min.js` — [JSZip](https://github.com/Stuk/jszip) (MIT / GPLv3)
   - `FileSaver.min.js` — [FileSaver.js](https://github.com/nicolo-ribaudo/FileSaver.js) (MIT)

3. **Open Chrome** and navigate to:
   ```
   chrome://extensions
   ```

4. **Enable Developer mode** by toggling the switch in the top-right corner.

5. Click **"Load unpacked"** and select the `convertly` folder (the one containing `manifest.json`).

6. The Convertly icon will appear in your Chrome toolbar. Click it to open the converter.

### Pinning the Extension

After loading, click the puzzle-piece icon (🧩) in the Chrome toolbar, then click the pin icon next to "Convertly" to keep it visible.

## Usage

1. Click the Convertly icon in the Chrome toolbar.
2. Select a conversion type from the home screen.
3. Upload files by **clicking "Browse Files"** or **dragging and dropping** onto the upload zone.
4. Configure any available options (format, quality, page range, etc.).
5. Click **"Convert"** and wait for the progress bar to complete.
6. **Download** individual results or all at once (multiple results are bundled as a ZIP).
7. View past conversions in the **History** tab.

## Settings

Right-click the Convertly extension icon → **Options** to configure:
- Maximum history items
- Default image quality
- Default PDF-to-image DPI
- Show/hide limitation notices

## Project Structure

```
convertly/
├── manifest.json          # Chrome extension manifest (V3)
├── popup.html             # Main extension UI
├── popup.css              # Styles
├── popup.js               # Main controller logic
├── background.js          # Service worker
├── options.html           # Settings page
├── options.css            # Settings styles
├── options.js             # Settings logic
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── libs/                  # Bundled open-source libraries
│   ├── pdf.min.js
│   ├── pdf.worker.min.js
│   ├── pdf-lib.min.js
│   ├── xlsx.mini.min.js
│   ├── jszip.min.js
│   └── FileSaver.min.js
├── converters/            # Conversion engine modules
│   ├── utils.js
│   ├── pdf-to-word.js
│   ├── pdf-to-excel.js
│   ├── pptx-to-pdf.js
│   ├── image-to-pdf.js
│   ├── pdf-to-image.js
│   └── image-converter.js
└── README.md
```

## Libraries & Licenses

| Library | Version | License | Purpose |
|---|---|---|---|
| [pdf.js](https://mozilla.github.io/pdf.js/) | 3.11.174 | Apache 2.0 | PDF rendering and text extraction |
| [pdf-lib](https://pdf-lib.js.org/) | 1.17.1 | MIT | PDF document creation |
| [SheetJS CE](https://sheetjs.com/) | 0.20.2 | Apache 2.0 | Excel (.xlsx) file generation |
| [JSZip](https://stuk.github.io/jszip/) | 3.10.1 | MIT / GPLv3 | ZIP file handling (PPTX reading, DOCX creation) |
| [FileSaver.js](https://github.com/nicolo-ribaudo/FileSaver.js) | 2.0.5 | MIT | Client-side file downloads |

All libraries are bundled locally and loaded from the extension's own files. No remote CDN calls are made at runtime.

## Permissions

This extension requests only the `storage` permission to save conversion history and user settings locally. No network, tab, or content-script permissions are required.

## Development

No build tools are needed. The extension runs with vanilla HTML, CSS, and JavaScript. To develop:

1. Make your changes to the source files.
2. Go to `chrome://extensions`.
3. Click the refresh icon (🔄) on the Convertly card to reload.
4. Re-open the popup to see changes.

## Troubleshooting

- **"Converter not available"**: Make sure all files in `converters/` are present and the library files in `libs/` are properly downloaded.
- **PDF conversion produces empty output**: The PDF may be a scanned document (image-only). This extension does not include OCR.
- **Large files are slow**: All processing happens in the browser's main thread. Very large files may take time.
- **PPTX output looks different**: PPTX-to-PDF is a basic text/image extraction, not a faithful rendering engine.

## License

This project is provided as-is for personal and educational use. The bundled third-party libraries retain their respective licenses (see table above).
