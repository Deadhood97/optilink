(function (root) {
  'use strict';
  // Basic tones are advisory: they carry neither a session ID nor frame numbers.
  function create() {
    let id, lastProgress = 0, lastSignal = 0, requests = 0, completions = 0, readySent = false;
    function reset() { id = undefined; lastProgress = lastSignal = requests = completions = 0; readySent = false; }
    function observe(file, now, active) {
      if (!active || !file || (file.state !== 'Receiving' && file.state !== 'Verified')) { reset(); return null; }
      if (id !== file.id) { reset(); id = file.id; lastProgress = now; }
      if (!readySent) { readySent = true; lastSignal = now; return 'READY'; }
      if (file.state === 'Verified') {
        if (completions < 3 && (!lastSignal || now - lastSignal >= 3000)) { completions++; lastSignal = now; return 'COMPLETE'; }
        return null;
      }
      if (now - lastProgress >= 12000 && requests < 3 && now - lastSignal >= 12000) {
        requests++; lastSignal = now; return 'SEND_MORE';
      }
      if (requests === 0 && now - lastSignal >= 10000) { lastSignal = now; return 'READY'; }
      return null;
    }
    function progress(file, now) {
      if (file.id !== id) { reset(); id = file.id; }
      lastProgress = now; requests = 0;
    }
    return {observe, progress, reset};
  }
  const api = {create};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OptiFeedback = api;
})(globalThis);
