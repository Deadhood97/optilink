const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('waiting update does not reload and warns when a transfer exists', async () => {
  const nodes = [];
  function element() { return {textContent:'', hidden:false, setAttribute(){}, addEventListener(name, fn){this[name]=fn;}, after(...items){nodes.push(...items);}}; }
  const status = element();
  const controller = {postMessage(_, ports){ports[0].reply({ready:true,version:'optilink-shell-v6'});}};
  const worker = {controller, register:async () => ({waiting:{}, addEventListener(){}}), ready:Promise.resolve(), addEventListener(){}};
  class MessageChannel { constructor(){ this.port1={close(){}}; this.port2={reply: data => this.port1.onmessage({data})}; } }
  const window = {isSecureContext:true, OptiUpdate:{hasUnsavedWork:()=>true}};
  vm.runInNewContext(fs.readFileSync('offline.js','utf8'), {window, navigator:{serviceWorker:worker}, document:{getElementById:()=>status,createElement:element},MessageChannel,setTimeout,clearTimeout});
  await new Promise(resolve => setImmediate(resolve));
  assert.match(nodes[0].textContent,/optilink-shell-v6/);
  assert.equal(nodes[2].hidden,false);
  nodes[2].click(); assert.match(nodes[1].textContent,/Finish or clear/);
  window.OptiUpdate.hasUnsavedWork=()=>false;
  nodes[2].click(); assert.match(nodes[1].textContent,/every OptiLink tab/);
});
