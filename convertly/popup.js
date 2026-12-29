// Convertly — Main Controller (popup.js)
// Orchestrates the UI, file handling, conversion invocation, and history management.

(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────────────
  let currentConverter = null;   // key like 'pdf-to-word'
  let selectedFiles = [];        // Array of File objects
  let isConverting = false;
  let cancelRequested = false;

  // ── DOM References ─────────────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // Views
  const homeView = $('#home-view');
  const converterView = $('#converter-view');
  const historyView = $('#history-view');
  const views = { home: homeView, converter: converterView, history: historyView };

  // Nav
  const navTabs = $$('.nav-tab');

  // Converter view elements
  const backBtn = $('#back-btn');
  const converterTitle = $('#converter-title');
  const converterDescription = $('#converter-description');
  const limitationsNotice = $('#limitations-notice');
  const limitationsText = $('#limitations-text');
  const uploadZone = $('#upload-zone');
  const fileInput = $('#file-input');
  const browseBtn = $('#browse-btn');
  const fileTypeHint = $('#file-type-hint');
  const selectedFilesSection = $('#selected-files-section');
  const selectedFilesList = $('#selected-files-list');
  const clearFilesBtn = $('#clear-files-btn');
  const optionsPanel = $('#options-panel');
  const actionButtons = $('#action-buttons');
  const convertBtn = $('#convert-btn');
  const cancelBtn = $('#cancel-btn');
  const progressSection = $('#progress-section');
  const progressBarFill = $('#progress-bar-fill');
  const progressText = $('#progress-text');
  const progressStatus = $('#progress-status');
  const resultsSection = $('#results-section');
  const resultsList = $('#results-list');
  const warningsContainer = $('#warnings-container');
  const downloadAllBtn = $('#download-all-btn');
  const convertAnotherBtn = $('#convert-another-btn');
  const errorSection = $('#error-section');
  const errorMessage = $('#error-message');
  const retryBtn = $('#retry-btn');

  // History
  const historyList = $('#history-list');
  const historyEmpty = $('#history-empty');
  const clearHistoryBtn = $('#clear-history-btn');

  // ── View Management ────────────────────────────────────────────────
  function showView(viewName) {
    Object.values(views).forEach((v) => v.classList.remove('active'));
    if (views[viewName]) views[viewName].classList.add('active');
    navTabs.forEach((t) => {
      t.classList.toggle('active', t.dataset.view === viewName);
    });
    if (viewName === 'history') renderHistory();
  }

  // ── Navigation Events ──────────────────────────────────────────────
  navTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      if (isConverting) return; // Don't navigate during conversion
      const view = tab.dataset.view;
      if (view === 'home' || view === 'history') {
        resetConverterView();
        showView(view);
      }
    });
  });

  backBtn.addEventListener('click', () => {
    if (isConverting) {
      if (confirm('A conversion is in progress. Go back and cancel it?')) {
        cancelRequested = true;
        resetConverterView();
        showView('home');
      }
    } else {
      resetConverterView();
      showView('home');
    }
  });

  // ── Converter Card Clicks ──────────────────────────────────────────
  $$('.converter-card').forEach((card) => {
    function activate() {
      const type = card.dataset.type;
      openConverter(type);
    }
    card.addEventListener('click', activate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
  });

  function openConverter(type) {
    const converter = window.Convertly && window.Convertly.converters && window.Convertly.converters[type];
    if (!converter) {
      alert('Converter not available: ' + type);
      return;
    }
    currentConverter = type;
    resetConverterView();

    // Set title, description
    converterTitle.textContent = converter.name || type;
    converterDescription.textContent = converter.description || '';

    // Show limitations
    if (converter.limitations) {
      chrome.storage.local.get(['settings'], (result) => {
        const settings = result.settings || {};
        if (settings.showLimitations !== false) {
          limitationsText.textContent = converter.limitations;
          limitationsNotice.style.display = '';
        }
      });
    }

    // Configure file input
    fileInput.accept = converter.accept || '';
    fileInput.multiple = !!converter.multiple;

    // File type hint
    const acceptLabel = (converter.accept || '').replace(/\./g, '').toUpperCase().replace(/,/g, ', ');
    fileTypeHint.textContent = `Accepted: ${acceptLabel}` +
      (converter.maxFileSize ? ` (max ${formatFileSize(converter.maxFileSize)} each)` : '');

    // Render options
    renderOptions(converter.options || []);

    showView('converter');
  }

  // ── Options Rendering ──────────────────────────────────────────────
  function renderOptions(options) {
    optionsPanel.innerHTML = '';
    if (!options || options.length === 0) {
      optionsPanel.style.display = 'none';
      return;
    }
    optionsPanel.style.display = '';
    options.forEach((opt) => {
      const group = document.createElement('div');
      group.className = 'option-group';

      const label = document.createElement('label');
      label.setAttribute('for', `opt-${opt.id}`);
      label.textContent = opt.label;
      group.appendChild(label);

      let input;
      if (opt.type === 'select') {
        input = document.createElement('select');
        input.id = `opt-${opt.id}`;
        input.dataset.optionId = opt.id;
        (opt.choices || []).forEach((ch) => {
          const option = document.createElement('option');
          option.value = ch.value;
          option.textContent = ch.label;
          if (ch.value === String(opt.default)) option.selected = true;
          input.appendChild(option);
        });
      } else if (opt.type === 'checkbox') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.id = `opt-${opt.id}`;
        input.dataset.optionId = opt.id;
        input.checked = !!opt.default;
      } else {
        // text input
        input = document.createElement('input');
        input.type = 'text';
        input.id = `opt-${opt.id}`;
        input.dataset.optionId = opt.id;
        input.placeholder = opt.placeholder || '';
        input.value = opt.default || '';
      }
      group.appendChild(input);
      optionsPanel.appendChild(group);
    });
  }

  function gatherOptions() {
    const opts = {};
    optionsPanel.querySelectorAll('[data-option-id]').forEach((el) => {
      const id = el.dataset.optionId;
      if (el.type === 'checkbox') {
        opts[id] = el.checked;
      } else {
        opts[id] = el.value;
      }
    });
    return opts;
  }

  // ── File Selection ─────────────────────────────────────────────────
  browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  uploadZone.addEventListener('click', (e) => {
    if (e.target === browseBtn || browseBtn.contains(e.target)) return;
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) {
      addFiles(Array.from(fileInput.files));
    }
  });

  // Drag and drop
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    uploadZone.classList.add('dragover');
  });

  uploadZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    uploadZone.classList.remove('dragover');
  });

  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    uploadZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  });

  function addFiles(files) {
    const converter = getConverter();
    if (!converter) return;

    // Validate file types
    const acceptedExts = (converter.accept || '').split(',').map((e) => e.trim().toLowerCase());
    const maxSize = converter.maxFileSize || 100 * 1024 * 1024;

    const validFiles = [];
    const errors = [];

    for (const file of files) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (acceptedExts.length > 0 && !acceptedExts.includes(ext)) {
        errors.push(`"${file.name}" — unsupported format (accepted: ${acceptedExts.join(', ')})`);
        continue;
      }
      if (file.size > maxSize) {
        errors.push(`"${file.name}" — file too large (max ${formatFileSize(maxSize)})`);
        continue;
      }
      if (file.size === 0) {
        errors.push(`"${file.name}" — file is empty`);
        continue;
      }
      validFiles.push(file);
    }

    if (errors.length > 0) {
      alert('Some files were rejected:\n\n' + errors.join('\n'));
    }

    if (validFiles.length === 0) return;

    if (converter.multiple) {
      selectedFiles = selectedFiles.concat(validFiles);
    } else {
      selectedFiles = [validFiles[0]];
    }

    renderSelectedFiles();
    fileInput.value = ''; // Reset input
  }

  function renderSelectedFiles() {
    if (selectedFiles.length === 0) {
      selectedFilesSection.style.display = 'none';
      actionButtons.style.display = 'none';
      return;
    }

    selectedFilesSection.style.display = '';
    actionButtons.style.display = '';
    selectedFilesList.innerHTML = '';

    selectedFiles.forEach((file, index) => {
      const li = document.createElement('li');
      li.className = 'file-item';

      const info = document.createElement('div');
      info.className = 'file-info';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'file-name';
      nameSpan.textContent = file.name;
      nameSpan.title = file.name;

      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'file-size';
      sizeSpan.textContent = formatFileSize(file.size);

      info.appendChild(nameSpan);
      info.appendChild(sizeSpan);

      const removeBtn = document.createElement('button');
      removeBtn.className = 'file-remove';
      removeBtn.textContent = '×';
      removeBtn.title = 'Remove file';
      removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
      removeBtn.addEventListener('click', () => {
        selectedFiles.splice(index, 1);
        renderSelectedFiles();
      });

      li.appendChild(info);
      li.appendChild(removeBtn);
      selectedFilesList.appendChild(li);
    });
  }

  clearFilesBtn.addEventListener('click', () => {
    selectedFiles = [];
    renderSelectedFiles();
    fileInput.value = '';
  });

  // ── Conversion ─────────────────────────────────────────────────────
  convertBtn.addEventListener('click', startConversion);

  cancelBtn.addEventListener('click', () => {
    cancelRequested = true;
    cancelBtn.disabled = true;
    cancelBtn.textContent = 'Cancelling...';
  });

  retryBtn.addEventListener('click', () => {
    errorSection.style.display = 'none';
    // Re-enable the convert button area
    actionButtons.style.display = '';
    convertBtn.disabled = false;
  });

  convertAnotherBtn.addEventListener('click', () => {
    resetConverterView(true); // Keep the converter type
    if (currentConverter) openConverter(currentConverter);
  });

  async function startConversion() {
    const converter = getConverter();
    if (!converter || selectedFiles.length === 0) return;

    isConverting = true;
    cancelRequested = false;

    // UI updates
    convertBtn.disabled = true;
    cancelBtn.style.display = '';
    cancelBtn.disabled = false;
    cancelBtn.textContent = 'Cancel';
    actionButtons.style.display = '';
    progressSection.style.display = '';
    resultsSection.style.display = 'none';
    errorSection.style.display = 'none';

    updateProgress(0, 'Starting conversion...');

    const options = gatherOptions();

    try {
      const result = await converter.convert(selectedFiles, options, {
        onProgress: (percent, message) => {
          if (!cancelRequested) updateProgress(percent, message);
        },
        onStatus: (message) => {
          if (!cancelRequested) progressStatus.textContent = message;
        }
      });

      if (cancelRequested) {
        showError('Conversion was cancelled.');
        return;
      }

      // Show results
      updateProgress(100, 'Complete!');
      showResults(result.results || [], result.warnings || []);

      // Save to history
      addToHistory({
        type: currentConverter,
        name: converter.name,
        inputFiles: selectedFiles.map((f) => f.name),
        outputCount: (result.results || []).length,
        timestamp: Date.now()
      });

    } catch (err) {
      console.error('[Convertly] Conversion error:', err);
      if (cancelRequested) {
        showError('Conversion was cancelled.');
      } else {
        showError(err.message || 'An unknown error occurred during conversion.');
      }
    } finally {
      isConverting = false;
      convertBtn.disabled = false;
      cancelBtn.style.display = 'none';
    }
  }

  function updateProgress(percent, message) {
    const p = Math.max(0, Math.min(100, Math.round(percent)));
    progressBarFill.style.width = p + '%';
    progressText.textContent = p + '%';
    if (message) progressStatus.textContent = message;
  }

  function showResults(results, warnings) {
    progressSection.style.display = 'none';
    actionButtons.style.display = 'none';
    resultsSection.style.display = '';
    resultsList.innerHTML = '';

    const convertedBlobs = []; // For "Download All"

    results.forEach((item, index) => {
      const div = document.createElement('div');
      div.className = 'result-item';

      const infoDiv = document.createElement('div');
      infoDiv.className = 'result-info';

      const icon = document.createElement('span');
      icon.className = 'result-icon';
      icon.textContent = getFileIcon(item.mimeType);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'result-name';
      nameSpan.textContent = item.filename;
      nameSpan.title = item.filename;

      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'result-size';
      sizeSpan.textContent = formatFileSize(item.blob.size);

      infoDiv.appendChild(icon);
      infoDiv.appendChild(nameSpan);
      infoDiv.appendChild(sizeSpan);

      const downloadBtn = document.createElement('button');
      downloadBtn.className = 'btn btn-sm btn-primary';
      downloadBtn.textContent = '💾 Download';
      downloadBtn.addEventListener('click', () => {
        saveAs(item.blob, item.filename);
      });

      div.appendChild(infoDiv);
      div.appendChild(downloadBtn);
      resultsList.appendChild(div);

      convertedBlobs.push(item);
    });

    // Show warnings
    if (warnings && warnings.length > 0) {
      warningsContainer.style.display = '';
      warningsContainer.innerHTML = '<strong>⚠️ Notes:</strong><ul>' +
        warnings.map((w) => '<li>' + escapeHtml(w) + '</li>').join('') + '</ul>';
    } else {
      warningsContainer.style.display = 'none';
    }

    // Download All (if multiple results)
    if (results.length > 1) {
      downloadAllBtn.style.display = '';
      downloadAllBtn.onclick = async () => {
        if (results.length <= 3) {
          // Download individually
          results.forEach((item) => saveAs(item.blob, item.filename));
        } else {
          // Bundle as ZIP
          try {
            downloadAllBtn.disabled = true;
            downloadAllBtn.textContent = '📦 Creating ZIP...';
            const zip = new JSZip();
            results.forEach((item) => zip.file(item.filename, item.blob));
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            saveAs(zipBlob, 'convertly-output.zip');
          } catch (e) {
            // Fallback to individual downloads
            results.forEach((item) => saveAs(item.blob, item.filename));
          } finally {
            downloadAllBtn.disabled = false;
            downloadAllBtn.textContent = '💾 Download All';
          }
        }
      };
    } else {
      downloadAllBtn.style.display = 'none';
    }
  }

  function showError(message) {
    progressSection.style.display = 'none';
    actionButtons.style.display = 'none';
    errorSection.style.display = '';
    errorMessage.textContent = message;
  }

  // ── History ────────────────────────────────────────────────────────
  function addToHistory(entry) {
    chrome.storage.local.get(['history', 'settings'], (result) => {
      const history = result.history || [];
      const maxItems = (result.settings && result.settings.maxHistoryItems) || 50;
      history.unshift(entry);
      if (history.length > maxItems) history.length = maxItems;
      chrome.storage.local.set({ history });
    });
  }

  function renderHistory() {
    chrome.storage.local.get(['history'], (result) => {
      const history = result.history || [];
      historyList.innerHTML = '';

      if (history.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.innerHTML = '<span class="empty-icon">📭</span><p>No conversions yet</p>';
        historyList.appendChild(empty);
        return;
      }

      history.forEach((entry) => {
        const div = document.createElement('div');
        div.className = 'history-item';

        const icon = document.createElement('span');
        icon.className = 'history-icon';
        icon.textContent = getConverterIcon(entry.type);

        const details = document.createElement('div');
        details.className = 'history-details';

        const title = document.createElement('span');
        title.className = 'history-title';
        title.textContent = entry.name || entry.type;

        const files = document.createElement('span');
        files.className = 'history-files';
        const fileNames = entry.inputFiles || [];
        files.textContent = fileNames.length <= 2
          ? fileNames.join(', ')
          : fileNames[0] + ` +${fileNames.length - 1} more`;
        files.title = fileNames.join('\n');

        const meta = document.createElement('span');
        meta.className = 'history-meta';
        meta.textContent = formatDate(entry.timestamp) + ' · ' +
          entry.outputCount + ' output' + (entry.outputCount !== 1 ? 's' : '');

        details.appendChild(title);
        details.appendChild(files);
        details.appendChild(meta);

        div.appendChild(icon);
        div.appendChild(details);
        historyList.appendChild(div);
      });
    });
  }

  clearHistoryBtn.addEventListener('click', () => {
    if (confirm('Clear all conversion history?')) {
      chrome.storage.local.set({ history: [] }, () => renderHistory());
    }
  });

  // ── Reset ──────────────────────────────────────────────────────────
  function resetConverterView(keepType) {
    selectedFiles = [];
    isConverting = false;
    cancelRequested = false;

    if (!keepType) currentConverter = null;

    selectedFilesSection.style.display = 'none';
    selectedFilesList.innerHTML = '';
    optionsPanel.style.display = 'none';
    optionsPanel.innerHTML = '';
    actionButtons.style.display = 'none';
    convertBtn.disabled = false;
    cancelBtn.style.display = 'none';
    progressSection.style.display = 'none';
    progressBarFill.style.width = '0%';
    progressText.textContent = '0%';
    progressStatus.textContent = 'Preparing...';
    resultsSection.style.display = 'none';
    resultsList.innerHTML = '';
    warningsContainer.style.display = 'none';
    warningsContainer.innerHTML = '';
    downloadAllBtn.style.display = 'none';
    errorSection.style.display = 'none';
    errorMessage.textContent = '';
    limitationsNotice.style.display = 'none';
    fileInput.value = '';
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function getConverter() {
    if (!currentConverter) return null;
    return window.Convertly && window.Convertly.converters && window.Convertly.converters[currentConverter];
  }

  function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
  }

  function formatDate(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    const now = new Date();
    const diff = now - d;
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
    if (diff < 604800000) return Math.floor(diff / 86400000) + 'd ago';
    return d.toLocaleDateString();
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function getFileIcon(mimeType) {
    if (!mimeType) return '📄';
    if (mimeType.includes('word') || mimeType.includes('docx')) return '📝';
    if (mimeType.includes('spreadsheet') || mimeType.includes('xlsx') || mimeType.includes('excel')) return '📊';
    if (mimeType.includes('pdf')) return '📕';
    if (mimeType.includes('image')) return '🖼️';
    if (mimeType.includes('zip')) return '📦';
    return '📄';
  }

  function getConverterIcon(type) {
    const icons = {
      'pdf-to-word': '📄',
      'pdf-to-excel': '📊',
      'pptx-to-pdf': '📑',
      'image-to-pdf': '🖼️',
      'pdf-to-image': '📸',
      'image-convert': '🔄'
    };
    return icons[type] || '📄';
  }

  // ── Init ───────────────────────────────────────────────────────────
  showView('home');
})();
