const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('photo picker and bundled decoder work without BarcodeDetector', async () => {
  const elements = {};
  for (const id of ['start', 'image', 'video', 'camera-area', 'status', 'result', 'decoded', 'support', 'stop', 'capture', 'import', 'video-file', 'import-video', 'cancel-video', 'video-progress']) {
    elements[id] = { hidden: false, disabled: false, textContent: '', events: {}, addEventListener(type, fn) { this.events[type] = fn; }, click() { this.clicked = true; } };
  }
  const context = {
    document: { getElementById: id => elements[id], createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({data: new Uint8ClampedArray(16)}) }) }) },
    window: { addEventListener() {} }, navigator: {},
    createImageBitmap: async () => ({ width: 2, height: 2, close() {} }),
    jsQR: () => ({data: 'synthetic test'}), Uint8ClampedArray, clearTimeout, setTimeout,
  };
  vm.runInNewContext(fs.readFileSync('app.js', 'utf8'), context);
  assert.equal(elements.start.disabled, false);
  elements.import.events.click();
  assert.equal(elements.image.clicked, true);
  elements.image.files = [{type: 'image/png', size: 100}];
  await elements.image.events.change();
  assert.equal(elements.decoded.textContent, 'synthetic test');
  assert.equal(elements.result.hidden, false);
});

test('camera scans repeatedly and stopping releases the stream and timer', async () => {
  const elements = {};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) {
    elements[id] = {hidden:false, disabled:false, textContent:'', events:{}, addEventListener(type,fn){this.events[type]=fn;}};
  }
  elements.video.videoWidth = 2; elements.video.videoHeight = 2; elements.video.play = async () => {};
  let scheduled, stopped = false, scans = 0, ended;
  const context = {
    document: {getElementById:id => elements[id], createElement:() => ({getContext:() => ({drawImage(){}, getImageData:() => ({data:new Uint8ClampedArray(16)})})})},
    window: {addEventListener(){}}, navigator: {mediaDevices:{getUserMedia:async () => ({getTracks:() => [{stop(){stopped=true;}, addEventListener(type, callback){if (type === 'ended') ended = callback;}}]})}},
    jsQR: () => { scans++; return null; }, Uint8ClampedArray,
    setTimeout: callback => {scheduled=callback; return 1;}, clearTimeout: () => {scheduled=undefined;},
  };
  vm.runInNewContext(fs.readFileSync('app.js','utf8'), context);
  await elements.start.events.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(scans, 1); assert.equal(typeof scheduled, 'function');
  await scheduled(); assert.equal(scans, 2);
  elements.stop.events.click(); assert.equal(stopped, true); assert.equal(scheduled, undefined);
  await elements.start.events.click();
  await new Promise(resolve => setImmediate(resolve));
  ended();
  assert.equal(scheduled, undefined);
  assert.match(elements.status.textContent, /stopped unexpectedly/);
});

test('camera permission failure remains actionable and allows retry', async () => {
  const elements = {};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) elements[id] = {hidden:false, disabled:false, textContent:'', events:{}, addEventListener(type,fn){this.events[type]=fn;}};
  const context = {document:{getElementById:id=>elements[id]}, window:{addEventListener(){}}, navigator:{mediaDevices:{getUserMedia:async()=>{throw Error('denied');}}}, jsQR:()=>null, clearTimeout, setTimeout};
  vm.runInNewContext(fs.readFileSync('app.js','utf8'),context);
  await elements.start.events.click();
  assert.match(elements.status.textContent,/failed or was denied/);
  assert.equal(elements.start.disabled,false);
});

test('reports actual video callbacks and accepted, duplicate and rejected observations', async () => {
  const elements = {};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) elements[id] = {hidden:false, disabled:false, textContent:'', events:{}, addEventListener(type,fn){this.events[type]=fn;}};
  let diag, frameCallback, timer, cancelled, outcome = 'unique';
  elements['camera-area'].append = child => {diag=child;};
  Object.assign(elements.video, {videoWidth:2, videoHeight:2, play:async()=>{}, requestVideoFrameCallback:fn=>{frameCallback=fn; return 7;}, cancelVideoFrameCallback:id=>{cancelled=id;}});
  const context = {
    document:{getElementById:id=>elements[id],createElement:type=>type==='p'?{textContent:''}:{getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(16)})})}},
    window:{addEventListener(){},OptiTransfer:{receive:async()=>({outcome})}},
    navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}},
    jsQR:()=>({data:'OL2:fixture'}), Uint8ClampedArray,
    setTimeout:fn=>{timer=fn; return 1;}, clearTimeout:()=>{timer=undefined;},
  };
  vm.runInNewContext(fs.readFileSync('app.js','utf8'),context);
  await elements.start.events.click(); await new Promise(resolve=>setImmediate(resolve));
  frameCallback(); outcome='duplicate'; await timer(); outcome='rejected'; await timer();
  assert.match(diag.textContent,/video frames: 1/);
  assert.match(diag.textContent,/new: 1 · duplicates: 1 · rejected: 1/);
  elements.stop.events.click(); assert.equal(cancelled,7);
});

test('local video import feeds valid frames to the existing receiver and restores controls', async () => {
  const elements = {};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) elements[id] = {hidden:false,disabled:false,textContent:'',value:'',events:{},addEventListener(type,fn){this.events[type]=fn;}};
  let accepted = 0;
  const window = {addEventListener(){},OptiTransfer:{receive:async()=>{accepted++;return {outcome:'unique'};}},OptiVideoReader:{analyze:async(_file,{decode,onProgress})=>{await decode({data:new Uint8ClampedArray(16),width:2,height:2});onProgress({processed:1,total:1});return {processed:1};}}};
  const context = {document:{getElementById:id=>elements[id]},window,navigator:{},jsQR:()=>({data:'OL2:synthetic'}),Uint8ClampedArray,AbortController,clearTimeout,setTimeout};
  vm.runInNewContext(fs.readFileSync('app.js','utf8'),context);
  elements['video-file'].files=[{size:4,type:'video/mp4'}];
  await elements['video-file'].events.change();
  assert.equal(accepted,1);
  assert.match(elements['video-progress'].textContent,/1 new codes/);
  assert.equal(window.OptiUpdate.videoProcessing,false);
  assert.equal(elements['import-video'].disabled,false);
  assert.equal(elements['cancel-video'].hidden,true);
});

test('late decode from a stopped camera cannot block or overwrite a restarted scan', async () => {
  const elements={};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) elements[id]={hidden:false,disabled:false,textContent:'',events:{},addEventListener(type,fn){this.events[type]=fn;}};
  Object.assign(elements.video,{videoWidth:2,videoHeight:2,play:async()=>{}});
  let finishOld, calls=0; const seen=[];
  class BarcodeDetector { static async getSupportedFormats(){return ['qr_code'];} detect(){calls++; if(calls===1)return new Promise(resolve=>{finishOld=resolve;}); return Promise.resolve([{rawValue:'OL2:new'}]);} }
  const context={document:{getElementById:id=>elements[id]},window:{BarcodeDetector,addEventListener(){},OptiTransfer:{receive:async value=>{seen.push(value);return {outcome:'unique'};}}}, BarcodeDetector,navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}},jsQR:()=>null,setTimeout:()=>1,clearTimeout(){}};
  vm.runInNewContext(fs.readFileSync('app.js','utf8'),context);
  await new Promise(resolve=>setImmediate(resolve));
  await elements.start.events.click(); await new Promise(resolve=>setImmediate(resolve));
  elements.stop.events.click();
  await elements.start.events.click(); await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(seen,['OL2:new']);
  finishOld([{rawValue:'OL2:stale'}]); await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(seen,['OL2:new']);
});

test('routes completion QR to transfer acknowledgement rather than displaying it as text', async () => {
  const elements = {};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) elements[id] = {hidden:false,disabled:false,textContent:'',events:{},addEventListener(type,fn){this.events[type]=fn;},click(){}};
  const text='OLC1:0123456789abcdef01234567'; let observed;
  const context={document:{getElementById:id=>elements[id],createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(16)})})})},window:{addEventListener(){},OptiTransfer:{acknowledge:value=>{observed=value;}}},navigator:{},createImageBitmap:async()=>({width:2,height:2,close(){}}),jsQR:()=>({data:text}),Uint8ClampedArray,clearTimeout,setTimeout};
  vm.runInNewContext(fs.readFileSync('app.js','utf8'),context);
  elements.image.files=[{type:'image/png',size:100}]; await elements.image.events.change();
  assert.equal(observed,text); assert.equal(elements.decoded.textContent,'');
});
test('routes sender polling QR to the feedback handler', async () => {
  const elements={};
  for (const id of ['start','image','video','camera-area','status','result','decoded','support','stop','capture','import','video-file','import-video','cancel-video','video-progress']) elements[id]={hidden:false,disabled:false,textContent:'',events:{},addEventListener(type,fn){this.events[type]=fn;},click(){}};
  const text='OLQ1:0123456789abcdef01234567:1:20'; let observed;
  const context={document:{getElementById:id=>elements[id],createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(16)})})})},window:{addEventListener(){},OptiTransfer:{query:value=>{observed=value;}}},navigator:{},createImageBitmap:async()=>({width:2,height:2,close(){}}),jsQR:()=>({data:text}),Uint8ClampedArray,clearTimeout,setTimeout};
  vm.runInNewContext(fs.readFileSync('app.js','utf8'),context);
  elements.image.files=[{type:'image/png',size:100}]; await elements.image.events.change();
  assert.equal(observed,text);
});
