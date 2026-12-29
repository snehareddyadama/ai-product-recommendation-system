/**
 * Image Format Converter (JPG ↔ PNG ↔ WebP)
 *
 * Uses an off-screen canvas to re-encode images between formats.
 *
 * Depends on: window.Convertly.utils (readFileAsDataURL, loadImage,
 *             canvasToBlob, getBaseName, sanitizeFilename)
 */
(function () {
  'use strict';

  /**
   * Map MIME type → file extension.
   */
  var EXT_MAP = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };

  /**
   * Map file extension → MIME type (for detecting "same format" conversions).
   */
  var MIME_FROM_EXT = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };

  window.Convertly.converters['image-converter'] = {
    name: 'Image Converter',
    description: 'Convert images between JPG, PNG, and WebP formats.',
    limitations: null,
    accept: '.jpg,.jpeg,.png,.webp',
    multiple: true,
    maxFileSize: 25 * 1024 * 1024,
    options: [
      {
        id: 'outputFormat',
        label: 'Output Format',
        type: 'select',
        choices: [
          { value: 'image/png', label: 'PNG' },
          { value: 'image/jpeg', label: 'JPG' },
          { value: 'image/webp', label: 'WebP' },
        ],
        default: 'image/png',
      },
      {
        id: 'quality',
        label: 'Quality (JPG/WebP)',
        type: 'select',
        choices: [
          { value: '0.95', label: 'High (95%)' },
          { value: '0.85', label: 'Medium (85%)' },
          { value: '0.70', label: 'Low (70%)' },
        ],
        default: '0.85',
      },
    ],

    convert: async function (files, options, callbacks) {
      var onProgress = callbacks.onProgress;
      var onStatus = callbacks.onStatus;
      var results = [];
      var warnings = [];

      // ---- Validate input ------------------------------------------------
      if (!files || files.length === 0) {
        throw new Error('No files provided.');
      }

      var outputFormat = (options && options.outputFormat) || 'image/png';
      if (!EXT_MAP[outputFormat]) {
        throw new Error('Unsupported output format: ' + outputFormat);
      }

      var quality = parseFloat((options && options.quality) || '0.85');
      if (isNaN(quality) || quality <= 0 || quality > 1) {
        quality = 0.85;
      }

      var outputExt = EXT_MAP[outputFormat];
      var totalFiles = files.length;

      for (var i = 0; i < totalFiles; i++) {
        var file = files[i];
        var fileNum = i + 1;
        var pctBase = Math.round((i / totalFiles) * 100);
        var pctStep = Math.round(100 / totalFiles);

        onStatus('Converting file ' + fileNum + ' of ' + totalFiles + '…');
        onProgress(pctBase + Math.round(pctStep * 0.1), 'Loading ' + file.name);

        try {
          // Check if input matches output format
          var inputExt = (file.name.split('.').pop() || '').toLowerCase();
          var inputMime = MIME_FROM_EXT[inputExt] || file.type;
          if (inputMime === outputFormat) {
            warnings.push(
              file.name +
                ': input format matches the output format (' +
                outputExt.toUpperCase() +
                '). The file has been re-encoded.'
            );
          }

          // Read & decode
          var dataUrl = await Convertly.utils.readFileAsDataURL(file);
          onProgress(pctBase + Math.round(pctStep * 0.3), 'Decoding ' + file.name);

          var img = await Convertly.utils.loadImage(dataUrl);
          onProgress(pctBase + Math.round(pctStep * 0.5), 'Rendering ' + file.name);

          var canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;

          var ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Could not obtain 2D canvas context.');
          }
          ctx.drawImage(img, 0, 0);

          onProgress(pctBase + Math.round(pctStep * 0.7), 'Encoding ' + file.name);

          // PNG is lossless — quality parameter is ignored
          var effectiveQuality = outputFormat === 'image/png' ? undefined : quality;
          var blob = await Convertly.utils.canvasToBlob(canvas, outputFormat, effectiveQuality);

          // Build filename
          var baseName = Convertly.utils.getBaseName(file.name);
          var filename = Convertly.utils.sanitizeFilename(baseName + '.' + outputExt);

          results.push({
            blob: blob,
            filename: filename,
            mimeType: outputFormat,
          });

          // Clean up
          canvas.width = 0;
          canvas.height = 0;

          onProgress(pctBase + pctStep, 'Done with ' + file.name);
        } catch (err) {
          warnings.push(file.name + ': conversion failed (' + err.message + ').');
        }
      }

      if (results.length === 0 && warnings.length > 0) {
        throw new Error('All files failed to convert. ' + warnings.join(' '));
      }

      onProgress(100, 'Done');
      onStatus('Conversion complete.');

      return { results: results, warnings: warnings };
    },
  };
})();
