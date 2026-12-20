const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('preview log persists bounded events and clears', () => {
  let saved; const nodes = {};
  for (const id of ['diagnostics-log','clear-diagnostics','copy-diagnostics','diagnostics-status']) nodes[id] = {textContent:'', addEventListener(name, fn) { this[name] = fn; }};
  const context = {window:{}, document:{getElementById:id => nodes[id]}, localStorage:{getItem:() => saved, setItem:(key,value) => {saved=value;}, removeItem:() => {saved=undefined;}}, Date, JSON, navigator:{}};
  vm.runInNewContext(fs.readFileSync('acoustic-preview/transfer-log.js','utf8'), context);
  for (let i=0; i<610; i++) context.window.OptiLog.record('frame_displayed',{frame:i});
  assert.equal(JSON.parse(saved).length, 600);
  assert.equal(JSON.parse(saved).at(-1).frame,609);
  nodes['clear-diagnostics'].click();
  assert.equal(saved,undefined);
  assert.equal(nodes['diagnostics-log'].textContent,'');
});
