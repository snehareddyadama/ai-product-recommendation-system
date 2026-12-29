// Convertly — Shared Utilities
// Initializes the global namespace and provides common helper functions.

window.Convertly = window.Convertly || {};
window.Convertly.converters = window.Convertly.converters || {};

window.Convertly.utils = {
  /**
   * Format bytes into a human-readable string.
   */
  formatFileSize: function (bytes) {
    if (bytes === 0) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
  },

  /**
   * Remove characters unsafe for filenames.
   */
  sanitizeFilename: function (name) {
    return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'file';
  },

  /**
   * Return the filename without its extension.
   */
  getBaseName: function (filename) {
    var idx = filename.lastIndexOf('.');
    return idx > 0 ? filename.substring(0, idx) : filename;
  },

  /**
   * Read a File object as an ArrayBuffer.
   */
  readFileAsArrayBuffer: function (file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Failed to read file: ' + file.name)); };
      reader.readAsArrayBuffer(file);
    });
  },

  /**
   * Read a File object as a Data URL string.
   */
  readFileAsDataURL: function (file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Failed to read file: ' + file.name)); };
      reader.readAsDataURL(file);
    });
  },

  /**
   * Load an image from a source URL (data URL or blob URL).
   * Returns a Promise that resolves to an HTMLImageElement.
   */
  loadImage: function (src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Failed to load image')); };
      img.src = src;
    });
  },

  /**
   * Convert a canvas to a Blob.
   */
  canvasToBlob: function (canvas, mimeType, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(
        function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('Canvas toBlob returned null'));
        },
        mimeType || 'image/png',
        quality
      );
    });
  },

  /**
   * Parse a page range string like "1-5", "1,3,5-8", "" (all pages).
   * Returns an array of 1-based page numbers.
   */
  parsePageRange: function (rangeStr, totalPages) {
    totalPages = (typeof totalPages === 'number' && !isNaN(totalPages) && totalPages > 0) ? totalPages : 999999;
    if (!rangeStr || !rangeStr.trim()) {
      // Return all pages
      var all = [];
      for (var i = 1; i <= totalPages; i++) all.push(i);
      return all;
    }
    var pages = [];
    var parts = rangeStr.split(',');
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p].trim();
      if (!part) continue;
      var dash = part.indexOf('-');
      if (dash >= 0) {
        var start = parseInt(part.substring(0, dash), 10);
        var end = parseInt(part.substring(dash + 1), 10);
        if (isNaN(start) || isNaN(end)) continue;
        start = Math.max(1, Math.min(start, totalPages));
        end = Math.max(1, Math.min(end, totalPages));
        for (var n = start; n <= end; n++) {
          if (pages.indexOf(n) === -1) pages.push(n);
        }
      } else {
        var num = parseInt(part, 10);
        if (!isNaN(num) && num >= 1 && num <= totalPages && pages.indexOf(num) === -1) {
          pages.push(num);
        }
      }
    }
    pages.sort(function (a, b) { return a - b; });
    return pages.length > 0 ? pages : [1];
  },

  /**
   * Escape a string for safe inclusion in XML content.
   */
  escapeXml: function (str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }
};

// Configure pdf.js worker path
if (typeof pdfjsLib !== 'undefined') {
  if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('libs/pdf.worker.min.js');
    } catch (_) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'libs/pdf.worker.min.js';
    }
  } else {
    // Standalone or test runner fallback
    var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src : window.location.href;
    var rootIdx = base.indexOf('/converters/');
    if (rootIdx !== -1) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = base.substring(0, rootIdx) + '/libs/pdf.worker.min.js';
    } else {
      var assetIdx = base.indexOf('/test_assets/');
      if (assetIdx !== -1) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = base.substring(0, assetIdx) + '/libs/pdf.worker.min.js';
      } else {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'libs/pdf.worker.min.js';
      }
    }
  }
}
