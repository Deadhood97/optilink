const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
  const listeners = {}, stored = new Map(), added = [];
  const scope = 'https://example.test/app/';
  const cache = { addAll: async urls => { for (const url of urls) { added.push(url); stored.set(url, {ok:true}); } }, match: async key => stored.get(key) };
  const context = { URL, self: {registration: {scope}, clients: {claim: async () => {}}, addEventListener: (type, fn) => {listeners[type] = fn;}}, caches: {open: async () => cache, keys: async () => [], delete: async () => {}}, fetch: async () => { throw Error('unexpected fetch'); } };
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), context);
  return {listeners, stored, added, scope};
}
async function install(s) { let task; s.listeners.install({waitUntil: p => {task = p;}}); await task; }
async function ready(s) { let task, response; s.listeners.message({data:'CHECK_OFFLINE', ports:[{postMessage: value => {response = value;}}], waitUntil: p => {task = p;}}); await task; return response.ready; }

test('install caches only explicit application assets and detects missing entries', async () => {
  const s = setup();
  await install(s);
  assert.deepEqual([...s.added].sort(), ['index.html','styles.css','app.js','generator.js','file-codec.js','fragment-codec.js','experimental-audio/classifier.js','acoustic-adapter.js','acoustic-modem.js','feedback-controller.js','adaptive-controller.js','acoustic-snapshot.js','transfer-log.js','transfer.js','offline.js','ui.js','experimental-video/video-reader.js','vendor/jsQR.js','vendor/qrcode-generator.js'].map(x => s.scope + x).sort());
  assert.equal(await ready(s), true);
  s.stored.delete(s.scope + 'vendor/jsQR.js');
  assert.equal(await ready(s), false);
});
test('payload and other requests are not intercepted', async () => {
  const s = setup(); await install(s);
  let intercepted = false;
  const respondWith = () => {intercepted = true;};
  s.listeners.fetch({request:{method:'POST',url:s.scope+'index.html'}, respondWith});
  s.listeners.fetch({request:{method:'GET',url:s.scope+'payload.bin',mode:'cors'}, respondWith});
  s.listeners.fetch({request:{method:'GET',url:'https://elsewhere.test/index.html',mode:'cors'}, respondWith});
  assert.equal(intercepted, false);
});
