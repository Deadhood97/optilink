const qrForm = document.getElementById('qr-form');
const qrText = document.getElementById('qr-text');
const qrStatus = document.getElementById('qr-status');
const qrCanvas = document.getElementById('qr-canvas');
qrForm.addEventListener('submit', (event) => {
  event.preventDefault();
  qrCanvas.hidden = true;
  const value = qrText.value;
  if (!value || value.length > 200 || !/^[\x20-\x7e]+$/.test(value)) {
    qrStatus.textContent = 'Enter 1–200 printable English characters for this test.';
    return;
  }
  if (typeof qrcode !== 'function') {
    qrStatus.textContent = 'QR generator could not be loaded. Check the application files and reload.';
    return;
  }
  try {
    const code = qrcode(0, 'M');
    code.addData(value, 'Byte');
    code.make();
    const count = code.getModuleCount();
    const scale = Math.max(1, Math.floor(400 / (count + 8)));
    qrCanvas.width = qrCanvas.height = (count + 8) * scale;
    const ctx = qrCanvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, qrCanvas.width, qrCanvas.height);
    ctx.fillStyle = '#000';
    for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
      if (code.isDark(row, col)) ctx.fillRect((col + 4) * scale, (row + 4) * scale, scale, scale);
    }
    qrCanvas.hidden = false;
    qrStatus.textContent = 'QR code ready. Capture it on the other device.';
  } catch {
    qrStatus.textContent = 'Could not generate this QR code. Try shorter test text.';
  }
});
