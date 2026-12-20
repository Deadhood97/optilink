// Binary feedback payload, version 1. This module does not encode sound.
(function (root) {
  'use strict';
  const MAX_FRAMES = 137;
  function crc16(bytes) {
    let crc = 0xffff;
    for (const byte of bytes) {
      crc ^= byte << 8;
      for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
    }
    return crc;
  }
  function encode({id, total, sequence, missing, polled = false}) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id) || !Number.isInteger(total) || total < 1 || total > MAX_FRAMES || !Number.isInteger(sequence) || sequence < 0 || sequence > 65535 || !Array.isArray(missing) || !missing.length || missing.some((n, i) => !Number.isInteger(n) || n < 1 || n > total || (i && n <= missing[i - 1]))) throw Error('Invalid feedback snapshot.');
    // Version/type, 96-bit transfer ID, total, sequence, bitmap, CRC-16.
    const bytes = new Uint8Array(18 + Math.ceil(total / 8));
    bytes[0] = polled ? 0x21 : 0x11;
    for (let i = 0; i < 12; i++) bytes[i + 1] = parseInt(id.slice(i * 2, i * 2 + 2), 16);
    bytes[13] = total; bytes[14] = sequence >> 8; bytes[15] = sequence & 255;
    for (const n of missing) bytes[16 + ((n - 1) >> 3)] |= 1 << ((n - 1) & 7);
    const crc = crc16(bytes.subarray(0, -2)); bytes[bytes.length - 2] = crc >> 8; bytes[bytes.length - 1] = crc & 255;
    return bytes;
  }
  function decode(bytes, activeId, activeTotal, polled = false) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 19 || bytes[0] !== (polled ? 0x21 : 0x11) || typeof activeId !== 'string' || !/^[0-9a-f]{24}$/.test(activeId) || !Number.isInteger(activeTotal) || activeTotal < 1 || activeTotal > MAX_FRAMES || bytes[13] !== activeTotal || bytes.length !== 18 + Math.ceil(activeTotal / 8)) throw Error('Invalid feedback snapshot.');
    const crc = crc16(bytes.subarray(0, -2));
    if (bytes.at(-2) !== (crc >> 8) || bytes.at(-1) !== (crc & 255)) throw Error('Invalid feedback checksum.');
    const id = Array.from(bytes.subarray(1, 13), b => b.toString(16).padStart(2, '0')).join('');
    if (id !== activeId) throw Error('Feedback session mismatch.');
    const missing = [];
    for (let i = 0; i < Math.ceil(activeTotal / 8) * 8; i++) {
      if (bytes[16 + (i >> 3)] & (1 << (i & 7))) {
        if (i >= activeTotal) throw Error('Invalid feedback bitmap.');
        missing.push(i + 1);
      }
    }
    if (!missing.length) throw Error('Empty feedback snapshot.');
    return {id, total:activeTotal, sequence:(bytes[14] << 8) | bytes[15], missing};
  }
  function encodeComplete(id, total) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id) || !Number.isInteger(total) || total < 1 || total > MAX_FRAMES) throw Error('Invalid completion.');
    const bytes = new Uint8Array(16); bytes[0] = 0x12;
    for (let i = 0; i < 12; i++) bytes[i + 1] = parseInt(id.slice(i * 2, i * 2 + 2), 16);
    bytes[13] = total; const crc = crc16(bytes.subarray(0,14)); bytes[14] = crc >> 8; bytes[15] = crc & 255;
    return bytes;
  }
  function isComplete(bytes, id, total) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 16 || typeof id !== 'string') return false;
    try { const expected = encodeComplete(id,total); return expected.every((value,i) => value === bytes[i]); } catch { return false; }
  }
  function newer(sequence, previous) { const delta = (sequence - previous + 65536) % 65536; return delta > 0 && delta < 32768; }
  function createQueue(id, total) {
    let lastSequence, queue = Array.from({length:total}, (_, i) => i + 1);
    return {accept(bytes, polled = false) {
      const snapshot = decode(bytes, id, total, polled);
      if (lastSequence !== undefined && !newer(snapshot.sequence, lastSequence)) return false;
      lastSequence = snapshot.sequence; queue = snapshot.missing; return true;
    }, list() { return queue.slice(); }};
  }
  const api = {encode, decode, encodeComplete, isComplete, createQueue};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OptiSnapshot = api;
})(globalThis);
