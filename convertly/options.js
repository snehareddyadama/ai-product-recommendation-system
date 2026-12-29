// Convertly — Options Page Controller

document.addEventListener('DOMContentLoaded', () => {
  const maxHistoryEl = document.getElementById('maxHistory');
  const defaultQualityEl = document.getElementById('defaultQuality');
  const defaultDPIEl = document.getElementById('defaultDPI');
  const showLimitationsEl = document.getElementById('showLimitations');
  const saveBtnEl = document.getElementById('saveBtn');
  const saveStatusEl = document.getElementById('saveStatus');
  const clearHistoryEl = document.getElementById('clearHistory');
  const clearStatusEl = document.getElementById('clearStatus');

  // Load current settings
  chrome.storage.local.get(['settings'], (result) => {
    const settings = result.settings || {};
    if (settings.maxHistoryItems) maxHistoryEl.value = String(settings.maxHistoryItems);
    if (settings.defaultImageQuality) defaultQualityEl.value = String(settings.defaultImageQuality);
    if (settings.defaultDPI) defaultDPIEl.value = String(settings.defaultDPI);
    if (typeof settings.showLimitations === 'boolean') showLimitationsEl.checked = settings.showLimitations;
  });

  // Save settings
  saveBtnEl.addEventListener('click', () => {
    const settings = {
      maxHistoryItems: parseInt(maxHistoryEl.value, 10),
      defaultImageQuality: parseFloat(defaultQualityEl.value),
      defaultDPI: parseInt(defaultDPIEl.value, 10),
      showLimitations: showLimitationsEl.checked
    };
    chrome.storage.local.set({ settings }, () => {
      showStatus(saveStatusEl, 'Settings saved!');
    });
  });

  // Clear history
  clearHistoryEl.addEventListener('click', () => {
    if (confirm('Clear all conversion history?')) {
      chrome.storage.local.set({ history: [] }, () => {
        showStatus(clearStatusEl, 'History cleared.');
      });
    }
  });

  function showStatus(el, message) {
    el.textContent = message;
    el.classList.add('visible');
    setTimeout(() => el.classList.remove('visible'), 2500);
  }
});
