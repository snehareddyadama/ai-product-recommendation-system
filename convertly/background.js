// Convertly — Service Worker (Manifest V3)
// Handles extension lifecycle events and default settings initialization.

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[Convertly] Extension installed successfully.');
    chrome.storage.local.set({
      history: [],
      settings: {
        maxHistoryItems: 50,
        defaultImageQuality: 0.92,
        defaultDPI: 150,
        showLimitations: true
      }
    });
  } else if (details.reason === 'update') {
    console.log(`[Convertly] Updated to version ${chrome.runtime.getManifest().version}`);
  }
});
