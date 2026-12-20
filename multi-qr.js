(function (root) {
  'use strict';
  // Decode one camera image at a time. Regional search is bounded; results are
  // observations, not proof that every code in a photograph was detected.
  function decode(image, decoder, limit = 9) {
    if (!image || !Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1 || image.width * image.height > 16000000 || !image.data || image.data.length !== image.width * image.height * 4 || typeof decoder !== 'function' || !Number.isInteger(limit) || limit < 1 || limit > 9) throw Error('Invalid image or decoder.');
    const seen = new Set(), results = [];
    function scanRegion(left, top, width, height) {
      if (results.length >= limit || width < 21 || height < 21) return;
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) {
        const from = ((top + y) * image.width + left) * 4;
        pixels.set(image.data.subarray(from, from + width * 4), y * width * 4);
      }
      for (let attempt = 0; attempt < limit && results.length < limit; attempt++) {
        const code = decoder(pixels, width, height);
        if (!code || typeof code.data !== 'string' || !code.location) break;
        const corners = ['topLeftCorner', 'topRightCorner', 'bottomRightCorner', 'bottomLeftCorner'].map(key => code.location[key]);
        if (corners.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) break;
        const x0 = Math.max(0, Math.floor(Math.min(...corners.map(p => p.x)) - 2));
        const x1 = Math.min(width - 1, Math.ceil(Math.max(...corners.map(p => p.x)) + 2));
        const y0 = Math.max(0, Math.floor(Math.min(...corners.map(p => p.y)) - 2));
        const y1 = Math.min(height - 1, Math.ceil(Math.max(...corners.map(p => p.y)) + 2));
        if (x1 < x0 || y1 < y0) break;
        if (!seen.has(code.data)) { seen.add(code.data); results.push({rawValue: code.data}); }
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const i = (y * width + x) * 4;
          pixels[i] = pixels[i + 1] = pixels[i + 2] = pixels[i + 3] = 255;
        }
      }
    }
    scanRegion(0, 0, image.width, image.height);
    // Search overlapping regions matching the sender's possible grid shapes,
    // even if the full image initially produced only one code.
    if (limit > 1) {
      for (const [columns, rows] of [[2,1],[2,2],[3,2],[3,3]]) for (let row = 0; row < rows && results.length < limit; row++) for (let col = 0; col < columns && results.length < limit; col++) {
        const marginX = image.width * 0.08 / columns, marginY = image.height * 0.08 / rows;
        const left = Math.max(0, Math.floor(col * image.width / columns - marginX));
        const top = Math.max(0, Math.floor(row * image.height / rows - marginY));
        const right = Math.min(image.width, Math.ceil((col + 1) * image.width / columns + marginX));
        const bottom = Math.min(image.height, Math.ceil((row + 1) * image.height / rows + marginY));
        scanRegion(left, top, right - left, bottom - top);
      }
    }
    return results;
  }
  const api = {decode};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OptiMultiQR = api;
})(globalThis);
