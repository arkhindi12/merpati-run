// Every sound is synthesised with WebAudio: an engine hum, wind, and chimes for
// rings, drops, landings and crashes. No audio file is loaded, so the game plays
// offline and silent until the first key or click (browsers demand a gesture).
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: a low sawtooth plus a sub sine, through a low-pass filter.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 62;
      engineSub = ctx.createOscillator();
      engineSub.type = 'sine';
      engineSub.frequency.value = 31;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineSub.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineSub.start();
      // Wind: looped noise through a band-pass, louder with speed.
      const noiseLength = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, at, dur, type, vol) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  return {
    /** Call on the first gesture; safe to call every frame. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (ctx) ctx.destination.gain?.setValueAtTime?.(muted ? 0 : 1, ctx.currentTime);
      if (engineGain) engineGain.gain.value = muted ? 0 : engineGain.gain.value;
      return muted;
    },
    /** Continuous engine + wind, from throttle (0..1) and speed (m/s). */
    update(throttle, speed, flying) {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      const target = flying ? 0.045 + throttle * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, now, 0.12);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68 + speed * 0.22, now, 0.1);
      engineSub.frequency.setTargetAtTime(26 + throttle * 34, now, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.12, Math.max(0, (speed - 30) * 0.0016)), now, 0.2);
      windFilter.frequency.setTargetAtTime(420 + speed * 9, now, 0.2);
    },
    ring() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      tone(880, t, 0.28, 'sine', 0.16);
      tone(1318.5, t + 0.09, 0.34, 'sine', 0.14);
    },
    drop() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      tone(659.3, t, 0.22, 'triangle', 0.16);
      tone(987.8, t + 0.1, 0.3, 'triangle', 0.14);
    },
    land() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, t + i * 0.11, 0.32, 'triangle', 0.15));
    },
    crash() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const noiseLength = ctx.sampleRate * 0.5;
      const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / noiseLength);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      tone(48, t, 0.6, 'sine', 0.4);
    },
    warn() {
      if (!ctx || muted) return;
      tone(220, ctx.currentTime, 0.14, 'square', 0.05);
    },
  };
}
