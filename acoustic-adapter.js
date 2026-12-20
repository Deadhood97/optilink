(function (root) {
  'use strict';
  function create(options = {}) {
    let context, stream, source, analyser, timer, generation = 0, candidate, count = 0, last = 0, playingUntil = 0, processor, silentGain, playingSource, playingGain;
    function stopTransmission() {
      if (playingSource) { const node = playingSource; playingSource = undefined; node.onended = null; try { node.stop(); } catch {} node.disconnect(); }
      playingGain?.disconnect(); playingGain = undefined; playingUntil = 0;
    }
    function stop() {
      generation++; clearInterval(timer); timer = undefined;
      stopTransmission();
      if (processor) { processor.onaudioprocess = null; processor.disconnect(); processor = undefined; }
      silentGain?.disconnect(); silentGain = undefined; playingUntil = 0;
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
        if (options.onMessage && root.OptiModem && ctx.createScriptProcessor) {
          const decoder = root.OptiModem.createStream(ctx.sampleRate, options.onMessage);
          processor = ctx.createScriptProcessor(4096, 1, 1); silentGain = ctx.createGain(); silentGain.gain.value = 0;
          processor.onaudioprocess = event => { if (request === generation) decoder.push(event.inputBuffer.getChannelData(0)); };
          source.connect(processor); processor.connect(silentGain); silentGain.connect(ctx.destination);
        }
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
      if (!context || isBusy() || !Object.hasOwn(root.AudioSignals.signals, name)) return false;
      const ctx = context;
      if (ctx.state !== 'running') return false;
      const oscillator = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      playingUntil = Date.now() + 1100;
      oscillator.frequency.value = root.AudioSignals.signals[name];
      gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
      gain.gain.setValueAtTime(0.18, now + 0.67); gain.gain.linearRampToValueAtTime(0, now + 0.7);
      oscillator.connect(gain); gain.connect(ctx.destination); playingSource = oscillator; playingGain = gain;
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); if (playingSource === oscillator) { playingSource = undefined; playingGain = undefined; } };
      oscillator.start(now); oscillator.stop(now + 0.71);
      return true;
    }
    function isBusy() { return Date.now() < playingUntil; }
    function sendBytes(bytes) {
      if (!context || context.state !== 'running' || isBusy() || !root.OptiModem) return false;
      const samples = root.OptiModem.encode(bytes, context.sampleRate);
      const buffer = context.createBuffer(1, samples.length, context.sampleRate); buffer.copyToChannel(samples, 0);
      const node = context.createBufferSource(); node.buffer = buffer; node.connect(context.destination);
      playingSource = node; playingUntil = Date.now() + Math.ceil(samples.length / context.sampleRate * 1000) + 300;
      node.onended = () => { node.disconnect(); if (playingSource === node) playingSource = undefined; };
      node.start(); return true;
    }
    return {listen, enableSpeaker, send, sendBytes, isBusy, stopTransmission, stop};
  }
  const api = {create}; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.OptiAcoustic = api;
})(globalThis);
