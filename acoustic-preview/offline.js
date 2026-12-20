(async () => {
  const status = document.getElementById('offline-status');
  const version = document.createElement('p');
  const update = document.createElement('p');
  const button = document.createElement('button');
  version.setAttribute('role', 'status'); update.setAttribute('role', 'status');
  button.type = 'button'; button.className = 'secondary'; button.textContent = 'Update instructions'; button.hidden = true;
  status.after(version, update, button);
  window.OptiUpdate = window.OptiUpdate || {};
  if (!window.isSecureContext || !('serviceWorker' in navigator)) {
    status.textContent = 'Offline setup unavailable. Open this app on an approved HTTPS address or localhost.';
    return;
  }
  status.textContent = 'Preparing offline app assets…';
  try {
    const registration = await navigator.serviceWorker.register('sw.js');
    function checkWaiting() {
      if (!registration.waiting || !navigator.serviceWorker.controller) return;
      update.textContent = 'An app update is ready. Existing transfers will not be reloaded automatically.';
      button.hidden = false;
    }
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (worker) worker.addEventListener('statechange', checkWaiting);
    });
    button.addEventListener('click', () => {
      if (typeof window.OptiUpdate.hasUnsavedWork !== 'function' || window.OptiUpdate.hasUnsavedWork()) {
        update.textContent = 'Finish or clear this tab’s transfers before updating. Other tabs may also contain unsaved work.';
        return;
      }
      update.textContent = 'Save or clear transfers in every OptiLink tab, then close all OptiLink tabs and reopen the app online to activate the update.';
    });
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('control timeout')), 10000);
        navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(); }, {once: true});
        if (navigator.serviceWorker.controller) { clearTimeout(timer); resolve(); }
      });
    }
    const channel = new MessageChannel();
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('readiness timeout')), 5000);
      channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data); channel.port1.close(); };
      navigator.serviceWorker.controller.postMessage('CHECK_OFFLINE', [channel.port2]);
    });
    status.textContent = response.ready ? 'Offline ready: app assets are cached. Offline reopening still needs testing on this device; browser storage can be cleared.' : 'Offline setup incomplete. Reconnect and reload to try again.';
    version.textContent = `Active app build: ${response.version || 'unknown'} · File protocol: OL2`;
    checkWaiting();
  } catch {
    status.textContent = 'Offline setup could not be completed. Check the connection and reload on an approved HTTPS address.';
  }
})();
