(() => {
  'use strict';
  const key = 'optilink-preview-diagnostics-v1', limit = 600;
  let entries = [];
  try { const saved = JSON.parse(localStorage.getItem(key) || '[]'); if (Array.isArray(saved)) entries = saved.slice(-limit); } catch {}
  function record(event, data = {}) {
    entries.push({time:new Date().toISOString(), event, ...data});
    if (entries.length > limit) entries.splice(0, entries.length - limit);
    try { localStorage.setItem(key, JSON.stringify(entries)); } catch {}
    const output = document.getElementById('diagnostics-log');
    if (output) output.textContent = entries.map(item => JSON.stringify(item)).join('\n');
  }
  function clear() { entries = []; try { localStorage.removeItem(key); } catch {} const output = document.getElementById('diagnostics-log'); if (output) output.textContent = ''; }
  window.OptiLog = {record, clear};
  document.getElementById('clear-diagnostics')?.addEventListener('click', clear);
  document.getElementById('copy-diagnostics')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(entries.map(item => JSON.stringify(item)).join('\n')); document.getElementById('diagnostics-status').textContent = 'Log copied.'; }
    catch { document.getElementById('diagnostics-status').textContent = 'Select and copy the log below.'; }
  });
  record('page_opened', {build:'acoustic-preview-v12'});
})();
