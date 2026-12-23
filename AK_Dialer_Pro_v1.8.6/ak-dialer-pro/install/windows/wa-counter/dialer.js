// Runs only on the AK Dialer page: picks up which agent is signed in on this PC (a key the dialer puts on the page).
(function () {
  const read = () => {
    const d = document.documentElement.dataset;
    if (d.akdWaKey) chrome.storage.local.set({ akdKey: d.akdWaKey, akdUser: d.akdWaUser || '', akdServer: d.akdWaServer || location.origin, akdKeyAt: Date.now() });
  };
  read(); new MutationObserver(read).observe(document.documentElement, { attributes: true, attributeFilter: ['data-akd-wa-key'] });
})();
