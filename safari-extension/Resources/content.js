// Runs before page scripts. The attribute is visible to the page, while the
// native identifier is fetched through the background script.
function install() {
  const root = document.documentElement;
  if (!root || root.dataset.devicorAppleIdentifier) return;
  root.dataset.devicorBridge = 'pending';
  browser.runtime.sendMessage({ type: 'devicor-ready' }).then(response => {
    if (response?.identifier) {
      root.dataset.devicorAppleIdentifier = response.identifier;
      root.dataset.devicorBridge = 'ready';
      root.dispatchEvent(new CustomEvent('devicor:bridge-ready', { bubbles: true }));
    } else {
      root.dataset.devicorBridge = 'unavailable';
    }
  }).catch(() => {
    root.dataset.devicorBridge = 'unavailable';
  });
}

if (document.documentElement) install();
else document.addEventListener('readystatechange', install, { once: true });
