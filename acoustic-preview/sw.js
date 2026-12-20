/* Change this version whenever any application asset changes. */
const CACHE = 'optilink-acoustic-preview-v11';
const ASSETS = ['index.html', 'styles.css', 'app.js', 'generator.js', 'file-codec.js', 'fragment-codec.js', 'experimental-audio/classifier.js', 'acoustic-adapter.js', 'acoustic-modem.js', 'feedback-controller.js', 'adaptive-controller.js', 'acoustic-snapshot.js', 'transfer-log.js', 'transfer.js', 'offline.js', 'ui.js', 'experimental-video/video-reader.js', 'vendor/jsQR.js', 'vendor/qrcode-generator.js'];
const urls = ASSETS.map(path => new URL(path, self.registration.scope).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(urls)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('optilink-acoustic-preview-') && name !== CACHE).map(name => caches.delete(name)));
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  let key = url.href;
  if (event.request.mode === 'navigate' && (url.href === self.registration.scope || url.href === new URL('index.html', self.registration.scope).href)) key = urls[0];
  if (!urls.includes(key)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(key)) || fetch(event.request)));
});
self.addEventListener('message', event => {
  if (event.data !== 'CHECK_OFFLINE' || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      const entries = await Promise.all(urls.map(url => cache.match(url)));
      event.ports[0].postMessage({ ready: entries.every(Boolean), version: CACHE });
    } catch { event.ports[0].postMessage({ ready: false }); }
  })());
});
