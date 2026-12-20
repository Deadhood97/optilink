// Binary feedback payload, version 1. This module does not encode sound.
(function (root) {
  'use strict';
  const MAX_FRAMES = 274;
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
    // V1 uses one frame-count byte; V2 extends it to two bytes.
    const extended = total > 255, header = extended ? 17 : 16;
    const bytes = new Uint8Array(header + Math.ceil(total / 8) + 2);
    bytes[0] = extended ? (polled ? 0x22 : 0x31) : (polled ? 0x21 : 0x11);
    for (let i = 0; i < 12; i++) bytes[i + 1] = parseInt(id.slice(i * 2, i * 2 + 2), 16);
    if (extended) { bytes[13] = total >> 8; bytes[14] = total & 255; }
    else bytes[13] = total;
    const seqOffset = extended ? 15 : 14;
    bytes[seqOffset] = sequence >> 8; bytes[seqOffset + 1] = sequence & 255;
    for (const n of missing) bytes[header + ((n - 1) >> 3)] |= 1 << ((n - 1) & 7);
    const crc = crc16(bytes.subarray(0, -2)); bytes[bytes.length - 2] = crc >> 8; bytes[bytes.length - 1] = crc & 255;
    return bytes;
  }
  function decode(bytes, activeId, activeTotal, polled = false) {
    if (!(bytes instanceof Uint8Array) || typeof activeId !== 'string' || !/^[0-9a-f]{24}$/.test(activeId) || !Number.isInteger(activeTotal) || activeTotal < 1 || activeTotal > MAX_FRAMES) throw Error('Invalid feedback snapshot.');
    const extended = activeTotal > 255, header = extended ? 17 : 16, expected = extended ? (polled ? 0x22 : 0x31) : (polled ? 0x21 : 0x11);
    if (bytes.length !== header + Math.ceil(activeTotal / 8) + 2 || bytes[0] !== expected || (extended ? ((bytes[13] << 8) | bytes[14]) : bytes[13]) !== activeTotal) throw Error('Invalid feedback snapshot.');
    const crc = crc16(bytes.subarray(0, -2));
    if (bytes.at(-2) !== (crc >> 8) || bytes.at(-1) !== (crc & 255)) throw Error('Invalid feedback checksum.');
    const id = Array.from(bytes.subarray(1, 13), b => b.toString(16).padStart(2, '0')).join('');
    if (id !== activeId) throw Error('Feedback session mismatch.');
    const missing = [];
    for (let i = 0; i < Math.ceil(activeTotal / 8) * 8; i++) {
      if (bytes[header + (i >> 3)] & (1 << (i & 7))) {
        if (i >= activeTotal) throw Error('Invalid feedback bitmap.');
        missing.push(i + 1);
      }
    }
    if (!missing.length) throw Error('Empty feedback snapshot.');
    const seqOffset = extended ? 15 : 14;
    return {id, total:activeTotal, sequence:(bytes[seqOffset] << 8) | bytes[seqOffset + 1], missing};
  }
  function encodeComplete(id, total) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id) || !Number.isInteger(total) || total < 1 || total > MAX_FRAMES) throw Error('Invalid completion.');
    const extended = total > 255, bytes = new Uint8Array(extended ? 17 : 16);
    bytes[0] = extended ? 0x13 : 0x12;
    for (let i = 0; i < 12; i++) bytes[i + 1] = parseInt(id.slice(i * 2, i * 2 + 2), 16);
    if (extended) { bytes[13] = total >> 8; bytes[14] = total & 255; } else bytes[13] = total;
    const crc = crc16(bytes.subarray(0,-2)); bytes[bytes.length - 2] = crc >> 8; bytes[bytes.length - 1] = crc & 255;
    return bytes;
  }
  function isComplete(bytes, id, total) {
    if (!(bytes instanceof Uint8Array) || typeof id !== 'string') return false;
    try { const expected = encodeComplete(id,total); return expected.length === bytes.length && expected.every((value,i) => value === bytes[i]); } catch { return false; }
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
