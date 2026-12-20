const {test} = require('node:test');
const assert = require('node:assert/strict');
const modem = require('../acoustic-modem.js');
const snapshot = require('../acoustic-snapshot.js');
const id = '0123456789abcdef01234567';
test('synthetic audio carries session-associated snapshots at common sample rates', () => {
  for (const rate of [44100, 48000]) {
    const original = snapshot.encode({id,total:137,sequence:42,missing:[1,7,70,137]});
    const samples = modem.encode(original, rate);
    const result = modem.decode(samples, rate);
    assert.deepEqual(result, original);
    assert.deepEqual(snapshot.decode(result,id,137).missing, [1,7,70,137]);
    assert.ok(samples.length / rate < 14);
  }
});
test('silence and truncated audio are rejected', () => {
  assert.throws(() => modem.decode(new Float32Array(48000), 48000));
  const audio = modem.encode(Uint8Array.of(1,2,3), 48000);
  assert.throws(() => modem.decode(audio.subarray(0, audio.length - 1920), 48000));
});
test('synthetic snapshots survive modest deterministic noise and CRC rejects changed bits', () => {
  const rate = 48000;
  const original = snapshot.encode({id,total:20,sequence:4,missing:[3,7,12,16,19]});
  const samples = modem.encode(original, rate);
  let seed = 1234567;
  for (let i = 0; i < samples.length; i++) { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; samples[i] += ((seed / 0xffffffff) - 0.5) * 0.1; }
  assert.deepEqual(modem.decode(samples,rate),original);
  const changed = original.slice(); changed[16] ^= 1;
  assert.throws(() => snapshot.decode(modem.decode(modem.encode(changed,rate),rate),id,20));
});
test('streaming decoder finds a message after an arbitrary silence offset and chunk boundaries', () => {
  for (const rate of [44100,48000]) {
    const payload = snapshot.encode({id,total:20,sequence:9,missing:[2,5,20]});
    const audio = modem.encode(payload,rate), prefix = new Float32Array(Math.round(rate * 0.127));
    const samples = new Float32Array(prefix.length + audio.length); samples.set(audio,prefix.length);
    const found = [];
    const decoder = modem.createStream(rate, bytes => { try { found.push(snapshot.decode(bytes,id,20)); } catch {} });
    for (let i=0; i<samples.length; i+=4096) decoder.push(samples.subarray(i,i+4096));
    assert.ok(found.some(x => x.sequence === 9 && x.missing.join(',') === '2,5,20'));
  }
});
test('streamed snapshots update the queue while invalid and stale feedback cannot', () => {
  const rate = 48000, queue = snapshot.createQueue(id,20), accepted = [];
  const decoder = modem.createStream(rate, bytes => { try { accepted.push(queue.accept(bytes)); } catch {} });
  const first = snapshot.encode({id,total:20,sequence:8,missing:[3,7,12,16,19]});
  const newer = snapshot.encode({id,total:20,sequence:9,missing:[7,19]});
  const corrupted = first.slice(); corrupted[16] ^= 1;
  for (const payload of [first, newer, first, corrupted]) {
    const sound = modem.encode(payload,rate);
    const gap = new Float32Array(rate / 5);
    decoder.push(gap);
    for (let i=0; i<sound.length; i+=4096) decoder.push(sound.subarray(i,i+4096));
  }
  assert.deepEqual(queue.list(),[7,19]);
  assert.ok(accepted.includes(true));
  assert.ok(accepted.includes(false));
});
test('structured completion is bound to the exact session and frame count', () => {
  const message = snapshot.encodeComplete(id,20);
  assert.equal(snapshot.isComplete(message,id,20), true);
  assert.equal(snapshot.isComplete(message,'aaaaaaaaaaaaaaaaaaaaaaaa',20), false);
  assert.equal(snapshot.isComplete(message,id,19), false);
  message[14] ^= 1;
  assert.equal(snapshot.isComplete(message,id,20), false);
});
test('completion can follow an interrupted snapshot after a silent gap', () => {
  const rate=48000, found=[];
  const decoder=modem.createStream(rate, bytes => { if (snapshot.isComplete(bytes,id,20)) found.push(bytes); });
  const message=snapshot.encode({id,total:20,sequence:1,missing:[3,7,12]});
  const interrupted=modem.encode(message,rate).subarray(0, rate * 2);
  const completion=modem.encode(snapshot.encodeComplete(id,20),rate);
  for (const audio of [interrupted,new Float32Array(rate * 0.4),completion,new Float32Array(rate * 0.1)]) {
    for (let i=0; i<audio.length; i+=4096) decoder.push(audio.subarray(i,i+4096));
  }
  assert.ok(found.length > 0);
});
test('streaming audio supports an extended 274-frame snapshot', () => {
  const rate=48000, payload=snapshot.encode({id,total:274,sequence:65535,missing:[1,256,274],polled:true});
  const sound=modem.encode(payload,rate), found=[];
  const decoder=modem.createStream(rate, bytes=>{try { found.push(snapshot.decode(bytes,id,274,true)); } catch {}});
  for(let i=0;i<sound.length;i+=4096) decoder.push(sound.subarray(i,i+4096));
  assert.ok(found.some(result=>result.sequence===65535 && result.missing.join(',')==='1,256,274'));
  assert.ok(Math.abs(sound.length/rate-18.56)<0.01);
});
