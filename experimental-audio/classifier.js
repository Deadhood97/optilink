(function (root) {
  'use strict';
  const signals = {READY: 700, SLOW_DOWN: 900, SEND_MORE: 1100, PAUSE: 1300, COMPLETE: 1500};
  // Compare each target to the rest of the spectrum. A sustained match is required by the UI.
  function classify(spectrum, sampleRate, fftSize) {
    if (!spectrum || !Number.isFinite(sampleRate) || sampleRate <= 0 || !fftSize) return null;
    const binHz = sampleRate / fftSize;
    const values = Object.entries(signals).map(([name, frequency]) => {
      const bin = Math.round(frequency / binHz);
      let peak = -Infinity;
      for (let i = Math.max(0, bin - 1); i <= Math.min(spectrum.length - 1, bin + 1); i++) peak = Math.max(peak, spectrum[i]);
      return {name, peak};
    }).sort((a, b) => b.peak - a.peak);
    if (values[0].peak < -55 || values[0].peak - values[1].peak < 12) return null;
    return values[0].name;
  }
  const api = {signals, classify};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AudioSignals = api;
})(globalThis);
