const {test} = require('node:test');
const assert = require('node:assert/strict');
const {encode, decode, createQueue} = require('../acoustic-snapshot.js');
const id = '0123456789abcdef01234567';
const snapshot = (sequence, missing, total=20) => encode({id, total, sequence, missing});
test('round trips bounded missing bitmap and full transfer identity', () => {
  const bytes = snapshot(42, [1, 3, 20]);
  assert.equal(bytes.length, 21);
  assert.deepEqual(decode(bytes, id, 20), {id, total:20, sequence:42, missing:[1,3,20]});
  assert.equal(snapshot(0, [1,137], 137).length, 36);
});
test('rejects corrupt, wrong-session and malformed feedback', () => {
  const bytes = snapshot(1, [2,8]); bytes[16] ^= 1;
  assert.throws(() => decode(bytes,id,20));
  assert.throws(() => decode(snapshot(1,[2]), 'aaaaaaaaaaaaaaaaaaaaaaaa', 20));
  assert.throws(() => decode(snapshot(1,[2]), id, 19));
  assert.throws(() => snapshot(1,[]));
  assert.throws(() => snapshot(1,[2,2]));
});
test('latest snapshot replaces queue and rejects duplicate and stale messages', () => {
  const q = createQueue(id, 20);
  assert.equal(q.list().length, 20);
  assert.equal(q.accept(snapshot(65535,[3,7,12,16,19])), true);
  assert.deepEqual(q.list(), [3,7,12,16,19]);
  assert.equal(q.accept(snapshot(0,[7,19])), true);
  assert.equal(q.accept(snapshot(65535,[3,7,12,16,19])), false);
  assert.equal(q.accept(snapshot(0,[3])), false);
  assert.deepEqual(q.list(), [7,19]);
});
test('extended feedback supports 274 frames while retaining legacy framing', () => {
  const extended=snapshot(42,[1,255,256,274],274);
  assert.equal(extended[0],0x31); assert.equal(extended.length,54);
  assert.deepEqual(decode(extended,id,274).missing,[1,255,256,274]);
  const polled=encode({id,total:274,sequence:3,missing:[256,274],polled:true});
  assert.equal(polled[0],0x22); assert.deepEqual(decode(polled,id,274,true).missing,[256,274]);
  assert.throws(()=>decode(polled,id,274));
  const completion=require('../acoustic-snapshot.js').encodeComplete(id,274);
  assert.equal(completion.length,17); assert.equal(completion[0],0x13);
  assert.equal(require('../acoustic-snapshot.js').isComplete(completion,id,274),true);
  assert.equal(require('../acoustic-snapshot.js').isComplete(completion,id,273),false);
  assert.equal(snapshot(1,[1],137)[0],0x11);
});
test('extended polled snapshots reject corruption, other sessions and replay', () => {
  const bytes=encode({id,total:274,sequence:9,missing:[2,274],polled:true}), queue=createQueue(id,274);
  const corrupted=bytes.slice(); corrupted[20]^=1;
  assert.throws(()=>decode(corrupted,id,274,true));
  assert.throws(()=>decode(bytes,'aaaaaaaaaaaaaaaaaaaaaaaa',274,true));
  assert.equal(queue.accept(bytes,true),true); assert.equal(queue.accept(bytes,true),false);
  assert.deepEqual(queue.list(),[2,274]);
});
