const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
global.crypto = require('node:crypto').webcrypto;
const OptiCodec = require('../file-codec.js');
const OptiFragments = require('../fragment-codec.js');
const OptiSnapshot = require('../acoustic-snapshot.js');

test('update guard tracks sender preparation and received work until cleared', async () => {
  function node() { return {hidden:false, value:'', textContent:'', children:[], events:{}, dataset:{}, attributes:{}, style:{setProperty(){}},
    addEventListener(type, fn) {this.events[type]=fn;},
    append(...items) {this.children.push(...items);}, prepend(...items) {this.children.unshift(...items);},
    replaceChildren() {this.children=[];}, setAttribute(key,value){this.attributes[key]=value;}, click(){this.events.click?.();},
    getContext() {return {fillRect(){}};}
  }; }
  const ids = ['prepare-file','clear-sender','file-canvas','frame-controls','frame-options','send-file','send-status','frame-speed','qr-density','qr-count','qr-grid','extra-qr','jump-frame','previous-frame','next-frame','toggle-play','go-frame','file-list','empty-workspace','camera-area','stop','status','sender-frame-map','frame-picker-toggle','split-frame','split-area','split-canvas','split-status','split-play','split-prev','split-next','split-close','fragment-status','clear-fragments'];
  const elements = Object.fromEntries(ids.map(id=>[id,node()]));
  elements['frame-speed'].value='800'; elements['qr-density'].value='M'; elements['qr-count'].value='1'; elements['camera-area'].hidden=true;
  const window={addEventListener(){},OptiFragments,OptiSnapshot};
  let playbackTick;
  let lastQr;
  const context = {window, OptiCodec, document:{getElementById:id=>elements[id], createElement:node},
    qrcode:()=>({addData(value){lastQr=value;},make(){},getModuleCount:()=>1,isDark:()=>false}),
    Uint8Array, Blob, URL, confirm:()=>true, setInterval:fn=>{playbackTick=fn; return 1;}, clearInterval(){}, clearTimeout(){}, setTimeout};
  vm.runInNewContext(fs.readFileSync('transfer.js','utf8'),context);
  assert.equal(window.OptiUpdate.hasUnsavedWork(),false);
  elements['send-file'].files=[{size:500,name:'example.txt',arrayBuffer:async()=>new Uint8Array(500).buffer}];
  await elements['prepare-file'].events.click();
  assert.equal(window.OptiUpdate.hasUnsavedWork(),true);
  assert.equal(elements['sender-frame-map'].children.length,2);
  assert.equal(elements['sender-frame-map'].hidden,true);
  const original = lastQr;
  elements['send-file'].files=[{size:131073,name:'large.bin'}];
  await elements['prepare-file'].events.click();
  assert.equal(lastQr, original);
  assert.equal(elements['sender-frame-map'].children.length, 2);
  elements['send-file'].files=[{size:1,name:'bad.bin',arrayBuffer:async()=>{throw Error('read failed');}}];
  await elements['prepare-file'].events.click();
  assert.match(elements['send-status'].textContent, /read failed/);
  assert.equal(elements['sender-frame-map'].children.length, 2);
  elements['frame-picker-toggle'].click();
  assert.equal(elements['sender-frame-map'].hidden,false);
  assert.equal(elements['frame-picker-toggle'].attributes['aria-expanded'],'true');
  elements['sender-frame-map'].children[1].click();
  assert.match(elements['send-status'].textContent,/QR code 2 of 2/);
  assert.equal(elements['jump-frame'].value,'2');
  assert.equal(elements['sender-frame-map'].hidden,true);
  assert.equal(elements['frame-picker-toggle'].attributes['aria-expanded'],'false');
  assert.equal(elements['sender-frame-map'].children[1].attributes['aria-pressed'],'true');
  const activeId = OptiCodec.parse(original).id;
  assert.equal(window.OptiTransfer.acceptSnapshot(OptiSnapshot.encode({id:activeId,total:2,sequence:1,missing:[1]})), true);
  elements['toggle-play'].click();
  playbackTick();
  assert.match(elements['send-status'].textContent,/QR code 1 of 2/);
  playbackTick();
  assert.match(elements['send-status'].textContent,/QR code 1 of 2/);
  assert.equal(window.OptiTransfer.acceptSnapshot(OptiSnapshot.encode({id:'aaaaaaaaaaaaaaaaaaaaaaaa',total:2,sequence:2,missing:[2]})), false);
  elements['split-frame'].click();
  assert.equal(elements['file-canvas'].hidden,true);
  assert.equal(elements['split-area'].hidden,false);
  assert.match(elements['split-status'].textContent,/Smaller code 1 of/);
  assert.match(lastQr,/^OLF1:/);
  elements['split-close'].click();
  assert.equal(elements['split-area'].hidden,true);
  assert.equal(elements['file-canvas'].hidden,false);
  elements['clear-sender'].events.click();
  assert.equal(window.OptiUpdate.hasUnsavedWork(),false);
  const frames=await OptiCodec.createFrames(new Uint8Array(500),'fixture.bin');
  assert.equal((await window.OptiTransfer.receive(frames[0])).outcome,'unique');
  let row=elements['file-list'].children[0], map=row.children.find(child=>child.className==='frame-map');
  assert.equal(map.children[0].attributes['aria-label'],'Frame 1: received');
  assert.equal(map.children[1].attributes['aria-label'],'Frame 2: missing; select to request');
  map.children[1].click();
  assert.equal(OptiCodec.parseRepair(lastQr).index,2);
  row=elements['file-list'].children[0];
  row.children.find(child=>child.className==='secondary frame-filter').click();
  map=elements['file-list'].children[0].children.find(child=>child.className==='frame-map');
  assert.equal(map.children.length,1);
  assert.equal(map.children[0].textContent,'2');
  assert.equal((await window.OptiTransfer.receive(frames[0])).outcome,'duplicate');
  assert.equal(window.OptiUpdate.hasUnsavedWork(),true);
  const pieces=OptiFragments.split(frames[1]);
  assert.equal((await window.OptiTransfer.receiveFragment(pieces[0])).outcome,'unique');
  assert.equal(elements['clear-fragments'].hidden,false);
  assert.match(elements['fragment-status'].textContent,/Frame 2: received 1 of/);
  assert.equal((await window.OptiTransfer.receiveFragment(pieces[0])).outcome,'duplicate');
  for (const piece of pieces.slice(1)) await window.OptiTransfer.receiveFragment(piece);
  assert.match(elements['status'].textContent,/File verified/);
  assert.equal(elements['clear-fragments'].hidden,true);
  assert.equal((await window.OptiTransfer.receiveFragment(pieces[0])).outcome,'duplicate');
  assert.equal(elements['clear-fragments'].hidden,true);
  assert.equal(window.OptiUpdate.hasUnsavedWork(),true, 'verified but undownloaded work stays protected');
  row=elements['file-list'].children[0]; const actions=row.children.at(-1);
  const clear=actions.children.find(button=>button.textContent==='Clear'); clear.click();
  assert.equal(window.OptiUpdate.hasUnsavedWork(),false);
});
test('completion acknowledgment requires the active verified file and stops receiver audio', async () => {
  function node() { return {hidden:false, value:'', textContent:'', children:[], events:{}, dataset:{}, addEventListener(type,fn){this.events[type]=fn;}, append(...x){this.children.push(...x);}, prepend(...x){this.children.unshift(...x);}, replaceChildren(){this.children=[];}, setAttribute(){}, getContext(){return {fillRect(){}};}}; }
  const ids = ['prepare-file','clear-sender','file-canvas','frame-controls','frame-options','send-file','send-status','frame-speed','qr-density','jump-frame','previous-frame','next-frame','toggle-play','go-frame','file-list','empty-workspace','camera-area','stop','status','sender-frame-map','frame-picker-toggle','split-frame','split-area','split-canvas','split-status','split-play','split-prev','split-next','split-close','fragment-status','clear-fragments','acoustic-listen','acoustic-listen-stop','acoustic-send-status','acoustic-speak','acoustic-speak-stop','acoustic-receive-status','sender-filter-grid','sender-filter-summary','sender-filter-legend'];
  const elements=Object.fromEntries(ids.map(id=>[id,node()])); elements['frame-speed'].value='800'; elements['qr-density'].value='M';
  let senderOptions, audioStops=0, lastQr, audioInstances=0;
  const OptiAcoustic={create(options){ audioInstances++; if(options) senderOptions=options; return {listen:async()=>true,enableSpeaker:async()=>{},isBusy:()=>false,send(){},sendBytes(){},stopTransmission(){},stop(){audioStops++;}}; }};
  const window={addEventListener(){},OptiFragments,OptiSnapshot,OptiAcoustic};
  const context={window,OptiCodec,document:{getElementById:id=>elements[id],createElement:node},qrcode:()=>({addData(value){lastQr=value;},make(){},getModuleCount:()=>1,isDark:()=>false}),Uint8Array,Blob,URL,confirm:()=>true,setInterval:()=>1,clearInterval(){},clearTimeout(){},setTimeout};
  vm.runInNewContext(fs.readFileSync('transfer.js','utf8'),context);
  elements['send-file'].files=[{size:1,name:'x',arrayBuffer:async()=>new Uint8Array([7]).buffer}];
  await elements['prepare-file'].events.click();
  const frame=lastQr, id=OptiCodec.parse(frame).id;
  await elements['acoustic-listen'].events.click();
  senderOptions.onMessage(OptiSnapshot.encodeComplete(id,1));
  assert.equal(lastQr,OptiCodec.createCompletionAck(id));
  assert.match(elements['sender-filter-summary'].textContent,/Completion signal received.*check the receiver/);
  assert.equal(elements['sender-filter-grid'].children.length,1);
  assert.equal(elements['sender-filter-grid'].children[0].className,'filter-cell excluded');
  assert.match(elements['sender-filter-legend'].textContent,/Check the receiver/);
  await elements['acoustic-speak'].events.click();
  assert.equal(window.OptiTransfer.acknowledge(OptiCodec.createCompletionAck(id)),false);
  await window.OptiTransfer.receive(frame);
  assert.equal(window.OptiTransfer.acknowledge(OptiCodec.createCompletionAck('aaaaaaaaaaaaaaaaaaaaaaaa')),false);
  assert.equal(window.OptiTransfer.acknowledge(OptiCodec.createCompletionAck(id)),true);
  assert.equal(audioStops,1);
  assert.match(elements['acoustic-receive-status'].textContent,/sound feedback stopped/);
});
