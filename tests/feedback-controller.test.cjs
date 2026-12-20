const {test} = require('node:test');
const assert = require('node:assert/strict');
const {create} = require('../feedback-controller.js');
const receiving = {id:'a', state:'Receiving'};
test('repeats readiness, then bounded requests only after stalled progress', () => {
  const f = create();
  f.progress(receiving, 1000);
  assert.equal(f.observe(receiving, 1000, true), 'READY');
  assert.equal(f.observe(receiving, 11000, true), 'READY');
  assert.equal(f.observe(receiving, 13000, true), 'SEND_MORE');
  assert.equal(f.observe(receiving, 25000, true), 'SEND_MORE');
  assert.equal(f.observe(receiving, 37000, true), 'SEND_MORE');
  assert.equal(f.observe(receiving, 59000, true), null);
  f.progress(receiving, 60000);
  assert.equal(f.observe(receiving, 72000, true), 'SEND_MORE');
});
test('completion is bounded and only follows verified state; interruption resets', () => {
  const f = create(), verified = {id:'a', state:'Verified'};
  assert.equal(f.observe(receiving, 1000, true), 'READY');
  assert.equal(f.observe(verified, 2000, true), 'COMPLETE');
  assert.equal(f.observe(verified, 4000, true), null);
  assert.equal(f.observe(verified, 5000, true), 'COMPLETE');
  assert.equal(f.observe(verified, 8000, true), 'COMPLETE');
  assert.equal(f.observe(verified, 13000, true), null);
  assert.equal(f.observe(verified, 14000, false), null);
  assert.equal(f.observe({id:'a',state:'Failed'}, 15000, true), null);
});

test('a one-frame verified transfer prioritizes completion', () => {
  const f = create(), verified = {id:'a', state:'Verified'};
  f.progress(verified, 1000);
  assert.equal(f.observe(verified, 1000, true), 'COMPLETE');
});
