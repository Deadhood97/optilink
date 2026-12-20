'use strict';
document.getElementById('run').addEventListener('click', () => {
  const result = document.getElementById('result');
  try {
    const id = '0123456789abcdef01234567';
    const payload = OptiSnapshot.encode({id,total:20,sequence:1,missing:[3,7,12,16,19]});
    const samples = OptiModem.encode(payload,48000);
    const decoded = OptiSnapshot.decode(OptiModem.decode(samples,48000),id,20);
    if (decoded.missing.join(',') !== '3,7,12,16,19') throw Error('Unexpected result');
    result.textContent = `Synthetic check passed. One 20-frame feedback message would take ${(samples.length / 48000).toFixed(1)} seconds. No sound was played or recorded.`;
  } catch { result.textContent = 'Synthetic check failed in this browser.'; }
});
