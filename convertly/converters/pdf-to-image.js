/**
 * PDF to Image Converter
 * Renders PDF pages to JPG or PNG images using pdf.js.
 */
(function () {
  'use strict';

  window.Convertly.converters['pdf-to-image'] = {
    name: 'PDF to Images',
    description: 'Convert PDF pages to JPG or PNG images.',
    limitations: null,
    accept: '.pdf',
    multiple: false,
    maxFileSize: 100 * 1024 * 1024,
    options: [
      {
        id: 'format',
        label: 'Output Format',
        type: 'select',
        choices: [
          { value: 'image/jpeg', label: 'JPG' },
          { value: 'image/png', label: 'PNG' }
        ],
        default: 'image/jpeg'
      },
      {
        id: 'dpi',
        label: 'Resolution (DPI)',
        type: 'select',
        choices: [
          { value: '72', label: '72 (Screen)' },
          { value: '150', label: '150 (Standard)' },
          { value: '300', label: '300 (High Quality)' }
        ],
        default: '150'
      },
      {
        id: 'quality',
        label: 'Quality (JPG only)',
        type: 'select',
        choices: [
          { value: '0.95', label: 'High (95%)' },
          { value: '0.85', label: 'Medium (85%)' },
          { value: '0.70', label: 'Low (70%)' }
        ],
        default: '0.85'
      },
      {
        id: 'pages',
        label: 'Page Range',
        type: 'text',
        placeholder: 'e.g. 1-5 (empty = all)',
        default: ''
      }
    ],

    convert: async function (files, options, callbacks) {
      const { onProgress, onStatus } = callbacks;
      const warnings = [];

      if (!files || files.length === 0) {
        throw new Error('No file provided.');
      }

      const file = files[0];
      const baseName = Convertly.utils.getBaseName(file.name);

      onStatus('Reading PDF…');
      onProgress(0, 'Loading PDF…');

      var arrayBuffer;
      try {
        arrayBuffer = await Convertly.utils.readFileAsArrayBuffer(file);
      } catch (err) {
        throw new Error('Failed to read PDF file: ' + (err.message || err));
      }

      var pdf;
      try {
        pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
      } catch (err) {
        throw new Error('Failed to parse PDF: ' + (err.message || err));
      }

      var totalPages = pdf.numPages;
      if (totalPages === 0) {
        throw new Error('The PDF contains no pages.');
      }

      // Determine which pages to render
      var pageNumbers;
      var pagesOpt = (options.pages || '').trim();
      if (pagesOpt) {
        try {
          pageNumbers = Convertly.utils.parsePageRange(pagesOpt, totalPages);
        } catch (err) {
          throw new Error('Invalid page range: ' + (err.message || err));
        }
        // Filter to valid page numbers
        pageNumbers = pageNumbers.filter(function (n) {
          return n >= 1 && n <= totalPages;
        });
        if (pageNumbers.length === 0) {
          throw new Error(
            'No valid pages in range "' + pagesOpt + '". The PDF has ' + totalPages + ' page(s).'
          );
        }
      } else {
        // All pages
        pageNumbers = [];
        for (var p = 1; p <= totalPages; p++) {
          pageNumbers.push(p);
        }
      }

      var scale = parseInt(options.dpi || '150', 10) / 72;
      var format = options.format || 'image/jpeg';
      var quality = parseFloat(options.quality || '0.85');
      var ext = format === 'image/png' ? 'png' : 'jpg';

      var results = [];
      var totalToRender = pageNumbers.length;

      onStatus('Rendering ' + totalToRender + ' page(s)…');

      for (var i = 0; i < totalToRender; i++) {
        var pageNum = pageNumbers[i];
        var pct = Math.round((i / totalToRender) * 100);
        onProgress(pct, 'Rendering page ' + pageNum + ' (' + (i + 1) + '/' + totalToRender + ')');

        try {
          var page = await pdf.getPage(pageNum);
          var viewport = page.getViewport({ scale: scale });

          var canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          var ctx = canvas.getContext('2d');

          await page.render({ canvasContext: ctx, viewport: viewport }).promise;

          var blob;
          if (format === 'image/png') {
            blob = await Convertly.utils.canvasToBlob(canvas, 'image/png');
          } else {
            blob = await Convertly.utils.canvasToBlob(canvas, 'image/jpeg', quality);
          }

          var filename = Convertly.utils.sanitizeFilename(
            baseName + '_page' + pageNum + '.' + ext
          );

          results.push({
            blob: blob,
            filename: filename,
            mimeType: format
          });

          // Free canvas memory
          canvas.width = 0;
          canvas.height = 0;
        } catch (err) {
          warnings.push('Failed to render page ' + pageNum + ': ' + (err.message || err));
        }
      }

      if (results.length === 0) {
        throw new Error('No pages could be rendered successfully.');
      }

      onProgress(100, 'Done');
      onStatus('Conversion complete.');

      return {
        results: results,
        warnings: warnings
      };
    }
  };
})();
