const {test} = require('node:test');
const assert = require('node:assert/strict');
const {signals, classify} = require('../experimental-audio/classifier.js');

test('recognizes each synthetic tone at common sample rates', () => {
  for (const rate of [44100, 48000]) for (const [name, frequency] of Object.entries(signals)) {
    const spectrum = new Float32Array(1024).fill(-100);
    spectrum[Math.round(frequency * 2048 / rate)] = -20;
    assert.equal(classify(spectrum, rate, 2048), name);
  }
});

test('rejects silence and ambiguous competing signals', () => {
  const spectrum = new Float32Array(1024).fill(-100);
  assert.equal(classify(spectrum, 48000, 2048), null);
  spectrum[Math.round(700 * 2048 / 48000)] = -20;
  spectrum[Math.round(900 * 2048 / 48000)] = -22;
  assert.equal(classify(spectrum, 48000, 2048), null);
});
