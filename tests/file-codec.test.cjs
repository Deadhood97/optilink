const {test} = require('node:test');
const assert = require('node:assert/strict');
global.crypto = require('node:crypto').webcrypto;
const codec = require('../file-codec.js');
const qrcode = require('../vendor/qrcode-generator.js');
const jsQR = require('../vendor/jsQR.js');

test('reconstructs exact bytes out of order, deduplicates and protects verified data', async () => {
  for (const size of [0, 250, 4096, 10240]) {
    const original = Uint8Array.from({length:size}, (_, i) => (i * 73 + 19) % 256);
    const frames = await codec.createFrames(original, '../fixture.bin');
    const receiver = codec.createReceiver();
    const first = await receiver.accept(frames.at(-1));
    assert.equal((await receiver.accept(frames.at(-1))).received, first.received);
    if (frames.length > 1) assert.throws(() => receiver.download(first.id), /not verified/);
    for (const frame of frames.slice(0, -1).reverse()) await receiver.accept(frame);
    const file = receiver.list()[0]; assert.equal(file.state, 'Verified');
    assert.deepEqual(receiver.download(file.id), original);
    const copy = receiver.download(file.id); copy.fill(0);
    assert.deepEqual(receiver.download(file.id), original);
  }
});

test('rejects malformed, conflicting, corrupt and oversized data', async () => {
  const frames = await codec.createFrames(new Uint8Array(1000).fill(7), 'test.bin');
  const receiver = codec.createReceiver(); const first = await receiver.accept(frames[0]);
  await assert.rejects(receiver.accept('OL2:{'), /Invalid/);
  const modified = JSON.parse(frames[0].slice(4)); modified.d = Buffer.alloc(480, 8).toString('base64');
  await assert.rejects(receiver.accept('OL2:' + JSON.stringify(modified)), /Conflicting/);
  const changed = JSON.parse(frames[1].slice(4)); changed.d = Buffer.alloc(480, 9).toString('base64');
  await receiver.accept('OL2:' + JSON.stringify(changed));
  await assert.rejects(receiver.accept(frames[2]), /verification failed/);
  assert.equal(receiver.list()[0].state, 'Failed');
  assert.throws(() => receiver.download(first.id), /not verified/);
  await assert.rejects(codec.createFrames(new Uint8Array(131073), 'large.bin'), /128 KiB/);
});

test('reports missing code numbers as frames arrive out of order', async () => {
  const frames = await codec.createFrames(new Uint8Array(1000), 'fixture.bin');
  const receiver = codec.createReceiver();
  assert.deepEqual((await receiver.accept(frames[2])).missing, [1, 2]);
  assert.deepEqual((await receiver.accept(frames[0])).missing, [2]);
  assert.deepEqual((await receiver.accept(frames[1])).missing, []);
});

test('repair requests identify a file and reject invalid frame numbers', async () => {
  const [frame] = await codec.createFrames(new Uint8Array(1000), 'fixture.bin');
  const id = codec.parse(frame).id;
  assert.deepEqual(codec.parseRepair(codec.createRepair(id, 2)), {id, index:2});
  assert.throws(() => codec.createRepair(id, 0), /Invalid/);
  assert.throws(() => codec.parseRepair('OLR1:' + id + ':999'), /Invalid/);
  assert.throws(() => codec.parseRepair('OLR1:unknown:2'), /Invalid/);
});

test('a file frame survives the bundled QR encoder and decoder', async () => {
  const [frame] = await codec.createFrames(new Uint8Array(480).fill(42), 'fixture.bin');
  const qr = qrcode(0, 'M'); qr.addData(frame, 'Byte'); qr.make();
  const scale = 5, margin = 4, count = qr.getModuleCount(), size = (count + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4); pixels.fill(255);
  for (let y=0; y<count; y++) for (let x=0; x<count; x++) if (qr.isDark(y,x)) for (let dy=0; dy<scale; dy++) for (let dx=0; dx<scale; dx++) {
    const i = (((y+margin)*scale+dy)*size+(x+margin)*scale+dx)*4; pixels[i]=pixels[i+1]=pixels[i+2]=0;
  }
  assert.equal(jsQR(pixels,size,size)?.data, frame);
});

test('sender filenames remain valid after normalization and truncation', async () => {
  for (const name of ['a'.repeat(79) + ' trailing', ' . ', '名'.repeat(82), '...']) {
    const [frame] = await codec.createFrames(new Uint8Array([1]), name);
    const receiver = codec.createReceiver();
    assert.equal((await receiver.accept(frame)).state, 'Verified');
  }
});

test('rejects non-string identity and digest metadata', async () => {
  const [text] = await codec.createFrames(new Uint8Array([1]), 'a');
  for (const field of ['id', 'h']) {
    const frame = JSON.parse(text.slice(4)); frame[field] = [frame[field]];
    assert.throws(() => codec.parse('OL2:' + JSON.stringify(frame)), /metadata/);
  }
});
test('completion acknowledgement requires a well-formed session id', () => {
  const id = '0123456789abcdef01234567';
  assert.equal(codec.parseCompletionAck(codec.createCompletionAck(id)),id);
  assert.throws(() => codec.createCompletionAck('bad'));
  assert.throws(() => codec.parseCompletionAck('OLC1:' + id + ':extra'));
});
test('reconstructs and verifies the full 128 KiB limit', async () => {
  const bytes=Uint8Array.from({length:131072},(_,i)=>(i*31+7)&255);
  const frames=await codec.createFrames(bytes,'128k.bin');
  assert.equal(frames.length,274); assert.equal(codec.parse(frames.at(-1)).i,273);
  const receiver=codec.createReceiver();
  for (const frame of frames.slice().reverse()) await receiver.accept(frame);
  const file=receiver.list()[0]; assert.equal(file.state,'Verified');
  assert.deepEqual(receiver.download(file.id),bytes);
  assert.equal(codec.parseRepair(codec.createRepair(file.id,274)).index,274);
  assert.equal(codec.parseQuery(codec.createQuery(file.id,3,274)).total,274);
});
