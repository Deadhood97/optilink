const $ = (id) => document.getElementById(id);
const start = $('start');
const image = $('image');
const video = $('video');
const cameraArea = $('camera-area');
const status = $('status');
let detector;
let stream;
let generation = 0;
let busy = false;
let scanTimer;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;

function say(message) { status.textContent = message; }
function stopCamera() {
  generation++;
  clearTimeout(scanTimer);
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
  cameraArea.hidden = true;
  start.disabled = !detector && typeof jsQR !== 'function';
}
function fail(message) { say(message); }
async function decode(source, automatic = false) {
  if (!detector && typeof jsQR !== 'function') return fail('QR decoding is unavailable in this browser.');
  if (busy) return;
  busy = true;
  const captureGeneration = generation;
  if (!automatic) { $('result').hidden = true; say('Looking for a QR code…'); }
  try {
    let codes = [];
    if (detector) {
      try { codes = await detector.detect(source); } catch { /* Try the bundled decoder. */ }
    }
    if (!codes.length && typeof jsQR === 'function') {
      const sourceWidth = source.videoWidth || source.width;
      const sourceHeight = source.videoHeight || source.height;
      if (!sourceWidth || !sourceHeight || sourceWidth * sourceHeight > MAX_PIXELS) return fail('Image is too large or unavailable; choose one under 16 megapixels.');
      const scale = automatic ? Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight)) : 1;
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', {willReadFrequently: true});
      context.drawImage(source, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const code = jsQR(pixels.data, width, height);
      if (code) codes = [{rawValue: code.data}];
    }
    if (source === video && captureGeneration !== generation) return;
    if (window.OptiTransfer && codes.length && codes[0].rawValue.startsWith('OLR1:')) {
      window.OptiTransfer.repair(codes[0].rawValue);
      return;
    }
    if (!codes.length) { if (!automatic) fail('No QR code found. Adjust the image or try another capture.'); return; }
    if (window.OptiTransfer && codes[0].rawValue.startsWith('OL2:')) {
      await window.OptiTransfer.receive(codes[0].rawValue);
      return;
    }
    $('decoded').textContent = codes[0].rawValue.slice(0, 10000);
    $('result').hidden = false;
    say(codes.length > 1 ? 'Multiple codes found; showing the first.' : 'QR code decoded on this device.');
  } catch {
    if (!automatic) fail('Could not read this image. Try a clearer image or another capture.');
  } finally { busy = false; }
}
start.addEventListener('click', async () => {
  if (!navigator.mediaDevices?.getUserMedia) return fail('Camera access is unavailable. Use HTTPS or localhost, or import a photo.');
  const request = ++generation;
  start.disabled = true;
  say('Requesting camera access…');
  try {
    const next = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if (request !== generation) { next.getTracks().forEach((track) => track.stop()); return; }
    stream = next;
    for (const track of stream.getTracks()) track.addEventListener?.('ended', () => {
      if (request !== generation) return;
      stopCamera();
      fail('The camera stopped unexpectedly. Select Use camera to resume; received codes are still here.');
    }, {once:true});
    video.srcObject = stream;
    cameraArea.hidden = false;
    await video.play();
    if (request === generation) {
      say('Scanning automatically. Point the camera at the QR codes.');
      const scan = async () => {
        if (request !== generation) return;
        try {
          if (video.videoWidth && video.videoHeight) await decode(video, true);
        } finally {
          if (request === generation) scanTimer = setTimeout(scan, 150);
        }
      };
      scan();
    }
  } catch {
    if (request !== generation) return;
    stopCamera();
    fail('Camera access failed or was denied. Check permission and secure-origin requirements, or import a photo.');
  }
});
$('stop').addEventListener('click', () => { stopCamera(); say('Camera stopped.'); });
$('capture').addEventListener('click', () => {
  if (!video.videoWidth || !video.videoHeight) return fail('Camera is not ready yet. Try again.');
  decode(video);
});
$('import').addEventListener('click', () => image.click());
image.addEventListener('change', async () => {
  stopCamera();
  const file = image.files?.[0];
  image.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > MAX_IMAGE_BYTES) return fail('Choose an image under 10 MiB.');
  try {
    const bitmap = await createImageBitmap(file);
    try {
      if (bitmap.width * bitmap.height > MAX_PIXELS) return fail('Image is too large; choose one under 16 megapixels.');
      await decode(bitmap);
    } finally { bitmap.close(); }
  } catch { fail('Could not open this image. Try a different photo.'); }
});
window.addEventListener('pagehide', stopCamera);
(async () => {
  try {
    if (!('BarcodeDetector' in window) || !(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) throw new Error('unsupported');
    detector = new BarcodeDetector({formats:['qr_code']});
    $('support').textContent = 'This browser reports native QR decoding support. Camera access still requires permission.';
    start.disabled = false;
  } catch {
    if (typeof jsQR === 'function') {
      $('support').textContent = 'Using the bundled QR decoder. Camera access still requires permission.';
      start.disabled = false;
    } else {
      $('support').textContent = 'QR decoding could not be loaded. Check that all application files are present and reload.';
      $('import').disabled = true;
    }
  }
})();
