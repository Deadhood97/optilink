const {test}=require('node:test'); const assert=require('node:assert/strict');
global.crypto=require('node:crypto').webcrypto;
const codec=require('../file-codec.js'), fragments=require('../fragment-codec.js');
const qrcode=require('../vendor/qrcode-generator.js');
function modules(text){const qr=qrcode(0,'M');qr.addData(text,'Byte');qr.make();return qr.getModuleCount();}
test('split frames reassemble out of order and preserve verified original data',async()=>{
 const original=Uint8Array.from({length:480},(_,i)=>i%256), [frame]=await codec.createFrames(original,'synthetic');
 const parts=fragments.split(frame), collector=fragments.createCollector(); assert.ok(parts.length>1); assert.ok(parts.every(x=>x.length<frame.length));
 assert.ok(parts.every(x=>modules(x)<modules(frame)), 'full-sized parent produces less-dense QR repair codes');
 const last=collector.accept(parts.at(-1)); assert.equal(collector.accept(parts.at(-1)).duplicate,true); assert.equal(last.frame,undefined);
 let result; for(const part of parts.slice(0,-1).reverse()) result=collector.accept(part);
 assert.equal(result.frame,frame); const receiver=codec.createReceiver(), file=await receiver.accept(result.frame); assert.equal(file.state,'Verified'); assert.deepEqual(receiver.download(file.id),original);
});
test('clearing partial groups preserves other groups and update safety', async()=>{
 const [a]=await codec.createFrames(new Uint8Array(480),'a'), [b]=await codec.createFrames(new Uint8Array(480),'b');
 const collector=fragments.createCollector(), partA=fragments.split(a)[0], partB=fragments.split(b)[0];
 collector.accept(partA); collector.accept(partB); assert.equal(collector.pending(),2);
 collector.clearFile(codec.parse(a).id); assert.equal(collector.pending(),1);
 collector.clearFrame(codec.parse(b).id,0); assert.equal(collector.pending(),0);
});
test('rejects corrupt and conflicting fragments without accepting a parent',async()=>{
 const [frame]=await codec.createFrames(new Uint8Array(480),'test'), parts=fragments.split(frame), collector=fragments.createCollector(); collector.accept(parts[0]);
 const value=JSON.parse(parts[0].slice(5)); value.d='x'.repeat(160); assert.throws(()=>collector.accept('OLF1:'+JSON.stringify(value)),/Conflicting/);
 assert.throws(()=>collector.accept('OLF1:{'),/Invalid/);
 const mismatch=fragments.createCollector(); let error; for(const part of parts) { const p=JSON.parse(part.slice(5)); p.id='f'.repeat(24); try { mismatch.accept('OLF1:'+JSON.stringify(p)); } catch(e) { error=e; } } assert.match(error.message,/mismatch/);
});
test('reassembled but corrupted parent still fails full-file verification', async()=>{
 const [frame]=await codec.createFrames(new Uint8Array(480).fill(7),'test');
 const value=JSON.parse(frame.slice(4)); value.d=Buffer.alloc(480,8).toString('base64');
 const parts=fragments.split('OL2:'+JSON.stringify(value)), collector=fragments.createCollector();
 let result; for(const part of parts) result=collector.accept(part);
 const receiver=codec.createReceiver();
 await assert.rejects(receiver.accept(result.frame),/verification failed/);
 const [file]=receiver.list(); assert.equal(file.state,'Failed');
 assert.throws(()=>receiver.download(file.id),/not verified/);
});
test('split repair supports a frame near the new 128 KiB limit', async () => {
  const frames=await codec.createFrames(new Uint8Array(131072),'large.bin');
  const pieces=fragments.split(frames.at(-1));
  const collector=fragments.createCollector(); let result;
  for (const piece of pieces) result=collector.accept(piece);
  assert.equal(result.frame,frames.at(-1));
});
