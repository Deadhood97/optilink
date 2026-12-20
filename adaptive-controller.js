(function (root) {
  'use strict';
  // Experimental defaults; they are configuration, not measured device recommendations.
  function create({total, smallFrameLimit = 8, smallPasses = 2, minPollMs = 12000, maxPollMs = 60000} = {}) {
    if (!Number.isInteger(total) || total < 1 || total > 274 || !Number.isInteger(smallFrameLimit) || smallFrameLimit < 1 || !Number.isInteger(smallPasses) || smallPasses < 1 || !Number.isFinite(minPollMs) || minPollMs < 0 || !Number.isFinite(maxPollMs) || maxPollMs < minPollMs) throw Error('Invalid adaptive settings.');
    let passes = 0, lastPoll, timeouts = 0, previous = new Set(), repeats = new Map();
    function atBoundary(now, enabled, outstanding) {
      passes++;
      if (!enabled || outstanding || (total <= smallFrameLimit && passes < smallPasses)) return false;
      const delay = Math.min(maxPollMs, minPollMs * 2 ** Math.min(timeouts, 8));
      return lastPoll === undefined || now - lastPoll >= delay;
    }
    function queried(now) { lastPoll = now; }
    function timeout() { timeouts = Math.min(timeouts + 1, 8); }
    function snapshot(missing) {
      const next = new Set(missing);
      const unchanged = previous.size > 0 && next.size === previous.size && Array.from(next).every(index => previous.has(index));
      for (const index of next) repeats.set(index, previous.has(index) ? (repeats.get(index) || 1) + 1 : 1);
      for (const index of repeats.keys()) if (!next.has(index)) repeats.delete(index);
      previous = next; timeouts = 0;
      return {repeated: unchanged && Array.from(next).some(index => repeats.get(index) >= 2)};
    }
    return {atBoundary, queried, timeout, snapshot, profile: total <= smallFrameLimit ? 'small' : 'larger'};
  }
  const api = {create}; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.OptiAdaptive = api;
})(globalThis);
