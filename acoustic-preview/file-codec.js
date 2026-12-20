(function (root) {
  'use strict';
  const CHUNK = 480, MAX_BYTES = 131072, MAX_FILES = 5, PREFIX = 'OL2:';
  const bytesToBase64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
  function base64ToBytes(value) {
    if (typeof value !== 'string' || value.length > 640 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw Error('Invalid frame data.');
    const raw = atob(value);
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  async function hash(bytes) {
    if (!root.crypto?.subtle) throw Error('Secure file verification is unavailable in this browser.');
    const digest = await root.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  }
  function safeName(name) {
    const safe = name.replace(/[\x00-\x1f\x7f/\\:]/g, '_').trim().slice(0, 80).trim();
    return !safe || /^\.+$/.test(safe) ? 'download' : safe;
  }
  async function createFrames(bytes, name) {
    if (!(bytes instanceof Uint8Array) || bytes.length > MAX_BYTES) throw Error('Choose a file no larger than 128 KiB.');
    const digest = await hash(bytes), id = Array.from(root.crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
    const total = Math.max(1, Math.ceil(bytes.length / CHUNK)), filename = safeName(name);
    return Array.from({length: total}, (_, index) => PREFIX + JSON.stringify({v:2,id,n:filename,s:bytes.length,t:total,i:index,h:digest,d:bytesToBase64(bytes.slice(index * CHUNK, (index + 1) * CHUNK))}).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));
  }
  function parse(text) {
    if (typeof text !== 'string' || !text.startsWith(PREFIX) || text.length > 1600) throw Error('Invalid OptiLink frame.');
    let frame; try { frame = JSON.parse(text.slice(PREFIX.length)); } catch { throw Error('Invalid OptiLink frame.'); }
    if (!frame || frame.v !== 2 || typeof frame.id !== 'string' || !/^[0-9a-f]{24}$/.test(frame.id) || typeof frame.n !== 'string' || !frame.n || frame.n.length > 80 || safeName(frame.n) !== frame.n || !Number.isInteger(frame.s) || frame.s < 0 || frame.s > MAX_BYTES || frame.t !== Math.max(1, Math.ceil(frame.s / CHUNK)) || !Number.isInteger(frame.i) || frame.i < 0 || frame.i >= frame.t || typeof frame.h !== 'string' || !/^[0-9a-f]{64}$/.test(frame.h)) throw Error('Invalid frame metadata.');
    const data = base64ToBytes(frame.d), expected = frame.i === frame.t - 1 ? frame.s - frame.i * CHUNK : CHUNK;
    if (data.length !== expected || bytesToBase64(data) !== frame.d) throw Error('Invalid frame length.');
    return {...frame, data};
  }
  function createRepair(id, index) {
    if (!/^[0-9a-f]{24}$/.test(id) || !Number.isInteger(index) || index < 1 || index > Math.ceil(MAX_BYTES / CHUNK)) throw Error('Invalid repair request.');
    return `OLR1:${id}:${index}`;
  }
  function parseRepair(text) {
    const match = typeof text === 'string' && /^OLR1:([0-9a-f]{24}):([1-9][0-9]{0,2})$/.exec(text);
    if (!match || Number(match[2]) > Math.ceil(MAX_BYTES / CHUNK)) throw Error('Invalid repair request.');
    return {id:match[1], index:Number(match[2])};
  }
  function createQuery(id, round, total) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id) || !Number.isInteger(round) || round < 0 || round > 65535 || !Number.isInteger(total) || total < 1 || total > Math.ceil(MAX_BYTES / CHUNK)) throw Error('Invalid feedback query.');
    return `OLQ1:${id}:${round}:${total}`;
  }
  function parseQuery(text) {
    const match = typeof text === 'string' && /^OLQ1:([0-9a-f]{24}):(0|[1-9][0-9]{0,4}):([1-9][0-9]{0,2})$/.exec(text);
    if (!match) throw Error('Invalid feedback query.');
    const round = Number(match[2]), total = Number(match[3]);
    if (round > 65535 || total > Math.ceil(MAX_BYTES / CHUNK)) throw Error('Invalid feedback query.');
    return {id:match[1],round,total};
  }
  function createCompletionAck(id) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id)) throw Error('Invalid completion acknowledgment.');
    return `OLC1:${id}`;
  }
  function parseCompletionAck(text) {
    const match = typeof text === 'string' && /^OLC1:([0-9a-f]{24})$/.exec(text);
    if (!match) throw Error('Invalid completion acknowledgment.');
    return match[1];
  }
  function createReceiver() {
    const files = new Map();
    async function accept(text) {
      const f = parse(text); let item = files.get(f.id);
      if (!item) {
        if (files.size >= MAX_FILES) throw Error('Workspace full. Clear a file first.');
        item = {id:f.id, name:f.n, size:f.s, total:f.t, digest:f.h, chunks:new Map(), state:'Receiving', bytes:null}; files.set(f.id, item);
      }
      if (item.name !== f.n || item.size !== f.s || item.total !== f.t || item.digest !== f.h) throw Error('Conflicting file information.');
      const previous = item.chunks.get(f.i);
      if (previous !== undefined) {
        if (previous !== f.d) throw Error('Conflicting duplicate frame.');
        return snapshot(item);
      }
      if (item.state !== 'Receiving') throw Error('This file is no longer accepting frames.');
      item.chunks.set(f.i, f.d);
      if (item.chunks.size === item.total) {
        item.state = 'Verifying';
        const bytes = new Uint8Array(item.size);
        for (let i = 0; i < item.total; i++) bytes.set(base64ToBytes(item.chunks.get(i)), i * CHUNK);
        try {
          if (await hash(bytes) !== item.digest) throw Error('File verification failed. Clear the file and retry.');
          item.bytes = bytes; item.state = 'Verified';
        } catch (err) { item.state = 'Failed'; throw err; }
      }
      return snapshot(item);
    }
    function snapshot(item) { return {id:item.id, name:item.name, size:item.size, total:item.total, received:item.chunks.size, state:item.state, missing:Array.from({length:item.total}, (_, i) => i + 1).filter(i => !item.chunks.has(i - 1))}; }
    return {accept, list: () => Array.from(files.values(), snapshot), clear: id => files.delete(id), download: id => { const item = files.get(id); if (!item || item.state !== 'Verified') throw Error('File is not verified.'); return item.bytes.slice(); }};
  }
  const api = {createFrames, createReceiver, parse, createRepair, parseRepair, createQuery, parseQuery, createCompletionAck, parseCompletionAck, MAX_BYTES, PREFIX};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OptiCodec = api;
})(globalThis);
