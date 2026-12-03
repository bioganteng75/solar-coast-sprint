// audio.js — all sound is synthesized with WebAudio, no audio files.
// Engine hum (sawtooth + lowpass, pitch follows speed), tyre skid
// (filtered noise), countdown beeps, checkpoint chime, finish fanfare.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let skidSource = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 28;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(g2);
    g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Skid: looped white-noise buffer through a bandpass.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSource = ctx.createBufferSource();
    skidSource.buffer = buf;
    skidSource.loop = true;
    skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 1.2;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(ctx.destination);
    skidSource.start();
    started = true;
    return true;
  }

  function unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume();
  }

  function beep(freq, dur, when, type, vol) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  return {
    unlock,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    // Call every frame with the player's speed fraction (0..1) and whether
    // the car is skidding. Engine stays silent until the race starts.
    updateEngine(speedFrac, racing, skidding) {
      if (!ctx || !started) return;
      const target = muted || !racing ? 0 : 0.045 + speedFrac * 0.05;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      const f = 52 + speedFrac * 165;
      engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(f * 0.5 + 2, ctx.currentTime, 0.05);
      engineFilter.frequency.setTargetAtTime(500 + speedFrac * 1800, ctx.currentTime, 0.1);
      skidGain.gain.setTargetAtTime(muted || !skidding ? 0 : 0.06, ctx.currentTime, 0.06);
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.22, 0, 'square', 0.16);
    },
    checkpoint() {
      beep(660, 0.12, 0, 'sine', 0.15);
      beep(990, 0.18, 0.09, 'sine', 0.15);
    },
    lapBeep() {
      beep(523, 0.14, 0, 'triangle', 0.18);
      beep(784, 0.2, 0.12, 'triangle', 0.18);
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.35, i * 0.13, 'triangle', 0.18));
    },
    scrape() {
      beep(140, 0.1, 0, 'sawtooth', 0.08);
    },
  };
}
