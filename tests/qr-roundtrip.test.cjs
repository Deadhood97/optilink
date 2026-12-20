const { test } = require('node:test');
const assert = require('node:assert/strict');
const qrcode = require('../vendor/qrcode-generator.js');
const jsQR = require('../vendor/jsQR.js');

test('bundled encoder and decoder round-trip a synthetic QR image', () => {
  const source = 'OptiLink synthetic M0 test 0123456789';
  const qr = qrcode(0, 'M');
  qr.addData(source, 'Byte');
  qr.make();
  const scale = 6, margin = 4, modules = qr.getModuleCount();
  const size = (modules + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4);
  pixels.fill(255);
  for (let y = 0; y < modules; y++) for (let x = 0; x < modules; x++) {
    if (!qr.isDark(y, x)) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + margin) * scale + dy) * size + (x + margin) * scale + dx) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
    }
  }
  assert.equal(jsQR(pixels, size, size)?.data, source);
});
