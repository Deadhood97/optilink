(() => {
  const send = document.getElementById('mode-send');
  const receive = document.getElementById('mode-receive');
  const sender = document.getElementById('send-workspace');
  const receiver = document.getElementById('receive-workspace');
  const label = document.querySelector('.workspace-label span:last-child');
  function selectMode(mode) {
    const sending = mode === 'send';
    if (sending && !receiver.hidden) { window.OptiReceiverActivity?.stop(); window.OptiTransfer?.stopReceiverAudio?.(); }
    if (!sending && !sender.hidden) window.OptiSenderActivity?.pause();
    sender.hidden = !sending;
    receiver.hidden = sending;
    send.setAttribute('aria-pressed', String(sending));
    receive.setAttribute('aria-pressed', String(!sending));
    label.textContent = sending ? '01 / 02' : '02 / 02';
  }
  send.addEventListener('click', () => selectMode('send'));
  receive.addEventListener('click', () => selectMode('receive'));
  window.OptiUI = {selectMode};
})();
