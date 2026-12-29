/**
 * PowerPoint (.pptx) → PDF Converter
 *
 * Parses PPTX (ZIP of XML) to extract text and images,
 * then renders them onto PDF pages using pdf-lib.
 *
 * Depends on: JSZip, PDFLib (pdf-lib), window.Convertly.utils
 */
(function () {
  'use strict';

  const EMU_TO_PT = 1 / 12700;
  const DEFAULT_SLIDE_W = 720;  // 10 in × 72 pt/in
  const DEFAULT_SLIDE_H = 540;  // 7.5 in × 72 pt/in
  const DEFAULT_FONT_SIZE = 12;
  const MIN_FONT_SIZE = 6;
  const MAX_FONT_SIZE = 72;

  /* ------------------------------------------------------------------ */
  /*  Helpers                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Build a map of rId → target path from a .rels XML string.
   */
  function parseRels(relsXmlString) {
    const map = {};
    try {
      const doc = new DOMParser().parseFromString(relsXmlString, 'application/xml');
      const rels = doc.getElementsByTagName('Relationship');
      for (let i = 0; i < rels.length; i++) {
        const rel = rels[i];
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        if (id && target) {
          map[id] = target;
        }
      }
    } catch (_) { /* ignore parse errors */ }
    return map;
  }

  /**
   * Resolve a relative target path (e.g. "../media/image1.png") against a
   * base directory inside the ZIP (e.g. "ppt/slides/").
   */
  function resolveZipPath(base, relative) {
    // Normalise slashes
    const parts = (base + relative).replace(/\\/g, '/').split('/');
    const resolved = [];
    for (const p of parts) {
      if (p === '..') {
        resolved.pop();
      } else if (p && p !== '.') {
        resolved.push(p);
      }
    }
    return resolved.join('/');
  }

  /**
   * Read a file from the ZIP; returns null when the entry does not exist.
   */
  async function zipString(zip, path) {
    const entry = zip.file(path);
    if (!entry) return null;
    return entry.async('string');
  }

  async function zipArrayBuffer(zip, path) {
    const entry = zip.file(path);
    if (!entry) return null;
    return entry.async('arraybuffer');
  }

  /**
   * Find all elements with a given localName inside a parent element.
   */
  function findByLocal(parent, localName) {
    const results = [];
    if (!parent || !parent.getElementsByTagName) return results;
    const all = parent.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      if (all[i].localName === localName) {
        results.push(all[i]);
      }
    }
    return results;
  }

  /**
   * Walk up from `el` and return the first ancestor whose localName matches.
   */
  function ancestorByLocal(el, localName) {
    let cur = el.parentElement;
    while (cur) {
      if (cur.localName === localName) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  /**
   * Get an attribute value, trying the plain name first, then looking for any
   * attribute whose local name ends with the given suffix (handles namespaced
   * attributes like r:embed).
   */
  function getAttr(el, name) {
    if (!el) return null;
    const v = el.getAttribute(name);
    if (v != null) return v;
    // Try namespace-aware lookup
    for (let i = 0; i < el.attributes.length; i++) {
      const attr = el.attributes[i];
      if (attr.localName === name) return attr.value;
    }
    return null;
  }

  function clampFontSize(sz) {
    if (typeof sz !== 'number' || isNaN(sz) || sz <= 0) return DEFAULT_FONT_SIZE;
    return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, sz));
  }

  /* ------------------------------------------------------------------ */
  /*  Slide ordering                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Return an ordered list of slide XML paths (e.g. "ppt/slides/slide1.xml").
   */
  async function getOrderedSlides(zip) {
    const relsMap = parseRels(await zipString(zip, 'ppt/_rels/presentation.xml.rels') || '');
    const presXml = await zipString(zip, 'ppt/presentation.xml');

    if (presXml) {
      try {
        const presDoc = new DOMParser().parseFromString(presXml, 'application/xml');
        const sldIds = findByLocal(presDoc, 'sldId');
        if (sldIds.length > 0) {
          const orderedPaths = [];
          for (const sldId of sldIds) {
            const rId = getAttr(sldId, 'r:id') || getAttr(sldId, 'id');
            if (rId && relsMap[rId]) {
              const target = relsMap[rId].replace(/^\//, '');
              // target is relative to ppt/, e.g. "slides/slide1.xml"
              const fullPath = target.startsWith('ppt/') ? target : 'ppt/' + target;
              orderedPaths.push(fullPath);
            }
          }
          if (orderedPaths.length > 0) return orderedPaths;
        }
      } catch (_) { /* fall through to fallback */ }
    }

    // Fallback: glob for slide*.xml and sort numerically
    const slideFiles = [];
    zip.forEach(function (path) {
      if (/^ppt\/slides\/slide\d+\.xml$/i.test(path)) {
        slideFiles.push(path);
      }
    });
    slideFiles.sort(function (a, b) {
      const na = parseInt(a.match(/slide(\d+)/i)[1], 10);
      const nb = parseInt(b.match(/slide(\d+)/i)[1], 10);
      return na - nb;
    });
    return slideFiles;
  }

  /* ------------------------------------------------------------------ */
  /*  Slide dimensions                                                  */
  /* ------------------------------------------------------------------ */

  async function getSlideDimensions(zip) {
    let width = DEFAULT_SLIDE_W;
    let height = DEFAULT_SLIDE_H;
    const presXml = await zipString(zip, 'ppt/presentation.xml');
    if (presXml) {
      try {
        const doc = new DOMParser().parseFromString(presXml, 'application/xml');
        const szEls = findByLocal(doc, 'sldSz');
        if (szEls.length > 0) {
          const cx = parseInt(szEls[0].getAttribute('cx'), 10);
          const cy = parseInt(szEls[0].getAttribute('cy'), 10);
          if (cx > 0 && cy > 0) {
            width = cx * EMU_TO_PT;
            height = cy * EMU_TO_PT;
          }
        }
      } catch (_) { /* use defaults */ }
    }
    return { width, height };
  }

  /* ------------------------------------------------------------------ */
  /*  Shape / text / image extraction                                   */
  /* ------------------------------------------------------------------ */

  /**
   * Extract shapes (with text runs and image references) from a slide XML doc.
   */
  function extractShapes(slideDoc) {
    const shapes = [];
    const spEls = findByLocal(slideDoc, 'sp');

    for (const sp of spEls) {
      const shape = { x: 0, y: 0, cx: 0, cy: 0, paragraphs: [] };

      // Position & size from <a:off> / <a:ext> inside spPr
      const spPr = findByLocal(sp, 'spPr')[0];
      if (spPr) {
        const off = findByLocal(spPr, 'off')[0];
        if (off) {
          shape.x = parseInt(off.getAttribute('x'), 10) || 0;
          shape.y = parseInt(off.getAttribute('y'), 10) || 0;
        }
        const ext = findByLocal(spPr, 'ext')[0];
        if (ext) {
          shape.cx = parseInt(ext.getAttribute('cx'), 10) || 0;
          shape.cy = parseInt(ext.getAttribute('cy'), 10) || 0;
        }
      }

      // Text runs inside txBody
      const txBody = findByLocal(sp, 'txBody')[0];
      if (txBody) {
        const paragraphs = findByLocal(txBody, 'p');
        for (const p of paragraphs) {
          const runs = [];
          const rEls = findByLocal(p, 'r');
          for (const r of rEls) {
            const tEls = findByLocal(r, 't');
            const text = Array.from(tEls).map(function (t) { return t.textContent; }).join('');
            let fontSize = DEFAULT_FONT_SIZE;
            let bold = false;
            const rPr = findByLocal(r, 'rPr')[0];
            if (rPr) {
              const sz = rPr.getAttribute('sz');
              if (sz) {
                fontSize = clampFontSize(parseInt(sz, 10) / 100);
              }
              bold = rPr.getAttribute('b') === '1';
            }
            if (text) {
              runs.push({ text, fontSize, bold });
            }
          }
          // Also grab bare <a:t> elements not inside <a:r> (uncommon but possible)
          if (runs.length === 0) {
            const tEls = findByLocal(p, 't');
            const text = Array.from(tEls).map(function (t) { return t.textContent; }).join('');
            if (text) {
              runs.push({ text, fontSize: DEFAULT_FONT_SIZE, bold: false });
            }
          }
          if (runs.length > 0) {
            shape.paragraphs.push(runs);
          }
        }
      }

      if (shape.paragraphs.length > 0) {
        shapes.push(shape);
      }
    }
    return shapes;
  }

  /**
   * Extract image references from a slide XML doc.
   * Returns array of { embedId, x, y, cx, cy }.
   */
  function extractImageRefs(slideDoc) {
    const images = [];
    const blips = findByLocal(slideDoc, 'blip');
    for (const blip of blips) {
      const embedId = getAttr(blip, 'embed') || getAttr(blip, 'r:embed');
      if (!embedId) continue;

      // Walk up to the picture shape to find position / size
      let x = 0, y = 0, cx = 0, cy = 0;
      // Look for ancestor <p:pic> or <pic>
      const pic = ancestorByLocal(blip, 'pic') || ancestorByLocal(blip, 'sp');
      if (pic) {
        const spPr = findByLocal(pic, 'spPr')[0];
        if (spPr) {
          const off = findByLocal(spPr, 'off')[0];
          if (off) {
            x = parseInt(off.getAttribute('x'), 10) || 0;
            y = parseInt(off.getAttribute('y'), 10) || 0;
          }
          const ext = findByLocal(spPr, 'ext')[0];
          if (ext) {
            cx = parseInt(ext.getAttribute('cx'), 10) || 0;
            cy = parseInt(ext.getAttribute('cy'), 10) || 0;
          }
        }
      }
      images.push({ embedId, x, y, cx, cy });
    }
    return images;
  }

  /* ------------------------------------------------------------------ */
  /*  Converter registration                                            */
  /* ------------------------------------------------------------------ */

  window.Convertly.converters['pptx-to-pdf'] = {
    name: 'PowerPoint to PDF',
    description: 'Convert PowerPoint (.pptx) files to PDF. Extracts text and images from slides.',
    limitations:
      'This is a basic local conversion that extracts text and images from PowerPoint slides. ' +
      'Complex formatting, charts, SmartArt, animations, transitions, custom fonts, gradients, ' +
      'tables, and 3D effects are NOT faithfully reproduced. The output is a best-effort rendering ' +
      'for content review. For production-quality conversion, a full rendering engine (like LibreOffice) is required.',
    accept: '.pptx',
    multiple: false,
    maxFileSize: 100 * 1024 * 1024,
    options: [],

    convert: async function (files, options, callbacks) {
      const { onProgress, onStatus } = callbacks;
      const warnings = [];

      // ---- Validate input ------------------------------------------------
      if (!files || files.length === 0) {
        throw new Error('No file provided.');
      }
      const file = files[0];
      if (!file) {
        throw new Error('No file provided.');
      }

      onStatus('Reading PowerPoint file…');
      onProgress(5, 'Reading file');

      const arrayBuffer = await Convertly.utils.readFileAsArrayBuffer(file);

      // ---- Open ZIP ------------------------------------------------------
      onStatus('Opening PPTX archive…');
      onProgress(10, 'Opening archive');

      let zip;
      try {
        zip = await JSZip.loadAsync(arrayBuffer);
      } catch (err) {
        throw new Error('Failed to open PPTX file. It may be corrupted or not a valid PPTX. (' + err.message + ')');
      }

      // ---- Slide dimensions ----------------------------------------------
      const dims = await getSlideDimensions(zip);
      const slideWidth = dims.width;
      const slideHeight = dims.height;

      // ---- Discover slide order ------------------------------------------
      onStatus('Reading presentation structure…');
      onProgress(15, 'Reading structure');

      const slidePaths = await getOrderedSlides(zip);
      if (slidePaths.length === 0) {
        throw new Error('No slides found in the PPTX file.');
      }

      // ---- Create PDF document -------------------------------------------
      onStatus('Creating PDF document…');
      onProgress(20, 'Creating PDF');

      const pdfDoc = await PDFLib.PDFDocument.create();
      const font = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);

      // ---- Process slides ------------------------------------------------
      const totalSlides = slidePaths.length;

      for (let i = 0; i < totalSlides; i++) {
        const slidePath = slidePaths[i];
        const slideNum = i + 1;
        const progressBase = 20 + Math.round((i / totalSlides) * 70);

        onStatus('Processing slide ' + slideNum + ' of ' + totalSlides + '…');
        onProgress(progressBase, 'Slide ' + slideNum + '/' + totalSlides);

        try {
          const slideXml = await zipString(zip, slidePath);
          if (!slideXml) {
            warnings.push('Slide ' + slideNum + ': file not found in archive (' + slidePath + ').');
            // Add blank page
            const page = pdfDoc.addPage([slideWidth, slideHeight]);
            page.drawText('(Slide ' + slideNum + ' could not be loaded)', {
              x: 20,
              y: slideHeight - 40,
              size: 14,
              font: font,
              color: PDFLib.rgb(0.6, 0.6, 0.6),
            });
            continue;
          }

          const slideDoc = new DOMParser().parseFromString(slideXml, 'application/xml');
          const page = pdfDoc.addPage([slideWidth, slideHeight]);

          // Light gray border
          page.drawRectangle({
            x: 0,
            y: 0,
            width: slideWidth,
            height: slideHeight,
            borderColor: PDFLib.rgb(0.85, 0.85, 0.85),
            borderWidth: 1,
            color: undefined,
          });

          let contentDrawn = false;

          // ---- Text shapes ------------------------------------------------
          const shapes = extractShapes(slideDoc);
          for (const shape of shapes) {
            const baseX = shape.x * EMU_TO_PT;
            const baseY = shape.y * EMU_TO_PT;
            let yOffset = 0;

            for (const paragraph of shape.paragraphs) {
              for (const run of paragraph) {
                const drawX = Math.max(0, Math.min(baseX, slideWidth - 20));
                const drawY = slideHeight - baseY - yOffset;
                if (drawY < 10 || drawY > slideHeight) continue; // off-page guard

                const selectedFont = run.bold ? fontBold : font;
                const fontSize = run.fontSize;

                try {
                  // pdf-lib throws on characters the font can't encode
                  page.drawText(run.text, {
                    x: drawX,
                    y: drawY,
                    size: fontSize,
                    font: selectedFont,
                    color: PDFLib.rgb(0, 0, 0),
                    maxWidth: shape.cx ? shape.cx * EMU_TO_PT : undefined,
                  });
                  contentDrawn = true;
                } catch (textErr) {
                  // Try again stripping non-latin characters
                  try {
                    const safeText = run.text.replace(/[^\x20-\x7E]/g, '?');
                    page.drawText(safeText, {
                      x: drawX,
                      y: drawY,
                      size: fontSize,
                      font: selectedFont,
                      color: PDFLib.rgb(0, 0, 0),
                    });
                    contentDrawn = true;
                  } catch (_) {
                    // Skip this run entirely
                  }
                }

                yOffset += fontSize * 1.2;
              }
              // Extra spacing between paragraphs
              yOffset += 4;
            }
          }

          // ---- Images -----------------------------------------------------
          const imageRefs = extractImageRefs(slideDoc);
          if (imageRefs.length > 0) {
            // Load slide-level rels
            const slideFileName = slidePath.split('/').pop();
            const slideDir = slidePath.substring(0, slidePath.lastIndexOf('/') + 1);
            const slideRelsPath = slideDir + '_rels/' + slideFileName + '.rels';
            const slideRelsMap = parseRels(await zipString(zip, slideRelsPath) || '');

            for (const imgRef of imageRefs) {
              try {
                const target = slideRelsMap[imgRef.embedId];
                if (!target) continue;

                const imgPath = resolveZipPath(slideDir, target);
                const imgBytes = await zipArrayBuffer(zip, imgPath);
                if (!imgBytes) continue;

                const ext = imgPath.split('.').pop().toLowerCase();
                let embeddedImage;
                if (ext === 'jpg' || ext === 'jpeg') {
                  embeddedImage = await pdfDoc.embedJpg(imgBytes);
                } else if (ext === 'png') {
                  embeddedImage = await pdfDoc.embedPng(imgBytes);
                } else {
                  // Unsupported image format for pdf-lib embedding
                  continue;
                }

                const imgX = imgRef.x * EMU_TO_PT;
                const imgY = imgRef.y * EMU_TO_PT;
                const imgW = imgRef.cx ? imgRef.cx * EMU_TO_PT : embeddedImage.width;
                const imgH = imgRef.cy ? imgRef.cy * EMU_TO_PT : embeddedImage.height;

                page.drawImage(embeddedImage, {
                  x: imgX,
                  y: slideHeight - imgY - imgH,
                  width: imgW,
                  height: imgH,
                });
                contentDrawn = true;
              } catch (imgErr) {
                warnings.push('Slide ' + slideNum + ': failed to embed an image (' + imgErr.message + ').');
              }
            }
          }

          // ---- Empty slide notice -----------------------------------------
          if (!contentDrawn) {
            page.drawText('(Slide content could not be extracted)', {
              x: 20,
              y: slideHeight - 40,
              size: 14,
              font: font,
              color: PDFLib.rgb(0.6, 0.6, 0.6),
            });
            warnings.push('Slide ' + slideNum + ': no extractable text or images found.');
          }
        } catch (slideErr) {
          warnings.push('Slide ' + slideNum + ': processing failed (' + slideErr.message + ').');
          // Add a placeholder page
          try {
            const page = pdfDoc.addPage([slideWidth, slideHeight]);
            page.drawText('(Slide ' + slideNum + ' could not be processed)', {
              x: 20,
              y: slideHeight - 40,
              size: 14,
              font: font,
              color: PDFLib.rgb(0.6, 0.6, 0.6),
            });
          } catch (_) { /* last resort: skip */ }
        }
      }

      // ---- Save PDF ------------------------------------------------------
      onStatus('Saving PDF…');
      onProgress(92, 'Saving PDF');

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });

      const baseName = Convertly.utils.getBaseName(file.name);
      const filename = Convertly.utils.sanitizeFilename(baseName + '.pdf');

      onProgress(100, 'Done');
      onStatus('Conversion complete.');

      return {
        results: [{ blob: blob, filename: filename, mimeType: 'application/pdf' }],
        warnings: warnings,
      };
    },
  };
})();
