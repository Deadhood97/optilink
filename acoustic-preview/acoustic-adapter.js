(function (root) {
  'use strict';
  function create(options = {}) {
    let context, stream, source, analyser, timer, generation = 0, candidate, count = 0, last = 0, playingUntil = 0;
    function stop() {
      generation++; clearInterval(timer); timer = undefined;
      source?.disconnect(); source = undefined; analyser = undefined;
      stream?.getTracks().forEach(track => track.stop()); stream = undefined;
      candidate = undefined; count = 0;
      const old = context; context = undefined; if (old) Promise.resolve(old.close()).catch(() => {});
    }
    async function prepare() {
      if (!context) context = new (root.AudioContext || root.webkitAudioContext)();
      const ctx = context; await ctx.resume(); return ctx;
    }
    async function listen() {
      stop(); const request = generation;
      try {
        const ctx = await prepare();
        if (request !== generation) return false;
        const next = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false, noiseSuppression:false, autoGainControl:false}, video:false});
        if (request !== generation) { next.getTracks().forEach(track => track.stop()); return false; }
        stream = next; source = ctx.createMediaStreamSource(stream); analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0; source.connect(analyser);
        const spectrum = new Float32Array(analyser.frequencyBinCount);
        stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => { if (request === generation) { stop(); options.onError?.(); } }, {once:true}));
        timer = setInterval(() => {
          if (Date.now() < playingUntil) { candidate = undefined; count = 0; return; }
          analyser.getFloatFrequencyData(spectrum);
          const match = root.AudioSignals.classify(spectrum, ctx.sampleRate, analyser.fftSize);
          if (match && match === candidate) count++; else { candidate = match; count = match ? 1 : 0; }
          if (count >= 4 && Date.now() - last > 1000) { last = Date.now(); count = 0; options.onSignal?.(match); }
        }, 75);
        return true;
      } catch (error) { if (request === generation) stop(); throw error; }
    }
    async function enableSpeaker() { await prepare(); }
    async function send(name) {
      if (!context || !Object.hasOwn(root.AudioSignals.signals, name)) return false;
      const ctx = context;
      if (ctx.state !== 'running') return false;
      const oscillator = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      playingUntil = Date.now() + 1100;
      oscillator.frequency.value = root.AudioSignals.signals[name];
      gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
      gain.gain.setValueAtTime(0.18, now + 0.67); gain.gain.linearRampToValueAtTime(0, now + 0.7);
      oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(now); oscillator.stop(now + 0.71);
      return true;
    }
    return {listen, enableSpeaker, send, stop};
  }
  const api = {create}; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.OptiAcoustic = api;
})(globalThis);
