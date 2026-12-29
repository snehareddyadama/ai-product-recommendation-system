/**
 * Image to PDF Converter
 * Converts JPG, PNG, and WebP images into a single PDF document.
 * Uses pdf-lib for PDF generation.
 */
(function () {
  'use strict';

  window.Convertly.converters['image-to-pdf'] = {
    name: 'Images to PDF',
    description: 'Convert JPG, PNG, or WebP images into a single PDF document.',
    limitations: null,
    accept: '.jpg,.jpeg,.png,.webp',
    multiple: true,
    maxFileSize: 25 * 1024 * 1024,
    options: [
      {
        id: 'pageSize',
        label: 'Page Size',
        type: 'select',
        choices: [
          { value: 'fit', label: 'Fit to Image' },
          { value: 'a4', label: 'A4' },
          { value: 'letter', label: 'US Letter' }
        ],
        default: 'fit'
      }
    ],

    convert: async function (files, options, callbacks) {
      const { onProgress, onStatus } = callbacks;
      const warnings = [];

      if (!files || files.length === 0) {
        throw new Error('No files provided.');
      }

      onStatus('Creating PDF document…');
      onProgress(0, 'Initializing…');

      const pdfDoc = await PDFLib.PDFDocument.create();
      const totalFiles = files.length;

      // Page dimension constants
      const PAGE_SIZES = {
        a4: [595.28, 841.89],
        letter: [612, 792]
      };
      const MARGIN = 20; // points

      for (let i = 0; i < totalFiles; i++) {
        const file = files[i];
        const fileLabel = file.name || ('image_' + (i + 1));
        const pct = Math.round((i / totalFiles) * 100);
        onProgress(pct, 'Processing ' + fileLabel + ' (' + (i + 1) + '/' + totalFiles + ')');
        onStatus('Embedding ' + fileLabel + '…');

        try {
          let image;
          const ext = (file.name || '').split('.').pop().toLowerCase();
          const mimeType = file.type || '';

          const isJpeg = mimeType === 'image/jpeg' || ext === 'jpg' || ext === 'jpeg';
          const isPng = mimeType === 'image/png' || ext === 'png';
          const isWebp = mimeType === 'image/webp' || ext === 'webp';

          if (isJpeg) {
            const bytes = await Convertly.utils.readFileAsArrayBuffer(file);
            image = await pdfDoc.embedJpg(new Uint8Array(bytes));
          } else if (isPng) {
            const bytes = await Convertly.utils.readFileAsArrayBuffer(file);
            image = await pdfDoc.embedPng(new Uint8Array(bytes));
          } else if (isWebp) {
            // WebP is not natively supported by pdf-lib; convert to PNG via canvas
            const dataUrl = await Convertly.utils.readFileAsDataURL(file);
            const img = await Convertly.utils.loadImage(dataUrl);
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            canvas.getContext('2d').drawImage(img, 0, 0);
            const pngBlob = await Convertly.utils.canvasToBlob(canvas, 'image/png');
            const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
            image = await pdfDoc.embedPng(pngBytes);

            // Free canvas memory
            canvas.width = 0;
            canvas.height = 0;
          } else {
            warnings.push('Skipped "' + fileLabel + '": unsupported image format.');
            continue;
          }

          const imgWidth = image.width;
          const imgHeight = image.height;
          const pageSize = options.pageSize || 'fit';

          let pageWidth, pageHeight, drawX, drawY, drawW, drawH;

          if (pageSize === 'fit') {
            // Page matches image dimensions (use pixels as points)
            pageWidth = imgWidth;
            pageHeight = imgHeight;
            drawX = 0;
            drawY = 0;
            drawW = imgWidth;
            drawH = imgHeight;
          } else {
            // Fixed page size with margins; scale image to fit
            var dims = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
            pageWidth = dims[0];
            pageHeight = dims[1];

            var availW = pageWidth - MARGIN * 2;
            var availH = pageHeight - MARGIN * 2;

            var scaleX = availW / imgWidth;
            var scaleY = availH / imgHeight;
            var scaleFactor = Math.min(scaleX, scaleY, 1); // don't upscale

            drawW = imgWidth * scaleFactor;
            drawH = imgHeight * scaleFactor;

            // Center on page
            drawX = MARGIN + (availW - drawW) / 2;
            drawY = MARGIN + (availH - drawH) / 2;
          }

          var page = pdfDoc.addPage([pageWidth, pageHeight]);
          page.drawImage(image, {
            x: drawX,
            y: drawY,
            width: drawW,
            height: drawH
          });
        } catch (err) {
          warnings.push('Failed to process "' + fileLabel + '": ' + (err.message || err));
        }
      }

      // Ensure at least one page was added
      if (pdfDoc.getPageCount() === 0) {
        throw new Error('No images could be processed. The PDF is empty.');
      }

      onProgress(90, 'Saving PDF…');
      onStatus('Generating PDF file…');

      var pdfBytes;
      try {
        pdfBytes = await pdfDoc.save();
      } catch (err) {
        throw new Error('Failed to save PDF: ' + (err.message || err));
      }

      var outputName;
      if (files.length === 1) {
        outputName = Convertly.utils.getBaseName(files[0].name) + '.pdf';
      } else {
        outputName = 'images.pdf';
      }

      onProgress(100, 'Done');
      onStatus('Conversion complete.');

      return {
        results: [
          {
            blob: new Blob([pdfBytes], { type: 'application/pdf' }),
            filename: Convertly.utils.sanitizeFilename(outputName),
            mimeType: 'application/pdf'
          }
        ],
        warnings: warnings
      };
    }
  };
})();
