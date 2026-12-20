const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('transfer modes switch workspaces without discarding either state', () => {
  function element() { return {hidden:false, attributes:{}, listeners:{}, textContent:'', addEventListener(name, fn) { this.listeners[name] = fn; }, setAttribute(name, value) { this.attributes[name] = value; }}; }
  const ids = Object.fromEntries(['mode-send', 'mode-receive', 'send-workspace', 'receive-workspace'].map(id => [id, element()]));
  const label = element();
  const calls = [];
  ids['receive-workspace'].hidden = true;
  const window = {OptiSenderActivity:{pause:()=>calls.push('pause')}, OptiReceiverActivity:{stop:()=>calls.push('stop')}};
  const document = {getElementById: id => ids[id], querySelector: () => label};
  vm.runInNewContext(fs.readFileSync('ui.js', 'utf8'), {window, document});
  ids['mode-receive'].listeners.click();
  assert.equal(ids['send-workspace'].hidden, true);
  assert.equal(ids['receive-workspace'].hidden, false);
  assert.equal(ids['mode-receive'].attributes['aria-pressed'], 'true');
  assert.equal(label.textContent, '02 / 02');
  window.OptiUI.selectMode('send');
  assert.equal(ids['send-workspace'].hidden, false);
  assert.equal(ids['receive-workspace'].hidden, true);
  assert.equal(ids['mode-send'].attributes['aria-pressed'], 'true');
  assert.equal(label.textContent, '01 / 02');
  assert.deepEqual(calls, ['pause', 'stop']);
});
