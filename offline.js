(async () => {
  const status = document.getElementById('offline-status');
  if (!window.isSecureContext || !('serviceWorker' in navigator)) {
    status.textContent = 'Offline setup unavailable. Open this app on an approved HTTPS address or localhost.';
    return;
  }
  status.textContent = 'Preparing offline app assets…';
  try {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('control timeout')), 10000);
        navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(); }, {once: true});
        if (navigator.serviceWorker.controller) { clearTimeout(timer); resolve(); }
      });
    }
    const channel = new MessageChannel();
    const ready = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('readiness timeout')), 5000);
      channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data.ready); channel.port1.close(); };
      navigator.serviceWorker.controller.postMessage('CHECK_OFFLINE', [channel.port2]);
    });
    status.textContent = ready ? 'Offline ready: app assets are cached. Offline reopening still needs testing on this device; browser storage can be cleared.' : 'Offline setup incomplete. Reconnect and reload to try again.';
  } catch {
    status.textContent = 'Offline setup could not be completed. Check the connection and reload on an approved HTTPS address.';
  }
})();
