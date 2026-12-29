/**
 * PDF to Word (.docx) Converter
 * Extracts text from PDF pages and builds an editable DOCX document.
 */
window.Convertly.converters['pdf-to-word'] = {
  name: 'PDF to Word',
  description: 'Convert PDF documents to editable Word (.docx) files',
  limitations: 'Text is extracted and placed into an editable Word document. Complex formatting, images, tables, headers/footers, and multi-column layouts are not preserved. The output is best-effort plain text organized by page.',
  accept: '.pdf',
  multiple: false,
  maxFileSize: 50 * 1024 * 1024,
  options: [
    {
      id: 'pages',
      label: 'Page Range',
      type: 'text',
      placeholder: 'e.g. 1-5 or 1,3,5 (empty = all)',
      default: ''
    }
  ],

  convert: async function (files, options, callbacks) {
    const utils = window.Convertly.utils;
    const warnings = [];

    try {
      // --- Validate inputs ---
      if (!files || files.length === 0) {
        throw new Error('No file provided. Please select a PDF file.');
      }

      const file = files[0];
      if (!file) {
        throw new Error('Invalid file provided.');
      }

      callbacks.onStatus('Reading PDF file…');
      callbacks.onProgress(0, 'Reading PDF file…');

      // --- 1. Read the PDF ---
      const arrayBuffer = await utils.readFileAsArrayBuffer(file);
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('The selected file is empty.');
      }

      // --- 2. Load with pdf.js ---
      callbacks.onProgress(5, 'Loading PDF document…');
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

      if (!pdf || pdf.numPages === 0) {
        throw new Error('The PDF document contains no pages.');
      }

      // --- 3. Parse page range ---
      const pageNumbers = utils.parsePageRange(options.pages, pdf.numPages);
      if (!pageNumbers || pageNumbers.length === 0) {
        throw new Error('No valid pages in the specified range. The document has ' + pdf.numPages + ' page(s).');
      }

      const totalPages = pageNumbers.length;

      // --- 4. Extract text from each page ---
      // Each entry: { lines: [{ text, fontSize }], pageNum }
      const pagesData = [];

      for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
        const pageNum = pageNumbers[pageIndex];
        const progressPercent = (pageIndex / totalPages) * 80;
        callbacks.onProgress(progressPercent, 'Extracting page ' + pageNum);

        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();

        if (!textContent || !textContent.items || textContent.items.length === 0) {
          warnings.push('Page ' + pageNum + ' contains no extractable text.');
          pagesData.push({ lines: [], pageNum: pageNum });
          continue;
        }

        // Group items into lines by Y coordinate (within 2 units = same line)
        const lineMap = []; // Array of { y, items: [] }

        for (let i = 0; i < textContent.items.length; i++) {
          const item = textContent.items[i];
          if (!item.str && item.str !== '') continue;

          const x = item.transform[4];
          const y = item.transform[5];
          const fontScale = Math.abs(item.transform[0]);
          const height = item.height || fontScale;

          // Estimate width of this text item (rough: fontSize * 0.6 * charCount)
          const estimatedWidth = item.width || (height * 0.6 * item.str.length);

          // Find an existing line within 2 units of this Y
          let foundLine = null;
          for (let j = 0; j < lineMap.length; j++) {
            if (Math.abs(lineMap[j].y - y) <= 2) {
              foundLine = lineMap[j];
              break;
            }
          }

          if (foundLine) {
            foundLine.items.push({ str: item.str, x: x, y: y, fontScale: fontScale, height: height, width: estimatedWidth });
          } else {
            lineMap.push({
              y: y,
              items: [{ str: item.str, x: x, y: y, fontScale: fontScale, height: height, width: estimatedWidth }]
            });
          }
        }

        // Sort lines by Y descending (top of page first)
        lineMap.sort(function (a, b) { return b.y - a.y; });

        // Build lines with concatenated text
        const lines = [];
        for (let li = 0; li < lineMap.length; li++) {
          const lineItems = lineMap[li].items;
          // Sort items within line by X ascending
          lineItems.sort(function (a, b) { return a.x - b.x; });

          let lineText = '';
          let lineFontSize = 0;
          let fontSizeCount = 0;

          for (let ii = 0; ii < lineItems.length; ii++) {
            const cur = lineItems[ii];
            const curFontSize = cur.fontScale || cur.height || 11;
            lineFontSize += curFontSize;
            fontSizeCount++;

            if (ii === 0) {
              lineText = cur.str;
            } else {
              // Check gap between end of previous item and start of current
              const prev = lineItems[ii - 1];
              const prevEnd = prev.x + prev.width;
              const gap = cur.x - prevEnd;

              if (gap > 1) {
                lineText += ' ' + cur.str;
              } else {
                lineText += cur.str;
              }
            }
          }

          // Average font size for the line
          const avgFontSize = fontSizeCount > 0 ? lineFontSize / fontSizeCount : 11;

          if (lineText.trim().length > 0) {
            lines.push({ text: lineText, fontSize: avgFontSize });
          }
        }

        pagesData.push({ lines: lines, pageNum: pageNum });
      }

      // --- 5. Build DOCX using JSZip ---
      callbacks.onProgress(80, 'Building Word document…');
      callbacks.onStatus('Building Word document…');

      var zip = new JSZip();

      // [Content_Types].xml
      zip.file('[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
        '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
        '  <Default Extension="xml" ContentType="application/xml"/>\n' +
        '  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n' +
        '  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>\n' +
        '</Types>'
      );

      // _rels/.rels
      zip.file('_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
        '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>\n' +
        '</Relationships>'
      );

      // word/_rels/document.xml.rels
      zip.file('word/_rels/document.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
        '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>\n' +
        '</Relationships>'
      );

      // word/styles.xml — minimal Normal style with Calibri 11pt
      zip.file('word/styles.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n' +
        '  <w:docDefaults>\n' +
        '    <w:rPrDefault>\n' +
        '      <w:rPr>\n' +
        '        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>\n' +
        '        <w:sz w:val="22"/>\n' +
        '        <w:szCs w:val="22"/>\n' +
        '      </w:rPr>\n' +
        '    </w:rPrDefault>\n' +
        '  </w:docDefaults>\n' +
        '  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">\n' +
        '    <w:name w:val="Normal"/>\n' +
        '    <w:qFormat/>\n' +
        '    <w:rPr>\n' +
        '      <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>\n' +
        '      <w:sz w:val="22"/>\n' +
        '      <w:szCs w:val="22"/>\n' +
        '    </w:rPr>\n' +
        '  </w:style>\n' +
        '</w:styles>'
      );

      // word/document.xml — body content
      callbacks.onProgress(85, 'Generating document content…');

      var bodyXml = '';
      var defaultHalfPoints = 22; // 11pt = 22 half-points

      for (var pi = 0; pi < pagesData.length; pi++) {
        var pageData = pagesData[pi];

        // Insert page break between pages (not before first page)
        if (pi > 0) {
          bodyXml += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>\n';
        }

        if (pageData.lines.length === 0) {
          // Empty page — add an empty paragraph
          bodyXml += '<w:p/>\n';
          continue;
        }

        for (var li = 0; li < pageData.lines.length; li++) {
          var line = pageData.lines[li];
          var escapedText = utils.escapeXml(line.text);

          // Convert PDF points to half-points (multiply by 2), clamp between 10 and 144
          var halfPoints = Math.round(line.fontSize * 2);
          halfPoints = Math.max(10, Math.min(144, halfPoints));

          bodyXml += '<w:p><w:r>';

          // Add run properties if font size differs from default
          if (halfPoints !== defaultHalfPoints) {
            bodyXml += '<w:rPr><w:sz w:val="' + halfPoints + '"/></w:rPr>';
          }

          bodyXml += '<w:t xml:space="preserve">' + escapedText + '</w:t>';
          bodyXml += '</w:r></w:p>\n';
        }
      }

      var documentXml =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n' +
        '  <w:body>\n' +
        bodyXml +
        '  </w:body>\n' +
        '</w:document>';

      zip.file('word/document.xml', documentXml);

      // --- 6. Generate the ZIP blob ---
      callbacks.onProgress(90, 'Compressing document…');
      callbacks.onStatus('Generating .docx file…');

      var blob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      });

      // --- 7. Return result ---
      callbacks.onProgress(100, 'Done');

      var baseName = utils.getBaseName(file.name);

      return {
        results: [
          {
            blob: blob,
            filename: baseName + '.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          }
        ],
        warnings: warnings
      };

    } catch (err) {
      if (err && err.message) {
        throw new Error('PDF to Word conversion failed: ' + err.message);
      }
      throw new Error('PDF to Word conversion failed due to an unexpected error.');
    }
  }
};
