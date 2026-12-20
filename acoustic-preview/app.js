const $ = (id) => document.getElementById(id);
const start = $('start');
const image = $('image');
const video = $('video');
const cameraArea = $('camera-area');
const status = $('status');
let detector;
let stream;
let generation = 0;
let busyGeneration = null;
let scanTimer;
let scanCanvas;
let videoFrameHandle;
function emptyStats() { return {frames:0, checks:0, attempts:0, recognized:0, unique:0, duplicate:0, rejected:0, lastMs:0, lastRecognition:0, lastUnique:0}; }
let stats = emptyStats();
const diagnostics = cameraArea.append ? document.createElement('p') : null;
if (diagnostics) cameraArea.append(diagnostics);
function showDiagnostics() {
  if (!diagnostics) return;
  const ago = stats.lastRecognition ? Math.round((Date.now() - stats.lastRecognition) / 1000) + 's ago' : 'none yet';
  const progress = stats.lastUnique ? Math.round((Date.now() - stats.lastUnique) / 1000) + 's ago' : 'none yet';
  const frames = video.requestVideoFrameCallback ? `video frames: ${stats.frames}` : `video checks: ${stats.checks} (frame counts unavailable)`;
  diagnostics.textContent = `Camera: ${stream ? 'active' : 'stopped'} · ${frames} · decode attempts: ${stats.attempts} · codes recognized: ${stats.recognized} · new: ${stats.unique} · duplicates: ${stats.duplicate} · rejected: ${stats.rejected} · last decode: ${stats.lastMs} ms · last recognition: ${ago} · last new code: ${progress}`;
}
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;

function say(message) { status.textContent = message; }
function stopCamera() {
  generation++;
  clearTimeout(scanTimer);
  if (videoFrameHandle !== undefined) video.cancelVideoFrameCallback?.(videoFrameHandle);
  videoFrameHandle = undefined;
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = undefined;
  showDiagnostics();
  video.srcObject = null;
  cameraArea.hidden = true;
  start.disabled = !detector && typeof jsQR !== 'function';
}
function fail(message) { say(message); }
async function decode(source, automatic = false) {
  if (!detector && typeof jsQR !== 'function') return fail('QR decoding is unavailable in this browser.');
  if (busyGeneration === generation) { if (!automatic) fail('A scan is in progress. Please try again.'); return; }
  const owner = generation;
  busyGeneration = owner;
  const started = Date.now();
  stats.attempts++;
  const captureGeneration = generation;
  if (!automatic) { $('result').hidden = true; say('Looking for a QR code…'); }
  try {
    let codes = [];
    if (detector) {
      try { codes = await detector.detect(source); } catch { /* Try the bundled decoder. */ }
    }
    if (captureGeneration !== generation) return;
    if (!codes.length && typeof jsQR === 'function') {
      const sourceWidth = source.videoWidth || source.width;
      const sourceHeight = source.videoHeight || source.height;
      if (!sourceWidth || !sourceHeight || sourceWidth * sourceHeight > MAX_PIXELS) return fail('Image is too large or unavailable; choose one under 16 megapixels.');
      const scale = automatic ? Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight)) : 1;
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      const canvas = scanCanvas || (scanCanvas = document.createElement('canvas'));
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', {willReadFrequently: true});
      context.drawImage(source, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const code = jsQR(pixels.data, width, height);
      if (code) codes = [{rawValue: code.data}];
    }
    if (source === video && captureGeneration !== generation) return;
    if (window.OptiTransfer && codes.length && codes[0].rawValue.startsWith('OLQ1:')) {
      window.OptiTransfer.query(codes[0].rawValue);
      return;
    }
    if (window.OptiTransfer && codes.length && codes[0].rawValue.startsWith('OLC1:')) {
      window.OptiTransfer.acknowledge(codes[0].rawValue);
      return;
    }
    if (window.OptiTransfer && codes.length && codes[0].rawValue.startsWith('OLR1:')) {
      window.OptiTransfer.repair(codes[0].rawValue);
      return;
    }
    if (!codes.length) { if (!automatic) fail('No QR code found. Adjust the image or try another capture.'); return; }
    stats.recognized++;
    stats.lastRecognition = Date.now();
    if (window.OptiTransfer && (codes[0].rawValue.startsWith('OL2:') || codes[0].rawValue.startsWith('OLF1:'))) {
      const result = codes[0].rawValue.startsWith('OLF1:')
        ? await window.OptiTransfer.receiveFragment(codes[0].rawValue)
        : await window.OptiTransfer.receive(codes[0].rawValue);
      if (captureGeneration === generation) {
        if (result?.outcome === 'unique') { stats.unique++; stats.lastUnique = Date.now(); }
        else if (result?.outcome === 'duplicate') stats.duplicate++;
        else if (result?.outcome === 'rejected') stats.rejected++;
      }
      return;
    }
    $('decoded').textContent = codes[0].rawValue.slice(0, 10000);
    $('result').hidden = false;
    say(codes.length > 1 ? 'Multiple codes found; showing the first.' : 'QR code decoded on this device.');
  } catch {
    if (!automatic) fail('Could not read this image. Try a clearer image or another capture.');
  } finally {
    if (busyGeneration === owner) busyGeneration = null;
    if (owner === generation) { stats.lastMs = Date.now() - started; showDiagnostics(); }
  }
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
    stats = emptyStats();
    showDiagnostics();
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
      if (video.requestVideoFrameCallback) {
        const observeFrame = () => {
          if (request !== generation) return;
          stats.frames++;
          videoFrameHandle = video.requestVideoFrameCallback(observeFrame);
        };
        videoFrameHandle = video.requestVideoFrameCallback(observeFrame);
      }
      const scan = async () => {
        if (request !== generation) return;
        try {
          if (video.videoWidth && video.videoHeight) stats.checks++;
          showDiagnostics();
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
let videoImportController;
const videoInput = $('video-file');
const importVideo = $('import-video');
const cancelVideo = $('cancel-video');
const videoProgress = $('video-progress');
importVideo.addEventListener('click', () => videoInput.click());
cancelVideo.addEventListener('click', () => videoImportController?.abort());
videoInput.addEventListener('change', async () => {
  const file = videoInput.files?.[0];
  videoInput.value = '';
  if (!file || videoImportController) return;
  if (!window.OptiVideoReader || typeof jsQR !== 'function') {
    videoProgress.textContent = 'Video analysis is unavailable in this browser.';
    return;
  }
  stopCamera();
  const controller = new AbortController();
  videoImportController = controller;
  window.OptiUpdate = window.OptiUpdate || {};
  window.OptiUpdate.videoProcessing = true;
  importVideo.disabled = true; $('import').disabled = true; start.disabled = true; cancelVideo.hidden = false;
  let recognized = 0, unique = 0;
  videoProgress.textContent = 'Preparing video for local analysis…';
  try {
    const result = await window.OptiVideoReader.analyze(file, {
      signal: controller.signal,
      decode: async pixels => {
        if (controller.signal.aborted) return;
        const code = jsQR(pixels.data, pixels.width, pixels.height);
        if (!code?.data || !window.OptiTransfer || !(code.data.startsWith('OL2:') || code.data.startsWith('OLF1:'))) return;
        recognized++;
        const result = code.data.startsWith('OLF1:')
          ? await window.OptiTransfer.receiveFragment(code.data)
          : await window.OptiTransfer.receive(code.data);
        if (result.outcome === 'unique') unique++;
      },
      onProgress: ({processed, total}) => {
        videoProgress.textContent = `Analyzed ${processed}/${total} video samples · ${recognized} QR reads · ${unique} new codes.`;
      },
    });
    videoProgress.textContent = `Analyzed ${result.processed} video samples · ${recognized} QR reads · ${unique} new codes. Check Received files for progress.`;
  } catch (error) {
    videoProgress.textContent = error.name === 'AbortError' ? 'Video analysis cancelled. Received codes remain available.' : (error.message || 'Could not analyze this video.');
  } finally {
    videoImportController = undefined;
    window.OptiUpdate.videoProcessing = false;
    importVideo.disabled = false; $('import').disabled = false;
    start.disabled = !detector && typeof jsQR !== 'function';
    cancelVideo.hidden = true;
  }
});
window.OptiReceiverActivity = {stop: () => { videoImportController?.abort(); stopCamera(); }};
window.addEventListener('pagehide', () => { videoImportController?.abort(); stopCamera(); });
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
