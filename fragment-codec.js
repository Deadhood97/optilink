(function (root) {
  'use strict';
  const PREFIX = 'OLF1:', PART = 160, MAX_GROUPS = 8, MAX_PARTS = 10;
  function codec() { if (!root.OptiCodec) throw Error('File codec unavailable.'); return root.OptiCodec; }
  function split(frame) {
    const original = codec().parse(frame);
    if (!/^[\x20-\x7e]+$/.test(frame)) throw Error('Invalid parent frame.');
    const total = Math.ceil(frame.length / PART);
    if (total > MAX_PARTS) throw Error('Parent frame is too large.');
    return Array.from({length:total}, (_, index) => PREFIX + JSON.stringify({v:1,id:original.id,f:original.i,p:index,t:total,d:frame.slice(index * PART, (index + 1) * PART)}));
  }
  function parse(text) {
    if (typeof text !== 'string' || !text.startsWith(PREFIX) || text.length > 500) throw Error('Invalid fragment.');
    let value; try { value = JSON.parse(text.slice(PREFIX.length)); } catch { throw Error('Invalid fragment.'); }
    if (!value || value.v !== 1 || typeof value.id !== 'string' || !/^[0-9a-f]{24}$/.test(value.id) || !Number.isInteger(value.f) || value.f < 0 || value.f >= Math.ceil(codec().MAX_BYTES / 480) || !Number.isInteger(value.t) || value.t < 1 || value.t > MAX_PARTS || !Number.isInteger(value.p) || value.p < 0 || value.p >= value.t || typeof value.d !== 'string' || !/^[\x20-\x7e]+$/.test(value.d) || value.d.length > PART || (value.p < value.t - 1 && value.d.length !== PART)) throw Error('Invalid fragment metadata.');
    return value;
  }
  function createCollector() {
    const groups = new Map();
    function accept(text) {
      const f = parse(text), key = f.id + ':' + f.f;
      let group = groups.get(key);
      if (!group) { if (groups.size >= MAX_GROUPS) throw Error('Too many incomplete split frames.'); group = {total:f.t,parts:new Map()}; groups.set(key,group); }
      if (group.total !== f.t) throw Error('Conflicting fragment metadata.');
      if (group.parts.has(f.p) && group.parts.get(f.p) !== f.d) throw Error('Conflicting fragment.');
      const duplicate = group.parts.has(f.p); group.parts.set(f.p, f.d);
      const base = {id:f.id, index:f.f, received:group.parts.size, total:group.total, duplicate};
      if (group.parts.size !== group.total) return base;
      const frame = Array.from({length:group.total}, (_, i) => group.parts.get(i)).join('');
      try { const parent = codec().parse(frame); if (parent.id !== f.id || parent.i !== f.f) throw Error('Fragment parent mismatch.'); }
      catch (error) { groups.delete(key); throw error; }
      groups.delete(key); return {...base, frame};
    }
    return {
      accept,
      pending: () => groups.size,
      clear: () => groups.clear(),
      clearFile: id => { for (const key of groups.keys()) if (key.startsWith(id + ':')) groups.delete(key); },
      clearFrame: (id, index) => groups.delete(id + ':' + index),
    };
  }
  const api = {PREFIX, split, parse, createCollector};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OptiFragments = api;
})(globalThis);
