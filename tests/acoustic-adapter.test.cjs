const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('stopping during microphone permission releases the eventual stream', async () => {
  let resolvePermission, stopped = 0, closed = 0;
  class AudioContext { async resume() {} async close() { closed++; } }
  const ctx = {AudioContext, navigator:{mediaDevices:{getUserMedia:() => new Promise(resolve => {resolvePermission = resolve;})}}, setInterval, clearInterval, Date, Promise};
  vm.runInNewContext(fs.readFileSync('acoustic-adapter.js', 'utf8'), ctx);
  const adapter = ctx.OptiAcoustic.create();
  const pending = adapter.listen();
  await new Promise(resolve => setImmediate(resolve));
  adapter.stop();
  resolvePermission({getTracks:() => [{stop:() => stopped++}]});
  assert.equal(await pending, false);
  assert.equal(stopped, 1);
  assert.equal(closed, 1);
});
test('structured audio playback is bounded and stops when disabled', async () => {
  let stopped = 0, started = 0, duration;
  class AudioContext {
    constructor() { this.state='running'; this.sampleRate=48000; this.destination={}; }
    async resume() {} async close() {}
    createBuffer(channels, length, rate) { duration=length/rate; return {copyToChannel(){}}; }
    createBufferSource() { return {connect(){},disconnect(){},start(){started++;},stop(){stopped++;}}; }
  }
  const ctx = {AudioContext, AudioSignals:{signals:{}}, OptiModem:{encode:() => new Float32Array(48000)}, setInterval, clearInterval, Date, Promise};
  vm.runInNewContext(fs.readFileSync('acoustic-adapter.js','utf8'),ctx);
  const adapter = ctx.OptiAcoustic.create(); await adapter.enableSpeaker();
  assert.equal(adapter.sendBytes(Uint8Array.of(1)),true);
  assert.equal(adapter.sendBytes(Uint8Array.of(1)),false);
  assert.equal(started,1); assert.equal(duration,1);
  adapter.stopTransmission(); assert.equal(stopped,1);
  assert.equal(adapter.sendBytes(Uint8Array.of(1)),true);
  adapter.stop(); assert.equal(stopped,2);
});
