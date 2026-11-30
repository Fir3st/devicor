// Content scripts cannot send native messages, so this background script is
// the bridge between the page and SafariWebExtensionHandler.swift.
let pending;

function identifier() {
  pending ??= browser.runtime.sendNativeMessage('application.id', { message: 'devicor-identifier' })
    .then(response => response?.identifier ?? null)
    .catch(() => null);
  return pending;
}

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'devicor-ready') return;
  identifier().then(identifier => sendResponse({ identifier }));
  return true; // Keep the message channel open for the async native reply.
});
