/**
 * PDF to Excel (.xlsx) Converter
 * Extracts text from PDF pages, detects tabular structure, and builds an Excel workbook.
 */
window.Convertly.converters['pdf-to-excel'] = {
  name: 'PDF to Excel',
  description: 'Convert PDF documents to Excel (.xlsx) spreadsheets',
  limitations: 'Extracts text and attempts to detect tabular structure. Works best with text-based PDFs containing clearly formatted tables. Scanned PDFs (images of text) cannot be processed — no OCR is included. Complex merged cells, formulas, and styling are not preserved.',
  accept: '.pdf',
  multiple: false,
  maxFileSize: 50 * 1024 * 1024,
  options: [
    {
      id: 'pages',
      label: 'Page Range',
      type: 'text',
      placeholder: 'e.g. 1-5 (empty = all)',
      default: ''
    }
  ],

  convert: async function (files, options, callbacks) {
    var utils = window.Convertly.utils;
    var warnings = [];

    try {
      // --- Validate inputs ---
      if (!files || files.length === 0) {
        throw new Error('No file provided. Please select a PDF file.');
      }

      var file = files[0];
      if (!file) {
        throw new Error('Invalid file provided.');
      }

      callbacks.onStatus('Reading PDF file…');
      callbacks.onProgress(0, 'Reading PDF file…');

      // --- 1. Read PDF as ArrayBuffer ---
      var arrayBuffer = await utils.readFileAsArrayBuffer(file);
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('The selected file is empty.');
      }

      // --- 2. Load with pdf.js ---
      callbacks.onProgress(5, 'Loading PDF document…');
      var pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

      if (!pdf || pdf.numPages === 0) {
        throw new Error('The PDF document contains no pages.');
      }

      // --- 3. Parse page range ---
      var pageNumbers = utils.parsePageRange(options.pages, pdf.numPages);
      if (!pageNumbers || pageNumbers.length === 0) {
        throw new Error('No valid pages in the specified range. The document has ' + pdf.numPages + ' page(s).');
      }

      var totalPages = pageNumbers.length;
      var wb = XLSX.utils.book_new();

      // --- 4. Process each page ---
      for (var pageIndex = 0; pageIndex < totalPages; pageIndex++) {
        var pageNum = pageNumbers[pageIndex];
        var progressPercent = 10 + (pageIndex / totalPages) * 75;
        callbacks.onProgress(progressPercent, 'Processing page ' + pageNum);

        var page = await pdf.getPage(pageNum);
        var textContent = await page.getTextContent();

        if (!textContent || !textContent.items || textContent.items.length === 0) {
          warnings.push('Page ' + pageNum + ' contains no extractable text.');
          // Add an empty sheet for this page
          var emptyWs = XLSX.utils.aoa_to_sheet([['(No text found on this page)']]);
          XLSX.utils.book_append_sheet(wb, emptyWs, 'Page ' + pageNum);
          continue;
        }

        // Collect all items with coordinates
        var items = [];
        for (var i = 0; i < textContent.items.length; i++) {
          var item = textContent.items[i];
          if (item.str === undefined) continue;

          items.push({
            str: item.str,
            x: item.transform[4],
            y: item.transform[5],
            width: item.width || 0,
            height: item.height || Math.abs(item.transform[0]) || 0
          });
        }

        if (items.length === 0) {
          warnings.push('Page ' + pageNum + ' contains no text items.');
          var emptyWs2 = XLSX.utils.aoa_to_sheet([['(No text found on this page)']]);
          XLSX.utils.book_append_sheet(wb, emptyWs2, 'Page ' + pageNum);
          continue;
        }

        // --- Cluster items into rows by Y coordinate (threshold ~3 units) ---
        var rowClusters = []; // Array of { y, items: [] }
        var ROW_THRESHOLD = 3;

        for (var ii = 0; ii < items.length; ii++) {
          var curItem = items[ii];
          var foundRow = null;

          for (var ri = 0; ri < rowClusters.length; ri++) {
            if (Math.abs(rowClusters[ri].y - curItem.y) <= ROW_THRESHOLD) {
              foundRow = rowClusters[ri];
              break;
            }
          }

          if (foundRow) {
            foundRow.items.push(curItem);
            // Update cluster Y to be the average for better clustering
          } else {
            rowClusters.push({ y: curItem.y, items: [curItem] });
          }
        }

        // Sort rows by Y descending (top of page first)
        rowClusters.sort(function (a, b) { return b.y - a.y; });

        // Sort items within each row by X ascending
        for (var rci = 0; rci < rowClusters.length; rci++) {
          rowClusters[rci].items.sort(function (a, b) { return a.x - b.x; });
        }

        // --- Detect column boundaries ---
        var COL_THRESHOLD = 5;

        // Collect all X start positions
        var allXPositions = [];
        for (var rj = 0; rj < rowClusters.length; rj++) {
          for (var ij = 0; ij < rowClusters[rj].items.length; ij++) {
            allXPositions.push(rowClusters[rj].items[ij].x);
          }
        }

        // Cluster X positions
        allXPositions.sort(function (a, b) { return a - b; });

        var colBoundaries = []; // Array of { center, positions: [] }

        for (var xi = 0; xi < allXPositions.length; xi++) {
          var xPos = allXPositions[xi];
          var foundCol = null;

          for (var ci = 0; ci < colBoundaries.length; ci++) {
            if (Math.abs(colBoundaries[ci].center - xPos) <= COL_THRESHOLD) {
              foundCol = colBoundaries[ci];
              break;
            }
          }

          if (foundCol) {
            foundCol.positions.push(xPos);
            // Recalculate center as the average
            var sum = 0;
            for (var si = 0; si < foundCol.positions.length; si++) {
              sum += foundCol.positions[si];
            }
            foundCol.center = sum / foundCol.positions.length;
          } else {
            colBoundaries.push({ center: xPos, positions: [xPos] });
          }
        }

        // Sort column boundaries by center X
        colBoundaries.sort(function (a, b) { return a.center - b.center; });

        var numCols = colBoundaries.length;
        var rowsArray;

        if (numCols <= 1) {
          // Fallback to simple mode: each row = one cell
          rowsArray = [];
          for (var sri = 0; sri < rowClusters.length; sri++) {
            var rowItems = rowClusters[sri].items;
            var rowText = '';
            for (var sii = 0; sii < rowItems.length; sii++) {
              if (sii > 0) rowText += ' ';
              rowText += rowItems[sii].str;
            }
            rowsArray.push([rowText]);
          }
        } else {
          // Build 2D array by assigning items to nearest column
          rowsArray = [];

          for (var rk = 0; rk < rowClusters.length; rk++) {
            var row = new Array(numCols);
            for (var init = 0; init < numCols; init++) {
              row[init] = '';
            }

            var rowClusterItems = rowClusters[rk].items;

            for (var ik = 0; ik < rowClusterItems.length; ik++) {
              var cellItem = rowClusterItems[ik];

              // Find nearest column
              var nearestColIdx = 0;
              var nearestDist = Math.abs(colBoundaries[0].center - cellItem.x);

              for (var ck = 1; ck < numCols; ck++) {
                var dist = Math.abs(colBoundaries[ck].center - cellItem.x);
                if (dist < nearestDist) {
                  nearestDist = dist;
                  nearestColIdx = ck;
                }
              }

              // Append text to the cell (space-separate if already has content)
              if (row[nearestColIdx]) {
                row[nearestColIdx] += ' ' + cellItem.str;
              } else {
                row[nearestColIdx] = cellItem.str;
              }
            }

            rowsArray.push(row);
          }
        }

        // Handle edge case of totally empty extraction
        if (rowsArray.length === 0) {
          rowsArray = [['(No tabular data detected on this page)']];
          warnings.push('Page ' + pageNum + ': no tabular data could be detected.');
        }

        // --- 5. Create worksheet for this page ---
        var ws = XLSX.utils.aoa_to_sheet(rowsArray);
        XLSX.utils.book_append_sheet(wb, ws, 'Page ' + pageNum);
      }

      // --- 6. Generate output ---
      callbacks.onProgress(90, 'Generating Excel file…');
      callbacks.onStatus('Generating .xlsx file…');

      var xlsxData = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      var blob = new Blob([xlsxData], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });

      // --- 7. Return result ---
      callbacks.onProgress(100, 'Done');

      var baseName = utils.getBaseName(file.name);

      return {
        results: [
          {
            blob: blob,
            filename: baseName + '.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          }
        ],
        warnings: warnings
      };

    } catch (err) {
      if (err && err.message) {
        throw new Error('PDF to Excel conversion failed: ' + err.message);
      }
      throw new Error('PDF to Excel conversion failed due to an unexpected error.');
    }
  }
};
