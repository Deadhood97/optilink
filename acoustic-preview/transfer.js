(() => {
  const $ = id => document.getElementById(id);
  const receiver = OptiCodec.createReceiver();
  const fragmentCollector = window.OptiFragments.createCollector();
  let frames = [], current = 0, preparing = false, timer, repairId, repairIndex;
  let splitFrames = [], splitIndex = 0, splitTimer, selectiveQueue, lastSelectiveAt, ackDisplayed = false, queryRound = 0, outstanding, queryTimer, queryVisible = false, lastQueryAt = 0, retryPending = false;
  const answeredQueries = new Set();
  let adaptive, lastReceiverId, lastLoggedQuery, lastAcceptedMessage;
  function stopSplit() { clearInterval(splitTimer); splitTimer = undefined; }
  function closeSplit() { stopSplit(); splitFrames = []; $('split-area').hidden = true; if (frames.length) $('file-canvas').hidden = false; }
  function drawSplit() {
    drawQR($('split-canvas'), splitFrames[splitIndex], 'M');
    $('split-status').textContent = `Smaller code ${splitIndex + 1} of ${splitFrames.length} for frame ${current + 1}. Scan every piece on the receiver.`;
    $('split-play').textContent = splitTimer ? 'Pause pieces' : 'Play pieces';
  }
  function playSplit() {
    stopSplit();
    if (splitFrames.length > 1) splitTimer = setInterval(() => { splitIndex = (splitIndex + 1) % splitFrames.length; drawSplit(); }, Number($('frame-speed').value));
    drawSplit();
  }
  function soundView(message) { const el = $('sender-live-sound'); if (el) el.textContent = message; }
  function filterView(missing, completed = false) {
    const legend = $('sender-filter-legend');
    if (legend) legend.textContent = completed ? 'Green: completion signal received. Check the receiver for verification.' : 'Gold: queued to display · Green: excluded by the latest report. A report reflects the receiver’s state when it was sent.';
    const grid = $('sender-filter-grid'), summary = $('sender-filter-summary');
    if (!grid || !summary) return;
    grid.replaceChildren();
    if (!frames.length) { summary.textContent = 'Waiting for a file.'; return; }
    if (!missing) { summary.textContent = `No current receiver report. All ${frames.length} frames are in the playback queue.`; return; }
    const selected = new Set(missing);
    summary.textContent = completed ? 'Completion signal received. Playback stopped; check the receiver for verification.' : `Latest receiver report: ${missing.length} of ${frames.length} frames are queued. The receiver may have scanned more since reporting.`;
    for (let i = 1; i <= frames.length; i++) {
      const cell = document.createElement('span'); const queued = selected.has(i);
      cell.className = `filter-cell ${queued ? 'queued' : 'excluded'}`; cell.textContent = String(i); cell.setAttribute('role','listitem');
      cell.setAttribute('aria-label', `Frame ${i}: ${queued ? 'in the playback queue' : 'excluded by the latest report'}`); grid.append(cell);
    }
  }
  function receiverView(file) {
    lastReceiverId = file.id;
    const bar = $('receiver-progress'), label = $('receiver-progress-label');
    if (!bar || !label) return;
    bar.max = file.total; bar.value = file.received;
    label.textContent = file.state === 'Verified' ? 'File verified and ready to download.' : `${file.received} of ${file.total} frames received. ${file.total - file.received} still needed.`;
  }
  // Basic tones carry no session ID. Accept them only while a prepared transfer is active.
  let listening = false, speaking = false, readySeen = false, announcedId, audioGeneration = 0, feedbackTimer;
  let snapshotSequence = 0, snapshotDirty = false, lastSnapshot = 0, initialReady = false, completionNotBefore = 0, completionWake;
  const feedback = window.OptiFeedback?.create();
  const senderAudio = window.OptiAcoustic?.create({onSignal: signal => {
    window.OptiLog?.record('sound_detected', {signal, listening, prepared: frames.length > 0, ready:readySeen});
    if (!listening || !frames.length || document.getElementById('send-workspace')?.hidden) return;
    soundView(`Last sound detected: ${signal}. Basic tones are advisory.`);
    if (signal === 'READY') { readySeen = true; $('acoustic-send-status').textContent = 'Receiver detected. Transferring.'; }
    if (signal === 'SEND_MORE' && readySeen && timer && !splitFrames.length && !outstanding && !queryVisible) {
      const speed = $('frame-speed');
      if (Number(speed.value) < 1500) { speed.value = '1500'; play(); }
      else if (Number(speed.value) < 3000) { speed.value = '3000'; play(); }
      $('acoustic-send-status').textContent = 'Receiver needs more data. Continuing transfer.';
    }
    // Unassociated completion tones are advisory and cannot stop playback.
  }, onMessage: bytes => {
    window.OptiLog?.record('structured_audio_decoded', {bytes:bytes.length});
    if (!listening || !frames.length || document.getElementById('send-workspace')?.hidden) return;
    const id = OptiCodec.parse(frames[0]).id;
    if (window.OptiSnapshot?.isComplete(bytes, id, frames.length)) {
      soundView('Received a completion message for this transfer.');
      if (!ackDisplayed) {
        pause(); closeSplit(); drawQR($('file-canvas'), OptiCodec.createCompletionAck(id), 'M');
        $('file-canvas').hidden = false; ackDisplayed = true; readySeen = false; filterView([], true); window.OptiLog?.record('completion_ack_displayed');
        $('send-status').textContent = 'Transfer complete. Keep this screen visible until the receiver stops sounding.';
        $('acoustic-send-status').textContent = 'Completion signal received. Confirm verification on the receiver.';
      }
    } else if (window.OptiTransfer?.acceptPolledSnapshot(bytes)) {
      window.OptiLog?.record('snapshot_accepted', {remaining:selectiveQueue.list().length, frames:selectiveQueue.list()}); lastAcceptedMessage = bytes.slice(); soundView('Received and accepted a missing-frame report.'); filterView(selectiveQueue.list());
      $('acoustic-send-status').textContent = 'Recovering missing data.';
    } else if (lastAcceptedMessage && bytes.length === lastAcceptedMessage.length && bytes.every((value, index) => value === lastAcceptedMessage[index])) {
      window.OptiLog?.record('snapshot_duplicate'); soundView('Duplicate of the last valid report. Keeping the current queue.');
    } else { window.OptiLog?.record('structured_feedback_rejected', {bytes:bytes.length}); soundView('Received audio that did not match the active request. Keeping the current queue.'); }
  }, onError: () => { stopSenderAudio(); $('acoustic-send-status').textContent = 'Microphone stopped. Optical transfer remains available.'; }});
  const receiverAudio = window.OptiAcoustic?.create();
  function stopSenderAudio() {
    if (listening) window.OptiLog?.record('microphone_stopped'); listening = false; readySeen = false; senderAudio?.stop(); soundView('Sound feedback is off.');
    if ($('acoustic-listen')) { $('acoustic-listen').hidden = false; $('acoustic-listen-stop').hidden = true; $('acoustic-send-status').textContent = 'Sound feedback is off.'; }
  }
  function stopReceiverAudio() {
    clearTimeout(completionWake); completionWake = undefined; answeredQueries.clear(); completionNotBefore = 0; speaking = false; announcedId = undefined; snapshotSequence = 0; snapshotDirty = false; lastSnapshot = 0; initialReady = false; audioGeneration++; clearInterval(feedbackTimer); feedbackTimer = undefined; feedback?.reset(); receiverAudio?.stop();
    if ($('acoustic-speak')) { $('acoustic-speak').hidden = false; $('acoustic-speak-stop').hidden = true; $('acoustic-receive-status').textContent = 'Sound feedback is off.'; }
  }
  $('acoustic-listen')?.addEventListener('click', async () => {
    $('acoustic-listen').disabled = true;
    try {
      const active = await senderAudio.listen();
      if (active) { window.OptiLog?.record('microphone_enabled'); listening = true; soundView('Listening for receiver feedback.'); $('acoustic-listen').hidden = true; $('acoustic-listen-stop').hidden = false; $('acoustic-send-status').textContent = 'Listening for receiver feedback.'; }
    } catch { window.OptiLog?.record('microphone_failed'); $('acoustic-send-status').textContent = 'Microphone unavailable or permission denied. Optical transfer remains available.'; }
    finally { $('acoustic-listen').disabled = false; }
  });
  $('acoustic-listen-stop')?.addEventListener('click', stopSenderAudio);
  $('acoustic-speak')?.addEventListener('click', async () => {
    const generation = audioGeneration;
    try {
      await receiverAudio.enableSpeaker();
      if (generation !== audioGeneration) return;
      speaking = true; feedbackTimer = setInterval(sendFeedback, 2000); sendFeedback(); $('acoustic-speak').hidden = true; $('acoustic-speak-stop').hidden = false; $('acoustic-receive-status').textContent = 'Sound feedback enabled.';
    } catch { $('acoustic-receive-status').textContent = 'Sound playback unavailable. Optical transfer remains available.'; }
  });
  $('acoustic-speak-stop')?.addEventListener('click', stopReceiverAudio);
  function sendFeedback() {
    if (!speaking || !announcedId || receiverAudio.isBusy()) return;
    const file = receiver.list().find(item => item.id === announcedId);
    const active = !$('camera-area').hidden;
    const now = Date.now();
    if (file?.state === 'Verified' && now < completionNotBefore) return;
    const signal = feedback?.observe(file, now, active);
    if (!file || !active) return;
    if (signal === 'COMPLETE') {
      if (receiverAudio.sendBytes(window.OptiSnapshot.encodeComplete(file.id, file.total))) window.OptiLog?.record('completion_sent');
      $('acoustic-receive-status').textContent = 'Verified. Sending completion feedback.';
    } else if (signal === 'READY' && !initialReady) {
      receiverAudio.send('READY'); initialReady = true;
      $('acoustic-receive-status').textContent = 'Sending readiness feedback.';
    } else if (signal === 'READY' || signal === 'SEND_MORE') {
      receiverAudio.send(signal);
    }
  }
  function announce(file) {
    if (!speaking) return;
    if (!announcedId || (announcedId !== file.id && receiver.list().find(item => item.id === announcedId)?.state === 'Verified')) {
      announcedId = file.id; feedback?.reset(); snapshotSequence = 0; snapshotDirty = false; lastSnapshot = 0; initialReady = false;
    }
    if (announcedId !== file.id) return;
    snapshotDirty = true; feedback?.progress(file, Date.now());
    if (file.state === 'Verified') {
      // Leave a silent gap so the sender can discard any interrupted audio frame.
      window.OptiLog?.record('file_verified'); receiverAudio.stopTransmission(); completionNotBefore = Date.now() + 400;
      clearTimeout(completionWake); completionWake = setTimeout(sendFeedback, 450);
    } else sendFeedback();
  }
  const missingOnly = new Set();
  window.OptiUpdate = window.OptiUpdate || {};
  window.OptiUpdate.hasUnsavedWork = () => preparing || !!window.OptiUpdate.videoProcessing || frames.length > 0 || receiver.list().length > 0 || fragmentCollector.pending() > 0;
  function pause() { if (timer) window.OptiLog?.record('playback_paused', {frame:current + 1}); clearInterval(timer); timer = undefined; retryPending = false; clearTimeout(queryTimer); queryTimer = undefined; queryVisible = false; outstanding = undefined; $('toggle-play').textContent = 'Play'; }
  function advance() {
    const queue = selectiveQueue?.list() || frames.map((_, index) => index + 1);
    const position = queue.indexOf(current + 1);
    const next = queue[position < 0 ? 0 : (position + 1) % queue.length] - 1;
    if (next !== current || queryVisible) { current = next; queryVisible = false; draw(); }
  }
  function play() {
    if (frames.length < 2) return;
    if (ackDisplayed) filterView(selectiveQueue?.list() || null);
    pause(); $('toggle-play').textContent = 'Pause';
    window.OptiLog?.record('playback_started', {intervalMs:Number($('frame-speed').value), total:frames.length});
    timer = setInterval(() => {
      if (queryVisible) return;
      const now = Date.now();
      if (lastSelectiveAt && now - lastSelectiveAt > 60000) {
        selectiveQueue = window.OptiSnapshot?.createQueue(OptiCodec.parse(frames[0]).id, frames.length); lastSelectiveAt = undefined; filterView(null); soundView('Feedback is stale; displaying the full frame queue.');
      }
      const queue = selectiveQueue?.list() || frames.map((_, index) => index + 1);
      const atBoundary = current + 1 === queue[queue.length - 1];
      if (outstanding && now > outstanding.deadline) { window.OptiLog?.record('poll_timeout', {round:outstanding.round}); outstanding = undefined; retryPending = true; adaptive?.timeout(); soundView('No valid response received. Playback continues; another request will be sent.'); }
      const shouldPoll = (atBoundary || retryPending) && (adaptive ? adaptive.atBoundary(now, listening, !!outstanding) : listening && !outstanding && now - lastQueryAt >= 12000);
      if (shouldPoll) {
        retryPending = false; soundView('Requesting a missing-frame report.');
        const id = OptiCodec.parse(frames[0]).id, round = queryRound;
        queryRound = (queryRound + 1) & 65535; lastQueryAt = now; adaptive?.queried(now);
        const payloadBytes = 18 + (frames.length > 255 ? 1 : 0) + Math.ceil(frames.length / 8);
        const durationMs = (32 + payloadBytes * 8) * 40;
        outstanding = {round, deadline:now + 2500 + durationMs + 1500};
        queryVisible = true; window.OptiLog?.record('poll_displayed', {round}); drawQR($('file-canvas'), OptiCodec.createQuery(id, round, frames.length), 'M');
        $('send-status').textContent = 'Waiting for receiver feedback…';
        queryTimer = setTimeout(() => {
          queryTimer = undefined;
          if (!timer || !queryVisible || !outstanding || outstanding.round !== round) return;
          window.OptiLog?.record('poll_timeout', {round:outstanding.round}); outstanding = undefined; retryPending = true; adaptive?.timeout();
          soundView('No valid response received. Playback continues; another request will be sent.');
          advance();
        }, 2500 + durationMs + 1500);
        return;
      }
      advance();
    }, Number($('frame-speed').value));
  }
  function drawQR(canvas, value, correction) {
    const qr = qrcode(0, correction);
    qr.addData(value, 'Byte'); qr.make();
    const count = qr.getModuleCount(), scale = Math.max(1, Math.floor(500 / (count + 8)));
    canvas.width = canvas.height = (count + 8) * scale;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#000';
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.isDark(y, x)) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  }
  function draw() {
    ackDisplayed = false;
    if (splitFrames.length) closeSplit();
    const canvas = $('file-canvas');
    window.OptiLog?.record('frame_displayed', {frame:current + 1,total:frames.length});
    drawQR(canvas, frames[current], $('qr-density').value);
    canvas.hidden = false; $('frame-controls').hidden = false; $('frame-options').hidden = false; $('split-frame').hidden = false;
    $('jump-frame').max = frames.length;
    $('previous-frame').disabled = current === 0; $('next-frame').disabled = current === frames.length - 1;
    $('toggle-play').disabled = frames.length < 2;
    $('send-status').textContent = `QR code ${current + 1} of ${frames.length}. ${timer ? 'Playing in a loop.' : 'Paused.'}`;
    for (const button of $('sender-frame-map').children) button.setAttribute('aria-pressed', String(Number(button.dataset.frame) === current + 1));
  }
  function buildSenderMap() {
    const map = $('sender-frame-map'); map.replaceChildren();
    frames.forEach((_, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'frame-button sender-frame';
      button.textContent = String(index + 1); button.dataset.frame = String(index + 1);
      button.setAttribute('aria-label', `Show sender frame ${index + 1}`);
      button.addEventListener('click', () => {
        pause(); current = index; $('jump-frame').value = String(index + 1);
        map.hidden = true; $('frame-picker-toggle').setAttribute('aria-expanded', 'false');
        draw();
      });
      map.append(button);
    });
  }
  $('prepare-file').addEventListener('click', async () => {
    if (preparing) return;
    const file = $('send-file').files?.[0];
    if (!file) { $('send-status').textContent = 'Choose a file first.'; return; }
    if (file.size > OptiCodec.MAX_BYTES) { $('send-status').textContent = 'Choose a file no larger than 128 KiB.'; return; }
    preparing = true; $('prepare-file').disabled = true; $('send-status').textContent = 'Preparing file locally…';
    try {
      const nextFrames = await OptiCodec.createFrames(new Uint8Array(await file.arrayBuffer()), file.name);
      if (frames.length && !confirm('Replace the prepared file? Previously received frames will not match the new transfer.')) { $('send-status').textContent = 'Kept the prepared file.'; return; }
      closeSplit(); pause(); readySeen = false; frames = nextFrames; current = 0; lastAcceptedMessage = undefined; filterView(null); adaptive = window.OptiAdaptive?.create({total:frames.length}); queryRound = 0; lastQueryAt = 0; lastSelectiveAt = undefined; selectiveQueue = window.OptiSnapshot?.createQueue(OptiCodec.parse(frames[0]).id, frames.length); window.OptiLog?.record('file_prepared', {bytes:file.size, frames:frames.length});
      $('sender-frame-map').hidden = true; $('frame-picker-toggle').setAttribute('aria-expanded', 'false');
      buildSenderMap(); $('clear-sender').hidden = false;
      if (!document.getElementById('send-workspace')?.hidden) play();
      draw();
    }
    catch (error) { $('send-status').textContent = error.message || 'Could not prepare this file.'; }
    finally { preparing = false; $('prepare-file').disabled = false; }
  });
  $('clear-sender').addEventListener('click', () => {
    if (preparing || !frames.length) return;
    if (!confirm('Clear the prepared file from this device?')) return;
    closeSplit(); $('split-frame').hidden = true;
    pause(); frames = []; lastAcceptedMessage = undefined; filterView(null); adaptive = undefined; selectiveQueue = undefined; lastSelectiveAt = undefined; current = 0; $('send-file').value = ''; $('sender-frame-map').replaceChildren(); $('sender-frame-map').hidden = true; $('frame-picker-toggle').setAttribute('aria-expanded', 'false');
    $('clear-sender').hidden = true; $('file-canvas').hidden = true;
    $('frame-controls').hidden = true; $('frame-options').hidden = true;
    $('send-status').textContent = 'No file selected.';
  });
  $('previous-frame').addEventListener('click', () => { pause(); if (current > 0) { current--; draw(); } });
  $('next-frame').addEventListener('click', () => { pause(); if (current < frames.length - 1) { current++; draw(); } });
  $('toggle-play').addEventListener('click', () => { if (timer) pause(); else play(); draw(); });
  $('frame-picker-toggle').addEventListener('click', () => {
    const map = $('sender-frame-map');
    map.hidden = !map.hidden;
    $('frame-picker-toggle').setAttribute('aria-expanded', String(!map.hidden));
  });
  $('sender-frame-map').addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    $('sender-frame-map').hidden = true; $('frame-picker-toggle').setAttribute('aria-expanded', 'false');
    $('frame-picker-toggle').focus();
  });
  $('frame-speed').addEventListener('change', () => { if (timer) play(); if (splitTimer) playSplit(); });
  $('qr-density').addEventListener('change', () => { if (frames.length) draw(); });
  $('go-frame').addEventListener('click', () => {
    const number = Number($('jump-frame').value);
    if (!Number.isInteger(number) || number < 1 || number > frames.length) { $('send-status').textContent = `Enter a code number between 1 and ${frames.length}.`; return; }
    pause(); current = number - 1; $('sender-frame-map').hidden = true; $('frame-picker-toggle').setAttribute('aria-expanded', 'false'); draw();
  });
  $('split-frame').addEventListener('click', () => {
    try {
      pause(); splitFrames = window.OptiFragments.split(frames[current]); splitIndex = 0;
      $('file-canvas').hidden = true; $('split-area').hidden = false; playSplit();
    } catch (error) { $('send-status').textContent = error.message || 'Could not split this frame.'; }
  });
  $('split-prev').addEventListener('click', () => { stopSplit(); splitIndex = (splitIndex + splitFrames.length - 1) % splitFrames.length; drawSplit(); });
  $('split-next').addEventListener('click', () => { stopSplit(); splitIndex = (splitIndex + 1) % splitFrames.length; drawSplit(); });
  $('split-play').addEventListener('click', () => { if (splitTimer) { stopSplit(); drawSplit(); } else playSplit(); });
  $('split-close').addEventListener('click', closeSplit);
  window.OptiSenderActivity = {pause: () => { stopSenderAudio(); pause(); stopSplit(); if (splitFrames.length) drawSplit(); }};
  window.addEventListener('pagehide', () => { stopSenderAudio(); stopReceiverAudio(); pause(); stopSplit(); });
  function updateFragmentControls() {
    $('clear-fragments').hidden = fragmentCollector.pending() === 0;
  }
  $('clear-fragments').addEventListener('click', () => {
    if (!fragmentCollector.pending() || !confirm('Clear incomplete repair pieces? Other received frames will be kept.')) return;
    fragmentCollector.clear(); updateFragmentControls();
    $('fragment-status').textContent = 'Incomplete repair pieces cleared.';
  });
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
      clear.addEventListener('click', () => { if (file.state === 'Receiving' && !confirm('Clear this unfinished file?')) return; receiver.clear(file.id); if (lastReceiverId === file.id) { lastReceiverId = undefined; const bar = $('receiver-progress'), label = $('receiver-progress-label'); if (bar) { bar.max = 1; bar.value = 0; } if (label) label.textContent = 'Waiting for a transfer.'; } if (announcedId === file.id) { announcedId = undefined; feedback?.reset(); } fragmentCollector.clearFile(file.id); updateFragmentControls(); missingOnly.delete(file.id); if (repairId === file.id) { repairId = undefined; repairIndex = undefined; } render(); });
      actions.append(clear); row.append(title, detail);
      const missingSet = new Set(file.missing);
      const legend = document.createElement('p'); legend.className = 'frame-legend';
      legend.textContent = file.state === 'Failed' ? 'Frames received; verification failed.' : '✓ Received · numbered buttons are missing';
      row.append(legend);
      const filter = document.createElement('button'); filter.type = 'button'; filter.className = 'secondary frame-filter';
      filter.textContent = missingOnly.has(file.id) ? 'Show all frames' : 'Show missing only';
      filter.addEventListener('click', () => { if (missingOnly.has(file.id)) missingOnly.delete(file.id); else missingOnly.add(file.id); render(); });
      row.append(filter);
      const map = document.createElement('div'); map.className = 'frame-map'; map.setAttribute('aria-label', `Frames for ${file.name}`);
      for (let number = 1; number <= file.total; number++) {
        const missing = missingSet.has(number);
        if (!missing && missingOnly.has(file.id)) continue;
        const cell = document.createElement(missing ? 'button' : 'span');
        cell.className = missing ? 'frame-button frame-missing' : 'frame-button frame-received';
        cell.textContent = missing ? String(number) : `✓ ${number}`;
        cell.setAttribute('aria-label', `Frame ${number}: ${missing ? 'missing; select to request' : 'received'}`);
        if (missing) {
          cell.type = 'button';
          cell.addEventListener('click', () => {
            repairId = file.id; repairIndex = number;
            if (!$('camera-area').hidden) $('stop').click();
            render();
          });
        }
        map.append(cell);
      }
      row.append(map);
      if (file.state === 'Receiving' && file.missing.length) {
        const missing = document.createElement('p');
        missing.textContent = `Missing code numbers: ${file.missing.join(', ')}`;
        row.append(missing);
        const repair = document.createElement('button'); repair.type = 'button'; repair.className = 'secondary'; repair.textContent = 'Show repair QR';
        repair.addEventListener('click', () => {
          repairId = file.id; repairIndex = file.missing[0];
          if (!$('camera-area').hidden) $('stop').click();
          render();
        });
        actions.prepend(repair);
        if (repairId === file.id) {
          const requested = missingSet.has(repairIndex) ? repairIndex : file.missing[0];
          const instructions = document.createElement('p');
          instructions.textContent = `On the sender, select Use camera and scan this repair QR. It will show missing code ${requested}. Then restart this camera and scan that code. You can also select frame ${requested} directly on the sender.`;
          const repairCanvas = document.createElement('canvas');
          repairCanvas.className = 'repair-canvas';
          repairCanvas.setAttribute('aria-label', `Repair QR for missing code ${requested}`);
          drawQR(repairCanvas, OptiCodec.createRepair(file.id, requested), 'M');
          row.append(instructions, repairCanvas);
        }
      }
      row.append(actions); list.append(row);
    }
  }
  window.OptiTransfer = {stopReceiverAudio, query: text => {
    try {
      const query = OptiCodec.parseQuery(text), key = `${query.id}:${query.round}`;
      if (key !== lastLoggedQuery) { lastLoggedQuery = key; window.OptiLog?.record('poll_seen', {round:query.round, soundEnabled:speaking, activeMatch:query.id === announcedId, alreadyAnswered:answeredQueries.has(key), speakerBusy:!!receiverAudio?.isBusy()}); }
      if (!speaking || $('camera-area').hidden || query.id !== announcedId || answeredQueries.has(key)) return false;
      const file = receiver.list().find(item => item.id === query.id);
      if (!file || file.state !== 'Receiving' || file.total !== query.total || !file.missing.length || receiverAudio.isBusy()) return false;
      const payload = window.OptiSnapshot.encode({id:file.id, total:file.total, sequence:query.round, missing:file.missing, polled:true});
      if (!receiverAudio.sendBytes(payload)) return false;
      window.OptiLog?.record('poll_response_sent', {round:query.round, remaining:file.missing.length}); answeredQueries.add(key); if (answeredQueries.size > 64) answeredQueries.delete(answeredQueries.values().next().value);
      $('acoustic-receive-status').textContent = 'Sending requested progress feedback.';
      return true;
    } catch { return false; }
  }, acceptPolledSnapshot: bytes => {
    if (!selectiveQueue || !frames.length || !outstanding || Date.now() > outstanding.deadline) return false;
    try {
      const snapshot = window.OptiSnapshot.decode(bytes, OptiCodec.parse(frames[0]).id, frames.length, true);
      if (snapshot.sequence !== outstanding.round || !selectiveQueue.accept(bytes, true)) return false;
      outstanding = undefined; lastSelectiveAt = Date.now();
      const strategy = adaptive?.snapshot(snapshot.missing);
      const slow = strategy?.repeated && timer && Number($('frame-speed').value) < 1500;
      if (queryVisible) { clearTimeout(queryTimer); queryTimer = undefined; advance(); }
      if (slow) { $('frame-speed').value = '1500'; play(); }
      return true;
    } catch { return false; }
  }, acknowledge: text => {
    try {
      const id = OptiCodec.parseCompletionAck(text);
      const file = receiver.list().find(item => item.id === id);
      if (!speaking || id !== announcedId || file?.state !== 'Verified') return false;
      stopReceiverAudio(); window.OptiLog?.record('completion_ack_received');
      $('acoustic-receive-status').textContent = 'Transfer complete. Sender acknowledged; sound feedback stopped.';
      return true;
    } catch { return false; }
  }, acceptSnapshot: bytes => {
    if (!selectiveQueue || !frames.length) return false;
    try { const accepted = selectiveQueue.accept(bytes); if (accepted) lastSelectiveAt = Date.now(); return accepted; } catch { return false; }
  }, receiveFragment: async text => {
    try {
      const fragment = window.OptiFragments.parse(text);
      const file = receiver.list().find(item => item.id === fragment.id);
      if (file && !file.missing.includes(fragment.f + 1)) return {outcome:'duplicate'};
      const result = fragmentCollector.accept(text);
      updateFragmentControls();
      if (result.frame) {
        const accepted = await window.OptiTransfer.receive(result.frame);
        $('fragment-status').textContent = accepted.outcome === 'rejected'
          ? `Repair pieces for frame ${result.index + 1} could not be accepted. See the message above.`
          : `Repair pieces assembled for frame ${result.index + 1}.`;
        return accepted;
      }
      $('fragment-status').textContent = `Frame ${result.index + 1}: received ${result.received} of ${result.total} smaller codes.`;
      return {outcome: result.duplicate ? 'duplicate' : 'unique'};
    } catch (error) {
      updateFragmentControls();
      $('fragment-status').textContent = error.message || 'Could not read this repair code.';
      return {outcome:'rejected'};
    }
  }, repair: text => {
    try {
      const request = OptiCodec.parseRepair(text);
      if (!frames.length || OptiCodec.parse(frames[0]).id !== request.id || request.index > frames.length) {
        $('status').textContent = 'This repair request does not match the file currently prepared here.';
        return;
      }
      pause(); current = request.index - 1; draw();
      window.OptiUI?.selectMode('send');
      if (!$('camera-area').hidden) $('stop').click();
      $('status').textContent = `Showing requested code ${request.index}. Point the receiver at the code above.`;
    } catch { $('status').textContent = 'Invalid repair request.'; }
  }, receive: async text => {
    let outcome = 'rejected';
    try {
      const parent = OptiCodec.parse(text), id = parent.id;
      const before = receiver.list().find(file => file.id === id)?.received || 0;
      const file = await receiver.accept(text);
      outcome = file.received > before ? 'unique' : 'duplicate';
      receiverView(file);
      if (!$('camera-area').hidden && (outcome === 'unique' || !announcedId)) announce(file);
      fragmentCollector.clearFrame(id, parent.i);
      updateFragmentControls();
      if (outcome === 'duplicate') return {outcome};
      $('status').textContent = file.state === 'Verified' ? 'File verified. You can download it below.' : `Captured ${file.received} of ${file.total} codes for ${file.name}.`;
    }
    catch (error) { $('status').textContent = error.message || 'Could not accept this code.'; }
    render();
    return {outcome};
  }};
})();
