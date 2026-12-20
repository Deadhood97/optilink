// Experimental binary FSK. Physical-device reliability is not established.
(function (root) {
  'use strict';
  const ZERO = 1200, ONE = 2200, SYMBOL_SECONDS = 0.04;
  const PREAMBLE = [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,1,0,1,0,0,1,1];
  const MAX_BYTES = 54;
  function bitsFor(bytes) {
    const bits = PREAMBLE.slice();
    for (const byte of [bytes.length, ...bytes]) for (let bit = 7; bit >= 0; bit--) bits.push((byte >> bit) & 1);
    return bits;
  }
  function encode(bytes, rate) {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_BYTES || !Number.isInteger(rate) || rate < 8000 || rate > 96000) throw Error('Invalid modem input.');
    const size = Math.round(rate * SYMBOL_SECONDS), bits = bitsFor(bytes), output = new Float32Array(bits.length * size);
    for (let i = 0; i < bits.length; i++) {
      const frequency = bits[i] ? ONE : ZERO;
      for (let n = 0; n < size; n++) {
        const fade = Math.min(1, n / (rate * 0.003), (size - 1 - n) / (rate * 0.003));
        output[i * size + n] = 0.5 * fade * Math.sin(2 * Math.PI * frequency * n / rate);
      }
    }
    return output;
  }
  function power(samples, start, size, rate, frequency) {
    let real = 0, imag = 0;
    for (let i = 0; i < size; i++) {
      const phase = 2 * Math.PI * frequency * i / rate, sample = samples[start + i];
      real += sample * Math.cos(phase); imag += sample * Math.sin(phase);
    }
    return real * real + imag * imag;
  }
  function decode(samples, rate) {
    if (!(samples instanceof Float32Array) || !Number.isInteger(rate) || rate < 8000 || rate > 96000) throw Error('Invalid modem input.');
    const size = Math.round(rate * SYMBOL_SECONDS);
    function bitAt(index) {
      const start = index * size;
      if (start + size > samples.length) throw Error('Truncated modem frame.');
      const low = power(samples, start, size, rate, ZERO), high = power(samples, start, size, rate, ONE);
      if (Math.max(low, high) < size * size * 0.0001 || Math.max(low, high) < 2 * Math.min(low, high)) throw Error('Ambiguous modem symbol.');
      return high > low ? 1 : 0;
    }
    for (let i = 0; i < PREAMBLE.length; i++) if (bitAt(i) !== PREAMBLE[i]) throw Error('Invalid modem preamble.');
    let pos = PREAMBLE.length;
    function byte() { let result = 0; for (let i = 0; i < 8; i++) result = (result << 1) | bitAt(pos++); return result; }
    const length = byte();
    if (!length || length > MAX_BYTES) throw Error('Invalid modem length.');
    return Uint8Array.from({length}, byte);
  }
  // Four symbol phases let a listener join without knowing the transmitter start time.
  function createStream(rate, onFrame) {
    if (!Number.isInteger(rate) || rate < 8000 || rate > 96000 || typeof onFrame !== 'function') throw Error('Invalid modem input.');
    const size = Math.round(rate * SYMBOL_SECONDS), hop = Math.round(size / 4);
    const phases = Array.from({length:4}, () => ({history:[], bits:null, length:null}));
    let samples = new Float32Array(0), phase = 0;
    function consume(bit, state) {
      if (bit === null) { state.history = []; state.bits = null; state.length = null; return; }
      if (state.bits) {
        state.bits.push(bit);
        if (state.bits.length === 8) {
          state.length = state.bits.reduce((value, b) => (value << 1) | b, 0);
          if (!state.length || state.length > MAX_BYTES) { state.bits = null; state.history = []; return; }
        }
        if (state.length && state.bits.length === 8 + state.length * 8) {
          const bytes = new Uint8Array(state.length);
          for (let i = 0; i < bytes.length; i++) for (let b = 0; b < 8; b++) bytes[i] = (bytes[i] << 1) | state.bits[8 + i * 8 + b];
          state.bits = null; state.length = null; state.history = []; onFrame(bytes);
        }
        return;
      }
      state.history.push(bit); if (state.history.length > PREAMBLE.length) state.history.shift();
      if (state.history.length === PREAMBLE.length && state.history.every((b, i) => b === PREAMBLE[i])) { state.bits = []; state.history = []; }
    }
    function push(chunk) {
      if (!(chunk instanceof Float32Array)) throw Error('Invalid audio samples.');
      const joined = new Float32Array(samples.length + chunk.length); joined.set(samples); joined.set(chunk, samples.length); samples = joined;
      let offset = 0;
      while (offset + size <= samples.length) {
        const low = power(samples, offset, size, rate, ZERO), high = power(samples, offset, size, rate, ONE);
        const bit = Math.max(low, high) < size * size * 0.0001 || Math.max(low, high) < 2 * Math.min(low, high) ? null : (high > low ? 1 : 0);
        consume(bit, phases[phase]); phase = (phase + 1) % 4; offset += hop;
      }
      samples = samples.slice(offset);
    }
    return {push};
  }
  const api = {encode, decode, createStream, SYMBOL_SECONDS};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OptiModem = api;
})(globalThis);
