const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../adaptive-controller.js');
test('uses configurable frame-count strategy without assuming reception', () => {
  const small=create({total:5,smallFrameLimit:8,smallPasses:2});
  assert.equal(small.profile,'small');
  assert.equal(small.atBoundary(1000,true,false),false);
  assert.equal(small.atBoundary(2000,true,false),true);
  const large=create({total:9,smallFrameLimit:8});
  assert.equal(large.profile,'larger'); assert.equal(large.atBoundary(1000,true,false),true);
  assert.equal(large.atBoundary(2000,false,false),false);
  assert.equal(large.atBoundary(3000,true,true),false);
});
test('bounds backoff after missed feedback and resets it on a valid snapshot', () => {
  const c=create({total:20,minPollMs:1000,maxPollMs:4000});
  assert.equal(c.atBoundary(10000,true,false),true); c.queried(10000); c.timeout();
  assert.equal(c.atBoundary(11000,true,false),false);
  assert.equal(c.atBoundary(12000,true,false),true); c.queried(12000); c.timeout();
  assert.equal(c.atBoundary(15000,true,false),false);
  assert.equal(c.atBoundary(16000,true,false),true); c.queried(16000);
  assert.equal(c.snapshot([3,7]).repeated,false);
  assert.equal(c.atBoundary(17000,true,false),true);
  assert.equal(c.snapshot([7,9]).repeated,false);
  assert.equal(c.snapshot([9]).repeated,false);
  assert.equal(c.snapshot([9]).repeated,true);
  assert.equal(c.snapshot([2]).repeated,false);
});

test('shrinking from fourteen missing frames to two is progress, not a stall', () => {
  const c=create({total:20});
  assert.equal(c.snapshot(Array.from({length:14},(_,i)=>i+1)).repeated,false);
  assert.equal(c.snapshot([2,8]).repeated,false);
  assert.equal(c.snapshot([2,8]).repeated,true);
});
