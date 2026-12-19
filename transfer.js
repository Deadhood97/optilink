(() => {
  const $ = id => document.getElementById(id);
  const receiver = OptiCodec.createReceiver();
  let frames = [], current = 0, preparing = false, timer;
  function pause() { clearInterval(timer); timer = undefined; $('toggle-play').textContent = 'Play'; }
  function play() {
    if (frames.length < 2) return;
    pause(); $('toggle-play').textContent = 'Pause';
    timer = setInterval(() => { current = (current + 1) % frames.length; draw(); }, Number($('frame-speed').value));
  }
  function draw() {
    const canvas = $('file-canvas'), qr = qrcode(0, $('qr-density').value);
    qr.addData(frames[current], 'Byte'); qr.make();
    const count = qr.getModuleCount(), scale = Math.max(1, Math.floor(500 / (count + 8)));
    canvas.width = canvas.height = (count + 8) * scale;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#000';
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.isDark(y, x)) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    canvas.hidden = false; $('frame-controls').hidden = false; $('frame-options').hidden = false;
    $('jump-frame').max = frames.length;
    $('previous-frame').disabled = current === 0; $('next-frame').disabled = current === frames.length - 1;
    $('toggle-play').disabled = frames.length < 2;
    $('send-status').textContent = `QR code ${current + 1} of ${frames.length}. ${timer ? 'Playing in a loop.' : 'Paused.'}`;
  }
  $('prepare-file').addEventListener('click', async () => {
    if (preparing) return;
    pause(); frames = []; $('file-canvas').hidden = true; $('frame-controls').hidden = true; $('frame-options').hidden = true;
    const file = $('send-file').files?.[0];
    if (!file) { $('send-status').textContent = 'Choose a file first.'; return; }
    if (file.size > OptiCodec.MAX_BYTES) { $('send-status').textContent = 'Choose a file no larger than 64 KiB.'; return; }
    preparing = true; $('prepare-file').disabled = true; $('send-status').textContent = 'Preparing file locally…';
    try { frames = await OptiCodec.createFrames(new Uint8Array(await file.arrayBuffer()), file.name); current = 0; play(); draw(); }
    catch (error) { frames = []; $('send-status').textContent = error.message || 'Could not prepare this file.'; }
    finally { preparing = false; $('prepare-file').disabled = false; }
  });
  $('previous-frame').addEventListener('click', () => { pause(); if (current > 0) { current--; draw(); } });
  $('next-frame').addEventListener('click', () => { pause(); if (current < frames.length - 1) { current++; draw(); } });
  $('toggle-play').addEventListener('click', () => { if (timer) pause(); else play(); draw(); });
  $('frame-speed').addEventListener('change', () => { if (timer) play(); });
  $('qr-density').addEventListener('change', () => { if (frames.length) draw(); });
  $('go-frame').addEventListener('click', () => {
    const number = Number($('jump-frame').value);
    if (!Number.isInteger(number) || number < 1 || number > frames.length) { $('send-status').textContent = `Enter a code number between 1 and ${frames.length}.`; return; }
    pause(); current = number - 1; draw();
  });
  window.addEventListener('pagehide', pause);
  function render() {
    const list = $('file-list'); list.replaceChildren(); const files = receiver.list(); $('empty-workspace').hidden = files.length > 0;
    for (const file of files) {
      const row = document.createElement('div'); row.className = 'file-item';
      const title = document.createElement('strong'); title.textContent = file.name;
      const detail = document.createElement('p'); detail.textContent = `${file.size} bytes · ${file.received}/${file.total} codes · ${file.state}`;
      const actions = document.createElement('div'); actions.className = 'actions';
      if (file.state === 'Verified') {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Download';
        button.addEventListener('click', () => {
          const url = URL.createObjectURL(new Blob([receiver.download(file.id)], {type:'application/octet-stream'}));
          const link = document.createElement('a'); link.href = url; link.download = file.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }); actions.append(button);
      }
      const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'secondary'; clear.textContent = 'Clear';
      clear.addEventListener('click', () => { if (file.state === 'Receiving' && !confirm('Clear this unfinished file?')) return; receiver.clear(file.id); render(); });
      actions.append(clear); row.append(title, detail);
      if (file.state === 'Receiving' && file.missing.length) {
        const missing = document.createElement('p');
        missing.textContent = `Missing code numbers: ${file.missing.join(', ')}`;
        row.append(missing);
      }
      row.append(actions); list.append(row);
    }
  }
  window.OptiTransfer = {receive: async text => {
    try { const file = await receiver.accept(text); $('status').textContent = file.state === 'Verified' ? 'File verified. You can download it below.' : `Captured ${file.received} of ${file.total} codes for ${file.name}.`; }
    catch (error) { $('status').textContent = error.message || 'Could not accept this code.'; }
    render();
  }};
})();
