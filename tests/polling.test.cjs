const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
global.crypto = require('node:crypto').webcrypto;
const OptiCodec = require('../file-codec.js');
const OptiFragments = require('../fragment-codec.js');
const OptiSnapshot = require('../acoustic-snapshot.js');
const OptiFeedback = require('../feedback-controller.js');
const OptiAdaptive = require('../adaptive-controller.js');
function harness() {
  function node() { return {hidden:false,value:'',textContent:'',children:[],events:{},dataset:{},addEventListener(t,f){this.events[t]=f},append(...x){this.children.push(...x)},prepend(...x){this.children.unshift(...x)},replaceChildren(){this.children=[]},setAttribute(){},getContext(){return {fillRect(){}}}}; }
  const ids=['prepare-file','clear-sender','file-canvas','frame-controls','frame-options','send-file','send-status','frame-speed','qr-density','jump-frame','previous-frame','next-frame','toggle-play','go-frame','file-list','empty-workspace','camera-area','stop','status','sender-frame-map','frame-picker-toggle','split-frame','split-area','split-canvas','split-status','split-play','split-prev','split-next','split-close','fragment-status','clear-fragments','acoustic-listen','acoustic-listen-stop','acoustic-send-status','acoustic-speak','acoustic-speak-stop','acoustic-receive-status','sender-live-sound','sender-filter-summary','sender-filter-grid','receiver-progress','receiver-progress-label'];
  const el=Object.fromEntries(ids.map(x=>[x,node()])); el['frame-speed'].value='800'; el['qr-density'].value='M';
  let qr, tick, timeout, audioOptions, sent=[], now=100000;
  const audio={create(options){if(options) audioOptions=options; return {listen:async()=>true,enableSpeaker:async()=>{},isBusy:()=>false,send(){return true},sendBytes(bytes){sent.push(bytes);return true},stopTransmission(){},stop(){}}}};
  const window={addEventListener(){},OptiFragments,OptiSnapshot,OptiFeedback,OptiAdaptive:{create:options=>OptiAdaptive.create({...options,smallFrameLimit:1})},OptiAcoustic:audio};
  const context={window,OptiCodec,document:{getElementById:id=>el[id],createElement:node},qrcode:()=>({addData(v){qr=v},make(){},getModuleCount:()=>1,isDark:()=>false}),Uint8Array,Blob,URL,confirm:()=>true,Date:{now:()=>now},setInterval:fn=>{tick=fn;return 1},clearInterval(){},setTimeout:fn=>{timeout=fn;return 2},clearTimeout(){}};
  vm.runInNewContext(fs.readFileSync('transfer.js','utf8'),context);
  return {el,window,readQr:()=>qr,tick:()=>tick(),timeout:()=>timeout(),sent,options:()=>audioOptions,advance:ms=>{now+=ms}};
}
test('poll asks once per pass and applies only the active matching response', async () => {
  const sender=harness(), receiver=harness();
  sender.el['send-file'].files=[{size:500,name:'fixture',arrayBuffer:async()=>new Uint8Array(500).buffer}];
  await sender.el['prepare-file'].events.click(); const first=sender.readQr(), id=OptiCodec.parse(first).id;
  await sender.el['acoustic-listen'].events.click();
  await receiver.el['acoustic-speak'].events.click();
  await receiver.window.OptiTransfer.receive(first);
  sender.tick(); assert.match(sender.readQr(),/^OL2:/);
  sender.advance(800); sender.tick();
  const query=sender.readQr(); assert.match(query,/^OLQ1:/);
  assert.equal(receiver.window.OptiTransfer.query(query),true);
  assert.equal(receiver.window.OptiTransfer.query(query),false);
  assert.equal(receiver.sent.length,1);
  sender.advance(8000); sender.tick(); assert.equal(sender.readQr(),query, 'control QR stays visible while sound is in flight');
  const response=receiver.sent[0], parsed=OptiSnapshot.decode(response,id,2,true);
  assert.deepEqual(parsed.missing,[2]);
  const legacy=OptiSnapshot.encode({id,total:2,sequence:parsed.sequence,missing:[2]});
  assert.equal(sender.window.OptiTransfer.acceptPolledSnapshot(legacy),false);
  assert.equal(sender.window.OptiTransfer.acceptPolledSnapshot(response),true);
  sender.options().onMessage(response); // Duplicate response does not change the accepted queue.
  assert.match(receiver.el['receiver-progress-label'].textContent,/1 of 2/);
  assert.equal(sender.window.OptiTransfer.acceptPolledSnapshot(response),false);
  assert.equal(OptiCodec.parse(sender.readQr()).i,1);
  sender.tick(); assert.equal(OptiCodec.parse(sender.readQr()).i,1);
});
test('late and mismatched polled responses do not change the queue', async () => {
  const sender=harness(); sender.el['send-file'].files=[{size:500,name:'fixture',arrayBuffer:async()=>new Uint8Array(500).buffer}];
  await sender.el['prepare-file'].events.click(); const id=OptiCodec.parse(sender.readQr()).id;
  await sender.el['acoustic-listen'].events.click(); sender.tick(); sender.advance(800); sender.tick();
  const q=OptiCodec.parseQuery(sender.readQr());
  assert.equal(sender.window.OptiTransfer.acceptPolledSnapshot(OptiSnapshot.encode({id,total:2,sequence:q.round+1,missing:[2],polled:true})),false);
  sender.advance(30000);
  assert.equal(sender.window.OptiTransfer.acceptPolledSnapshot(OptiSnapshot.encode({id,total:2,sequence:q.round,missing:[2],polled:true})),false);
});
test('receiver rejects a query for another session or wrong frame count', async () => {
  const receiver=harness(); await receiver.el['acoustic-speak'].events.click();
  const frames=await OptiCodec.createFrames(new Uint8Array(500),'fixture');
  await receiver.window.OptiTransfer.receive(frames[0]);
  const id=OptiCodec.parse(frames[0]).id;
  assert.equal(receiver.window.OptiTransfer.query(OptiCodec.createQuery('aaaaaaaaaaaaaaaaaaaaaaaa',4,2)),false);
  assert.equal(receiver.window.OptiTransfer.query(OptiCodec.createQuery(id,4,3)),false);
  assert.equal(receiver.sent.length,0);
});
test('query codec rejects malformed rounds and frame counts', () => {
  const id='0123456789abcdef01234567';
  assert.deepEqual(OptiCodec.parseQuery(OptiCodec.createQuery(id,65535,137)),{id,round:65535,total:137});
  assert.throws(()=>OptiCodec.parseQuery(`OLQ1:${id}:65536:20`));
  assert.throws(()=>OptiCodec.parseQuery(`OLQ1:${id}:01:20`));
  assert.throws(()=>OptiCodec.createQuery(id,1,275));
});
test('a timed-out request is retried after backoff without waiting for the next full pass', async () => {
  const sender=harness();
  sender.el['send-file'].files=[{size:46080,name:'fixture',arrayBuffer:async()=>new Uint8Array(46080).buffer}];
  await sender.el['prepare-file'].events.click(); await sender.el['acoustic-listen'].events.click();
  for (let i=0;i<95;i++) { sender.advance(800); sender.tick(); }
  sender.advance(800); sender.tick(); const first=OptiCodec.parseQuery(sender.readQr());
  sender.advance(14880); sender.timeout(); assert.match(sender.readQr(),/^OL2:/);
  sender.advance(10000); sender.tick(); const next=OptiCodec.parseQuery(sender.readQr());
  assert.equal(next.round,first.round+1);
});
test('accepted feedback updates the visual filter without claiming current receiver state', async () => {
  const sender=harness(), receiver=harness();
  sender.el['send-file'].files=[{size:500,name:'fixture',arrayBuffer:async()=>new Uint8Array(500).buffer}];
  await sender.el['prepare-file'].events.click(); const first=sender.readQr();
  await sender.el['acoustic-listen'].events.click(); await receiver.el['acoustic-speak'].events.click();
  await receiver.window.OptiTransfer.receive(first);
  sender.tick(); sender.advance(800); sender.tick();
  assert.equal(receiver.window.OptiTransfer.query(sender.readQr()),true);
  sender.options().onMessage(receiver.sent[0]);
  assert.match(sender.el['sender-filter-summary'].textContent,/1 of 2 frames are queued/);
  assert.match(sender.el['sender-filter-summary'].textContent,/may have scanned more/);
  assert.deepEqual(sender.el['sender-filter-grid'].children.map(x=>x.className),['filter-cell excluded','filter-cell queued']);
  assert.match(sender.el['sender-live-sound'].textContent,/accepted/);
  sender.options().onMessage(receiver.sent[0]);
  assert.match(sender.el['sender-live-sound'].textContent,/Duplicate of the last valid report/);
});
